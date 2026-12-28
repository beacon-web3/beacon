# Plan: MVP Curator Stake and Support Custody Program

## Status

Completed

## Linked Specs

- `docs/product/mvp.md` — minimum curator stake `0.2 SOL` for at least two
  weeks, no deposit cap, fixed `0.01 SOL` support, inactive cycle rules.
- `docs/product/assumptions.md` — accepted stake, top-up, support, inactivity,
  and custody assumptions.
- `docs/product/open-questions.md` — unresolved on-chain boundary, PDA design,
  lock/top-up timing, reward/treasury parameters, and authority questions.
- `docs/product/user-stories.md` — Curator, Reactivator, Supporter acceptance
  criteria.
- `docs/tokenomics/rewards.md` — draft support and milestone model (payout rules
  are not implemented by this plan).
- `docs/tokenomics/staking.md` — locked recommender stake custody rules (yield
  staking is out of scope).
- `docs/architecture/system-design.md` — on-chain/off-chain responsibilities,
  program-controlled custody, untrusted input rule.
- `docs/decisions/0008-trust-minimized-protocol-custody.md` — program-controlled
  PDA custody direction.
- `docs/decisions/0011-hybrid-recommendation-lifecycle.md` — one active cycle,
  historical recommenders, additional stake rights.
- `docs/decisions/0013-recommendation-inactivity-window.md` — no active
  recommender plus `90 days` without support.
- `docs/decisions/0014-reactivation-moderation-policy.md` — review-blocked
  reactivation stays an off-chain gate.
- `docs/decisions/0015-minimum-recommender-stake-no-deposit-cap.md` — minimum
  stake and no deposit cap.
- `docs/decisions/0017-recommender-stake-balance-and-top-up-minimums.md` —
  `0 SOL` or at least `0.2 SOL`; `0.05 SOL` minimum top-ups; no dust balances.
- `docs/decisions/0018-fixed-support-contribution.md` — fixed `0.01 SOL`
  support contribution.
- `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md` — no indexer in
  MVP; Django verifies transactions on demand.
- `docs/decisions/0024-linear-reward-weighting-across-recommender-stake.md` —
  store raw locked amounts only; do not encode reward formulas.
- `docs/decisions/0027-mvp-custody-program-page-binding-and-top-up-lock.md` —
  accepted top-up lock rule and devnet `page_key` binding.
- `docs/decisions/0028-mvp-custody-program-support-ledger-vault-hold-and-rollout-boundaries.md` —
  accepted support ledger, devnet-only support vault hold, devnet program ID
  reuse, and mainnet authority and page-gate boundaries.
- `plans/0018-recommendation-lifecycle-api.md` — backend lifecycle and
  placeholder Solana hints.
- `apps/contracts/programs/beacon/` — current Anchor workspace with the `ping`
  placeholder.

## Objective

Replace the `ping` placeholder in `programs/beacon` with Beacon's first real
Solana program: a program-controlled custody and accounting program for MVP
curator stake and fixed support contributions on devnet.

The program holds curator stake principal in a stake vault PDA, holds fixed
`0.01 SOL` support contributions in a support vault PDA, enforces the accepted
minimum stake, top-up, withdrawal, lock, and inactivity rules, and records stake
positions and one compact support ledger per recommendation on-chain. It does not pay rewards, split treasury
funds, mint badges, or stake SOL for yield.

## Scope

In scope:

- One Anchor program crate, `programs/beacon`, replacing the `ping` instruction.
- PDA accounts for per-recommendation state, stake vault, support vault,
  support ledger, and stake positions.
- Curator stake custody instructions:
  - `initialize_recommendation`
  - `activate_recommendation`
  - `top_up_stake`
  - `withdraw_stake`
- Fixed support deposit instruction:
  - `support_recommendation`
- Program constants for the accepted MVP amounts and time windows. No admin
  config account and no admin instruction in this plan.
- Anchor events for state changes.
- LiteSVM integration tests for success paths, failure paths, account
  validation, sequential support numbering, time windows, and vault accounting
  invariants.
- Update `apps/contracts/README.md`, `CHANGELOG.md`, and devnet deployment
  after tests pass.

Out of scope:

- Reward payouts, milestone evaluation, reward split formulas, anti-farming
  thresholds, or any use of the linear reward-weighting formula. The program
  only stores raw locked amounts.
- Treasury split, Community Treasury and Operating Reserve transfers, or any
  treasury withdrawal instruction. Support contributions stay in the
  program-controlled support vault with no release path during devnet
  validation only; mainnet stays blocked until a later approved plan defines
  release rules (ADR 0028).
- Badge minting, badge metadata, badge transfers, or reputation scoring.
- Native SOL staking, validator delegation, staking yield, or DeFi strategies.
- Duplicate detection, canonical page identity, moderation, review blockers,
  or any book metadata on-chain. Those remain off-chain concerns.
- Frontend transaction building, wallet signing UI, Django RPC verification,
  API hints, and event indexing. A follow-up integration plan must add a stored
  `Recommendation.page_key`, align `apps/api/recommendations/views/core.py`
  (currently placeholder program ID and PDA hints), and wire frontend
  transactions to this program.
- Partial withdrawals below the minimum: the program rejects withdrawals that
  would leave a dust balance; full withdrawal and partial withdrawals that keep
  at least `0.2 SOL` locked are supported.
- Public launch, mainnet deployment, multisig control, or security audit sign-off.

## Dependencies

- Product decisions:
  - Accepted: `0.2 SOL` minimum stake, two-week minimum lock, no deposit cap,
    `0.05 SOL` minimum top-up, `0.01 SOL` fixed support, `0 SOL` or at least
    `0.2 SOL` balances, no active recommender plus `90 days` without support
    for inactivity, hybrid lifecycle, linear weighting principle.
  - Accepted by ADR 0027: every activation, reactivation, or top-up extends the
    whole position unlock time to `max(existing_unlock_at, now + 14 days)`;
    devnet page binding uses a random 32-byte backend `page_key` with
    permissionless initialization.
  - Accepted by ADR 0028 for devnet only: one `SupportLedger` PDA with a
    rolling SHA-256 hash chain replaces per-supporter `SupportRecord` accounts;
    the backend API enforces one support per wallet; `SupportVault` holds
    support contributions with no release path; the current devnet program ID
    and upgrade authority are reused; mainnet is blocked until a separate
    authority decision; page initialization requires a backend authority
    signature before mainnet.
  - Still proposed for launch: the program-controlled custody direction (ADR
    0008) stays draft, and the full mainnet authority model is out of scope.
- Technical decisions:
  - Anchor 1.2.2, Solana CLI 3.1.10, Rust 1.89.0 in `apps/contracts/`.
  - LiteSVM Rust tests with no local validator (`skip_local_validator = true`).
  - Existing devnet wallet `Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw` and
    program ID `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze` are reused for the
    devnet upgrade only (ADR 0028).
- Blocking open questions:
  - None. ADR 0027 and ADR 0028 resolve the remaining questions for devnet.
    Mainnet stays out of scope until a separate authority decision and the
    pre-mainnet page authorization gate are approved.

## Proposed Design

ADR 0027 accepts the top-up lock rule and the devnet `page_key` binding. ADR
0028 accepts the support ledger, the devnet-only support vault hold, the devnet
program ID reuse, and the mainnet authority and page-gate boundaries.

### Constants

Hardcode the accepted MVP values in the program. Changing them later requires a
program upgrade. Per ADR 0028, the devnet upgrade authority stays a single
devnet wallet, and the governance and upgrade authority model is defined by a
separate decision before mainnet.

| Constant | Value | Source |
| --- | --- | --- |
| `MIN_RECOMMENDER_STAKE_LAMPORTS` | `200_000_000` (`0.2 SOL`) | ADR 0015, ADR 0017 |
| `MIN_STAKE_TOP_UP_LAMPORTS` | `50_000_000` (`0.05 SOL`) | ADR 0017 |
| `SUPPORT_AMOUNT_LAMPORTS` | `10_000_000` (`0.01 SOL`) | ADR 0018 |
| `STAKE_LOCK_SECONDS` | `1_209_600` (14 days) | MVP spec |
| `INACTIVITY_WINDOW_SECONDS` | `7_776_000` (90 days) | ADR 0013 |

### Account Model

All accounts are program-derived accounts (PDAs). Users never hold private keys
for vaults. Per ADR 0027, `page_key` is a random 32-byte key generated by the
backend when it creates a canonical recommendation page and stored with that
page. On-chain PDAs use `page_key` as the recommendation namespace. Page
initialization is permissionless for devnet only. Per ADR 0028, page
initialization and activation require a backend authority signature before
mainnet; key custody and rotation are defined by a later pre-mainnet decision.

| Account | Seeds | Data | Purpose |
| --- | --- | --- | --- |
| `RecommendationState` | `[b"recommendation", page_key.as_ref()]` | `page_key: [u8; 32]`, `cycle_number: u64`, `total_locked_stake_lamports: u64`, `inactivity_anchor_ts: i64`, `stake_vault_bump: u8`, `support_vault_bump: u8`, `bump: u8` | Per-recommendation cycle, total locked stake, inactivity anchor. |
| `StakeVault` | `[b"stake_vault", page_key.as_ref()]` | No data; program-controlled account holding the rent-exempt reserve plus locked stake principal | Custody of all curator stake for one recommendation. |
| `SupportVault` | `[b"support_vault", page_key.as_ref()]` | No data; program-controlled account holding the rent-exempt reserve plus support contributions | Custody of fixed support contributions for one recommendation. |
| `StakePosition` | `[b"stake", page_key.as_ref(), recommender.key().as_ref()]` | `page_key: [u8; 32]`, `recommender: Pubkey`, `locked_lamports: u64`, `first_locked_at: i64`, `last_change_at: i64`, `unlock_at: i64`, `bump: u8` | Per-wallet stake position. Persists at `0` locked SOL so historical recommender membership survives full withdrawal. |
| `SupportLedger` | `[b"support_ledger", page_key.as_ref()]` | `support_count: u64`, `last_supporter_hash: [u8; 32]`, `bump: u8` | One compact ledger per recommendation. Stores the supporter counter and a rolling hash chain over supporters. The backend API enforces one support per wallet; the `SupportRecorded` event logs each supporter. |

Account invariants:

- `RecommendationState.total_locked_stake_lamports` equals the sum of all
  `StakePosition.locked_lamports` for that recommendation.
- `StakeVault` lamports equal its rent-exempt reserve plus
  `RecommendationState.total_locked_stake_lamports`.
- `SupportVault` lamports equal its rent-exempt reserve plus
  `SupportLedger.support_count * SUPPORT_AMOUNT_LAMPORTS`.
- `StakePosition.locked_lamports` is always `0` or at least
  `MIN_RECOMMENDER_STAKE_LAMPORTS`.
- `SupportLedger.support_count` equals the number of recorded supports for that
  recommendation, and `SupportLedger.last_supporter_hash` equals the rolling
  hash chain of the recorded supports in order.
- `RecommendationState.inactivity_anchor_ts` is `0` while
  `total_locked_stake_lamports > 0`.

### Cycle and Inactivity Rules

- `cycle_number` starts at `0`. The first activation moves it to `1`. A new
  cycle starts only when total locked stake moves from `0` to at least
  `MIN_RECOMMENDER_STAKE_LAMPORTS`.
- While `total_locked_stake_lamports > 0`, the recommendation cycle is active.
  New wallets cannot call `activate_recommendation`. Only existing
  `StakePosition` holders (historical recommenders) can call `top_up_stake`.
- When the last locked stake is withdrawn and total locked stake becomes `0`,
  set `inactivity_anchor_ts = now`. While total locked stake is `0`, each
  support sets `inactivity_anchor_ts = now`, because no active recommender
  remains and the latest support restarts the no-support window.
- Reactivation requires total locked stake to be `0` and either:
  - `cycle_number == 0` (first activation), or
  - `now >= inactivity_anchor_ts + INACTIVITY_WINDOW_SECONDS`.
- Moderation blocks for flagged or disputed pages stay in Django. The program
  does not store or verify moderation state.
- Supports are allowed whether total locked stake is zero or positive. Support
  does not start or restore a recommendation cycle.

### Lock Behavior For Top-Ups

ADR 0027 accepts the following rule:

- `unlock_at = max(existing_unlock_at, now + STAKE_LOCK_SECONDS)` on every
  activation, reactivation, or top-up.
- Withdrawals require `now >= unlock_at`.
- Each deposit therefore stays locked for at least two weeks, and the whole
  position cannot be withdrawn until two weeks after the latest deposit.
- The UI must show the new unlock date and warn the user before a top-up that a
  small top-up can extend the lock on the existing balance.

### Instructions

| Instruction | Signer | Accounts | Behavior |
| --- | --- | --- | --- |
| `initialize_recommendation(page_key)` | Payer | `payer`, `recommendation_state` (init), `support_ledger` (init), `stake_vault` (init), `support_vault` (init), `system_program` | Permissionless for devnet only. Creates the state, support ledger, and both vault accounts for `page_key`. Payer funds the rent-exempt reserves. Fails if state already exists. Writes `RecommendationInitialized`. |
| `activate_recommendation(page_key, amount_lamports)` | Recommender | `recommender`, `recommendation_state`, `stake_position` (init), `stake_vault`, `system_program` | Requires inactive state eligible for activation/reactivation and `amount_lamports >= 0.2 SOL`. Creates a new `StakePosition`, transfers SOL to `StakeVault`, updates state total and `cycle_number`, clears inactivity anchor, sets `unlock_at = max(existing, now + 14 days)`. Fails if the wallet already has a position. Writes `RecommendationActivated`. |
| `top_up_stake(page_key, amount_lamports)` | Recommender | `recommender`, `recommendation_state`, `stake_position`, `stake_vault`, `system_program` | Requires existing `StakePosition`. If `locked_lamports >= 0.2 SOL`, requires `amount_lamports >= 0.05 SOL` (any cycle state). If `locked_lamports == 0`, requires `amount_lamports >= 0.2 SOL` and, when total locked stake is `0`, requires the inactivity window to have elapsed; if total locked stake is positive, a historical recommender may re-stake while the cycle is active. Transfers SOL and updates position, state total, cycle, and `unlock_at = max(existing, now + 14 days)`. Writes `StakeToppedUp`. |
| `withdraw_stake(page_key, amount_lamports)` | Recommender | `recommender`, `recommendation_state`, `stake_position`, `stake_vault`, `system_program` | Requires existing position, `amount_lamports > 0`, `amount_lamports <= locked_lamports`, and `now >= unlock_at`. Resulting balance must be `0` or at least `0.2 SOL`; reject dust balances. Transfers SOL from `StakeVault` to the recommender (program signs with the vault PDA). Updates position and state total; sets `inactivity_anchor_ts = now` when total locked stake becomes `0`; preserves the position at zero. Writes `StakeWithdrawn`. |
| `support_recommendation(page_key)` | Supporter | `supporter`, `recommendation_state`, `support_ledger`, `support_vault`, `system_program` | Requires state. Transfers exactly `0.01 SOL` to `SupportVault`; computes `supporter_number = support_count + 1` from `SupportLedger`; updates `last_supporter_hash = sha256(last_supporter_hash || supporter.key() || supporter_number_le || cycle_number_le || amount_lamports_le)`; increments `support_count`; updates inactivity anchor if total locked stake is `0`. The backend API enforces one support per wallet; a repeated on-chain call from one wallet is accepted and adds another support. Writes `SupportRecorded`. |

Events:

- `RecommendationInitialized { page_key }`
- `RecommendationActivated { page_key, cycle_number, recommender, amount_lamports }`
- `StakeToppedUp { page_key, recommender, amount_lamports, locked_lamports, cycle_number }`
- `StakeWithdrawn { page_key, recommender, amount_lamports, remaining_lamports, total_locked_stake_lamports, cycle_number }`
- `SupportRecorded { page_key, supporter, supporter_number, cycle_number, amount_lamports }`

Error cases:

- Invalid amount, amount below minimum, or top-up below `0.05 SOL`.
- Withdrawal before `unlock_at`.
- Withdrawal that would leave a balance between `0` and `0.2 SOL`.
- Activation while total locked stake is positive.
- Reactivation before the inactivity window ends.
- Missing `StakePosition` on top-up or withdrawal.
- State arithmetic overflow (use checked arithmetic and return a program error).

## Test Plan

Use LiteSVM Rust integration tests under `programs/beacon/tests/`. Remove
`test_ping.rs`. Test helpers in `tests/common/mod.rs` should load the built
program, create funded keypairs, derive PDAs, send transactions, advance the
LiteSVM clock, and assert expected failures.

Minimum coverage:

- `initialize_recommendation`
  - creates state, support ledger, and rent-exempt vault accounts;
  - duplicate initialization fails;
  - zero state fields, stored `page_key`, and stored bumps are correct;
  - different `page_key` values create isolated accounts.
- `activate_recommendation`
  - rejects amount below `0.2 SOL`;
  - rejects activation while total locked stake is positive;
  - succeeds for first activation, creates position, increments cycle to `1`,
    moves SOL to stake vault, sets `unlock_at = now + 14 days`;
  - rejects a new wallet while a cycle is active;
  - permits reactivation after full withdrawal only after `90 days` with no new
    support;
  - resets the inactivity window when a support arrives after the last stake
    withdrawal;
  - rejects reactivation by a new wallet before the window ends.
- `top_up_stake`
  - rejects a wallet with no `StakePosition`;
  - rejects top-up below `0.05 SOL` for a qualifying position;
  - allows a qualifying top-up with no maximum cap;
  - extends `unlock_at` to `now + 14 days` when that is later than the current
    unlock time;
  - keeps the current `unlock_at` when `now + 14 days` is not later;
  - allows a historical recommender with `0` locked SOL to re-stake at least
    `0.2 SOL` while a cycle is active;
  - rejects a new wallet while a cycle is active;
  - requires the inactivity window when a zero-balance position re-starts an
    inactive cycle.
- `withdraw_stake`
  - rejects withdrawal before `unlock_at`;
  - rejects zero amount and amount above locked balance;
  - rejects a partial withdrawal that would leave a dust balance;
  - allows partial withdrawal that leaves at least `0.2 SOL`;
  - allows full withdrawal after unlock, keeps the position account at zero,
    and updates total locked stake;
  - sets the inactivity anchor only when total locked stake becomes zero;
  - keeps the recommender in the historical set after full withdrawal.
- `support_recommendation`
  - requires exactly `0.01 SOL` (the instruction has no amount argument);
  - increments supporter numbers sequentially per recommendation;
  - accepts a repeated support from the same wallet and increments the counter;
  - rejects a wrong support ledger or support vault account;
  - updates `last_supporter_hash` with the documented hash chain in supporter
    order;
  - records the current cycle number;
  - is allowed in active and inactive states;
  - does not activate an inactive cycle;
  - updates the inactivity anchor only when total locked stake is zero.
- Cross-instruction invariants
  - stake vault lamports equal rent reserve plus total locked stake after a
    sequence of activate, top-up, partial withdrawal, and full withdrawal;
  - support vault lamports equal rent reserve plus
    `SupportLedger.support_count * 0.01 SOL`;
  - state total locked stake equals the sum of positions in a multi-recommender
    scenario;
  - separate recommendations do not share state, vault balances, or supporter
    numbering;
  - wrong seeds, wrong program owner, wrong signer, and missing accounts fail
    account validation.

Verification commands:

- `NO_DNA=1 anchor build`
- `NO_DNA=1 anchor test`
- `cargo fmt --check`
- `cargo clippy --all-targets -- -D warnings`

## Phases

### Phase 1: Decisions And Foundation

#### Task 1: Confirm blocking design choices

Description: Resolve the remaining blocking open questions and record the
accepted account model, support-vault hold policy, and rollout details in a
decision record. ADR 0027 resolves top-up lock behavior and devnet `page_key`
binding. ADR 0028 resolves the support ledger, the devnet-only support vault
hold, the devnet program ID reuse, and the mainnet authority and page-gate
boundaries. Update `docs/decisions/README.md`,
`docs/product/open-questions.md`, and this plan's status. Do not implement code
that depends on remaining answers before this task completes.

Acceptance criteria:

- [x] Lock behavior for top-ups is decided and recorded (ADR 0027).
- [x] On-chain identifier binding for canonical recommendations is decided for
  devnet and recorded (ADR 0027).
- [x] Holding support contributions in `SupportVault` without a release
  instruction is confirmed for devnet validation.
- [x] Program ID and devnet upgrade-authority plan for this rollout are recorded.
- [x] Remaining design decisions are recorded and indexed in
  `docs/decisions/README.md`.

Verification:

- [x] `docs/decisions/` and `docs/product/open-questions.md` agree with the
  approved top-up lock and page-binding choices.
- [x] Plan 0022 status moves to `Approved` only after remaining choices are
  settled.

Files likely touched:

- `docs/decisions/` (new record)
- `docs/decisions/README.md`
- `docs/product/open-questions.md`
- `plans/0022-mvp-curator-stake-and-support-program.md`

Dependencies: None.

Estimated scope: Small to Medium.

#### Task 2: Program scaffold and account model

Description: Replace the `ping` instruction and its test with the program
module layout, constants, account structs, error enum, and events from this
plan. Keep the existing devnet program ID
`68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze` in
`programs/beacon/src/lib.rs` and `Anchor.toml`, confirmed by ADR 0028. Use checked arithmetic helpers and no
`init_if_needed`.

Acceptance criteria:

- [x] `ping` instruction and `tests/test_ping.rs` are removed.
- [x] Constants match the table in this plan.
- [x] Account structs and PDA seeds match the account model.
- [x] Error enum covers all instruction failure cases.
- [x] Events are defined with the fields listed in this plan.
- [x] `NO_DNA=1 anchor build` succeeds with no instructions implemented yet, or
  with only the scaffold required for compilation.

Verification:

- [x] `NO_DNA=1 anchor build` passes.
- [x] `cargo fmt --check` passes.

Files likely touched:

- `apps/contracts/programs/beacon/src/lib.rs`
- `apps/contracts/programs/beacon/src/constants.rs` (new)
- `apps/contracts/programs/beacon/src/state.rs` (new)
- `apps/contracts/programs/beacon/src/error.rs` (new)
- `apps/contracts/programs/beacon/src/events.rs` (new)
- `apps/contracts/programs/beacon/tests/test_ping.rs` (delete)

Dependencies: Task 1.

Estimated scope: Medium.

### Phase 2: Curator Stake Instructions

#### Task 3: Implement `initialize_recommendation`

Description: Add the permissionless account setup instruction. It creates
`RecommendationState`, `SupportLedger`, `StakeVault`, and `SupportVault` PDAs,
funds their rent-exempt reserves from the payer, and stores vault bumps in
state.

Acceptance criteria:

- [x] First call creates all four accounts at the expected PDAs.
- [x] Vaults hold only the rent-exempt reserve after initialization.
- [x] A second call for the same recommendation fails.
- [x] No admin signer is required.
- [x] LiteSVM tests cover success, duplicate init, and state values.

Verification:

- [x] `NO_DNA=1 anchor test` passes the initialize tests.
- [x] `cargo clippy --all-targets -- -D warnings` passes.

Files likely touched:

- `apps/contracts/programs/beacon/src/instructions/initialize.rs` (new)
- `apps/contracts/programs/beacon/src/instructions.rs` (new)
- `apps/contracts/programs/beacon/src/lib.rs`
- `apps/contracts/programs/beacon/tests/common/mod.rs` (new)
- `apps/contracts/programs/beacon/tests/test_initialize.rs` (new)

Dependencies: Task 2.

Estimated scope: Medium.

#### Task 4: Implement `activate_recommendation` and `top_up_stake`

Description: Add the two stake-in instructions with the minimum amount, cycle,
historical-recommender, inactivity-window, and lock-time checks from this plan.

Acceptance criteria:

- [x] `activate_recommendation` enforces `0.2 SOL` minimum, inactive state,
  inactivity-window eligibility, new position creation, cycle increment, vault
  transfer, and lock time.
- [x] `top_up_stake` enforces existing position, `0.05 SOL` minimum above a
  qualifying balance, `0.2 SOL` minimum from zero, historical recommender
  access while active, inactivity eligibility when starting from zero total
  stake, no maximum cap, and `unlock_at = max(existing, now + 14 days)`.
- [x] Both reject wrong signer, wrong vault, and missing position as applicable.
- [x] Events emit the documented fields.
- [x] LiteSVM tests cover every success and failure case in the test plan for
  these two instructions.

Verification:

- [x] `cargo test` passes activation and top-up tests (local LiteSVM run; `anchor test` deploys to devnet in this workspace).
- [x] `cargo clippy --all-targets -- -D warnings` passes.

Files likely touched:

- `apps/contracts/programs/beacon/src/instructions/activate.rs` (new)
- `apps/contracts/programs/beacon/src/instructions/top_up.rs` (new)
- `apps/contracts/programs/beacon/src/instructions.rs`
- `apps/contracts/programs/beacon/src/lib.rs`
- `apps/contracts/programs/beacon/tests/test_stake.rs` (new)

Dependencies: Task 3.

Estimated scope: Large.

#### Task 5: Implement `withdraw_stake`

Description: Add the stake withdrawal instruction with unlock, dust-balance,
vault signing, position history, and inactivity-anchor rules.

Acceptance criteria:

- [x] Withdrawal before `unlock_at` fails.
- [x] Partial withdrawals leaving less than `0.2 SOL` fail.
- [x] Partial withdrawals leaving at least `0.2 SOL` and full withdrawals
  succeed after unlock.
- [x] `StakeVault` rent reserve stays funded after full withdrawal.
- [x] Position persists with zero balance; total locked stake updates correctly.
- [x] Inactivity anchor is set only when total locked stake becomes zero.
- [x] LiteSVM tests cover the full matrix and time warps.

Verification:

- [x] `cargo test` passes withdrawal tests (local LiteSVM run; `anchor test` deploys to devnet in this workspace).
- [x] `cargo clippy --all-targets -- -D warnings` passes.

Files likely touched:

- `apps/contracts/programs/beacon/src/instructions/withdraw.rs` (new)
- `apps/contracts/programs/beacon/src/instructions.rs`
- `apps/contracts/programs/beacon/src/lib.rs`
- `apps/contracts/programs/beacon/tests/test_stake.rs`

Dependencies: Task 4.

Estimated scope: Large.

### Phase 3: Support Contribution Instruction

#### Task 6: Implement `support_recommendation`

Description: Add the fixed `0.01 SOL` support instruction with one support
ledger update per call, sequential supporter numbering, rolling hash chain,
cycle recording, and inactivity-anchor updates.

Acceptance criteria:

- [x] Instruction transfers exactly `0.01 SOL` to `SupportVault`.
- [x] `SupportLedger` stores `support_count` and `last_supporter_hash` with the
  documented rolling SHA-256 hash chain.
- [x] Supporter numbers increment per recommendation starting at `1`.
- [x] The backend API enforces one support per wallet; a repeated on-chain
  support from the same wallet is accepted (ADR 0028).
- [x] Support is accepted while active and while inactive, and never starts a
  cycle.
- [x] Inactivity anchor updates only when total locked stake is zero.
- [x] LiteSVM tests cover success, repeated same-wallet support, hash chain
  order, multi-wallet numbering, and active/inactive behavior.

Verification:

- [x] `cargo test` passes support tests (local LiteSVM run; `anchor test` deploys to devnet in this workspace).
- [x] `cargo clippy --all-targets -- -D warnings` passes.

Files likely touched:

- `apps/contracts/programs/beacon/Cargo.toml`
- `apps/contracts/programs/beacon/src/instructions/support.rs` (new)
- `apps/contracts/programs/beacon/src/instructions.rs`
- `apps/contracts/programs/beacon/src/lib.rs`
- `apps/contracts/programs/beacon/tests/common/mod.rs`
- `apps/contracts/programs/beacon/tests/test_support.rs` (new)

Dependencies: Task 3.

Estimated scope: Medium.

### Phase 4: Verification And Devnet Rollout

#### Task 7: Cross-instruction invariant and failure suite

Description: Add end-to-end LiteSVM scenarios across stake and support
instructions. Assert vault balances, state totals, multi-recommender sums,
separate recommendation isolation, account validation failures, and arithmetic
edge cases.

Acceptance criteria:

- [x] Stake vault invariant holds after a full sequence of stake and support
  operations.
- [x] Support vault invariant holds after multiple supports.
- [x] Two recommendations with interleaved operations keep independent state,
  vaults, and supporter numbering.
- [x] Multi-recommender scenario matches state total to the sum of positions.
- [x] Wrong seed, wrong owner, wrong signer, and missing-account cases fail.
- [x] Failed transactions do not change account state or vault lamports.

Verification:

- [x] `cargo test` passes the full suite (local LiteSVM run; `anchor test` deploys to devnet in this workspace).
- [x] `cargo fmt --check` passes.
- [x] `cargo clippy --all-targets -- -D warnings` passes.

Files likely touched:

- `apps/contracts/programs/beacon/tests/test_invariants.rs` (new)
- `apps/contracts/programs/beacon/tests/common/mod.rs`
- `apps/contracts/programs/beacon/tests/test_stake.rs`
- `apps/contracts/programs/beacon/tests/test_support.rs`

Dependencies: Tasks 4, 5, 6.

Estimated scope: Large.

#### Task 8: Devnet deploy and documentation

Description: Update contract documentation, upgrade the tested program to devnet
with the existing devnet wallet and the existing program ID per ADR 0028, verify
the program address and IDL on devnet, and update the plan and changelog.

Acceptance criteria:

- [x] `apps/contracts/README.md` describes the real program instructions,
  accounts, program ID, devnet deployment, and out-of-scope payout rules; it
  uses `anchor program deploy` instead of the deprecated `anchor deploy`.
- [x] `CHANGELOG.md` records the program, account model, instructions, tests,
  and devnet upgrade.
- [x] `NO_DNA=1 anchor build` and `cargo test` pass after final edits (local
  LiteSVM run; `anchor test` deploys to devnet in this workspace).
- [x] Devnet upgrade succeeds and `solana program show <program-id> --url devnet`
  confirms the program account and upgrade authority `Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw`.
- [x] Explorer link and deploy transaction signature are reported.
- [x] Plan status updates to `Completed` only after all tasks and verification
  pass; `plans/README.md` is updated.

Devnet deployment (2026-12-20):

- Program ID: `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`
  ([explorer](https://explorer.solana.com/address/68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze?cluster=devnet)).
- Upgrade transaction:
  `35NeYDsMibWRBgini5XdqST6PHkp5qPh14rysjXHGs6Dd926pC1ToJvw5fZiRKqMp6Wu4GPje9jniNcpcbzksYVw`.
- Program data account: `9ivq6sJ7g1XK8UGSmaFQceTs5cEqkvPgSkZ2ixZfN6vp`.
- Upgrade authority: `Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw`.
- IDL metadata account: `59ePTM7NQnr1cMV9TTXxwzyV8y36qbq5JVFjHDQyGSEq`.

Verification:

- [x] `NO_DNA=1 anchor build && cargo test` in `apps/contracts/` (local LiteSVM
  run; `anchor test` deploys to devnet in this workspace).
- [x] `solana program show <program-id> --url devnet`.
- [x] `git diff --check` passes.

Files likely touched:

- `apps/contracts/README.md`
- `CHANGELOG.md`
- `plans/0022-mvp-curator-stake-and-support-program.md`
- `plans/README.md`

Dependencies: Task 7.

Estimated scope: Medium.

## Checkpoints

- [x] After Phase 1, the design decision is recorded and the program compiles
  with the account model in place.
- [x] After Phase 2, stake activation, top-up, and withdrawal pass LiteSVM tests
  with vault accounting invariants.
- [x] After Phase 3, support contributions pass LiteSVM tests with sequential
  numbering, hash chain, and backend-only duplicate protection.
- [x] Before completion, all tests, clippy, fmt, docs, changelog, and devnet
  verification pass.

## Risks And Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Small top-up extends the lock on a large existing position | Medium | ADR 0027 accepts the rule; UI must show the new unlock date and warn before signing a top-up. |
| Random `page_key` is permissionless for devnet, so on-chain state can be created or activated without backend approval | High before mainnet | ADR 0027 limits this to devnet; ADR 0028 requires a backend authority signature before mainnet; key custody and rotation stay in a pre-mainnet decision. |
| Support vault has no release instruction yet | High | ADR 0028 accepts the hold for devnet only with devnet SOL; mainnet stays blocked until reward and treasury release rules are approved. |
| Arbitrary account input or wrong PDA could move funds | High | Use typed Anchor accounts, seed constraints, signer checks, vault PDA signing, and negative LiteSVM tests. |
| Lamport accounting mixes rent reserve with principal/support funds | Medium | Seed rent reserve at initialization; assert vault invariant in tests; never spend below rent reserve. |
| Arithmetic overflow on large deposits or support counts | Medium | Use checked arithmetic and return explicit program errors. |
| Clock-based unlock/inactivity rules are approximate | Medium | Use Solana `Clock` unix timestamp; document that validators control clock drift; time-warp tests cover boundaries. |
| Program upgrade authority is a single devnet wallet | High before mainnet | ADR 0028 blocks mainnet until a separate decision defines multisig, timelock, governance, and audit requirements. |
| One support per wallet is enforced only by the backend API, not on-chain | Low | ADR 0028 accepts this for devnet; a repeated on-chain support costs the same `0.01 SOL` as a new wallet, and the backend rejects duplicate supports. |
| Rolling hash chain cannot prove supporter membership on-chain for rewards | Low | Keep the full supporter list in Django and the `SupportRecorded` event log; a later reward plan defines a proof method. |
| Backend hints still use placeholder program ID and PDA seeds | Medium | Keep API hint updates in a follow-up integration plan; do not wire frontend transactions to this program until aligned. |

## Open Questions

1. ~~How does the two-week minimum lock apply to later top-ups by historical
   recommenders?~~ Resolved (2026-12-18): every activation, reactivation, or
   top-up sets `unlock_at = max(existing_unlock_at, now + 14 days)`. See ADR
   0027.
2. ~~How should on-chain recommendation accounts bind to canonical backend
   recommendations?~~ Resolved for devnet (2026-12-18): random 32-byte backend
   `page_key` stored with the canonical page, with permissionless
   initialization. A pre-mainnet authorization gate remains unresolved. See ADR
   0027.
3. ~~Is it acceptable for the first program to hold support contributions in
   `SupportVault` with no release or reward instruction until milestone,
   treasury, and badge policy is approved?~~ Resolved for devnet (2026-12-19):
   accepted for devnet only; mainnet stays blocked until release rules are
   approved. See ADR 0028.
4. ~~Should the first program reuse the current devnet placeholder program ID
   `68xyEu5roRphzUFiSv6C5LrgMKP74CHhXsX39j24TFze` as the devnet program ID, or
   generate a separate program ID for the real implementation?~~ Resolved
   (2026-12-19): reuse the current devnet program ID and upgrade authority for
   the real program, devnet only. See ADR 0028.
5. ~~Which authority model (multisig, timelock, governance) is required before
   this program can hold real funds on mainnet?~~ Resolved (2026-12-19): mainnet
   is blocked until a separate accepted decision defines the authority model.
   See ADR 0028.
6. ~~Before mainnet, what authorization gate (if any) should prevent creating or
   activating a `page_key` before backend canonical page creation or for
   blocked pages?~~ Resolved (2026-12-19): before mainnet, page initialization
   and activation require a backend authority signature; devnet stays
   permissionless. Key custody and rotation stay in a pre-mainnet decision. See
   ADR 0028.
