#![allow(dead_code)]

use anchor_lang::{
    prelude::Pubkey,
    solana_program::{instruction::Instruction, system_program},
    AccountDeserialize, AccountSerialize, Event, InstructionData, ToAccountMetas,
};
use beacon::state::{
    RecommendationState, StakePosition, SupportLedger, RECOMMENDATION_SEED, STAKE_POSITION_SEED,
    STAKE_VAULT_SEED, SUPPORT_LEDGER_SEED, SUPPORT_VAULT_SEED,
};
use litesvm::{types::TransactionMetadata, LiteSVM};
use solana_clock::Clock;
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

pub const PAYER_LAMPORTS: u64 = 10_000_000_000;

pub struct Pdas {
    pub recommendation_state: Pubkey,
    pub support_ledger: Pubkey,
    pub stake_vault: Pubkey,
    pub support_vault: Pubkey,
    pub recommendation_state_bump: u8,
    pub support_ledger_bump: u8,
    pub stake_vault_bump: u8,
    pub support_vault_bump: u8,
}

pub fn setup() -> (LiteSVM, Keypair) {
    let mut svm = LiteSVM::new();
    let payer = Keypair::new();
    svm.add_program(
        beacon::ID,
        include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/beacon.so")),
    )
    .unwrap();
    svm.airdrop(&payer.pubkey(), PAYER_LAMPORTS).unwrap();
    (svm, payer)
}

pub fn fund(svm: &mut LiteSVM, lamports: u64) -> Keypair {
    let keypair = Keypair::new();
    svm.airdrop(&keypair.pubkey(), lamports).unwrap();
    keypair
}

pub fn send(
    svm: &mut LiteSVM,
    payer: &Keypair,
    ix: Instruction,
) -> Result<TransactionMetadata, String> {
    svm.expire_blockhash();
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx).map_err(|err| format!("{err:?}"))
}

pub fn current_time(svm: &LiteSVM) -> i64 {
    svm.get_sysvar::<Clock>().unix_timestamp
}

pub fn set_time(svm: &mut LiteSVM, unix_timestamp: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
}

pub fn derive_pdas(page_key: &[u8; 32]) -> Pdas {
    let (recommendation_state, recommendation_state_bump) =
        Pubkey::find_program_address(&[RECOMMENDATION_SEED, page_key.as_ref()], &beacon::ID);
    let (support_ledger, support_ledger_bump) =
        Pubkey::find_program_address(&[SUPPORT_LEDGER_SEED, page_key.as_ref()], &beacon::ID);
    let (stake_vault, stake_vault_bump) =
        Pubkey::find_program_address(&[STAKE_VAULT_SEED, page_key.as_ref()], &beacon::ID);
    let (support_vault, support_vault_bump) =
        Pubkey::find_program_address(&[SUPPORT_VAULT_SEED, page_key.as_ref()], &beacon::ID);
    Pdas {
        recommendation_state,
        support_ledger,
        stake_vault,
        support_vault,
        recommendation_state_bump,
        support_ledger_bump,
        stake_vault_bump,
        support_vault_bump,
    }
}

pub fn derive_position(page_key: &[u8; 32], recommender: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(
        &[STAKE_POSITION_SEED, page_key.as_ref(), recommender.as_ref()],
        &beacon::ID,
    )
}

pub fn initialize_ix(payer: &Keypair, page_key: [u8; 32]) -> Instruction {
    let pdas = derive_pdas(&page_key);
    Instruction::new_with_bytes(
        beacon::ID,
        &beacon::instruction::InitializeRecommendation { page_key }.data(),
        beacon::accounts::InitializeRecommendation {
            payer: payer.pubkey(),
            recommendation_state: pdas.recommendation_state,
            support_ledger: pdas.support_ledger,
            stake_vault: pdas.stake_vault,
            support_vault: pdas.support_vault,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn initialize_page(svm: &mut LiteSVM, payer: &Keypair, page_key: [u8; 32]) {
    let result = send(svm, payer, initialize_ix(payer, page_key));
    assert!(result.is_ok(), "initialize failed: {result:?}");
}

pub fn activate_ix(recommender: &Keypair, page_key: [u8; 32], amount_lamports: u64) -> Instruction {
    let pdas = derive_pdas(&page_key);
    let (stake_position, _) = derive_position(&page_key, &recommender.pubkey());
    Instruction::new_with_bytes(
        beacon::ID,
        &beacon::instruction::ActivateRecommendation {
            page_key,
            amount_lamports,
        }
        .data(),
        beacon::accounts::ActivateRecommendation {
            recommender: recommender.pubkey(),
            recommendation_state: pdas.recommendation_state,
            stake_position,
            stake_vault: pdas.stake_vault,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn top_up_ix(recommender: &Keypair, page_key: [u8; 32], amount_lamports: u64) -> Instruction {
    let pdas = derive_pdas(&page_key);
    let (stake_position, _) = derive_position(&page_key, &recommender.pubkey());
    Instruction::new_with_bytes(
        beacon::ID,
        &beacon::instruction::TopUpStake {
            page_key,
            amount_lamports,
        }
        .data(),
        beacon::accounts::TopUpStake {
            recommender: recommender.pubkey(),
            recommendation_state: pdas.recommendation_state,
            stake_position,
            stake_vault: pdas.stake_vault,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn withdraw_ix(recommender: &Keypair, page_key: [u8; 32], amount_lamports: u64) -> Instruction {
    let pdas = derive_pdas(&page_key);
    let (stake_position, _) = derive_position(&page_key, &recommender.pubkey());
    Instruction::new_with_bytes(
        beacon::ID,
        &beacon::instruction::WithdrawStake {
            page_key,
            amount_lamports,
        }
        .data(),
        beacon::accounts::WithdrawStake {
            recommender: recommender.pubkey(),
            recommendation_state: pdas.recommendation_state,
            stake_position,
            stake_vault: pdas.stake_vault,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn support_ix(supporter: &Keypair, page_key: [u8; 32]) -> Instruction {
    let pdas = derive_pdas(&page_key);
    Instruction::new_with_bytes(
        beacon::ID,
        &beacon::instruction::SupportRecommendation { page_key }.data(),
        beacon::accounts::SupportRecommendation {
            supporter: supporter.pubkey(),
            recommendation_state: pdas.recommendation_state,
            support_ledger: pdas.support_ledger,
            support_vault: pdas.support_vault,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn read_state(svm: &LiteSVM, address: &Pubkey) -> RecommendationState {
    let account = svm.get_account(address).expect("account missing");
    RecommendationState::try_deserialize(&mut account.data.as_slice()).unwrap()
}

pub fn read_ledger(svm: &LiteSVM, address: &Pubkey) -> SupportLedger {
    let account = svm.get_account(address).expect("account missing");
    SupportLedger::try_deserialize(&mut account.data.as_slice()).unwrap()
}

pub fn read_position(svm: &LiteSVM, address: &Pubkey) -> StakePosition {
    let account = svm.get_account(address).expect("account missing");
    StakePosition::try_deserialize(&mut account.data.as_slice()).unwrap()
}

pub fn write_state(svm: &mut LiteSVM, address: &Pubkey, state: &RecommendationState) {
    let mut account = svm.get_account(address).expect("account missing");
    state
        .try_serialize(&mut account.data.as_mut_slice())
        .unwrap();
    svm.set_account(*address, account).unwrap();
}

pub fn write_position(svm: &mut LiteSVM, address: &Pubkey, position: &StakePosition) {
    let mut account = svm.get_account(address).expect("account missing");
    position
        .try_serialize(&mut account.data.as_mut_slice())
        .unwrap();
    svm.set_account(*address, account).unwrap();
}

fn decode_base64(input: &str) -> Vec<u8> {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = Vec::new();
    let mut buffer = 0u32;
    let mut bits = 0u32;
    for byte in input.bytes() {
        if byte == b'=' {
            break;
        }
        let Some(index) = TABLE.iter().position(|c| *c == byte) else {
            continue;
        };
        buffer = (buffer << 6) | index as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buffer >> bits) as u8);
            buffer &= (1 << bits) - 1;
        }
    }
    out
}

pub fn has_event<T: Event>(meta: &TransactionMetadata, expected: &T) -> bool {
    let expected = expected.data();
    meta.logs
        .iter()
        .filter_map(|line| line.strip_prefix("Program data: "))
        .any(|encoded| decode_base64(encoded.trim()) == expected)
}
