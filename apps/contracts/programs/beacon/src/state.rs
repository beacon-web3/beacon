use anchor_lang::prelude::*;

/// Seeds for per-recommendation PDAs. All accounts use the backend `page_key`
/// as the recommendation namespace.
pub const RECOMMENDATION_SEED: &[u8] = b"recommendation";
pub const STAKE_VAULT_SEED: &[u8] = b"stake_vault";
pub const SUPPORT_VAULT_SEED: &[u8] = b"support_vault";
pub const STAKE_POSITION_SEED: &[u8] = b"stake";
pub const SUPPORT_LEDGER_SEED: &[u8] = b"support_ledger";

/// Per-recommendation cycle, total locked stake, and inactivity anchor.
#[account]
#[derive(InitSpace)]
pub struct RecommendationState {
    pub page_key: [u8; 32],
    pub cycle_number: u64,
    pub total_locked_stake_lamports: u64,
    pub inactivity_anchor_ts: i64,
    pub stake_vault_bump: u8,
    pub support_vault_bump: u8,
    pub bump: u8,
}

/// Per-wallet stake position. Persists at `0` locked lamports after full
/// withdrawal so historical recommender membership survives.
#[account]
#[derive(InitSpace)]
pub struct StakePosition {
    pub page_key: [u8; 32],
    pub recommender: Pubkey,
    pub locked_lamports: u64,
    pub first_locked_at: i64,
    pub last_change_at: i64,
    pub unlock_at: i64,
    pub bump: u8,
}

/// One compact support ledger per recommendation with a rolling hash chain.
#[account]
#[derive(InitSpace)]
pub struct SupportLedger {
    pub support_count: u64,
    pub last_supporter_hash: [u8; 32],
    pub bump: u8,
}
