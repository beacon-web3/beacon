# Plan: Velvet and Gold Palette

## Status

Completed (2026-12-28)

## Linked Specs

- `docs/decisions/0029-velvet-and-gold-brand-palette.md`
- `plans/0024-firefly-hero-landing.md` (the hero the palette comes from)
- `plans/completed/0002-frontend-design-system.md` (the original design
  system)

## Objective

Bring the web app's design system in line with the homepage hero: gold
primary accent, velvet secondary, velvet-tinted neutrals, and velvet surfaces
in both light and dark modes.

## Decisions (user, 2026-12-28)

- Primary accent: gold, from the star.
- Applies to both light and dark modes.

## Tasks

### Task 1: Tokens and theme

- Retint the `beacon` scale to gold, add `velvet` and `mist` scales, and remove
  the `ledger` scale in `apps/web/app/assets/css/main.css`.
- Retint the light and dark surface tokens and shadows.
- Point Nuxt UI at the new scales in `app.config.ts`:
  - `secondary: 'velvet'` and `neutral: 'mist'`.
  - Gold-700 as the light-mode primary text colour.
  - Solid primary buttons in gold-400 with dark text.

Acceptance criteria:

- [x] Every text pairing meets WCAG AA (4.5:1); icons and faint text meet 3:1.
- [x] No cyan or slate remains in the frontend's colour definitions.

### Task 2: Components

- Replace `ledger-*` classes with `velvet-*`.
- Use gold-700 instead of gold-600 for icons on light surfaces.
- Replace the scene's cyan focus outline.

Acceptance criteria:

- [x] Homepage, sign-up, and a recommendations page look coherent in light
  and dark modes at desktop and mobile sizes.

### Task 3: Verify and record

- [x] `pnpm lint`, `pnpm typecheck` and the smoke spec pass.
- [x] `CHANGELOG.md`, `plans/README.md` and `docs/decisions/README.md` updated.

## Verification Notes

- 2026-12-28:
  - **Contrast:** every text pairing checked by script meets 4.5:1. Gold-700
    (`#9a5d12`) on light surfaces is at least 4.7:1. Solid buttons (velvet-950
    on gold-400) are 11.8:1.
  - **Computed colours** in the browser: `--ui-primary` is gold-700 in light
    mode and gold-400 in dark mode. Solid buttons are gold-400 with velvet-950
    text in both modes.
  - **Screenshots:** home, sign-up and recommendations in light and dark mode
    at 1440×900 look coherent. So do the homepage and the mobile menu at
    390×844.
  - **Checks:** `pnpm lint` and `pnpm typecheck` pass. The full e2e suite (41
    tests) passes against the dev server.
    - The discovery and detail specs needed a `revealHomeHeader` helper,
      because the homepage header is now hidden until the scene is scrolled
      past (plan 0024).
    - The run used `127.0.0.1:3000`, which the auth helpers' cookies require,
      through a temporary local proxy to the dev server.

## Risks And Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Gold text is illegible on light surfaces | High | Gold-700 for light-mode text and icons, checked by contrast script |
| Nuxt UI's injected colour variables override ours | Medium | Override with higher-specificity selectors and check computed colours in the browser |
| Pages not covered by the smoke tests look off | Medium | Manual screenshots of key pages in both modes |

## Open Questions

- None blocking.
