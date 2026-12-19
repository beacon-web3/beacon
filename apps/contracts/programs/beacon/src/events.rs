use anchor_lang::prelude::*;

#[event]
pub struct RecommendationInitialized {
    pub page_key: [u8; 32],
}

#[event]
pub struct RecommendationActivated {
    pub page_key: [u8; 32],
    pub cycle_number: u64,
    pub recommender: Pubkey,
    pub amount_lamports: u64,
}

#[event]
pub struct StakeToppedUp {
    pub page_key: [u8; 32],
    pub recommender: Pubkey,
    pub amount_lamports: u64,
    pub locked_lamports: u64,
    pub cycle_number: u64,
}

#[event]
pub struct StakeWithdrawn {
    pub page_key: [u8; 32],
    pub recommender: Pubkey,
    pub amount_lamports: u64,
    pub remaining_lamports: u64,
    pub total_locked_stake_lamports: u64,
    pub cycle_number: u64,
}

#[event]
pub struct SupportRecorded {
    pub page_key: [u8; 32],
    pub supporter: Pubkey,
    pub supporter_number: u64,
    pub cycle_number: u64,
    pub amount_lamports: u64,
}
