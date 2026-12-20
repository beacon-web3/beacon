use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze");

#[program]
pub mod beacon {
    use super::*;

    pub fn initialize_recommendation(
        ctx: Context<InitializeRecommendation>,
        page_key: [u8; 32],
    ) -> Result<()> {
        instructions::initialize::initialize_recommendation(ctx, page_key)
    }

    pub fn activate_recommendation(
        ctx: Context<ActivateRecommendation>,
        page_key: [u8; 32],
        amount_lamports: u64,
    ) -> Result<()> {
        instructions::activate::activate_recommendation(ctx, page_key, amount_lamports)
    }

    pub fn top_up_stake(
        ctx: Context<TopUpStake>,
        page_key: [u8; 32],
        amount_lamports: u64,
    ) -> Result<()> {
        instructions::top_up::top_up_stake(ctx, page_key, amount_lamports)
    }

    pub fn withdraw_stake(
        ctx: Context<WithdrawStake>,
        page_key: [u8; 32],
        amount_lamports: u64,
    ) -> Result<()> {
        instructions::withdraw::withdraw_stake(ctx, page_key, amount_lamports)
    }

    pub fn support_recommendation(
        ctx: Context<SupportRecommendation>,
        page_key: [u8; 32],
    ) -> Result<()> {
        instructions::support::support_recommendation(ctx, page_key)
    }
}
