# Plan: Recommendation Page Key And Backend Solana Hints

## Status

Completed

## Linked Specs

- `docs/product/mvp.md` — wallet linking is required before any Solana action.
- `docs/product/assumptions.md` — accepted random 32-byte `page_key` page binding
  for devnet.
- `docs/architecture/system-design.md` — backend does not hold signing keys or
  submit economic transactions; clients build and sign transactions.
- `docs/api/openapi.md` — generated API documentation and public response
  contracts.
- `docs/decisions/0027-mvp-custody-program-page-binding-and-top-up-lock.md` —
  backend generates and stores a random 32-byte `page_key`; on-chain PDAs use
  it as the recommendation namespace.
- `docs/decisions/0028-mvp-custody-program-support-ledger-vault-hold-and-rollout-boundaries.md` —
  devnet program ID reuse, support ledger seed, and mainnet boundaries.
- `plans/completed/0022-mvp-curator-stake-and-support-program.md` — deployed
  program instructions, accounts, seeds, and events.
- `apps/contracts/programs/beacon/src/state.rs` — canonical PDA seed prefixes.
- `apps/contracts/programs/beacon/src/lib.rs` — deployed program ID and
  instruction names.
- `apps/api/recommendations/views/core.py` — current placeholder program ID and
  fake address hints.

## Objective

Store a random 32-byte `page_key` on every `Recommendation` and replace the
placeholder Solana hints with hints that match the deployed devnet program ID
and PDA seeds. Clients get the right program ID, instruction name, page key, and
account seed lists for every supported on-chain action.

## Scope

In scope:

- `Recommendation.page_key` field, migration, backfill for existing rows, and
  read-only API exposure.
- A shared backend Solana hint module with the deployed devnet program ID and
  the program's PDA seed prefixes.
- Per-instruction hint builders for `initialize_recommendation`,
  `activate_recommendation`, `top_up_stake`, `withdraw_stake`, and
  `support_recommendation`.
- Update existing hint responses: recommendation create, recommend, reactivate,
  stake top-up, stake reclaim, support prepare, and support confirm.
- Update serializers, admin, OpenAPI schema, tests, and docs.

Out of scope:

- Frontend transaction building, wallet signing UI, or on-chain submission.
- Automatic on-chain initialization, activation, support, or withdrawal calls
  from the backend.
- On-chain verification of hint values, transaction confirmation, or event
  indexing. Plan 0018 and ADR 0023 keep those in a separate integration plan.
- Removing or repurposing `on_chain_program_account` and
  `on_chain_recommendation_seed`; they stay as legacy cache fields.
- Mainnet page authorization, key custody, or governance authority (blocked by
  ADR 0028).
- Reward, treasury, badge, or moderation behavior.

## Dependencies

- Product decisions:
  - ADR 0027: random 32-byte backend `page_key`, stored with the page, never
    derived from metadata or the database ID.
  - ADR 0028: reuse devnet program ID
    `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`.
  - MVP spec: wallet linking is required before a Solana action.
- Technical decisions:
  - Store `page_key` as 64 lowercase hex characters and expose it in API
    responses as the same hex string. Clients decode it to 32 bytes for PDA
    seeds.
  - Every `Recommendation` row receives a key, including non-canonical
    candidates, so hints always have a page key. This is a superset of ADR
    0027's canonical-page wording and stays compatible with permissionless
    devnet initialization.
  - Use `default=generate_page_key` (a callable) on the model field so every
    create path gets a key. The migration still adds a nullable column, backfills
    rows with a local function, then adds the non-null and unique constraints,
    because Django evaluates a callable default once for `AddField`.
  - Hints return seed lists, not derived PDA addresses. The backend has no
    Solana PDA derivation dependency, and clients already need to derive PDAs
    to build instruction accounts.
  - Each seed entry states its encoding explicitly:
    `{"encoding": "ascii"|"hex"|"base58", "value": "..."}`. ASCII values are
    literal bytes, hex values decode to 32 bytes, and base58 values decode to
    32-byte public keys.
  - Use the linked `Account.wallet_address` as the `stake_position` wallet seed
    and require a linked wallet before every Solana action endpoint (including
    support), per the MVP spec. If it is missing, reject the request with a
    clear `400` instead of using a username as a fake wallet seed.
  - Check the linked wallet before any database mutation. A `400` must not
    leave a committed stake, activation, or support change.
- Blocking open questions: None.

## Proposed Design

### Page key storage

Every `Recommendation` receives a random 32-byte `page_key` at creation:

```text
page_key = secrets.token_hex(32)  # 64 lowercase hex characters
```

- Generated once when the row is created. Never updated later.
- Not derived from the database ID, title, creator names, or other metadata.
- Stored in a new unique, non-null `Recommendation.page_key` column.
- Exposed read-only in `RecommendationDetailSerializer`. Client input for
  `page_key` is rejected on create and update, like other read-only fields.
- Not exposed in `RecommendationSummarySerializer`.
- Existing rows are backfilled with generated keys in the migration, one key
  per row, before the unique and non-null constraints are added.

### Hint structure

All hints use the same top-level shape:

```json
{
  "program_id": "68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze",
  "instruction": "activate_recommendation",
  "page_key": "<64 lowercase hex characters>",
  "amount_lamports": 200000000,
  "pda_seeds": {
    "recommendation_state": [
      {"encoding": "ascii", "value": "recommendation"},
      {"encoding": "hex", "value": "<page_key>"}
    ],
    "stake_vault": [
      {"encoding": "ascii", "value": "stake_vault"},
      {"encoding": "hex", "value": "<page_key>"}
    ],
    "stake_position": [
      {"encoding": "ascii", "value": "stake"},
      {"encoding": "hex", "value": "<page_key>"},
      {"encoding": "base58", "value": "<linked wallet pubkey>"}
    ]
  }
}
```

Rules:

- `program_id` is the deployed devnet program ID from ADR 0028.
- `instruction` is one of the five program instruction names.
- `page_key` is the recommendation's stored 64-character hex key.
- `pda_seeds` uses the exact seed prefixes from the program:
  - `recommendation_state`: `["recommendation", page_key]`
  - `stake_vault`: `["stake_vault", page_key]`
  - `support_vault`: `["support_vault", page_key]`
  - `stake_position`: `["stake", page_key, wallet_pubkey]`
  - `support_ledger`: `["support_ledger", page_key]`
- The `page_key` seed uses `encoding: "hex"`. Clients decode it to 32 bytes
  before PDA derivation. Prefix seeds use `encoding: "ascii"`. The wallet seed
  uses `encoding: "base58"`.
- `amount_lamports` is present for stake and support hints. It is omitted for
  `initialize_recommendation`, where the payer funds the rent reserves.
- `support_recommendation` takes no amount argument in the program. Its
  `amount_lamports` is display-only and must not be passed to the instruction.
- The old fake fields (`recommendation_account`, `stake_account_pda`,
  `support_account_pda`), the old list-shaped `pda_seeds`, and the placeholder
  program ID are removed. Old helper names and exports are removed and all
  imports move to the new `recommendations.solana` module.
- The client must sign with the linked wallet address. The `stake_position`
  seed uses that key, so a different signer derives a different PDA.
- Hints do not include stake lock state. The client reads
  `StakePosition.unlock_at` on-chain before `withdraw_stake`.

Instruction hint mapping:

| API action | Instruction | Accounts in `pda_seeds` | Amount |
| --- | --- | --- | --- |
| `POST /api/recommendations/` | `initialize_recommendation` | `recommendation_state`, `support_ledger`, `stake_vault`, `support_vault` | Omitted |
| `POST /api/recommendations/{id}/recommend/` | `activate_recommendation` | `recommendation_state`, `stake_position`, `stake_vault` | Activation amount |
| `POST /api/recommendations/{id}/reactivate/` | `activate_recommendation` | `recommendation_state`, `stake_position`, `stake_vault` | Activation amount |
| `POST /api/recommendations/{id}/stake/` | `top_up_stake` | `recommendation_state`, `stake_position`, `stake_vault` | Top-up amount |
| `DELETE /api/recommendations/{id}/stake/` | `withdraw_stake` | `recommendation_state`, `stake_position`, `stake_vault` | Reclaimed amount |
| `POST /api/recommendations/{id}/support/` | `support_recommendation` | `recommendation_state`, `support_ledger`, `support_vault` | Fixed `0.01 SOL` |
| `POST /api/recommendations/{id}/support/confirm/` | `support_recommendation` | `recommendation_state`, `support_ledger`, `support_vault` | Fixed `0.01 SOL` |

The stake hint builders use `account.wallet_address` as the signer and
`stake_position` wallet seed. Support hints do not include a wallet seed. All
Solana action endpoints still require a linked wallet address, per the MVP
spec. When an endpoint needs a hint and the account has no linked wallet
address, it returns `400` with a clear detail message before any mutation.

## Test Plan

- `Recommendation.page_key`:
  - every created recommendation gets a unique 64-character lowercase hex key;
  - keys are not the database ID or a hash of title/creator metadata;
  - the database rejects duplicates and null values;
  - detail responses include `page_key`, summary responses do not;
  - create and update reject client-supplied `page_key`.
- Hint builders:
  - every hint has the deployed devnet program ID and the correct instruction
    name;
  - the program ID matches `declare_id!` in the contract source;
  - seed prefixes and account sets match the program for all five instructions;
  - seed entries use explicit `ascii`, `hex`, and `base58` encodings;
  - `page_key` is hex and matches the recommendation field;
  - `stake_position` uses the linked wallet address;
  - `amount_lamports` is correct and omitted for initialization;
  - no placeholder program ID or fake address fields remain.
- Endpoints:
  - create response includes initialization hints;
  - recommend, reactivate, top-up, reclaim, support prepare, and support confirm
    return the matching instruction hints;
  - all Solana action endpoints return `400` when the caller has no linked
    wallet, and no stake, activation, or support change is committed;
  - existing lifecycle, support, and idempotency behavior is unchanged.
- Migration:
  - existing rows receive non-null unique keys when the migration runs;
  - `makemigrations --check --dry-run` shows no missing migration.

## Phases

### Phase 1: Page Key Data Model

#### Task 1: Add stored Recommendation.page_key

Description: Add a random 32-byte `page_key` to the `Recommendation` model and
backfill existing rows. Use a helper that returns `secrets.token_hex(32)` (64
lowercase hex characters). Add a migration that first adds the nullable column,
fills every existing row with a distinct generated key, then alters the column
to non-null and unique. Expose `page_key` read-only in the detail serializer,
reject client-supplied values on create and update, and add it to the read-only
admin display. Update `RecommendationFactory` so test rows get unique keys.

Acceptance criteria:

- [x] `Recommendation.page_key` is non-null, unique, and 64 lowercase hex
  characters.
- [x] New recommendations get a random key that is not derived from ID or
  metadata.
- [x] Existing rows are backfilled by the migration with unique keys.
- [x] `page_key` appears read-only in detail responses, is absent from summary
  responses, and cannot be set by create or update.
- [x] Admin shows `page_key` as read-only.
- [x] Factories create recommendations with unique keys.

Verification:

- [x] Migration check: `.venv/bin/python manage.py makemigrations --check --dry-run`.
- [x] Model and serializer tests pass.
- [x] `.venv/bin/ruff check .` and `.venv/bin/ruff format --check .`.

Files likely touched:

- `apps/api/recommendations/models.py`
- `apps/api/recommendations/migrations/0006_recommendation_page_key.py` (new)
- `apps/api/recommendations/serializers.py`
- `apps/api/recommendations/admin.py`
- `apps/api/tests/recommendations/factories.py`
- `apps/api/tests/recommendations/test_models.py`
- `apps/api/tests/recommendations/test_serializers.py`

Dependencies: None.

Estimated scope: Medium.

### Phase 2: Hints And API Responses

#### Task 2: Add shared Solana hint builders

Description: Add `recommendations/solana.py` with the deployed devnet program ID,
instruction names, and PDA seed prefixes. Add builders for
`initialize_recommendation`, `activate_recommendation`, `top_up_stake`,
`withdraw_stake`, and `support_recommendation` that return the hint shape in
this plan. Remove the placeholder program ID and fake address fields from
`views/core.py`, and remove the old `SOLANA_PROGRAM_ID`, `activation_hints`, and
`support_hints` exports. Update all imports to the new module. Stake builders
read `account.wallet_address` and raise a missing-wallet error when it is
missing. Support hints use the fixed `SUPPORT_AMOUNT_LAMPORTS` amount. Add a test
that the program ID matches `declare_id!` in the contract source.

Acceptance criteria:

- [x] The hint module uses program ID
  `68xyEu5roRphzUFiSv6C5LrgMPK74CHhXsX39j24TFze`.
- [x] Seed prefixes match `apps/contracts/programs/beacon/src/state.rs`.
- [x] Each builder returns `program_id`, `instruction`, `page_key`,
  `amount_lamports` where applicable, and a `pda_seeds` object with explicit
  `encoding` and `value` entries.
- [x] Stake hints use the linked wallet address and reject a missing wallet.
- [x] No placeholder program ID or fake address fields remain.

Verification:

- [x] Unit tests for the hint builders pass.
- [x] `.venv/bin/ruff check .` and `.venv/bin/ruff format --check .`.

Files likely touched:

- `apps/api/recommendations/solana.py` (new)
- `apps/api/recommendations/views/core.py`
- `apps/api/recommendations/views/__init__.py`
- `apps/api/tests/recommendations/test_hints.py` (new)

Dependencies: Task 1.

Estimated scope: Medium.

#### Task 3: Update API responses and hint schema

Description: Replace the old hint call sites with the instruction-specific
builders. Recommendation create returns a top-level `solana_hints` key with an
initialization hint. Recommend and reactivate return `activate_recommendation`
hints. Stake top-up returns `top_up_stake` hints. Stake reclaim returns
`withdraw_stake` hints. Support prepare and confirm return
`support_recommendation` hints. Update `SolanaHintsSerializer` to validate the
new structure: `program_id`, `instruction`, `page_key`, optional
`amount_lamports`, and nested `pda_seeds` per account name with encoded seed
entries. Update endpoint schemas and descriptions. Require a linked wallet
address on every Solana action endpoint (recommend, reactivate, stake top-up,
stake reclaim, support prepare, support confirm) and return `400` before any
database mutation when it is missing. Keep all existing lifecycle and
idempotency behavior unchanged.

Acceptance criteria:

- [x] Every endpoint that returns `solana_hints` returns the new shape with the
  correct instruction and account seeds.
- [x] Recommendation create response includes `initialize_recommendation`
  hints.
- [x] `SolanaHintsSerializer` documents and validates the new fields.
- [x] Solana action endpoints return `400` when the caller has no linked wallet
  address, with no committed state change.
- [x] OpenAPI schema generation still succeeds.

Verification:

- [x] Backend API tests pass:
  `bash scripts/test-postgres.sh tests/ -v`.
- [x] OpenAPI schema test passes.
- [x] `.venv/bin/ruff check .` and `.venv/bin/ruff format --check .`.

Files likely touched:

- `apps/api/recommendations/views/core.py`
- `apps/api/recommendations/views/activation.py`
- `apps/api/recommendations/views/stake.py`
- `apps/api/recommendations/views/support.py`
- `apps/api/recommendations/serializers.py`
- `apps/api/tests/recommendations/test_recommend.py`
- `apps/api/tests/recommendations/test_reactivate.py`
- `apps/api/tests/recommendations/test_stake.py`
- `apps/api/tests/recommendations/test_support.py`
- `apps/api/tests/recommendations/test_recommendation_create.py`
- `apps/api/tests/recommendations/test_serializers.py`
- `apps/api/tests/recommendations/factories.py`
- `apps/api/tests/test_openapi.py`

Dependencies: Task 2.

Estimated scope: Large.

### Phase 3: Documentation And Completion

#### Task 4: Update tests, docs, and completion records

Description: Finish test coverage for page keys, hint builders, endpoint hint
responses, missing-wallet errors, and migration backfill. Document the hint
shape, program ID, seed encoding, wallet signer requirement, display-only
support amount, and read-only `page_key` in `docs/api/openapi.md`. Add a
`CHANGELOG.md` entry for the stored page key and aligned backend hints. Move
this plan to `plans/completed/` and update `plans/README.md` after all checks
pass. Frontend transaction wiring stays in a later plan.

Acceptance criteria:

- [x] Test coverage matches this plan's test plan.
- [x] `docs/api/openapi.md` documents `page_key` and the Solana hint contract.
- [x] `CHANGELOG.md` records the new field and hint alignment.
- [x] Plan status and `plans/README.md` are updated after verification.
- [x] No frontend wiring is added by this plan.

Verification:

- [x] `.venv/bin/python manage.py makemigrations --check --dry-run`.
- [x] `bash scripts/test-postgres.sh tests/ -v`.
- [x] `.venv/bin/ruff check .` and `.venv/bin/ruff format --check .`.
- [x] `git diff --check`.

Files likely touched:

- `apps/api/tests/recommendations/test_hints.py`
- `apps/api/tests/recommendations/test_models.py`
- `apps/api/tests/recommendations/test_migrations.py` (new)
- `docs/api/openapi.md`
- `CHANGELOG.md`
- `plans/README.md`
- `plans/completed/0023-recommendation-page-key-and-solana-hints.md`

Dependencies: Task 3.

Estimated scope: Small.

## Checkpoints

- [x] After Phase 1, every recommendation has a unique stored `page_key`, including
  backfilled rows.
- [x] After Phase 2, all hint responses match the deployed devnet program ID and
  program seeds.
- [x] After Phase 3, tests, lint, migration checks, docs, and changelog pass.

## Risks And Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Existing rows have no `page_key` | Medium | Backfill in the migration before adding non-null and unique constraints; test the migration. |
| Old hint fields are part of the API contract | Medium | No frontend consumes the placeholder hints yet; update docs and API tests together and state the contract change in the changelog. |
| Hex vs raw-byte encoding is ambiguous | High | State each seed's encoding in the hint entry (`ascii`, `hex`, `base58`), document the contract, and test the format. |
| Stake hints use a fake wallet seed when no wallet is linked | High | Require `Account.wallet_address`; return `400` before mutation when it is missing. |
| A wallet `400` leaves a committed change | High | Check the linked wallet before any database mutation in activation, stake, and support views. |
| Backend hints drift from program seeds | Medium | Keep seed prefixes in one backend module, test exact seed lists, and test the program ID against the contract source. |
| Hints are not verified on-chain by this plan | Medium | Keep backend out of transaction building; frontend/integration plan verifies derived PDAs against devnet. |

## Open Questions

None blocking. The follow-up frontend integration plan must wire these hints to
wallet signing and transaction submission. Mainnet page authorization remains
blocked by ADR 0028.
