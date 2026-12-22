# Plan: stop the 25 monster materials from being obtainable

Read-only audit of `origin/main` at `1d589e02` (worktree `IdleHra-art`), 2026-12-22. Nothing was changed, built or run. Production data was not read.

Short paths: `Server/` = `server/FolkIdle.Server/`, `Tests/` = `server/FolkIdle.Server.Tests/`.

Scope rule agreed by the owner: nothing is deleted from player inventories, nothing is converted, nobody is compensated. Only new drops stop.

## 0. Findings that change the decision

1. **Plenty rank 1 already gives the whole effect.** `quantity = ceil(quantity * (1 + pct/100))` (`Server/Engine/CombatLootEngine.cs:1833-1836`). At rank 1 (+2.5%) a 1-unit drop becomes 2, 3 becomes 4. For every one of the 25 loot rows, ranks 2 to 5 give exactly the same result as rank 1 (computed for all 25). The screen says "+12.5%"; the real effect is +100% on the 22 single-unit rows with 1 rank. Four of the five points have bought nothing.
2. **The materials are not only sellable.** They can also be donated to the guild depot, where they earn weekly contribution points that decide a gold payout, count toward a guild achievement and complete a daily mission (section 3).
3. **Stopping drops does not remove the 24 missing icons.** The items must stay in `items.json` (ids are positional and players hold stacks), so `sprites.missing.txt` stays at 24 and holders still see initials.
4. **Plenty affects monster materials and nothing else.** With the drops gone it is a node that does nothing, so both changes must ship in one release.

## 1. The 25 definitions

All have `FlatAttackPower` 0 and `FlatDefenseRating` 0. Sell price is `BaseValueGold`; the chest pays `floor(max(1, value * 0.40))` (`Server/Engine/VillageChestEngine.cs:36,53-62`). The display name is the slug without `mat_`, title-cased, by the client (`client_web/src/lib/net/content.ts:320-323`). `server/GameData` has no localization entry for them (a search for `mat_` in that folder hits only `items.json`).

The drop chance per kill is a 35% gate (`CombatLootEngine.cs:1311`) followed by a weighted pick. Each table has one row, so **the chance is 35% per kill for all 25**. The `Weight` column is irrelevant to the chance today (the comment at `ContentRegistry.cs:347-353` calling it the design rate in percent is misleading), but it does drive guild contribution points (section 3).

Line columns: CR = `Server/Engine/ContentRegistry.cs` loot row; I = `server/GameData/items.json` (BaseId line); M = `server/GameData/monsters.json` (name line). Table segments 501-525 are at `ContentRegistry.cs:603-627`.

| Item id | Slug | Display name | Region tier | Value / chest pays | Monster | Table / row | Weight | Qty | CR | I | M |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 250 | `mat_mouse_fur` | Mouse Fur | 1 | 5 / 2 | 91 Field Mouse | 501 / 22 | 25 | 1-3 | 355 | 32 | 1270 |
| 253 | `mat_rabbit_foot` | Rabbit Foot | 1 | 5 / 2 | 92 Horned Rabbit | 502 / 23 | 20 | 1 | 356 | 56 | 1284 |
| 256 | `mat_viper_venom` | Viper Venom | 1 | 5 / 2 | 93 Meadow Viper | 503 / 24 | 15 | 1 | 357 | 80 | 1298 |
| 259 | `mat_boar_tusk` | Boar Tusk | 1 | 5 / 2 | 94 Wild Boar | 504 / 25 | 20 | 1 | 358 | 104 | 1312 |
| 262 | `mat_wolf_essence` | Wolf Essence | 1 | 5 / 2 | 95 Alpha Wolf (boss) | 505 / 26 | 100 | 1 | 359 | 128 | 1326 |
| 274 | `mat_sharp_thorn` | Sharp Thorn | 2 | 20 / 8 | 96 Thorny Vine | 506 / 27 | 25 | 1 | 360 | 216 | 1340 |
| 277 | `mat_wolf_hide` | Wolf Hide | 2 | 20 / 8 | 97 Gray Direwolf | 507 / 28 | 20 | 1 | 361 | 240 | 1354 |
| 280 | `mat_magic_bark` | Magic Bark | 2 | 20 / 8 | 98 Forest Dryad | 508 / 29 | 15 | 1 | 362 | 264 | 1368 |
| 283 | `mat_bear_claw` | Bear Claw | 2 | 20 / 8 | 99 Mountain Bear | 509 / 30 | 20 | 1 | 363 | 288 | 1382 |
| 286 | `mat_lynx_eye` | Lynx Eye | 2 | 20 / 8 | 100 Shadow Lynx (boss) | 510 / 31 | 100 | 1 | 364 | 312 | 1396 |
| 298 | `mat_chitin_shell` | Chitin Shell | 3 | 80 / 32 | 101 Desert Crab | 511 / 32 | 20 | 1 | 365 | 400 | 1410 |
| 301 | `mat_basilisk_scale` | Basilisk Scale | 3 | 80 / 32 | 102 Ashen Basilisk | 512 / 33 | 15 | 1 | 366 | 424 | 1424 |
| 304 | `mat_flame_core` | Flame Core | 3 | 80 / 32 | 103 Ember Elemental | 513 / 34 | 20 | 1 | 367 | 448 | 1438 |
| 307 | `mat_lodestone` | Lodestone | 3 | 80 / 32 | 104 Sandstone Golem | 514 / 35 | 15 | 2-3 | 368 | 472 | 1452 |
| 310 | `mat_lava_heart` | Lava Heart | 3 | 80 / 32 | 105 Magma Wyrm (boss) | 515 / 36 | 100 | 1 | 369 | 496 | 1466 |
| 323 | `mat_frozen_wing` | Frozen Wing | 4 | 320 / 128 | 106 Ice Bat | 516 / 37 | 20 | 1 | 370 | 584 | 1480 |
| 326 | `mat_yeti_pelt` | Yeti Pelt | 4 | 320 / 128 | 107 Snowy Yeti | 517 / 38 | 15 | 1 | 371 | 608 | 1494 |
| 329 | `mat_spectral_ice` | Spectral Ice | 4 | 320 / 128 | 108 Glacial Wraith | 518 / 39 | 15 | 1 | 372 | 632 | 1508 |
| 332 | `mat_rime_crystal` | Rime Crystal | 4 | 320 / 128 | 109 Rock Giant | 519 / 40 | 20 | 1 | 373 | 656 | 1522 |
| 335 | `mat_eternal_ice` | Eternal Ice | 4 | 320 / 128 | 110 Frost Titan (boss) | 520 / 41 | 100 | 1 | 374 | 680 | 1536 |
| 347 | `mat_plague_flesh` | Plague Flesh | 5 | 1280 / 512 | 111 Grave Ghoul | 521 / 42 | 20 | 1 | 375 | 768 | 1550 |
| 350 | `mat_gargoyle_stone` | Gargoyle Stone | 5 | 1280 / 512 | 112 Fortress Gargoyle | 522 / 43 | 15 | 1 | 376 | 792 | 1564 |
| 353 | `mat_necrotic_core` | Necrotic Core | 5 | 1280 / 512 | 113 Dark Necromancer | 523 / 44 | 15 | 1 | 377 | 816 | 1578 |
| 356 | `mat_broken_blade` | Broken Blade | 5 | 1280 / 512 | 114 Death Knight | 524 / 45 | 20 | 1 | 378 | 840 | 1592 |
| 359 | `mat_demon_heart` | Demon Heart | 5 | 1280 / 512 | 115 Malakor (boss) | 525 / 46 | 100 | 1 | 379 | 864 | 1606 |

## 2. Every path that can grant them

| Path | Grants them? | Evidence |
|---|---|---|
| Live kill | **Yes** | `CombatLootEngine.cs:1502-1511` then `RollMaterialDrop` `:1765-1792`, written by `ApplyCommodityDeltasAsync` `:1546` |
| Offline catch-up | **Yes** | `Server/Engine/OfflineSimulationEngine.cs:917` and `:1023` call `RollMaterialsForKills` (`CombatLootEngine.cs:1858-1878`) |
| Retry outbox | **Yes, only what is already queued** | `CombatLootEngine.cs:1695-1701` stores rolled deltas; `Server/Engine/PendingGrantDrainEngine.cs:90-154` grants them later. A row pending at deploy time still pays. Negligible; leave it |
| Dev endpoint | Yes (any catalogued item) | `Server/Network/NetworkBroadcastSystem.LootChests.cs:153-157`; `/api/v1/dev/` is 404 unless `FOLKIDLE_DEV_TOOLS=1` (`NetworkBroadcastSystem.cs:2315-2318`) |
| Gathering | No | Guarded by `Tests/HardenedEngineIntegrationTests.cs:9172-9197` |
| Loot chests | No | Materials are village tier log/ore and herbs (`Server/Domain/Economy/LootChestRules.cs:144,221`); pieces are equipment (`LootChestEngine.cs:249-255`) |
| Dungeon, delve, expeditions, quests, bosses, events | No | No server source outside `ContentRegistry.cs` names a `mat_` slug or these ids (only a comment at `Server/Models/DevFixtureSeeder.cs:317`). Quest line pays region log and ore (`Server/Domain/Progression/QuestLineEngine.cs:364-365`). Bosses use the same single table as above |
| Recipes | No | No `Mat1Id`/`Mat2Id` or result in the recipe table is one of the 25 ids (`ContentRegistry.cs:645` onward, scripted check) |
| Mail | No code writer found | `MailboxInstance` has `BaseItemId` + `Quantity`, so a hand-written operator row could carry one (unverified; no such tool was found) |
| Dev fixture seeding | No | `DevFixtureSeeder.cs:317` comment only |
| Bots | No direct grant | They receive them by killing; no `mat_` in `server/FolkIdle.Bots` |

`Server/Engine/LootTableEngine.cs:27-37` is an unrelated legacy table (wood/stone).

## 3. Every consumer

**Answer to the direct question: selling is not the only consumer.** There are four: sell, bin, guild depot donation, and (for donated units) what the depot feeds.

| Consumer | Uses them? | Evidence and effect |
|---|---|---|
| Chest "Sell" (NPC) | **Yes** | `VillageChestEngine.cs:198-270`, `ValueMaterial` `:53-62`; button flow `NetworkBroadcastSystem.ChestForge.cs:543`; unit price shown `NetworkBroadcastSystem.cs:2915-2922` |
| Chest "Bin" | Yes | same method, `sell: false` |
| Guild depot donate | **Yes** | `Server/Engine/GuildContributionEngine.cs:154-260`; route `NetworkBroadcastSystem.Guild.cs:891-928`; client list keeps every stack (`client_web/src/routes/GuildOps.svelte:288-307`) |
| Weekly contribution points | **Yes** | `points = qty * (100 / dropWeight) * regionTier` (`GuildContributionEngine.cs:220-247`), weight from the first loot row with that item (`ContentRegistry.cs:814-827`). Top 3 members split half the guild treasury gold (`Server/Engine/LeaderboardCronEngine.cs:341-377`) |
| Guild achievement | Yes | Sum of `GuildDepotBalances.Quantity >= 10000` pays 100 diamonds (`Server/Engine/AchievementEngine.cs:171-184`) |
| Daily mission "Give to your guild" | Yes | `GuildContributionEngine.cs:254`, `MissionRegistry.cs:143` |
| Guild depot deposit/stock by numeric id | No | `GetMaterialString` knows only ids 1-6 (`ContentRegistry.cs:196-208`; `GuildLogisticsEngine.cs:34-39`, `GuildLogisticsDepotEngine.cs:65`) |
| Guild buffs | No | Only log/ore pairs (`GuildContributionEngine.cs` `BuffTierMaterials`) |
| Market | No | A sell order needs a `MarketEquipmentInstances` row (`MarketOrderBookEngine.cs:345-372`). A buy order naming a `mat_` slug could be posted and would never match (read from code, not exercised) |
| Auto-sell rules, bulk sell, fusion, forge | No | Equipment only |
| Crafting, commissions, Great Works, village, decorations | No | Recipe ids checked (section 2); costs use log/ore/herb slugs and gold |
| Rebirth / season reset | Deletes them with all other stacks | `SeasonalRotationEngine.cs:324` |
| Gold income ledger | Yes, indirectly | Material sales count as `ChestSale` income, an input of the gold reward scale (`GoldRewardScale.cs:47-54`), which prices chest gold and expedition provisions (`LootChestEngine.cs:313-325`). Removing drops lowers these very slightly |
| Loot preview endpoint | Shows them | `NetworkBroadcastSystem.Progress.cs:535-590`; rows come from the table, so they vanish by themselves |
| Combat screen drop table | Shows them | `client_web/src/routes/Combat.svelte:1161-1176`; header is hidden when empty |
| Wiki monster drops | Shows them | `client_web/src/lib/ui/WikiMonsterDrops.svelte`, used at `routes/Wiki.svelte:1002` |
| Session loot panel | Shows them | `client_web/src/lib/ui/SessionLoot.svelte:310-325`; the same list holds gathering drops, so it stays |
| Welcome-back card | Counts them | `OfflineSimulationEngine.cs:356`, `OfflineSummary.svelte:134` renders "Materials +N" unconditionally, so a combat-only window will now read "+0" |
| Stat audit / tests | see section 8 | |
| Bots | No use | no `mat_` in `server/FolkIdle.Bots`; `bulk-sell` there is equipment only |
| `ops/validate_content.py` | Checks only | ids and required fields of items/monsters (`:80-119`); no loot-table rule |
| Localization | None | |
| Sprite budget | Unchanged | `MISSING_ART_BUDGET = 24` (`client_web/scripts/generate-sprites.mjs:60`); list in `client_web/src/lib/ui/sprites.missing.txt`; `mat_viper_venom` has art via the alias at `:119`. `docs/art_backlog.md:87-125` lists the 24 to paint |

## 4. The "Plenty" node

| Property | Value | Evidence |
|---|---|---|
| Id | 23 (War tree). Old tree bough id 5 is a separate legacy entry used only for refunds | `Server/Engine/WarTreeRegistry.cs:129`; `SkillTreeRegistry.cs:80,207,230` |
| Definition | name Plenty, icon `plenty`, Fortune column, row 2, lane 0, kind "Fork", 5 ranks, 1 point each, `MaterialStackPct`, 25 tenths per rank, "+{0}% material stack size" | `WarTreeRegistry.cs:184` |
| Prerequisite | 10 points already in Fortune (`RowGates[2]`) | `WarTreeRegistry.cs:~86`, `BlockedReason` |
| Fork | With Rarity (id 24): one of the two only | `:184-185` |
| Dependants | **No node requires Plenty by id.** Its points count toward Fortune column totals, so toward the gates of rows 3-7 and of the Know Your Prey bridge (10 Fortune + 10 Might). Fortune's Favour (affinity) is unrelated | `PointsInColumn`, `BlockedReason`, `:191,~240` |
| Readers of the effect | One chain: `Resolve` sums it (`WarTreeRegistry.cs:545,632`) into `CombatLootDropRequest.MaterialQuantityPct` (`CombatLootEngine.cs:565`), used by `TryPickMaterialDrop` (`:1833`) for live and offline monster drops | |
| Affects anything else? | **No.** Not gathering, crafting, village or chests (every use of `MaterialStackPct` / `MaterialQuantityPct` is in that chain) | |
| Storage | table `player_skill_tree` (`Id`, `PlayerId`, `BranchId`, `Level`), one row per node | `Server/Models/PlayerSkillTreeNode.cs:20-39` |
| Also stored in | saved builds `player_build_presets.WarRanks` as `"23:5,..."` text | `BuildPreset.cs:33-34`, `FolkIdleDbContext.cs:539-542`, `BuildPresetEngine.cs:36-66` |
| Client | Drawn from `/api/v1/skilltree` (name, per-rank text, fork blurb) (`NetworkBroadcastSystem.SkillTree.cs:161-187`, `SkillsPanel.svelte`); icon `SkillIcons/plenty.webp` (`sprites.generated.ts:365`); Wiki search keyword (`wikiData.ts:918`) | |

### How respec and refund work

- `SkillTreeEngine.RespecAsync` (`Server/Engine/SkillTreeEngine.cs`, around `:243-340`): Serializable transaction, `FOR UPDATE` on the player and tree rows. It deletes every non-Hearth row and adds back the recomputed cost. It is all or nothing; there is no single-node refund.
- Cost: the free respec (`FreeRespecUsed`) first, then `PaidRespecGrants`, or gold on request: `points spent * level * 15` (`WarTreeRegistry.RespecGoldPrice`).
- One-time server refunds already exist on the load path: `ReconcileWarSwitchAsync` and `ReconcileSingleKeystoneAsync`, called before the player row is read (`Server/Domain/Shared/StateCheckpointManager.cs:859-865`). Both also set `FreeRespecUsed = false`. That is the pattern to copy.
- A data-only migration that granted everyone a free respec exists: `Server/Migrations/20261114125248_SkillTreeOuterRingFreeRespec.cs`.

## 5. Economy

Gold per kill paid directly = `BaseGoldReward * 75 / 100`, integer (`EconomyDecisions.cs:35,42`), before all per-player multipliers (`Domain/Combat/CombatGoldReward.cs:31-55`). Material gold per kill = `0.35 * average quantity * unit price`, only if the player sells. The multipliers do not apply to sales, so for an established character the material share is **smaller** than shown.

| Monster | Kill gold | Material gold, no Plenty | share | With Plenty (any rank) | share |
|---|---|---|---|---|---|
| 91 Field Mouse | 17 | 1.40 | 8.24% | 2.10 | 12.35% |
| 92 Horned Rabbit | 24 | 0.70 | 2.92% | 1.40 | 5.83% |
| 93 Meadow Viper | 33 | 0.70 | 2.12% | 1.40 | 4.24% |
| 94 Wild Boar | 43 | 0.70 | 1.63% | 1.40 | 3.26% |
| 95 Alpha Wolf (boss) | 285 | 0.70 | 0.25% | 1.40 | 0.49% |
| 96 Thorny Vine | 69 | 2.80 | 4.06% | 5.60 | 8.12% |
| 97 Gray Direwolf | 80 | 2.80 | 3.50% | 5.60 | 7.00% |
| 98 Forest Dryad | 92 | 2.80 | 3.04% | 5.60 | 6.09% |
| 99 Mountain Bear | 106 | 2.80 | 2.64% | 5.60 | 5.28% |
| 100 Shadow Lynx (boss) | 692 | 2.80 | 0.40% | 5.60 | 0.81% |
| 101 Desert Crab | 213 | 11.20 | 5.26% | 22.40 | 10.52% |
| 102 Ashen Basilisk | 246 | 11.20 | 4.55% | 22.40 | 9.11% |
| 103 Ember Elemental | 282 | 11.20 | 3.97% | 22.40 | 7.94% |
| 104 Sandstone Golem | 324 | 28.00 | 8.64% | 39.20 | 12.10% |
| 105 Magma Wyrm (boss) | 2108 | 11.20 | 0.53% | 22.40 | 1.06% |
| 106 Ice Bat | 624 | 44.80 | 7.18% | 89.60 | 14.36% |
| 107 Snowy Yeti | 714 | 44.80 | 6.27% | 89.60 | 12.55% |
| 108 Glacial Wraith | 826 | 44.80 | 5.42% | 89.60 | 10.85% |
| 109 Rock Giant | 951 | 44.80 | 4.71% | 89.60 | 9.42% |
| 110 Frost Titan (boss) | 6165 | 44.80 | 0.73% | 89.60 | 1.45% |
| 111 Grave Ghoul | 2025 | 179.20 | 8.85% | 358.40 | 17.70% |
| 112 Fortress Gargoyle | 2325 | 179.20 | 7.71% | 358.40 | 15.42% |
| 113 Dark Necromancer | 2677 | 179.20 | 6.69% | 358.40 | 13.39% |
| 114 Death Knight | 3075 | 179.20 | 5.83% | 358.40 | 11.66% |
| 115 Malakor (boss) | 19998 | 179.20 | 0.90% | 358.40 | 1.79% |

| Region | Monsters | Avg kill gold | Material share | With Plenty | Extra from Plenty |
|---|---|---|---|---|---|
| 1 | 4 regulars | 29 | 2.99% | 5.38% | 2.39% |
| 1 | boss | 285 | 0.25% | 0.49% | 0.25% |
| 2 | 4 regulars | 87 | 3.23% | 6.46% | 3.23% |
| 2 | boss | 692 | 0.40% | 0.81% | 0.40% |
| 3 | 4 regulars | 266 | 5.78% | 9.99% | 4.21% |
| 3 | boss | 2108 | 0.53% | 1.06% | 0.53% |
| 4 | 4 regulars | 779 | 5.75% | 11.51% | 5.75% |
| 4 | boss | 6165 | 0.73% | 1.45% | 0.73% |
| 5 | 4 regulars | 2526 | 7.10% | 14.19% | 7.10% |
| 5 | boss | 19998 | 0.90% | 1.79% | 0.90% |

So the change is a **gold income cut of about 3% to 7%** on regular farming (up to 14% for a Plenty holder in region 5), before multipliers. Whether to add it back into `BaseGoldReward` is an owner decision (D4).

Tests that pin kill gold (none pins material gold, so **none needs a change unless `BaseGoldReward` is changed**): `Tests/MonsterLadderTests.cs:189,216-224` (region 1 `gold == MaxHp/20`), `CombatGoldDecisionTests.cs`, `CombatGoldParityTests.cs`, `GoldSinkAffordabilityTests.cs:52,192-199`, `ProgressionRateTests.cs:478-483`, `OfflineCombatParityTests.cs:297-310`. `StatsTablesGeneratorTests.cs:103` would require regenerating `docs/architecture/STATS_TABLES.md`.

## 6. Stopping the drops, and the two options for Plenty

### 6.1 Stopping the drops (same for A and B)

- Remove the segments `{501..525}` from `_lootSegments` (`ContentRegistry.cs:603-627`). **Keep rows 22-46 in `_lootEntries`** so later tables are not re-sliced and `GetMaterialDropWeight` (which scans the raw array) keeps today's guild points for existing stacks.
- Add rows 22-46 to `UnreachableLootRows` in `Tests/ItemCatalogueIntegrityTests.cs` (`NoLootRowOrRecipeNamesAMissingItem`, `:137-183`).
- Leave `items.json`, `ItemIdLedger.txt` and `monsters.json` alone. `LootTableId` 501-525 then resolves to an empty table, as tables 1-90 already do; both roll paths check `Length > 0` (`CombatLootEngine.cs:1506,1862`).
- No migration, no packet change, no client change required. Rollback is a revert of the code.

### Option A: remove Plenty and refund the points

Design:
1. Delete the `Add(Plenty, ...)` line; give Rarity `fork: -1`. Keep the constant 23 reserved and never reuse it.
2. Add `ReconcilePlentyRemovalAsync(db, playerId)`, beside the other two reconcilers: if a `player_skill_tree` row with `BranchId == 23` exists, add `min(Level,5)` to `AvailableSkillPoints`, delete the row, set `FreeRespecUsed = false`. Call it at `StateCheckpointManager.cs:859-865`, before the player row is read. Idempotent.
3. **It must ship in the same build as step 1.** Without it, `RespecAsync` deletes an unknown row and refunds nothing (cost is computed only for known nodes).
4. Saved builds and bound loadouts need no work: `DecodeWarRanks` drops unknown ids (`BuildPresetEngine.cs:53-66`).
5. Remove `MaterialStackPct`, `MaterialStackTenthsPct`, `MaterialQuantityPct` and its parameters; update tests and docs.

Migration: none (schema or data).

Rollback: redeploy the old code. Nodes reappear; refunded points stay free and can be spent again. Nobody loses anything. A preset saved after the change no longer contains `23`.

Risks:
- Rarity stops being a choice: the Fortune fork disappears.
- A player can end up holding deeper Fortune nodes below their row gate (up to 5 points missing). The server does not re-check gates on load. Harmless, but the free respec is the way out.
- A preset that only just met a gate thanks to Plenty will be refused when applied ("This build no longer fits", `SkillTreeEngine.cs`, `EquipPresetTreeOnceAsync`).
- Do not use `Hidden: true` instead of deleting: `BlockedReason` refuses hidden nodes, so every preset containing 23 would fail to apply.

### Option B: keep the node, give it an existing effect

Design: change only the `Add(Plenty, ...)` line (effect, per-rank value, text). Id, ranks, cost, fork, stored rows and saved builds stay valid. No refund needed.

Candidates that already have a reader (5 ranks):

| Effect | Reader | Per rank / total | Against neighbours | Verdict |
|---|---|---|---|---|
| `GoldPct` | `Domain/Combat/CombatGoldReward.cs:80` (live, offline, projection, stat sheet all go through `PerKill`/`FactorsFor`) | 1.5% / 7.5% | Golden Touch 10% (5 pts), Bounty 30% (20 pts), Trophy Hunter 20% on bosses | **Best fit.** Replaces the lost sales with gold |
| `LootLuckPct` | `CombatLootEngine.cs:403` | 1.5% / 7.5% | Scavenger 7.5%, Treasure Sense 25% | Works, but overlaps Rarity as "better drops" and duplicates Scavenger |
| `XpPct` | `SimulationEngine.CombatMath.cs:437` | 1% / 5% | Quick Study 5%, Lore of the Hunt 20% | Works; off theme for a fork named Plenty |
| `TrophyGoldPct` | `CombatGoldReward.cs:45` | boss only | Trophy Hunter already 20% | Too narrow |
| `RarityElevationPct` | `CombatLootEngine.cs:407` | - | That is the other fork side | No |

No existing War effect raises gathering quantity, so a "more materials" replacement would need a new reader.

Size check for `GoldPct`: today the fork's extra value is +2.4% to +7.1% of kill gold before multipliers. The tree multiplier is one additive sum (Golden Touch + Plenty + Bounty), so +7.5% on a Fortune build adds somewhat less than 7.5% of final gold. **1.5% per rank is a starting proposal from this arithmetic, not a measured balance number.** 2% per rank (10%) equals Golden Touch and is generous.

Also to do: remove the dead material plumbing (or keep it inert); update the `war:plenty` entry in `Tests/StatAuditTests.cs:146` and the assertions in section 8; regenerate `STATS_TABLES.md`. Optional data-only migration giving a free respec to holders only:
`UPDATE "PlayerRecords" SET "FreeRespecUsed" = false WHERE "Id" IN (SELECT "PlayerId" FROM player_skill_tree WHERE "BranchId" = 23 AND "Level" > 0);`

Migration: none required. Rollback: revert code; ranks are untouched.

Risks: a gold source gets bigger (check `GoldSinkAffordabilityTests`; whether it includes tree gold is unverified, `TopGoldPerKill` appears to use stats only); a player who chose Plenty over Rarity gets an effect they did not pick (the free respec covers this); the name and icon (a basket of ore, herbs and fish, `docs/design/SKILL_TREE_ART.md:97`) fit gold only loosely.

### Recommendation

**Option B with `GoldPct` at 1.5% per rank.** It keeps the Fortune fork, needs no refund code and no migration, rolls back cleanly, cannot break saved builds, and returns most of the lost gold to exactly the players who invested in materials. Also fix the per-rank problem it replaces: gold is a multiplier, so all five ranks do something.

## 7. Owner-run queries (read-only, aggregated, not executed here)

Table names: `"PlayerRecords"`, `"CommodityRecords"` (`FolkIdleDbContext.cs:12,30`), `player_skill_tree` (`PlayerSkillTreeNode.cs:19`), `player_build_presets` (`FolkIdleDbContext.cs:539`). "Active" = last logout or last password sign-in within 30 days (`PlayerRecord.cs:70,177`, epoch seconds). Test accounts (`IsTest`, `:213`) are excluded. A player online right now with an old sign-in may be counted as inactive.

```sql
BEGIN READ ONLY;

-- 1. Accounts per Plenty rank, split by activity in the last 30 days.
SELECT t."Level" AS plenty_rank,
       CASE WHEN GREATEST(p."LastLogoutTimestamp", p."LastLoginTimestamp")
                 >= EXTRACT(EPOCH FROM now() - INTERVAL '30 days')
            THEN 'active_30d' ELSE 'inactive' END AS activity,
       COUNT(DISTINCT p."Id") AS accounts
FROM player_skill_tree t
JOIN "PlayerRecords" p ON p."Id" = t."PlayerId"
WHERE t."BranchId" = 23 AND t."Level" > 0 AND NOT p."IsTest"
GROUP BY 1, 2
ORDER BY 1, 2;

-- 2. Accounts holding any of the 25 materials, stacks and units.
WITH mats("ItemId") AS (
  SELECT unnest(ARRAY[
    'mat_mouse_fur','mat_rabbit_foot','mat_viper_venom','mat_boar_tusk','mat_wolf_essence',
    'mat_sharp_thorn','mat_wolf_hide','mat_magic_bark','mat_bear_claw','mat_lynx_eye',
    'mat_chitin_shell','mat_basilisk_scale','mat_flame_core','mat_lodestone','mat_lava_heart',
    'mat_frozen_wing','mat_yeti_pelt','mat_spectral_ice','mat_rime_crystal','mat_eternal_ice',
    'mat_plague_flesh','mat_gargoyle_stone','mat_necrotic_core','mat_broken_blade','mat_demon_heart'])
)
SELECT CASE WHEN GREATEST(p."LastLogoutTimestamp", p."LastLoginTimestamp")
                 >= EXTRACT(EPOCH FROM now() - INTERVAL '30 days')
            THEN 'active_30d' ELSE 'inactive' END AS activity,
       COUNT(DISTINCT c."PlayerId") AS accounts,
       COUNT(*)                     AS stacks,
       SUM(c."Quantity")            AS units
FROM "CommodityRecords" c
JOIN mats m ON m."ItemId" = c."ItemId"
JOIN "PlayerRecords" p ON p."Id" = c."PlayerId"
WHERE c."Quantity" > 0 AND NOT p."IsTest"
GROUP BY 1
ORDER BY 1;

ROLLBACK;
```

Optional, only for option A: saved builds that include Plenty.
`SELECT COUNT(*) AS builds, COUNT(DISTINCT "PlayerId") AS accounts FROM player_build_presets WHERE ',' || "WarRanks" LIKE '%,23:%';`

## 8. Test plan and order

Test outcomes below come from reading the tests; none was run.

### Existing tests to change

| Test | Why |
|---|---|
| `Tests/HardenedEngineIntegrationTests.cs:9144-9156` | asserts tables 501-525 are non-empty; invert |
| same file, `Test_CombatLootEngine_IndependentRollsCanGrantMaterialsAndEquipmentTogether` (about `:9672-9710`) | expects `mat_lodestone` > 0 |
| same file, feed test (about `:12348-12415`) | should still pass (0 == 0 for materials) but no longer proves the material feed; repoint or drop that half |
| same file `:6852-6859` | only if the Plenty field goes |
| `Tests/OfflineLootParityTests.cs` (`:72-99,157-180,258,285-297`) | material mean becomes 0, so the material assertions pass trivially; replace with "no material row on either side". Plenty setup at `:99` |
| `Tests/ItemCatalogueIntegrityTests.cs:137-183` | add rows 22-46 to the unreachable set |
| `Tests/SkillNodeEffectTests.cs:104-140` | reads the source for the Plenty assignment; delete or repoint |
| `Tests/StatAuditTests.cs:146` | `war:plenty` entry |
| `client_web/scripts/exercise.mjs` "loot panel fills from the server feed" (about `:815-830`) | with monster materials gone a combat row needs equipment or a chest, so this gets flakier; keep the region 1 fallback in mind and consider a longer window |
| `client_web/tests/itemNames.test.ts:36` | unaffected (the item still exists) |

### New tests

1. No reachable monster loot table contains an item whose slug starts with `mat_`.
2. All 25 items still resolve, and `ValueMaterial` still pays for each (existing stacks stay sellable).
3. Kill batches on monsters 91-115, live and offline, write no `mat_` rows; gold and equipment unchanged.
4. A: reconciler refunds ranks 1-5 once, twice is a no-op, preset containing 23 still decodes. B: all five ranks change `CombatGoldReward.PerKill`, live equals offline; a stored rank keeps working.

### Manual checks

Register a new account (not the fixture), kill the Field Mouse, confirm no Mouse Fur and no empty "Materials" header. Seed a stack and sell and donate it. Open the skill tree and read the node text. `npm run check:sprites` still reports 24.

### Staged order

1. Owner runs section 7 queries and answers section 9.
2. Stop the drops, with test updates (one commit).
3. Plenty (A or B), with test updates (second commit, **same release**).
4. Docs: `STATS_TABLES.md` (generated), `STATS_REFERENCE.md:825`, `docs/architecture/offline_parity.md:26`, `docs/art_backlog.md:81-125` (drop or downgrade the 24 entries), `docs/design/SKILL_TREE_REWORK.md:232`.
5. Full server suite, `npm run exercise`, the new-account check.
6. Deploy. No migration unless D3 or D4 asks for one.

## 9. Decisions the owner must make

| # | Decision | Recommendation |
|---|---|---|
| D1 | Plenty: A (remove and refund) or B (new effect) | B |
| D2 | If B: which effect and how strong | `GoldPct`, 1.5% per rank (7.5%); confirm by measurement if precision matters |
| D3 | Free respec for Plenty holders | Yes, holders only (B needs a one-line data migration; A does it in the reconciler) |
| D4 | Add the lost 3-7% material gold back into kill gold (`BaseGoldReward`) | No for now; it moves several pinned gold tests and the ladder. Revisit with data |
| D5 | The 24 missing icons stay for existing holders: accept initials, or give all 24 one shared placeholder image (would lower the budget) | Accept or share one image; do not paint 24 |
| D6 | Guild donation of old stacks keeps earning points at today's weights | Keep (no code change); it drains the stacks |
| D7 | Should the welcome-back card hide "Materials" when 0 | Yes, a small client change |

## Unverified

- No test, build or game session was run; test impacts are from reading code.
- How many players hold materials or have Plenty (production not read).
- Whether any mail row or manual operator action has ever carried a `mat_` item.
- Whether all 25 monsters have at least one equipment drop (if not, their preview would read "No drop data").
- Whether `GoldSinkAffordabilityTests` moves with a tree gold bonus.
- A `mat_` market buy order: inferred from code that it can be posted and never matched.
