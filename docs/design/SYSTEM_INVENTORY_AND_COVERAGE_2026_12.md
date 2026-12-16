# FolkIdle system inventory and audit coverage (2026-12)

Deliverable F of the phase-2 audit. The companion documents are:

- `FULL_GAME_DESIGN_ANALYSIS_2026_12.md` (A)
- `TECHNICAL_ARCHITECTURE_AUDIT_2026_12.md` (B)
- `RETENTION_AND_PLAYER_EXPERIENCE_2026_12.md` (C)
- `FOLKIDLE_MASTER_IMPROVEMENT_ROADMAP_2026_12.md` (D)
- `FOLKIDLE_EXECUTIVE_SUMMARY_2026_12.md` (E)
- `LINEAGE_IDENTITY_BUILDS_AND_GAPS_2026_12.md` (G, phase 3: build
  simulation, the uncovered systems, the identity cycle)

Phase 1 is `FULL_GAME_AUDIT_2026_12_09.md`. Findings from phase 1 are not
repeated here unless there is new evidence.

> **Project stage (owner, 2026-12-09) - read every finding with this.**
> FolkIdle is deliberately in development and polish: **Development
> First.** There is no marketing, no public acquisition and no Google Play
> release, by the owner's choice, until the game is finished, balanced,
> attractive and of high quality. Three problems are kept apart:
>
> - **Acquisition** (people finding the game) is **not a goal yet**. A low
>   number of players or registrations follows from having no distribution
>   or promotion. It is not evidence that the game is unattractive or fails.
> - **Activation** (the first experience of anyone who does open the game)
>   is **a goal now**. The findings on the first fight, the larder, death
>   and onboarding stand.
> - **Retention** (returning after 1, 7 and 30 days) is **not measurable
>   yet**: there is no representative sample of real players. Statements
>   about it are product hypotheses, not measured results, and the low
>   number of players is not attributed to weak gameplay.
>
> Social systems (guild, friends, market, chat) are judged on technical and
> design readiness; their low use is expected at this population, and no
> large social build is recommended to fill empty screens. Push
> notifications move to the stage before or after the public release,
> depending on closed testing. D orders the roadmap by release stage.

## How this was built

- **Source of truth: the implementation.** Branch
  `claude/audit-fixes-2026-12-09` (main `0e36c63b` plus the phase-1 fixes).
  Registries, engines, `server/GameData/*.json`, `client_web/src/routes`,
  `unlocks.ts`.
- **Production data, read-only.** All queries ran inside
  `BEGIN TRANSACTION READ ONLY ... ROLLBACK` on 2026-12-09, as aggregates
  only. Sources: `player_funnel_events`, `PlayerRecords`,
  `gold_income_daily`, `gold_spend_daily`, `diamond_daily`,
  `loot_tier_daily_counts`, `pg_stat_user_tables`, `docker stats`.
- **Bot measurements.** Lockstep runs A-V in `docs/design/PLAYER_PATH.md`.
  The overnight run `vw` was still running while this was written. It was
  not used.
- **Evidence labels.** Each finding carries one label:
  - **Code**: read in source, with the file named.
  - **Prod**: from the read-only production queries.
  - **Bots**: from a lockstep run.
  - **Doc**: from a repository document only, not re-verified.
  - **Judgement**: a design opinion.

### Scale of the thing audited

| Measure | Value | Source |
|---|---|---|
| Server C# (no migrations, no bin) | 480 files, 117,546 lines | Code |
| Classes named `*Registry` / `*Engine` / `*Rules` | 137 | Code |
| EF migrations | 145 | Code |
| REST routes (distinct `/api/v1/...` strings) | about 220 | Code |
| `ConcurrentQueue<>` on `PlayerSessionRegistry` | 46 | Code |
| Server tests (`[Fact]` + `[Theory]`) | 2,010 in 286 files | Code |
| Client: Svelte + TS (no generated code) | 160 `.svelte`, 90,248 lines | Code |
| Client unit tests | 109 files, 976 tests passing | Measured 2026-12-09 |
| Screens (`src/routes`) | 32 route files, 33 destinations in the sweep | Code |
| Accounts in production | 22 (19 at level 1-4, 3 at level 115-143) | Prod |
| People actually playing | 3 (all with 4-20 rebirths) | Prod, memory note "three real players" |

The ratio is the first finding: **about 210,000 lines of game for three
players**. Most systems below have never been used by more than three
people. "Used" in the tables below means used in production by at least
one of them.

---

## 1. System inventory

**Status values:**

- **Core**: finished, and the game does not work without it.
- **Finished**: complete, integrated, used.
- **Thin**: works, but has little to decide or little content.
- **Isolated**: works, but is weakly connected to the rest.
- **Crowd-bound**: needs more players than exist. At this development
  stage that is expected, not a defect; such a system is judged on its
  technical and design readiness.
- **Partial**: some of it is missing or hidden.
- **Dormant**: built, but switched off or unreachable.

### 1.1 Character and combat

| System | What it does | Unlock | Consumes | Produces | Depends on / feeds | Used | Decisions | Status |
|---|---|---|---|---|---|---|---|---|
| Character roster (3 slots) | Up to 3 characters, each with its own job, gear and age; a register swap in the tick | Start (a Human pair) | Food, time | Kills, gathering, crafting | Everything | Yes | Which character does which job | Core. Fragile implementation (phase 1, D7) |
| Races (6) | Human start; each region boss's first kill grants a male+female pair of a new race. Innate passives and mastery milestones | Region boss first kills | None | Passives, new breeding pool | Breeding, combat | Yes | Pick a race for a job | Finished. Races differ in passives only, not in play style (Judgement) |
| Attributes (Might / Finesse / Vigour / Fortune) | 7 points a level, **account-wide** (all characters share them), free respec, 5 milestones each | Level 2 | Level-ups | Damage, crit, HP, luck | Gear gates, combat | Yes | Placement, but free respec makes it reversible | Finished. Free respec plus account-wide means the attributes follow the current fight, not a character identity (Judgement) |
| Lineage (Warrior) | +5% base damage a level | Registration | - | - | Combat | Yes | None: one option (Tank was removed) | Vestigial. One choice is no choice (Code: `ProgressionEngine.Lineages`) |
| Combat tick | 10 Hz swings, crit, armour, block, lifesteal, auto-eat, rations | Start | Food (heals, rations) | XP, gold, drops | All income | Yes | Which monster; the advisor ranks by XP/h and gold/h | Core |
| Monsters (25 canonical, ids 91-115) | 5 regions x (4 regular + 1 boss). Every monster swings every 2,000 ms. Armour and dodge in `monsters.json` are placeholders (10 x region, 0): `MonsterDefenceCurve` overwrites them at load by rank (deeper regulars evasive, boss armoured) | Region gates | - | XP, gold, loot | Codex, quests, bosses | Yes | "Which one is safe and pays most"; deeper regulars reward accuracy | Thin. Monsters differ in HP, attack, armour and dodge only. No abilities, no damage types, no resistances (Code: `monsters.json`, `MonsterDefenceCurve.cs`) |
| Legacy monster rows (ids 1-90) | 90 named monsters in `monsters.json` outside the canon | Not reachable in normal hunting | - | - | Some readers (Nav, world boss identity) | Unclear | - | Dormant content. 90 names with no play role (Code) |
| Region boss wall + first-clear trophy | One gate per region, tuned by `BossGearBenchmark`; Transcendent trophy on the first clear | Kill the region's regulars | Food | Next region, race pair, trophy | Region gates, races | Yes | When to attempt | Finished |
| Hunting advisor / projection | Projects survival and rates per monster; refuses fights that a crit can kill | Start | - | Recommendation | Bots, Combat screen, offline | Yes | Removes most decisions (by design) | Finished. Best decision support in the game (phase 1) |
| Death | Sets the character idle, offline included, unless order 2 "step down" is on | - | - | Lost time | Automation | Yes | - | Covered by phase 1, D2 |
| Automation orders | Rules such as "fish when the larder runs dry" and "step down after death" | First order at level 1 | - | Continuity | Combat, larder | Partly | Few | Finished but opt-in (phase 1, D2) |
| Larder / auto-eat / rations | 3 food slots, eat at 50% HP (default since 1.121.0); rations in region 2+ | Start | Fish | Survival | Fishing, combat | Yes | Which fish | Finished. A chore for new players (phase 1, D1) |
| Potions + herbs | Offensive/defensive potions brewed from hand-gathered herbs | Herbalism | Herbs | Temporary stats | Combat | Partly | Small | Thin |
| Skill tree: War half | 63 nodes, situational builds, 1 keystone of 12, loadouts | Level 2 (1 point a level) | Skill points | Combat stats | Combat, bosses | Yes | **The deepest real build decision in the game** | Finished |
| Skill tree: Hearth half | 33 nodes for gathering, crafting and the workshop | Skill points | Skill points | Gathering, craft speed | Professions | Yes | Moderate | Finished |
| Codex (bestiary) | Kill counts per monster; levels give damage and luck | First kill | Kills | Small multipliers | Combat, deeds | Yes | None (passive) | Thin as a collection. No silhouettes or missing-entry view (phase 1) |
| Ascension (boss ladder) | 10 steps per region boss with handicaps | Region boss cleared | Time | Steps, rewards | Bosses | Yes | When to attempt | Finished. Production: 49 of 50 steps done by the top account (Doc). Too easy for geared characters (Bots) |
| Seasonal boss | 6 tiers; tier N = region N's boss at first-clear strength, tier 6 +35% attack +50% HP | Event calendar | Attempts (unlimited) | First clear only: 120 diamonds over 6 tiers, gold, currency, 2 titles, a pet | Events, bosses | Yes: Samhain tiers 1-5 by all 3 veterans, tier 6 by 1 (Prod) | Which tier to attempt | Finished, but six fights per event; no repeat goal (G 3.4) |

### 1.2 Items and economy

| System | What it does | Unlock | Consumes | Produces | Depends on / feeds | Used | Decisions | Status |
|---|---|---|---|---|---|---|---|---|
| Equipment (11 slots: 8 combat + Axe, Pickaxe, Rod) | Base power x3 per region tier; 206 item rows | Start | - | Stats | Everything | Yes | Mostly "wear the higher number" | Core |
| Rarity (14 tiers) | Weights 50 / 25 / 12.5 / ... / 0.0001 over Normal 100; luck multiplies every non-Normal tier equally | Start | - | Item quality | Forge, sets | Yes | None | Finished. See analysis A 4.4: **99.9% of tiers 1-8 are auto-salvaged** (Prod) |
| Affixes (20 definitions, 15 live) | Rolled per item, own rarity, locks | Start | - | Stats | Forge | Yes | Reroll targets | Finished |
| Forge: reroll, refine, fusion, splicing | Gold sinks that improve affixes and tiers; 4 Demonic to Godly, 5 Godly to Transcendent | Level 5 | Gold (the largest sink: fusion 116B in 28 days) | Better gear | Gold economy | Yes | Real (what to reroll, what to fuse) | Finished. The main late gold sink (Prod) |
| Set bonuses (5 sets, 2/4/5 pieces) | Fire, burn, thorns, damage cap | Drops | - | Combat effects | Combat | Yes | Some | Finished |
| Auto-salvage | Sells low tiers on drop | Settings | Drops | Gold (36.3B in 28 days) | Gold | Yes | A threshold | Finished. Off by default (phase 1, D8) |
| Village chest (stash) | Unbounded storage | Start | - | - | Crafting, market | Yes | - | Finished. **One account holds 14,557 item rows** (Prod: `EquipmentInstances`), so phase 1 D8 is confirmed in production |
| Loot chests (Bronze / Silver / Gold / Ancient) | Opened from many sources; gold sized in "minutes of income" | Many | - | Gold (65.2B in 28 days), items, diamonds | Expeditions, Delve, Nav, dungeon | Yes | Open now or later (none really) | Finished. **Reward gold now exceeds combat gold** (A 4.3) |
| Crafting + workshop commissions | Recipes, put a character to work, commissions | Start | Materials | Gear, potions, food | Gathering | Partly | Few | Thin. Production funnel: 2 of 16 registrants crafted (Prod) |
| Gathering (4 professions, 20 nodes) | Woodcutting, mining, fishing, herbalism (by hand) with mastery | Start | Time, tools | Materials, fish | Crafting, village, larder | Yes | Which node | Finished. The fishing-to-larder link is the only gathering output a new player needs |
| Market (escrow order book) | Player trading, serializable matching | Level 10 | Gold, items | Trades | Economy | Barely (1.0B gold in 28 days) | - | Crowd-bound |
| Cosmetic market + wardrobe | Frames, titles (28), threads from duplicates | Start | Threads, diamonds | Identity | Leaderboards, chat | Yes | Taste | Finished |
| Diamonds (premium) | Ledger by trigger; sources mail, login, Nav, Chronicle, Delve | Start | - | Inheritance (3,620 of 3,870 spent in 28 days), Hall slots | Inheritance | Yes | Few: one dominant sink | Finished, but narrow: 94% of diamond spending is Inheritance (Prod) |
| Store / IAP | Store receipts verified server-side; Stripe blocked | Start | Money | Diamonds | Diamonds | Not in production use | - | Partial (Doc: memory "Long Game L5 blocked") |
| Mail | Gifts, rewards | Start | - | Gold 5.3B, diamonds 1,290 in 28 days | Events | Yes | - | Finished |

### 1.3 Activities beside the core

| System | What it does | Unlock | Consumes | Produces | Used | Status |
|---|---|---|---|---|---|---|
| Dungeon (3 gates, 20 stages, perks, sets) | Roguelike runs with one-run perks | Doc: "open to all" since 2026-10-31; phase-1 screens showed it locked behind Shadow Lynx | Tickets | Gold dungeon 45.1B in 28 days, items, set pieces | Yes | Finished. Pays more gold than all live combat (Prod) |
| The Delve + the Deep | 8 floors of door choices; free first run a day; auto run | Level 5 or the fee | Gold stake | Diamonds, chests, tickets, Nav souls | Yes, since the daily-free change (Doc) | Finished |
| Expeditions | Send a party for 4/8/12 h; slots bought with income-hours; provisions | Not checked | Gold (74.8B in 28 days, the second largest sink) | Chests | Yes | Finished. The best gold sink built so far (Prod) |
| Nav | Descents by Circle, spirits, banes, frames, workshop, research, ladder | After Malakor (region 5 boss) | Souls, gold (research 6.0B) | Gold, diamonds, chests | Yes (2 accounts) | Finished but heavy: 4,800 px page (phase 1) |
| World boss (Chernobog, duel) | Weekly boss; duel mini-game; milestones; Sunday payout | Level 10 (Doc) | Attempts | Gold, items, glory | Yes | Finished. Best screen in the game (phase 1) |
| Great Works | 5 solo monuments × 5 stages; 3.6M of the region's log or ore each | Start | Materials (18M in all) | +1 pt yield or +15 min cap a stage (max +15 pts, +225 min); frames; 1 Hall slot | Yes: one account 25/25, one 20/25, one 2/25 (Prod) | Finite: the long material sink has ended for the top account (G 3.2) |
| Events (Samhain, Yule) | Seasonal currency, decor, event shop, music | Calendar | Event currency | Cosmetics, decor | Yes (Yule live 12-10 to 01-04) | Finished, recurring |

### 1.4 Village, bloodline and the long game

| System | What it does | Unlock | Consumes | Produces | Used | Status |
|---|---|---|---|---|---|---|
| Village (9 buildings, painted map, decor, paths) | Upgrades to 20 (Town Hall 10); builders and build queue (2,3@6 + queue on in production since 2026-12-08) | Start | Gold, wood, ore | Production, gates (Breeding Grounds, Inn) | Yes | Finished. As a gold sink it is small: Village 1.9B of 230B spent in 28 days (Prod) |
| Shrine | Town Hall 10 sink, 1B x 1.5^level plus 5,000 × level materials | Town Hall 10 | Gold | +2% damage and max HP a level, additive group | No: 0 levels on any account (Prod) | Gate and price never meet the same player (G 3.3) |
| Inn + newcomers | Villagers arrive to a population cap; recruitment | Inn | Gold (recruit 3.7B) | Breeding stock | Yes | Finished |
| Ageing | Characters age only while working: Adult 1-40 h, Senior 40-80 h (x0.95), Elder 80 h+ (x0.90) | Start | Work hours | Pressure to breed | Yes | **Identity mechanic** (A 12). Its pressure is mild: -10% at worst |
| Breeding (aptitudes, 14 traits, races) | Male + female, of any races; aptitudes Strength / Skill / Endurance / Dolya; traits; forecast | Breeding Grounds | Gold, cooldowns | Children with better aptitudes | Yes, by the 3 endgame accounts | Finished, deep |
| Hall of Ancestors + lineage registry | Keeps up to 10/14/15 ancestors through a rebirth | Bloodline | Diamonds (250 a slot) | Carry-over | Yes | Finished |
| Rebirth | Reset to level 1 with Renown 3-13%, +2 skill points, +50% re-level XP; unlimited since 2026-11-13; Legacy Shards past 20 | Any level; Renown needs level 50 | Everything except village, roster, codex, pets | Small permanent power | Yes (4, 20, 20 rebirths) | Finished. Weak marginal reward after 10 (A 4.1) |
| Inheritance (diamond store) | Levels of damage, HP, XP, luck | Diamonds | Diamonds | Permanent stats | Yes, the main diamond sink | Finished |
| Ancestral Boons, Seals, Legacy perks | Post-20-rebirth shards; chapter seals; legacy ranks | Rebirth counts, chapters | Shards | Small permanent power | Yes | Finished. Layer count is high (Judgement) |
| Book of Deeds (48 deeds) + titles (28) | Long achievements, title chips | Start | - | Seals, titles | Yes | Finished |
| Quest line (17 steps) | Onboarding to the mid game | Start, first step at level 5 | - | Gold, items | Yes | Finished (D4 and D5 in phase 1) |
| Daily missions (22) + login rewards + Chronicle pass (free, 50 levels) | Daily and seasonal checklists | Start | - | Gold, diamonds | Yes | Finished. Three daily checklists (A 5.3) |
| Personal records, life records, bloodline week board | Per-life and weekly records | Rebirth | - | Glory, titles | Yes | Finished. Only 3 people can compete |

### 1.5 Social

| System | What it does | Used in production | Status |
|---|---|---|---|
| Guild (raids, donations, buffs, guild ops) | Donations buy buffs; raid boss in `GameBalanceConfig` | 2 accounts joined a guild (Prod funnel step 10) | Crowd-bound |
| Guild Wars | Hidden UI, 4 dead handlers in `GuildOps.svelte` | No | Dormant (owner rule: 4+ guilds) |
| Chat (world, guild) | 846 messages stored | Low | Crowd-bound |
| Friends / Social | Friend list | Empty (phase 1) | Crowd-bound |
| Leaderboards (several, weekly) | World boss, Delve, bloodline, records | Yes, 3 names | Crowd-bound but harmless |
| Mentorship | Removed. Commands drained; Academy out of the valid buildings; dead XP term and stale client text remain. Successor: Hearth node Mentor | No | Retired; cleanup T11 (G 3.5) |

### 1.6 Return mechanics and platform

| System | Status | Evidence |
|---|---|---|
| Offline progression | 12 h cap (`OfflineSimulationEngine.MaxOfflineSeconds = 43200`). The per-swing simulator pays close to the online rate. **97.6% of combat gold in production is tallied as away gold** | Code; Prod (`CombatAway` 78.9B against live `Combat` 1.9B in 28 days) |
| Push notifications | Not configured in production (no FCM) | Phase 1, Doc (TASK_BOARD C5) |
| E-mail | 7 of 22 accounts have an e-mail address | Prod |
| Funnel telemetry | 12 steps including D1/D7 return, `docs/ops/funnel.sql` | Code, Prod (see C) |
| Android app (Capacitor, OTA) | Shipped | Doc |
| Anti-cheat (macro CV, integrity challenge, quarantine) | Finished, made tolerant after false bans | Doc |

---

## 2. Dependency map

```mermaid
flowchart LR
  subgraph Core
    G[Gathering] -->|fish| L[Larder]
    L --> C[Combat]
    C -->|XP| LV[Levels]
    LV -->|7 pts| AT[Attributes]
    LV -->|1 pt| ST[Skill trees]
    C -->|drops| EQ[Equipment]
    C -->|gold| GOLD((Gold))
    EQ --> C
    AT --> C
    ST --> C
  end
  GOLD --> FO[Forge: reroll / fusion]
  FO --> EQ
  G -->|wood, ore| V[Village]
  GOLD --> V
  V -->|Breeding Grounds, Inn| BR[Breeding]
  AG[Ageing] --> BR
  BR -->|aptitudes, traits| C
  C -->|region bosses| RC[Races]
  RC --> BR
  LV -->|level 50+| RB[Rebirth]
  RB -->|Renown, points| C
  BR --> HA[Hall of Ancestors] --> RB
  subgraph Side["Side loops: all pay chests or gold or diamonds"]
    DG[Dungeon] ; DV[Delve] ; EX[Expeditions] ; NV[Nav] ; WB[World boss] ; AS[Ascension]
  end
  C --> Side
  Side -->|chests| CH[Loot chests] --> GOLD
  Side -->|diamonds| DIA((Diamonds)) --> IN[Inheritance] --> C
  GOLD -.->|little| MK[Market]
  GOLD -.->|little| GU[Guild]
```

**What the map shows** (Judgement, from the map and the Prod sinks):

1. **Everything converges on two currencies.** Six side loops
   (Dungeon, Delve, Expeditions, Nav, World boss, Ascension) mostly pay chests,
   gold or diamonds. Gold already has more supply than wants; diamonds have
   one sink (Inheritance). The side loops therefore feed the same two pools
   instead of each feeding a different part of the character.
2. **Only four systems change how a fight plays.** They are equipment
   (including affixes and sets), the War tree, attributes, and potions. All
   other systems change a multiplier.
3. **Weakly connected systems:**
   - Market, guild, friends and chat need a crowd.
   - Crafting: 2 of 16 registrants crafted.
   - Potions: small and optional.
   - Great Works: finished by one account, never reached by bots. The
     Shrine: no level built anywhere (Prod, phase 3).
   - Codex: passive.
   - The 90 legacy monster rows.
   - The single lineage choice.
4. **The bloodline (ageing, breeding, races, Hall, rebirth) is the one
   system chain that is both deep and connected.** It is the game's
   differentiator; see A section 12.

---

## 3. Audit coverage matrix

| Area | Inspection | Evidence used | Needs live measurement | Needs player testing |
|---|---|---|---|---|
| Content data (monsters, items, nodes) | Fully | `server/GameData`, registries | - | - |
| XP, HP and level curves | Fully | `ProgressionEngine`, `STATS_REFERENCE` | - | Pacing feel |
| Rarity weights and drop volume | Fully | `CombatLootEngine`, Prod `loot_tier_daily_counts` | - | Excitement of a drop |
| Gold sources and sinks | Fully (28 days) | Prod ledgers | Rerun after the D3 fix | - |
| Diamond sources and sinks | Fully (28 days) | Prod `diamond_daily` | - | - |
| Combat formulas | Fully for the farm, boss farm and first-clear wall (phase 3) | `STATS_REFERENCE` sections 0 and 7, code, Sim (`BuildDiversityHarnessTests`, G 2) | Walls with potions, pets and tree; loot luck priced as loot | - |
| Skill tree balance | Fully for the 13 archetypes × 4 attribute splits in region 5 (phase 3) | Sim: `BuildSituationMatrixTests` run, `BuildDiversityHarnessTests` (G 2.4) | Regions 1-4 × keystones | - |
| Build diversity (attributes × tree × gear × situation) | Fully at the reference character (phase 3) | Sim (G 2), Prod splits of the 3 accounts (G 4) | Other races, lineage aptitudes, potions | Whether players use presets |
| Funnel and retention | Fully for what is recorded | Prod `player_funnel_events` | Cohort far below 30: no conclusion is valid | Yes |
| First 5 minutes | Fully | Phase 1 recordings | - | Real new players |
| First day and week pacing | Partially | Bots runs A-V | Run `vw` (tonight) | Yes |
| Long game (100+ h) | Partially | Prod top accounts, Doc | Weeks of data | Yes |
| Village, builders, queue | Partially | Doc and the 2026-12-08 reports | Run `vw` | - |
| Breeding, ageing, Hall | Fully for code and production use (phase 3) | `STATS_REFERENCE` 11, `BreedingGateRules`, Prod lineage aggregates (G 4) | - | Yes: the handover proposal (G 5) |
| Rebirth use | Fully (phase 3) | Prod: rebirths at level 50+ against all rebirths (G 4) | - | - |
| Materials economy | Fully for 28 days (phase 3) | Prod `material_flow_daily` (G 3.1) | A bot week for any new outlet | - |
| Dungeon, Delve, Nav, Expeditions | Partially | Prod gold and diamond flows, Doc | - | - |
| Great Works, Shrine, seasonal boss, mentorship | Fully (phase 3) | Code, Prod (G 3.2-3.5) | Yule tiers after 2026-12-10 | - |
| Guild, market, chat, friends | Partially (usage); readiness is the question at this stage | Prod usage counts | Needs a population: closed testing | Yes |
| Server architecture | Partially | Code reading of the tick, broadcast, checkpoint, queues | Tick-time histogram from production (exists, not read) | - |
| Database schema and indexes | Not inspected in depth | Table sizes only | `pg_stat_statements` | - |
| Security | Partially (phase 1 auth review only) | - | Penetration test | - |
| Client UI | Fully for 33 default states (phase 1); partially for other states | Phase 1 screenshots | - | Yes |
| Monetization | Not inspected in depth | Doc only | - | - |
| Accessibility | Partially (phase 1, `check:touch`, contrast notes) | - | Screen reader pass | Yes |

**Phase 3 (2026-12-09)** closed the build-diversity, materials, Great
Works, Shrine, seasonal boss, mentorship, breeding and rebirth-use rows above;
see G. The rows still marked partial are unchanged.

**The most important gap is not in this document, and no audit can close
it.** No conclusion about retention is statistically valid with 16
registrations in the funnel cohort. Many of those may be smoke-test guests;
see C section 2. Everything this audit says about why players leave is a
hypothesis built from code, bots and three veterans. *Project stage:* the
cohort is small because the game is not distributed (owner, 2026-12-09);
closing this gap is part of preparing closed testing, not a sign of a
failing product.
