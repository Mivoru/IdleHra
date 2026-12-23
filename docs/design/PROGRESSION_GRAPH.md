# The progression graph and the material graph

What feeds what in the game as it is on `main` at `d034580e` (2026-12-23), and
where a chain ends in nothing. Analysis only: no rule, price or drop was changed.

Read beside: [PLAYER_PATH](PLAYER_PATH.md) (order of play, hours measured by bots),
[LONG_GAME_SPEC](../architecture/LONG_GAME_SPEC.md) (cross-rebirth design),
[STATS_TABLES](../architecture/STATS_TABLES.md) (generated numbers),
[COMPLETE_SYSTEM_ROADMAP](../roadmap/FOLKIDLE_COMPLETE_SYSTEM_ROADMAP.md) and
[MONSTER_MATERIALS_REMOVAL_PLAN](../release/MONSTER_MATERIALS_REMOVAL_PLAN.md).

Three kinds of statement are kept apart: **[M]** is measured or read from code,
section 10 holds wording and display fixes, section 11 holds decisions for the owner.

Paths are relative to `server/FolkIdle.Server/` unless they start with another
folder. "Q8" means item rarity 8 of 14.

## 1. How it was measured

A throwaway harness (not committed) asked the server's own `HuntingProjection`
for each monster at 15 stages, level 3 to 100, wearing `BossGearBenchmark`
gear. The character is a Human with automatic attributes, a stocked larder,
auto-eat at 50%, and **no skill tree, set, pet, potion or bloodline**.

- **Compare rows, do not read the hours.** A real character has multipliers
  this one lacks, so its income is higher. For elapsed time use the bots in PLAYER_PATH.
- Each stage ran at codex damage x1 and x2. Orderings below hold at both unless said.
- "Wins" means the projection's first-win verdict is `Likely`. That verdict
  adds a 15% margin to the boss's damage (`HuntingProjection.cs:185`), so
  "does not win" means "not safely", not "impossible".

## 2. The spine

```mermaid
graph LR
  Fish[Fishing] -->|larder| Combat
  Herbs[Herbalism] --> Potions --> Combat
  Combat -->|XP| Level
  Combat -->|gold| Gold
  Combat -->|15% per kill| Gear[Region gear]
  Combat -->|35% per kill| Mats[Monster materials]
  Mats -->|sold, or guild depot| Gold
  Wood[Wood and ore] --> Tools --> Fish
  Tools --> Wood
  Wood --> Village
  Gold --> Village
  Village -->|Forge level = fusion ceiling| Forge
  Village -->|Workshop| Commission[Commissions] --> Gear
  Wood --> Commission
  Gear --> Forge
  Gold --> Forge
  Forge -->|fusion, reroll| Equipped[Equipped set]
  Market -.->|guild, level 10, thin| Equipped
  Level --> Boss
  Equipped --> Boss
  Boss -->|opens| Region[Next region]
  Region --> Combat
  Boss -->|region 2| Dungeons -->|gear, XP, gold| Gear
  Boss -->|region 5| Nav
  Level --> Rebirth --> Bloodline --> Combat
  Village --> Bloodline
```

| Node | Needs | Unlocks | Other ways | What blocks it |
|---|---|---|---|---|
| Combat | food from region 2 (rations) | XP, gold, gear | none | empty larder: kills pay half |
| Region gear | that region open; attribute 25 x (region - 1) | Forge input | commission, chest, dungeon, market | slot luck, rarity luck |
| Forge | level 5; Forge level = result rarity | rarity, extra affixes | natural drop | gold, by a wide margin (section 4) |
| Commission | Workshop 1-5 | a piece with one chosen affix | drops | 1-8 h each; floor stops at Epic |
| Market | guild and level 10 | finished gear | the rest of the row above | few sellers |
| Region boss | level and gear together | next region | more level instead of more gear | reads as a gear gate (section 4) |
| Dungeons | region 2 boss, 2 tickets a day | Rare+ region piece, XP, gold | none | tickets |

## 3. Region against region

Best monster of each region, thousands per hour, codex x1. Bosses count as
farmable once beaten. **Bold** is the best on the row.

| Character | Open | R1 XP | R2 XP | R3 XP | R4 XP | R5 XP |
|---|---:|---:|---:|---:|---:|---:|
| L24, region 1 gear, Q5 | 2 | **122** | 93 | | | |
| L38, region 2 gear, Q8 | 2 | **202** | 149 | | | |
| L40, region 2 gear, Q8 | 3 | 103 | **152** | 149 | | |
| L50, region 3 gear, Q6 | 3 | 149 | **216** | 209 | | |
| L62, region 3 gear, Q8 | 3 | 188 | **277** | 267 | | |
| L65, region 3 gear, Q8 | 4 | 194 | 144 | 272 | **284** | |
| L72, region 4 gear, Q7 | 4 | 310 | 234 | 439 | **460** | |
| L82, region 4 gear, Q10 | 5 | 417 | 323 | 304 | 592 | **689** |
| L90, region 5 gear, Q7 | 5 | 674 | 539 | 517 | 986 | **1173** |

- **[M] Region 1 beats region 2 on XP by 31-36% for the whole of region 2: confirmed.**
- **[M] Region 1 beats region 3: refuted.** `LowRegionXp` halves region 1 once
  region 3 opens. What remains is region 2 ahead of region 3 by 2-6%, a tie in practice.
- **[M] Regions 4 and 5 pay best on arrival or soon after.** The inversion ends there.
- **[M] Cause:** XP per health point falls 0.200, 0.147, 0.136, 0.127, 0.118
  from region 1 to 5, and the low-region penalty starts two regions back.

**How much it matters.** Region 2 gear drops only in region 2, so a player who
follows "best XP/h" gains levels and no region 2 gear. That is less harmful than
it looks, because levels also bring the wall down (section 4). The live cost was
3.5 hours of bots with no region 2 fight
([OVERNIGHT_2026_12_22](../release/OVERNIGHT_2026_12_22.md)); the "boss gear" pick
on Combat (`gearPick`, `client_web/src/lib/ui/huntingEstimate.ts`) now answers it.

**[M] Gold is a different story, and nobody is told.** The penalty halves XP
only. The farmed region 1 boss therefore stays the best or near-best gold per hour:

| Character | Alpha Wolf (R1 boss) gold/h | Best of the newest open region | Difference |
|---|---:|---:|---:|
| L40 | 38.8k | 27.9k | +39% |
| L72 | 116.3k | 86.3k | +35% |
| L82 | 156.5k | 129.2k | +21% |
| L90 | 252.8k | 220.0k | +15% |
| L100 | 377.1k | 280.0k | +35% |

It needs no food from about level 50. At codex x2 the lead shrinks at level 100
(544k against 540k, with the region 2 boss first at 566k).

## 4. The five bosses

### What the wall really asks

**[M] The wall tests survival, not damage.** Doubling damage halved the
fight and did not change the minimum gear for bosses 1-4 in any cell of the grid.
It changed only some boss 5 cells at level 120. On the reference gear a 5-piece
attack set gave +83% kill speed at boss 4 and the verdict stayed "no"; two pieces
of the defence set turned it to "yes".

**[M] Level replaces gear.** Lowest item rarity (1-14) that wins with
Common affixes, dropped gear, by level:

| Boss | Asked for (rarity, affixes) | First win seen in the grid | Common affixes suffice from |
|---|---|---|---|
| 1 Alpha Wolf | 4, Common | 3 at L8 | 1 at L12 |
| 2 Shadow Lynx | 8, Common | 10 at L38 | 6 at L40, 4 at L42, 1 at L46 |
| 3 Magma Wyrm | 8, Rare | 7 Rare at L62 | 13 at L62, 7 at L66, 1 at L72 |
| 4 | 10, Epic | 13 Epic at L80 | 12 at L88, 4 at L92 |
| 5 Malakor | 11, Legendary | 13 Legendary at L100 | 14 at L112, 4 at L120 |

**[M] Previous-region gear also wins, later.** Boss 2 falls to region 1 gear at
rarity 10 at L46 and rarity 1 at L52; boss 3 to region 2 gear at rarity 10 at L72.
The boss card says the opposite: "gear from the previous region will not survive
it" (`client_web/src/lib/ui/victories.ts:179`). See UX-1.

**[M] Fused gear is stronger than the wall assumes.** Each fusion adds one
affix with no ceiling (`Domain/Economy/ForgeSplicingEngine.cs:346-362`,
`AffixRegistry.TryRollOneAdditional`). A dropped rarity 8 piece has 3 affixes; one
fused from Normal has 8. `BossGearBenchmark.cs:429` prices the dropped count.
Estimated with the extra affixes spread evenly over the legal list:

| Boss | Level | Dropped, Common affixes | Fused, Common affixes |
|---|---:|---:|---:|
| 2 | 38 | 10 | 5 |
| 3 | 66 | 7 | 4 |
| 4 | 88 | 12 | 7 |
| 5 | 112 | 14 | 9 |

### What the asked-for gear costs

Eight slots, every drop fused, no luck, no discount. One monster drops all eight
slots with a fixed piece in each (`Engine/EquipmentDropTable.cs`), so staying on
one monster fills all eight ladders at once.

| Target, all 8 slots | Drops | Fusion fees |
|---|---:|---:|
| Rarity 4 | 40 | 1.1M |
| Rarity 6 | 171 | 12.3M |
| Rarity 8 | 858 | 119M |
| Rarity 10 | 5,525 | 1,242M |
| Rarity 11 | 14,892 | 3,993M |

- **[M] Gold is the bottleneck, not drops.** For boss 2 at the asked rarity 8:
  about 19 h of drops against 119M gold, at 21k gold/h for this bare character.
  A bot's whole first week earns 50-65M (PLAYER_PATH).
- **[M] So the stated requirement is not how the boss is beaten.** Bots win at
  hour 27-56, level 38-45, where rarity 4-6 is enough and costs 1-12M.
- **[M] Rerolls add a second bill.** Rare or better is 20% a roll, Epic or better
  5%, Legendary 1%. On rarity 10 region 4 gear a roll costs 250k, so an Epic affix
  averages 5M and a dropped set has 32 affixes. On rarity 11 region 5 gear a
  Legendary averages 50M.

### Per boss

| Boss | Food | Real sources of gear | Bot arrival | Where a player sticks |
|---|---|---|---|---|
| 1 | any stocked larder | drops | 6-9 h; casual 24-28 h | no fish; reads "food lasts 20 min" as failure |
| 2 | region 2 fish | drops, rarity 4-6 fusion, commission | 27-28 h; casual 56-84 h | farming region 1 on the XP badge |
| 3 | region 3 fish | above, plus dungeon stage 3 | 78-132 h; 2-4 of 4 in a week | L61-70 with only gold moving |
| 4 | region 4 fish | above, plus dungeon stage 4 | almost never within two weeks | affix rarity bill, long levels |
| 5 | region 5 fish | above, plus dungeon stages 5+ (Epic+ from 6) | not reached by bots | same, larger |

**[M] Nobody is permanently stuck.** Levels always arrive, and each wall falls to
low-rarity gear about 8-20 levels later. At bosses 4 and 5 that detour is long: the XP per
level grows 11.4% a level. The cheapest help is a defence set (two pieces already
count) or an Ironbark brew, both of which moved the verdict at boss 2 and boss 4.

## 5. Materials

There are still two namespaces:

- `Engine/ContentRegistry.GetMaterialString` still maps six old ids
  (`raw_log`, `oak_log`, `gold_ore`, `magic_log`, ...) for guild logistics.
- The catalogued slugs in `server/GameData/items.json` are what players hold.
- `*_crafting_material` has been empty since [2026-09-24](../crafting_material_audit.md).

### Every material

| Material (5 regional tiers each) | Source | Used by | State |
|---|---|---|---|
| Common logs, ores | gathering 90%, Lumberjack, Mine, chests | tools, village, commissions, Great Works, guild buffs, depot | healthy; the deepest sink is Great Works |
| Golden logs | gathering 10%, Lumberjack | rare tools, commissions, Workshop levels, guild buffs | fine |
| Rare ores | gathering 10%, Mine | rare tools, commissions, guild buffs | narrow outside commissions |
| Common fish | fishing 90% | larder | core of the game, never in surplus early |
| Rare fish | fishing 10% | larder | **no advantage**: healing reads the region tier only |
| Common, rare herbs | herbalism 90% / 10% | potions: 150 common, or 100 + 15 rare | fine |
| 25 `mat_*` | 35% per kill, chests | chest sale at 40%, guild depot | no recipe or building |
| 17 orphans (below) | none | none | dead catalogue rows |

- **[M] 17 items with neither source nor use: confirmed.**
  `yggdrasil_burl`, `willow_logs`, `birch_trees` (ids 81, 117, 153); ten twigs (268, 270, 292, 294, 316, 318, 341, 343, 365, 367); and
  `whispering_willow_log` 293, `ironwood_log` 317, `glacier_pine_log` 342,
  `void_bark_log` 366. Ids are positional, so the rows cannot simply be deleted.
- **[M] "25 `mat_*` are only sold or discarded": refuted in part.** The guild
  depot accepts them for weekly points, a mission and an achievement
  (`Engine/GuildContributionEngine.cs:202-249`). Without a guild it is true.
- **[M] The orphan logs mislead.** The rare tools are named Whisper Willow,
  Ironwood, Glacier Pine and Voidbark, like the four orphan logs, but are made
  from golden willow, acacia, frostpine and ebon.
- **[M] Lumberjack and Mine change product.** Output is the tier `level / 5`
  (`Domain/Progression/VillageManagementEngine.cs:269`). At level 5 birch stops and
  willow starts, with no warning before the upgrade.
- **Surplus or shortage.** For bots, gold binds village growth, not materials (PLAYER_PATH).

## 6. Recipes and buildings

**[M] There is no equipment, smelting or cooking recipe.** There are 30 tools and
16 potions.

| Recipe | Reason to make it | Verdict |
|---|---|---|
| Common tool of region N | first tool of the tier | yes |
| Rare tool of region N | one rarity step and one affix more | weak: twice the quantity, all from the 10% yield, so about 20x the gathering |
| Swiftroot | +13-17% kill speed; strong +20-29% | best general combat potion |
| Boss-bane | +11-17% on region bosses; strong +21-26% | equals Swiftroot on bosses, nothing elsewhere |
| Ironbark | 1-7% less food; can turn a boss verdict | niche, and its real use is not stated |
| Hunt, Goldmoss, Fortune | +20/30 to XP, gold or loot luck | one shared slot, a real choice |

**[M] Dead passive:** the Kobold "smelting duplication" in
`Domain/Economy/CraftingEngine.cs` has no smelting recipe to act on.
`RollCraftedRarity` in the same file has no caller outside tests.

| Building | Stops mattering | Why |
|---|---|---|
| Forge | level 1 does nothing; useful to 14 | the first fusion makes rarity 2 |
| Workshop | after 5 | 6-10 only shorten orders, 10% each, for 20M gold doubling |
| Town Hall | 9 for the ceiling | 10 adds gold trickle and opens the Shrine |
| Inn | 12 for arrival interval, 10 for capacity | 13-20 raise the lowest aptitude roll |
| Breeding Grounds | 8 for structure | later levels are +1% mutation each |
| Lumberjack, Mine | never | but see the product change above |
| Warehouse | when trips are shorter than the store lasts | 1,000 per level of each material |
| Shrine | not a one-week goal | needs Town Hall 10; 1B x 1.5^level |

## 7. What the side systems feed

| System | Feeds the spine through | Strength |
|---|---|---|
| Dungeons | region gear with a rarity floor, XP, gold, chests | **strong**; the only steady Rare+ source |
| Expeditions | loot chests of the highest region | medium; needs grown villagers and the Grounds |
| Breeding, bloodline | attack, health, gathering speed; +45% at 50 points | **strong**, but only after a rebirth |
| Event and boss pets | +5-12% to one to three stats | medium, seasonal |
| Monster pets | +8% (1 in 100,000 kills), +16% (1 in 200,000) | luck: at 300 kills/h, 333 h on average for a common one |
| World Boss | hours of own gold income, 45 diamonds a week, cosmetics, one pet | light; no gear |
| Delve | diamonds (up to 80 a week), a gold sink | indirect |
| Nav | Souls and records that count inside Nav | **almost closed**: from Circle 2 and 3, up to +25% XP, +25% gold, +10% loot luck |

- **[M] Nothing here is fully disconnected.** Nav is closest, but as an endgame of its own.
- **[M] World Boss damage** (affix and pets) acts there only, and that boss pays no gear.

## 8. Affixes

One extra **Legendary** affix on region-appropriate gear against the region boss,
at boss stages 1, 3 and 5. Kill speed moves in whole kills per hour, so values are
rough (steps of 1.4%, 4.3% and 7.1%).

| Affix | Slots | Effect at regions 1 / 3 / 5 | Verdict |
|---|---|---|---|
| Damage | weapon | +7 / +9 / +7% speed | best on the weapon |
| Attack speed | weapon, gloves, boots | +4 / +4 / +7% | good everywhere |
| Crushing blow | gloves | +4 / +4 / +7% | equals attack speed |
| Crit damage | weapon | +3 / +4 / +7% | fair |
| Crit chance | weapon, helmet | +1 / +4 / 0% | weak |
| Armour penetration | weapon, gloves | +1 / +4 / 0% | weak |
| Thorns | chest | 0 / +9 / +14% | grows from nothing to the best at depth |
| Armour | armour, amulet | food -16 / -6 / -1%; moves the boss verdict | **dominant for bosses** |
| Health | armour, amulet | food -5 / -1 / 0% | weaker than armour |
| Lifesteal | weapon | food -20 / 0 / 0% | **dead after region 1** |
| Dodge | helmet, legs, boots | food -2 / -1 / 0% | **near dead** |
| Block | ring | food -5 / -2 / -1% | weak, but alone in its role |
| Gold find | ring, amulet | +8% gold | steady |
| World Boss damage | ring | 0 on everything else | by design |

- **[M] Percentage affixes do not scale with region; flat ones do** (x3 armour,
  x2.2 health). Why lifesteal fades was not isolated.
- **[M] Sets outweigh any affix.** Five attack pieces gave +56% kill speed at region 1
  and +79-90% later. Five defence pieces cut food 6-22%, and from region 3 their thorns add
  22-36% kill speed. One Legendary affix is worth 14% at most.
- **[M] No live affix is mislabelled.** World Boss damage says so
  (`affixes.ts:172`, `wikiData.ts:331`), and the three damage ids share one label.

## 9. Checked and refuted

- Region 1 out-earns region 3 on XP: no, since the low-region penalty.
- `mat_*` have no use at all: no, the guild depot takes them.
- The boss damage affix hides that it is World Boss only: no, both labels say it.
- Affixes added by fusion carry no stats (`STATS_REFERENCE.md:410`): stale; they
  count and can be rerolled.

## 10. Small UX fixes, no balance change

| Id | Fix | Where | Evidence |
|---|---|---|---|
| UX-1 | Replace "gear from the previous region will not survive it" with "levels help too; armour matters more than damage" | `client_web/src/lib/ui/victories.ts:177-179` | section 4 |
| UX-2 | The "A child is on the way" discovery can never fire and promises a shorter wait from the Inn. `ActiveChildMaturationMs` has no writer; children grow up within an hour on their own. Trigger it from the child itself and drop the Inn line | `client_web/src/lib/stores/tutorialDiscoveries.ts:296-309` | server grep: only a decrement |
| UX-3 | Say on Combat that monsters two regions back pay half XP but full gold, and mark "best gold/h" beside "best XP/h" | `client_web/src/routes/Combat.svelte:1013,1093`, `client_web/src/lib/ui/huntingEstimate.ts` | section 3 |
| UX-4 | Say before a level 5, 10, 15 or 20 upgrade of the Lumberjack or Mine that it changes product | `client_web/src/lib/ui/wikiData.ts:177-196` and the text `BuildingCard.svelte` is given | section 5 |
| UX-5 | On a boss verdict of "too strong for you yet", name the cheap answers: defence set pieces, armour, Ironbark, levels | `client_web/src/lib/ui/bossPrep.ts`, `huntingEstimate.ts:31` | sections 4, 8 |

Stale documentation, same effort: `STATS_REFERENCE.md:184` (attribute gate is 25
per region, not 20), `:304` (20 affix definitions, 18 live, not 15), `:410` (fusion).

## 11. Decisions for the owner

| Id | Question | Evidence | Recommendation | Cost |
|---|---|---|---|---|
| D1 | Should region 1 stop out-paying region 2 on XP? | section 3: +31-36% | Raise region 2's XP per health to region 1's 0.200, or accept it now that the gear pick exists. Do not start the penalty one region earlier: it would punish arrivals | content edit, a bot run; faster levels 24-40 |
| D2 | Should the low-region penalty cover gold? | Alpha Wolf +15-43% gold, no food | Yes, with the same 50% | one rule, one parity test, a bot run; cuts income while fusion gold is already the bottleneck, so do D3 first |
| D3 | Is the stated boss rarity the intended one? | rarity 8 costs 119M; bots win near rarity 4-6 | Keep the walls and state the level alternative (UX-1). Lowering fees would soften every wall | text only; a fee change needs a wall rescan |
| D4 | Should the walls count fused gear's extra affixes? | up to 8 affixes against 3 | Leave the walls; record the gap in the benchmark's comments. Re-tightening would hurt players at bosses 3 and 4, already the hardest | none, or a rescan of five walls |
| D5 | Lifesteal and dodge are dead past region 1 | section 8 | Rescale both, or retire them from the pool as was done for two damage ids | registry edit, wall rescan for lifesteal; existing rolls keep their numbers |
| D6 | Rare fish equal common fish | section 5 | Let a rare fish heal one step more, or stop calling it rare | one rule; food is the difficulty ceiling, so measure first |
| D7 | Workshop 6-10 and rare tools add little | section 6 | Leave until gold sinks are reviewed together | none |
| D8 | `mat_*` and Plenty | existing plan | Follow the removal plan; nothing here changes it | see the plan |

D1, D2 and D6 change income or food, so each needs a bot run before it ships.

## 12. Not verified

- Production: no player stock, market price or real gear was read.
- The effect of the skill tree, race, rebirth and several stacked bonuses on the
  boss grid. Bossbreaker alone removes up to 32% of the first-clear penalty, so
  real characters win earlier than section 4 says.
- Fused-gear figures are an even-spread estimate, not a sample of real fusions.
- Loot luck's value, material surplus by region, and arrival hours at bosses 4 and 5.
