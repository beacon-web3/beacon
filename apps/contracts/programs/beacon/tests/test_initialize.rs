mod common;

use anchor_lang::Space;
use beacon::state::{RecommendationState, SupportLedger};
use common::*;
use solana_signer::Signer;

const PAGE_KEY: [u8; 32] = [7u8; 32];
const OTHER_PAGE_KEY: [u8; 32] = [9u8; 32];

#[test]
fn initialize_creates_expected_accounts_and_state() {
    let (mut svm, payer) = setup();
    let pdas = derive_pdas(&PAGE_KEY);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let state_rent = svm.minimum_balance_for_rent_exemption(8 + RecommendationState::INIT_SPACE);
    let ledger_rent = svm.minimum_balance_for_rent_exemption(8 + SupportLedger::INIT_SPACE);
    let payer_before = svm.get_account(&payer.pubkey()).unwrap().lamports;

    let result = send(&mut svm, &payer, initialize_ix(&payer, PAGE_KEY));
    assert!(result.is_ok(), "initialize failed: {result:?}");

    let state_account = svm.get_account(&pdas.recommendation_state).unwrap();
    assert_eq!(state_account.owner, beacon::ID);
    assert_eq!(
        state_account.data.len(),
        8 + RecommendationState::INIT_SPACE
    );
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.page_key, PAGE_KEY);
    assert_eq!(state.cycle_number, 0);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(state.bump, pdas.recommendation_state_bump);
    assert_eq!(state.stake_vault_bump, pdas.stake_vault_bump);
    assert_eq!(state.support_vault_bump, pdas.support_vault_bump);

    let ledger_account = svm.get_account(&pdas.support_ledger).unwrap();
    assert_eq!(ledger_account.owner, beacon::ID);
    assert_eq!(ledger_account.data.len(), 8 + SupportLedger::INIT_SPACE);
    let ledger = read_ledger(&svm, &pdas.support_ledger);
    assert_eq!(ledger.support_count, 0);
    assert_eq!(ledger.last_supporter_hash, [0u8; 32]);
    assert_eq!(ledger.bump, pdas.support_ledger_bump);

    for vault in [pdas.stake_vault, pdas.support_vault] {
        let account = svm.get_account(&vault).unwrap();
        assert_eq!(account.owner, beacon::ID);
        assert!(account.data.is_empty());
        assert_eq!(account.lamports, zero_rent);
    }

    let payer_after = svm.get_account(&payer.pubkey()).unwrap().lamports;
    let rent_total = zero_rent * 2 + state_rent + ledger_rent;
    assert!(payer_before - payer_after >= rent_total);
}

#[test]
fn initialize_rejects_duplicate_page_key() {
    let (mut svm, payer) = setup();
    let pdas = derive_pdas(&PAGE_KEY);

    assert!(send(&mut svm, &payer, initialize_ix(&payer, PAGE_KEY)).is_ok());
    let state_before = svm.get_account(&pdas.recommendation_state).unwrap();

    let result = send(&mut svm, &payer, initialize_ix(&payer, PAGE_KEY));
    assert!(result.is_err(), "duplicate initialize must fail");

    let state_after = svm.get_account(&pdas.recommendation_state).unwrap();
    assert_eq!(state_after.data, state_before.data);
    assert_eq!(state_after.lamports, state_before.lamports);
}

#[test]
fn initialize_isolates_accounts_per_page_key() {
    let (mut svm, payer) = setup();
    let first = derive_pdas(&PAGE_KEY);
    let second = derive_pdas(&OTHER_PAGE_KEY);
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    assert!(send(&mut svm, &payer, initialize_ix(&payer, PAGE_KEY)).is_ok());
    assert!(send(&mut svm, &payer, initialize_ix(&payer, OTHER_PAGE_KEY)).is_ok());

    assert_ne!(first.recommendation_state, second.recommendation_state);
    assert_ne!(first.support_ledger, second.support_ledger);
    assert_ne!(first.stake_vault, second.stake_vault);
    assert_ne!(first.support_vault, second.support_vault);

    assert_eq!(
        read_state(&svm, &first.recommendation_state).page_key,
        PAGE_KEY
    );
    assert_eq!(
        read_state(&svm, &second.recommendation_state).page_key,
        OTHER_PAGE_KEY
    );

    for vault in [first.stake_vault, second.stake_vault] {
        assert_eq!(svm.get_account(&vault).unwrap().lamports, zero_rent);
    }
}

#[test]
fn initialize_requires_no_admin_signer() {
    let (mut svm, payer) = setup();
    let page_key = [42u8; 32];
    let pdas = derive_pdas(&page_key);

    let result = send(&mut svm, &payer, initialize_ix(&payer, page_key));
    assert!(result.is_ok(), "permissionless init failed: {result:?}");
    assert_eq!(
        read_state(&svm, &pdas.recommendation_state).page_key,
        page_key
    );
}

#[test]
fn initialize_rejects_wrong_vault_accounts() {
    let (mut svm, payer) = setup();
    let other = derive_pdas(&OTHER_PAGE_KEY);

    // Account order: payer, recommendation_state, support_ledger,
    // stake_vault, support_vault, system_program.
    let mut wrong_stake_vault = initialize_ix(&payer, PAGE_KEY);
    wrong_stake_vault.accounts[3].pubkey = other.stake_vault;
    assert!(send(&mut svm, &payer, wrong_stake_vault).is_err());

    let mut swapped_vaults = initialize_ix(&payer, PAGE_KEY);
    swapped_vaults.accounts.swap(3, 4);
    assert!(send(&mut svm, &payer, swapped_vaults).is_err());

    let pdas = derive_pdas(&PAGE_KEY);
    assert!(svm.get_account(&pdas.recommendation_state).is_none());
}
