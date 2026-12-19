---
type: Product Spec
title: Open Questions
description: Centralized unresolved product, economic, governance, architecture, legal, and launch questions.
tags: [open-questions, unresolved, product, tokenomics, governance]
timestamp: 2026-07-17
---

# Open Questions

This file centralizes unresolved Beacon product, economic, governance,
architecture, legal, and launch questions so agents do not invent policy during
implementation.

## Product

- What exact duplicate-risk scoring and matching algorithm should Beacon use
  before immediate canonical page creation?
- What manual review service level is acceptable for duplicate-risk candidate
  pages and review-blocked reactivations?
- What book metadata source should Beacon use for author data, categories,
  external links, enrichment, and optional cover images?
- Should curator notes have length, moderation, or quality requirements?
- What profile signals best represent curator reputation without turning Beacon
  into a pure financial leaderboard?
- Should wallet addresses display anywhere public (profiles, discoverer credit,
  support lists), and in shortened or full form? The MVP spec only requires the
  link before Solana actions (plan 0021).

## Tokenomics

- How should future upvote/support credit be split among the original discoverer
  and prior reactivators? The weighting principle (linear share by locked SOL) is
  resolved by `docs/decisions/0024-linear-reward-weighting-across-recommender-stake.md`;
  exact pool splits and parameters remain unresolved.
- What exact reward-split parameters, caps, or time-weighting rules should apply
  to historical recommender stake additions under the linear weighting in ADR
  0024?
- How should rewards behave when a recommendation stalls below the next
  milestone?
- What anti-farming thresholds or delays should apply before rewards are paid?
- ~~How should the two-week minimum curator lock apply when a historical
  recommender adds SOL during an active cycle: does the whole position unlock
  two weeks after the latest top-up, or does each deposit keep its own unlock
  time?~~ Resolved (2026-12-18): every activation, reactivation, or top-up sets
  the position unlock time to `max(existing_unlock_at, now + 14 days)`. See
  `docs/decisions/0027-mvp-custody-program-page-binding-and-top-up-lock.md`.

## Badges And Reputation

- Should badges be minted immediately on support, upgraded dynamically at
  milestones, or represented by metadata updates?
- Should badge transfers be allowed, restricted, or discouraged?
- How should badge metadata avoid use of copyrighted cover art or protected book
  IP?

## Treasury And Staking

- Should locked curator stake yield go entirely to the treasury, the curator, or
  a split between both?
- What minimum liquidity should the treasury keep unstaked?
- Which staking providers or validators are acceptable, and how should validator
  risk be communicated?
- When can governance adjust the Operating Reserve percentage?
- Which MVP balances must be program-controlled before launch, and which can
  temporarily remain under disclosed multisig or manual administration?
- Which Solana multisig or governance system should control early treasury and
  upgrade authorities?
- What multisig threshold and signer distribution are acceptable for early
  authority control?
- What timelock duration should apply before high-impact treasury spending or
  protocol changes execute?

## Governance

- What exact wallet actions make a user governance-eligible?
- Should voting weight be one-wallet-one-vote, badge-weighted, reputation-based,
  stake-weighted, or hybrid?
- Which decision categories require a supermajority?
- Should early governance be off-chain, on-chain, or hybrid?
- Which custody-affecting changes require governance approval?
- When should Beacon transfer program upgrade authority from team or multisig
  control to governance control?
- What process lets users inspect and react to timelocked upgrades before
  execution?

## Legal And Trust

- What language is required to avoid investment-return or guaranteed-profit
  claims?
- What jurisdictions should be reviewed before public launch?
- What disclosures are required for affiliate revenue, sponsored placement, or
  featured auctions?
- What moderation policy is needed for book metadata, descriptions, and links?
- What custody disclosures are required if any early-stage funds or authorities
  remain under team or multisig control?
- Which smart contracts must receive professional security review before public
  launch?
- What public audit report, source-code, and known-risk disclosures are required
  before contracts custody meaningful SOL?

## Architecture

- Which data belongs on-chain versus off-chain for the MVP?
- How should the backend index Solana events and reconcile failed or delayed
  transactions?
- ~~Should Solana event monitoring for the production-like MVP run in Django, a
  separate worker or indexer, scheduled jobs, or direct Nuxt client RPC reads?~~
  Resolved (2026-08-04): hybrid pull — frontend direct RPC reads for display,
  Django on-demand RPC verification at record time; no worker, indexer, cron, or
  WebSocket listener in MVP. See
  `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md`.
- What API boundaries should exist between `apps/web`, `apps/api`,
  `apps/contracts`, and `packages/sdk`?
- What observability is required for treasury, support, reward, and staking
  flows?
- How should Solana PDAs and program-controlled accounts be structured for user
  deposits, curator locks, reward pools, Community Treasury funds, and Operating
  Reserve split accounting?
- ~~Should on-chain recommendation accounts use the backend recommendation ID
  under a permissionless namespace, or an agreed on-chain page key that cannot
  be created before a canonical page exists?~~ Resolved for devnet
  (2026-12-18): use a random 32-byte backend `page_key` stored on the canonical
  page, with permissionless initialization. Resolved for pre-mainnet
  (2026-12-19): page initialization and activation require a signature from a
  backend authority key; exact key custody and rotation go in a separate
  pre-mainnet decision. See
  `docs/decisions/0027-mvp-custody-program-page-binding-and-top-up-lock.md` and
  `docs/decisions/0028-mvp-custody-program-support-ledger-vault-hold-and-rollout-boundaries.md`.
- How should backend indexing prove that displayed treasury balances match
  on-chain account state?
- How should program upgrade authority be represented in the frontend and
  treasury dashboard?

## Infrastructure And Launch

- Which production RPC endpoint and Solana cluster should deployed environments
  use? The frontend defaults to `devnet`; production needs a chosen endpoint
  (plan 0021).
- Should the first production-like Django deployment use Render free tier or
  Google Cloud Run free tier?
- Should the first managed PostgreSQL provider be Neon or Aiven?
- What cold-start delay is acceptable for early MVP testing before paid or
  always-on backend hosting is required?
- Which uptime, backup, and data-retention thresholds must be met before public
  beta?
