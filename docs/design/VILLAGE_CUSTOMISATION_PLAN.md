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
- Decorations: server and editor built on `claude/village-decor` (stacked on `claude/village-cards`),
  drawn as coloured placeholder shapes until the art lands. Details below.
- Paths (drawing by drag, auto-joining tiles) and event pieces: not started. Path tiles can already be
  bought and placed one by one; the first one placed switches the automatic paths off.

## Decorations as built (2026-12-08)

Owner decisions on this package: one table; price of a one-tile piece is about ten minutes of the
lowest measured gold income at its Town Hall level; art through the existing pipeline, at most $5.

- **Prices** (`VillageDecorations.TierPrice`), from bot run `va` (one builder, no queue): the optimal
  persona, which spends as it earns, banked 15k/h at TH1, 32k at TH2, 110k at TH3, 183k at TH4 and
  513k at TH5. A one-tile piece costs 2,500 / 5,000 / 18,000 / 30,000 / 85,000 gold at TH1-5.
  Nobody reached TH6, so TH6-8 (150k / 250k / 400k) are an extrapolation to re-measure. 2x2 pieces
  cost four times their tier, path tiles a tenth.
- **Catalog in code**, not `server/GameData`: every entry needs painted art with the same id, and
  `VillageDecorationsCatalogTests` checks ids, sizes, limits and every price against the rule.
  `tests/villageDecor.test.ts` checks the client has a look for every kind.
- **Table** `village_decoration` (id, player, kind, x, y, rotation, bought at), migration
  `AddVillageDecorations` (additive). Stored pieces have x/y null; the limit is the row count. Purged
  with the account (`CompliancePurgeEngine`).
- **Endpoints**: `GET /api/v1/village/decorations` (catalog with owned counts, pieces, Town Hall),
  `POST .../buy {Kind}`, `.../place {Id, X, Y, Rotation}`, `.../store {Id}`. Refusals answer 200 with
  a code. Gold is debited on the row under `FOR UPDATE`, recorded as `GoldSpendCategory.Decoration`,
  and told to the live session through `InfrastructureUpdateNotification.GoldSpent`.
- **Rules**: inside the grid, not on a building, not on another placed piece; placing, moving,
  turning and storing are free; there is no selling. A building moved onto pieces sends them to
  storage in the same transaction. All writes share the layout's per-player advisory lock.
- **Rotation** is stored as quarter turns 0-3; painted pieces have one view, so odd turns are drawn
  mirrored.
- **Editor**: "Decorate" beside "Arrange" on the map. The shop and storage list sit under the map;
  Place puts a ghost on the map, a tap moves it (green or red), "Place here" confirms. A tap on a
  placed piece offers Move, Turn and Store. Checked by `check:village-map` step 8, which round-trips
  one birch.

## Drawn paths as built (2026-12-08)

- Path tiles are ordinary decorations of a `Path` kind (`dirt_path` TH1, `stone_path` TH3; tier
  price / 10 a tile, limit 80 each), so storage, the layout save that stores covered pieces and the
  purge all apply unchanged.
- `POST /api/v1/village/decorations/path {Kind, Tiles[{X,Y}]}` lays one stroke: stored tiles of
  that kind first, the rest bought, all or nothing (refusals as for placing, plus `not_path`,
  `empty`, `too_long` past 120 tiles). Tiles already holding that kind are skipped, so drawing over
  a path is free. `.../path/erase {Tiles}` lifts path tiles back to storage (free).
- Client: in Decorate, pick Dirt path / Stone path / Eraser under the map, then drag. The stroke
  shows as light diamonds while drawn (red for the eraser) and is sent when the finger lifts; a
  fast drag fills the cells it jumped; a second finger cancels the stroke and pinches.
- Joining: a tile fills its diamond and draws a darker rim only on sides with no tile of its kind
  next door, which gives straights, corners, T's and crossings without a tile set. The automatic
  curves between buildings disappear as soon as the player has laid any path tile.
- Checks: `VillageDecorationsTests` (stroke uses storage first, skips laid tiles, lands whole or
  not at all, eraser), `check:village-map` step 9 (drag lays four tiles, eraser lifts them).

## Event decorations as built (2026-12-08, package 4)

Owner spec of 2026-12-08: four collections of three, one earned by an event milestone and two
sold in the event's existing shop for its existing currency; owned for good, one of each per
account, no bonus of any kind.

**What is on.** Only Samhain (event 1), the one seasonal event this game has run. The other
three collections are catalog data with `Enabled = false`: never sold, never claimable, never
listed unless owned. Winter is tied to Yule (event 2), which is being built on
`claude/yule-event` and is not on this branch; it stays off until its prices, art and the
owner's go-ahead exist.

| Collection | Event | Milestone (free) | Shop | Status |
|---|---|---|---|---|
| Samhain | 1 Samhain | Harvest celebration bonfire 2x2 (`harvest_bonfire`) - The Cailleach, tier III first clear | Carved harvest lantern 1x1 (`harvest_lantern`) 1,000; Straw harvest guardian 2x2 (`straw_guardian`) 2,000 pumpkins | **Built**, painted |
| Winter Festival | 2 Yule (other branch) | Decorated village spruce 2x2 (`decorated_spruce`) | Snow lantern 1x1 (`snow_lantern`), Winter feast table 2x2 (`winter_feast_table`) | Data only, off; no prices, no art |
| Spring Awakening | none yet | Woven willow celebration 2x2 (`willow_garland`) | Painted egg basket 1x1 (`egg_basket`), Flower arch 2x2 (`flower_arch`) | Data only, off |
| Midsummer / Kupala | none yet | Kupala lakeside bonfire 2x2 (`kupala_bonfire`) | Flower wreath stand 1x1 (`wreath_stand`), Ribbon maypole 2x2 (`ribbon_maypole`) | Data only, off |

**Pricing (B).** B = what an ordinary active player earns from one event's free progression.
Samhain's is measured, not guessed: the owner's target, checked on production on 2026-10-10
(Tomda), is ~10,400 pumpkins - ~8,900 from drops at the final 0.5% / 0.1% rates plus 1,500
from The Cailleach's winters I-III (`SeasonalEventRegistry`, `NEXT_STEPS_BACKLOG`). Small =
20% B = 2,080, large = 45% B = 4,680 (2,100 and 4,700 as first built).

**Owner decision, 2026-12-08: 1,000 and 2,000** (29% of B together), after the discrepancy
below - the looks carry no bonus and must not push out the pets and avatars.

**Discrepancy for the owner.** The same ~10,400 was sized to buy "2-3 pets and 2-3 avatars"
(pets 3,000, avatars 1,000). Both decorations together are 6,800 = 65% of B, so a player who
wants them gives up about two pets' worth; the large piece alone costs more than a pet that
carries a +5% bonus. The spec's model is implemented as approved; if the decorations should
sit beside the pets rather than replace them, 1,000 and 2,000 (an avatar and two-thirds of a
pet, 29% of B together). Adopted.

**Yule's B would differ.** Yule runs 25 days at Samhain's rates: about 8,900 x 25/21 + 1,500
= ~12,100. Following the owner's Samhain decision (under a third of B), about 1,200 / 2,400. Not set until Winter is enabled.

**How it works.**
- Catalog: event pieces are `DecorationKind`s with an `EventDecoration` (collection, event id,
  source, price, milestone tier, enabled), so placement, rotation, moving, storage, the layout
  save that stores covered pieces and the account purge all apply unchanged. Gold `BuyAsync`
  refuses them (`event`).
- Shop: `EventShopKind.Decoration = 3`. `VillageDecorations.EventShopItems(eventId)` is
  appended to Samhain's shop list - appended, because the client buys by position in the list
  it was served. The existing path does the rest: the tick takes the price off the live
  balance (a double tap is refused by the balance), `EventShopEngine.BuyCoreAsync` saves under
  the `PlayerRecords` row lock plus the village layout lock, and anything already owned is
  refunded (`EventShopAlreadyOwned`). The event screen shows a third section, "Village
  decorations".
- Milestone: `POST /api/v1/village/decorations/claim {Kind}`. The proof is the existing
  `seasonal_boss_clears` row for that event and tier, so no reward code in the boss engine
  changed (that engine is being refactored on the Yule branch). A clear earned while the event
  ran can be claimed after it ended - including October's real Samhain clears. The layout lock
  plus the owned check make a second claim, or four at once, land one piece.
- Visibility: the decorations view lists an event piece while its event's shop is open, or
  once it is earned or owned, and an owned piece never disappears. In Decorate it sits in an
  "Event decorations" block with the event's badge: Claim when earned, Event shop while the
  shop is open, "Yours to keep" when owned.
- No migration: ownership is a `village_decoration` row like any other piece.

**Checks.** `VillageDecorationsTests`: collections are 3 with one milestone and only Samhain on;
prices are the spec's percentages; Samhain's shop ends with its two pieces and no other event
sells any; a piece is open only while its event's shop is; the bonfire needs winter III and four
simultaneous claims land one; three racing shop purchases save one and the rest are refused for
a refund; an event piece places, refuses buildings and the edge, turns and stores; account
deletion removes it. Client: `villageDecor.test.ts` mirrors `Decoration = 3` and every event
piece has a look. Preview: `docs/design/screenshots/village/event-decor-samhain.jpg` (the
bonfire was claimed through the real Claim button on the dev fixture; the temporary tier III
clear and the pieces were removed afterwards).

**Art.** `tools/village-art/decor.py` with a third reference image per collection (Samhain's
pumpkin) so a set reads as one event without leaving the village style. Cost $0.40 (3 x
~$0.134).

**Merging beside Yule.** This touches `SeasonalEventRegistry.cs` (enum value, one line on the
Samhain shop list) and `EventShopEngine.cs` (one case, owned set), which `claude/yule-event`
also changes. Small textual conflicts; whichever lands second keeps both.
