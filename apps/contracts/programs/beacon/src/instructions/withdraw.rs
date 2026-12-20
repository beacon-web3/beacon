use anchor_lang::prelude::*;

use crate::constants::MIN_RECOMMENDER_STAKE_LAMPORTS;
use crate::error::BeaconError;
use crate::events::StakeWithdrawn;
use crate::state::{
    RecommendationState, StakePosition, RECOMMENDATION_SEED, STAKE_POSITION_SEED, STAKE_VAULT_SEED,
};

#[derive(Accounts)]
#[instruction(page_key: [u8; 32])]
pub struct WithdrawStake<'info> {
    #[account(mut)]
    pub recommender: Signer<'info>,
    #[account(
        mut,
        seeds = [RECOMMENDATION_SEED, page_key.as_ref()],
        bump = recommendation_state.bump,
    )]
    pub recommendation_state: Account<'info, RecommendationState>,
    #[account(
        mut,
        seeds = [STAKE_POSITION_SEED, page_key.as_ref(), recommender.key().as_ref()],
        bump = stake_position.bump,
    )]
    pub stake_position: Account<'info, StakePosition>,
    /// CHECK: Zero-data vault PDA owned by this program. Holds only lamports.
    #[account(
        mut,
        seeds = [STAKE_VAULT_SEED, page_key.as_ref()],
        bump = recommendation_state.stake_vault_bump,
    )]
    pub stake_vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn withdraw_stake(
    ctx: Context<WithdrawStake>,
    page_key: [u8; 32],
    amount_lamports: u64,
) -> Result<()> {
    let state = &mut ctx.accounts.recommendation_state;
    let position = &mut ctx.accounts.stake_position;

    require!(
        amount_lamports > 0 && amount_lamports <= position.locked_lamports,
        BeaconError::InvalidAmount
    );

    let now = Clock::get()?.unix_timestamp;
    require!(now >= position.unlock_at, BeaconError::StakeLocked);

    let remaining_lamports = position
        .locked_lamports
        .checked_sub(amount_lamports)
        .ok_or(BeaconError::Overflow)?;
    require!(
        remaining_lamports == 0 || remaining_lamports >= MIN_RECOMMENDER_STAKE_LAMPORTS,
        BeaconError::DustBalance
    );

    let total_locked_stake_lamports = state
        .total_locked_stake_lamports
        .checked_sub(amount_lamports)
        .ok_or(BeaconError::Overflow)?;

    position.locked_lamports = remaining_lamports;
    position.last_change_at = now;

    state.total_locked_stake_lamports = total_locked_stake_lamports;
    if total_locked_stake_lamports == 0 {
        state.inactivity_anchor_ts = now;
    }

    let vault_info = ctx.accounts.stake_vault.to_account_info();
    let recommender_info = ctx.accounts.recommender.to_account_info();
    let vault_lamports = vault_info
        .lamports()
        .checked_sub(amount_lamports)
        .ok_or(BeaconError::Overflow)?;
    **vault_info.try_borrow_mut_lamports()? = vault_lamports;
    let recommender_lamports = recommender_info
        .lamports()
        .checked_add(amount_lamports)
        .ok_or(BeaconError::Overflow)?;
    **recommender_info.try_borrow_mut_lamports()? = recommender_lamports;

    emit!(StakeWithdrawn {
        page_key,
        recommender: ctx.accounts.recommender.key(),
        amount_lamports,
        remaining_lamports,
        total_locked_stake_lamports,
        cycle_number: state.cycle_number,
    });
    Ok(())
}
