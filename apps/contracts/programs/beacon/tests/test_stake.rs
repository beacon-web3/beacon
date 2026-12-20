mod common;

use anchor_lang::Space;
use beacon::constants::{
    INACTIVITY_WINDOW_SECONDS, MIN_RECOMMENDER_STAKE_LAMPORTS, MIN_STAKE_TOP_UP_LAMPORTS,
    STAKE_LOCK_SECONDS,
};
use beacon::events::{RecommendationActivated, StakeToppedUp, StakeWithdrawn};
use beacon::state::StakePosition;
use common::*;
use litesvm::LiteSVM;
use solana_signer::Signer;

const PAGE_KEY: [u8; 32] = [7u8; 32];
const OTHER_PAGE_KEY: [u8; 32] = [9u8; 32];
const STAKE: u64 = MIN_RECOMMENDER_STAKE_LAMPORTS;
const TOP_UP: u64 = MIN_STAKE_TOP_UP_LAMPORTS;
const ACTOR_LAMPORTS: u64 = 50_000_000_000;

fn stake_vault_balance(svm: &LiteSVM, page_key: &[u8; 32]) -> u64 {
    let pdas = derive_pdas(page_key);
    svm.get_account(&pdas.stake_vault).unwrap().lamports
}

#[test]
fn activate_creates_position_and_emits_event() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, position_bump) = derive_position(&PAGE_KEY, &recommender.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let now = current_time(&svm);
    let before = svm.get_account(&recommender.pubkey()).unwrap().lamports;

    let meta = send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);

    let position = read_position(&svm, &position_address);
    assert_eq!(position.page_key, PAGE_KEY);
    assert_eq!(position.recommender, recommender.pubkey());
    assert_eq!(position.locked_lamports, STAKE);
    assert_eq!(position.first_locked_at, now);
    assert_eq!(position.last_change_at, now);
    assert_eq!(position.unlock_at, now + STAKE_LOCK_SECONDS);
    assert_eq!(position.bump, position_bump);

    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent + STAKE);
    let after = svm.get_account(&recommender.pubkey()).unwrap().lamports;
    let position_rent = svm.minimum_balance_for_rent_exemption(8 + StakePosition::INIT_SPACE);
    assert!(before - after >= STAKE + position_rent);

    assert!(has_event(
        &meta,
        &RecommendationActivated {
            page_key: PAGE_KEY,
            cycle_number: 1,
            recommender: recommender.pubkey(),
            amount_lamports: STAKE,
        }
    ));
}

#[test]
fn activate_rejects_amount_below_minimum() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    for amount in [0, STAKE - 1] {
        let result = send(
            &mut svm,
            &recommender,
            activate_ix(&recommender, PAGE_KEY, amount),
        );
        assert!(result.is_err(), "amount {amount} must fail");
    }

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 0);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert!(svm.get_account(&position_address).is_none());
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent);
}

#[test]
fn activate_rejects_second_recommender_while_cycle_active() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let first = fund(&mut svm, ACTOR_LAMPORTS);
    let second = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (second_position, _) = derive_position(&PAGE_KEY, &second.pubkey());

    send(&mut svm, &first, activate_ix(&first, PAGE_KEY, STAKE)).unwrap();
    let result = send(&mut svm, &second, activate_ix(&second, PAGE_KEY, STAKE));
    assert!(result.is_err(), "new wallet must not activate active cycle");

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert!(svm.get_account(&second_position).is_none());
}

#[test]
fn activate_requires_inactivity_window_and_follows_latest_anchor() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let first = fund(&mut svm, ACTOR_LAMPORTS);
    let second = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (second_position, _) = derive_position(&PAGE_KEY, &second.pubkey());

    send(&mut svm, &first, activate_ix(&first, PAGE_KEY, STAKE)).unwrap();
    let unlock_at = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    send(&mut svm, &first, withdraw_ix(&first, PAGE_KEY, STAKE)).unwrap();
    let withdrawn_at = current_time(&svm);

    set_time(&mut svm, withdrawn_at + INACTIVITY_WINDOW_SECONDS - 1);
    let result = send(&mut svm, &second, activate_ix(&second, PAGE_KEY, STAKE));
    assert!(result.is_err(), "reactivation before window must fail");

    // A later support moves the inactivity anchor and restarts the window.
    let support_at = withdrawn_at + INACTIVITY_WINDOW_SECONDS / 2;
    {
        let mut state = read_state(&svm, &pdas.recommendation_state);
        state.inactivity_anchor_ts = support_at;
        write_state(&mut svm, &pdas.recommendation_state, &state);
    }
    set_time(&mut svm, withdrawn_at + INACTIVITY_WINDOW_SECONDS);
    let result = send(&mut svm, &second, activate_ix(&second, PAGE_KEY, STAKE));
    assert!(result.is_err(), "updated anchor must extend the window");

    set_time(&mut svm, support_at + INACTIVITY_WINDOW_SECONDS);
    send(&mut svm, &second, activate_ix(&second, PAGE_KEY, STAKE)).unwrap();

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 2);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    let position = read_position(&svm, &second_position);
    assert_eq!(position.locked_lamports, STAKE);
    assert_eq!(
        position.unlock_at,
        support_at + INACTIVITY_WINDOW_SECONDS + STAKE_LOCK_SECONDS
    );
    // Historical position persists at zero after full withdrawal.
    let (first_position, _) = derive_position(&PAGE_KEY, &first.pubkey());
    assert_eq!(read_position(&svm, &first_position).locked_lamports, 0);
}

#[test]
fn top_up_rejects_missing_position_while_cycle_active() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let first = fund(&mut svm, ACTOR_LAMPORTS);
    let second = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);

    send(&mut svm, &first, activate_ix(&first, PAGE_KEY, STAKE)).unwrap();
    let result = send(&mut svm, &second, top_up_ix(&second, PAGE_KEY, STAKE));
    assert!(result.is_err(), "top-up without position must fail");
    let result = send(&mut svm, &second, withdraw_ix(&second, PAGE_KEY, STAKE));
    assert!(result.is_err(), "withdraw without position must fail");

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.cycle_number, 1);
}

#[test]
fn top_up_rejects_below_minimum_for_qualifying_position() {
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
    let before_position = read_position(&svm, &position_address);
    let before_vault = stake_vault_balance(&svm, &PAGE_KEY);

    for amount in [0, TOP_UP - 1] {
        let result = send(
            &mut svm,
            &recommender,
            top_up_ix(&recommender, PAGE_KEY, amount),
        );
        assert!(result.is_err(), "top-up {amount} must fail");
    }

    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, before_position.locked_lamports);
    assert_eq!(position.unlock_at, before_position.unlock_at);
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), before_vault);
}

#[test]
fn top_up_accepts_minimum_and_large_amounts_with_no_cap() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();

    let meta = send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, TOP_UP),
    )
    .unwrap();
    let locked = STAKE + TOP_UP;
    assert!(has_event(
        &meta,
        &StakeToppedUp {
            page_key: PAGE_KEY,
            recommender: recommender.pubkey(),
            amount_lamports: TOP_UP,
            locked_lamports: locked,
            cycle_number: 1,
        }
    ));

    let large = 5_000_000_000;
    send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, large),
    )
    .unwrap();
    let locked = locked + large;

    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, locked);
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, locked);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent + locked);
}

#[test]
fn top_up_extends_unlock_to_now_plus_lock() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let activated_at = current_time(&svm);
    let later = activated_at + 86_400;
    set_time(&mut svm, later);

    send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, TOP_UP),
    )
    .unwrap();

    let mut expected = read_position(&svm, &position_address);
    assert_eq!(expected.unlock_at, later + STAKE_LOCK_SECONDS);
    assert_eq!(expected.last_change_at, later);
    assert_eq!(expected.first_locked_at, activated_at);

    // The stored unlock time wins when it is later than now + 14 days.
    let far_unlock = later + 30 * 86_400;
    expected.unlock_at = far_unlock;
    write_position(&mut svm, &position_address, &expected);

    send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, TOP_UP),
    )
    .unwrap();
    let position = read_position(&svm, &position_address);
    assert_eq!(position.unlock_at, far_unlock);
}

#[test]
fn top_up_allows_historical_recommender_to_restake_in_active_cycle() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let historical = fund(&mut svm, ACTOR_LAMPORTS);
    let active = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (historical_position, _) = derive_position(&PAGE_KEY, &historical.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    let activated_at = current_time(&svm);
    send(
        &mut svm,
        &historical,
        activate_ix(&historical, PAGE_KEY, STAKE),
    )
    .unwrap();
    let unlock_at = activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    send(
        &mut svm,
        &historical,
        withdraw_ix(&historical, PAGE_KEY, STAKE),
    )
    .unwrap();
    let withdrawn_at = current_time(&svm);

    let reactivated_at = withdrawn_at + INACTIVITY_WINDOW_SECONDS;
    set_time(&mut svm, reactivated_at);
    send(&mut svm, &active, activate_ix(&active, PAGE_KEY, STAKE)).unwrap();

    let before = read_position(&svm, &historical_position);
    assert_eq!(before.locked_lamports, 0);

    let top_up_at = reactivated_at + 100;
    set_time(&mut svm, top_up_at);
    let meta = send(
        &mut svm,
        &historical,
        top_up_ix(&historical, PAGE_KEY, STAKE),
    )
    .unwrap();

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 2);
    assert_eq!(state.total_locked_stake_lamports, 2 * STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);

    let position = read_position(&svm, &historical_position);
    assert_eq!(position.locked_lamports, STAKE);
    assert_eq!(position.first_locked_at, activated_at);
    assert_eq!(position.last_change_at, top_up_at);
    assert_eq!(position.unlock_at, top_up_at + STAKE_LOCK_SECONDS);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent + 2 * STAKE);
    assert!(has_event(
        &meta,
        &StakeToppedUp {
            page_key: PAGE_KEY,
            recommender: historical.pubkey(),
            amount_lamports: STAKE,
            locked_lamports: STAKE,
            cycle_number: 2,
        }
    ));
}

#[test]
fn top_up_requires_inactivity_window_when_restarting_inactive_cycle() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());

    let activated_at = current_time(&svm);
    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let unlock_at = activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let withdrawn_at = current_time(&svm);

    set_time(&mut svm, withdrawn_at + INACTIVITY_WINDOW_SECONDS - 1);
    let result = send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, STAKE),
    );
    assert!(result.is_err(), "restart before window must fail");

    let result = send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, STAKE - 1),
    );
    assert!(result.is_err(), "restart below minimum must fail");

    let restart_at = withdrawn_at + INACTIVITY_WINDOW_SECONDS;
    set_time(&mut svm, restart_at);
    send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.cycle_number, 2);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, STAKE);
    assert_eq!(position.first_locked_at, activated_at);
    assert_eq!(position.last_change_at, restart_at);
    assert_eq!(position.unlock_at, restart_at + STAKE_LOCK_SECONDS);
}

#[test]
fn stake_instructions_reject_wrong_vault_and_wrong_signer_position() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    initialize_page(&mut svm, &payer, OTHER_PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let other = fund(&mut svm, ACTOR_LAMPORTS);
    let other_pdas = derive_pdas(&OTHER_PAGE_KEY);

    // Account order: recommender, recommendation_state, stake_position,
    // stake_vault, system_program.
    let mut wrong_vault = activate_ix(&recommender, PAGE_KEY, STAKE);
    wrong_vault.accounts[3].pubkey = other_pdas.stake_vault;
    assert!(send(&mut svm, &recommender, wrong_vault).is_err());

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();

    let mut wrong_top_up_vault = top_up_ix(&recommender, PAGE_KEY, TOP_UP);
    wrong_top_up_vault.accounts[3].pubkey = other_pdas.stake_vault;
    assert!(send(&mut svm, &recommender, wrong_top_up_vault).is_err());

    // Another signer cannot use the first recommender's position account.
    let (recommender_position, _) = derive_position(&PAGE_KEY, &recommender.pubkey());
    let mut wrong_signer = top_up_ix(&other, PAGE_KEY, TOP_UP);
    wrong_signer.accounts[2].pubkey = recommender_position;
    assert!(send(&mut svm, &other, wrong_signer).is_err());

    assert_eq!(
        read_state(&svm, &derive_pdas(&PAGE_KEY).recommendation_state).total_locked_stake_lamports,
        STAKE
    );
}

#[test]
fn withdraw_rejects_before_unlock() {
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
    let before_position = read_position(&svm, &position_address);
    let before_vault = stake_vault_balance(&svm, &PAGE_KEY);

    let result = send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, STAKE),
    );
    assert!(result.is_err(), "withdraw before unlock must fail");

    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, STAKE);
    assert_eq!(position.unlock_at, before_position.unlock_at);
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), before_vault);
}

#[test]
fn withdraw_rejects_zero_and_above_locked_amounts() {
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
    let unlock_at = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    let before_vault = stake_vault_balance(&svm, &PAGE_KEY);

    for amount in [0, STAKE + 1, u64::MAX] {
        let result = send(
            &mut svm,
            &recommender,
            withdraw_ix(&recommender, PAGE_KEY, amount),
        );
        assert!(result.is_err(), "withdraw {amount} must fail");
    }

    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, STAKE);
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), before_vault);
}

#[test]
fn withdraw_rejects_partial_withdrawal_that_leaves_dust() {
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
    let unlock_at = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    let before_vault = stake_vault_balance(&svm, &PAGE_KEY);

    for amount in [1, STAKE / 2] {
        let result = send(
            &mut svm,
            &recommender,
            withdraw_ix(&recommender, PAGE_KEY, amount),
        );
        assert!(result.is_err(), "dust withdrawal {amount} must fail");
    }

    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, STAKE);
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), before_vault);
}

#[test]
fn withdraw_allows_partial_withdrawal_above_minimum() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);
    let extra = 300_000_000;

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let activated_at = current_time(&svm);
    send(
        &mut svm,
        &recommender,
        top_up_ix(&recommender, PAGE_KEY, extra),
    )
    .unwrap();

    let unlock_at = activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    // Withdrawing the extra amount leaves exactly the minimum stake.
    let amount = extra;
    let remaining = STAKE;
    let before = svm.get_account(&recommender.pubkey()).unwrap().lamports;
    let meta = send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, amount),
    )
    .unwrap();

    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, remaining);
    assert_eq!(position.first_locked_at, activated_at);
    assert_eq!(position.last_change_at, unlock_at);
    assert_eq!(position.unlock_at, unlock_at);

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, remaining);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent + remaining);

    let after = svm.get_account(&recommender.pubkey()).unwrap().lamports;
    assert_eq!(after - before + meta.fee, amount);
    assert!(has_event(
        &meta,
        &StakeWithdrawn {
            page_key: PAGE_KEY,
            recommender: recommender.pubkey(),
            amount_lamports: amount,
            remaining_lamports: remaining,
            total_locked_stake_lamports: remaining,
            cycle_number: 1,
        }
    ));
}

#[test]
fn withdraw_allows_full_withdrawal_and_keeps_position_at_zero() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (position_address, _) = derive_position(&PAGE_KEY, &recommender.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    send(
        &mut svm,
        &recommender,
        activate_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();
    let activated_at = current_time(&svm);
    let unlock_at = activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    let before = svm.get_account(&recommender.pubkey()).unwrap().lamports;

    let meta = send(
        &mut svm,
        &recommender,
        withdraw_ix(&recommender, PAGE_KEY, STAKE),
    )
    .unwrap();

    let position_account = svm.get_account(&position_address).unwrap();
    assert_eq!(position_account.owner, beacon::ID);
    let position = read_position(&svm, &position_address);
    assert_eq!(position.locked_lamports, 0);
    assert_eq!(position.first_locked_at, activated_at);
    assert_eq!(position.last_change_at, unlock_at);
    assert_eq!(position.unlock_at, unlock_at);

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert_eq!(state.cycle_number, 1);
    assert_eq!(state.inactivity_anchor_ts, unlock_at);
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent);

    let after = svm.get_account(&recommender.pubkey()).unwrap().lamports;
    assert_eq!(after - before + meta.fee, STAKE);
    assert!(has_event(
        &meta,
        &StakeWithdrawn {
            page_key: PAGE_KEY,
            recommender: recommender.pubkey(),
            amount_lamports: STAKE,
            remaining_lamports: 0,
            total_locked_stake_lamports: 0,
            cycle_number: 1,
        }
    ));
}

#[test]
fn withdraw_sets_inactivity_anchor_only_when_total_becomes_zero() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    let first = fund(&mut svm, ACTOR_LAMPORTS);
    let second = fund(&mut svm, ACTOR_LAMPORTS);
    let pdas = derive_pdas(&PAGE_KEY);
    let (first_position_address, _) = derive_position(&PAGE_KEY, &first.pubkey());
    let (second_position_address, _) = derive_position(&PAGE_KEY, &second.pubkey());
    let zero_rent = svm.minimum_balance_for_rent_exemption(0);

    // Cycle 1: first activates and fully withdraws after unlock.
    send(&mut svm, &first, activate_ix(&first, PAGE_KEY, STAKE)).unwrap();
    let first_unlock = current_time(&svm) + STAKE_LOCK_SECONDS;
    set_time(&mut svm, first_unlock);
    send(&mut svm, &first, withdraw_ix(&first, PAGE_KEY, STAKE)).unwrap();
    assert_eq!(
        read_state(&svm, &pdas.recommendation_state).inactivity_anchor_ts,
        first_unlock
    );

    // Cycle 2: second activates after the window; first re-stakes while active.
    let second_activated_at = first_unlock + INACTIVITY_WINDOW_SECONDS;
    set_time(&mut svm, second_activated_at);
    send(&mut svm, &second, activate_ix(&second, PAGE_KEY, STAKE)).unwrap();
    send(&mut svm, &first, top_up_ix(&first, PAGE_KEY, STAKE)).unwrap();
    send(&mut svm, &first, top_up_ix(&first, PAGE_KEY, STAKE)).unwrap();
    assert_eq!(
        read_state(&svm, &pdas.recommendation_state).total_locked_stake_lamports,
        3 * STAKE
    );
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent + 3 * STAKE);

    // Partial withdrawal keeps a positive total: anchor stays at zero.
    let unlock_at = second_activated_at + STAKE_LOCK_SECONDS;
    set_time(&mut svm, unlock_at);
    let partial = 100_000_000;
    send(&mut svm, &first, withdraw_ix(&first, PAGE_KEY, partial)).unwrap();
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, 3 * STAKE - partial);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(
        stake_vault_balance(&svm, &PAGE_KEY),
        zero_rent + 3 * STAKE - partial
    );

    // First fully withdraws: second still has stake, so anchor stays at zero.
    let first_remaining = 2 * STAKE - partial;
    send(
        &mut svm,
        &first,
        withdraw_ix(&first, PAGE_KEY, first_remaining),
    )
    .unwrap();
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(state.cycle_number, 2);
    assert_eq!(
        read_position(&svm, &first_position_address).locked_lamports,
        0
    );
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent + STAKE);

    // Last stake leaves: anchor is set to now and the position stays at zero.
    send(&mut svm, &second, withdraw_ix(&second, PAGE_KEY, STAKE)).unwrap();
    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, 0);
    assert_eq!(state.cycle_number, 2);
    assert_eq!(state.inactivity_anchor_ts, unlock_at);
    assert_eq!(
        read_position(&svm, &second_position_address).locked_lamports,
        0
    );
    assert_eq!(stake_vault_balance(&svm, &PAGE_KEY), zero_rent);
}

#[test]
fn withdraw_rejects_wrong_vault_and_wrong_signer() {
    let (mut svm, payer) = setup();
    initialize_page(&mut svm, &payer, PAGE_KEY);
    initialize_page(&mut svm, &payer, OTHER_PAGE_KEY);
    let recommender = fund(&mut svm, ACTOR_LAMPORTS);
    let other = fund(&mut svm, ACTOR_LAMPORTS);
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

    // Account order: recommender, recommendation_state, stake_position,
    // stake_vault, system_program.
    let mut wrong_vault = withdraw_ix(&recommender, PAGE_KEY, STAKE);
    wrong_vault.accounts[3].pubkey = other_pdas.stake_vault;
    assert!(send(&mut svm, &recommender, wrong_vault).is_err());

    let mut wrong_signer = withdraw_ix(&other, PAGE_KEY, STAKE);
    wrong_signer.accounts[2].pubkey = position_address;
    assert!(send(&mut svm, &other, wrong_signer).is_err());

    let state = read_state(&svm, &pdas.recommendation_state);
    assert_eq!(state.total_locked_stake_lamports, STAKE);
    assert_eq!(state.inactivity_anchor_ts, 0);
    assert_eq!(
        read_position(&svm, &position_address).locked_lamports,
        STAKE
    );
    assert_eq!(
        stake_vault_balance(&svm, &PAGE_KEY),
        svm.minimum_balance_for_rent_exemption(0) + STAKE
    );
}
