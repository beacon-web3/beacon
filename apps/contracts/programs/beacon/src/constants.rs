//! Accepted MVP amounts and time windows, hardcoded per plan 0022.

/// Minimum locked stake for an active recommender, in lamports (`0.2 SOL`).
pub const MIN_RECOMMENDER_STAKE_LAMPORTS: u64 = 200_000_000;

/// Minimum top-up once a position holds the minimum stake, in lamports
/// (`0.05 SOL`).
pub const MIN_STAKE_TOP_UP_LAMPORTS: u64 = 50_000_000;

/// Fixed support contribution, in lamports (`0.01 SOL`).
pub const SUPPORT_AMOUNT_LAMPORTS: u64 = 10_000_000;

/// Minimum lock time for each deposit, in seconds (14 days).
pub const STAKE_LOCK_SECONDS: i64 = 1_209_600;

/// Window without support before an inactive recommendation can reactivate,
/// in seconds (90 days).
pub const INACTIVITY_WINDOW_SECONDS: i64 = 7_776_000;
