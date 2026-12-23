# Phone space, 2026-12-23

More room for content on a phone, with nothing taken away. Client only.
Measured on the dev fixture with Playwright at 390x844 and 360x640, in a fresh
browser, so the screen intros are open as on a first visit. All values are CSS
pixels.

## Fixed height while scrolling

Every screen has the header (53) and the tab bar (65). Three screens add more:

| Screen | 390: before | 390: after | 360: before | 360: after |
|---|---|---|---|---|
| Combat, during a fight | 271 (32%) | **174 (21%)** | 271 (42%) | **174 (27%)** |
| Character | 237 (28%) | **179 (21%)** | 237 (37%) | **179 (28%)** |
| Home (coach strip) | 173 (20%) | 173 | 173 (27%) | 173 |
| All others | 118 (14%) | 118 | 118 (18%) | 118 |

## Where content starts (px from the top)

"First control" is the first button or field that is not a tab.

| Screen | 390: before | 390: after | 360: before | 360: after |
|---|---|---|---|---|
| Chest, first piece's button | 575 | **435** | 575 | **435** |
| Bloodline, first control | 397 | **356** | 407 | **366** |
| Mail, Claim all | 295 | **258** | 295 | **258** |
| Dungeon, first control | 325 | **287** | 346 | **308** |
| Nav, first control | 316 | **279** | 337 | **299** |
| Community tabs block (4 screens) | 77 high | 75 high | 126 high | **75 high** |
| Combat, Gathering, Character, Home | 116, 124, 74, 162 | same | same | same |

The other screens with a painted banner gain about 38 px each.

## Taps for common jobs, starting on Home

Counted from the screens' controls; scrolling is not a tap. No count changed.

| Job | Taps | Path |
|---|---|---|
| Change the fight | 2 | Combat, Fight |
| Start gathering | 2 | Gathering, Gather |
| Claim a quest | 1 | Claim, in the quest line on Home |
| Load the larder | 3 | More, Auto-Eat, + |
| Equip a drop | 3 | More, Chest, Equip |
| Fuse | 4, or 3 | More, Forge, Fusion (the Forge reopens on the last tab), Fuse on a row |

## What changed

1. **Combat and Character pin one line.** Combat's strip (level, XP, people,
   health) scrolls away and a 56 px line replaces it while anyone fights: the
   people as buttons, health with its numbers, level and a thin XP bar
   (`PinnedFighter.svelte`). It is out of the flow, so nothing below moves.
   Character's card slides under the header and the row of names stays.
2. **The Chest starts 140 px higher.** Search and rarity share a row, and so do
   the two closed drawers. An open drawer takes the full width.
3. **Banners are 56 px instead of 88, and Community's tabs fit one line at
   360 px.** The slimmer tab padding was already written, but a later rule
   overrode it.
4. **Tapping the tab you are on scrolls to its top.** It did nothing before.
   Instant under reduced motion.

## Not built

- **Hiding the header on scroll down** (53 px on every screen). It holds the
  purse, chat and the menu, and task 95 made it sticky on purpose. Spending
  from a scrolled list would hide the number that changes. Owner's decision.
- **A shorter tab bar.** 56 px of it is the touch target and label; the other 8
  keep a thumb clear of the glass edge.
- **Bloodline's six tabs on one row.** They need a sideways scroll, and the
  owner already had that undone because tabs were cut off.
- **Removing the breadcrumb** (about 20 px on ten screens). It is the only place
  that names the family.
- **A Chest or Auto-Eat shortcut on the tab bar.** It would save a tap on two
  jobs, but five tabs is the most that fit at 360 px, so one would have to go.
- **Back inside a screen's own tabs.** Android back already closes overlays and
  returns to the previous screen at its old scroll position. Making inner tabs
  history steps would add presses to leave a screen.
- **Folding the Home coach strip** (55 px). It is the new player's guide and it
  is already collapsed.
