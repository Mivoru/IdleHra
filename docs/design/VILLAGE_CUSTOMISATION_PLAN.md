# Village customisation - plan (approved 2026-12-08)

Next package after `claude/village-map` is merged. Owner decisions 2026-12-08: decorations cost a
small gold price with a per-type limit; a tap on a building opens an action card; the player
draws paths; order: cards -> decorations -> paths -> event pieces.

## 1. Building cards (first, no new art)

A tap on a building opens a card anchored to it in the map (a bottom sheet on a phone):

- Name, level / ceiling, what it does (the existing `what` text), state: idle / upgrading
  (bar + time left, server clock) / queued / capped / locked by the Town Hall.
- Next upgrade cost with have/need per line (the list already computes this).
- Buttons: **Upgrade** (or **Queue** when every builder is busy and the queue is on) and
  **Open**, which goes to the building's own screen:

| Building | Open goes to |
|---|---|
| Town Hall | The building list on the Village screen (scrolls to it); the builders panel only exists while something is being built |
| Forge | Forge |
| Crafting Workshop | Crafting |
| Breeding Grounds | Bloodline |
| Inn | The gene pool on the Village screen (feast and newcomers live there) |
| Lumberjack, Mine | Gathering, scrolled to the Woodcutting / Mining section (the screen has no tabs) |
| Warehouse | Chest |
| Shrine | No Open button: the Shrine has no screen or section of its own yet, and a link may never lead nowhere |

- On the map, always: a small level badge per building, an "upgrade ready" arrow when it can be
  afforded, a waiting icon on a queued building short of materials. Full names show when
  zoomed in or on the card - this also ends the crowded-label problem.
- Free-builder indicator in the map corner ("1 of 2 builders free").

## 2. Decorations

Catalog in `server/GameData/village_decorations.json` (validated by the content hook):
`id, name, footprint (1 or 2), townHall (unlock level), gold, limit, event?, art`.
Placement is server-validated exactly like the layout (bounds, overlap with buildings and other
decorations, unlock, limit, gold charged once on purchase; moving is free; "store" returns it to
an inventory, selling refunds nothing). New table `village_decoration (player, id, kind, x, y)`.

Proposed set (about 20 pieces, one look each, Slavic style):

| TH | Pieces |
|---|---|
| 1 | birch, spruce, bush, flower bed, stone, dirt path tile |
| 2 | wattle fence, wooden bench, hay bales, log pile |
| 3 | small cottage (2x2), well, vegetable patch (2x2), stone path tile |
| 4 | carved idol, beehives, cart |
| 5 | pond (2x2), wooden bridge tile, palisade segment |
| 6 | chapel-style wayside shrine, market stall |
| 7 | stone wall segment, watchtower (2x2) |
| 8+ | statue of the founder, fountain (2x2) |

Prices: small gold sums sized to the income at that Town Hall level, measured on bots before
they are fixed (not guessed). Limits per type, e.g. 20 trees, 40 path tiles, 1 fountain.

Art: the existing pipeline (Blender blockout + Gemini + key-out), one stage per piece,
roughly 20 images, about $3.

## 3. Drawn paths

Path tiles are decorations of footprint 1 that the editor lets the player drag-paint in a line.
Neighbouring tiles join (the renderer picks straight / corner / T / cross pieces from the
neighbours, so one painted texture set covers all shapes). The automatic door-to-hall curves
stay until the player places a first path tile, then switch off.

## 4. Event pieces

Catalog entries with an `event` window (Christmas tree, Samhain pumpkins and scarecrow,
Easter painted eggs, midsummer bonfire). Buyable or earned only while the event runs, kept for
ever after. Reuses the existing event calendar (Samhain).

## Owner decisions (2026-12-08)

1. The TH table above is accepted as the starting set.
2. Decorations are purely cosmetic and cost a small amount of gold. No bonuses.
3. The inventory and placement are server-owned (buy, preview, place, move, rotate, store,
   per-type limit).
4. Event pieces are earned by playing the event; event currency is one way to get them. They are
   kept for ever and give no bonus.
5. The card is compact and painted in the FolkIdle look. Open only ever leads to a screen or
   section that exists; Mine and Lumberjack open the matching Gathering section.

## Status

- Building cards: built on `claude/village-cards` (stacked on `claude/village-map`).
  `BuildingCard.svelte`, `buildingLinks.ts`, map badges and indicators, Gathering section
  scroll. `tests/villageCards.test.ts` pins every link to a real screen key.
- Decorations, paths, event pieces: not started.
