# Plan: Enable @vue-solana/nuxt and Wallet Connection / Linking Flow

## Status

In Progress

## Linked Specs

- `docs/decisions/0025-solana-wallet-connection-library.md` — chosen library (`@vue-solana/nuxt` 4.18.0).
- `docs/decisions/0026-wallet-linking-uniqueness-and-no-unlinking.md` — one wallet per account, one account per wallet, and no unlinking in the MVP.
- `docs/product/mvp.md` — books-first MVP scope: "Discoverer Beacon account, with wallet linking before any Solana action"; MVP on-chain actions are wallet connection, `0.01 SOL` support, and `0.2 SOL` curator stake.
- `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md` — frontend reads wallet, account, and balance state directly from an RPC node for display; Django verifies transactions on demand, never custodies funds.
- `docs/decisions/0007-password-session-auth-foundation.md` — `wallet_address` is stored on the account model; wallet is separate from password auth.
- `docs/decisions/0009-google-social-auth-strategy.md` — social auth remains separate from wallet connection and on-chain identity.
- `docs/product/user-stories.md` — "I understand wallet connection comes later, before any on-chain action."

## Objective

Enable the installed `@vue-solana/nuxt` module in `apps/web`, let a signed-in
user connect a Solana wallet, and link it to their Beacon account by signing a
server-issued challenge message. Linking proves wallet ownership and stores the
public address in `Account.wallet_address`, which later support, stake, and
reactivation flows require.

This plan does not move any SOL, sign transactions, or replace Beacon account
authentication. Wallet connection is client-only and is not part of login.

## Scope

In scope:

- Register `@vue-solana/nuxt` in `apps/web/nuxt.config.ts` with a cluster
  setting that defaults to `devnet` and can be set to `mainnet` (or a custom
  RPC endpoint) through public runtime config.
- A small frontend composable over the module's wallet and message-signing
  composables.
- Backend companion API, because no write endpoint exists today:
  `GET /api/auth/me/` exposes `wallet_address` as read-only and there is no
  challenge or link endpoint.
  - `POST /api/auth/wallet/challenge/` — authenticated, CSRF-protected; returns
    a one-time challenge message and expiry.
  - `POST /api/auth/wallet/verify/` — authenticated, CSRF-protected; verifies
    the Ed25519 signature over the stored challenge, stores `wallet_address`,
    returns the account envelope.
- Wallet connect / disconnect UI on the dashboard for signed-in users, showing
  the connected address, the linked address, and a "Link this wallet" action.
- Error and state handling: no wallet installed, user rejects signing, expired
  or reused challenge, invalid signature, address mismatch.
- English and French copy, backend tests, Playwright E2E coverage, OpenAPI
  schema, CHANGELOG entry, and plan index update.

Out of scope:

- Support (`0.01 SOL`), curator stake (`0.2 SOL`), activation, reactivation,
  transaction building, and Solana program work. Those need their own plan and
  the empty `apps/contracts/` workspace.
- Wallet-based sign-in or account creation (stay with password and Google auth;
  decision 0009).
- Unlinking or relinking a wallet. Not supported in the MVP (resolved
  2026-12-17, see Resolved Questions).
- Production RPC infrastructure. Use the module default for development and a
  configured endpoint for production.

## Dependencies

- Product decisions: Wallet linking is required before any Solana action (MVP
  spec). Linking attaches proof of wallet ownership to an existing Beacon
  account and does not make the wallet an auth method.
- Technical decisions: Decision 0025 picks `@vue-solana/nuxt` 4.18.0. The
  package runtime plugin is client-only, so wallet discovery, connection, and
  signing run after hydration or in user actions. Module options go into public
  runtime config, so no secret or payer key may be set there.
- Existing gaps: No wallet challenge or verify endpoint exists.
  `cryptography` 51.0.1 (supports Ed25519) is already an API dependency.
- Resolved questions: Wallet uniqueness and unlinking policy (see Resolved
  Questions). No task is blocked on them.

## Codebase Patterns (follow these)

- **API calls**: `apps/web/app/composables/useApiFetch.ts` — `apiFetch<T>` sets CSRF on unsafe methods, `Accept-Language`, `credentials: 'include'`, 15s timeout, and throws `ApiFetchError`. Reuse it.
- **Account state**: `apps/web/app/stores/account.ts` — `AccountData` already has `wallet_address: string | null`; `fetchAccount()` refreshes it after linking.
- **Nuxt config**: `apps/web/nuxt.config.ts` — modules array, `runtimeConfig.public` (overridable with `NUXT_PUBLIC_*` env vars; see `docs/development/deployment.md`), i18n en/fr.
- **UI**: Nuxt 4 `app/` directory, `@nuxt/ui` v4 components, design tokens (`text-ink`, `text-ink-muted`, `bg-paper`, `border-rule`, `beacon-panel`), dark mode with `dark:`.
- **Backend views**: APIView classes in `apps/api/accounts/views/` (new `wallet.py`, re-exported in `views/__init__.py`), drf-spectacular `@extend_schema` annotations with `CSRF_HEADER_PARAMETER`, session auth + `IsAuthenticated`, throttle classes in `accounts/throttles.py` with rates in `settings.py`.
- **Backend tests**: auth endpoint tests live in `apps/api/tests/auth/` (pytest style, `api_client` fixture, `reverse()` names, separate CSRF client checks as in `test_sessions_csrf.py`); run via `bash scripts/test-postgres.sh tests/auth -q` (needs PostgreSQL/Docker).
- **Frontend tests**: Playwright in `apps/web/tests/e2e/`, helpers in `tests/e2e/auth/helpers.ts` and `tests/e2e/recommendations/helpers.ts`; no Vitest setup.
- **Gates**: `pnpm lint`, `pnpm typecheck`, `pnpm build` in `apps/web`; `ruff check` in `apps/api`.

## Phases

### Phase 1: Enable the Module

#### Task 1: Register @vue-solana/nuxt in Nuxt config

Description: Add `@vue-solana/nuxt` to `modules` in `apps/web/nuxt.config.ts`.
Expose `solana.cluster` (default `devnet`) and an optional endpoint in
`runtimeConfig.public`, following the existing `apiBaseUrl` /
`NUXT_PUBLIC_*` pattern. Add the variables to the deployment env table.

Acceptance criteria:

- [x] `@vue-solana/nuxt` is in `modules`; `solana` options are plain JSON values (`cluster`, optional `endpoint`); no payer or secret key is configured.
- [x] `NUXT_PUBLIC_SOLANA_CLUSTER` (default `devnet`) and optional endpoint override work.
- [x] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass; `/` still prerenders and no wallet or RPC work runs during SSR.
- [x] `pnpm peers check` shows no new peer issue.

Verification:

- [x] `pnpm typecheck && pnpm lint && pnpm build` passes in `apps/web`.
- [ ] Manual check: dev server starts, SSR renders with no wallet errors in the console.

Files likely touched:

- `apps/web/nuxt.config.ts`
- `docs/development/deployment.md`

Dependencies: None.

Estimated scope: Small.

#### Task 2: Wallet connection composable

Description: Add `apps/web/app/composables/useWalletConnection.ts` wrapping the
module's auto-imported `useSolanaWallets()`, `useSolanaWallet()`, and
`useSolanaSignMessage()`. Expose wallet list, selected wallet, connected
address, connect/disconnect, message signing, and errors. Call wallet actions
from the client only.

Acceptance criteria:

- [x] Exposes reactive wallet list, selected wallet, connected address, and connect/disconnect actions.
- [x] Wallet discovery and connection run only on the client (lifecycle hook or user action), never during SSR.
- [x] Shortened address display with the full address available to assistive tech.
- [x] Uses the module composables only; no new dependency.

Verification:

- [x] `pnpm typecheck` and `pnpm lint` pass.
- [ ] Manual check: with a wallet extension, connect and disconnect change state; without one, the empty state renders without errors.

Files likely touched:

- `apps/web/app/composables/useWalletConnection.ts` (new)

Dependencies: Task 1.

Estimated scope: Medium.

### Phase 2: Backend Wallet-Link API

#### Task 3: Wallet challenge endpoint

Description: Add `POST /api/auth/wallet/challenge/` (authenticated,
CSRF-protected, throttled like the other auth endpoints). Generate a one-time
challenge message that binds the account, the requested wallet address, a
random nonce, and an expiry. Store pending challenge fields on `Account`,
following the existing email-verification fields pattern (no new model).
Return the message and expiry.

Acceptance criteria:

- [x] Anonymous requests get 403 (existing `IsAuthenticated` behavior); unsafe method requires CSRF.
- [x] Challenge includes account identifier, wallet address, nonce, and issued/expiry timestamps; expiry is short (minutes, setting or constant).
- [x] A new challenge replaces the previous one for that account.
- [x] A throttle class follows `accounts/throttles.py`; response shape covered by tests and `@extend_schema`.
- [x] A challenge is rejected (400) if the requested address is already linked to another account.

Verification:

- [ ] `bash scripts/test-postgres.sh tests/auth -q` passes (workdir `apps/api`).
- [x] `ruff check` passes.
- [ ] Manual check: authenticated request with CSRF token returns a challenge.

Files likely touched:

- `apps/api/accounts/views/wallet.py` (new, re-exported in `views/__init__.py`)
- `apps/api/accounts/serializers.py`
- `apps/api/accounts/models.py` + new migration in `apps/api/accounts/migrations/`
- `apps/api/accounts/throttles.py`, `apps/api/beacon_api/settings.py`
- `apps/api/accounts/urls.py`

Dependencies: None (backend; can run in parallel with Tasks 1-2).

Estimated scope: Medium.

#### Task 4: Wallet verify endpoint

Description: Add `POST /api/auth/wallet/verify/` (authenticated,
CSRF-protected, throttled). Verify the Ed25519 signature over the stored
challenge against the submitted wallet address (`cryptography`). Check the
resolved linking rules: the address must not be linked to another account, and
the account must not already have a linked wallet. On success, store the
address in `Account.wallet_address`, clear the challenge, and return
`{ account }`. On failure, leave `wallet_address` unchanged. Add a unique
constraint on non-empty `wallet_address` values in the migration.

Acceptance criteria:

- [x] Invalid signature, wrong key, expired or missing challenge, reused challenge, or malformed address return 400 and never update the account.
- [x] The stored address is the one the challenge was issued for; a valid signature for another key or message is rejected.
- [x] An address already linked to another account returns a generic 400 (no disclosure of which account holds it) and does not update either account; enforced by a unique database constraint on non-empty `wallet_address` values.
- [x] On success, `wallet_address` is saved and returned; the challenge is consumed so replay fails.
- [x] An account that already has a linked wallet cannot replace it through verify (400); there is no unlink endpoint.
- [x] Anonymous requests get 403; tests cover success and each failure case; `@extend_schema` matches other auth views.

Verification:

- [ ] `bash scripts/test-postgres.sh tests/auth -q` passes.
- [x] `ruff check` passes.
- [ ] Manual check: challenge + signature from a devnet wallet links the address; tampering the message fails.

Files likely touched:

- `apps/api/accounts/views/wallet.py`
- `apps/api/accounts/serializers.py`
- `apps/api/accounts/urls.py`
- `apps/api/tests/auth/test_wallet_link.py` (new)

Dependencies: Task 3. Follows the resolved uniqueness and unlinking rules
below.

Estimated scope: Medium.

### Phase 3: Frontend Wallet-Link UI

#### Task 5: Wallet panel component and link flow

Description: Add `WalletPanel.vue` on the dashboard for signed-in users. It
lists discovered wallets, selects/connects/disconnects, shows the connected
address and the linked `account.wallet_address` (or a "No wallet linked"
state), and runs the link flow through `useApiFetch`:
`POST /api/auth/wallet/challenge/` for the connected address → sign the exact
message → `POST /api/auth/wallet/verify/` → `fetchAccount()`. Keep the link
methods in a small `useWalletLink.ts` composable if the component grows large.

Acceptance criteria:

- [x] Signed-in users see the wallet panel; signed-out users see nothing or a login prompt, never wallet actions.
- [x] "Link this wallet" is enabled only when a wallet is connected, message signing is available, and the connected address is not already linked.
- [x] Rejection, expired challenge, invalid signature, and mismatch errors render clearly and allow retry.
- [x] Already-linked state shows the linked address and does not prompt to link again; there is no unlink or replace action; copy states linking proves wallet ownership and does not move funds or change login.
- [x] Uses `@nuxt/ui` components and design tokens; accessible labels and a non-color-only status indicator.

Verification:

- [x] `pnpm typecheck`, `pnpm lint`, and `pnpm build` pass.
- [ ] Manual check against the running API with a devnet wallet: connect, link, reload and see the address; reject signing and see the error state.

Files likely touched:

- `apps/web/app/components/wallet/WalletPanel.vue` (new)
- `apps/web/app/composables/useWalletLink.ts` (new, optional split)
- `apps/web/app/pages/dashboard.vue`

Dependencies: Tasks 2, 3, 4.

Estimated scope: Large.

#### Task 6: i18n complete pass (en + fr)

Description: Add all wallet and linking strings to both locale files.

Acceptance criteria:

- [x] No raw user-facing strings in new components; all via `t()`.
- [x] Both `en.json` and `fr.json` updated with consistent keys.
- [x] Copy makes no profit, yield, or ownership claims; states linking does not sign transactions or move SOL.

Verification:

- [x] `pnpm lint` passes.
- [ ] Manual check: switch locale; wallet UI renders without missing keys.

Files likely touched:

- `apps/web/app/i18n/locales/en.json`
- `apps/web/app/i18n/locales/fr.json`

Dependencies: Task 5.

Estimated scope: Small.

### Phase 4: Tests And Docs

#### Task 7: Playwright E2E coverage

Description: Add E2E coverage for wallet UI states without a real extension,
using route mocks for the challenge/verify endpoints and a mocked connected
wallet (injected Wallet Standard mock or mocked composable state), following
`tests/e2e/auth/helpers.ts`.

Acceptance criteria:

- [ ] Spec: signed-out visitor does not see wallet actions.
- [ ] Spec: signed-in user sees the panel; with no wallet discovered, the empty state renders.
- [ ] Spec: link flow shows the linked address; a rejected signature shows an error.
- [ ] Existing specs continue to pass.

Verification:

- [ ] `pnpm test:e2e` passes (Playwright).

Files likely touched:

- `apps/web/tests/e2e/wallet/connect.spec.ts` (new)
- `apps/web/tests/e2e/wallet/helpers.ts` (new, if needed)

Dependencies: Tasks 5, 6.

Estimated scope: Medium.

#### Task 8: Documentation, changelog, and plan status

Description: Document the new endpoints in the OpenAPI schema (already via
`@extend_schema`) and in `apps/api/README.md` auth section; add the CHANGELOG
entry, update `plans/README.md`, and add any newly surfaced policy questions
to `docs/product/open-questions.md`.

Acceptance criteria:

- [ ] `CHANGELOG.md` has an entry covering module enablement, wallet panel, and the challenge/verify endpoints.
- [ ] `apps/api/README.md` documents both endpoints with auth and CSRF requirements; deployment docs list the new `NUXT_PUBLIC_SOLANA_*` variables.
- [ ] `plans/README.md` shows 0021's current status.
- [ ] Remaining Open Questions are added to `docs/product/open-questions.md`; no product policy is invented.

Verification:

- [ ] Manual check: changelog, plan index, and API docs render correctly; `tests/test_openapi.py` passes.

Files likely touched:

- `CHANGELOG.md`
- `plans/README.md`
- `apps/api/README.md`
- `docs/development/deployment.md`
- `docs/product/open-questions.md`

Dependencies: All prior tasks.

Estimated scope: Small.

## Checkpoints

- [ ] After Phase 1: module registered, web gates pass, no SSR or peer regressions.
- [ ] After Phase 2: challenge and verify endpoints work with server-side Ed25519 verification and tests pass.
- [ ] After Phase 3: a signed-in user can connect and link a wallet end-to-end in a real browser.
- [ ] Before completion: all acceptance criteria met, `pnpm build` and `pnpm test:e2e` pass, backend tests pass, changelog and docs updated.

## Risks And Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| No backend challenge/verify endpoint exists today | High | Tasks 3-4 add a minimal authenticated, CSRF-protected link API. |
| Two accounts link the same wallet or concurrent verify requests race | Medium | Unique database constraint on non-empty `wallet_address` plus a generic 400 error; catch IntegrityError and return the same 400. |
| Client-only wallet plugin breaks SSR or prerender | Medium | Keep wallet calls in client lifecycle or user actions; verify `/` prerender in `pnpm build`. |
| Mocking a wallet in Playwright is fragile | Medium | Use a small injected mock wallet or route mocks; keep real-wallet verification as a manual check. |
| Module options land in public runtime config | Medium | Configure only cluster and endpoint; never payer or secret keys. |

## Resolved Questions

Answered 2026-12-17:

- **Wallet uniqueness:** one Solana wallet address links to at most one Beacon
  account, and one account links one wallet at a time. This prevents two
  accounts from sharing a wallet for reputation, badge, or reward farming. If
  the address is already linked to another account, the API returns a generic
  400 that does not reveal which account holds it. A unique database constraint
  on non-empty `wallet_address` values enforces the rule.
- **Unlinking and relinking:** not supported in the MVP. A linked wallet cannot
  be unlinked or replaced through the API or UI. The linked address is tied to
  discoverer credit, stake, support, and badges; changing it needs a reviewed
  policy and a support process, and any future change is recorded in a new
  decision record.

These two rules are recorded in
`docs/decisions/0026-wallet-linking-uniqueness-and-no-unlinking.md`, and the
remaining questions below stay open.

## Open Questions

- Should wallet addresses display anywhere public (profiles, discoverer, support lists), and in shortened or full form? The MVP spec only requires the link before Solana actions.
- Which production RPC endpoint and cluster should deployed environments use?

## Conflicts With Existing Plans

None. Plan 0020 is Completed and deferred wallet flows to a wallet integration
plan. Plan 0019 (factory-boy postgeneration deprecation) is unrelated backend
tooling.
