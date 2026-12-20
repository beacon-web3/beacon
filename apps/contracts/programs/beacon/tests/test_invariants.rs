mod common;

use anchor_lang::prelude::Pubkey;
use beacon::constants::{
    INACTIVITY_WINDOW_SECONDS, MIN_RECOMMENDER_STAKE_LAMPORTS, MIN_STAKE_TOP_UP_LAMPORTS,
    STAKE_LOCK_SECONDS, SUPPORT_AMOUNT_LAMPORTS,
};
use beacon::events::SupportRecorded;
use common::*;
use litesvm::LiteSVM;
use solana_signer::Signer;

const PAGE_KEY: [u8; 32] = [7u8; 32];
const OTHER_PAGE_KEY: [u8; 32] = [9u8; 32];
const STAKE: u64 = MIN_RECOMMENDER_STAKE_LAMPORTS;
const TOP_UP: u64 = MIN_STAKE_TOP_UP_LAMPORTS;
const SUPPORT: u64 = SUPPORT_AMOUNT_LAMPORTS;
const ACTOR_LAMPORTS: u64 = 50_000_000_000;

fn vault_balance(svm: &LiteSVM, page_key: &[u8; 32], support: bool) -> u64 {
    let pdas = derive_pdas(page_key);
    let address = if support {
        pdas.support_vault
    } else {
        pdas.stake_vault
    };
    svm.get_account(&address).unwrap().lamports
}

fn locked_sum(svm: &LiteSVM, page_key: &[u8; 32], recommenders: &[&Pubkey]) -> u64 {
    recommenders
        .iter()
        .map(|recommender| {
            let (address, _) = derive_position(page_key, recommender);
            read_position(svm, &address).locked_lamports
        })
        .sum()
}

fn assert_stake_invariant(svm: &LiteSVM, page_key: &[u8; 32]) {
    let pdas = derive_pdas(page_key);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let state = read_state(svm, &pdas.recommendation_state);
    assert_eq!(
        vault_balance(svm, page_key, false),
        zero_rent + state.total_locked_stake_lamports
    );
}

fn assert_support_invariant(svm: &LiteSVM, page_key: &[u8; 32]) {
    let pdas = derive_pdas(page_key);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let ledger = read_ledger(svm, &pdas.support_ledger);
    assert_eq!(
        vault_balance(svm, page_key, true),
        zero_rent + ledger.support_count * SUPPORT
    );
}

fn snapshot_accounts(svm: &LiteSVM, addresses: &[Pubkey]) -> Vec<(Pubkey, Vec<u8>, u64)> {
    addresses
        .iter()
        .map(|address| {
            let account = svm.get_account(address).unwrap();
            (*address, account.data.clone(), account.lamports)
        })
        .collect()
}

#[test]
fn vault_invariants_hold_through_a_full_stake_and_support_sequence() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);

    assert_stake_invariant(&svm, &PAGE_KEY);
    assert_support_invariant(&svm, &PAGE_KEY);

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    assert_stake_invariant(&svm, &PAGE_KEY);

    send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, TOP_UP),
    )
    .unwrap();
    assert_eq!(
        read_state(&svm, &pdas.recommendation_state).total_locked_stake_lamports,
        STAKE + TOP_UP
    );
    assert_stake_invariant(&svm, &PAGE_KEY);

    for _ in 0..2 {
        send(&mut svm, &supporter, support_ix(&supporter, PAGE_KEY)).unwrap();
    }
    assert_eq!(read_ledger(&svm, &pdas.support_ledger).support_count, 2);
    assert_support_invariant(&svm, &PAGE_KEY);
    assert_eq!(
        read_state(&svm, &pdas.recommendation_state).inactivity_anchor_ts,
        0
    );

    let unlock_at = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, TOP_UP),
    )
    .unwrap();
    assert_eq!(
        read_state(&svm, &pdas.recommendation_state).total_locked_stake_lamports,
        STAKE
    );
    assert_stake_invariant(&svm, &PAGE_KEY);

    send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert_eq!(state.inactivity_anchor_ts, unlock_at);
    assert_stake_invariant(&svm, &PAGE_KEY);
    assert_support_invariant(&svm, &PAGE_KEY);
}

#[test]
fn two_recommendations_keep_independent_state_vaults_and_supporter_numbering() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    initialize_page(&mut svm, &payer, OTHER_PAGE_KEY);
    let first_recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let second_recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let first_supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let second_supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let page_pdas = derive_pdas(&PAGE_KEY);
    let other_pdas = derive_pdas(&OTHER_PAGE_KEY);

    send(
        &mut svm,
        &first_recommender,
        activate_ix(&first_recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let other_meta = send(
        &mut svm,
        &first_supporter,
        support_ix(&first_supporter, OTHER_PAGE_KEY),
    )
    .unwrap();
    let page_meta = send(
        &mut svm,
        &second_supporter,
        support_ix(&second_supporter, PAGE_KEY),
    )
    .unwrap();

    // Both recommendations start their own supporter numbering at 1.
    for (meta, supporter, cycle_number) in [
        (&other_meta, first_supporter.pubkey(), 0),
        (&page_meta, second_supporter.pubkey(), 1),
    ] {
        assert!(has_event(
            meta,
            &SupportRecorded {
                page_key: if cycle_number == 0 {
                    OTHER_PAGE_KEY
                } else {
                    PAGE_KEY
                },
                supporter,
                supporter_number: 1,
                cycle_number,
                amount_lamports: SUPPORT,
            }
        ));
    }

    send(
        &mut svm,
        &second_recommender,
        activate_ix(&second_recommender, OTHER_PAGE_KEY, STAKE),
    )
    .unwrap();
    send(
        &mut svm,
        &second_supporter,
        support_ix(&second_supporter, PAGE_KEY),
    )
    .unwrap();
    send(
        &mut svm,
        &first_supporter,
        support_ix(&first_supporter, OTHER_PAGE_KEY),
    )
    .unwrap();

    let page_state = read_state(&svm, &page_pdas.recommendation_state);
    let other_state = read_state(&svm, &other_pdas.recommendation_state);
    assert_eq!(page_state.cycle_number, 1);
    assert_eq!(page_state.total_locked_stake_lamports, STAKE);
    assert_eq!(other_state.cycle_number, 1);
    assert_eq!(other_state.total_locked_stake_lamports, STAKE);

    let page_ledger = read_ledger(&svm, &page_pdas.support_ledger);
    let other_ledger = read_ledger(&svm, &other_pdas.support_ledger);
    assert_eq!(page_ledger.support_count, 2);
    assert_eq!(other_ledger.support_count, 2);
    assert_ne!(
        page_ledger.last_supporter_hash,
        other_ledger.last_supporter_hash
    );

    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    assert_eq!(vault_balance(&svm, &PAGE_KEY, false), zero_rent + STAKE);
    assert_eq!(
        vault_balance(&svm, &OTHER_PAGE_KEY, false),
        zero_rent + STAKE
    );
    assert_eq!(
        vault_balance(&svm, &PAGE_KEY, true),
        zero_rent + 2 * SUPPORT
    );
    assert_eq!(
        vault_balance(&svm, &OTHER_PAGE_KEY, true),
        zero_rent + 2 * SUPPORT
    );
}

#[test]
fn multi_recommender_total_matches_sum_of_positions() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let first = fund(&mut svm, ACTOR_LAMPORTS);
    let second = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);

    let activated_at = current_time(&svm);
    send(&mut svm, &first, activate_ix(&first, PAGE_KEY, STAKE)).unwrap();
    let unlock_at = activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    send(&mut svm, &first, withdraw_ix(&first, PAGE_KEY, STAKE)).unwrap();

    let reactivated_at = unlock_at + INACTIVITY_WINDOW_SECONDS;
    set_time(&mut svm, reactivated_at);
    send(&mut svm, &second, activate_ix(&second, PAGE_KEY, STAKE)).unwrap();
    send(&mut svm, &first, top_up_ix(&first, PAGE_KEY, STAKE)).unwrap();
    send(&mut svm, &second, top_up_ix(&second, PAGE_KEY, TOP_UP)).unwrap();

    let expected = 2 * STAKE + TOP_UP;
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 2);
    assert_eq!(state.total_locked_stake_lamports, expected);
    assert_eq!(
        locked_sum(&svm, &PAGE_KEY, &[&first.pubkey(), &second.pubkey()]),
        expected
    );
    assert_stake_invariant(&svm, &PAGE_KEY);

    // A partial withdrawal updates one position and the total together.
    set_time(&mut svm, reactivated_at + STAKE_LOCK_SECONDS);
    send(&mut svm, &second, withdraw_ix(&second, PAGE_KEY, TOP_UP)).unwrap();
    let expected = 2 * STAKE;
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, expected);
    assert_eq!(
        locked_sum(&svm, &PAGE_KEY, &[&first.pubkey(), &second.pubkey()]),
        expected
    );
    assert_stake_invariant(&svm, &PAGE_KEY);
}

#[test]
fn failed_transactions_leave_account_state_and_vaults_unchanged() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    initialize_page(&mut svm, &payer, OTHER_PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let other_signer = fund(&mut svm, ACTOR_LAMPORTS);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let missing_position_signer = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let other_pdas = derive_pdas(&OTHER_PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let unlock_at = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);

    let addresses = [
        pdas.recommendation_state,
        position_address,
        pdas.support_ledger,
        pdas.stake_vault,
        pdas.support_vault,
    ];
    let before = snapshot_accounts(&svm, &addresses);

    // Wrong seed for state and vault, on withdraw.
    let mut wrong_state = withdraw_ix(&recommender, PAGE_KEY, STAKE);
    wrong_state.accounts[1].pubkey = other_pdas.recommendation_state;
    assert!(send(&mut svm, &recommender, wrong_state).is_err());

    let mut wrong_vault = withdraw_ix(&recommender, PAGE_KEY, STAKE);
    wrong_vault.accounts[3].pubkey = other_pdas.stake_vault;
    assert!(send(&mut svm, &recommender, wrong_vault).is_err());

    // Wrong signer using another wallet's position.
    let mut wrong_signer = withdraw_ix(&other_signer, PAGE_KEY, STAKE);
    wrong_signer.accounts[2].pubkey = position_address;
    assert!(send(&mut svm, &other_signer, wrong_signer).is_err());

    // Missing position for a wallet that never staked.
    let missing = send(
        &mut svm,
        &missing_position_signer,
        withdraw_ix(&missing_position_signer, PAGE_KEY, STAKE),
    );
    assert!(missing.is_err());

    // Wrong support ledger and wrong support vault.
    let mut wrong_ledger = support_ix(&supporter, PAGE_KEY);
    wrong_ledger.accounts[2].pubkey = other_pdas.support_ledger;
    assert!(send(&mut svm, &supporter, wrong_ledger).is_err());

    let mut wrong_support_vault = support_ix(&supporter, PAGE_KEY);
    wrong_support_vault.accounts[3].pubkey = other_pdas.support_vault;
    assert!(send(&mut svm, &supporter, wrong_support_vault).is_err());

    // Missing accounts for an uninitialized page.
    assert!(send(&mut svm, &supporter, support_ix(&supporter, [3u8; 32])).is_err());

    let after = snapshot_accounts(&svm, &addresses);
    assert_eq!(after, before);
}

#[test]
fn wrong_owner_accounts_are_rejected() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    initialize_page(&mut svm, &payer, OTHER_PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let other_pdas = derive_pdas(&OTHER_PAGE_KEY);

    // Change the owner of the state account to the system program.
    let mut state_account = svm.get_account(&pdas.recommendation_state).unwrap();
    state_account.owner = anchor_lang::solana_program::system_program::ID;
    svm.set_account(pdas.recommendation_state, state_account)
        .unwrap();
    assert!(send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE)
    )
    .is_err());
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());
    assert!(svm.get_account(&position_address).is_none());

    // Change the owner of the support ledger account to the system program.
    let mut ledger_account = svm.get_account(&other_pdas.support_ledger).unwrap();
    ledger_account.owner = anchor_lang::solana_program::system_program::ID;
    svm.set_account(other_pdas.support_ledger, ledger_account)
        .unwrap();
    assert!(send(&mut svm, &supporter, support_ix(&supporter, OTHER_PAGE_KEY)).is_err());
    assert_eq!(
        vault_balance(&svm, &OTHER_PAGE_KEY, true),
        svm.minimum_balance_for_rent_exemption(0)
    );
}

#[test]
fn overflow_paths_reject_and_keep_state_unchanged() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();

    // Top-up overflow: position and total are both at u64::MAX.
    let mut position = read_position(&svm, &position_address);
    position.locked_lamports = u64::MAX;
    write_position(&mut svm, &position_address, &position);
    let mut state = read_state(&svm, &pdas.recommendation_state);
    state.total_locked_stake_lamports = u64::MAX;
    write_state(&mut svm, &pdas.recommendation_state, &state);

    let addresses = [
        pdas.recommendation_state,
        position_address,
        pdas.stake_vault,
    ];
    let before = snapshot_accounts(&svm, &addresses);
    assert!(send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, TOP_UP)
    )
    .is_err());
    assert_eq!(snapshot_accounts(&svm, &addresses), before);

    // Withdraw underflow: total is lower than the position balance.
    let mut state = read_state(&svm, &pdas.recommendation_state);
    state.total_locked_stake_lamports = 0;
    write_state(&mut svm, &pdas.recommendation_state, &state);
    let unlock_at = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);

    let addresses = [
        pdas.recommendation_state,
        position_address,
        pdas.stake_vault,
    ];
    let before = snapshot_accounts(&svm, &addresses);
    assert!(send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, STAKE)
    )
    .is_err());
    assert_eq!(snapshot_accounts(&svm, &addresses), before);
}
