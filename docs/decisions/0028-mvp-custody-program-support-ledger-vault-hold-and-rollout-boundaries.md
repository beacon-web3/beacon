# 0028: MVP Custody Program Support Ledger, Support Vault Hold, And Rollout Boundaries

## Status

Accepted

## Date

2026-12-19

## Context

Plan 0022 defines Beacon's first real Solana program on devnet. ADR 0027 resolves
the top-up lock rule and devnet `page_key` binding. Four blocking questions
remained before implementation:

- Whether the program should hold support contributions in `SupportVault` with no
  release path until reward and treasury policy is approved.
- How the program should record support contributors on-chain. A per-supporter
  `SupportRecord` PDA keeps on-chain duplicate protection, but each account costs
  about `0.0016 SOL` of rent, locked until the account is closed.
- Which devnet program ID and upgrade-authority plan apply to this rollout.
- Which authority model is required before mainnet, and what authorization gate
  prevents page creation or activation before backend canonical page creation or
  for blocked pages.

`docs/decisions/0018-fixed-support-contribution.md` sets the fixed `0.01 SOL`
support amount. `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md`
keeps the backend as the source of off-chain lifecycle state, and
`docs/decisions/0027-mvp-custody-program-page-binding-and-top-up-lock.md` limits
the current page binding to devnet.

## Decision

### Support ledger with a rolling hash chain

Replace the per-supporter `SupportRecord` PDA with one `SupportLedger` PDA per
recommendation:

- Seeds: `[b"support_ledger", page_key.as_ref()]`.
- Data: `support_count: u64`, `last_supporter_hash: [u8; 32]`, `bump: u8`.
- Created during `initialize_recommendation`. The payer funds its rent-exempt
  reserve.
- `support_count` starts at `0` and `last_supporter_hash` starts at
  `[0u8; 32]`.
- On each support, `supporter_number = support_count + 1`. The program then sets:

```text
last_supporter_hash = sha256(
  last_supporter_hash
  || supporter.key()
  || supporter_number.to_le_bytes()
  || cycle_number.to_le_bytes()
  || amount_lamports.to_le_bytes()
)
```

- `support_count` increments by one. The hash chain commits to the ordered list
  of supporters, supporter numbers, cycles, and amounts in a compact account.

The program no longer enforces one support per wallet on-chain. The backend API
keeps the one-support-per-wallet rule and stores the full supporter list in
Django. The `SupportRecorded` event logs each supporter for indexers and audit.
A repeated on-chain support from one wallet adds another `0.01 SOL` support and
costs the same as a new wallet, so it does not bypass any economic barrier.

### Support vault hold for devnet only

The program has no instruction to release, refund, reward, or withdraw SOL from
`SupportVault`. Support contributions stay in the program-controlled vault until
a later approved plan defines reward, milestone, and treasury release rules. This
is accepted for devnet validation with devnet SOL only.

### Devnet program ID and upgrade authority

Reuse the current devnet program ID
`68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze` and upgrade authority
`Evmo7znLU9hSZr9t2VrGVlaqV7bifxG7RKPSGvM3Tvqw` for the real program. The real
implementation replaces the `ping` placeholder by upgrading this program.
This applies to devnet only.

### Mainnet authority boundary

Mainnet deployment and real funds are blocked until a separate accepted decision
defines the upgrade and governance authority model (multisig, timelock,
governance control, thresholds, signers, and audit requirements). The devnet
upgrade authority stays a single devnet wallet, and program constants stay
hardcoded.

### Pre-mainnet page authorization gate

Before mainnet, page initialization and activation require a signature from a
backend authority key. The devnet program stays permissionless for page
initialization. The separate pre-mainnet decision defines key custody, key
rotation, and the exact account layout for the gate.

## Alternatives Considered

### Keep SupportRecord per supporter

- Pros: On-chain duplicate protection by PDA existence; easy per-wallet lookup.
- Cons: Rent is about `0.0016 SOL` per supporter, locked until the account is
  closed, which adds up with many supporters. No close instruction is planned,
  because closing would remove duplicate protection.
- Rejected in favor of one ledger PDA per recommendation.

### Shrink SupportRecord per supporter

- Pros: Keeps on-chain duplicate protection; record drops to about `0.0012 SOL`
  of rent per supporter by removing derivable fields.
- Cons: Rent still grows linearly with supporter count; the saving is small.
- Rejected.

### Merkle tree or incremental Merkle root

- Pros: Compact on-chain root that can later prove membership for rewards.
- Cons: Incremental tree insertion needs more account state or proof accounts;
  more complex than the MVP needs.
- Deferred. A later reward plan can define a proof method from the backend list
  and events.

### Add a release path for support funds now

- Pros: No funds held without a path out.
- Cons: Requires reward, milestone, and treasury policy that is not approved.
- Rejected for devnet. Mainnet stays blocked until release rules are approved.

### Keep page initialization permissionless on mainnet

- Pros: No backend signing key.
- Cons: Anyone can initialize or activate page accounts without backend
  canonical approval or moderation checks.
- Rejected. Before mainnet, a backend authority signature is required.

## Consequences

- Plan 0022 uses one `SupportLedger` PDA per recommendation instead of
  `SupportRecord` PDAs; `RecommendationState` no longer stores `support_count`.
- `initialize_recommendation` creates the support ledger as a fourth account.
- `support_recommendation` updates the support ledger count and hash chain; the
  backend API remains the one-support-per-wallet gate.
- The `SupportRecorded` event remains the on-chain supporter log.
- Support contributions stay held in `SupportVault` with no release instruction
  on devnet only.
- The devnet program upgrade reuses program ID
  `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`.
- Mainnet remains blocked until a separate authority decision and the pre-mainnet
  page gate are defined.
- These choices resolve the remaining open questions in plan 0022 and are
  recorded in `docs/product/assumptions.md`.

## Related Specs

- `docs/product/mvp.md`
- `docs/product/assumptions.md`
- `docs/product/open-questions.md`
- `docs/tokenomics/rewards.md`
- `docs/decisions/0008-trust-minimized-protocol-custody.md`
- `docs/decisions/0018-fixed-support-contribution.md`
- `docs/decisions/0019-step-based-milestone-rewards.md`
- `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md`
- `docs/decisions/0027-mvp-custody-program-page-binding-and-top-up-lock.md`
- `plans/completed/0022-mvp-curator-stake-and-support-program.md`
