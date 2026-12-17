# 0026: Wallet Linking Uniqueness and No Unlinking in the MVP

## Status

Accepted

## Date

2026-12-17

## Context

The MVP requires wallet linking before any Solana action
(`docs/product/mvp.md`). `Account.wallet_address` already exists, and
`plans/0021-wallet-connection-and-linking.md` adds a challenge and verify flow
that proves wallet ownership and stores the address.

That flow needs two rules the specs did not state: whether the same wallet can
link to more than one Beacon account, and whether a user can unlink or replace
a linked wallet. Without a rule, two accounts could share one wallet to farm
reputation, badges, or milestone rewards, and users could detach a wallet from
discoverer credit, stake, support, or badge history.

## Decision

For the MVP:

- One Solana wallet address links to at most one Beacon account.
- One Beacon account links one wallet at a time.
- The link is permanent for the MVP: there is no unlink or replace action in
  the API or the UI.

If the requested address is already linked to another account, or the account
already has a linked wallet, the API returns a generic `400` error that does
not reveal which account holds the address. A unique database constraint on
non-empty `wallet_address` values enforces the rule, including under
concurrent requests.

Linking stays separate from Beacon authentication. It proves ownership of the
wallet address and attaches it to the signed-in account; it does not change
how the user logs in.

## Alternatives Considered

### Allow one wallet on several accounts

- Pros: No change to the account model.
- Cons: Lets one wallet collect reputation, badges, or rewards across accounts;
  breaks the one-wallet-one-curator assumption behind anti-abuse checks.
- Rejected.

### Allow users to unlink or replace a wallet in the MVP

- Pros: Users can recover from a lost or rotated wallet.
- Cons: The linked address is tied to discoverer credit, stake, support, and
  badge history; changing it needs a reviewed policy and support process that
  are not in MVP scope.
- Deferred; any future rule needs a new decision record.

## Consequences

- A user who needs to change wallets must wait for a future policy and support
  process.
- Linking a wallet owned by another Beacon account fails with a generic error.
- `plans/0021-wallet-connection-and-linking.md` Tasks 3 and 4 enforce these
  rules, and the UI has no unlink or replace action.
- A user who loses access to a linked wallet cannot move its Beacon account to
  a new wallet in the MVP.

## Related Specs

- `docs/product/mvp.md`
- `docs/decisions/0007-password-session-auth-foundation.md`
- `docs/decisions/0009-google-social-auth-strategy.md`
- `docs/decisions/0025-solana-wallet-connection-library.md`
- `plans/0021-wallet-connection-and-linking.md`
