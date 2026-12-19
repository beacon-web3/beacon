use anchor_lang::prelude::*;

pub mod constants;
pub mod error;
pub mod events;
pub mod state;

declare_id!("68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze");

#[program]
pub mod beacon {}
