use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::constants::{
    INACTIVITY_WINDOW_SECONDS, MIN_RECOMMENDER_STAKE_LAMPORTS, MIN_STAKE_TOP_UP_LAMPORTS,
    STAKE_LOCK_SECONDS,
};
use crate::error::BeaconError;
use crate::events::StakeToppedUp;
use crate::state::{
    RecommendationState, StakePosition, RECOMMENDATION_SEED, STAKE_POSITION_SEED, STAKE_VAULT_SEED,
};

#[derive(Accounts)]
#[instruction(page_key: [u8; 32])]
pub struct TopUpStake<'info> {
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

pub fn top_up_stake(
    ctx: Context<TopUpStake>,
    page_key: [u8; 32],
    amount_lamports: u64,
) -> Result<()> {
    let state = &mut ctx.accounts.recommendation_state;
    let position = &mut ctx.accounts.stake_position;
    let now = Clock::get()?.unix_timestamp;

    if position.locked_lamports >= MIN_RECOMMENDER_STAKE_LAMPORTS {
        require!(
            amount_lamports >= MIN_STAKE_TOP_UP_LAMPORTS,
            BeaconError::TopUpBelowMinimum
        );
    } else {
        // Invariant: a position is either zero or at least the minimum stake.
        require!(
            amount_lamports >= MIN_RECOMMENDER_STAKE_LAMPORTS,
            BeaconError::BelowMinimumStake
        );
        if state.total_locked_stake_lamports == 0 && state.cycle_number > 0 {
            let window_end = state
                .inactivity_anchor_ts
                .checked_add(INACTIVITY_WINDOW_SECONDS)
                .ok_or(BeaconError::Overflow)?;
            require!(now >= window_end, BeaconError::InactivityWindowNotElapsed);
        }
    }

    let locked_lamports = position
        .locked_lamports
        .checked_add(amount_lamports)
        .ok_or(BeaconError::Overflow)?;
    let total_locked_stake_lamports = state
        .total_locked_stake_lamports
        .checked_add(amount_lamports)
        .ok_or(BeaconError::Overflow)?;
    let now_unlock_at = now
        .checked_add(STAKE_LOCK_SECONDS)
        .ok_or(BeaconError::Overflow)?;
    let unlock_at = position.unlock_at.max(now_unlock_at);

    let cycle_number = if state.total_locked_stake_lamports == 0 {
        state.inactivity_anchor_ts = 0;
        state
            .cycle_number
            .checked_add(1)
            .ok_or(BeaconError::Overflow)?
    } else {
        state.cycle_number
    };

    position.locked_lamports = locked_lamports;
    position.last_change_at = now;
    position.unlock_at = unlock_at;

    state.total_locked_stake_lamports = total_locked_stake_lamports;
    state.cycle_number = cycle_number;

    system_program::transfer(
        CpiContext::new(
            system_program::ID,
            system_program::Transfer {
                from: ctx.accounts.recommender.to_account_info(),
                to: ctx.accounts.stake_vault.to_account_info(),
            },
        ),
        amount_lamports,
    )?;

    emit!(StakeToppedUp {
        page_key,
        recommender: ctx.accounts.recommender.key(),
        amount_lamports,
        locked_lamports,
        cycle_number,
    });
    Ok(())
}
