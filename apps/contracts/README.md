# Beacon Contracts

Anchor workspace for Beacon's Solana custody and accounting program on devnet.

Workspace setup:

- Anchor CLI 1.2.2, Solana CLI 3.1.10, Rust 1.89.0
  (`rust-toolchain.toml`).
- Program crate: `programs/beacon`.
- Program ID: `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`, configured for
  `devnet`.
- Upgrade authority: `Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw`.
- Provider: `devnet` with wallet `~/.config/solana/id.json`.

## Program

The `beacon` program holds MVP curator stake and fixed support contributions in
program-controlled accounts (PDAs). It records stake positions and one support
ledger per recommendation. It does not pay rewards, split treasury funds, mint
badges, or stake SOL for yield.

Constants (hardcoded, per plan 0022):

| Constant | Value |
| --- | --- |
| `MIN_RECOMMENDER_STAKE_LAMPORTS` | `200_000_000` (`0.2 SOL`) |
| `MIN_STAKE_TOP_UP_LAMPORTS` | `50_000_000` (`0.05 SOL`) |
| `SUPPORT_AMOUNT_LAMPORTS` | `10_000_000` (`0.01 SOL`) |
| `STAKE_LOCK_SECONDS` | `1_209_600` (14 days) |
| `INACTIVITY_WINDOW_SECONDS` | `7_776_000` (90 days) |

All accounts use a 32-byte `page_key` as the recommendation namespace.

| Account | Seeds | Purpose |
| --- | --- | --- |
| `RecommendationState` | `["recommendation", page_key]` | Cycle number, total locked stake, inactivity anchor, vault bumps. |
| `StakeVault` | `["stake_vault", page_key]` | Holds the rent-exempt reserve plus all locked curator stake. |
| `SupportVault` | `["support_vault", page_key]` | Holds the rent-exempt reserve plus support contributions. |
| `StakePosition` | `["stake", page_key, recommender]` | Per-wallet locked stake, first lock time, last change time, unlock time. Stays at `0` locked SOL after full withdrawal. |
| `SupportLedger` | `["support_ledger", page_key]` | Support counter and rolling SHA-256 hash chain over supporters. |

Instructions:

| Instruction | Signer | Behavior |
| --- | --- | --- |
| `initialize_recommendation(page_key)` | Payer | Permissionless on devnet. Creates state, support ledger, stake vault, and support vault, and funds their rent-exempt reserves. |
| `activate_recommendation(page_key, amount_lamports)` | Recommender | Starts or restarts a cycle when the recommendation is inactive and eligible. Requires at least `0.2 SOL`, creates a `StakePosition`, and sets `unlock_at = max(existing, now + 14 days)`. |
| `top_up_stake(page_key, amount_lamports)` | Recommender | Adds stake to an existing position. Requires at least `0.05 SOL` above a qualifying balance, or at least `0.2 SOL` from zero. Extends `unlock_at = max(existing, now + 14 days)`. |
| `withdraw_stake(page_key, amount_lamports)` | Recommender | Returns stake after `unlock_at`. The remaining balance must be `0` or at least `0.2 SOL`. Sets the inactivity anchor when total locked stake becomes zero. |
| `support_recommendation(page_key)` | Supporter | Transfers exactly `0.01 SOL` to `SupportVault`, increments the support counter, and updates the rolling ledger hash. Allowed while active or inactive; never starts a cycle. |

Events: `RecommendationInitialized`, `RecommendationActivated`, `StakeToppedUp`,
`StakeWithdrawn`, `SupportRecorded`.

## Devnet boundaries

- Devnet only. Mainnet is blocked until a separate accepted decision defines the
  upgrade and governance authority model (ADR 0028).
- Page initialization is permissionless on devnet only. Before mainnet, page
  initialization and activation need a backend authority signature.
- `SupportVault` has no release, refund, reward, or withdrawal instruction on
  devnet. Support contributions stay in the vault until a later approved plan
  defines release rules.
- The backend API enforces one support per wallet. The program accepts a
  repeated on-chain support from the same wallet.
- Reward payouts, milestone evaluation, treasury splits, badges, moderation,
  and duplicate detection are out of scope.
- The backend still uses placeholder program ID and PDA hints. Do not wire
  frontend transactions to this program until a follow-up integration plan
  updates them and adds a stored `page_key`.

Implementation guardrails:

- Align contract code with `docs/product/`, `docs/tokenomics/`, and
  `docs/architecture/system-design.md`.
- Do not introduce reward, staking, treasury, badge, or governance mechanics
  beyond the documented specs.
- The program keypair in `target/deploy/` stays local and is not committed.

## Commands

Run from `apps/contracts/`:

```bash
NO_DNA=1 anchor build
cargo test
cargo fmt --check
cargo clippy --all-targets -- -D warnings
NO_DNA=1 anchor program deploy
```

`anchor build` builds the program and its IDL. `cargo test` runs the LiteSVM
integration tests locally with no validator. Run `anchor build` after program
source edits before `cargo test`. In this workspace `anchor test` targets devnet
and can upgrade the deployed program, so use `cargo test` for local tests.

`anchor program deploy` upgrades the program on devnet and spends devnet SOL
from the devnet wallet
`Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw`
([explorer](https://explorer.solana.com/address/Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw?cluster=devnet)).

On a fresh clone, run `anchor build` to create the local program keypair, then
`anchor keys sync` to update the program ID in source and `Anchor.toml`, then
`anchor build` again.

After a deploy, check the program account and upgrade authority:

```bash
solana program show 68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze --url devnet
```

Program explorer link (devnet):
https://explorer.solana.com/address/68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze?cluster=devnet
