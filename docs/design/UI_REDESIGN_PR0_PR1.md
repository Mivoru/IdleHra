# UI redesign - brief for PR 0 (foundation) and PR 1 (phone UX)

**Status:** approved by the owner 2026-11-29; not started. Follows the
baseline audit [`UI_AUDIT_2026_11_29.md`](UI_AUDIT_2026_11_29.md) ("C-n" below
means finding n there). TASK_BOARD task 138.

**The goal in one line:** not a new FolkIdle - a finished one. Keep the
folklore identity, the pixel-art banners with their mottos, oak / leather /
parchment / brass, the section colours as orientation, and the character of
the dark scheme. Change colour roles, rarity presentation, gear and
inventory, the phone overlays and pickers, type and tokens, and screen
composition.

## 1. Owner decisions (2026-11-29)

| # | Question | Decision |
|---|---|---|
| D1 | Do filled primary buttons take the section colour? | **No.** Primary actions are brass everywhere, one look across the game. Section colour stays in navigation, the active tab, the stitched hem, the h2 rule and the panel tint. Rarity colour appears only on items. |
| D2 | Default scheme | **Dark.** A new player starts dark; light stays in Settings and is fixed, not removed; an explicit choice is never overridden by the OS. |
| D3 | Affix and cosmetic rarity | **Open point, see 1.1.** |
| D4 | May the canonical rarity hex values change? | **Yes.** Colour alone must tell Epic, Legendary and Mythic apart; Ancient must not read as danger; Demonic must not match currency gold; it must hold on a dim screen. A second channel (frame, ornament) is added on top, not instead. Names and order of the 14 tiers stay. |

### 1.1 The open point on D3

The owner's first answer was "unify the colours; rename only if the scales
are really different systems". The external review that followed proposed
separate naming. The code settles the factual half: **they are different
systems.** The item ladder is the 14 GDD quality tiers (`lib/ui/rarity.ts`);
affix rarity is a separate five-tier axis that drives magnitude
(`lib/ui/affixes.ts`, `AFFIX_RARITY_NAMES = Common, Uncommon, Rare, Epic,
Legendary`, and the `app.css` header comment warns that conflating the two
"has already caused bugs"); cosmetic chests are their own four-tier table. So
by the owner's own condition, separate presentation is indicated. The words
themselves (for example affixes as pips plus Minor / Standard / Refined /
Greater / Perfected, cosmetics as Basic / Fine / Exquisite / Masterwork) need
the owner's yes. **This does not block PR 0 or PR 1**: it lands with the
inventory PR (PR 2), presentation only - no stored value, wire field or
gameplay number changes.

## 2. Ground rules for every PR in this series

1. **Branch from current `origin/main`** (the audit was `a910b61c`). The
   owner's main checkout sits on an old branch with uncommitted work - do not
   build from it and do not reset it.
2. **Presentation only.** No change to rarity internals, stats, economy,
   server values or the wire. If a finding turns out to need the server, it
   becomes its own PR.
3. **No bulk token replacement.** The 612 literal font sizes and 258 hex
   colours are migrated **per component**, each migration keeping the layout
   unless it is also fixing a named finding. Some literals are deliberate
   (illustrations, charts, the skill tree's geometry). A sweep would make
   every regression unattributable.
4. **Glow has a job or it goes.** Allowed only for: the selected slot or item,
   a claimable reward, the top rarity tiers (on the frame, never the text),
   keyboard focus. Static by default; animation only for the rare case, and
   always off under `prefers-reduced-motion`. A rare item may get a stronger
   frame and a soft aura; an ordinary "Upgrade" must never compete with it.
5. **Banners and mottos are not touched.**
6. **Proof per PR:** `npm run check:clipping`, `check:overlap`, `check:touch`,
   `check:safearea`, `check:perf`, `npm run exercise` (dev box), plus the two
   new tools from PR 0 (`check:contrast`, the rarity test) and a before/after
   screenshot sweep in **both schemes** at 360, 390, 430, 768, 1366 and 1920.
   Every overlay the PR touches is opened and closed in the sweep.

## 3. PR 0 - Design foundation

Rules first, so that PR 1 and the inventory work are built once on the
approved tokens instead of twice. **No screen is restyled here beyond what
the token changes themselves move.**

### 0.1 A colour-role contract

Add role tokens to `client_web/src/app.css` and make the old names aliases,
so nothing has to be swept in this PR:

| Token | Meaning |
|---|---|
| `--action-primary`, `--action-primary-deep`, `--action-primary-ink` | the brass primary button (today's `--brass-lit` / `--brass` / `--on-accent`) |
| `--action-secondary-edge` | the outlined secondary button |
| `--state-good`, `--state-warn`, `--state-danger`, `--state-info` | states; `--good` / `--warn` / `--danger` / `--info` become aliases |
| `--currency-gold`, `--currency-diamond` | currencies; `--gold` / `--diamond` become aliases |
| `--section`, `--section-deep`, `--sec-*` | unchanged; chrome only from now on |
| `--rarity-1..14` | items only |

Guard it in `tests/cssTokens.test.ts` (which already fails on undefined
`var()`): `var(--rarity-` may appear only in an allowlist (`app.css`,
`lib/ui/rarity.ts`, `ItemIcon.svelte`, `ItemRow.svelte`, `Affixes.svelte`,
the loot / chest / wardrobe components that show items - list them from a
grep), so a button cannot quietly borrow a rarity colour. Note one existing
example of the collision: `ConnectionNotice.svelte` hard-codes `#e0553f`
(today's Ancient) as its error red; point it at `--state-danger`.

### 0.2 Primary buttons are brass (D1)

In `app.css` the block "The one filled button on a card is filled with its
section" (`button.primary:not(:disabled), button.primary:disabled`, ~line
2079) paints primaries with `--section`. Change it to the `--action-primary`
tokens for every section. Keep `button.active` / `nav button.active` on
`--section` (orientation). Combat's red "Fight" and Gathering's green
"Gather" come from this same rule, so they turn brass with it; grep the
routes for any local `.primary` colour override that would survive. A
destructive action may use `--state-danger`; "Fight" is not destructive.

Acceptance: on Chest, Forge, Character, Market and Wardrobe no filled button
shares a hue family with a rarity; the More sheet and tab bar still show the
five section colours.

### 0.3 A disabled primary looks disabled (corrected C-6a)

The same rule gives `button.primary:disabled` the full gradient, so with only
`opacity: 0.5` a disabled primary still reads as the action to take. This is
why Nav's Descend looked live under "Nav opens when you beat Malakor" (the
button **is** disabled - `routes/Nav.svelte:295`). Give disabled primaries a
flat, desaturated fill and dimmed ink, keep the 44 px box, and keep pairing
them with a reason (`DisabledReason.svelte`). Acceptance: a disabled primary
is distinguishable from an enabled one in a greyscale screenshot.

### 0.4 Dark is the default (D2)

How it works today (`lib/ui/appearance.ts`, `public/boot.js`): the choice is
stored under `folkidle.scheme`; `initialScheme()` treats a missing key and a
stored `'system'` the same (follow the OS), and `setSchemeChoice('system')`
does write `'system'`. That distinction is exactly what is needed - **no
migration**:

- missing key -> `'dark'`; stored `'system'` -> follow the OS (an explicit
  choice); stored `'dark'` / `'light'` -> as stored.
- Mirror it in `boot.js` (it must match, or the first frame flashes) and in
  `tests/boot.test.ts`; add a unit test for the three cases in
  `appearance.ts`.
- `index.html` declares two `theme-color` metas keyed on
  `prefers-color-scheme`. With a dark default, a phone in light mode would
  paint a parchment status bar over a dark game. Replace them with one meta
  that `paintScheme()` (and `boot.js`) update from the resolved scheme.
- Settings (`routes/Settings.svelte:81`): order the options Dark / Light /
  Follow device, and show "Dark" as the current value for a player who never
  chose.
- Existing players who never opened Settings switch to dark on their next
  load. Say so in the release notes (`lib/ui/releaseNotes.ts`) with one line
  on where to switch back.

### 0.5 The new rarity ramp (D4)

Proposed values, generated by an optimiser over CIELCh and measured with
[`ui-audit-2026-11-29/rarity_palette_measure.py`](ui-audit-2026-11-29/rarity_palette_measure.py)
(CIEDE2000; colour-vision deficiency simulated with Machado 2009 at full
severity; contrast against `--bg-panel`). Swatch:
[`ui-audit-2026-11-29/rarity-palette-proposal.png`](ui-audit-2026-11-29/rarity-palette-proposal.png).
**The owner approved changing the values; these particular values still want
the owner's eye on the swatch before merge.**

| Tier | Name | Dark now | Dark proposed | Light now | Light proposed |
|---|---|---|---|---|---|
| 1 | Normal | `#9aa0a6` | `#8b9096` | `#737980` | `#666b72` |
| 2 | Common | `#b7c0c8` | `#e7dbb9` | `#5c6670` | `#3c3327` |
| 3 | Uncommon | `#7bc96f` | `#6ef47c` | `#3d8b32` | `#006131` |
| 4 | Rare | `#4aa3df` | `#00a7d9` | `#1f6ea3` | `#575d8f` |
| 5 | Ultra Rare | `#4f7fe0` | `#6379f4` | `#2f52a8` | `#580379` |
| 6 | Epic | `#7a5cd6` | `#daa2ff` | `#5a3aa8` | `#624ef0` |
| 7 | Legendary | `#9b4fd6` | `#f800bc` | `#7a2fa8` | `#a70082` |
| 8 | Mythic | `#c44fd6` | `#ff90a5` | `#9c2fa8` | `#d50041` |
| 9 | Relic | `#d64f9b` | `#bda27b` (1.131.0; was `#9c8359`) | `#a82f70` | `#5f562e` |
| 10 | Ancient | `#e0553f` | `#ff895d` | `#b83a25` | `#ab5200` |
| 11 | Divine | `#e8863a` | `#fffa72` | `#a85f1c` | `#273b00` |
| 12 | Demonic | `#e8c13a` | `#ff2466` | `#8a6d0e` | `#7b133c` |
| 13 | Godly | `#6fe8d8` | `#6be2d7` | `#17897c` | `#1a766c` |
| 14 | Transcendent | `#ff5edb` | `#f6f6f8` | `#c22d9c` | `#323347` |

| Measure (CIEDE2000) | Dark now | Dark proposed | Light proposed |
|---|---|---|---|
| Smallest gap between neighbours | 6.9 (Epic / Legendary) | **22.5** | **22.2** |
| Smallest gap between any two tiers | 6.9 | **15.4** (Common / Transcendent) | **15.1** (Normal / Rare) |
| Deuteranopia: neighbours under 10 | 7 of 13 | **0** | **0** |
| Protanopia: neighbours under 10 | 4 of 13 | 2 of 13 | 2 of 13 |
| Collides (< 12) with danger, gold, good, warn, diamond | Ancient~danger 3.5, Demonic~gold 0.0, Uncommon~good 6.9, Demonic~warn 9.9 | **none** | **none** |
| Lowest contrast on the panel | 3.67 (Epic) | **4.72** | **4.58** |

Two leftover collisions, with section hues only (Rare ~ Make 11.2, Godly ~
Community 10.5), which matter much less once primaries are brass (0.2).
Protanopia cannot be solved by hue for 14 tiers; that is what the second
channel is for (0.6). **Built in PR 0:** the first light proposal had been
measured against the dark scheme's semantic colours, and the new
`rarityPalette.test.ts` caught it on the first run - light Uncommon sat 6.8
from the light `--good`. The light column above is the re-optimised ramp,
measured against the light tokens themselves (no state or currency within
12). Parchment allows only dark inks, so Rare became a slate blue and Divine
a deep olive to stay clear of `--diamond` and `--good`.

Taste notes for the owner: Transcendent becomes near-white (dark) /
near-black (light) and leans on its frame and sheen for prestige; Relic moves
to antique bronze; Demonic moves to blood crimson; Divine to pale gold-yellow
(dark) / olive (light).

Guard: `tests/rarityPalette.test.ts` parses both ramps out of `app.css` and
asserts neighbours >= 18, any pair >= 12, versus `--state-*` and
`--currency-*` >= 12, contrast >= 4.5 on `--bg-panel` of the same scheme,
deuteranopia neighbours >= 8. Port the CIEDE2000 and Machado code from the
measuring script; it is short.

### 0.6 The second rarity channel - tokens only

Define the frame steps as tokens or classes keyed by tier band (1-3 thin
1 px, 4-6 2 px, 7-9 double, 10-12 corner ornaments + a static sheen on the
frame, 13-14 the existing `.rarity-glow-live` animation, detail views only).
**Applying them to `ItemIcon` / `ItemRow` is PR 2.** Here: the classes and a
visual test page or story, so the owner can judge "not a Christmas
ornament" before anything uses them.

### 0.7 Type and space scale - define, do not sweep

Add `--fs-meta` (12 px), `--fs-body` (14), `--fs-strong` (16), `--fs-h2`
(20), `--fs-h1` (26), keep `--fs-badge` (11, counts and short labels only -
never sentences or stats) and `--fs-display`. Spacing on a 4 px base
(4/8/12/16/24/32) and radii 4/8/12/pill, as **new** tokens next to the old
ones with a written old -> new map in the `app.css` comment. Small labels may
stay under 12 px where they are counts or badges; read text, descriptions
and stats may not.

### 0.8 Measuring tools

- `scripts/contrast-check.mjs` (`npm run check:contrast`): walks
  `scripts/screens.mjs` in **both schemes** (Playwright
  `page.emulateMedia({ colorScheme })` plus the scheme storage key), computes
  WCAG contrast of every visible text node against its resolved background,
  reports per screen. Ratchet it like `typecheck-ratchet.mjs`: a committed
  baseline count that may only fall. The audit's capture script did exactly
  this and can be adapted.
- `scripts/visual-sweep.mjs`: screenshots of every destination at the six
  widths and both schemes into a folder, for before/after comparison. Take
  the **baseline sweep before the first commit of PR 0** and keep it with
  the PR.

### PR 0 acceptance

- Primaries are brass on every screen; section colour is visible only in the
  chrome.
- A disabled primary is visibly inert.
- A fresh profile opens dark. Stored `'system'`, `'dark'` and `'light'` behave
  as before. No flash of the wrong scheme. The status bar matches.
- The new ramps are live in both schemes; `rarityPalette.test.ts` and the
  `--rarity-` allowlist pass.
- `check:contrast` exists with a baseline, and the PR's own count is not
  above `main`'s.
- All existing checks and `exercise` pass.

## 4. PR 1 - Phone UX

Stop the phone from covering and hiding its own content. Gear comparison
(C-3) and the Chest layout (C-7) are **PR 2**, not here.

### 1.1 One dock instead of three floating things (C-1)

Today, three fixed elements share the bottom of a phone screen:
`OnboardingCoach.svelte` (`position: fixed`, centred, `bottom: calc(0.75rem +
var(--sa-bottom) + var(--tabbar-h))`), `ChatDock.svelte`'s launcher (`fixed`,
`right: 1rem`, same bottom), and `ChronicleBubble.svelte` (`float` placement
bottom-left on desktop; `header` placement on phones, `Game.svelte:1079`).
`body` already reserves `padding-bottom: calc(4.5rem + var(--sa-bottom) +
var(--tabbar-h))` (`app.css` ~764), so the end of a page can scroll clear. The
damage is mid-page: whatever is behind the pill (Fight buttons, inventory
rows) is covered while you scroll.

- **Phone:** move the chat launcher into the header next to the menu button,
  as desktop already does with `ChatButton class="chat-head"`
  (`Game.svelte:1070`). The coach becomes a single collapsed strip of one line
  of text sitting directly on top of the tab bar, opaque, full width, part of
  the bottom chrome. Its height goes into `--tabbar-h` (or a new
  `--dock-h` added everywhere `--tabbar-h` is used), so content, toasts and
  the safe-area math all see it as chrome rather than as a layer over
  content. The text wraps to two lines instead of truncating at 360.
- **Expanded only on first sight.** `OnboardingCoach` computes `collapsed`
  from `userToggled ?? viewportWidth < 560` (`OnboardingCoach.svelte:111`)
  and starts expanded on desktop (comment at ~136). Make it start collapsed
  everywhere unless the cue is new (persist the last seen cue id), and never
  expand over `main` on desktop/tablet. Place it in the left rail beside the
  Chronicle bubble, with a max-width that cannot reach the content column.
- Keep every `data-testid` / `data-guide` / `data-onboarding-cue` attribute:
  `exercise.mjs` and the guided overlay target them.

Acceptance: at 360, 390 and 430 (both schemes) `check:overlap` reports no
control covered by the dock; the coach text is not truncated at 360;
expanding the coach on desktop at 1366 and 1920 covers no control in
`main`; chat opens from the header on a phone and the unread badge still
shows.

### 1.2 The equipment picker in a sheet (C-2, Character)

`routes/Character.svelte` renders the picker inline after the gear grid
(`data-testid="equip-picker"`, ~line 660), so on a phone it opens off-screen.
Below 40rem render the same picker inside `DetailSheet.svelte` (portalled to
`<body>`, registered with the overlay stack, so Escape and the hardware back
button close it - read its header comment before reusing it). On wide
screens keep it inline but next to the grid, not under it. Selection logic
stays in `breedingPicker`-style pure functions where it already is
(`tests/equipPicker.test.ts`).

Acceptance: tapping a slot at 390 shows the picker fully inside the viewport;
back / Escape closes it and returns focus to the slot; Equip and "Take off"
still work; `exercise.mjs`'s gear steps pass unchanged.

### 1.3 The Forge detail in a sheet (C-2, Forge)

Same pattern for the selected piece's affix panel in `routes/Forge.svelte`:
a sheet below 40rem, the existing side pane on wide screens. Reroll and Refine
confirmations stay inside the sheet.

### 1.4 Intros that get out of the way (C-8)

A small `ScreenIntro.svelte`: the first sentence always visible, the rest
behind "More", collapsed automatically after the first visit (a per-screen
key in localStorage). Apply it to the screens whose intro measured three or
more lines at 390: Chest, Skill Tree (`SkillsPanel.svelte`), Rebirth,
Auto-Eat, Delve, Dungeon, Expeditions, Village, Forge, Crafting, Codex, Mail,
World Boss. The text moves; none of it is deleted.

Acceptance at 390, second visit: the Skill Tree's first column header is
inside the first viewport; on Auto-Eat the three food slots are; on Rebirth
the rebirth summary card starts above the fold.

### 1.5 Toasts stop covering the wallet (C-32)

`Toasts.svelte` puts phone toasts at the TOP on purpose (its comment: a
phone's actions live at the bottom). Keep that reasoning: offset them below
the header (`--sticky-header-h` already exists for this) instead of over it.

### 1.6 The More sheet shows what it is (C-33)

Reuse the tab bar's icons on the More sheet tiles (`Game.svelte`,
`#more-sheet`), and add a bottom fade while it can still scroll.
`check:touch` and `check:overlap` already measure this sheet open (the last
destination in `screens.mjs`).

### 1.7 A saturated amount is not a price (corrected C-6b)

The server clamps runaway costs to `long.MaxValue / 2`
(`NavRules.WorkshopCost`, `NavRules.cs:404`; the same clamp in
`VillageManagementEngine.cs:71` and `GoldRewardScale.cs:50`). That is a sound
guard and stays. The client prints it as "4611686T". Add `isSaturated(n)`
(n >= 4.6e18) to `lib/ui/format.ts` and render such an amount as "-" with a
tooltip "beyond reach", with the buy button disabled; use it wherever a cost
from those three sources is shown. Unit test in `tests/format.test.ts`. No
server change.

### PR 1 acceptance

- No control covered by fixed chrome at 360/390/430 in either scheme
  (`check:overlap`, plus the sweep).
- The picker and the Forge detail open inside the viewport on a phone and
  close with back/Escape.
- The intro targets in 1.4 are met.
- No "4611686T" anywhere (the fixture's Nav workshop is the reproduction).
- `check:contrast` is not above PR 0's count; all existing checks and
  `exercise` pass; release notes mention the dock and the sheets.

## 5. After PR 1 (for orientation, not briefed yet)

- **PR 2 - Equipment and inventory:** candidate comparison against the worn
  piece (C-3), the frame channel applied (0.6), bigger icons with a lit well
  (C-18), halo off the text (C-9), Chest layout (C-7, and a one-row chest
  strip on phones), Odds as a table (C-30), one item row everywhere (C-34),
  the D3 presentation once the owner picks the words.
- **PR 3 - Design-system migration:** ScreenTabs + Segmented (C-14, C-15),
  one Bar (C-16), button hierarchy (C-12), the type/space tokens per
  component (C-19), three page widths (C-17), panels and cards, the light
  scheme's depth and contrast (C-5, C-13).
- **PR 4 - Composition:** Home and the map (C-20), the monster table (C-22),
  the tablet header (C-21), locked gate cards (C-27), Guild and Settings
  (C-25, C-28), Codex and Progress (C-31), the Chronicle badge (C-10),
  Ancestors over-limit (C-24).
- **PR 5 - Polish and the second audit:** Login and a wordmark (C-26),
  fonts (C-35), titles (C-29), then the states the first audit never saw:
  chest opening and the loot reveal, the shield wheel, death and victory,
  pet found, offline summary, daily login and What's new, the profile modal
  and the rune tooltip, Store and the event shop, a market with listings, a
  guild with members, a brand-new player, 430 and 768 in full, both schemes,
  and real Android and iOS WebViews. **Chest opening needs a fixture that
  can be spent and refilled** (an idempotent `--seed-dev` top-up of chests),
  because a check that spends fixture state passes once and fails forever.
  Then score again with the baseline's method.
