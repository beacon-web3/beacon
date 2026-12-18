use anchor_lang::prelude::*;

declare_id!("68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze");

#[program]
pub mod beacon {
    use super::*;

    /// Placeholder instruction for the workspace scaffold.
    /// Replace with real Beacon instructions before deployment.
    pub fn ping(_ctx: Context<Ping>) -> Result<()> {
        msg!("Beacon contract placeholder");
        Ok(())
    }
}

/// Placeholder accounts context with no accounts.
#[derive(Accounts)]
pub struct Ping {}
