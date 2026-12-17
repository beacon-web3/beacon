# 0025: Solana Wallet Connection Library for the Nuxt Frontend

## Status

Accepted

## Date

2026-12-17

## Context

Beacon's MVP on-chain actions start with wallet connection: `0.01 SOL` support
contributions and `0.2 SOL` curator stake locks
(`docs/decisions/0023-mvp-solana-event-monitoring-boundary.md`). The frontend
reads wallet, account, and balance state directly from an RPC node for display.

The Nuxt 4 web app needs a wallet connection library that supports Nuxt
auto-imports and works with the existing Vue 3.5 and Nuxt 4.7 stack. No wallet
library had been chosen before this record.

## Decision

Use `@vue-solana/nuxt` 4.18.0 as the wallet connection module for `apps/web`.

- The package is a Nuxt module with a single peer requirement,
  `nuxt: ^3.0.0 || ^4.0.0`, which the project's Nuxt 4.7.1 satisfies.
- It is added as a direct dependency now; registering it in `nuxt.config.ts`
  and wiring wallet UI stay in the wallet implementation plan.

## Alternatives Considered

### Hand-rolled wallet connection with `@solana/kit`

- Pros: No extra module; full control over providers.
- Cons: Must maintain wallet-standard discovery, account change listeners,
  and connection lifecycle code; more surface area for wallet bugs.
- Rejected for now.

### Direct `@solana/wallet-adapter` packages

- Pros: Widely used in the Solana ecosystem.
- Cons: Needs manual Vue/Nuxt integration and adds multiple adapter packages;
  does not provide a Nuxt module.
- Rejected for now.

## Consequences

- Wallet connection support follows `@vue-solana/nuxt` and its `@solana/kit`
  based stack (`@vue-solana/core`, `@vue-solana/vue`).
- No wallet UI, activation, support, or staking behavior changes until the
  module is registered and used.
- Revisit this choice if the package stops supporting the Nuxt major version
  in use.

## Related Specs

- `docs/architecture/system-design.md`
- `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md`
- `docs/product/mvp.md`
