use anchor_lang::prelude::*;

#[error_code]
pub enum BeaconError {
    #[msg("Amount must be greater than zero.")]
    InvalidAmount,
    #[msg("Amount is below the minimum recommender stake.")]
    BelowMinimumStake,
    #[msg("Top-up amount is below the minimum top-up.")]
    TopUpBelowMinimum,
    #[msg("Stake is still locked until the unlock time.")]
    StakeLocked,
    #[msg("Withdrawal would leave a balance below the minimum stake.")]
    DustBalance,
    #[msg("Recommendation already has locked stake; top up the existing position instead.")]
    CycleAlreadyActive,
    #[msg("The inactivity window has not ended yet.")]
    InactivityWindowNotElapsed,
    #[msg("Stake position account is missing.")]
    StakePositionNotFound,
    #[msg("Arithmetic overflow.")]
    Overflow,
}
