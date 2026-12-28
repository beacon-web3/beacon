# Plan: Firefly Hero Landing Page

## Status

Completed (2026-12-26)

## Linked Specs

- `docs/product/vision.md` — discovery and reputation framing (the scene's
  payoff line is the existing "Together, we can light the way." copy).
- `plans/completed/0003-homepage-clarity-localization.md` — current homepage
  sections and English/French copy, reused unchanged.
- Prototype (not shipped): `prototypes/beacon-scene/index.html` (scene) and
  `prototypes/beacon-scene/b-draw.html` (logo writing study).

## Objective

Replace the homepage at `/` with a landing page that opens on the firefly
scene: a dark, foggy, velvet night over a grass field where fireflies blink
and fly naturally, flee the cursor, gather into swarms that court and merge,
and form the Beacon star at the logo's position at top centre. The star's light
then writes the logo's "B" in one continuous stroke, and the payoff line
appears. The existing homepage sections follow the scene.

## Scope

In scope:

- Port the prototype scene engine to typed modules under
  `apps/web/app/utils/beacon-scene/` (no dev panel, debug drawing, or
  scroll lock).
- Rebuild `BeaconScene.vue` around the engine, plus `BeaconSceneLogo.vue`
  (the B with its writing mask and pen light).
- Homepage: scene first, then the existing hero copy and signal card,
  reasons, how it works, ledger preview, and early access card.
- Header is hidden while the scene fills the screen, slides in from the top
  once the scene is scrolled past, and stays when scrolling back up
  (changed 2026-12-28 at the user's request; it first floated transparently
  over the scene).
- Behaviour: auto-start after a short idle beat, click starts early, the page
  never scroll-locks, no fast-forward; scrolling the scene fully out of view
  shows the final view; reduced motion shows the final view immediately.
- English and French strings for the new scene labels and hint.
- Replace the old scene's smoke test; remove the old bushes image.

Out of scope:

- New homepage copy or product claims.
- Remembering returning visitors (prototype flag only; not shipped).

## Dependencies

- Product decisions: user approved replacing `/` directly, the floating
  header, and reusing the current sections (2026-12-26).
- Technical decisions: none new; canvas 2D only, no new dependencies.
- Open questions: none blocking.

## Phases

### Phase 1: Engine and components

#### Task 1: Port the scene engine

Description: Move the prototype's canvas engine into typed TypeScript
modules: math helpers, the logo writer, and the scene engine with a small
`createBeaconScene()` API (`destroy()`, mode callbacks).

Acceptance criteria:

- [x] No dev panel, debug drawing, console handles, or scroll locking.
- [x] Engine starts after `autoStartDelay`, a click/scroll/key starts early,
  and nothing changes the playback speed.
- [x] Scene fully out of view mid-sequence → final view.
- [x] Listeners, observers and the animation frame are released on destroy.

Verification:

- [x] `pnpm lint` and `pnpm typecheck` pass in `apps/web`.

Files likely touched:

- `apps/web/app/utils/beacon-scene/math.ts`
- `apps/web/app/utils/beacon-scene/logo-writer.ts`
- `apps/web/app/utils/beacon-scene/engine.ts`

Dependencies: None.

Estimated scope: Medium.

#### Task 2: Scene and logo components

Description: Rebuild `BeaconScene.vue` and add `BeaconSceneLogo.vue`; the
component owns markup, i18n text and mode-driven classes, and mounts the
engine on the client only.

Acceptance criteria:

- [x] Prerendered markup shows the dark scene with the B hidden (no flash
  of the letter before hydration).
- [x] Payoff line and "Scroll to explore" hint appear when the scene is done.

Files likely touched:

- `apps/web/app/components/beacon/BeaconScene.vue`
- `apps/web/app/components/beacon/BeaconSceneLogo.vue`
- `apps/web/i18n/locales/en.json`, `apps/web/i18n/locales/fr.json`

Dependencies: Task 1.

Estimated scope: Medium.

### Phase 2: Landing page

#### Task 3: Homepage and header

Description: Put the scene first on `/`, keep the existing sections after
it, and make the header float over the scene.

Acceptance criteria:

- [x] Scene fills the first screen with the header hidden; the header slides
  in once the scene is scrolled past and stays afterwards.
- [x] Existing headings, links and anchors (`#signal`, `#how-it-works`,
  `#ledger`) still work.

Verification:

- [x] Manual check in the dev server at desktop and mobile sizes.

Files likely touched:

- `apps/web/app/pages/index.vue`
- `apps/web/app/layouts/default.vue`

Dependencies: Task 2.

Estimated scope: Small.

#### Task 4: Tests and docs

Description: Replace the old scene smoke test, remove the unused bushes
image, and record the change.

Acceptance criteria:

- [x] Smoke test covers the scene markup and the finished state.
- [x] `CHANGELOG.md` and `plans/README.md` updated.

Verification:

- [x] `pnpm test:e2e` (smoke spec) passes.

Files likely touched:

- `apps/web/tests/e2e/smoke.spec.ts`
- `apps/web/public/img/bushes-fg.webp` (removed)
- `CHANGELOG.md`, `plans/README.md`

Dependencies: Task 3.

Estimated scope: Small.

## Checkpoints

- [x] Lint, typecheck and the smoke spec pass.
- [x] Scene verified in the running app at desktop and mobile sizes.
- [x] Changelog and plan index updated.

## Verification Notes

- 2026-12-26: `pnpm lint` and `pnpm typecheck` pass. The smoke spec (7 tests)
  passes against `pnpm dev` with the system Chrome (`channel: 'chrome'`),
  because the bundled Playwright browsers are not installed locally and port
  3000 was taken by another process, so the run used a temporary config on
  port 3001. Screenshots at 1440×900 and 390×844 show the transparent header
  over the scene, the lit logo with the payoff line, and the solid header
  once scrolled past. The sequence finishes in about 18–19s, as in the
  prototype.

- 2026-12-28: header change re-verified: lint passes and the smoke spec
  (7 tests, updated to scroll past the scene before using the header) passes
  against the local dev server. In the browser, the header is absent over the
  scene, slides from -64px to 0 in about 0.5s once the scene is scrolled
  past, and stays after scrolling back to the top.

- 2026-12-28: ported the prototype changes: the B clip fix, the "Beacon"
  name revealed under the logo (1.4s, then a 0.45s pause before the
  message's 2.2s fade), the name and message centred on the B, and the
  noise-based fog. Lint, typecheck and the smoke spec (7 tests, the
  reduced-motion test now also checks the name) pass. Sampled on the dev
  server: the name is fully revealed about 1.5s after the pen lifts, and the
  message starts at about 2s and is fully visible at about 4s, at desktop and
  mobile sizes.

## Risks And Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Canvas, fog simulation and O(N²) separation cost on low-end phones | Medium | Firefly count scales with area (60–230), fog renders at half resolution, DPR capped at 2, loop pauses when off-screen or hidden |
| Motion-sensitive visitors | Medium | `prefers-reduced-motion` shows the final view at once |
| Header contrast over the scene in light mode | Low | Header is hidden over the scene until it is scrolled past |

## Open Questions

- None blocking. Whether returning visitors should skip straight to the lit
  logo is deferred.
