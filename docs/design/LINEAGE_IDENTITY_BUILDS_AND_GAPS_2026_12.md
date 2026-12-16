# FolkIdle - lineage identity, build diversity and the uncovered systems (2026-12, phase 3)

Deliverable G. It closes the gaps phase 2 admitted (F section 3) and
re-checks phase 2 as one whole. It was written on 2026-12-09, on branch
`claude/audit-fixes-2026-12-09`, with no gameplay, economy or schema change.

| Section | Content |
|---|---|
| 1 | Consistency review of documents A-F, and what changed |
| 2 | Build diversity: a simulation with the live tick's own code |
| 3 | The uncovered systems: materials, Great Works, Shrine, seasonal boss, mentorship |
| 4 | Lineage in production: what three veterans actually did |
| 5 | The identity "an idle RPG about a family, not a hero", worked out as a cycle |
| 6 | Target experience per phase: 5 minutes, 1 hour, 1 day, 1 week, endgame |
| 7 | Retention proposals split by evidence |
| 8 | The roadmap re-checked against impact, risk and dependencies |
| 9 | Three directions for the long-term identity |
| 10 | Confirmed, and still to measure |

Evidence labels as in F: **Code**, **Prod** (read-only production
aggregates, 2026-12-09), **Sim** (new in this phase: the live combat tick run
by `CombatSimulator`), **Bots**, **Doc**, **Judgement**.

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

---

## 1. Consistency review of A-F

All six documents were read again as one argument. Findings, and the fix
applied in each case:

| # | Finding | Where | Fix |
|---|---|---|---|
| 1 | C section 6 put telemetry (R4) first. D and E put G1 + R8 first and R4 second. | C 6, D top 10, E | One order now: **R4(a) plus two funnel steps ship in the same release as G1 + R8** (section 8). Without that, G1's effect cannot be measured, and the cohort is already polluted by test accounts. The rest of R4 follows. C, D and E are aligned. |
| 2 | A 4.2 said "no single degenerate build was found" without a simulation. | A 4.2 | Replaced with the result of section 2: one attribute answer per situation, with Vigour only at walls. |
| 3 | G5 (attribute presets) was justified by a model. | A G5, D P1 | Now backed by Sim and Prod. Re-scoped to **situational** presets (farm, wall, dungeon), because the simulation shows the right split changes by situation, not by player taste. |
| 4 | The identity (A 12, E) and the dynasty proposal (G7) sat in P2, while P1 items such as the Home card (U2) and the return screen (R2) need to know what they are showing. | D | The **direction decision** becomes owner decision 0. G7's design spec moves to P1; the build stays in P2. |
| 5 | A 2.5 says the 1,000-hour layer is missing. Section 4 shows it is worse: two accounts already hold aptitude 50 (the absolute cap) and 20 rebirths. The "two to three years" design horizon (`LONG_GAME_SPEC.md`) lasted about three months. | A 2.5, E | A, D and E updated: the lineage needs a horizontal layer before anything vertical is added. |
| 6 | Mentorship appeared in F as a live system to inspect. It was removed earlier; dead remnants and a stale reference remain. | F, `STATS_REFERENCE` 13.5 | Section 3.5. The reference is corrected; the remnant cleanup is a new quick win (T11). |
| 7 | G9 said "income-sized Shrine prices" on judgement. | A G9 | Prod: **no account has built a Shrine level**. Evidence upgraded. |
| 8 | B, T2 (swing kernel) and G3 (monster traits) were consistent. Section 2 adds a reason: with food, no build dies in any farm fight, so survival stats have no farm value until monsters differ. | D | No order change; the reason is added to G3. |

No other contradiction was found. The P0 items (the income fix, G1, R8,
test-account flag, uptime check, the stale XP invariant) are all still
supported by their evidence.

---

## 2. Build diversity

### 2.1 Method

- **Harness:** `server/FolkIdle.Server.Tests/BuildDiversityHarnessTests.cs`.
  It runs only when `FOLKIDLE_BUILD_HARNESS=1`, asserts nothing, and writes
  its tables to `FOLKIDLE_BUILD_HARNESS_OUT`. A full pass is about 65-90 s.
  Without the variable its four tests report **skipped**, never passed
  (`BuildHarnessFactAttribute`), so an ordinary CI run cannot be mistaken
  for a measurement. The run of record and its exact parameters are in
  Appendix A.
- **The engine:** `CombatSimulator.Run`, which ticks the real
  `RunCombatTick` and skips only quiet ticks. It is exact, not a model
  (`CombatSimulatorTests` holds that).
- **The character:** `OfflineCombatParityTests.Character` at the reference
  level of the region (20, 60, 100), with the region's **required** gear
  quality and affix rarity (`BossGearBenchmark.ReferenceLoadout`). The
  attribute budget is the same total the existing matrix uses: 175 plus 7 a
  level. Only its split changes.
- **What is held constant:** no potions, pets, lineage aptitudes, Shrine,
  inheritance or Renown. Auto-eat at 50%, 20,000 fish of the region's tier.
  2-3 seeds per row.
- **The tree:** the 13 archetypes of `BuildSituationMatrixTests` (115
  points, today's players' budget), one keystone each.
- **Not measured:** the value of loot luck as loot, the gathering
  aptitudes, the world boss beyond the existing matrix, and builds of
  races other than the slot-1 effect included in `Character()` (Human).

### 2.1a Limits of the simulation (read before using any number below)

- **Walls are measured without potions, pets, the tree or lineage
  aptitudes.** The first-clear wall rows (2.3) say which splits win
  *without help*; a real attempt usually has some of it. The wall results
  need a second pass with those included before any balance decision.
- **One reference character per region** (level 20 / 60 / 100, the
  region's required gear quality and affix rarity, Human slot-1 race). Other
  races, other levels inside a region and better affix rarity are not
  covered.
- **2-3 seeds per row**, 1-2 hours each. Seeded and exact (rerun
  identical), but small: the boss-farm and wall columns are counts of a few
  dozen kills, so differences under about 10% are not meaningful.
- **Loot luck is reported, not priced.** Fortune's value as loot needs its
  own measurement.
- **The tree × split table is region 5 only.** Regions 1-4 × keystones are
  not covered.
- These are the limits of a measurement at today's code. They are not
  balance findings by themselves; every proposal that uses them still needs
  the owner's decision and a dedicated measurement.

### 2.2 Attribute splits

XP per hour on a rank-3 regular, no tree. Hit chance in brackets where it is
below the 95% cap. Deaths were 0% in every row: with food, nothing dies.

| Split (Might / Finesse / Vigour / Fortune) | Region 1, level 20 | Region 3, level 60 | Region 5, level 100 |
|---|---:|---:|---:|
| Human growth (29/29/29/14) | 104,183 | 257,919 | 1,404,933 |
| All Might | **237,428** (84%) | 272,344 (47%) | 568,533 (32%) |
| 70 / 30 / 0 / 0 | 220,743 | **545,842** | **2,011,733** |
| 55 / 25 / 20 / 0 | 202,883 | 441,405 | 1,776,667 |
| 40 / 30 / 30 / 0 | 154,160 | 324,851 | 1,650,933 |
| 30 / 70 / 0 / 0 | 127,997 | 342,161 | 1,831,333 |
| All Finesse | 18,173 | 113,092 | 1,437,733 |
| 40 / 0 / 60 / 0 | 121,103 (84%) | 124,632 (47%) | 399,067 (32%) |
| All Vigour | 10,262 | 30,581 | 256,933 |
| 30 / 20 / 0 / 50 | 109,823 | 253,880 | 1,295,600 |
| All Fortune | 10,418 | 33,466 | 278,800 |

Loot luck in region 5: 0% for the offence splits, 21.4% for Human growth,
33.0% for the Fortune 50 split, 43.4% for all Fortune.

**Region-boss farm** (boss already beaten, 2 seeds × 2 h), region 5: 70/30
kills 20.5 an hour, Human growth 14.5, 40/0/60/0 5.0.

### 2.3 Survival: where Vigour is worth anything

No tree, required gear, 1 hour.

| Region | Split | First-clear wall: kills/h, deaths | Farm with **no food**: deaths |
|---|---|---|---|
| 2 | Human growth | 37.0, 0% | 100% |
| 2 | 70 / 30 / 0 / 0 | 0, **100%** | 100% |
| 2 | 55 / 25 / 20 / 0 | **67.5**, 0% | 100% |
| 3 | Human growth | 9.5, 50% | 100% |
| 3 | 70 / 30 / 0 / 0 | 0, **100%** | 100% |
| 3 | 40 / 30 / 30 / 0 | **26.0**, 0% | 100% |
| 3 | 40 / 0 / 60 / 0 | 8.5, 0% | 100% |
| 5 | every split below 60% Vigour | 0, **100%** | 100% |
| 5 | 40 / 0 / 60 / 0 | **4.0**, 0% | 100% |

### 2.4 Tree archetype × attribute split (region 5)

Grind XP per hour on the rank-2 regular, and boss kills per hour (farm).
Deaths were 0% in every row. Selected rows; the full table is in the
harness output.

| Tree | Human growth: XP/h, boss/h | 70 / 30: XP/h, boss/h | 40 / 0 / 60 / 0: XP/h, boss/h |
|---|---|---|---|
| No tree | 1.39M, 14.5 | 1.99M, 20.5 | 0.42M, 5.0 |
| Generalist | 1.74M, 17.0 | 2.50M, 24.5 | 0.50M, 5.8 |
| Hunter + Sage | **2.44M**, 14.0 | **3.53M**, 19.8 | 0.68M, 5.0 |
| Hunter + Midas | 2.11M (gold **505k/h**), 14.0 | 3.04M (gold 730k/h), 19.8 | 0.59M, 5.0 |
| Bossbreaker + Juggernaut | 2.02M, **23.8** | 2.84M, **34.0** | 0.60M, 7.8 |
| Titan-slayer + Haemorrhage | 2.26M, 23.0 | 3.15M, 32.5 | 0.57M, 6.8 |
| Warden + Bastion | 1.19M, 11.5 | 1.71M, 16.8 | 0.34M, 4.0 |
| Warden + Living Fortress | 1.16M, 11.0 | 1.71M, 16.5 | 0.41M, 4.5 |

The existing matrix adds the dungeon: Warden + Living Fortress reaches stage
5.00, the next best 4.71, the offence lanes 4.00-4.24.

### 2.5 Gear quality against the split

XP per hour, rank-2 regular, no tree. The quality shift is in quality tiers
from the region's required tier; affix rarity is held.

| Region | Quality shift | Human growth | 55 / 25 / 20 / 0 | All Might |
|---|---:|---:|---:|---:|
| 3 | −3 | 229k | 404k | 268k |
| 3 | 0 | 258k | 441k | 286k |
| 3 | +2 | 278k | 470k | 286k |
| 5 | −3 | 1.15M | 1.49M | 0.55M |
| 5 | 0 | 1.39M | 1.76M | 0.59M |
| 5 | +2 | 1.50M | 1.88M | 0.60M |

### 2.6 What the numbers say

**Dominant.**
- For farming, **Might about 70% with Finesse about 30%** wins from region
  3 on, by 43% over the Human split in region 5. In region 1, pure Might
  wins, because accuracy is not yet needed. The analytic model's optimum
  (Finesse 7% / 26% / 29% by region, A 4.1) agrees.
- With the tree, **Hunter + Sage** (XP), **Hunter + Midas** (gold),
  **Bossbreaker + Juggernaut** (boss farm) and **Warden + Living
  Fortress** (dungeon) each win their own column. `BuildSituationMatrixTests`
  pins exactly that, and it holds.
- Split and tree multiply. The best farm combination (Hunter + Sage at
  70/30) earns 2.5 times the XP of a Human split with no tree. The worst
  sensible one (Warden + Bastion at 40/0/60) earns a tenth of the best.

**Weak.**
- **Vigour in any farm.** With food, nothing dies, so every Vigour point is
  pure loss: 40/0/60 earns 20% of 70/30 in region 5.
- **Pure Might past region 2.** Hit chance falls to 47% in region 3 and 32%
  in region 5. Better gear does nothing for it: the region 3 rows are
  identical for quality 0 and +2.
- **Warden in a farm.** It is below no tree at all (1.19M against 1.39M).
  It is worth about 0.5-1 dungeon stage.
- **Fortune.** 50% Fortune costs 36% of the best XP for +12 points of loot
  luck. Whether that is worth it cannot be said until a luck point is
  priced as loot (not measured).

**Unused, in practice.**
- All Vigour, all Fortune, all Finesse below region 5, and Vigour-heavy
  farming. No production account uses any of them (section 4).
- Within a lane, the keystones are close: the three Titan-slayer keystones
  are within 5%, the Bossbreaker ones within 10%. Hunter's three are a real
  choice of currency (Midas +14% gold, Sage +16% XP). Warden's three are a
  real choice of purpose (Vampire for grind, Living Fortress for the
  dungeon).

**Do truly different styles exist?** Partly.
- **Yes, as situations.** Farm, boss farm, first-clear wall and dungeon
  each have a different best answer, and the wall is the only place where
  Vigour decides anything. At region 3, only splits with at least 30%
  Vigour beat the wall; at region 5, only 60% Vigour does.
- **No, as identities.** Attribute respec is free and unlimited, and the
  tree has loadouts. So the best play is to switch per situation, and a
  "tank" or "glass cannon" is not a character, it is a setting. The race
  does not change the attribute growth any more (`RaceAttributeGrowth`:
  "Race no longer decides the split"), so it does not create a style
  either.
- **Survival has no farm value** until monsters differ. That is the
  strongest argument for G3 (monster traits) found in this phase.

**Theoretical against practical.**

| Space | Theoretical | Practical |
|---|---|---|
| Attribute splits | Any split, free respec | One answer per situation. Real players do not switch (section 4). |
| Tree | 115 points, 13 keystones, loadouts | Four lanes, each pinned to its situation. Generalist is never best. |
| Gear quality | Up to Transcendent | Required quality for the region; +2 is a veteran luxury, worth +8% XP. The split is the bigger lever: Human to 55/25/20 is +27%. |
| Shrine | 250 levels, +500% | 0 levels built anywhere (section 3.3). |
| Aptitudes | 0-50 | 50 reached by two accounts (section 4). |
| Great Works | 25 stages | One account complete, one at 20 of 25 (section 3.2). |

**The real trap.** It is not a degenerate build. It is that the right split
**changes by situation**, the change is large (×2 at the wall, ×0.2 in the
farm), and nothing in the game says so. A player who builds for the farm
dies at the next wall, and one who builds for the wall farms at a fifth of
the speed. G5, rescoped to situational presets, answers this without any
balance change.

---

## 3. The uncovered systems

### 3.1 Materials and their economy

**Implementation (Code).**
- Two material namespaces: the item and the commodity tables, joined by
  `InventoryAndStashSystem.TryConsumeUnifiedAsync`, which draws from the
  inventory and the Village Chest together.
- Every gain and spend goes to `material_flow_daily` through
  `MaterialLedger` (directions: gathered, spent, lost to the warehouse cap,
  sold, discarded). Crafting, building upgrades, the larder, Great Works and
  guild donations all record "spent".
- Sinks: crafting, building upgrades, Great Works, the Shrine (5,000 ×
  level materials), the larder (fish), guild donations and logistics.

**What production shows (Prod, 28 days, all accounts).**

| Item | Gathered | Spent | Spent share |
|---|---:|---:|---:|
| `ebon_log` (region 5 common) | 23.4M | 13.9M | 60% |
| `darksteel_ore` (region 5 common) | 23.3M | 12.7M | 55% |
| `void_ray` (fish) | 15.8M | 0.8M | **5%** |
| `golden_ebon_log` | 4.1M | 2.1M | 51% |
| `astralite_ore` | 4.0M | 1.8M | 46% |
| `spectral_lanternfish` | 2.5M | 0.02M | **1%** |
| `mugwort` (herb) | 1.6M | 0.23M | 14% |
| `yarrow` (herb) | 1.2M | 0.09M | 7% |

- In total: 87.5M gathered, 32.8M spent (37%), 2.5M lost to a full
  warehouse (acacia and sulfur, one account's away production).
- **No material was sold or discarded** in 28 days (directions 4 and 5 have
  no rows).

**Why the current form is insufficient.**
1. **Fish and herbs have no outlet.** 95-99% of the top fish is never used.
   That matches section 2: with food, nothing dies, so a veteran's larder is
   never a constraint and fishing produces a number.
2. **The log and ore sink is a single finite project.** About half of the
   region-5 materials go into Great Works and buildings. Both end (3.2), and
   no other sink is sized for veteran income.
3. **Nothing converts materials to anything chosen.** No sale happens and
   no recipe needs bulk fish or herbs. G6 (each side loop pays one thing
   only it pays) is the answer that already exists in A; this data makes it
   concrete: fish and herbs need a signature use.

### 3.2 Great Works

**Implementation (Code, `GreatWorksRegistry`, `GreatWorksEngine`).**
- Five solo monuments, one per region, five stages each. A stage eats the
  region's own common log or ore: 50k, 150k, 400k, 1M, 2M (3.6M a monument,
  18M for all five). The Hearth node Patron adds up to 15% progress per unit.
- Pays: regions 1, 3 and 5 give +1 percentage point of gathering yield a
  stage; regions 2, 4 and 5 give +15 minutes of offline cap a stage. In
  total at most +15 points of yield and +225 minutes of cap. Completing a
  monument pays a bound frame; The Ebon Crown pays one Hall of Ancestors slot.
- Read on both the live and the offline path by the same helpers, and
  capped by construction (`PowerCeilingTests`).

**What production shows (Prod).** One account has all 25 stages. One has
20 of 25. One has 2.

**Why the current form is insufficient.**
1. **It is a finite checklist, and the top account has finished it.** It
   was designed as "the long material sink" (task 84). For one of three
   veterans it is over; for the second it ends within weeks at the measured
   flow.
2. **The reward is invisible after it is paid.** +15 points of yield and
   +3.75 h of cap are good, but they are numbers in a stat sheet. Only the
   frames and the Hall slot are visible.
3. **It is not the family's.** A monument has no link to the lineage, the
   village map or a generation. In the family identity (section 5), a Great
   Work is the obvious place where a household leaves a mark: built by a
   named generation, shown on the village map, remembered in the family
   chronicle.

### 3.3 The Shrine

**Implementation (Code, `VillageManagementEngine`).**
- Building 11, needs Town Hall 10. +2% damage and max health a level, for
  every character, in the additive damage group. Maximum 250 levels.
- Cost per level: 1B × 1.5^level gold, plus 5,000 × (level + 1) materials.
- Cumulative gold: level 5 = 13B (+10%), level 10 = 113B (+20%), level 15 =
  874B (+30%), level 20 = 6.6T (+40%).

**What production shows (Prod).**
- **No account has built a Shrine level.** One account has Town Hall 10 and
  holds about 0.03B gold (it spent 230B over its life). The two accounts
  that hold 11-18B are at Town Hall 6 and 8, so the Shrine is locked for
  them.
- The bot week (run C, 2026-11-22) never reached it either.

**Why the current form is insufficient.**
1. **The gate and the price never meet the same player.** The player who
   reaches the gate spends everything elsewhere; the players with gold
   cannot reach the gate.
2. **The curve is exponential against a linear payoff.** Levels past 15 are
   out of reach for any income in the game, so "250 levels" is a
   theoretical number.
3. **It is another additive percentage** in a group that already sums
   inheritance, guild and Renown (A 4.2), so each level is worth less than
   its label.
4. G9 (give gold a destination) applies directly. In the family identity,
   the Shrine is the ancestors' shrine: its natural payoff is the lineage
   (for example, each level remembers one ancestor), not another 2%. That
   is a direction question for the owner, not a tuning proposal.

### 3.4 The seasonal boss

**Implementation (Code, `SeasonalBossRegistry`, `SeasonalBossEngine`).**
- One boss per event (The Cailleach for Samhain, a Yule boss now), six
  tiers. Tier N is region N's boss at its **first-clear** strength; tier 6
  adds +35% attack and +50% health (measured, `SeasonalBossTests`).
- Unlimited attempts. Only a first clear pays: diamonds 10/15/20/20/25/30
  (120 in total), gold, event currency, two titles and a pet, by mail. A
  repeat win is an ordinary kill.

**What production shows (Prod).** Samhain: all three veterans cleared tiers
1-5, one cleared tier 6. Yule starts 2026-12-10 with the same ladder.

**Why the current form is insufficient.**
1. **It is six fights per event.** After the first clear, nothing invites a
   second attempt. For a veteran with region-5 gear, tiers 1-5 are likely
   one attempt each.
2. **The same ladder repeats.** Yule keeps Samhain's strengths, so a player
   who cleared Samhain's tier 5 has nothing new until tier 6.
3. **Section 2 says what would make it interesting.** The wall is the only
   fight where builds differ. A seasonal boss with one folklore trait (the
   G3 mechanics) and a record (fastest clear, or clear with no food) would
   turn six fights into a week of build decisions. That reuses the event
   engine and the trait work.

### 3.5 Mentorship

**Implementation (Code).** Mentorship was **removed** as a feature:

- `MentorshipTickCoordinator.HandleRetiredMentorship` drains the three old
  commands.
- The Mentorship Academy (building 4) is out of `IsValidBuildingId`.
- What remains is dead code:
  - `SimulationEngine.CombatMath` still adds `CachedMentorCount × 5%` XP
    below level 50, but the checkpoint loads that count as 0 and nothing
    writes it.
  - `AcademyLevel` is still loaded and gates a contract count that cannot
    exist.
  - `client_web/src/lib/ui/slots.ts` line 291 still says a character "may be
    lent out as an Academy mentor".
  - `STATS_REFERENCE.md` 13.5 still described +5% per mentor (corrected in
    this phase).
- **The successor is the Hearth node Mentor:** +5/10/15% XP while a child
  works in one of your slots (`HearthTreeRegistry`).

**Why it matters.** It does not matter for players today. It matters for
the identity: teaching between generations is exactly what a family game
should have. The Hearth node is a small, passive version of it. Section 5
proposes the active version (elders teach children). The dead remnants are a
cleanup task (T11, XS), not a design question.

---

## 4. Lineage in production

Read-only aggregates for the three accounts above level 50 (A, B, C as in A
2.5).

| | A (level 143) | B (level 115) | C (level 123) |
|---|---|---|---|
| Rebirths | 4 | 20 | 20 |
| Of which at level 50+ (Renown) | 4 | **1** | **1** |
| Lineage members | 41 | 36 | 114 |
| Deepest generation | 15 | 18 | **26** |
| Mean aptitude (Str / End / Skill / Fort) | 23 / 21 / 22 / 21 | 25 / 24 / 19 / 25 | **35 / 38 / 38 / 37** |
| Highest Strength | 26 | **50** | **50** |
| Epic mutations | 1 | 2 | 10 |
| Members with a trait | 30 | 30 | 92 |
| Attribute split (Might / Finesse / Vigour / Fortune) | 50 / 30 / 10 / 10 | 38 / 31 / 31 / 0 | 31 / 26 / 20 / 24 |
| Great Works / Shrine | see 3.2 / 3.3 | | |
| Last login | 2026-12-09 | 2026-11-22 | 2026-12-09 |

What this says:

1. **The lineage is the most played long-term system.** 114 members and 26
   generations on one account is not a side feature. It is the spine, and
   players already treat it as one.
2. **Rebirth is used as a ratchet, not a ceremony.** B and C took 19 of 20
   rebirths below level 50. Those pay nothing except the bloodline ceiling
   (`20 + 30 × rebirths / 20`), so the optimal play is to rebirth quickly
   20 times to open aptitude 50, and then stop. That is what both did. B
   stopped logging in five days later (A 2.5).
3. **The vertical lineage is exhausted for the top player.** The aptitude
   cap of 50 was designed to be "an asymptote almost nobody reaches" over two
   to three years (`LONG_GAME_SPEC.md`). Account C averages 37 and holds 50
   about three months after the system shipped.
4. **The attribute splits differ, and two of three cost themselves farm
   speed.** B and C carry 20-31% Vigour; by section 2 that is 15-25% slower
   in region 5 farming but needed at the walls. None of the three keeps two
   splits. Free respec exists; the knowledge does not.

---

## 5. The identity: an idle RPG about a family, not a hero

### 5.1 The pillars, and how they feed one another

The owner's three pillars:

1. **Lineage and inheritance**: the family is the unit of progress.
2. **Discovery and growing stronger**: the world is fought open, piece by
   piece.
3. **One's own world and community**: the village is the family's home,
   and the valley is where households meet.

They support one another only if every link carries something real:

```mermaid
flowchart LR
  B[Region boss beaten] -->|unlocks| R[A new race: new blood]
  R -->|marriage into the village| C[Children with new aptitudes and traits]
  C -->|work and fight in the slots| W[The world: regions, walls, bosses]
  W -->|materials, deeds| V[The village: the family home]
  V -->|Inn: who arrives; Grounds: selection; Shrine: the ancestors| C
  C -->|age, retire, are remembered| H[Hall of Ancestors and chronicle]
  H -->|the heir is chosen; rebirth hands over| C
```

Today, the first link exists (`RaceUnlockRegistry`: each region boss unlocks
a race), and so do the village-to-children links (the Inn rolls villagers,
the Grounds select aptitudes). The weak links are:

- **Race to play.** A race differs only by an innate passive and a mastery
  track (`STATS_REFERENCE` 13.1-13.2). Since 2026-09-06, it does not affect
  attributes. So new blood barely changes how a character plays.
- **Age to anything but loss.** Senior is ×0.95, Elder ×0.90. Ageing only
  takes away.
- **Rebirth to the family.** Rebirth is a solo reset with a ceiling ratchet
  (section 4). Nothing about it is a handover between generations.
- **Deeds to memory.** Great Works, walls and records are not attached to
  the generation that did them.

### 5.2 The cycle, concretely

This is a design proposal for the owner's direction decision. Every number
below is a starting point to be measured, not a tuning decision.

**One generation (about 1-3 weeks of play):**

1. **The heir comes of age.** Rebirth is reframed as **the handover**: the
   player picks the heir from the Hall of Ancestors. Mechanically it is
   today's rebirth (level 1, gear lost unless kept, village kept).
2. **The heir's blood decides the opening.** The heir's race and traits set
   the generation's style: a Draugr heir with Iron Blood suits the walls, a
   Vila heir with Hawk Eye suits the farm. This is where race becomes a
   build axis again; the cheapest form is to let race pick the **default
   attribute preset** and add one race-specific trait to its trait pool,
   rather than to restore fixed growth.
3. **The generation fights the world open.** Regions, walls and bosses as
   today. A boss beaten unlocks a race: new blood for the next generation.
4. **Elders teach instead of only fading.** A Senior or Elder can be set to
   **teach** in the village (the old Academy idea, done as a role): the
   children working in slots gain XP or a skill aptitude from the teacher.
   Age stays a combat loss and becomes a family gain. This replaces the dead
   mentorship remnants with the version that fits the identity.
5. **Marriage chooses the next blood.** The Inn brings villagers; the
   Grounds select aptitudes; the trait odds come from both parents. The
   player's choice is the pair, which is the best decision in the current
   design (`LONG_GAME_SPEC.md`: "the strategy discovers itself").
   Today both parents must be of the same race (`BreedingGateRules`), so a
   new race starts a new line rather than mixing into the old one. Whether
   mixed-race children should exist is an owner question; it would make
   race unlocks far more valuable, and it needs a rule for which race the
   child takes.
6. **The family leaves a mark.** A Great Work stage, a wall, a seasonal boss
   tier or a record is **signed by the generation** that did it and written
   into a family chronicle. The Shrine of the ancestors shows them.
7. **The handover.** At rebirth, the generation's head retires to the Hall
   with its deeds. The ceiling and the Renown come from the generation's
   real achievements (for example, rebirths taken at level 50 or higher,
   or walls beaten), so a quick reset is not the optimum. Changing what
   raises the ceiling is a balance change and needs the owner and a
   measurement; it must not take anything from accounts that already have
   it.

**Across generations (hundreds of hours):** the vertical aptitude climb ends
at 50, so the long game has to be **horizontal**:

- **Blood collection:** every trait and every race, each
  with a silhouette until found (R7's collection screens).
- **Heirlooms:** one item per generation can be passed down and grows with
  each generation that carries it (G7).
- **Family records:** deepest Delve, fastest wall, seasonal tiers, Nav
  depth, all per generation and per household.
- **The valley** (P3): households visit, gift and, later, marry between
  each other once a population exists.

### 5.3 Why it would keep players for a long time

- **Every generation is different.** Race, traits and the presets they
  suggest change how the next weeks play. That is variety the content does
  not have to supply.
- **Loss becomes legacy.** Ageing and rebirth stop being losses and become
  the moments the game is about.
- **Goals are personal and horizontal.** "Find Blood of Kings in a Vila
  line" is a goal no other player shares, and it does not raise the power
  ceiling that the 2026-11-13 review and section 4 show is already reached.
- **It fits an idle game's rhythm.** Generations take days and weeks, and
  most of the work happens away. Each check-in brings news from the family.
- **It already exists in parts.** The data, the breeding rules, the Hall,
  the traits, the race unlocks and the village are all built. The proposal
  mostly connects and presents them, which is the cheapest kind of depth.

### 5.4 What FolkIdle offers after 100, 500 and 1,000 hours

| Hours | Today (A 2.5, section 4) | With the family identity |
|---|---|---|
| 100 | The game's best stretch: regions 4-5, the first rebirths, breeding for aptitudes. | The same, plus the first handover as a ceremony, the first teaching elder, and the first heir of a new race with its own style. |
| 500 | Multipliers: the next 1% of Renown, the next Boon. Two accounts already hold aptitude 50 and 20 rebirths; one of them left. | A curated bloodline: trait and race collections, an heirloom with a history, the chronicle of 15-25 generations, Great Works signed by named ancestors. |
| 1,000 | Nothing designed for it. | A house with a legend: family records, rare crosses, and, with a population, the valley and marriage between households. |

---

## 6. Target experience per phase

| Phase | Target experience | Biggest obstacles today (evidence) |
|---|---|---|
| **First 5 minutes** | "My folk hero fights, I see a level-up and a drop, and I understand that my family will grow." | First instruction is a chore (larder). Three screens before the first swing. No level-up in 5 minutes. "Skip tutorial" leads to death in 18 s. 9 of 10 guests in the cohort never killed (Prod, Phase 1). |
| **First hour** | "I make my first real choices (tree, attributes, which monster) and see them pay off." | 28 screens visible at once (badge "49"). Attributes are a hidden calculation (section 2). No staged moment for the first rare drop or level 10 (A 2.2). |
| **First day** | "I come back to news from my household; the first boss falls and opens a new race." | The idle persona reaches level 5-6 in a day: death stops the character, the larder empties, the cap is 12 h (Bots). The return is silent (R2). The race unlock is not a reveal (A 2.4). |
| **First week** | "I meet the walls, learn that each wall needs its own build, and hold my first child." | The wall needs Vigour and the farm does not (section 2), and nothing says so. Days 4-7 are the Renown wall. Breeding needs the Breeding Grounds and two adults of the same race (`BreedingGateRules`); the old level-50 gate was removed because it never worked. Shrine never reached (Bots). |
| **Endgame** | "I curate a bloodline across generations and leave marks in my world." | Vertical lineage exhausted (aptitude 50, rebirth 20: Prod). Great Works finished. Shrine unbuilt. Seasonal boss is six fights. Rebirth used as a ratchet. |

---

## 7. Retention proposals by evidence

| Proposal | From real data | Hypothesis | Instrument first | Can be tested by experiment |
|---|---|---|---|---|
| **G1** first minute plays itself | 9 of 10 cohort guests never killed (Prod, n tiny, test accounts mixed in). Death in 18 s without food (Phase 1). | Auto-start and a seeded larder raise first-kill rate. | Funnel steps "first fight started" and "first death"; test-account flag (R4a). | Yes: first-kill rate before and after the release, new accounts only. A/B is not possible at this population. |
| **R8** away time never stops | Every idle and casual bot starved on its first nights (Bots). Death sets the character idle (Code). | New players return to a live character more often. | Away-window outcome on return (died / stopped / ran). | Yes: bot runs (`vw` tonight) and day-2 return of new accounts. |
| **R4** telemetry | 66 of 82 registrants' history deleted; cohort of 16 (Prod). | - | It is the instrument. | - |
| **R2** return screen | Return is silent today (Code). | A summary of what the household did raises day-2 and day-7 return. | Session start, time since last session, return screen viewed. | Weakly: before and after, at this population. |
| **R1** push for real events | No out-of-game channel exists (Code). | Opt-in real-event push raises return. | Push sent, opened, session within 1 h. | Yes, by opt-in share and open rate. |
| **R3 + U2** one daily card | Four checklists (Code). | One card reduces friction. | Card viewed, items done. | Weakly. |
| **R5** weekly Omen | None. | A different shape each week keeps veterans. | Weekly activity mix per account. | Yes, with the three veterans as their own control (weeks with and without). |
| **R6** hide crowd-bound screens | Market and guild usage counts are near zero (Prod). | Empty screens hurt the first impression. | Screen views (R4e). | Weakly. |
| **R7** collections with silhouettes | None. | Silhouettes create goals. | Collection screen views and completions. | Yes, with the veterans. |
| **G5** situational presets | The best split changes by situation, ×0.2 to ×2 (Sim). Real players keep one split (Prod). | Players use presets and die less at walls. | Preset use, wall attempts and wall deaths. | Yes: bots with and without presets; wall deaths per attempt. |
| **G7 / section 5** the family identity | The lineage is the most played long-term system: 114 members, 26 generations (Prod). Rebirth used as a ratchet; one account left after it (Prod). | A handover ceremony and horizontal goals extend the veteran lifetime. | Generations per week, trait discoveries, rebirth level. | Only by player testing and long observation. |

*Project stage (owner, 2026-12-09):* every "hypothesis" column above is a
product hypothesis to be tested in **closed testing**; none of the low
player numbers is attributed to the gameplay. G1 and R8 are verified during
development by bots, recordings and a newly registered account in
`exercise.mjs`, because the dev fixture cannot show a new player's path.
R1 is deferred to the stage before or after the public release.

**What is confirmed and drives the order:** the first-kill cliff (with the
caveat of test accounts), the first-night starvation (Bots), the silent
return (Code), and the lineage's central place for veterans (Prod).
**What is a hypothesis:** that any proposal raises return. At this
population, no proposal can be proven by statistics; each release must be
judged on recorded paths of individual players, which is why R4 ships with
G1.

---

## 8. The roadmap re-checked

The order in D was re-checked against three criteria: the impact on
players, the technical risk, and the dependencies. Changes:

| Change | Reason |
|---|---|
| **R4(a) and two funnel steps join G1 + R8 in one release** (P0). | G1's effect is otherwise unmeasurable, and C and D disagreed on the order. Both are XS. *Amended by the project stage (owner, 2026-12-09):* without distribution there are no newcomers to measure, so G1 and R8 are verified by bots and a newly registered account now; the test-account flag still ships early as data hygiene, and the funnel steps move to closed-testing preparation. |
| **Owner decision 0: the long-term direction** (section 9) comes before P1 UX work. | U2 (Home), R2 (return screen) and U4 (Bloodline screen) show different things depending on the direction. Building them first and re-doing them later costs more. |
| **G7: the design spec moves to P1** (S); the build stays in P2. | The spec is cheap and unblocks the UX items. The build depends on art and the owner's decision. |
| **G5 rescoped to situational presets** and kept in P1. | Sim plus Prod. No balance change: each preset is a split the player could already set. Walls get easier only for players who did not optimise, which is the purpose. |
| **New: T11, mentorship remnant cleanup** (XS, P2). | Dead XP term, dead Academy gate, stale client text. No player effect; it removes a false lead. |
| **New: G11, race as a build axis** (S-M, P2, Owner). | Section 2 and 5: race creates no style today. Cheapest form: race picks the default preset and adds one race trait to the trait pool. |
| **New: G12, rebirth as the handover** (M, P2, Owner, balance). | Section 4: rebirth is a ratchet. The ceiling and Renown should come from achievement. Must not take anything from existing accounts. Needs measurement first. |
| **G9 evidence upgraded** (Prod: no Shrine level anywhere). | The direction (ancestors' shrine) is an owner question; the price is an economy question. |
| **G3 gains a reason** (Sim: survival has no farm value). | No order change; it stays after T2. |
| **Seasonal boss with a trait and a record** joins the folklore event line (P3). | Section 3.4. It reuses G3 and the event engine. |
| **Fish and herb outlets** join G6 (P2). | Section 3.1: 95-99% of top fish unused. |

What was **not** moved, and why:

- **The income fix (D3)** stays first: it is done, tested and small.
- **T2 (swing kernel)** stays in P2: it has no direct player effect, the
  parity tests protect today's code, and nothing in P0-P1 needs it.
- **Social features** stay in P3: the population is three active players.
  *Project stage:* they move to "after release" in D's roadmap by release
  stage; until then only their readiness is judged.

---

## 9. Three directions for the long-term identity

| | **A. The family (lineage and inheritance)** | **B. The climb (discovery and growing stronger)** | **C. The home (one's own world and community)** |
|---|---|---|---|
| In one line | An idle RPG about a family, not a hero. | A classic idle ARPG: monsters with traits, builds, a bestiary, the gear chase. | A village and valley game: build the home, meet other households. |
| What carries 1,000 h | Generations, blood collections, heirlooms, family records. | New regions, Ascension tiers, records, fusion tiers. | The village, the valley, trade and marriage between households. |
| Uses what exists | Breeding, traits, ageing, Hall, race unlocks, village, rebirth: all built. | Combat, tree, gear, Ascension, Nav, dungeon: all built. | The painted village (2026-12-07), builders, Great Works, guild, market. |
| Biggest advantage | Unique in the genre; it is what veterans already play (section 4); it adds depth without raising the power ceiling. | Easy to explain; the genre audience exists; G3 makes every pillar matter per fight. | The strongest recent art investment; social bonds retain best when a population exists. |
| Biggest disadvantage | Complex for newcomers; must be staged so that the first hour stays simple. Needs family-tree art. Ceiling changes need care. | Crowded genre (many mature idle RPGs); content-hungry for a very small team; the problem today is sameness, not quantity. | Needs a population, which comes only with distribution after the release (three active players during development, by choice). It cannot be validated before then. Server scale work (T10). |
| Risk | Medium (design), low (technical). | Medium (content cost). | High (depends on growth). |

**Recommendation: A as the spine, B as what feeds it, C as where it lives.**

- The family is the identity and the reason to stay for 1,000 hours.
- The climb is the activity of each generation: G3 and the walls give it
  decisions, and each boss opens new blood.
- The home is the stage: the village is the family's house first, and the
  valley joins when there is a population to meet.

This is the owner's three-pillar model with one order of priority. It
recommends against making B or C the spine: B competes in a crowded genre
on content volume, and C depends on players the game does not yet have.

---

## 10. Confirmed, and still to measure

**Confirmed (Code, Prod or Sim):**

- With food, no build dies in any farm fight; without food, every build
  dies within the hour (Sim). The larder is the difficulty ceiling.
- The best attribute split changes by situation; Vigour matters only at
  first-clear walls (Sim).
- Tree lanes win their own situations, as pinned by the existing test (Sim).
- The split is a larger lever than five quality tiers of gear at the
  reference point (Sim).
- The lineage is the veterans' main long-term system, and its vertical
  climb is exhausted for two of three accounts (Prod).
- Rebirth is used as a ceiling ratchet (Prod).
- No Shrine level exists; Great Works are complete for one account (Prod).
- 95-99% of top-tier fish is never spent (Prod).
- Mentorship is removed; its remnants are dead code (Code).

**Still to measure:**

- Why new players leave (needs R4 and real newcomers, i.e. closed
  testing; today's numbers reflect no distribution, not the product).
- G1 and R8 effects (run `vw` tonight; then real accounts).
- The value of loot luck as loot, to price Fortune.
- Wall outcomes with potions, pets and tree included (the harness held
  them out).
- Whether situational presets lower wall deaths (bots).
- Whether a handover ceremony and horizontal goals extend veteran lifetime
  (player testing and months of observation).
- The economy effect of fish and herb outlets and of an ancestors' Shrine
  (a bot week each, before any decision).

---

## Appendix A - the run of record

| Parameter | Value |
|---|---|
| Date | 2026-12-10, 00:02-00:03 CET |
| Code | branch `claude/audit-fixes-2026-12-09`, HEAD `7bcaff28` plus the uncommitted harness (no gameplay change since) |
| Command | `FOLKIDLE_BUILD_HARNESS=1 FOLKIDLE_BUILD_HARNESS_OUT=<file> dotnet test server/FolkIdle.Server.Tests/FolkIdle.Server.Tests.csproj --filter "FullyQualifiedName~BuildDiversityHarnessTests"` |
| Result | 4 of 4 tests ran (0 skipped), 64 s |
| Reproducibility | Identical, row for row, to the first run of 2026-12-09 (seeded `Random(1..3)`) |
| Character | `OfflineCombatParityTests.Character(region, geared: false, monster, food: 20,000)`, level `BossGearBenchmark.ReferenceLevelForRegion` (20 / 60 / 100), slot-1 race Human |
| Attribute budget | 175 + 7 × (level − 1), split by the row's weights, Fortune takes the rounding remainder |
| Gear | `BossGearBenchmark.BuildEquippedTotals(ReferenceLoadout(level, region, RequiredQualityTierFor(region) + shift, RequiredAffixRarityFor(region)))`; shift 0 unless the row says otherwise |
| Tree | none, or `BuildSituationMatrixTests.Archetypes()` (115 points, one keystone); `WarTreeRegistry.TestValueScale = 1` |
| Food and eating | 20,000 raw fish of the monster's tier, auto-eat at 50%; table D's "no food" column sets the count to 0 |
| Monsters | rank r regular = `FirstCanonicalMonsterId + (region − 1) × 5 + r`; the region boss from `RaceUnlockRegistry`; "boss farm" marks the boss beaten, "wall" does not |
| Duration and seeds | regulars 1 h × 3 seeds; boss farm 2 h × 2 seeds; wall 1 h × 2 seeds; tree table 1 h / 2 h × 2 seeds |
| Not included | potions, pets, lineage aptitudes and traits, Shrine, inheritance, Renown, guild buffs, codex multipliers (held at 1) |

The raw output follows, unedited. It was printed on a Czech-locale machine,
so decimals use a comma and percentages a space ("14,5", "0 %").

```text
### Survival: first-clear wall (2 seeds x 1 h, food 20k) and rank-2 grind with NO food (3 seeds x 1 h), no tree, required gear
| region | split | wall kills/h | wall deaths | no-food xp/h | no-food deaths |
|---|---|---:|---:|---:|---:|
| 2 | Human growth 29/29/29/14 | 37,0 | 0 % | 2553 | 100 % |
| 2 | Might 70 / Fin 30 | 0,0 | 100 % | 3377 | 100 % |
| 2 | Might 55 / Fin 25 / Vig 20 | 67,5 | 0 % | 3871 | 100 % |
| 2 | Might 40 / Fin 30 / Vig 30 | 51,5 | 0 % | 3706 | 100 % |
| 2 | Finesse 70 / Might 30 | 0,0 | 100 % | 1400 | 100 % |
| 2 | Vigour 60 / Might 40 | 25,5 | 0 % | 2882 | 100 % |
| 2 | Fortune 50 / Might 30 / Fin 20 | 0,0 | 100 % | 1071 | 100 % |
| 3 | Human growth 29/29/29/14 | 9,5 | 50 % | 3765 | 100 % |
| 3 | Might 70 / Fin 30 | 0,0 | 100 % | 6777 | 100 % |
| 3 | Might 55 / Fin 25 / Vig 20 | 0,0 | 100 % | 6024 | 100 % |
| 3 | Might 40 / Fin 30 / Vig 30 | 26,0 | 0 % | 4518 | 100 % |
| 3 | Finesse 70 / Might 30 | 0,0 | 100 % | 3514 | 100 % |
| 3 | Vigour 60 / Might 40 | 8,5 | 0 % | 2510 | 100 % |
| 3 | Fortune 50 / Might 30 / Fin 20 | 0,0 | 100 % | 2008 | 100 % |
| 5 | Human growth 29/29/29/14 | 0,0 | 100 % | 42840 | 100 % |
| 5 | Might 70 / Fin 30 | 0,0 | 100 % | 52360 | 100 % |
| 5 | Might 55 / Fin 25 / Vig 20 | 0,0 | 100 % | 54740 | 100 % |
| 5 | Might 40 / Fin 30 / Vig 30 | 0,0 | 100 % | 52360 | 100 % |
| 5 | Finesse 70 / Might 30 | 0,0 | 100 % | 47600 | 100 % |
| 5 | Vigour 60 / Might 40 | 4,0 | 0 % | 11900 | 100 % |
| 5 | Fortune 50 / Might 30 / Fin 20 | 0,0 | 100 % | 30940 | 100 % |

### Gear quality shift against split (region 3 and 5, rank-2 regular, no tree, 3 seeds)
| region | quality shift | Human growth xp/h | Might 55/Fin 25/Vig 20 xp/h | All Might xp/h | All Might deaths |
|---|---:|---:|---:|---:|---:|
| 3 | -3 | 229414 | 404110 | 267566 | 0 % |
| 3 | -1 | 253008 | 440254 | 285638 | 0 % |
| 3 | 0 | 257526 | 441258 | 285638 | 0 % |
| 3 | +2 | 277606 | 469872 | 285638 | 0 % |
| 5 | -3 | 1147160 | 1489880 | 547400 | 0 % |
| 5 | -1 | 1337560 | 1699320 | 575960 | 0 % |
| 5 | 0 | 1389920 | 1761200 | 585480 | 0 % |
| 5 | +2 | 1499400 | 1880200 | 604520 | 0 % |

### Region 5, required gear: tree archetype x attribute split, per hour (grind rank 2: 2 seeds; boss farm: 2 seeds x 2 h)
| tree | split | grind xp/h | grind gold/h | grind deaths | boss kills/h | boss deaths |
|---|---|---:|---:|---:|---:|---:|
| No tree | Human growth 29/29/29/14 | 1392300 | 261008 | 0 % | 14,5 | 0 % |
| No tree | Might 70 / Fin 30 | 1992060 | 373442 | 0 % | 20,5 | 0 % |
| No tree | Might 55 / Fin 25 / Vig 20 | 1763580 | 330610 | 0 % | 18,0 | 0 % |
| No tree | Vigour 60 / Might 40 | 421260 | 78972 | 0 % | 5,0 | 0 % |
| Generalist | Human growth 29/29/29/14 | 1742898 | 348864 | 0 % | 17,0 | 0 % |
| Generalist | Might 70 / Fin 30 | 2500360 | 500480 | 0 % | 24,5 | 0 % |
| Generalist | Might 55 / Fin 25 / Vig 20 | 2220908 | 444544 | 0 % | 21,5 | 0 % |
| Generalist | Vigour 60 / Might 40 | 500072 | 100096 | 0 % | 5,8 | 0 % |
| Hunter + Midas | Human growth 29/29/29/14 | 2106300 | 505394 | 0 % | 14,0 | 0 % |
| Hunter + Midas | Might 70 / Fin 30 | 3043425 | 730252 | 0 % | 19,8 | 0 % |
| Hunter + Midas | Might 55 / Fin 25 / Vig 20 | 2677500 | 642450 | 0 % | 17,2 | 0 % |
| Hunter + Midas | Vigour 60 / Might 40 | 589050 | 141339 | 0 % | 5,0 | 0 % |
| Hunter + Sage | Human growth 29/29/29/14 | 2443308 | 442146 | 0 % | 14,0 | 0 % |
| Hunter + Sage | Might 70 / Fin 30 | 3530373 | 638864 | 0 % | 19,8 | 0 % |
| Hunter + Sage | Might 55 / Fin 25 / Vig 20 | 3105900 | 562050 | 0 % | 17,2 | 0 % |
| Hunter + Sage | Vigour 60 / Might 40 | 683298 | 123651 | 0 % | 5,0 | 0 % |
| Hunter + Golden Fleece | Human growth 29/29/29/14 | 2329425 | 488984 | 0 % | 15,0 | 0 % |
| Hunter + Golden Fleece | Might 70 / Fin 30 | 3364725 | 706310 | 0 % | 21,5 | 0 % |
| Hunter + Golden Fleece | Might 55 / Fin 25 / Vig 20 | 2954175 | 620128 | 0 % | 19,0 | 0 % |
| Hunter + Golden Fleece | Vigour 60 / Might 40 | 669375 | 140512 | 0 % | 5,5 | 0 % |
| Bossbreaker + Juggernaut | Human growth 29/29/29/14 | 2024535 | 386976 | 0 % | 23,8 | 0 % |
| Bossbreaker + Juggernaut | Might 70 / Fin 30 | 2840175 | 542880 | 0 % | 34,0 | 0 % |
| Bossbreaker + Juggernaut | Might 55 / Fin 25 / Vig 20 | 2512462 | 480240 | 0 % | 29,8 | 0 % |
| Bossbreaker + Juggernaut | Vigour 60 / Might 40 | 597165 | 114144 | 0 % | 7,8 | 0 % |
| Bossbreaker + Colossus | Human growth 29/29/29/14 | 2104642 | 402288 | 0 % | 23,8 | 0 % |
| Bossbreaker + Colossus | Might 70 / Fin 30 | 2993108 | 572112 | 0 % | 34,0 | 0 % |
| Bossbreaker + Colossus | Might 55 / Fin 25 / Vig 20 | 2658112 | 508080 | 0 % | 29,8 | 0 % |
| Bossbreaker + Colossus | Vigour 60 / Might 40 | 604448 | 115536 | 0 % | 7,8 | 0 % |
| Bossbreaker + Ruin | Human growth 29/29/29/14 | 1915298 | 366096 | 0 % | 21,5 | 0 % |
| Bossbreaker + Ruin | Might 70 / Fin 30 | 2723655 | 520608 | 0 % | 31,0 | 0 % |
| Bossbreaker + Ruin | Might 55 / Fin 25 / Vig 20 | 2425072 | 463536 | 0 % | 27,2 | 0 % |
| Bossbreaker + Ruin | Vigour 60 / Might 40 | 575318 | 109968 | 0 % | 7,5 | 0 % |
| Titan-slayer + Haemorrhage | Human growth 29/29/29/14 | 2257043 | 427245 | 0 % | 23,0 | 0 % |
| Titan-slayer + Haemorrhage | Might 70 / Fin 30 | 3151207 | 596505 | 0 % | 32,5 | 0 % |
| Titan-slayer + Haemorrhage | Might 55 / Fin 25 / Vig 20 | 2776235 | 525525 | 0 % | 28,2 | 0 % |
| Titan-slayer + Haemorrhage | Vigour 60 / Might 40 | 569669 | 107835 | 0 % | 6,8 | 0 % |
| Titan-slayer + Flurry | Human growth 29/29/29/14 | 2163300 | 409500 | 0 % | 21,8 | 0 % |
| Titan-slayer + Flurry | Might 70 / Fin 30 | 3050253 | 577395 | 0 % | 30,8 | 0 % |
| Titan-slayer + Flurry | Might 55 / Fin 25 / Vig 20 | 2668070 | 505050 | 0 % | 26,8 | 0 % |
| Titan-slayer + Flurry | Vigour 60 / Might 40 | 548036 | 103740 | 0 % | 6,5 | 0 % |
| Titan-slayer + Perfect Sequence | Human growth 29/29/29/14 | 2242621 | 424515 | 0 % | 23,0 | 0 % |
| Titan-slayer + Perfect Sequence | Might 70 / Fin 30 | 3180051 | 601965 | 0 % | 32,5 | 0 % |
| Titan-slayer + Perfect Sequence | Might 55 / Fin 25 / Vig 20 | 2833923 | 536445 | 0 % | 28,5 | 0 % |
| Titan-slayer + Perfect Sequence | Vigour 60 / Might 40 | 612935 | 116025 | 0 % | 7,0 | 0 % |
| Warden + Bastion | Human growth 29/29/29/14 | 1189815 | 225225 | 0 % | 11,5 | 0 % |
| Warden + Bastion | Might 70 / Fin 30 | 1709007 | 323505 | 0 % | 16,8 | 0 % |
| Warden + Bastion | Might 55 / Fin 25 / Vig 20 | 1499888 | 283920 | 0 % | 14,8 | 0 % |
| Warden + Bastion | Vigour 60 / Might 40 | 338917 | 64155 | 0 % | 4,0 | 0 % |
| Warden + Vampire | Human growth 29/29/29/14 | 1456622 | 275730 | 0 % | 14,5 | 0 % |
| Warden + Vampire | Might 70 / Fin 30 | 2105612 | 398580 | 0 % | 20,8 | 0 % |
| Warden + Vampire | Might 55 / Fin 25 / Vig 20 | 1860438 | 352170 | 0 % | 18,2 | 0 % |
| Warden + Vampire | Vigour 60 / Might 40 | 425449 | 80535 | 0 % | 5,0 | 0 % |
| Warden + Living Fortress | Human growth 29/29/29/14 | 1160971 | 219765 | 0 % | 11,0 | 0 % |
| Warden + Living Fortress | Might 70 / Fin 30 | 1709007 | 323505 | 0 % | 16,5 | 0 % |
| Warden + Living Fortress | Might 55 / Fin 25 / Vig 20 | 1535943 | 290745 | 0 % | 14,5 | 0 % |
| Warden + Living Fortress | Vigour 60 / Might 40 | 411027 | 77805 | 0 % | 4,5 | 0 % |

### Region 1 (level 20), required gear, no tree, per hour, 3 seeds
| split | rank-0 xp/h | rank-0 deaths | rank-3 xp/h | rank-3 hit % | rank-3 deaths | boss kills/h | boss deaths | loot luck % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Human growth 29/29/29/14 | 87234 | 0 % | 104183 | 95 | 0 % | 73,8 | 0 % | 16,0 |
| All Might | 211823 | 0 % | 237428 | 84 | 0 % | 224,8 | 0 % | 0,0 |
| Might 70 / Fin 30 | 227757 | 0 % | 220743 | 95 | 0 % | 183,0 | 0 % | 0,0 |
| Might 55 / Fin 25 / Vig 20 | 126139 | 0 % | 202883 | 95 | 0 % | 142,5 | 0 % | 0,0 |
| Might 40 / Fin 30 / Vig 30 | 127193 | 0 % | 154160 | 95 | 0 % | 108,8 | 0 % | 1,2 |
| Finesse 70 / Might 30 | 102176 | 0 % | 127997 | 95 | 0 % | 90,2 | 0 % | 0,0 |
| All Finesse | 20274 | 0 % | 18173 | 95 | 0 % | 10,5 | 0 % | 0,0 |
| Vigour 60 / Might 40 | 106082 | 0 % | 121103 | 84 | 0 % | 86,2 | 0 % | 0,0 |
| All Vigour | 12710 | 0 % | 10262 | 84 | 0 % | 6,5 | 0 % | 0,0 |
| Fortune 50 / Might 30 / Fin 20 | 86955 | 0 % | 109823 | 95 | 0 % | 75,2 | 0 % | 22,9 |
| All Fortune | 12927 | 0 % | 10418 | 84 | 0 % | 6,5 | 0 % | 29,1 |

### Region 3 (level 60), required gear, no tree, per hour, 3 seeds
| split | rank-0 xp/h | rank-0 deaths | rank-3 xp/h | rank-3 hit % | rank-3 deaths | boss kills/h | boss deaths | loot luck % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Human growth 29/29/29/14 | 260981 | 0 % | 257919 | 95 | 0 % | 23,2 | 0 % | 19,0 |
| All Might | 307639 | 0 % | 272344 | 47 | 0 % | 28,8 | 0 % | 0,0 |
| Might 70 / Fin 30 | 535239 | 0 % | 545842 | 95 | 0 % | 50,8 | 0 % | 0,0 |
| Might 55 / Fin 25 / Vig 20 | 437751 | 0 % | 441405 | 95 | 0 % | 40,5 | 0 % | 0,0 |
| Might 40 / Fin 30 / Vig 30 | 325089 | 0 % | 324851 | 95 | 0 % | 29,8 | 0 % | 1,2 |
| Finesse 70 / Might 30 | 349366 | 0 % | 342161 | 95 | 0 % | 31,0 | 0 % | 0,0 |
| All Finesse | 116835 | 0 % | 113092 | 95 | 0 % | 10,0 | 0 % | 0,0 |
| Vigour 60 / Might 40 | 142250 | 0 % | 124632 | 47 | 0 % | 12,2 | 0 % | 0,0 |
| All Vigour | 34899 | 0 % | 30581 | 47 | 0 % | 3,0 | 0 % | 0,0 |
| Fortune 50 / Might 30 / Fin 20 | 256429 | 0 % | 253880 | 95 | 0 % | 23,0 | 0 % | 28,6 |
| All Fortune | 36416 | 0 % | 33466 | 47 | 0 % | 3,5 | 0 % | 37,1 |

### Region 5 (level 100), required gear, no tree, per hour, 3 seeds
| split | rank-0 xp/h | rank-0 deaths | rank-3 xp/h | rank-3 hit % | rank-3 deaths | boss kills/h | boss deaths | loot luck % |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Human growth 29/29/29/14 | 1375200 | 0 % | 1404933 | 95 | 0 % | 14,5 | 0 % | 21,4 |
| All Might | 597600 | 0 % | 568533 | 32 | 0 % | 7,5 | 0 % | 0,0 |
| Might 70 / Fin 30 | 1965600 | 0 % | 2011733 | 95 | 0 % | 20,5 | 0 % | 0,0 |
| Might 55 / Fin 25 / Vig 20 | 1742400 | 0 % | 1776667 | 95 | 0 % | 18,0 | 0 % | 0,0 |
| Might 40 / Fin 30 / Vig 30 | 1623600 | 0 % | 1650933 | 95 | 0 % | 17,0 | 0 % | 1,2 |
| Finesse 70 / Might 30 | 1774800 | 0 % | 1831333 | 95 | 0 % | 18,8 | 0 % | 0,0 |
| All Finesse | 1407600 | 0 % | 1437733 | 95 | 0 % | 15,0 | 0 % | 0,0 |
| Vigour 60 / Might 40 | 414000 | 0 % | 399067 | 32 | 0 % | 5,0 | 0 % | 0,0 |
| All Vigour | 248400 | 0 % | 256933 | 32 | 0 % | 3,5 | 0 % | 0,0 |
| Fortune 50 / Might 30 / Fin 20 | 1252800 | 0 % | 1295600 | 95 | 0 % | 13,8 | 0 % | 33,0 |
| All Fortune | 262800 | 0 % | 278800 | 32 | 0 % | 4,5 | 0 % | 43,4 |
```
