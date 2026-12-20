use anchor_lang::prelude::*;
use anchor_lang::system_program;
use sha2::{Digest, Sha256};

use crate::constants::SUPPORT_AMOUNT_LAMPORTS;
use crate::error::BeaconError;
use crate::events::SupportRecorded;
use crate::state::{
    RecommendationState, SupportLedger, RECOMMENDATION_SEED, SUPPORT_LEDGER_SEED,
    SUPPORT_VAULT_SEED,
};

#[derive(Accounts)]
#[instruction(page_key: [u8; 32])]
pub struct SupportRecommendation<'info> {
    #[account(mut)]
    pub supporter: Signer<'info>,
    #[account(
        mut,
        seeds = [RECOMMENDATION_SEED, page_key.as_ref()],
        bump = recommendation_state.bump,
    )]
    pub recommendation_state: Account<'info, RecommendationState>,
    #[account(
        mut,
        seeds = [SUPPORT_LEDGER_SEED, page_key.as_ref()],
        bump = support_ledger.bump,
    )]
    pub support_ledger: Account<'info, SupportLedger>,
    /// CHECK: Zero-data vault PDA owned by this program. Holds only lamports.
    #[account(
        mut,
        seeds = [SUPPORT_VAULT_SEED, page_key.as_ref()],
        bump = recommendation_state.support_vault_bump,
    )]
    pub support_vault: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn support_recommendation(
    ctx: Context<SupportRecommendation>,
    page_key: [u8; 32],
) -> Result<()> {
    let state = &mut ctx.accounts.recommendation_state;
    let ledger = &mut ctx.accounts.support_ledger;

    let supporter = ctx.accounts.supporter.key();
    let supporter_number = ledger
        .support_count
        .checked_add(1)
        .ok_or(BeaconError::Overflow)?;
    let cycle_number = state.cycle_number;
    let amount_lamports = SUPPORT_AMOUNT_LAMPORTS;

    let hash = Sha256::new()
        .chain_update(ledger.last_supporter_hash)
        .chain_update(supporter.as_ref())
        .chain_update(supporter_number.to_le_bytes())
        .chain_update(cycle_number.to_le_bytes())
        .chain_update(amount_lamports.to_le_bytes())
        .finalize();
    ledger.last_supporter_hash = hash.into();
    ledger.support_count = supporter_number;

    if state.total_locked_stake_lamports == 0 {
        state.inactivity_anchor_ts = Clock::get()?.unix_timestamp;
    }

    system_program::transfer(
        CpiContext::new(
            system_program::ID,
            system_program::Transfer {
                from: ctx.accounts.supporter.to_account_info(),
                to: ctx.accounts.support_vault.to_account_info(),
            },
        ),
        amount_lamports,
    )?;

    emit!(SupportRecorded {
        page_key,
        supporter,
        supporter_number,
        cycle_number,
        amount_lamports,
    });
    Ok(())
}
