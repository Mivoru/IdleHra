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

**Merged as PR #501 (7d68c4ed), deployed 2026-11-30** - OTA bundle 1.0.2119,
`/healthz` 200, production `smoke:screens` 0 FAIL. CI: server suite 9m35s,
client checks 3m08s, both green.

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

## PR 1 - phone UX (release 1.126.0)

**Merged as PR #502 (99926c0f), deployed 2026-11-30** - OTA bundle 1.0.2121,
`/healthz` 200, production `smoke:screens` 0 FAIL. CI: server 9m52s, client
2m47s, both green.

Branch `claude/ui-pr1-phone`. Brief: `UI_REDESIGN_PR0_PR1.md` section 4.

**Shipped**

| Brief item | What landed | Where |
|---|---|---|
| 1.1 one dock | The phone's chat bubble moved from the bottom-left corner into the header row, beside the Chronicle and the menu: still one tap (the owner's 2026-10-28 requirement), now covering nothing. To fit at 360px the purse's unit words are visually hidden on a phone (kept for screen readers; the coin and gem icons stay). The coach lost its 4.25rem lift (it was there to clear the bubble), may use the full width (no more "You have points ..." at 360px) and opens by itself only the first time a device sees a cue - on a desktop too, where it used to start every cue expanded over Home. | `ChatBubble.svelte`, `Game.svelte`, `OnboardingCoach.svelte` |
| 1.2 picker in a sheet | Below 40rem the equipment picker opens in `DetailSheet` (Escape/back close it); wider screens keep it inline. One snippet, two placements. | `routes/Character.svelte` |
| 1.3 Forge detail | **Not needed.** `pickItem` already scrolls the detail into view on a phone; the audit's full-page screenshot hid that. | - |
| 1.4 intros | `ScreenIntro.svelte` + `screenIntro.ts`: the full text on a device's first visit, the first sentence after, "More" brings the rest back. On Skill Tree (both halves), Auto-Eat, Rebirth, Expeditions, Forge, Codex. Dungeon, Crafting, Mail and the Hall of Ancestors have intros of two or three lines and were left alone. | those screens, `tests/screenIntro.test.ts` |
| 1.5 toasts | Phone toasts sit just under the header (`--sticky-header-h`) instead of on the purse; still at the top, as their own comment argues. | `Toasts.svelte` |
| 1.6 More sheet | A fade pinned to the bottom of the scrolling sheet says there is more. **Icons were not added:** the tab bar has four, the sheet has twenty destinations - that is a new icon set, moved to PR 5. | `Game.svelte` |
| 1.7 saturated amounts | `formatNumber` prints a dash and `numberTitle` "Beyond reach" for anything >= 4.6e18 (the server's `long.MaxValue / 2` clamp). One place, so Nav, Village and rewards are all covered. | `format.ts`, `tests/format.test.ts` |

**Found while building**

- An inline "More" button inside the intro sentence stretched that line to
  the phone's 44px touch floor; it sits on its own line now.
- Root cause of audit C-7 (Chest on desktop) found while reading for PR 2:
  the loot chest shelf became the first child of a two-column LIST | DETAIL
  grid. Briefed in `UI_REDESIGN_PR2.md` 2.5.
- `check:contrast` caught a real regression: the Skill Tree draws a dark
  panel even in the light scheme, and its scoped rule that lightens `.dim`
  text could not reach into `ScreenIntro` (another component), so the intro
  went dark-on-dark at 2.93:1. Fixed with a `:global(.intro ...)` rule.
- `check:clipping` crashed on its "Chat dock" step: with the More sheet left
  open, the first "Show chat" button was now the header bubble under the
  sheet's scrim. The header bubble steps aside while the sheet is open (the
  sheet has its own Chat tile).

**Measured**

| Check | PR 0 | PR 1 |
|---|---|---|
| `check:contrast` 390, dark / light | 21 / 122 | 21 / **120** |
| `check:clipping`, `overlap`, `touch`, `safearea` | 0 | 0 |
| `check:perf` | within budget | within budget |
| `npm run exercise` | 488/488 | 486/486 (the count moves with fixture state) |
| vitest | all passing | 916 passed |
| svelte-check ratchet | 4 | 4 |

## PR 2 - equipment and inventory (release 1.127.0)

**Merged as PR #503 (d5f6b68e), deployed 2026-11-30** - OTA bundle 1.0.2124,
`/healthz` 200, production `smoke:screens` 0 FAIL. CI: server 8m59s, client
3m05s, both green.

Branch `claude/ui-pr2-gear`. Brief: `UI_REDESIGN_PR2.md`.

**Shipped**

| Brief item | What landed | Where |
|---|---|---|
| 2.1 comparison | Each candidate in the slot picker shows `comparisonLine` against the piece worn there (base ATK/DEF by quality and the rarity step - the loot row's own measure, affixes deliberately not summed) in green when it is an upgrade, and its first two affixes. New `compareCandidate` in `lootCompare.ts`, tested. | `Character.svelte`, `lootCompare.ts`, `tests/lootCompare.test.ts` |
| 2.2 frame bands | `ItemIcon` draws the band (`.rarity-band-1..5`) instead of a 1px border plus a tier-10 glow. Its scoped `border` had to go: it out-ranked the global band classes and pinned every tier to 1px. `ItemRow`'s own icon shadow went for the same reason. | `ItemIcon.svelte`, `ItemRow.svelte` |
| 2.3 bigger icons | `sm` 1.6 -> 2rem, `md` 2.6 -> 3rem, desktop gear slots 3.75rem; gear names 10.6 -> 11.5px. Every VirtualList row that hosts an icon was checked against its `rowHeight` (Chest 46/56, ItemBrowser 52); ItemBrowser's rows cap `md` at 2.5rem so its 52px contract holds. | `ItemIcon.svelte`, `Character.svelte`, `ItemBrowser.svelte` |
| 2.4 halo off text | `.rarity-glow` is `text-shadow: none`; the frame carries "top tier". The 110f test now pins the gold sheen on the band, not the letters. | `app.css`, `tests/` (110f) |
| 2.5 Chest wide | Root cause fixed: the list and the detail name their grid columns; the loot-chest shelf (and anything else) spans both. Measured at 1366 and 1920: list 896px, detail 416px beside it (was list 416px, detail on a row of its own). | `Chest.svelte` |
| 2.6 odds table | Each server line split at its first colon into a two-column table. | `LootChestShelf.svelte` |
| 2.7 one item row | Not needed as briefed: Market's Sell list IS `ItemBrowser`, already de-slabbed in task 100; the grey seen in the audit was the light scheme's tint. Its rows only needed the icon cap from 2.3. | - |
| 2.8 wording (D3) | Waiting for the owner's words. | - |

**Found while building**

- **Vite missed files written by a script.** The first PR 2 measurement read
  the OLD Chest layout because the dev server never saw the Python-written
  `Chest.svelte`; touching the files fixed it. Every scripted edit is now
  followed by a `touch` before anything is measured. PR 0 and PR 1 were
  re-checked: their screenshots show the new code (brass, the header chat),
  so they were measured live.
- **Relic stays bronze, for now.** Tier 9 at `#9c8359` reads duller than its
  rank. Every brighter bronze tried (`#b98d5c` .. `#d6b08a`) collides with
  `--warn` or a neighbour below the palette test's floors; the double frame
  of band 3 carries its rank. A brighter Relic means moving `--warn` too - an
  owner call.

**Perf, found and fixed.** `check:perf` reported "Chest scroll: longest task
448-477ms > 400ms" (PR 1: within budget). Measured by elimination: with the
band 4/5 `box-shadow` removed, 296ms. The three-layer shadow - two rings and a
blurred gold sheen - painted on every top-tier row of an 18k-row VirtualList
under the 4x CPU throttle. The outer ring is now an `outline` in the sheen's
gold (no blur): 295ms, within budget on every screen. Preview PNGs
regenerated.

**`exercise` and the fixture.** The first PR 2 run failed on guild steps
("the fixture is in no guild"), fusion rows (0) and a material filter - all
steps that read fixture state earlier runs had spent. Re-seeded with
`--seed-dev` (server stopped first) and re-run; result below.

Re-run after the re-seed: one run stopped on the Workshop commission step
(the button stayed disabled); the step passed on its own straight after, and
the next full run was **485/485**. Recorded as fixture-order flakiness, not a
PR 2 defect - the step reads affordability right after other steps spend
materials.

**Measured (final)**

| Check | PR 1 | PR 2 |
|---|---|---|
| `check:contrast` 390, dark / light | 21 / 120 | 21 / 120 |
| `check:clipping`, `overlap`, `touch` | 0 | 0 |
| `check:safearea` | 0 | 0 (after moving the Chronicle badge from -6px to -2px: it reached under the status bar whenever a claim count showed) |
| `check:perf` Chest scroll | within budget | 295ms, within budget (after the outline fix) |
| `npm run exercise` | 486/486 | 485/485 |
| vitest | 916 | 919 |
| svelte-check ratchet | 4 | 4 |

## PR 3 - design-system migration, first slice (release 1.128.0)

**Merged as PR #504 (660cdd0f), deployed 2026-11-30** - OTA bundle 1.0.2126,
`/healthz` 200, production `smoke:screens` 0 FAIL. CI: server 8m54s, client
2m42s, both green.

Branch `claude/ui-pr3-system`. Brief: `UI_REDESIGN_PR3.md`.

**Shipped**

| Brief item | What landed | Where |
|---|---|---|
| 3.2 selected tabs | Every selected tab - `Tabs.svelte` pill, the screen sub-tabs, the Forge, Character - is marked the same way: section-tinted fill, section underline, label in `--text`. The old `--accent` label on a tinted fill read as disabled on parchment; Character's white-on-purple label measured ~3:1. | `Tabs.svelte`, `Game.svelte`, `Forge.svelte`, `Character.svelte` |
| 3.1 (part) one tab family | Character's four tab hues (gold, hero, make, gather) became the screen's section colour. The structural migration of hand-rolled rows onto `Tabs.svelte` was NOT done: Character's row carries a badge `Tabs` has no slot for, and the visual unification above gets the player-facing result without moving markup that `exercise` and the quest spotlight select by. | `Character.svelte` |
| 3.4 light bar labels | The light scheme's `--bar-track` is a dark well (#3a2e20) like the dark scheme's: white labels 13:1 on the track and ~5:1 on the light fills (they measured 1.58:1). | `app.css` |
| 3.6 page widths | `--page-reading` / `--page-standard` / `--page-wide`; Home, Character and Dungeon on standard (Character now fits four attribute columns at 1366), Expeditions on reading. Guild's narrow column comes from a flex basis, not a cap - left for PR 4's composition pass. | `app.css`, `Hub.svelte`, `Character.svelte`, `Dungeon.svelte`, `Expeditions.svelte` |

**Deliberately left for a follow-up (each needs its own before/after):**
3.3 one `Bar` component (Progress's thin bars and Codex's unlabelled bars are
hand-drawn), 3.5 primary hierarchy (verify on a NEW account first), 3.7 the
type scale on shared components, and Market's segmented Buy / Sell / My
orders.

**Measured**

| Check | PR 2 | PR 3 |
|---|---|---|
| `check:contrast` 390, dark / light | 21 / 120 | 21 / **90** |
| `check:clipping`, `overlap`, `touch`, `safearea` | 0 | 0 |
| `check:perf` | within budget | within budget |
| `npm run exercise` | 485/485 | 483/483 |
| vitest | 919 | 919 |
| svelte-check ratchet | 4 | 4 |

The light-scheme drop (120 -> 90) is the bar track and the selected-tab ink.

## PR 4 - composition and small fixes (release 1.129.0)

**Merged as PR #505 (6bce1979), deployed 2026-11-30** - OTA bundle 1.0.2128,
`/healthz` 200, production `smoke:screens` 0 FAIL. CI: server 9m36s, client
3m24s, both green.

Branch `claude/ui-pr4-compose`. No separate brief: these are the audit's
PR 4 findings, each small and checked on its own.

| Finding | What landed | Where |
|---|---|---|
| C-10 Chronicle badge | "31/50" instead of "Lv 31" beside the purse; the fraction says it is a track, not the character's level. | `ChronicleBubble.svelte` |
| C-22 Combat desktop | At >= 64rem the portrait and Fight sit side by side, keeping the owner's pairing (2026-10-28); a row is 67px instead of ~130. The Fight button's full width from the stacked layout spilled out of the row once side by side - measured and fixed. | `Combat.svelte` |
| C-25 Guild ranks | Light-scheme inks for the three rank pills (CHIEFTAIN 5.2:1, was gold on cream). | `GuildOps.svelte` |
| C-28 Settings | A closed fold drops the panel's corners, hem and title rule and its raised toggle: a list of rows; an open fold is a panel again. | `SettingsFold.svelte` |
| C-31 Codex | Unmet monsters are a mid-grey silhouette (a black one at 35% was invisible on the dark panel). | `MonsterPortrait.svelte` |
| C-24 Ancestors | Over the cap the tally adds a warning sign and "N will not carry". (The warn colour was already there; on parchment it sat one shade off the brass.) | `Ancestors.svelte` |

**Not done, on purpose:**

- **C-20 (map at the top of Home) contradicts an owner decision.** Task 73
  and the owner's 2026-10-07 note put the answers first, the quest line
  next, the map last ("the answer comes before the painting"). Left as is;
  the owner can reopen it.
- **C-27 (locked dungeon gates)** already render at `grayscale(0.6)` with
  "Behind the lock:"; the audit overstated it.
- **C-21 (tablet header)** - a three-row header at 768px needs its own
  layout pass with the nav groups; not a small fix.

**Measured**

| Check | PR 3 | PR 4 |
|---|---|---|
| `check:contrast` 390, dark / light | 21 / 90 | 21 / 89 |
| `check:clipping`, `overlap`, `touch`, `safearea` | 0 | 0 |
| `check:perf` | within budget | within budget |
| `npm run exercise` | 483/483 | 483/483 |
| vitest | 919 | 919 |
| svelte-check ratchet | 4 | 4 |

## PR 5 - polish and the re-score (release 1.130.0)

**Merged as PR #506 (f655bee1), deployed 2026-11-30** - OTA bundle 1.0.2130,
`/healthz` 200, production `smoke:screens` 0 FAIL. CI: server 9m49s, client
2m40s, both green.

Branch `claude/ui-pr5-polish`.

- **Login (C-26):** a wordmark in the display face with a one-line tagline
  and a warm glow behind the panel. No new image on purpose: this is the
  PageSpeed page (100/100), and a large painting would become its LCP; the
  loading screen's art is picked per viewport by a `<picture>`, so a CSS copy
  could download a second variant.
- **Wardrobe title (C-29):** the browser's 2em `h1` brought down to the size
  of every other screen's title.
- **The re-score:** [`UI_AUDIT_RESCORE_2026_11_30.md`](UI_AUDIT_RESCORE_2026_11_30.md)
  - same method, overall 6.5 -> 7.5, consistency 5 -> 6.5, with the
  measurements and the honest list of what is still open.
- Deferred: More-sheet icons (needs an icon set), a bundled display font
  (optional), and the follow-ups listed in the re-score.

## PR 6 - Transcendent, Relic and the three owner calls (release 1.131.0)

**Merged as PR #508 (3502c44b), deployed 2026-11-30** - OTA bundle 1.0.2134,
`/healthz` 200, production `smoke:screens` 33/33 clean. CI green (one
flaky server test, `LogoutRevokesTheLiveAccessToken`, passed on rerun).

Branch `claude/ui-transcendent-relic`. The owner (2026-11-30): Transcendent's
plain white frame is boring - give it shine or motion; for the three open
calls, "do what you recommend".

- **Transcendent wears the prism.** `isPrism()` in `rarity.ts` (tier 14
  only). ItemIcon: an opal conic gradient in the border box (3px), a halo
  behind the art that turns (`transform: rotate`, 9s) instead of breathing,
  and a glint that crosses the art every 5s (`transform: translateX`).
  Every infinite animation moves only `transform`, so `gpuBudget.test.ts`
  holds; the gradients are static; all of it stops under
  prefers-reduced-motion. The name gets `.rarity-prism`: a static opal
  gradient clipped to the text (`--prism-text`, every stop >= 8:1 on the
  dark panel and >= 5.4:1 on the light one). The inline colour stays the
  ramp's near-white, so contrast checks and browsers without
  `background-clip: text` still see a legible name.
  - Found on the way: ItemRow's lit well (`.tiered .iconframe .icon`)
    out-ranked ItemIcon's own background, so the opal ring was painted
    over in every list. It now skips `.prism`.
- **Relic (D-open 3): brighter, and `--warn` moved.** An exhaustive search
  over CIELCh (relic L 66-78, warn L 60-76) under every bound of
  `rarityPalette.test.ts` - neighbours >= 18, any pair >= 12, >= 12 from
  the semantic colours, >= 8 for deuteranopia, >= 4.5:1 - found nothing
  brighter or more saturated than `#bda27b` (L 68, C 24, from `#9c8359`,
  L 56). That needs `--warn` off `#d9a134`: `#fdaa39`, the same amber
  family, brighter. The light ramp is unchanged.
- **Rarity words (D3): no rename - the colours follow the words.** Cosmetics,
  wardrobe chests and boss-challenge chests already use four of the item
  tiers' own words (Common, Rare, Epic, Legendary), but each screen had its
  own four hexes - Legendary was gold there and magenta on gear. New aliases
  `--rarity-common/-rare/-epic/-legendary` point at tiers 2/4/6/7 and
  Wardrobe, CosmeticMarket and BossChallenges use them. ChestOpening is a
  dark stage in both schemes, so it writes the dark values out and a test
  keeps that copy equal to the ramp. Villager traits (Common/Rare/
  Legendary/Flaw) are a different system on a different screen and were
  left alone.
- **Checks:** vitest 922 pass, svelte-check ratchet 4, `check:contrast`
  dark 21 -> **14** (the brighter Relic and `--warn` clear AA where the old
  ones did not; baseline lowered), light 89 (one run read 63 - fixture data
  moves the light count), clipping / overlap / touch / safearea 0,
  `check:perf` within budget.
- **Home map (D-open 2): kept last.** Task 73 was a deliberate owner call
  and nothing measured since argues against it on a phone, where most
  players are; reopening it is a layout change, not polish.

## PR 7 - the More sheet's fade, and titles that move (release 1.132.0)

**Merged as PR #510 (00a6fabe), deployed 2026-11-30** - OTA bundle 1.0.2138,
`/healthz` 200, production `smoke:screens` 33/33 clean, CI green.

Branch `claude/ui-more-fade-title-fx`. The owner (2026-11-30): on a phone the
dark fade at the bottom of the menu looks cut off with room under it; and
titles from the world boss, the boards and the like should have an animated
font with effects, "like other games have".

- **The fade (bug from PR 1).** `position: sticky; bottom: 0` stops at the
  scroll container's content edge, and the sheet's card pads its bottom by
  1.2rem plus the phone's gesture bar - so the fade hung that far above the
  edge, with tiles showing again beneath it, and at the end of the list it
  left an empty band (its own row + the grid gap + the padding). Modal now
  names its bottom padding (`--modal-card-pad-b`); the fade sticks past it
  (negative `bottom`), bleeds through it (negative margin), cancels its
  grid gap and fades evenly to the very edge. Checked at 390px with a 34px
  gesture bar emulated.
- **Title effects.** The look is the server's, like the name and colour:
  `TitleDefinition.Effect`, one of `TitleEffects.All` (gilded, ember, frost,
  abyss, prism), travels on the worn-cosmetics lookup, the world-boss places,
  title mail and the title list. Who wears one (restraint - a moving chip has
  to stay rare): Svarog's Hammer (ember), Dazhbog's Light and Simargl's Wing,
  every boss ladder's step X, the dungeons' stage-20 legend titles, The
  Ever-Returning and Lord of Long Roads (gilded); Deepest of the Week and the
  Cailleach's two (frost); The Bottomless, Lord of the Underworld, Chainer of
  the Dark and The Undying (abyss); Wheel of Ages and Betatester (prism).
  `TitleChip` draws each as a static gradient clipped to the letters plus one
  travelling light (a sweep, a flicker from below, twinkling sparks, a slow
  pulse); every infinite animation moves only transform/opacity
  (`gpuBudget.test.ts`), all of it stops under prefers-reduced-motion, an
  effect name the build does not know draws a plain chip, and the light
  scheme darkens the gradients like the plain chip's ink.
  `tests/titleEffects.test.ts` compares the client's list with the C# one;
  `TitleRegistryTests` pins the effect names and keeps them to at most a
  third of all titles. The Delve's title picker shows each title as its
  chip, so a player sees what they are choosing.
  - Found on the way: the effect map was first declared below `All`, so
    the registry failed to initialise (24 tests red) - the exact static-
    order trap the file already warns about; it sits above `All` now.

## PR 8 - titles with real effects, the audit's leftovers, bots (release 1.133.0)

Branch `claude/title-fx-v2`, an overnight run (2026-12-01, 01:00-09:00). The
owner: titles should be more than a frame - static energy with detailed
lightning, fire, wind, particles, a snake that crawls by now and then; then
look again at everything not done yet (game loop, logic, layout, buttons,
motion, type, spacing), fix it, and improve the bots and the automated tests.

- **Title effects, second set.** Four new server effects (storm, gale,
  serpent, spirit) beside the first five, assigned by meaning: every boss
  ladder's step X wears Perun's lightning, Simargl's Wing the wind, Serpent
  Bane an adder, and each dungeon legend its own boss (the Witch's
  will-o'-wisps, Koschei's dark, the Zmey's fire). `TitleChip` draws every
  look from its own moving pieces - pointed flame tongues and rising sparks,
  falling snow, rising smoke, an opal ring that turns, three lightning forks
  on their own clocks, wind streaks and tumbling leaves, a segmented adder
  that slithers along the bottom edge every 11 seconds, wisps. Each piece is
  one element with a transform/opacity animation (`gpuBudget.test.ts`); the
  counts live in `titleEffects.ts` and `titleEffects.test.ts` caps them at ten
  a chip. Anything that travels sideways runs in a clipped lane, so nothing
  leaves the chip's width. `TitleTests` now also requires every effect to be
  worn by at least one title; `exercise.mjs` checks a granted serpent and
  storm title draw their pieces.
- **Menu icons** (rescore "Still open"): `NavIcon`, one line icon per
  destination in the tab bar's hand, in the More sheet and the desktop
  dropdowns; `navIcons.test.ts` fails on a destination without one.
- **Tablet header** (C-21): two rows at 768px, not three - the menus move
  after the name, purse, chat and Sign out between the phone and desktop
  breakpoints.
- **Type floor**: `--fs-xs` 0.72rem -> 0.75rem (12px), and the 74 literal
  0.7/0.72rem sizes take the scale (reading text `--fs-note`, labels
  `--fs-xs`). Ten components had redefined `.tiny` back below the global
  floor. `ItemRow` (virtual-list row height) and the skill tree's pad labels
  keep theirs.
- **States no audit had seen**, now looked at: the loot chest reveal (a
  zig-zag of centred lines; now money as the headline, gear first in its
  rarity colour, staggered rows), the cosmetic chest ("from a Epic chest",
  now `aOrAn`), the death and first-clear cards (now show the monster), the
  welcome-back window (its crew table ended 40px short because app.css turns
  every phone table into a block, and its cell was a flex box; "Slot 0" now
  counts from 1).
- **Smaller fixes**: podium medals for the top three on the Leaderboards,
  World Boss and Nav boards (`RankBadge`); empty build slots are one line;
  the attribute +1/+10 stay right-aligned when a milestone button wraps; the
  empty market links to Sell.
- **Bots** (`server/FolkIdle.Bots`): they never sent an expedition, never
  claimed the daily login reward and never put a found pet on anyone, so
  every measurement left three faucets at zero. All three are chores now
  (`ExpeditionsAsync`, `LoginBonusAsync`, `PetsAsync`); the trip length rule
  is `BotRules.ExpeditionHours`, pinned by `BotExpeditionTests`.
- **Left alone, owner decisions**: late gold still has no sink (prod top
  account 15 B), see `PLAYER_PATH.md` "Open findings"; Home stays as task 73
  left it.

## Where this leaves task 138

All six planned PRs (#501-#506) plus PR 6 (#508), PR 7 (#510) and PR 8 are merged and
deployed, 1.125.0 to 1.133.0. The follow-ups and the owner's three open calls are the "Still
open" list in `UI_AUDIT_RESCORE_2026_11_30.md`; nothing is half-built on a
branch.
