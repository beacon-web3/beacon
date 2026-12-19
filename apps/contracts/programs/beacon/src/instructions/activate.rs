use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::constants::{
    INACTIVITY_WINDOW_SECONDS, MIN_RECOMMENDER_STAKE_LAMPORTS, STAKE_LOCK_SECONDS,
};
use crate::error::BeaconError;
use crate::events::RecommendationActivated;
use crate::state::{
    RecommendationState, StakePosition, RECOMMENDATION_SEED, STAKE_POSITION_SEED, STAKE_VAULT_SEED,
};

#[derive(Accounts)]
#[instruction(page_key: [u8; 32])]
pub struct ActivateRecommendation<'info> {
    #[account(mut)]
    pub recommender: Signer<'info>,
    #[account(
        mut,
        seeds = [RECOMMENDATION_SEED, page_key.as_ref()],
        bump = recommendation_state.bump,
    )]
    pub recommendation_state: Account<'info, RecommendationState>,
    #[account(
        init,
        payer = recommender,
        space = 8 + StakePosition::INIT_SPACE,
        seeds = [STAKE_POSITION_SEED, page_key.as_ref(), recommender.key().as_ref()],
        bump,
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

pub fn activate_recommendation(
    ctx: Context<ActivateRecommendation>,
    page_key: [u8; 32],
    amount_lamports: u64,
) -> Result<()> {
    require!(
        amount_lamports >= MIN_RECOMMENDER_STAKE_LAMPORTS,
        BeaconError::BelowMinimumStake
    );

    let state = &mut ctx.accounts.recommendation_state;
    require!(
        state.total_locked_stake_lamports == 0,
        BeaconError::CycleAlreadyActive
    );

    let now = Clock::get()?.unix_timestamp;
    if state.cycle_number > 0 {
        let window_end = state
            .inactivity_anchor_ts
            .checked_add(INACTIVITY_WINDOW_SECONDS)
            .ok_or(BeaconError::Overflow)?;
        require!(now >= window_end, BeaconError::InactivityWindowNotElapsed);
    }

    let unlock_at = now
        .checked_add(STAKE_LOCK_SECONDS)
        .ok_or(BeaconError::Overflow)?;
    let cycle_number = state
        .cycle_number
        .checked_add(1)
        .ok_or(BeaconError::Overflow)?;
    let recommender = ctx.accounts.recommender.key();

    let position = &mut ctx.accounts.stake_position;
    position.page_key = page_key;
    position.recommender = recommender;
    position.locked_lamports = amount_lamports;
    position.first_locked_at = now;
    position.last_change_at = now;
    position.unlock_at = unlock_at;
    position.bump = ctx.bumps.stake_position;

    state.total_locked_stake_lamports = amount_lamports;
    state.cycle_number = cycle_number;
    state.inactivity_anchor_ts = 0;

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

    emit!(RecommendationActivated {
        page_key,
        cycle_number,
        recommender,
        amount_lamports,
    });
    Ok(())
}
