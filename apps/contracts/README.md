# Beacon Contracts

Anchor workspace for Beacon's Solana programs.

Workspace setup:

- Anchor CLI 1.2.2, Solana CLI 3.1.10, Rust 1.89.0
  (`rust-toolchain.toml`).
- Program crate: `programs/beacon`.
- Placeholder program ID: `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`,
  configured for `devnet`.
- Provider: `devnet` with wallet `~/.config/solana/id.json`.

Current status:

- The workspace builds and tests a placeholder program.
- `ping` only logs a message and changes no state. It is scaffold code, not
  Beacon contract behavior. Replace it with reviewed Beacon program logic
  before any real deployment.
- The current program ID belongs to the placeholder program. No real Beacon
  program IDs or mainnet deployment addresses are defined yet.
- The program keypair in `target/deploy/` stays local and is not committed.

Implementation boundaries:

- Do not treat this directory as a source of deployed contract behavior.
- Before adding contract code, align the implementation with the product specs in `docs/product/`, tokenomics drafts in `docs/tokenomics/`, and architecture direction in `docs/architecture/system-design.md`.
- Do not introduce reward, staking, treasury, badge, or governance mechanics beyond the documented specs.

## Commands

Run from `apps/contracts/`:

```bash
anchor build
anchor test
anchor program deploy
```

Set `NO_DNA=1` before these commands in non-interactive or agent shells.

On a fresh clone, run `anchor build` to create the local program keypair, then
`anchor keys sync` to update the program ID in source and `Anchor.toml`, then
`anchor build` again.

`anchor program deploy` targets devnet and spends devnet SOL from the devnet wallet
`Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw`
([explorer](https://explorer.solana.com/address/Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw?cluster=devnet)).
