# Changelog

All notable product, documentation, architecture, API, contract, and launch
changes should be recorded here.

This project follows a lightweight changelog format inspired by Keep a
Changelog. Use date-based entries until formal versioning starts.

## Unreleased

### Changed

- Velvet and gold brand palette across the web app (decision 0029, plan
  0025):
  - **Gold primary:** the primary accent is now the gold of the logo's star.
    It replaces cyan for buttons, links, icons and focus rings. Light mode
    uses a deep gold for text so it stays legible.
  - **Velvet secondary and neutrals:** a velvet secondary scale replaces the
    blue-grey `ledger` scale, and velvet-tinted `mist` neutrals replace slate.
  - **Surfaces:** light mode has lavender-tinted surfaces with velvet-ink
    text; dark mode uses the hero's night colours.
- Frontend e2e specs that open the header from the homepage now scroll past
  the hero scene first, since the header stays hidden until then.

### Added

- Firefly hero on the homepage (plan 0024):
  - The animated scene now opens the homepage at `/` and fills the first
    screen with the header hidden; the header slides in from the top once
    the scene is scrolled past and then stays. Fireflies blink over a foggy night
    field, gather swarm by swarm into the star of the Beacon logo, and the
    star's light then writes the logo's B and reveals the name "Beacon"
    under it, followed by the payoff line. The fog is one continuous gas,
    computed per pixel from slowly churning noise and carried by the air
    simulation, so stirring it leaves soft eddies that mix back in.
  - When the scene is done, two buttons appear under the payoff line: "Join
    early access" (to sign-up) and "See what Beacon is", which scrolls to the
    section about Beacon.
  - The scene starts by itself after a moment, and scrolling or a click
    starts it early. It never locks scrolling, and scrolling it fully out of
    view shows the finished scene. Reduced-motion visitors see the finished
    scene at once.
  - The existing homepage sections follow the scene unchanged. The old scene
    near the bottom of the page and its foreground image were removed.
  - The prototypes are kept in `prototypes/beacon-scene/`.

- Recommendation page keys and backend Solana hints (plan 0023, decisions 0027
  and 0028):
  - Added a stored unique random `Recommendation.page_key` (32 bytes as 64
    lowercase hex characters, migration 0006 with backfill for existing rows).
    Detail responses expose it read-only; create and update reject client
    values, and summary responses omit it.
  - Replaced the placeholder program ID and fake address hints with the
    deployed devnet program `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`
    and seed lists that match the program PDA seeds for
    `initialize_recommendation`, `activate_recommendation`, `top_up_stake`,
    `withdraw_stake`, and `support_recommendation`. Each seed entry declares
    its `ascii`, `hex`, or `base58` encoding.
  - Recommendation create now returns initialization `solana_hints`; stake
    top-up and reclaim return `top_up_stake` and `withdraw_stake` hints.
  - All Solana action endpoints (recommend, reactivate, stake top-up, stake
    reclaim, support prepare, support confirm) now require a linked wallet
    address and return `400` before any database change when it is missing.
- MVP curator stake and support custody program (plan 0022, decisions 0027 and
  0028) in `apps/contracts/programs/beacon`:
  - Replaced the `ping` placeholder with the `beacon` program: five PDA
    accounts per recommendation (`page_key` namespace), constants for the
    `0.2 SOL` minimum stake, `0.05 SOL` minimum top-up, fixed `0.01 SOL`
    support, 14-day lock, and 90-day inactivity window.
  - Instructions: `initialize_recommendation`, `activate_recommendation`,
    `top_up_stake`, `withdraw_stake`, and `support_recommendation`, with
    anchor events for state changes and checked arithmetic.
  - `SupportLedger` stores a support counter and a rolling SHA-256 hash chain
    over supporters, supporter numbers, cycles, and amounts. The backend API
    enforces one support per wallet; a repeated on-chain support is accepted.
  - LiteSVM tests cover initialization, stake activation, top-up, withdrawal,
    support records, and cross-instruction invariant and failure cases.
  - Upgraded the devnet program
    `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze` under the existing wallet
    and upgrade authority. Mainnet stays blocked, and `SupportVault` has no
    release path on devnet.
  - Updated `apps/contracts/README.md` with the instructions, accounts,
    boundaries, and deploy commands.
- Wallet connection and linking (plan 0021, decisions 0025 and 0026):
  - Registered `@vue-solana/nuxt` in `apps/web/nuxt.config.ts` with the
    `devnet` cluster default, overridable through
    `NUXT_PUBLIC_SOLANA_CLUSTER`, and added `useWalletConnection` and
    `useWalletLink` composables.
  - Dashboard `WalletPanel` for signed-in users: lists detected wallets,
    connects and disconnects, shows the connected and linked addresses, and
    links a wallet by signing a server-issued challenge. Includes error states
    for rejected signing, expired challenges, and invalid signatures, with
    English and French copy. There is no unlink or replace action.
  - Backend `POST /api/auth/wallet/challenge/` and
    `POST /api/auth/wallet/verify/` endpoints: authenticated, CSRF-protected,
    and throttled, with Ed25519 signature verification through `cryptography`.
    One wallet links to one account and one account links one wallet, enforced
    by a unique constraint on non-empty `wallet_address` values. Pending
    challenge fields were added to `Account` (migrations 0003 and 0004).
  - Playwright E2E coverage for the wallet panel and link flow using a mocked
    Wallet Standard wallet and mocked challenge/verify responses.
- Anchor workspace in `apps/contracts/` (Anchor 1.2.2, Solana CLI 3.1.10,
  Rust 1.89.0): minimal `beacon` placeholder program with a `ping` instruction
  and LiteSVM test, Cargo workspace and lockfile, `Anchor.toml` configured for
  `devnet` with the existing devnet wallet, and updated contract README with
  build, test, and deploy commands. The placeholder is not Beacon contract
  behavior.
- Frontend for the recommendation API (plan 0020): public discovery list at
  `/recommendations` (search with minimum length, category filter, ordering,
  pagination, shareable query params, loading/empty/error states), detail
  pages at `/recommendations/:id` (discoverer credit, read-only support count
  and supports list, public badges preview, bookmark toggle for authenticated
  users, not-found state), and the authenticated create flow at
  `/recommendations/create` (zod validation, category multi-select, server
  error surfacing including canonical-duplicate 400s). Added the
  `useRecommendationsApi` composable, shared recommendation types,
  Discover/Create navigation entries, dashboard discovery links, and English
  and French copy. Wallet-dependent flows (activation, support, staking)
  remain out of scope.
- Public read-only `GET /api/categories/` endpoint (active categories ordered
  by name; optional `?content_type=` filter that includes unscoped
  categories), consumed by the discovery filters and the create form.
- Playwright E2E coverage for discovery (list, filters, French locale),
  detail (anonymous view, bookmark toggle, not-found), and create (anonymous
  redirect, happy path, duplicate error).
- Full-bleed "Beacon scene" section on the home page before the final CTA: a
  night sky of drifting fireflies that swarm into the 4-point Beacon star,
  bloom, and scatter again — ported from the standalone beacon animation and
  driven by the whole section instead of a visible button (click or press
  the labeled control; reduced-motion aware and paused while off-screen),
  layered over the bushes foreground silhouette. On desktop (mouse
  pointers), the fireflies also startle and flee from the cursor while  the scene is idle, flaring briefly as they scatter. Visual only: no new
  section copy, just screen-reader labels in English and French.
- Finish line for the Beacon scene: once a run ends (swarm, form, recede,
  bloom), "Together, we can light the way." / "Ensemble, nous pouvons
  éclairer le chemin." fades into the sky, centered on the screen width at
  the star's height on tablet and desktop — dropping just below the star on
  phones, where a centered line would otherwise collide with it — with a
  mobile-only soft break after the opening word so the wrap reads cleanly
  and nothing overflows at mobile, tablet, or desktop widths.

### Changed

- Refreshed web and API dependencies to their latest compatible versions:
  Nuxt 4.7.1, Nuxt UI 4.13.3, Pinia 4.1.1 with `@pinia/nuxt` 1.0.4,
  `@nuxtjs/i18n` 10.8.0, Tailwind CSS 4.3.5, Zod 4.6.7, ESLint 10.17.0,
  vue-tsc 3.4.3, Playwright 1.66.0, ruff 0.17.8, pytest 9.2.0, and other
  minor/patch pins. Kept `h3` on 1.x (Nuxt's server runtime uses h3 1.x, not
  the h3 2.x rewrite) and
  TypeScript on 6.x (7.x native compiler not yet supported by vue-tsc), and
  pinned Django 6.0.11 because some API dependencies do not declare 6.1 yet.
- Added `@vue-solana/nuxt` 4.18.0 to `apps/web` and registered it in
  `nuxt.config.ts` with a `devnet` default cluster (decision 0025).
- Home page and navigation copy now consistently uses "recommendation"
  wording in English and French (hero, signal/how-it-works/ledger sections,
  and the nav label).
- The Beacon scene now plays only once per page load: clicking it after it
  finishes no longer scatters and replays the fireflies, so the payoff line
  stays on screen (the reset-on-click path and its "Reset the Beacon
  animation" label were removed).
- Plain-language copy pass in English and French: removed the "Editorial
  Ledger" logo tagline, renamed the "Ledger" nav entry to "Support
  preview", dropped the password-reset page's account-enumeration
  explanation, replaced internal roadmap phrasing on the signup, login, and
  dashboard pages, and swapped the "signal"/"canonical" metaphors for plain
  wording (e.g. "Main page", "New recommendation"). Spec-mandated framing
  (curator stake, conviction, participation-not-refundable notices) is
  unchanged.

### Fixed

- CORS now sends `Access-Control-Allow-Credentials: true` and allows the
  `Idempotency-Key` request header, so the frontend's credentialed
  `apiFetch` calls (session, CSRF, create/bookmark POSTs) succeed
  cross-origin; previously only SSR requests worked and every client-side
  API call was blocked by the browser.
- The recommendation detail page detects 404s coming through
  `useAsyncData` (Nuxt wraps handler errors with `createError`, which keeps
  `statusCode` but not the `ApiFetchError` class), so the not-found state
  renders instead of the generic error alert.
- Declared the missing `h3` dependency in `apps/web`: bare
  `import ... from 'h3'` in server routes previously resolved to a stray
  h3 v2 RC from pnpm's hidden hoist while Nitro runs h3 v1, crashing
  `POST /api/cap/redeem` with a 500 and blocking every real login/signup.
- The login wall around `/recommendations/create` renders for real now:
  anonymous visits previously pushed `/login?redirect=...` into the address
  bar while the create page stayed on screen, because the redirect was fired
  from the page's own setup during hydration. The gate moved to a new `auth`
  route middleware that runs before the page mounts, and after login both the
  email flow and Google's `next` honor the wall's `?redirect=` target
  (validated as a same-site path) instead of always landing on
  `/dashboard`, so the visitor returns to the page behind the wall.
- The mobile navigation menu is no longer empty: `UHeader` only renders its
  `left`/`right` slots plus a `body` slot inside the mobile panel, and the
  nav links lived in the header's default (desktop-only) slot, so the
  hamburger opened a blank full-screen panel with no way to reach any page.
  The panel now renders the navigation links (vertical layout, closing on
  navigation) and announces itself as "Navigation menu" instead of the raw
  translation key `header.title` that Nuxt UI 4.9 hardcodes but never ships
  in its locale files. For signed-in readers, Dashboard and Log out moved
  into the panel body below the `lg` breakpoint: the reused header right
  slot overflowed the panel horizontally (531px of actions in a 388px
  viewport at 390px wide), and Create is already a panel nav entry. The
  auth layout (`/login`, `/signup`, `/verify-email`, password reset) had
  the same empty panel and got the same fix.
- The login wall and post-login redirects no longer drop the visitor
  locale: the auth middleware now routes to `localePath('/login')` (a
  French visitor on `/fr/recommendations/create` lands on `/fr/login`, not
  the English page), and every fallback target after login (email flow and
  Google's `next` on both login and signup) uses the localized `/dashboard`.

### Changed

- Made the recommendation model content-type-agnostic ahead of future non-book
  media: `BookRecommendation` was renamed to `Recommendation`; `author_names`
  became `creator_names`; the single `category` FK became a `categories` M2M
  (with `content_type` scoping on `Category`); added a `content_type`
  discriminator (default `BOOK`), a generic `metadata` JSON field, and reserved
  optional fields (`release_year`, `language`, `runtime_minutes`,
  `season_count`, `episode_count`, `platform`, `edition_format`). The
  recommendation list/detail/create/update API contract was updated to match
  (`creator_names`, `content_type`, `categories`). The `bookrec_cat_status_support_idx`
  index was replaced with `bookrec_ct_status_support_idx`; the remaining
  `bookrec_*` index names are kept unchanged for now to avoid migration churn.

### Fixed

- Auth hardening: signup duplicate errors no longer reveal whether an email or
  username is already taken (single generic `non_field_errors` message), and
  login for an unknown identifier now performs a dummy password-hash comparison
  so response timing is comparable to a wrong-password login (preventing user
  enumeration via response body or timing).

### Changed

- Refactored `apps/api/recommendations/views.py` (1,328 lines) and
  `apps/api/accounts/views.py` (605 lines) into `views/` packages grouped by
  concern (core/list, activation, support, stake, bookmarks, badges, duplicates
  for recommendations; auth/session and social/read for accounts). All existing
  `from <app>.views import ...` imports and test mock targets
  (`accounts.views.transaction`, `accounts.views.send_mail`) are preserved via
  `__init__.py` re-exports. No behavior or public API changes.

### Added

- Recommendation lifecycle API Phase 6 (media fields): added `cover_image_url` (nullable, blank-by-default `URLField`, max_length=2048) to `BookRecommendation` and `avatar_url` (same contract, max_length=2048) to `Account`, with generated migrations; exposed `cover_image_url` on summary/detail/create/update serializers and the recommendation list endpoint, and `avatar_url` on `AccountRefSerializer`/`ProfileSerializer` (null when not set). No file upload infrastructure was added.
- Recommendation lifecycle API Phase 1 foundation: URL routing for
  `/api/recommendations/` and `/api/accounts/`, serializer layer, per-endpoint
  throttle scopes (env-configurable), and idempotency infrastructure
  (`Idempotency-Key` support with hashed key storage, replay, and TTL).
- Recommendation lifecycle API Phase 2 recommendation CRUD:
  `GET /api/recommendations/` (paginated list with filtering and search),
  `GET /api/recommendations/{id}/` (detail), `POST /api/recommendations/`
  (create), and `PATCH /api/recommendations/{id}/` (update), including
  canonical-work uniqueness protections.
- Recommendation lifecycle API Phase 3 activation endpoints:
  `POST /api/recommendations/{id}/recommend/` activates an inactive
  recommendation for its first cycle — enforces the `0.2 SOL` minimum recommender
  stake, rejects already-active recommendations and callers who already hold an
  active participant, creates the `RecommenderParticipant`, and returns Solana
  transaction hints inside an atomic, row-locked block; and
  `POST /api/recommendations/{id}/reactivate/` reactivates later cycles with an
  incremented reactivation number and the same stake minimum and hints.
- Recommendation lifecycle API Phase 3 support flow: two-phase support with
  `POST /api/recommendations/{id}/support/` (prepare) validating eligibility and
  returning a quote plus Solana transaction hints with no database writes, and
  `POST /api/recommendations/{id}/support/confirm/` creating the `Support`
  record at the fixed `0.01 SOL` (10,000,000 lamports) amount with atomic
  `supporter_number` sequencing under `select_for_update()`, idempotency-key
  replay protection, and the support-during-INACTIVE state transition (back to
  ACTIVE when an active `RecommenderParticipant` exists, otherwise stays
  INACTIVE). Added `GET /api/recommendations/{id}/supports/` to list supporters
  publicly, ordered by `supporter_number`.
- Recommendation lifecycle API Phase 4 bookmarks, curator follows, badges,
  and reputation: `POST`/`DELETE /api/recommendations/{id}/bookmark/` with
  `GET /api/accounts/me/bookmarks/`; `POST`/`DELETE
  /api/accounts/{username}/follow/` plus followers/following lists;
  recommendation badge awards; and public account reputation/profile
  endpoints.
- Recommendation lifecycle API Phase 5 duplicate report and stake endpoints:
  `POST /api/recommendations/{id}/report-duplicate/` files a PENDING
  `DuplicateReport` (optional `suspected_duplicate_of` and `reason`, 409 on
  repeat filing, 400 on self-reference) with
  `GET /api/recommendations/{id}/duplicate-reports/` for admin paginated review;
  `POST /api/recommendations/{id}/stake/` top-ups an existing participant's
  locked stake (50,000,000 lamport minimum, never changes lifecycle state) and
  `DELETE /api/recommendations/{id}/stake/` reclaims an active position in full
  under `select_for_update()`, both returning Solana transaction hints; and
  `GET /api/recommendations/{id}/stake/history/` lists participant history
  publicly ordered by `reactivation_number`. Extended throttle coverage to the
  stake and duplicate-report endpoints.

### Documentation

- Added ADR 0024 resolving that future upvote/support credit and reward share on
  an active recommendation are weighted linearly by each recommender's locked SOL
  share across the active recommender and historical recommenders. Supersedes ADR
  0016 (diminishing returns). Updated decision records 0011/0013/0014/0015/0017,
  tokenomics specs, MVP scope, assumptions, open questions, and plan references to
  the linear weighting. Clarified that the `0.2 SOL` recommender minimum keeps a
  recommendation cycle active while an active `RecommenderParticipant` holds it
  and that the original discoverer and prior reactivators may reactivate a
  deactivated recommendation while remaining in the historical recommender set.
- Moved `docs/plans/` to the repository root as `plans/` and updated all
  internal, decision-record, agent-config, and README links to reference the
  new location.

### Fixed

- Fixed Vercel `collectstatic` `KeyError: 'staticfiles'` by adding `whitenoise`
  to `pyproject.toml` so it is included in the `uv.lock` resolved set, which
  Vercel's Python runtime installs from.
- Added an admin superuser seed migration for production deploys so Django admin
  is accessible without manual `createsuperuser` on a fresh Vercel database.
- Adjusted social auth test assertions to account for the seeded superuser row
  in the test database.

- Review agent now includes untracked (new) files in the default uncommitted
  scope. Previously, only tracked modified files were reviewed, which meant new
  implementations, configs, and documentation files were silently skipped.

### Changed

- Migrated the backend dependency management from `pip` + `requirements.txt` to
  `uv` + `pyproject.toml` + `uv.lock`. Deleted `requirements.txt` and
  `requirements-dev.txt`. Updated the Dockerfile, CI workflow, and README to
  use `uv`. Vercel resolves dependencies from the lockfile directly.
- Explicitly set `"default"` storage backend in `STORAGES` alongside the
  whitenoise staticfiles backend.
- Lead Developer agent: replaced `--taskIndex` (0-based) with `--task` (accepts
  both 1-based task numbers and standalone descriptions) and added `--phase`
  flag to implement all tasks in a given phase. `--plan` now accepts bare plan
  numbers (e.g. `--plan 0018`) in addition to full filenames.
- Lead Developer agent: added plan resolution by number — searches `plans/`
  then `plans/completed/` for matching files.
- Lead Developer agent: added plan parsing that supports both phase-grouped
  format (`### Phase N: Name` / `#### Task N: Name`) and legacy flat format.
- Plan template restructured with explicit phase groupings (`### Phase N: Name`
  containing `#### Task N: Name` tasks with globally numbered tasks).
- Planner agent now produces phase-grouped plans matching the updated template.
- Human docs updated with new CLI options, task/phase selection, and plan
  resolution examples.
- Aligned MVP, vision, user story, treasury, tokenomics, staking, architecture,
  assumptions, open question, whitepaper-outline, and lifecycle plan docs with
  the accepted hybrid recommendation lifecycle while leaving reward formulas,
  inactivity timing, and anti-whale controls unresolved.
- Aligned product, architecture, tokenomics, risk, whitepaper, assumptions, open
  question, and lifecycle plan docs with standalone-work or series-level
  canonical identity while leaving duplicate scoring, metadata enrichment, and
  manual-review service levels unresolved.
- Aligned recommendation lifecycle docs with the accepted zero-locked-SOL and
  90-day inactivity rule while leaving reward split policy unresolved.
- Aligned product and lifecycle planning docs with the accepted default
  reactivation moderation policy.
- Aligned tokenomics, product, architecture, and lifecycle planning docs with the
  accepted minimum-stake and no-deposit-cap policy while leaving credit weighting
  and anti-whale controls unresolved.
- Aligned tokenomics, staking, product, architecture, and lifecycle planning docs
  with the accepted diminishing-returns principle while leaving the exact curve,
  caps, stake increments, and reward split formulas unresolved.
- Aligned product, tokenomics, staking, architecture, and lifecycle planning docs
  with accepted recommender balance and top-up minimum rules.
- Aligned product, tokenomics, architecture, assumptions, open questions, and
  lifecycle planning docs with fixed `0.01 SOL` MVP support contributions.
- Aligned product, tokenomics, risk, assumptions, and open question docs with
  accepted step-based milestone reward timing.
- Resolved the MVP Solana event monitoring boundary: hybrid pull — frontend
  direct RPC reads for display, Django on-demand RPC verification at record
  time; no worker, indexer, cron, or WebSocket listener in the MVP hosting
  shape (see `docs/decisions/0023-mvp-solana-event-monitoring-boundary.md`).
- Accepted `docs/decisions/0010-mvp-free-hosting-stack.md` with the final
  stack: Vercel Hobby for both Nuxt and Django through Vercel Services (one
  domain) plus Neon free-tier PostgreSQL.
- Dropped Google OAuth from MVP scope (Google Console access unavailable);
  email/password is the MVP auth path.
- Updated the deployment checklist to Google SMTP and documented cold-start
  and rollback procedures in `docs/development/deployment.md`.
- Plan `0015-mvp-free-hosting-setup.md`: all implementation work complete;
  awaiting the manual production smoke test before archive.

### Added

- Added the Review Agent: a read-only code review agent that prints a
  findings-only report. Supports auto-routing between direct and orchestrate
  modes, domain-based specialist sub-agents, and uncommitted/selected/branch-wide
  scopes. Default scope (`uncommitted`) reviews all uncommitted changes
  (staged + unstaged via `git diff HEAD`). Config at
  `.opencode/agents/review-agent.json`, agent instructions at
  `.opencode/agents/review-agent.md`, human docs at
  `docs/development/review-agent.md`.
- Added the Lead Developer Agent: a plan-driven implementation agent that builds
  features across domains with pre-flight and post-flight validation gates.
  Supports auto-routing between direct and orchestrate modes, five specialist
  sub-agent types (frontend, backend, web3, shared, documentation) with file
  ownership boundaries, two-tier skill loading (core + dynamic), and plan status
  tracking. Config at `.opencode/agents/lead-developer.json`, agent instructions
  at `.opencode/agents/lead-developer.md`, human docs at
  `docs/development/lead-developer.md`.
- Added the Planner Agent: a spec-aware planning agent that reads product specs,
  decisions, assumptions, and codebase context to produce structured
  implementation plans in `plans/`. Supports auto-routing between quick
  plan (light context gathering) and full plan (thorough codebase exploration),
  three core skills (spec-driven-development, planning-and-task-breakdown,
  context-engineering), dynamic domain skill loading, conflict detection against
  existing plans, and direct output to plan files consumable by the lead-developer
  agent via `--plan`. Config at `.opencode/agents/planner.json`, agent
  instructions at `.opencode/agents/planner.md`, human docs at
  `docs/development/planner.md`.
- Accepted the hybrid recommendation lifecycle decision covering permanent
  discoverer credit, single active recommendation cycles, reactivation after
  inactivity, and historical recommender stake additions for future
  upvote/support credit.
- Accepted the canonical work and series identity decision covering series-level
  MVP pages, high-sensitivity duplicate-risk detection, duplicate reports, and
  manual review for risky candidate pages.
- Accepted the MVP recommendation inactivity rule as zero locked recommender SOL
  plus 90 days with no new support before an active cycle becomes eligible for
  inactive status.
- Accepted the MVP reactivation moderation policy: no moderation review by
  default for valid, undisputed inactive pages, with review required for flagged,
  disputed, duplicate-reported, or unsafe pages.
- Accepted the MVP recommender stake policy: `0.2 SOL` minimum to activate or
  reactivate a recommendation, with no maximum deposit cap for eligible
  recommenders.
- Accepted diminishing returns as the MVP anti-whale principle for any extra
  locked-SOL influence on future credit, rewards, ranking, or visibility.
- Accepted the MVP recommender stake balance rule: recommender participants must
  hold either `0 SOL` or at least `0.2 SOL`, and later top-ups above a qualifying
  balance must be at least `0.05 SOL`.
- Accepted fixed `0.01 SOL` support/upvote contributions for MVP.
- Accepted step-based milestone reward evaluation for MVP while leaving exact
  thresholds, formulas, and splits unresolved.
- Added bookmarks, curator follows, and badge history to architecture backend
  product concepts and data model concepts.
- Added recommendation lifecycle API planning note to OpenAPI docs.
- Hidden unused third-party admin models (allauth, sites, auth Group) from
  Django admin to show only the Account model.

## 2026-07-01

### Added

- Added local console email backend support for manual auth testing and Django
  admin visibility/actions for email verification metadata and resending
  verification codes to unverified accounts.
- Added a proposed MVP free hosting decision and implementation plan covering
  Vercel frontend hosting, Render or Cloud Run Django hosting, Neon or Aiven
  PostgreSQL hosting, production environment setup, and manual blockers for
  provider accounts and Solana event monitoring architecture.
- Documented the recommended MVP hosting stack as Vercel for Nuxt, Render for
  Django, and Aiven PostgreSQL, including rationale, alternatives, Solana
  indexing boundaries, and a later self-hosting migration shape.
- Added public backend Swagger/OpenAPI documentation with `drf-spectacular`,
  generated schema output at `/api/schema/`, Swagger UI at
  `/api/docs/swagger/`, ReDoc at `/api/docs/redoc/`, auth endpoint schema
  annotations, and regression coverage.
- Added Google social auth with backend-owned OAuth/OIDC exchange,
  `django-allauth` provider storage, verified-email account linking, social-only
  account creation with generated usernames, Nuxt login/signup controls, a
  session-confirming dashboard target, API docs, and an auth strategy decision
  record.

### Changed

- Hardened Google social auth remediation by routing provider exchange/extraction
  through allauth, enforcing strict verified Google identity normalization,
  explicitly reactivating inactive accounts only after verified proof, expanding
  backend regression coverage, and renaming the backend callback module as
  Google-specific.

## 2026-06-26

### Added

- Added backend auth localization for English/French language negotiation,
  localized auth validation/detail messages, localized auth emails, French Django
  message catalogs, and Nuxt auth API `Accept-Language` forwarding.
- Added backend auth hardening with captcha-before-duplicate signup validation,
  case-insensitive account uniqueness constraints, auth request throttles, CSRF
  regression coverage, and configurable production cookie/HTTPS/email settings.
- Added a portable backend PostgreSQL test runner that starts the Compose
  database service before running pytest from the local virtual environment or
  API container.
- Added browser-session CSRF token issuance for successful login and email
  verification, a shared Nuxt backend API transport for CSRF headers, frontend
  reCAPTCHA v2 Invisible execution, and Playwright coverage for auth request
  CSRF/reCAPTCHA behavior and password reset confirmation.
- Added and completed an auth test split plan covering backend auth API tests and
  frontend auth Playwright tests.
- Added a runtime toolchain upgrade plan for future Python, Node.js, and pnpm
  upgrades with separate verification patches.

### Changed

- Completed integrated runtime toolchain verification across Node.js `v24.16.0`,
  pnpm `11.9.0`, local Python `3.14.6`, and Docker Python
  `python:3.14.6-slim`; frontend install/lint/typecheck/build/E2E, local
  backend checks/Ruff/PostgreSQL tests, and Docker build/check/migrate/Ruff/pytest
  all passed.
- Aligned the backend Docker runtime image from `python:3.10-slim` to
  `python:3.14.6-slim`; the no-cache image build, containerized Django checks,
  migrations, Ruff checks, and pytest suite passed under Python `3.14.6`.
- Applied the backend local Python runtime target update from `3.10.10` to
  `3.14.6` across the local pin, backend setup docs, CI Python setup, and Ruff
  target, including the required Python 3.14 Ruff formatter update and
  `psycopg[binary]` packaging for fresh local virtual environments; Django,
  Ruff, and PostgreSQL-backed tests pass under Python `3.14.6`.
- Updated the frontend pnpm package-manager pin and CI installer from `11.5.0`
  to `11.9.0`; the frozen install, lint, typecheck, build, and E2E checks passed
  without lockfile or application dependency drift.
- Aligned the frontend CI Node.js runtime pin with the web `.nvmrc` Node.js
  `24.16.0` target; local frontend install, lint, typecheck, build, and E2E
  checks passed under Node.js `v24.16.0` with pnpm `11.5.0`.
- Updated the Nuxt frontend framework dependency batch covering Nuxt, Nuxt UI,
  Nuxt ESLint, and ESLint, with lint, typecheck, build, and route checks passing.
- Updated the low-risk frontend dependency batch covering Iconify icon sets,
  Prettier, lint-staged, Tailwind CSS, and vue-tsc, with frontend lint,
  typecheck, and build checks passing.
- Updated the frontend Playwright E2E tooling dependency to `@playwright/test`
  1.61.1, with Chromium install and E2E tests passing.
- Updated the backend Django dependency to 5.2.15, with Django system checks,
  Ruff checks, and PostgreSQL-backed tests passing.
- Updated the backend `django-environ` dependency to 0.14.0, with settings
  parsing checks and PostgreSQL-backed tests passing.
- Updated backend test tooling dependencies to pytest 9.1.1 and Ruff 0.15.20,
  with Ruff checks and PostgreSQL-backed tests passing.
- Added explicit local runtime pins for the web Node.js version and API Python
  version, with setup docs aligned to the completed dependency upgrades.
- Updated backend auth docs and configuration examples for password confirmation,
  session CSRF usage, throttle responses, email verification attempts, and email
  delivery settings.
- Hardened backend auth defaults and follow-ups by requiring authentication by
  default in DRF, explicitly marking public auth endpoints, throttling password
  reset confirmation, moving signup verification email dispatch after commit,
  using standard Django CORS middleware, and removing redundant email unique
  indexing while retaining Django's required username uniqueness.
- Tightened backend auth follow-ups by making post-commit signup verification
  email delivery best-effort, making email verification code consumption
  single-use under concurrent confirmation attempts, adding identifier-aware auth
  throttling, documenting email delivery failure behavior, and recording the
  production reCAPTCHA launch TODO.
- Improved auth error handling by preserving generic password reset and email
  verification resend responses when email delivery fails, logging reCAPTCHA
  transport/parse failures without secrets, surfacing safe API validation details
  through a shared web composable, adding localized retry copy, and making failed
  reCAPTCHA script loads retryable.
- Updated placeholder contracts, scripts, SDK, config, and types README files
  with current implementation status and boundaries.
- Split monolithic backend and frontend auth test files into focused auth,
  account, settings, and Playwright E2E modules without changing auth behavior.

### Fixed

- Fixed French backend translations for password-complexity validation and added
  regression coverage for weak-password signup errors under `Accept-Language: fr`.


## 2026-06-25

### Added

- Added a password-based Django session auth plan, API contract, and decision
  record covering signup, email-or-username login, password reset, reCAPTCHA v2
  Invisible, and reserved profile fields.
- Added the Beacon Editorial Ledger frontend design-system foundation for the
  Nuxt app, including Tailwind CSS 4 tokens, Nuxt UI theme defaults, book-first
  landing-page components, and restrained light/dark theme support.
- Added a clearer homepage narrative covering early book signals, the
  books-first participation loop, public reputation, and pre-signing ledger
  clarity.
- Added French localization for the web app.
- Added backend email verification OTP support with hashed six-digit codes,
  generic resend responses, configurable per-code attempt limits, login gating
  for unverified accounts, and API docs for verification request and confirmation
  endpoints.
- Added a dedicated Nuxt email verification form with segmented OTP confirmation,
  resend, localized copy, and redirects from signup or unverified login.
- Added trust-minimized protocol custody specs covering program-controlled
  Solana accounts, upgrade authority risk, multisig/timelock staging, custody
  dashboard requirements, and a proposed decision record.


### Changed

- Updated the Nuxt email auth form to use Nuxt UI form controls, password
  visibility toggles, and form-field help text for signup password requirements.
- Added Zod-backed Nuxt UI schema validation to auth forms, including field-level
  required, email, signup password policy, and password confirmation checks.
- Refactored the Nuxt email auth form to move submission state into a composable,
  remove reserved wallet/reputation helper copy from the form body, and show
  signup password requirements progressively.
- Replaced the web app's warm parchment color system with a minimal digital
  palette using off-white surfaces, deep navy ink, cyan accents, and clean
  blue-black dark mode surfaces.
- Redesigned the homepage as a sparse early-adopter landing page with a short
  Nuxt UI hero badge, live signal preview, focused reasons, simplified product
  loop, ledger clarity, and final early-access CTA.
- Reframed web starter copy toward books-first discovery and public reputation,
  avoiding passive-yield, guaranteed-return, and profit-first language.
- Replaced the Persian web locale with French and updated localized navigation,
  documentation, and smoke-test expectations.

## 2026-06-21

### Added

- Added product documentation for Beacon's books-first discovery marketplace,
  governance, treasury, risks, staking, rewards, and whitepaper outline.
- Added documentation governance files for decision records, open questions,
  assumptions, and roadmap tracking.
- Added implementation-plan documentation for breaking larger features into
  smaller tasks with acceptance criteria and verification steps.
- Added agent instructions requiring future agents to consult canonical specs
  and maintain decision records, plans, assumptions, open questions, and the
  changelog for significant work.

### Changed

- Updated project guidance to frame Beacon as a discovery and reputation network
  rather than a passive yield or guaranteed-return product.
- Updated the login and signup pages to use the same minimal Beacon visual
  system, early-access copy, and shared email access panel.
- Pinned the frontend CI workflow to pnpm 11.5.0 so GitHub Actions can install
  dependencies from the app-local web package metadata.
