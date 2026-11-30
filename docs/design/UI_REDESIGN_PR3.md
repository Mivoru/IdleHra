# UI redesign - brief for PR 3 (design-system migration)

Task 138, after PRs 0-2. Ground rules as in
[`UI_REDESIGN_PR0_PR1.md`](UI_REDESIGN_PR0_PR1.md) section 2 - above all
rule 3: **per component, never a sweep**, each migration keeping the layout
unless it also fixes a named finding.

## What the code says before anything is migrated

The audit (C-14) counted "at least five tab styles". Reading the code first:

- `lib/ui/Tabs.svelte` (task 106) already IS the design-system tab row, with
  two deliberate variants: `pill` for a screen's own top row and `underline`
  for a row nested inside a screen, "so the two levels read differently". The
  audit read that difference as inconsistency; it is the hierarchy. Keep it.
- The inconsistency is the rows that do not use it. Hand-rolled
  `role="tab"` rows: `Game.svelte` (screen sub-tabs: Community, Bloodline),
  `Character.svelte` (Gear / Attributes / Stats / Work, each with its own
  coloured top border), `Forge.svelte` (Affixes / Fusion), `Crafting.svelte`
  (Recipes / Workshop), `SkillsPanel.svelte` (War / Hearth),
  `ChronicleWindow.svelte`, `Chat.svelte`, `Nav.svelte`, `Market.svelte`
  (Buy / Sell / My orders - a segmented control).

## 3.1 Tab rows onto `Tabs.svelte` (C-14)

Move each hand-rolled row onto `Tabs` with the variant its level calls for:
screen-level rows `pill`, rows inside a panel `underline`. Keep every
`data-testid` / `data-subtab` / `data-guide` attribute (the quest spotlight,
`screens.mjs` and `exercise.mjs` select tabs by them; `Tabs` has `dataAttr`
and per-tab `testid` for exactly this). Character's four coloured top
borders go: the tabs are one family.

Market's Buy / Sell / My orders is a mode switch inside one panel, not
navigation: give `Tabs` a third variant, `segmented`, rather than forcing it
into `underline`.

## 3.2 A selected tab never reads as disabled (C-15)

Light scheme: Forge "Affixes", Progress "Goals", Bloodline "Breeding" showed
the selected tab as muted gold text on tan. In `Tabs.svelte` and `app.css`
(`button.active`), the selected state is a filled surface (section tint at
least 26%) with ink at >= 4.5:1 - measured by `check:contrast`, which now
sees both schemes.

## 3.3 One progress bar (C-16)

`Bar.svelte` exists; Home uses its labelled form, Progress draws thin
unlabelled bars, Codex full bars with no label, Gathering per-skill colours.
Give `Bar` two sizes - `lg` (label inside, ink chosen for contrast against
both the fill and the track) and `sm` (no label inside; the value printed
above-right) - and move the hand-drawn bars onto it. Mastery bars take the
Gathering section colour; the skill is told by its heading, not a hue (the
fourth bar colour system the audit counted, C-11).

## 3.4 Light-scheme bar labels and depth (C-5, C-13)

`.bar-label` is white with a text shadow; on the light `--bar-track`
(#ddcca6) it measured 1.58:1. Give the light scheme a dark track
(`--bar-track` ~#5a4630) so white labels hold, or dark ink - whichever
`check:contrast` prefers; the fill colours must still read on it. Then the
light scheme's depth: panel one step off the page, `--text-dim` darkened to
>= 4.5:1 at 12px.

## 3.5 Primary hierarchy where it is still flat (C-12)

PR 0 found Village already fills only the buildable upgrade, and Crafting
fills "Craft" only where the materials are there - the fixture simply has
everything. Verify with a NEW account (`exercise.mjs` registers one) before
changing anything; if a screen fills every row regardless, apply the
"one filled action per panel" rule there.

## 3.6 Three page widths (C-17)

`Game.svelte`'s screen container and the routes set their own max-widths
(~700 / ~925 / ~990 / none). Define `--page-reading` (46rem),
`--page-standard` (72rem) and `--page-wide` (100rem) and give each route one
of them: Wiki text and Mail reading; Home, Character, Guild, Expeditions,
Rebirth standard; Combat, Chest, Gathering, Crafting, Village, Market wide.

## 3.7 Type scale, first components

Migrate to the PR 0 scale the shared components first - `ItemRow`,
`Bar`, `Tabs`, `Money`, `Hint`, `DetailSheet`, `Modal` - because each moves
every screen at once and each is small enough to eyeball. Routes come one
per follow-up, never in this PR.

## Proof

The usual list, plus a sweep of every screen whose tabs moved, in both
schemes, and `exercise` (it navigates by those tabs).
