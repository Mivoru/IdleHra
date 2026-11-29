# UI redesign - progress log (task 138)

The running record of the redesign briefed in
[`UI_REDESIGN_PR0_PR1.md`](UI_REDESIGN_PR0_PR1.md) against the baseline
[`UI_AUDIT_2026_11_29.md`](UI_AUDIT_2026_11_29.md). One section per PR:
what shipped, what was measured, what was deliberately left, and anything
that contradicted the brief. Newest last.

## Workflow

1. One branch and one PR per phase, always cut from the current
   `origin/main` (never from the owner's main checkout, which sits on an old
   branch with uncommitted work).
2. Implement; unit tests with the change (`npx vitest run`).
3. Dev-box proof on the running stack: `check:contrast` (ratchet),
   `check:clipping`, `check:overlap`, `check:touch`, `check:safearea`,
   `check:perf`, `npm run exercise`, and a `visual-sweep` of the screens the
   PR touched in both schemes.
4. `npm run check:ratchet`, full `npx vitest run`, server build untouched
   unless the PR says otherwise.
5. Push, open the PR, wait for CI, merge, deploy (the `deploy` skill), smoke
   production with `smoke:screens`.
6. Record it below, then cut the next branch from the new `main`.

Before/after screenshots: the "before" set is the audit's own capture
(390/1366/1920 light, 390/1366 dark, 2026-11-29); each PR records where its
"after" sweep lives.

## PR 0 - foundation (release 1.125.0)

Branch `claude/ui-pr0-foundation`. Brief: `UI_REDESIGN_PR0_PR1.md` section 3.

**Shipped**

| Brief item | What landed | Where |
|---|---|---|
| 0.1 role contract | `--action-*`, `--state-*`, `--currency-*` as aliases of the existing tokens; a default `--rarity` for the frame classes. A test now fails when a file outside an allowlist reads `--rarity-N`. That test found **nine** places using a rarity tier as a plain colour (the chat's announcement gold, boss borders, the race bar, the World Boss bar...); each was re-pointed to a semantic token. Without the change the redraw would have silently turned the chat's gold crimson. | `app.css`, `tests/cssTokens.test.ts`, Chat, Combat, Gathering, Progression, WorldBoss, EventBanner, FloatingDamage, MonsterPortrait, ConnectionNotice |
| 0.2 brass primaries | The section-filled primary block is gone; every primary is brass. Section colour stays on the tab bar, active tabs, hem, h2 rule and tint. | `app.css` |
| 0.3 disabled primary | No fill, dashed brass edge, dim ink, opacity 0.8. Nav's Descend now reads as locked. | `app.css` |
| 0.4 dark default | Missing `folkidle.scheme` = dark; stored `'system'` still follows the phone; one `theme-color` meta painted from the resolved scheme by `boot.js` and `appearance.ts`; Settings lists Dark / Light / Follow device. | `appearance.ts`, `boot.js`, `index.html`, `Settings.svelte`, `tests/appearance.test.ts` |
| 0.5 rarity ramp | Both ramps redrawn (values and measurements in the brief). `tests/rarityPalette.test.ts` + `tests/colorScience.ts` (CIEDE2000, WCAG, Machado CVD). Affix rarities take the colour of the same-named item tier (owner: "Epic must always give the same signal"). | `app.css`, `Affixes.svelte` |
| 0.6 frame bands | `.rarity-band-1..5` and `rarityBand()`; not applied yet (PR 2). Preview: `ui-audit-2026-11-29/rarity-bands-preview.html` and the two PNGs beside it. | `app.css`, `rarity.ts` |
| 0.7 scale | `--fs-meta/-body/-strong/-h2/-h1`, `--fs-badge-2`, `--space-1..6`, `--r-chip/-control/-panel`, with the old-to-new map in the comment. Nothing swept. | `app.css` |
| 0.8 tools | `npm run check:contrast` (ratchet, both schemes, `scripts/contrast-baseline.json`) and `npm run visual-sweep`. | `scripts/` |

**Found while building (the brief was wrong or incomplete)**

- The light rarity ramp in the brief had been optimised against the *dark*
  semantic colours. The new palette test failed on its first run (light
  Uncommon 6.8 from light `--good`); the ramp was re-optimised against the
  light tokens.
- Brass itself failed contrast: dark ink on `--brass` is 3.63:1. That was
  tolerable while only Home's buttons were brass. `check:contrast` caught it
  on four screens the moment every primary became brass. The fill is now
  `--action-primary-fill` (#cfa64a, 7.97:1).
- **Audit C-12 was partly wrong.** Village already fills only the upgrade
  that can be made right now; the fixture can afford all of them, so the audit
  saw eight filled buttons. Crafting's 28 filled "Craft" buttons have the same
  cause (the fixture has the materials for every recipe). Left as is.
- Python on Windows writes CRLF and `str.index` without a start offset found
  an earlier match: one scripted edit duplicated ~1,000 lines of `app.css`.
  Caught by `git diff --stat` before anything ran on it. Scripted edits now
  use `newline=''` and a start offset.
- The light `--gold` (#8a6d0e) measured 3.8:1 on tinted parchment panels, so
  every gold price in the light scheme failed AA. Darkened to #806000 (5.0:1),
  which the palette test confirms stays >= 12 from the light Relic tier.
- The contrast count moves with the fixture's DATA (Nav gained a gold price
  between two runs of one build). The ratchet allows +3 so it does not flake;
  token-level regressions move counts by far more.

**Measured**

| Check | `main` (1.124.0) | PR 0 |
|---|---|---|
| `check:contrast` 390, dark | 27 | **21** |
| `check:contrast` 390, light | 127 | **122** |
| `check:clipping` | 0 | 0 |
| `check:overlap` | 0 | 0 |
| `check:touch` | 0 | 0 |
| `check:safearea` | 0 of 66 | 0 of 66 |
| vitest | 908 passed | 911 + the new files, all passing |
| svelte-check ratchet | 4 | 4 |
| `check:perf` | within budget | within budget |
| `npm run exercise` | - | 488/488 |
