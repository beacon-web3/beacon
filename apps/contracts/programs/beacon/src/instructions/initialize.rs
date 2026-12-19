use anchor_lang::prelude::*;

use crate::events::RecommendationInitialized;
use crate::state::{
    RecommendationState, SupportLedger, RECOMMENDATION_SEED, STAKE_VAULT_SEED, SUPPORT_LEDGER_SEED,
    SUPPORT_VAULT_SEED,
};

#[derive(Accounts)]
#[instruction(page_key: [u8; 32])]
pub struct InitializeRecommendation<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + RecommendationState::INIT_SPACE,
        seeds = [RECOMMENDATION_SEED, page_key.as_ref()],
        bump,
    )]
    pub recommendation_state: Account<'info, RecommendationState>,
    #[account(
        init,
        payer = payer,
        space = 8 + SupportLedger::INIT_SPACE,
        seeds = [SUPPORT_LEDGER_SEED, page_key.as_ref()],
        bump,
    )]
    pub support_ledger: Account<'info, SupportLedger>,
    /// CHECK: Zero-data vault PDA owned by this program. Holds only lamports.
    #[account(
        init,
        payer = payer,
        space = 0,
        seeds = [STAKE_VAULT_SEED, page_key.as_ref()],
        bump,
    )]
    pub stake_vault: UncheckedAccount<'info>,
    /// CHECK: Zero-data vault PDA owned by this program. Holds only lamports.
    #[account(
        init,
        payer = payer,
        space = 0,
        seeds = [SUPPORT_VAULT_SEED, page_key.as_ref()],
        bump,
    )]
    pub support_vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn initialize_recommendation(
    ctx: Context<InitializeRecommendation>,
    page_key: [u8; 32],
) -> Result<()> {
    // Anchor `init` zero-fills new accounts, so only stored values are set here.
    let recommendation_state = &mut ctx.accounts.recommendation_state;
    recommendation_state.page_key = page_key;
    recommendation_state.stake_vault_bump = ctx.bumps.stake_vault;
    recommendation_state.support_vault_bump = ctx.bumps.support_vault;
    recommendation_state.bump = ctx.bumps.recommendation_state;

    let support_ledger = &mut ctx.accounts.support_ledger;
    support_ledger.bump = ctx.bumps.support_ledger;

    emit!(RecommendationInitialized { page_key });
    Ok(())
}
