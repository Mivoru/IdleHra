# FolkIdle - full game design analysis (2026-12, phase 2)

Deliverable A. It covers:

- the player journey
- the core and meta loops
- progression and economy, with numbers
- content
- social design
- UX
- the design proposals
- the game's identity

Retention and onboarding are covered in depth in
`RETENTION_AND_PLAYER_EXPERIENCE_2026_12.md` (C). The technical side is in
`TECHNICAL_ARCHITECTURE_AUDIT_2026_12.md` (B). The system inventory, the
dependency map and the coverage matrix are in
`SYSTEM_INVENTORY_AND_COVERAGE_2026_12.md` (F). Evidence labels follow F:
**Code**, **Prod**, **Bots**, **Doc**, **Model** (a calculation from code
formulas, not a measurement) and **Judgement**.

**Phase 3 (2026-12-09)** added `LINEAGE_IDENTITY_BUILDS_AND_GAPS_2026_12.md`
(G): a build simulation with the live tick (label **Sim**), the systems this
document left out, production lineage data, and the identity worked out as a
cycle. Sections 0, 4.2, G5, 12 and 13 here were updated in place and point
to G; nothing else was rewritten.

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

## 0. The argument in one page

1. **FolkIdle is not short of systems.** It has about 45 of them (F section 1).
   What it lacks is:
   - a first minute that shows the game working;
   - systems that each give something different;
   - a crowd for the systems that need one.
2. **The economy has turned into a reward economy.**
   - Over the last 28 days, gold from income-scaled rewards (loot chests,
     the Gold dungeon, Nav, the Chronicle pass, login, mail) was 131B.
     Gold from playing (combat, auto-salvage) was 117B (Prod).
   - The rewards are sized in "hours of your income", so they grow with
     the player and never feel big.
   - Gold spending is 83% fusion and expeditions (Prod).
3. **Drops are a firehose, not a lottery.**
   - Three accounts received 3.4M drops in 28 days.
   - 99.9% of the eight lowest rarity tiers were auto-salvaged.
   - 8 Transcendent items dropped (Prod).
   - The 14-tier ladder is exciting for a new player and noise for a
     veteran. The game does not adjust what counts as "exciting" to the
     player.
4. **Combat has one real build axis and twenty multipliers.**
   - The War tree, gear affixes and the region's dodge and armour curve
     create real choices.
   - Most other systems add a percentage to an additive group.
   - Monsters differ in four numbers and nothing else (Code).
   - Phase 3 simulated it (G section 2): with food, no build dies in any
     farm fight, so survival matters only at first-clear walls, and the
     right attribute split flips between the farm and the wall.
5. **The bloodline is the identity, and it is buried.**
   - Ageing, breeding, six folklore races granted by bosses, the Hall of
     Ancestors and rebirth make a generational idle RPG. No other idle game
     in its class has one.
   - It is spread over five screens with four vocabularies. A new player
     meets it after many hours.
   - Phase 3 (G section 4): it is also the veterans' most played long-term
     system (114 members and 26 generations on one account), and its
     vertical climb is already exhausted: two accounts hold aptitude 50, and
     both took 19 of their 20 rebirths below level 50, as a ceiling ratchet.
6. **No conclusion about retention is valid yet.**
   - The funnel cohort is 16 registrations. Some of them are smoke-test
     guests, and 3 people play.
   - The most valuable early work is to make the first minute work, start
     measuring properly, and bring players back with push. Building more
     content can wait.
   - *Project-stage correction (owner, 2026-12-09):* the small population
     is a consequence of no distribution, not a verdict on the game. Push
     moves to the pre-release stage. What stands is the first minute
     (activation), and the work now is to finish the loop, the progression,
     the economy and the identity before closed testing.

---

## 1. What FolkIdle is, reconstructed from the implementation

*Code, Doc.* FolkIdle is a server-authoritative idle RPG set in Slavic and
Central European folklore.

- **The player runs a household.** Up to three characters live in it,
  starting with a male and female Human pair. Each character has a job:
  hunting, gathering, crafting or idling.
- **The characters age only while they work.** They lose up to 10% of
  their power as Elders, so the household must breed children.
- **Children inherit:**
  - four aptitudes (Strength, Skill, Endurance, Dolya);
  - fourteen possible traits;
  - a race from their parents.
- **New races** come from the first kill of each region boss:
  - Vila, Draugr, Kobold, Moosleute, Vodnik;
  - plus Human, the starting race.
- **Five regions** of five monsters each lead to Malakor. Beyond them are
  side activities: the Dungeon, the Delve, Expeditions, Nav, the world boss
  and Ascension.
- **Rebirth** resets the level for a small permanent edge. The village,
  the roster, the codex and the Hall of Ancestors carry the family forward.

This is a strong, unusual premise. The rest of this document asks why the
game does not yet feel as strong as that premise.

---

## 2. The player journey

### 2.1 The first 5 minutes

| Time | What happens | Evidence | Problem |
|---|---|---|---|
| 0:00 | Login or guest. "Cannot be turned into an account later" | Phase 1 | Scares guests away from a commitment-free start |
| 0:10 | Home, character idle, coach card "Load your fish into the larder" | Phase 1, `stores/guided.ts` | The first instruction is a chore, not play |
| 0:30-1:30 | Auto-Eat screen, load fish, go to Combat | Phase 1 | Three screens before the first swing |
| ~2:00 | First kill (production median 2 min, n = 7) | Prod funnel step 2 | 9 of 16 registrants never got here |
| 2:00-6:00 | 44-48 s per Field Mouse. Level 2 needs 482 XP, which is 6 mice | Phase 1, `ProgressionEngine` | **No level-up in the first 5 minutes** |
| Skip tutorial | Fight without food: dead in 18 s | Phase 1, D1 | The top loss point |

**Understanding without reading.** No. The game's purpose has to be read:
the coach card, the larder and the rations. The art carries the mood, and
the text carries the rules.

**Where progress can be lost.**

- Death sets the character idle (phase 1, D2).
- A fight started by "Skip tutorial" is lost.
- Guests can lose the whole account on a device change.

### 2.2 The first 30-60 minutes

- **Pacing (Prod).** For the two registrants who got this far:
  - level 5 at a median of 21 min;
  - level 10 at 32 min;
  - level 20 at 77 min;
  - the region 1 boss at 112 min.
- Two people is a sample of two, and one of them may be a returning
  veteran. The optimal bot reaches level 10 at 1.9-2.3 game hours (Bots,
  runs A-C). The bot is slower than the real players because it pays full
  attention costs in lockstep.
- **What unlocks:**
  - the Forge at level 5;
  - the Delve at level 5 or the fee;
  - the Market, the world boss and guilds at level 10;
  - the quest line's first real step at level 5.
- Only five screens are gated (`unlocks.ts`). The other 28 are visible from
  the first minute, so the More sheet carries a "49" badge.
- **First meaningful decisions:**
  - The War tree (1 point a level).
  - Attributes: 7 points a level, but free and unlimited respec makes them
    reversible bookkeeping.
  - Which monster to fight: the advisor answers it.
- **Rhythm.** The first hour has a good drumbeat of levels from about minute
  10. It has no milestone moment: level-ups and the first rare drop are not
  staged (phase 1, 2.2 item 4).

### 2.3 The first day

*Bots, runs A-D.*

| | Optimal bot | Casual bot | Idle bot |
|---|---|---|---|
| Level at 24 h | 32-37 | 18-27 | 5-6 |
| Region 2 open | 6-9 h | 24-32 h | 72-96 h |
| Region 3 (dungeons) open | 26-28 h | 56-84 h | 132 h or never |

What a first day gives:

- 30+ levels;
- two regions and a race pair (Vila from the region 1 boss);
- the Forge;
- the first village upgrades;
- the world boss.

**Empty stretches.** The idle persona is at level 5-6 after a day, so the
game is almost inert for a player who checks in twice. The reason is
structural:

- offline time is capped at 12 h;
- death stops the character;
- the larder empties.

All of these hit a beginner, who has no automation orders and a thin
larder. Every casual and idle bot starved on its first nights (PLAYER_PATH
run B, before #470 put the first order at level 1).

**Reason to return tomorrow.** Daily missions, the login gift, the free
Delve run and the Chronicle pass. These are four checklists. None of them is
a reason that comes from the player's own household, such as "your child
grows up", "the expedition comes home" or "the boss is weak to fire today".
The household does generate such events. They are not surfaced as a hook.

### 2.4 The first week

*Bots, runs A-V.*

- **Optimal bot.** Level 50 at about 44-48 h. Region 4 open at about
  88-120 h. First rebirth on day 5-6. Ends the week at level 55-72.
- **Casual bot.** Catches the optimal bot by day 5: level 68-72. The reason
  is that the offline simulator pays close to the online rate.
- **Nobody reaches region 5 or Nav in a week.**
- **Village.** Optimal reaches Town Hall 5-6 and casual Town Hall 3. The
  Shrine is never reached.
- **Gold.** Piles up for casual players from day 4. The optimal bot spends
  it all on fusion and the Town Hall.

**Novelty in week 1** (Judgement).

- Good from day 1 to day 3: new regions, new races, dungeons.
- Days 4 to 7 are the Renown wall. Levels slow: optimal needs 3 days for the
  15 levels after 50. The novelty then is rebirth, a system that takes
  everything away and gives back 3%.
- The second race (Draugr, region 2 boss) and the third (region 3 boss) give
  more breeding options, and that is a good week-1 beat. It is not
  presented as a reveal.

### 2.5 Long term and endgame

*Prod, three accounts.*

| Account | Level | Rebirths | Lifetime gold spent | Items held | Last login |
|---|---:|---:|---:|---:|---|
| A | 143 | 4 | 230B | 3,711 | 2026-12-09 |
| B | 115 | 20 | 4B | 2,156 | 2026-11-22 (17 days ago) |
| C | 123 | 20 | 13.6B | 14,557 | 2026-12-09 |

What a veteran works toward today:

- Ascension steps: the top account had 49 of 50 (Doc).
- Nav circles and depths.
- Delve and world-boss records.
- Godly and Transcendent fusion.
- Bloodline aptitudes up to the ceiling (50 at 20 rebirths).
- Ancestral Boons from Legacy Shards past 20 rebirths.
- Town Hall 10 and the Shrine.

**Answers for 100, 500 and 1,000 hours** (Judgement):

- **At 100 h** the goals are clear: regions 4-5, Malakor, the first
  rebirths, breeding for aptitudes. This is the game's best stretch.
- **At 500 h** the goals are multipliers:
  - the next 1% of Renown;
  - the next Boon;
  - Ascension steps that the benchmark says are too easy;
  - a Transcendent fuse.

  They are numbers, not experiences. Account B stopped logging in after 20
  rebirths, the same shape as the 2026-11-13 review found.
- **At 1,000 h** there is nothing in the code that is designed for this
  horizon:
  - rebirth past 20 pays shards and titles only (Code: `RebirthRules`);
  - the XP curve grows 11.4% a level, so level 143 costs 90.8B XP for one
    level (Model);
  - the bloodline ceiling stops at 50.

  What could carry 1,000 hours is a **generational and collection layer**:
  dynasty records, a complete bestiary of all six races' mastery,
  heirlooms, and seasonal ladders with cosmetic rewards. Proposals G7 and
  G10 below.

**Is long-term progression mathematically reasonable?** Partly.

- XP per level grows 11.4% a level (`LevelCurveGrowth = 1.114`).
- Base HP grows 9.2% a level (`1.092`).
- Gear grows ×3 per region tier, which is about 5.6% a level over 20 levels.
- So the time per level roughly doubles every 12-13 levels once gear stops
  improving (Model).

This is a deliberate wall, and rebirth is the way past it. The wall works.
What is missing is a reason to enjoy each new climb (see 4.1, rebirth).

---

## 3. Core loop and meta loops

### 3.1 The core loop as it is

```mermaid
flowchart LR
  A[Load fish into larder] --> B[Pick monster - advisor suggests]
  B --> C[Fight idles - 10 Hz, offline up to 12 h]
  C --> D[XP -> level -> 7 attribute pts + 1 skill pt]
  C --> E[Gold + 40k drops a day, 99.9 % auto-salvaged]
  D --> F[Place points / tree node]
  E --> G[Forge: reroll / fuse the few good drops]
  F --> B
  G --> B
  C -->|death| H[Character stops until you return]
  H -.-> A
```

**Evaluation** (Judgement, backed where noted):

| Question | Answer |
|---|---|
| Satisfying? | The numbers go up. The action is invisible: there is no hero in the fight card (phase 1) |
| Frequent meaningful feedback? | Frequent feedback, rarely meaningful. 40k drops a day, almost all salvaged (Prod) |
| Rewards understandable? | Gold and XP yes. Item power, no: 14 tiers, 20 affixes, 5 sets, account-wide attributes |
| Each system reinforces the loop? | The core does. Six side loops pay the same currencies (F section 2) |
| Meaningful decisions? | Tree builds, affix targets, fusion, the breeding pairs. The rest is solved by the advisor or reversible for free |
| Variety? | Many activities, little variety inside each. Monsters differ in four numbers |
| Discovery and surprise? | A race at each region boss. Rare drops are not staged |
| Progress visible? | Level, yes. Household, bloodline and long goals are spread over five screens |
| Control? | High: placement, tree, orders |
| Active and idle balance | Idle dominates: 97.6% of combat gold is earned away (Prod). Active play adds little beyond decisions. That is right for an idle game, if active time is spent on decisions, not chores |

### 3.2 The proposed core loop

The proposed loop keeps every system the game has. It changes:

- what the player sees first;
- what counts as a meaningful drop;
- how the household feeds the fight.

```mermaid
flowchart LR
  S[Return screen: what the household did while away] --> P[One decision: next goal card]
  P --> F[Fight scene - hero vs monster with a visible trait]
  F --> N[Notable drop = better than what you wear, staged]
  F --> X[XP -> level -> auto-placed points by preset]
  N --> FG[Forge the notable piece]
  F --> T[Monster trait asks for a counter]
  T --> TR[Tree / gear / child with the right aptitude]
  TR --> F
  FG --> F
  X --> F
  F --> HH[Household events: child grows, elder retires, expedition returns]
  HH --> S
```

The four changes:

1. **Return screen first** (proposal R2 in C). It replaces "the character
   stood still".
2. **"Notable" drops are personal** (proposal G2). A drop is celebrated when
   it beats what the character wears, not because of its tier name.
3. **Monster traits** (proposal G3). A fight asks for a counter, and the
   counter lives in systems the player already owns: tree, gear, a child's
   aptitude.
4. **Household events as the heartbeat** (proposal G7). Ageing, births and
   expeditions already happen. They become the moments the loop surfaces.

### 3.3 Meta loops

| Horizon | Today | Proposed |
|---|---|---|
| Daily | Four checklists: 22 daily missions (6 a day), the login gift, the free Delve run, Chronicle XP | **One "Day in the valley" card** with three picks from the existing missions plus one household event. The other checklists fold into it (C, proposal R3) |
| Weekly | World boss week, Delve and Nav ladders, bloodline week board | Keep. Add a **weekly Omen**, a folklore modifier that changes which monster trait, race or side loop is favoured that week (proposal G6 / C R5) |
| Long term | Rebirth for Renown, Boons, Ascension, Shrine | **Generations, not resets**: each rebirth is a new generation of a dynasty with a recorded life story, heirlooms and a family tree (G7). The numbers stay; the framing changes from "lose everything for 3%" to "the next generation starts stronger" |
| Seasonal | Samhain, Yule (decor, event shop, music) | Keep the folklore calendar: Kupala night in summer, Dziady in autumn, Maslenitsa in spring. One event mechanic reused with new art each time |
| Social | Leaderboards, an empty guild, an empty market, quiet chat | **Asynchronous kinship**: visit and gift to another household, a shared world boss that counts everyone's damage, a weekly showcase of the best ancestor (section 8) |

---

## 4. Progression and economy, with numbers

### 4.1 Character progression

**XP curve** (`ProgressionEngine.GetRequiredXpForLevel`): `220 ×
1.114^L × e^(4.4 (1 − e^(−L/6)))`. The opening term front-loads the first
levels.

| Level | XP for this level | Total XP from level 1 |
|---:|---:|---:|
| 1 | 482 | 482 |
| 5 | 4,543 | 10,577 |
| 10 | 22,975 | 81,097 |
| 20 | 132,695 | 816,283 |
| 30 | 443,608 | 3.6M |
| 50 | 3.95M | 37.7M |
| 70 | 34.3M | 334M |
| 100 | 875M | 8.5B |
| 120 | 7.6B | 74B |
| 143 | 90.8B | 887B |

*Model, from the code constants.*

**Monster XP no longer follows the documented invariant.**

- `CURRENT_IMPLEMENTATION_STATE.md` section 15 says every monster gives
  `XP = MaxHp / 5`.
- `monsters.json`, which is read directly as `BaseXpReward` (Code:
  `ContentRegistry.cs:1411`, `LowRegionXp.cs:42`), gives XP per HP of:

| Region | 1 | 2 | 3 | 4 | 5 |
|---|---:|---:|---:|---:|---:|
| XP per HP (regulars and boss) | 0.200 | 0.147 | 0.136 | 0.127 | 0.118 |

Combined with `MonsterDefenceCurve` this means two things:

- **Inside a region**, all five monsters pay the same XP per HP. The deeper
  ranks are harder to hit (95% down to 84%) and harder to hurt (3% armour
  mitigation up to 17%). So **the weakest regular is the most XP per second
  in every region**, unless risk or loot decides otherwise (Model).
- **Across regions**, a lower region pays more XP per HP. This created the
  farm-down trap that `LowRegionXp` patched with a penalty: half XP two
  regions down (PLAYER_PATH run D).

The structural fix is a reward curve that pays for difficulty (proposal
G4). It needs a measurement first.

**Rebirth's marginal value.**

- Renown is `floor(15 × (1 − 0.8^n))`: 3, 5, 7, 8, 10, 11, 11, 12, 12, 13%.
- That is +2 skill points a rebirth and +50% XP below the best-ever level.
- The cost: gear (kept only at 5M-100M gold a piece), all gold and all
  materials.
- An optimal bot is back at level 50 in about 13 game hours (PLAYER_PATH
  run A).
- From the 6th to the 10th rebirth Renown adds 1% or 0%. Past 20, only
  shards.

The reward is fair as maths and flat as an experience (Judgement). Both
20-rebirth accounts hit the end of it, and one stopped.

**Where pacing is too fast, too slow or meaningless:**

- **Too slow:** minutes 0-10. No level-up before minute 5 at level 1; the
  first kill at about 2 min. Also the idle persona's first day: level 5-6.
- **Fast and good:** levels 10-50, at 1-2 levels an hour for an active
  player.
- **Meaningless:** the attribute points. Seven a level, and free respec
  means the best split is a function of the current region. With the
  formulas in `STATS_REFERENCE` section 2, offence only:

| Level, region | Best Finesse share | All Might | 50/50 | Best |
|---|---:|---:|---:|---:|
| 20, region 1 | 7% | 222 | 184 | 243 |
| 60, region 3 | 26% | 421 | 734 | 842 |
| 100, region 5 | 29% | 621 | 1,835 | 1,956 |

  The values are relative damage per second (Model, ignoring Vigour and
  Fortune).

  The optimum moves with the region's dodge, and the surface is flat near
  it. A player who reads the numbers places points once per region; one who
  does not loses a lot. That is a calculation the game should do for them
  (proposal G5).

### 4.2 Combat balance

**What creates real decisions (Code):**

- **Accuracy against the deeper regulars.** `MonsterDefenceCurve` prices
  dodge against an accuracy baseline of `100 + 40 × (region − 1)`, so
  Finesse matters more the deeper the player goes. Its
  `RaceAttributeGrowth` comment assumes a Human gets +2 DEX a level
  automatically. Since attributes became player-placed, that is only true
  if the player places it. A pure-Might character hits a region 5 rank-3
  monster about 32% of the time (Model).
- **Armour penetration against bosses.** The boss is about 29% mitigation
  against 3% for the weakest regular (`ArmourFractionOfHalvingConstant`).
- **The War tree's situational lanes.** Sunder and Bossbreaker for walls,
  Executioner for farming, keystones (Doc: `SKILL_TREE_V3.md`,
  `BuildSituationMatrixTests`).
- **Auto-eat threshold against monster crits.** This was the source of most
  deaths (PLAYER_PATH runs J-Q).

**What looks useful and adds little (Judgement unless noted):**

- **The lineage.** One option, Warrior (Code).
- **Codex levels.** Small multipliers with no decision.
- **Many additive percentage sources in one group.** Inheritance damage,
  the guild buff and Renown sum before multiplying (`STATS_REFERENCE`
  section 0). Each new source is worth less than its label says.
- **Races in combat.** Innate passives differ, but the race no longer
  decides attribute growth (`RaceAttributeGrowth.ApplyLevelUpGrowth`: "Race
  no longer decides the split"). So the race affects combat only through
  its passive and mastery.
- **Potions.** Optional and small. They are not on the death path the way
  food is.

**What is missing:**

- **Monster behaviour.** Every monster swings every 2,000 ms. None has an
  ability, a damage type, a weakness or a phase (Code).
- **Encounters.** There are no multi-monster encounters outside the world
  boss and dungeon perks.
- **Status effects.** These are player-side only (bleed, burn, thorns). The
  monster has no status effects.

**Dominant strategies.** *Updated in phase 3 (G section 2), replacing a
phase-2 statement that rested on the model alone.* A simulation with the live
tick (`BuildDiversityHarnessTests`, 11 attribute splits × 13 tree archetypes
× gear quality × situation) found:

- **One attribute answer per situation, not one degenerate build.** For
  farming, Might about 70% with Finesse about 30% wins from region 3 on
  (+43% XP over the Human split in region 5); pure Might wins only in region
  1 and hits 32% of the time in region 5.
- **Vigour matters only at first-clear walls.** With food, no build dies in
  any farm fight, so Vigour is pure loss there (40/0/60 earns 20% of 70/30).
  At the region 3 wall only splits with 30%+ Vigour win; at region 5 only
  60% Vigour does.
- **The tree lanes win their own situations**, as `BuildSituationMatrixTests`
  pins. Split and tree multiply: the best farm combination earns 2.5 times a
  Human split with no tree.
- **The split is a larger lever than gear quality** at the reference point:
  +27% against +8% for two quality tiers.

So the trap is not a dominant build but an unexplained situational switch.
Free respec makes styles settings rather than identities (G section 2.6).

### 4.3 Economy

**Gold, last 28 days, whole server (Prod, in billions):**

| Source | Gold | In the income measure? |
|---|---:|---|
| Combat away (offline simulator) | 78.9 | Yes |
| Loot chests | 65.2 | No |
| Gold dungeon | 45.1 | No |
| Auto-salvage | 36.3 | Yes |
| Nav depths | 6.8 | No |
| Login gift | 5.6 | No |
| Mail | 5.3 | No |
| Chronicle pass | 3.4 | No |
| Combat, live | 1.9 | Yes |
| Guild payout, market, others | 2.5 | Mixed |
| **Total** | **~255** | |

| Sink | Gold | Share |
|---|---:|---:|
| Fusion | 116.1 | 50% |
| Expedition slots and provisions | 74.8 | 33% |
| Reroll | 11.0 | 5% |
| The Deep | 9.2 | 4% |
| Nav research | 6.0 | 3% |
| Recruit | 3.7 | 2% |
| Village | 1.9 | 1% |
| Market, refine, Delve, others | 1.1 | <1% |
| **Total** | **~230** | |

Weekly minted gold:

| Week from | Gold minted |
|---|---:|
| 2026-10-12 | 2.2B |
| 2026-11-02 | 14.8B |
| 2026-11-23 | 75.8B |
| 2026-11-30 | 63.8B |

*Prod.*

**What the numbers say:**

1. **More than half of new gold is reward gold.** These rewards are sized
   as "hours of your own income", so they scale with the player by
   construction. The player cannot outgrow them, and they cannot surprise
   the player. They add to the pile; they do not create a goal.
2. **No feedback loop.** `GoldRewardScale.EarnedSources` excludes reward
   gold from the income measure (Code), so rewards do not compound. This is
   correct.
3. **Gold supply is roughly matched by two sinks.** Fusion and expeditions
   take 83% of all spending, and both are discretionary. The village, the
   system with the best art and the strongest identity, takes 1% (Prod).
4. **Live combat is 2.4% of combat gold.** It is 1.9B live against 78.9B
   away. The away figure may include characters parked while the player is
   online; this was not checked (coverage gap). Either way, active play
   earns almost nothing extra in gold. This is fine for an idle game, but
   active time should then buy decisions, not income.
5. **The D3 fix (phase 1) lowers every income-scaled reward by 0-12.5%.** It
   is not deployed yet. It does not change the structure above.

**Diamonds, last 28 days (Prod).**

- Gained 3,356: mail 1,290, login 640, Nav 370, Chronicle 325, Delve 300,
  dungeon 180, and others.
- Spent 3,870: **Inheritance 3,620 (94%)**, Hall slots 250.

Diamonds have one real sink. Any new diamond source therefore feeds the
same permanent-stat store.

**Materials.** `material_flow_daily` exists (2,983 rows). It was not
analysed here (coverage gap). The 2026-12-08 village reports cover wood and
ore under the new builder queue.

**Inflation risk.** For prices sized by income, none. For flat prices, high.
The village (20M gold steps) and rebirth keep-prices (5M-100M) are flat, so
they fall in relative cost as income grows. That is why the village is 1%
of spending.

### 4.4 Equipment and rarity

**Odds** (`CombatLootEngine._explicitWeights`; Normal 100, luck multiplies
every non-Normal weight):

| Tier | Luck 0% | Luck 300% |
|---|---|---|
| Legendary (7) | 1 in 197 | 1 in 122 |
| Mythic (8) | 1 in 393 | 1 in 243 |
| Relic (9) | 1 in 1,967 | 1 in 1,217 |
| Ancient (10) | 1 in 3,933 | 1 in 2,433 |
| Divine (11) | 1 in 19,667 | 1 in 12,167 |
| Demonic (12) | 1 in 39,333 | 1 in 24,333 |
| Godly (13) | 1 in 196,666 | 1 in 121,666 |
| Transcendent (14) | 1 in 1.97M | 1 in 1.22M |

*Model.*

**Luck barely changes the top.** It shrinks Normal's share, so 300% luck is
a 1.6x better chance of Transcendent, not 4x. The rarity elevation roll
(Fortune) adds a +1 tier chance on top.

**What actually drops (Prod, 28 days, 3 accounts):**

| Tiers | Drops | Salvaged |
|---|---:|---:|
| 1-5 (Normal to Ultra Rare) | 3.32M | 100% |
| 6-8 (Epic to Mythic) | 101k | 85% |
| 9-12 (Relic to Demonic) | 5,039 | 0% |
| 13 Godly | 36 | 0% |
| 14 Transcendent | 8 | 0% |

**Reading:**

- At endgame drop volume, Godly and Transcendent are **monthly** events,
  not impossible ones. That is good: a veteran has a realistic lottery.
- The **first eight tier names are noise for a veteran** and the whole
  ladder for a beginner. The game uses one fixed presentation for both.
- **Bloat comes from tiers 9-12, which are never salvaged.** Account C
  holds 14,557 item rows (Prod), which confirms phase 1 D8. Auto-salvage
  stops at tier 8 for every account, so tiers 9-12 pile up even when they
  are worse than what is worn.

**Alternative paths to good gear:**

- fusion (4 → 1, 5 → 1);
- dungeon sets;
- the Workshop;
- the market (no sellers).

Fusion is the real deterministic path, which is why it is 50% of gold
spending. That is healthy.

**Proposal G2:** personal "notable" thresholds and smart salvage.

### 4.5 Idle and offline

| Rule | Value | Source |
|---|---|---|
| Offline cap | 12 h (`MaxOfflineSeconds = 43200`) | Code |
| Offline efficiency | Close to online. The per-swing simulator has parity tests with the live tick | Code, Bots (casual catches optimal by day 5) |
| Death while away | The character stops. Away time after the death is lost | Code (phase 1 D2) |
| Food while away | Rations and auto-eat run. An empty larder sets Hungry: XP and gold at 50% | Code (`FoodRegistry`) |
| Multiple characters | All three slots simulate | Code |
| Village production and build queue | Continue | Doc |

**Verdict** (Judgement):

- The idle core is honest and generous: offline pays close to online.
- The 12 h cap is a good reason to return twice a day.
- The two failures are **stopping** (death, an empty larder) and **saying
  nothing about it** (no push, no return screen).
- Active play keeps meaning through decisions (tree, forge, breeding, boss
  attempts), not through income. That is right; the UI should present it
  that way.

---

## 5. Retention and motivation

See C for the full treatment. The short version:

- **Immediate:** weak (no visible fight).
- **Short-term:** good after minute 10.
- **Daily:** checklists rather than reasons.
- **Weekly:** good (boss, ladders).
- **Long-term:** multipliers.
- **Social:** absent for lack of people.
- **Collection:** present but invisible.
- **Identity:** the strongest lever, and unused.

---

## 6. Onboarding and metrics

See C sections 2-4.

---

## 7. Content and long-term appeal

**Content count (Code):**

| Content | Count | Note |
|---|---:|---|
| Regions | 5 | Folklore biomes: meadow, forest, desert, frost, grave |
| Canonical monsters | 25 | Plus 90 legacy rows that never appear in hunting |
| Item rows | 206 | 41-44 per region tier |
| Gathering nodes | 20 | 4 professions × 5 tiers |
| Affixes | 20 defined, 15 live | |
| Sets | 5 | |
| War / Hearth tree nodes | 63 / 33 | |
| Deeds / titles | 48 / 28 | |
| Daily missions / quest-line steps | 22 / 17 | |
| Races | 6 | |
| Traits | 14 | |
| Pets | 6 base | Plus monster pets |
| Cosmetics | 293 | Doc |
| Ascension steps | 10 per region | |
| Dungeon | 3 gates × 20 stages | |
| Events | 2 | Samhain, Yule |

**What is wrong with it** (Judgement unless noted):

1. **25 monsters carry hundreds of hours.** The player meets the same four
   regulars and one boss for a whole region, and each one is a number. That
   is the main reason the long game feels like multipliers.
2. **90 legacy monsters sit unused.** They have names such as Kelpie Mare of
   the Depths and Coastline Selkie Renegade. That content could serve the
   Dungeon, Nav, Expeditions, the weekly Omen or as rare "wandering"
   encounters. Most need art; check which already have portraits.
3. **Regions are differentiated by art, not by play.** Region 3 could ask
   for fire resistance and region 4 for anti-evasion. Today they ask for a
   bigger number.
4. **Side loops recycle rewards:** chests, gold and diamonds (F section 2).
5. **Invisible content:**
   - Codex entries before the first kill;
   - pets and frames not yet owned (no silhouettes);
   - the Shrine and Great Works, which bots never reach;
   - the legacy monsters.
6. **The endgame gap.** Past 20 rebirths and full Ascension, nothing new is
   added.

**Increasing appeal without many new assets:**

- **Monster traits** (G3): one trait per canonical monster, built from
  mechanics the engine already has (armour, dodge, crit, bleed, burn,
  thorns, attack interval). No new art.
- **Omens** (G6): a weekly modifier that recombines existing content.
- **Wandering legacy monsters**: rare spawns in their region, reusing the
  legacy rows and their portraits where they exist.
- **Ascension hard mode and dynasty records**: new goals on existing
  fights.
- **Folklore calendar events**: one event engine, new art each season.

---

## 8. Social and multiplayer

**Current state** (Prod and phase 1):

- 2 accounts joined a guild.
- The market moved 1.0B gold in 28 days.
- Chat holds 846 messages.
- Friends is empty.
- Guild Wars are hidden.
- Leaderboards show three names.

**Design principle.** With three players, social features must:

- work for one player;
- improve for two;
- scale to hundreds.

*Project stage (owner, 2026-12-09):* this section judges the social
systems on readiness. Their low use today is expected, because the game is
not distributed; it is not a design failure.

Anything that needs a crowd to function should wait behind a population
threshold.

**The proposed design: kinship, not guilds-first.**

1. **The valley (asynchronous, works at one player).**
   - Every household is a village on a shared valley map.
   - A player can visit another household: see its village, its Hall of
     Ancestors and its best ancestor.
   - A visitor can leave a gift: a once-a-day chest from their own pool,
     which costs the giver nothing and gives the receiver a small chest.
   - Reuses: the village map renderer, the Hall, loot chests, mail.
2. **Marriage between households (the folklore hook).**
   - A player may offer a character to another household's breeding pool
     for one pairing. Both households get a child; aptitudes are inherited
     normally.
   - This is the most identity-true social feature possible for this game.
     It needs at least two active players, so it comes later (P3).
   - Economy risk: aptitude inflation through a strong partner. Cap it with
     the existing bloodline ceiling and cooldowns.
3. **The world boss as the shared fight.**
   - It is already weekly and server-wide.
   - Show everyone's contribution on one bar, and pay a server milestone to
     all participants.
   - New and veteran players coexist because the payout scales with the
     player's own income (already true).
4. **Guilds stay, renamed to kin or clan only if the owner wants.** Hide
   the guild screen below two members. The solo guild goals that phase 1
   suggested become valley goals.
5. **Market.**
   - Keep it hidden until about 10 active players.
   - Until then, seed NPC buy orders for crafted goods at a fixed share of
     their gold value. This gives crafting an outlet; crafting is used by 2
     of 16 registrants.
   - The order book's serializable matching is sound (Doc). Do not rewrite
     it.

**Group rewards without power gaps.** Every shared reward is sized by the
receiver's own income, the way `GoldRewardScale` already works. A gift from
a rich player is therefore worth the same "hours" to a poor one.

---

## 9. UX, UI and visual design - beyond phase 1

Phase 1 scored the 33 default screens. This section covers the states and
flows behind them, and specifies the five redesigns worth the most.

### 9.1 Cross-screen findings

| Finding | Evidence | Effect |
|---|---|---|
| **Rules before purpose.** Most screens open with 3-8 lines of rules. None opens with one sentence of why to come here | Phase 1 | Players skip the text and miss the point |
| **No visual priority.** One brass primary style for every action | Phase 1 | The eye has nowhere to land |
| **Empty states read as broken.** The Market with no orders, the guild with 1 of 10, the Friends list, the Dungeon when locked | Phase 1, Prod usage | Crowd-bound systems advertise their emptiness |
| **Locked states do not show the road.** The Dungeon and Nav say what is needed in a line. They do not show the distance as progress | Phase 1 | No pull toward the goal |
| **Loading states.** A "placeholder flash" on the village was fixed in task 139 (Doc). Other screens were not checked | Doc | Coverage gap |
| **Error states.** Refusals became sentences (the breeding preview, `exercise.mjs`). Good | Code | - |
| **Accessibility.** The type scale exists but 566 literal `font-size` values bypass it. There are 497 hex colours in components | Phase 1 | Inconsistent contrast and size |
| **Mobile.** Rebirth is 4,100 px tall and Nav 4,800 px | Phase 1 | Too much scrolling |

### 9.2 Redesign specifications

Each specification lists the problem, the layout, the hierarchy, the flow,
the visual treatment, mobile behaviour and the expected improvement.
Mockups are ASCII. No production UI was changed.

#### U1 - Combat: a scene, not a list

- **Problem.** The screen players watch most has no hero. When idle it is a
  list. The brightest button can be lethal (D1).
- **Layout.**

```
+------------------------------------------------------+
| [hero portrait]   ->  swing  ->     [monster art]    |
|  HP bar  food 3/3                   HP bar  trait ⚔︎  |
|  "Field Mouse - 3 s a kill - safe"                   |
|  [ FIGHT FIELD MOUSE ]  (colour follows risk)        |
+------------------------------------------------------+
| Next: level 4 in 2 kills ▓▓▓▓▓░  | Loot: 2 new ▸     |
+------------------------------------------------------+
| Other monsters (compact rows: name, XP/h, risk dot) |
+------------------------------------------------------+
```

- **Hierarchy.** The scene first, then one action, then progress to the
  next goal, then the monster list.
- **Flow.** The first visit shows the advisor's pick already selected, and
  one tap fights. If the larder is empty, the primary button reads "Stock
  the larder", and Fight becomes a secondary button.
- **Visual treatment.**
  - The hero lunges on a swing and flashes red when hit.
  - Monster trait icons come from G3.
  - The fight area uses the region backdrop already used on the map.
- **Mobile.** The scene is 40% of the viewport height and the list scrolls
  under it.
- **Expected improvement.**
  - The first minute shows play.
  - D1 deaths drop.
- **Measure.**
  - Funnel step 2 (first kill) as a share of registrations.
  - Deaths in the first hour.

#### U2 - Home: "the household right now"

- **Problem.** Three narrow cards. The map, the best element, comes last. A
  locked quest card sits in the middle for new players (D5).
- **Layout.**
  1. The village map as a living strip, with characters at their jobs.
  2. One **Next** card: the single best action, chosen by the existing
     `DeedCloseness` and quest logic.
  3. A household row: three character chips, each with job, age phase and
     state.
  4. Your road.
- **Mobile.** The map strip is 180 px tall. The Next card is sticky until
  the action is done.
- **Expected improvement.** One obvious next action on every return.
- **Measure.** Time from session start to the first command.

#### U3 - Navigation: show what is open, group by rhythm

- **Problem.** 33 destinations, 20 of them in a More sheet, and a single
  "49" badge.
- **Layout.** The More sheet shows unlocked tiles only, in three groups:
  - **Now:** claimables.
  - **This week:** world boss, Delve, Nav, dungeon.
  - **Always:** village, forge, bloodline, wardrobe.
- **Badges.**
  - Count per tile, only for items claimable now.
  - The sheet's own badge is a dot, not a sum.
- **Expected improvement.** Badges regain meaning.
- **Measure.** Badge tap-through rate. This needs the client event
  telemetry in C R4.

#### U4 - One "Bloodline" screen

- **Problem.** Hall of Ancestors, Breeding, Rebirth, Inheritance and the
  village Inn are five screens for one loop. Rebirth alone is 4,100 px.
- **Layout.** Tabs:
  - **Family**: a tree of generations with portraits; tap an ancestor for
    their life record.
  - **Breed**: the current pairing UI and its forecast.
  - **Next generation**: rebirth, split into "What you keep", "What you
    gain" and the button.
  - **Heirlooms**: the Vault and inheritance.
- **Visual treatment.** A painted family tree on parchment. This is new
  art, and the most valuable new art in this document; see section 12.
- **Expected improvement.**
  - The identity system becomes one place.
  - The rebirth decision becomes readable.
- **Measure.**
  - Rebirths per active account per week.
  - Breeding actions per active week.

#### U5 - Loot as a moment

- **Problem.** 40k drops a day. The few that matter look like the rest.
  `ChestOpening` and `HitSpark` exist but are not wired to drops (phase 1).
- **Behaviour.** Only a **notable** drop (G2) flies from the monster to the
  Loot chip, with a burst in its rarity colour. Everything else is counted
  in the session summary ("1,204 drops salvaged for 3.1M").
- **Expected improvement.** The excitement goes where the value is.
- **Measure.** The share of notable drops that are equipped or forged
  within a day.

---

## 10. Technical foundation

See B.

---

## 11. Design proposals

Each proposal follows the requested 14-point form. The **complexity**
scale is:

- **XS:** under a day.
- **S:** 1-2 days.
- **M:** 3-10 days.
- **L:** 2-4 weeks.
- **XL:** more than a month.

Retention-specific proposals (R1-R8) are in C. Technical proposals (T1-T10)
are in B. The roadmap D orders all of them.

### G1 - The first minute plays itself

*This is the owner-deferred phase-1 item D1, specified fully here so the
decision after tonight's run is quick. Not implemented.*

1. **Current.**
   - The starter fish sit in the chest. The coach asks the player to load
     the larder.
   - Skipping the tutorial means death in 18 s.
   - The first kill takes 44-48 s, and level 2 takes about 5 min.
2. **Problem.** The first screen is a chore, the first fight can kill, and
   nothing levels up in five minutes.
3. **Why it hurts.** The largest measured drop in the funnel is registration
   to first kill: 16 → 7 (Prod). The cohort is small and smoke guests are
   in it (C section 2), but the direction matches phase 1's recordings.
4. **Solution.**
   - Seed the starter fish into larder slot 1 at registration.
   - Start the founder on the Field Mouse.
   - Add a level 1-5 opening XP multiplier (or a faster first monster), so
     the first level-up lands inside 60 s.
5. **Player-facing behaviour.**
   - The first screen after login is the Combat scene with a fight running.
   - Level 2 arrives with a staged banner.
   - The coach's first step becomes "equip the drop you just got".
6. **Client.** `stores/guided.ts`: drop the StockTheLarder step. Combat:
   primary-action risk colour (U1).
7. **Server.**
   - `AuthenticationEngine` registration: larder seed and initial activity.
   - `ProgressionEngine`: the opening multiplier, if chosen.
8. **Data and migrations.** None.
9. **Economy and balance.**
   - +40 fish at the start; they were already granted to the chest.
   - The opening multiplier shifts the level-5 and level-10 times. Measure
     with a 30-minute bot run before and after.
10. **Dependencies.** The owner's decision after run `vw`.
11. **Complexity.** S.
12. **Expected impact.** High: the first-session loss point.
13. **Success measure.**
    - Funnel step 1 → 2 share.
    - The median time to step 2 and to level 5, for a cohort with smoke
      guests excluded (T5).
14. **Test.**
    - `exercise.mjs`'s new-player context: it registers a player and checks
      the first kill and level-up times.
    - A unit test for the registration larder seed.

### G2 - Personal "notable" drops and smart salvage

1. **Current.**
   - Rarity tiers are global.
   - Auto-salvage is off by default and stops at tier 8.
   - All drops look alike.
2. **Problem.**
   - 99.9% of the low tiers are salvaged, and tiers 9-12 pile up unsalvaged.
   - One account holds 14,557 items (Prod).
   - Real upgrades are not celebrated.
3. **Why it hurts.**
   - Excitement is spread thin.
   - Inventory bloat costs performance: the 2026-09-03 lag came from 17,836
     rows.
4. **Solution.** A drop is **notable** for a character if either:
   - it beats the item worn in that slot, by the advisor's own power score;
     or
   - its tier is at or above the account's personal threshold, defined as
     the highest tier owned minus 2.

   Notable drops are kept, staged (U5) and listed first. Non-notable drops
   at or below a **smart salvage line** are salvaged automatically, after a
   visible 24 h undo window. The line defaults to the personal threshold
   minus one. Locked, set and fusion-feeder items are never salvaged.
5. **Player-facing behaviour.**
   - "New best for Ring" banners.
   - A session summary of salvaged gold.
   - An "Undo salvage" list for 24 h.
   - A Settings slider for the line.
6. **Client.**
   - Chest: sort by notable.
   - U5 drop staging.
   - The undo list.
7. **Server.**
   - Notability is computed at the drop, in `CombatLootEngine` and its
     offline mirror. The power score comes from
     `CharacterStatSheet`-style evaluation, which already exists for the
     advisor.
   - A salvage queue with a 24 h hold.
8. **Data and migrations.**
   - A `SalvageHold` table, or a flag on `EquipmentInstances`.
   - An additive migration.
9. **Economy and balance.**
   - Auto-salvage gold rises. It is already in the earned base, so the
     income-scaled rewards rise slightly.
   - Measure gold per day before and after on a bot run.
10. **Dependencies.**
    - Parity tests for the offline loot path (`OfflineLootParityTests`).
    - T3 (inventory compaction).
11. **Complexity.** M.
12. **Expected impact.**
    - High for veterans: bloat and noise.
    - Medium for new players: staged upgrades.
13. **Success measure.**
    - Items held per account at the 95th percentile.
    - Notable drops equipped or forged within 24 h.
14. **Test.**
    - Unit: notability rules, and never salvaging locked or set items.
    - Parity: live and offline make the same decision.
    - `exercise.mjs`: a staged drop appears, and undo restores an item.

### G3 - Monster traits

1. **Current.** The 25 monsters differ in HP, attack, armour and dodge.
   Everything swings every 2 s.
2. **Problem.** A region is one fight with five sizes.
3. **Why it hurts.**
   - No reason to adapt a build per monster.
   - The long game becomes multipliers.
   - The War tree's situational lanes have only two situations: farm and
     boss.
4. **Solution.** Give each canonical monster **one trait** from a small set.
   Each trait is built only from mechanics the engine already has.

   | Trait | Mechanic it reuses | Counter the player owns |
   |---|---|---|
   | Swift (1.2 s swings, lower hits) | Attack interval | Block, armour |
   | Brute (3 s swings, big hits) | Interval and crit share | Auto-eat line, HP |
   | Evasive | Dodge above the curve | Accuracy (Finesse), True Aim |
   | Armoured | Armour above the curve | Penetration (Might), Sunder |
   | Venomous (bleed on the player) | The existing bleed engine, reversed | Regen, lifesteal |
   | Thorned | Thorns, reversed | Damage cap, HP |
   | Regenerating | Monster heal per second | Burst, crit, Executioner |

   - Bosses get two traits.
   - Region themes keep a family flavour: region 3 ember monsters Venomous
     or Thorned; region 4 frost Swift or Armoured.
5. **Player-facing behaviour.**
   - A trait icon on the monster card, with a one-line tooltip.
   - The advisor's risk tag includes the trait.
   - The Codex shows the trait after the first kill.
6. **Client.** Icons, tooltip, Codex row.
7. **Server.**
   - Trait data on the monster: either a `Traits` field in
     `monsters.json`, or derived like `MonsterDefenceCurve`.
   - Combat in `SimulationEngine.CombatTick`.
   - **The same change is needed in the offline simulator,
     `HuntingProjection`, `CombatSimulator` and `DungeonSimulator`.** That
     is the cost, and the reason for B T2.
8. **Data.**
   - JSON only. No migration, because monsters are content.
9. **Economy and balance.**
   - Every region wall changes, so `BossGearBenchmark` must be rescanned.
   - Kill rates change, and with them XP and gold per hour.
   - A balance decision: measure with the bots, then decide.
10. **Dependencies.** T2 (one swing kernel) strongly preferred first.
    Without it, the parity work is five copies.
11. **Complexity.** L (M after T2).
12. **Expected impact.**
    - High for the mid and long game.
    - Gives the War tree, Finesse versus Might, potions and breeding
      aptitudes a purpose per fight.
13. **Success measure.**
    - Distinct keystones and loadouts in use per active account per week.
    - Loadout switches per week.
14. **Test.**
    - Parity tests for each trait, live against offline against projection.
      The `WarMechanicParityTests` pattern fits.
    - Wall rescans.
    - A bot week.

### G4 - A reward curve that pays for difficulty

1. **Current.**
   - XP per HP is fixed inside a region and falls by region: 0.200 to
     0.118.
   - Deeper ranks are harder to hit and hurt.
   - `LowRegionXp` halves XP two regions down.
2. **Problem.**
   - The easiest monster pays the most XP per second (Model).
   - Farming down is patched by a penalty instead of being prevented by the
     curve.
3. **Why it hurts.**
   - The advisor recommends the weakest monster, so progress through a
     region is not rewarded.
   - The penalty is a hidden rule that players can hit without knowing it.
4. **Solution.**
   - Scale XP and gold per kill by the expected time-to-kill premium of the
     rank, using `MonsterDefenceCurve`'s own fractions. A rank-3 regular
     then pays about 1.35x a rank-0 regular per HP.
   - Recompute the cross-region curve so that XP per second at "arrival
     gear" is monotonic across regions.
   - Then retire `LowRegionXp`, or keep it as a safety net only.
5. **Player-facing behaviour.** The deeper monsters show higher XP/h in the
   advisor list. "Climb the region" becomes the natural path.
6. **Client.** None beyond what the advisor already shows.
7. **Server.** `monsters.json` XP and gold values. Possibly a content test
   that pins XP per second monotonic, replacing the stale invariant.
8. **Data.** JSON only.
9. **Economy and balance.**
   - Total XP and gold per hour rise slightly for players fighting deep.
   - The level curve may need a matching nudge.
   - Measure: bot week, PLAYER_PATH tables.
10. **Dependencies.** None. Best done together with G3 so that walls are
    rescanned once.
11. **Complexity.** S to build, M to measure.
12. **Expected impact.** Medium. A cleaner path through every region, and
    one hidden rule fewer.
13. **Success measure.**
    - The rank distribution of fights chosen by bots and players.
    - The stall count in `analyze-stalls.py`.
14. **Test.**
    - A content test: XP per second at arrival gear increases with rank and
      region.
    - A bot run compared with run V.

### G5 - Attribute presets

1. **Current.** 7 points a level to place by hand. Free and unlimited
   respec. The best split depends on the region **and on the situation**
   (phase 3, G section 2: the farm wants no Vigour, the first-clear wall
   needs 30-60%). The three production accounts each keep one split.
2. **Problem.** The best split is a calculation, and most players will not
   do it. Those who do it once per region gain a lot (4.1).
3. **Why it hurts.**
   - Chore for veterans, trap for beginners.
   - The account-wide attributes do not fit three characters with different
     jobs.
4. **Solution.** Add presets, scoped by **situation** (phase 3):
   - **Farm**: the advisor's best split for the current regular.
   - **Wall**: the split that survives the next first-clear boss.
   - **Dungeon**: survival-weighted.
   - **Gatherer**: Fortune for yield and luck.

   Each preset is a split the player could already set by hand, so it is
   not a balance change.

   The preset is applied on each level-up and on region change. Manual
   placement remains, as "Custom".
5. **Player-facing behaviour.** A selector on the Attributes tab. A preview
   of the damage, hit chance and survival change before applying.
6. **Client.** The selector and the preview. `AttributePanel` already
   previews.
7. **Server.**
   - A new command: an opcode, regenerate the protocol.
   - The allocation solver reuses the hunting projection.
8. **Data.** One small column for the chosen preset. Additive migration.
9. **Economy and balance.** Average players get stronger, closer to
   optimal. Walls are tuned for optimal play, so they hold. Check the boss
   benchmarks.
10. **Dependencies.** None.
11. **Complexity.** S to M.
12. **Expected impact.** Medium. It removes a trap and a chore.
13. **Success measure.**
    - The share of accounts using a preset.
    - Deaths per hour in regions 3-5 for those accounts.
14. **Test.**
    - Unit: the solver result against a brute-force split.
    - `exercise.mjs`: applying a preset changes the stat sheet.

### G6 - Each side loop gives one thing only it gives

1. **Current.** The Dungeon, Delve, Expeditions, Nav, the world boss and
   Ascension mostly pay chests, gold and diamonds.
2. **Problem.** The loops compete for the same time and pay into
   currencies that are already saturated (4.3).
3. **Why it hurts.**
   - Players cannot tell why to go where.
   - New loops add currency complexity without new goals.
4. **Solution.** Give each loop a **signature output**, and lower its
   generic gold to keep the economy flat:

   | Loop | Signature output (mostly existing) |
   |---|---|
   | Dungeon | Set pieces and run perks. Already true; make it the headline |
   | Delve | Attribute-themed trinkets, or the daily diamonds. Pick one |
   | Expeditions | Village materials and Great Works components (gives the village a non-gold input) |
   | Nav | Souls and frames for the spirits system |
   | World boss | Trophies, pets, glory |
   | Ascension | Titles and boss-specific cosmetics |

   Add the **weekly Omen** (C R5): one loop's signature output is doubled
   each week, on a folklore calendar.
5. **Player-facing behaviour.** Each card on the "This week" group (U3)
   says "Go here for: set pieces".
6. **Client.** Card copy; the Omen banner on Home.
7. **Server.** Reward tables in the engines named. The Omen is a weekly
   rotation like the world boss's.
8. **Data.** An Omen schedule row. Additive.
9. **Economy and balance.**
   - Lowers reward gold, which is good for inflation.
   - Raises material inputs to the village.
   - The owner's economy decision. Present a measured before and after.
10. **Dependencies.** The 28-day ledgers above are the baseline.
11. **Complexity.** M.
12. **Expected impact.** Medium-high for clarity and for the sense of
    variety.
13. **Success measure.** Participation per loop per week, and its
    spread across loops.
14. **Test.** Reward-table unit tests; a bot week for the economy.

### G7 - The dynasty: make the bloodline the spine

1. **Current.**
   - Ageing, breeding, races, the Hall of Ancestors, rebirth, inheritance
     and life records exist over five screens.
   - A rebirth reads as "lose everything for 3%".
2. **Problem.** The game's most distinctive system is presented as
   bookkeeping.
3. **Why it hurts.**
   - No identity hook for new players.
   - No long-term pride for veterans.
   - Rebirth demotivates.
4. **Solution.**
   - **One Bloodline screen** (U4).
   - **Generations**: each rebirth is the next generation of the dynasty.
     The ending life gets a one-line epitaph, generated from its life
     record (deeds, best kill, children).
   - **Heirlooms**: the rebirth keep-price becomes "pass this down". The
     same mechanic, renamed and staged.
   - **The family tree**: a painted tree of ancestors with portraits and
     races.
   - **Dynasty records**: oldest bloodline, most races in one tree, a
     Transcendent heirloom.
5. **Player-facing behaviour.** Rebirth becomes a ceremony: the elder's
   epitaph, the heirloom chosen, the child stepping forward. The numbers
   are unchanged.
6. **Client.** U4 plus the tree view and the ceremony screen.
7. **Server.**
   - Mostly existing data: `character_lineage_registry`, life records,
     `PersonalRecords`.
   - An epitaph composer on the server.
8. **Data.** A small `dynasty_generation` table. Additive.
9. **Economy and balance.** None by default. The framing changes, not the
   numbers.
10. **Dependencies.** U4.
11. **Complexity.** M (L with the new tree art).
12. **Expected impact.** High for identity, long-term retention and the
    store pitch.
13. **Success measure.**
    - Rebirths per active veteran per month.
    - Breeding actions.
    - Shares of the tree, if a share card is added.
14. **Test.**
    - Unit: the epitaph composer.
    - `exercise.mjs`: a rebirth ceremony round-trips on a throwaway
      account.

### G8 - Fix or retire the lineage choice

1. **Current.** One lineage, Warrior, set at registration. Tank was
   removed.
2. **Problem.** A choice with one option.
3. **Why it hurts.** It costs UI and documentation, and gives nothing.
4. **Solution.**
   - **Recommended:** fold it into G7. Each generation takes one **vow**,
     chosen at rebirth from the existing Rebirth Trials (Want, Slow Hand,
     Frailty, Iron), each with its reward.
   - Retire the lineage label from the UI.
5. **Player-facing behaviour.** The vow is chosen in the rebirth ceremony.
6. **Client and server.** Mostly copy; Trials exist.
7. **Data.** None.
8. **Economy and balance.** None beyond the existing Trials.
9. **Dependencies.** G7.
10. **Complexity.** S.
11. **Expected impact.** Low on its own; it supports G7.
12. **Success measure.** Trials chosen per rebirth.
13. **Test.** Existing trial tests.

### G9 - Give gold a destination

1. **Current.**
   - More than half of new gold is reward gold.
   - The village takes 1% of spending.
   - Flat prices fall behind income.
2. **Problem.** Gold stops being a goal, apart from fusion and expeditions.
3. **Why it hurts.** Every gold reward feels small.
4. **Solution.**
   - **(a)** Size late village levels and the Shrine by income-hours, the
     way expedition slots are, instead of flat 20M-doubling steps.
   - **(b)** Convert reward gold above a daily share of income into
     materials or tickets, applying G6.
   - **(c)** Show "next thing to buy" in the Next card when gold exceeds a
     price.
5. **Player-facing behaviour.** The village keeps a visible next purchase.
   Rewards say "a chest of village materials", not "2 hours of income".
6. **Client.** Price copy; the Next card.
7. **Server.** `VillageManagement` pricing and the reward engines.
8. **Data.** None, or a price-mode column.
9. **Economy and balance.**
   - The owner's decision.
   - Model it on the 28-day ledger: if the village took the same share as
     expeditions (33%), it would absorb about 75B a month at the current
     top-account income.
10. **Dependencies.** G6. The builder-queue results of run `vw`.
11. **Complexity.** M.
12. **Expected impact.** Medium-high for veterans.
13. **Success measure.**
    - The village's share of gold spending.
    - The banked-gold to income ratio.
14. **Test.** Price unit tests; a bot week.

### G10 - Goals for 500 and 1,000 hours

1. **Current.**
   - Past 20 rebirths and full Ascension: shards, titles, multipliers.
2. **Problem.** No content designed for this horizon. One of the two
   20-rebirth players stopped.
3. **Why it hurts.** Veterans are the most likely people to recruit
   friends, and they leave first when goals run out.
4. **Solution.** A **long-horizon goal set**, built mostly from existing
   systems:
   - **Ascension II.** Steps 11-20 with monster traits (G3) stacked.
   - **The Great Bestiary.** All 25 canonical monsters plus the wandering
     legacy monsters, with mastery per race, as a collection with
     silhouettes.
   - **Dynasty records** (G7).
   - **Seasonal ladders** with cosmetic-only rewards.
   - **Nav's deeper circles.**
5. **Player-facing behaviour.** A "Long road" page that lists which of these
   is next for the account.
6. **Client.** The page and the collection grids.
7. **Server.**
   - Ascension II step definitions.
   - Wandering-monster spawns.
   - Collection counters (the Codex exists).
8. **Data.** Additive.
9. **Economy and balance.** Cosmetic-first, so low.
10. **Dependencies.** G3, G7.
11. **Complexity.** L.
12. **Expected impact.** High for the top 3 accounts, who are today's whole
    community.
13. **Success measure.** The 30-day activity of accounts past 20 rebirths.
14. **Test.** Unit tests per step; a fixture with an endgame account.

---

## 12. FolkIdle's identity

**Strongest existing features** (Judgement):

1. **The painted folklore art.**
   - Banners, monster portraits, the village map and the Chernobog duel.
   - Phase 1 scored it 9 out of 10.
2. **The household that ages and breeds.** No mainstream idle RPG makes the
   player's characters grow old and the family continue.
3. **Races earned from the folklore's monsters.** Beat the region boss and
   a Vila or Vodnik family joins the village.
4. **The world boss duel.** The best screen in the game: one picture, one
   question, three choices.
5. **The Slavic and Central European calendar.** Samhain and Yule are in;
   the calendar has many more.

**What FolkIdle should be known for:**

> **"An idle RPG about a family, not a hero."** The player raises a
> folklore household across generations. Each generation fights a little
> further into the old forests, and each ancestor's life is remembered.

**Answers to the questions asked:**

- **What makes a new player curious.** A painted village where the
  characters visibly work, and a first fight that already runs. On day 1, a
  Vila family joining after the first boss.
- **What makes a player stay.** Their household:
  - children with inherited strengths;
  - an elder about to retire;
  - an expedition coming home;
  - this week's Omen favouring their Draugr.
- **What makes a veteran proud.**
  - A deep family tree with six races.
  - Named ancestors with epitaphs.
  - A Transcendent heirloom passed down four generations.
  - A dynasty record.
- **What players show their friends.**
  - Their family tree.
  - Their village.
  - A Chernobog duel result.

  Each needs a share card (S, later).
- **What a generic idle RPG does not offer.**
  - Ageing and generations.
  - Folklore races as earned family members.
  - Rebirth as inheritance rather than a reset.

**Phase 3 elaboration.** G section 5 works this identity out as a full
cycle (race, ageing, children, traits, active characters, village, rebirth
as the handover), with what it offers after 100, 500 and 1,000 hours. G
section 9 compares it with two other directions (the climb, the home) and
recommends the family as the spine, the climb as its activity and the home
as its stage.

**Creative direction:**

- **Keep the painted, candle-lit European folklore look.**
- **Move the UI chrome toward the duel screen**: one big picture, one
  question, few large choices.
- **Every new feature should answer "what does this do for the family?"**
  If the answer is "adds a multiplier", it is not a FolkIdle feature.
- **Avoid** generic mobile-game chrome:
  - neon gradients;
  - sale banners;
  - battle-pass styling.

  The Chronicle pass should look like a book, which matches its name.

---

## 13. Limits of this analysis

- **No real-player observation.** The funnel cohort is too small to use
  (C section 2).
- ~~No build-diversity simulation was run.~~ Closed in phase 3: G
  section 2. Still open: the value of loot luck as loot, and walls with
  potions, pets and tree included.
- ~~Materials flow, Great Works, the Shrine, the seasonal boss and
  mentorship were not analysed.~~ Closed in phase 3: G section 3.
- **The overnight `vw` run was in progress** and is not used here (nor in
  phase 3).
- **The economy numbers are 28 days of three accounts.** They describe
  these three, not a population.
