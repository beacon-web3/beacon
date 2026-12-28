# 0027: MVP Custody Program Page Binding And Top-Up Lock Rules

## Status

Accepted

## Date

2026-12-18

## Context

Plan 0022 defines Beacon's first real Solana program: a custody and accounting
program for curator stake and fixed support contributions on devnet. Two
blocking design questions needed answers before implementation:

- How the two-week minimum curator lock applies when a historical recommender
  tops up an existing stake position.
- How on-chain recommendation accounts bind to backend canonical
  recommendation pages, given that duplicate detection, canonical identity,
  moderation, and review blockers stay off-chain.

`docs/decisions/0015-minimum-recommender-stake-no-deposit-cap.md` and
`docs/decisions/0017-recommender-stake-balance-and-top-up-minimums.md` define
the minimum stake, minimum top-up, and no-dust balance rules but not the lock
time for later top-ups. `docs/architecture/system-design.md` keeps canonical
page identity and moderation off-chain, while
`docs/decisions/0008-trust-minimized-protocol-custody.md` keeps custody in
program-controlled PDAs.

## Decision

### Top-up lock rule

Every activation, reactivation, or top-up extends the whole stake position's
unlock time:

```text
unlock_at = max(existing_unlock_at, now + 14 days)
```

Withdrawals require `now >= unlock_at`. Every deposit therefore stays locked for
at least two weeks, and the whole position cannot be withdrawn until two weeks
after the latest deposit. The UI must show the new unlock date and warn the user
before a top-up that a small top-up can extend the lock on the existing balance.

### Page binding for devnet

For devnet implementation of plan 0022:

- The backend generates a random 32-byte `page_key` when it creates a canonical
  recommendation page and stores it with the page. It must not be derived from
  predictable metadata or from the database primary key.
- On-chain PDAs use `page_key` bytes as the recommendation namespace seed.
  `RecommendationState`, stake vault, support vault, stake position, and support
  record accounts all use `page_key` in their seeds.
- `initialize_recommendation` stays permissionless. The program does not verify
  canonicality, duplicate review, or moderation state, because those stay
  off-chain.
- Accept the remaining risk that someone can initialize or activate a
  `page_key` on-chain without backend approval, or before the canonical page
  exists. Limit this design to devnet validation with devnet SOL.
- Before mainnet or real funds, a separate decision must define an
  authorization gate or alternate binding for page accounts.

## Alternatives Considered

### Lock each deposit separately

- Pros: A top-up does not extend the lock on older funds; fairer for large
  existing positions.
- Cons: Requires multiple stake tranches or more account state, with more
  complex withdrawal ordering and UI.
- Rejected for MVP in favor of one unlock date per position.

### Keep the original unlock date on top-up

- Pros: Simplest rule and no discouraging effect on top-ups.
- Cons: A user could add SOL just before unlock and withdraw it immediately,
  which defeats the minimum lock for new deposits.
- Rejected.

### Backend integer recommendation ID

- Pros: Matches the current placeholder Solana hints and is the simplest seed.
- Cons: Database ID changes can break history, and any numeric ID can be
  initialized before a canonical page exists.
- Rejected for devnet.

### Canonical hash page key

- Pros: Stable across database changes and no backend key needed.
- Cons: Anyone can compute the key before page creation, so front-running risk
  remains and normalization rules must stay fixed.
- Rejected.

### Backend-signed page registration

- Pros: Prevents unknown, blocked, or front-run page accounts.
- Cons: Adds a backend signing key and makes the backend a gate for on-chain
  page creation, conflicting with the current boundary that the backend does not
  hold private keys or submit economic transactions.
- Deferred as a possible pre-mainnet authorization gate.

### Permissionless random page key

- Pros: No backend key, stable across database changes, not derivable before
  page creation, and simple PDA derivation.
- Cons: Still permissionless, so on-chain state can be created or activated
  without backend canonical approval.
- Accepted for devnet only.

## Consequences

- Plan 0022 uses a 32-byte `page_key` instead of the backend integer
  `recommendation_id` in PDA seeds and account fields.
- The backend model must store `page_key` and API hints must be updated in a
  follow-up integration plan before the frontend builds transactions for this
  program.
- The program stores one `unlock_at` per stake position; top-up flows and UI must
  warn that the unlock date can move later.
- The permissionless page binding is a devnet-only trust assumption. Mainnet
  still needs a separate decision for page authorization and upgrade authority.
- These choices resolve the top-up lock and page-binding questions in
  `docs/product/open-questions.md` and are recorded in
  `docs/product/assumptions.md`.

## Related Specs

- `docs/product/mvp.md`
- `docs/product/assumptions.md`
- `docs/product/open-questions.md`
- `docs/architecture/system-design.md`
- `docs/tokenomics/staking.md`
- `docs/decisions/0008-trust-minimized-protocol-custody.md`
- `docs/decisions/0011-hybrid-recommendation-lifecycle.md`
- `docs/decisions/0015-minimum-recommender-stake-no-deposit-cap.md`
- `docs/decisions/0017-recommender-stake-balance-and-top-up-minimums.md`
- `plans/completed/0022-mvp-curator-stake-and-support-program.md`
