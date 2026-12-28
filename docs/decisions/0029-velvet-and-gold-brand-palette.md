# 0029: Velvet and Gold Brand Palette

## Status

Accepted

## Date

2026-12-28

## Context

The homepage hero (plan 0024) is a velvet night: near-black purples, a muted
lavender fog, and the gold star of the Beacon logo. The rest of the web app
used the original design-system palette from plan 0002:

- a cyan `beacon` scale as the primary accent;
- a blue-grey `ledger` scale as the secondary colour;
- Nuxt UI `slate` neutrals;
- off-white surfaces in light mode and blue-black slate in dark mode.

The hero and the app below it therefore read as two different brands. The
user asked to bring the design system in line with the hero.

## Decision

Adopt a velvet and gold palette across the web app, in both light and dark
modes.

- **Primary (`beacon` scale) becomes gold**, taken from the star: `#f0a83a`
  at 500, `#ffc059` at 400.
  - Solid primary buttons use gold-400 with velvet-950 text in both modes
    (11.8:1).
  - Primary text, links, icons and focus rings use gold-700 (`#9a5d12`) in
    light mode, at least 4.7:1 on every light surface, and gold-400 in dark
    mode.
- **Secondary becomes a `velvet` scale** (`#140a20` at 950), replacing the
  blue-grey `ledger` scale.
- **Neutrals become a velvet-tinted grey `mist` scale.** Nuxt UI's text,
  border and surface tokens follow it, so its components (menus, modals,
  inputs) match. Its 900 and 950 steps are the velvet night.
- **Surface tokens:**
  - Light mode: lavender-tinted off-white canvas, white paper, velvet-ink
    text.
  - Dark mode: the hero's night, `#07040d` canvas and `#100919` paper.
- **Unchanged:** the reputation green stays as a functional status colour,
  and the `--color-ledger-line` token name stays (its value is retinted).
- **Contrast:** every text pairing meets WCAG AA (4.5:1). Icons and faint
  text meet at least 3:1.

The scale names `beacon` (primary) and `--color-*` semantic tokens are kept,
so components keep their classes; only their values change.

## Alternatives Considered

### Velvet purple as the primary accent

- Pros: closest to the hero's dominant colour.
- Cons: a purple accent on velvet surfaces has little contrast in dark mode,
  and loses the link to the beacon's light.
- Rejected by the user in favour of gold.

### Keep the cyan accent and only retint surfaces

- Pros: smallest change.
- Cons: cyan does not appear anywhere in the hero, so the brand split stays.
- Rejected.

### Velvet in dark mode only

- Pros: light mode unchanged.
- Cons: light-mode visitors would not see the brand colours outside the
  hero.
- Rejected; both modes are retinted.

## Consequences

- Every page changes colour; screenshots and visual references made before
  2026-12-28 show the old cyan palette.
- New UI should use the `beacon` (gold), `velvet` and `mist` scales and the
  semantic tokens. It should not use cyan, slate or ad hoc colours.
- Gold is a light colour. Use gold-700 or darker for text on light surfaces,
  never gold-400 or gold-500.

## Related

- `plans/0025-velvet-and-gold-palette.md`
- `plans/0024-firefly-hero-landing.md`
- `plans/completed/0002-frontend-design-system.md`
