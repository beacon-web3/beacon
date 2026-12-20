mod common;

use anchor_lang::prelude::Pubkey;
use beacon::constants::{
    MIN_RECOMMENDER_STAKE_LAMPORTS, STAKE_LOCK_SECONDS, SUPPORT_AMOUNT_LAMPORTS,
};
use beacon::events::SupportRecorded;
use common::*;
use litesvm::LiteSVM;
use sha2::{Digest, Sha256};
use solana_signer::Signer;

const PAGE_KEY: [u8; 32] = [7u8; 32];
const OTHER_PAGE_KEY: [u8; 32] = [9u8; 32];
const STAKE: u64 = MIN_RECOMMENDER_STAKE_LAMPORTS;
const SUPPORT: u64 = SUPPORT_AMOUNT_LAMPORTS;
const ACTOR_LAMPORTS: u64 = 50_000_000_000;

fn support_vault_balance(svm: &LiteSVM, page_key: &[u8; 32]) -> u64 {
    let pdas = derive_pdas(page_key);
    svm.get_account(&pdas.support_vault).unwrap().lamports
}

fn next_hash(
    previous: [u8; 32],
    supporter: &Pubkey,
    supporter_number: u64,
    cycle_number: u64,
) -> [u8; 32] {
    Sha256::new()
        .chain_update(previous)
        .chain_update(supporter.as_ref())
        .chain_update(supporter_number.to_le_bytes())
        .chain_update(cycle_number.to_le_bytes())
        .chain_update(SUPPORT.to_le_bytes())
        .finalize()
        .into()
}

#[test]
fn support_transfers_fixed_amount_updates_ledger_and_emits_event() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let now = current_time(&svm);
    let before = svm.get_account(&supporter.pubkey()).unwrap().lamports;

    let meta = send(&mut svm, &supporter, support_ix(&supporter, PAGE_KEY)).unwrap();

    let ledger = read_ledger(&svm, &pdas.support_ledger);
    assert_eq!(ledger.support_count, 1);
    assert_eq!(
        ledger.last_supporter_hash,
        next_hash([0u8; 32], &supporter.pubkey(), 1, 0)
    );
    assert_eq!(support_vault_balance(&svm, &PAGE_KEY), zero_rent + SUPPORT);

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 0);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert_eq!(state.inactivity_anchor_ts, now);

    let after = svm.get_account(&supporter.pubkey()).unwrap().lamports;
    assert_eq!(before - after, SUPPORT + meta.fee);
    assert!(has_event(
        &meta,
        &SupportRecorded {
            page_key: PAGE_KEY,
            supporter: supporter.pubkey(),
            supporter_number: 1,
            cycle_number: 0,
            amount_lamports: SUPPORT,
        }
    ));
}

#[test]
fn support_accepts_repeated_supports_from_same_wallet() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let first_time = current_time(&svm);

    let first_meta = send(&mut svm, &supporter, support_ix(&supporter, PAGE_KEY)).unwrap();
    let h1 = next_hash([0u8; 32], &supporter.pubkey(), 1, 0);
    assert_eq!(
        read_ledger(&svm, &pdas.support_ledger).last_supporter_hash,
        h1
    );

    let later = first_time + 100;
    set_time(&mut svm, later);
    let second_meta = send(&mut svm, &supporter, support_ix(&supporter, PAGE_KEY)).unwrap();

    let ledger = read_ledger(&svm, &pdas.support_ledger);
    assert_eq!(ledger.support_count, 2);
    assert_eq!(
        ledger.last_supporter_hash,
        next_hash(h1, &supporter.pubkey(), 2, 0)
    );
    assert_eq!(
        support_vault_balance(&svm, &PAGE_KEY),
        zero_rent + 2 * SUPPORT
    );
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 0);
    assert_eq!(state.inactivity_anchor_ts, later);

    assert!(has_event(
        &first_meta,
        &SupportRecorded {
            page_key: PAGE_KEY,
            supporter: supporter.pubkey(),
            supporter_number: 1,
            cycle_number: 0,
            amount_lamports: SUPPORT,
        }
    ));
    assert!(has_event(
        &second_meta,
        &SupportRecorded {
            page_key: PAGE_KEY,
            supporter: supporter.pubkey(),
            supporter_number: 2,
            cycle_number: 0,
            amount_lamports: SUPPORT,
        }
    ));
}

#[test]
fn support_numbers_supporters_in_order_and_records_cycle() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let first = fund(&mut svm, ACTOR_LAMPORTS);
    let second = fund(&mut svm, ACTOR_LAMPORTS);
    let third = fund(&mut svm, ACTOR_LAMPORTS);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);

    send(&mut svm, &first, support_ix(&first, PAGE_KEY)).unwrap();
    send(&mut svm, &second, support_ix(&second, PAGE_KEY)).unwrap();
    // Support never starts a cycle.
    assert_eq!(read_state(&svm, &pdas.recommendation_state).cycle_number, 0);

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let meta = send(&mut svm, &third, support_ix(&third, PAGE_KEY)).unwrap();

    let h1 = next_hash([0u8; 32], &first.pubkey(), 1, 0);
    let h2 = next_hash(h1, &second.pubkey(), 2, 0);
    let h3 = next_hash(h2, &third.pubkey(), 3, 1);
    let ledger = read_ledger(&svm, &pdas.support_ledger);
    assert_eq!(ledger.support_count, 3);
    assert_eq!(ledger.last_supporter_hash, h3);
    assert_eq!(
        svm.get_account(&pdas.support_vault).unwrap().lamports,
        svm.minimum_balance_for_rent_exemption(0) + 3 * SUPPORT
    );
    assert!(has_event(
        &meta,
        &SupportRecorded {
            page_key: PAGE_KEY,
            supporter: third.pubkey(),
            supporter_number: 3,
            cycle_number: 1,
            amount_lamports: SUPPORT,
        }
    ));
}

#[test]
fn support_is_allowed_active_and_inactive_and_updates_anchor_only_when_total_is_zero() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);

    let activated_at = current_time(&svm);
    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    send(&mut svm, &supporter, support_ix(&supporter, PAGE_KEY)).unwrap();

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);

    let unlock_at = activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let support_at = unlock_at + 500;
    set_time(&mut svm, support_at);
    send(&mut svm, &supporter, support_ix(&supporter, PAGE_KEY)).unwrap();

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert_eq!(state.inactivity_anchor_ts, support_at);
    let ledger = read_ledger(&svm, &pdas.support_ledger);
    assert_eq!(ledger.support_count, 2);
}

#[test]
fn support_rejects_wrong_ledger_wrong_vault_and_uninitialized_page() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    initialize_page(&mut svm, &payer, OTHER_PAGE_KEY);
    let supporter = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let other_pdas = derive_pdas(&OTHER_PAGE_KEY);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    let missing = send(&mut svm, &supporter, support_ix(&supporter, [3u8; 32]));
    assert!(missing.is_err(), "uninitialized page must fail");

    // Account order: supporter, recommendation_state, support_ledger,
    // support_vault, system_program.
    let mut wrong_ledger = support_ix(&supporter, PAGE_KEY);
    wrong_ledger.accounts[2].pubkey = other_pdas.support_ledger;
    assert!(send(&mut svm, &supporter, wrong_ledger).is_err());

    let mut wrong_vault = support_ix(&supporter, PAGE_KEY);
    wrong_vault.accounts[3].pubkey = other_pdas.support_vault;
    assert!(send(&mut svm, &supporter, wrong_vault).is_err());

    let ledger = read_ledger(&svm, &pdas.support_ledger);
    assert_eq!(ledger.support_count, 0);
    assert_eq!(ledger.last_supporter_hash, [0u8; 32]);
    assert_eq!(support_vault_balance(&svm, &PAGE_KEY), zero_rent);
    assert_eq!(support_vault_balance(&svm, &OTHER_PAGE_KEY), zero_rent);
}
