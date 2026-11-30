# UI redesign - brief for PR 2 (equipment and inventory)

Task 138, after PR 0 (foundation, #501) and PR 1 (phone UX). Same ground rules
as [`UI_REDESIGN_PR0_PR1.md`](UI_REDESIGN_PR0_PR1.md) section 2; findings are
the baseline audit's "C-n". Goal: the gear loop - "is this better than what I
wear, and how good is it" - answered at a glance, with rarity readable on a
dim phone.

## 2.1 Candidates say how they compare (C-3)

`routes/Character.svelte`'s picker lists candidates by name, rarity and
requirement only, so four "Sentry Helm [Relic]" rows look identical.
`lib/ui/lootCompare.ts` already answers "better than what I wear?" for a
drop: `pieceTotals` (base ATK/DEF scaled by quality, exactly as the server's
EquipmentSlotEngine does) and `comparisonLine`. It deliberately leaves
affixes out - they are unlike stats with no honest single sum - and the
picker must keep that honesty.

- Under each candidate: the `comparisonLine` against the piece worn in that
  slot (`+12 ATK · −3 DEF · 2 tiers above your Rare`), coloured with
  `--state-good` / `--state-danger` per sign, plus the first one or two
  affixes (`summarizeAffixes`, as the Forge's rows do).
- Keep the order `pickerRows` produces and the `data-guide="wear-first"`
  hook: the tutorial lights the first row.
- Unit test the per-row comparison in `tests/equipPicker.test.ts`.

## 2.2 The frame band on every item icon (D4 second channel)

`ItemIcon.svelte` draws a 1px `--rarity` border at every tier and a gold
`box-shadow` from tier 10 (`.glow`). Replace both with the band class from
`rarityBand()` (`.rarity-band-1..5`, defined in PR 0). Notes:

- `.icon` has `overflow: hidden`, so band 5's `::after` halo is clipped to
  the tile: it becomes an inner breathing glow behind the art. That is fine
  (and arguably calmer); do not remove the overflow, which exists to stop
  tall sprites spilling.
- The band adds up to 3px of border inside the tile; the img is
  `object-fit: contain`, so the art shrinks by the border, not the layout.

## 2.3 Bigger icons, without breaking the virtual lists (C-18)

Sizes today: sm 1.6rem (25.6px), md 2.6rem, lg 4.5rem. **`VirtualList`'s
`rowHeight` is a contract** (`client_web/CLAUDE.md`): `ItemRow` uses `sm`
inside rows whose height Chest (`equipmentRowHeight`) and `ItemBrowser`
(`ROW_HEIGHT`) pass in. Raise `sm` to 2rem (32px) only after reading both
row heights; if a row cannot take 32px, raise the row height in the same
change and keep the two numbers together. Gear slots (`md`) go to 3rem on a
phone and 3.5rem on desktop. Move the `T` region-tier badge to a corner chip
that does not cover the art's centre.

## 2.4 The halo leaves the text (C-9)

`.rarity-glow` (app.css) is a gold `text-shadow` on item NAMES from tier 10;
on red and orange names it blurs the letters. With the band carrying "top
tier" on the icon, the text glow has no job left: make `.rarity-glow` a
no-op with a comment (keep the class - 15 call sites mean "this name is top
tier", and a future weight/underline treatment can hang off it), and keep
`.rarity-glow-live` for detail views only.

## 2.5 Chest on a wide screen (C-7) - root cause found

The audit saw the item list squeezed into a ~280-400px column. Cause:
`.wrap.split` is a two-column grid (`minmax(0, 56rem) minmax(18rem, 26rem)`)
written for LIST | DETAIL (task 99). The loot chest shelf added on 2026-10-31
(`<LootChestShelf />`) became the grid's FIRST child, so auto-placement put
the shelf in the list column, the list in the detail column and the detail
on a second row. Fix: the shelf spans both columns (`grid-column: 1 / -1`,
on a wrapper in Chest.svelte so LootChestShelf stays layout-agnostic), and an
empty shelf takes no row. Acceptance: at 1366 and 1920 the list column is the
wide one and the detail sits beside it.

On a phone, the two chest rows (Silver, Gold) each wrap their four buttons
onto two lines; make each a single row: name + count, "Open", and the rest
behind the existing Odds/Open-all controls in one wrapping strip.

## 2.6 Odds as a table (C-30)

`LootChestShelf`'s odds are a bullet paragraph. Render the same server data
as a two-column table (what · chance), one table per chest.

## 2.7 One item row (C-34)

Market's Sell list draws items as grey filled boxes, unlike the Chest's
`ItemRow`. Use `ItemRow` (or its styles) there, at the same row height
contract.

## 2.8 Affix and cosmetic wording (D3) - owner's call

Blocked on the owner choosing words (see the PR 0/1 brief, 1.1). Colours are
already unified (PR 0). Do not change names until then.

## Proof

The PR 0/1 list, plus: the Chest list column measured wider than the detail
column at 1366/1920 (a geometry assertion in the sweep, not an eyeball);
`exercise` gear steps; `check:clipping` on the Chest at 360 (the 0-width
name trap in `client_web/CLAUDE.md` lives exactly in these rows).
