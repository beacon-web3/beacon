#![allow(dead_code)]

use anchor_lang::{
    prelude::Pubkey,
    solana_program::{instruction::Instruction, system_program},
    AccountDeserialize, InstructionData, ToAccountMetas,
};
use beacon::state::{
    RecommendationState, SupportLedger, RECOMMENDATION_SEED, STAKE_VAULT_SEED, SUPPORT_LEDGER_SEED,
    SUPPORT_VAULT_SEED,
};
use litesvm::LiteSVM;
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

pub fn send(svm: &mut LiteSVM, payer: &Keypair, ix: Instruction) -> Result<(), String> {
    let blockhash = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &blockhash);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx)
        .map(|_| ())
        .map_err(|err| format!("{err:?}"))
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

pub fn read_state(svm: &LiteSVM, address: &Pubkey) -> RecommendationState {
    let account = svm.get_account(address).expect("account missing");
    RecommendationState::try_deserialize(&mut account.data.as_slice()).unwrap()
}

pub fn read_ledger(svm: &LiteSVM, address: &Pubkey) -> SupportLedger {
    let account = svm.get_account(address).expect("account missing");
    SupportLedger::try_deserialize(&mut account.data.as_slice()).unwrap()
}
