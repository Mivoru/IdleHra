# FolkIdle Next Steps Backlog

Status: living document. Numbered items are independent units of work;
number order is priority order within a category, not a strict dependency
chain unless stated. Remove an item when it ships; do not renumber the
remaining items (a gap is fine and preserves historical references in
commit messages/PRs).

Most sections below predate the web client and describe Unity work. The
dated handoff immediately following is the live one.

**For the NEXT block of work, see `docs/TASK_BOARD.md`** - tasks with
acceptance criteria. Tasks 1-13 (written 2026-09-01 through 2026-09-10) are
closed. **Tasks 14-23 (added 2026-09-17 from a GitHub Copilot audit) are the
current front of the board** - see that section's own status line for which
are done, which are ready to pick up, and which need a planning pass first.
This file remains the record of what happened and why; the board is what to
do next.

---

# 2026-12-08 - the painted village ships, dies under the CSP, comes back

**Deployed.**
- #517 (client 1.138.0, OTA 1.0.2214, main caf5d7bb): the five village
  branches merged with main - painted map, building stages, drag to arrange,
  decorations with a shop and storage, paths, Samhain event decor at
  1,000 / 2,000 pumpkins. Three additive migrations (`AddVillageBuildQueue`,
  `AddVillageLayout`, `AddVillageDecorations`); backup taken first
  (`folkidle-20261208T180136Z.dump`). Builders/queue flags OFF in production
  (`Village: builders 1, queue off`); flags-on test passed locally, enabling
  them is the owner's call (`FOLKIDLE_VILLAGE_BUILDERS=2`,
  `FOLKIDLE_VILLAGE_QUEUE=on` in `ops/oracle/.env`, restart).
- #518 (OTA 1.0.2216): the map showed "could not start on this device" for
  EVERYONE after #517. Production sends `script-src 'self'` with no
  `'unsafe-eval'`; Pixi v8's WebGL renderer needs `pixi.js/unsafe-eval` there.
  Every local check had passed because the vite dev server sends no CSP.
  `contentSecurityPolicy.test.ts` now ties `pixi.ts` to the Caddyfile policy.

**Fixed in the checks.** `exercise.mjs` registered the market history
listener inside `want('forge')`, so `EXERCISE_ONLY=market` failed with "could
not price the picked piece" on a working game.

**Owed.** The overnight release comparison (`ops/village-release-overnight.sh`)
and `check:overlap`, both still unrun; CI's server suite passed on #517.
One flaky CI test seen: `Test_ChatEngine_BlockedListener_DoesNotReceiveWorldChat_WhileBystanderDoes`
(passed on rerun, server untouched).

**Next: TASK_BOARD task 139** - the owner's redesign list for the map (no
placeholder flash or path flicker, no automatic paths, painted path textures,
clamped pan with a backdrop, one edit mode with long-press, movable decor,
animated bonfire and fountain, the crowded button row).

---

# 2026-11-21 - overnight run: quest line, art, bots, splits, measurement

The owner asked for a night of autonomous work: cleanup and structure,
badly cropped monster art, bot realism, a stats overview with the best way to
play, and the tutorial. What shipped and what waits:

**Deployed (1.0.2002 and 1.0.2010, no migrations).**
- #461 quest line from 13 to 17 steps (missions, dungeon, builds, Nav), each
  on a durable server fact; Delve opens at level 5 or the fee.
- #462 five monsters redrawn (Gray Direwolf, Mountain Bear, Forest Dryad,
  Alpha Wolf, Malakor). Rock Giant and Ember Elemental, left as copies of
  other monsters when the Gemini spend cap stopped that batch, got their own
  drawings on 2026-12-20 (`mon_rock_giant` v1, `mon_ember_elemental` v2).
- #463 #466 bots: duel world boss, free Delve run, daily missions, Chronicle,
  Nav; no logout in the middle of a gathering or fishing trip.
- #464 #465 `NetworkBroadcastSystem` (13.9k lines) and `SimulationEngine`
  (7k lines) split into partial files, moves only. Source-reading tests go
  through `PartialClassSource`; see CURRENT_IMPLEMENTATION_STATE 2.2 and 7a.

**Open, waiting for the owner.**
- #467 world boss damage milestones x2.5 (7.5k ... 750k): prod strikes are
  13k-43k, so the old ladder was cleared in a day.
- #470 the first Order ("fish when the larder runs dry") from level 1 instead
  of 20. Every casual and idle bot starved on its first nights; see
  `docs/design/PLAYER_PATH.md`, Open findings.
- Late gold has no sink (bots 11-70 M after a week, prod top account 15 B).

**Measurement.** `server/FolkIdle.Bots/measure.ps1` runs one game week in
lockstep with production's flags in about two hours;
`analyze-stalls.py` reports stalls and median level curves. Results and the
best order to play are in `docs/design/PLAYER_PATH.md`; every stat the
registries hold is in the generated `docs/architecture/STATS_TABLES.md`,
which CI keeps in step with the code.

**Trap found on the way.** `OfflineCombatParityTests.Character()` builds a
character with 50 + growth in every attribute. A real character gets seven
points a level to spend, so at level 7 it has about 40 in total and a
fifth of the armour. Parity holds, but a balance number taken from that
helper describes a much stronger character than any player has.

---

# 2026-11-20 - the Delve's daily pull

The owner noticed that two of the three players had almost stopped running
the Delve: about 9 and 6 runs in 47 days, and one Deep run each. It paid only
diamonds, which they had nothing to spend on, and each run is eight floors of
clicking. The owner picked three changes:
- **The day's first run is free.** `PlayerRecord.DelveFreeRunDayKey`. A free
  run pays no consolation gold, because the consolation is a share of the fee.
- **The day's first walk to the bottom** pays a Gold loot chest
  (`LootChestSource.DelveBottom`) and one ticket per dungeon gate, up to
  `BonusTicketCap`. Stored in `PlayerRecord.DelveBottomRewardDayKey`. It pays
  once a day, so a cheap fee cannot farm chests.
- **A new weekly-deepest Deep floor (10+)** also pays Nav Souls: one Circle-1
  descent's worth at the player's own record
  (`NavRules.SoulsForOneDescent`), and only if they have a Nav row.
- **Auto run** (`POST /api/v1/delve/auto`, `DelveEngine.AutoRunAsync`). It
  plays the ordinary Start, Door and Bank acts, choosing the best door the
  view shows. A hidden door is valued at its average over the four
  attributes. The run banks rather than ride the last lantern on a door below
  55%. It never descends into the Deep.

---

# 2026-11-20 - the diamond ledger, and the diamonds it found missing

`diamond_daily` (PlayerId, Day, Reason, Gained, Spent) is written by a
TRIGGER on `PlayerRecords."PremiumDiamonds"`, not by the ~20 writers, so a
writer nobody remembered still lands - as `unlabelled`. Writers only label
the change: `Engine.DiamondLedger.LabelAsync` inside their transaction, or
`LabelSql` in the same command when there is none. Query it the way you
query `gold_spend_daily`.

Its first run found a real loss. The checkpoint wrote the payload's diamond
balance back as an ABSOLUTE, so any diamonds an engine added to the row while
the player was online (Delve bank, Deep record, loot chest, guild war, the
checkpoint's own lifetime deeds, a purchase) were overwritten at the next
flush: `delve +20, checkpoint -20`. Some engines had been patched one by one
with a BillingSync; the rest still lost them. The tick's own drops now ride
`TickStatePayload.PendingDiamondDelta` (the village-delta pattern: zeroed at
RequestFlush, handed back by a failed ack, carried across a reload) and the
checkpoint ADDS it. `DiamondLedgerPostgresTests` pins both.

**Standing trap:** never write `player.PremiumDiamonds = <payload value>`.
The row is the truth; the payload's `PremiumCurrency` is the screen's copy.

---

# 2026-11-19 evening - every depth of Nav pays

Owner: a reward for every depth. First clear of a depth (per Circle): gold
(10 min income x Circle) + Bronze chest; every 5th Gold; every 10th Ancient +
10 diamonds x Circle + a ticket per dungeon gate; depth 50 +50 diamonds.
Replaces the 10/25/50 milestones; old depths back-paid once
(`NavProgress.DepthRewardsVersion`, migration `NavDepthRewards`). Measured
against the gear the players already get (750-1,300 Legendary+ a week):
under 5%. Numbers in `docs/design/NAV_DEPTH_PASS_2026_11_19.md` ("Every depth
pays"). Workshop prices unchanged - the owner tunes after a week of real runs.

# 2026-11-19 afternoon - Nav second pass: spirits, banes, the week, outward research

**Read `docs/design/NAV_DEPTH_PASS_2026_11_19.md`.** Owner: fix every
weakness of the first Nav, build the spirits after all, and decide - with
measurements - whether Nav should reach combat XP / gold / drops.

- **Spirits of Nav:** best 3 (6 with Ancestors' call) adults outside the
  slots; aptitude points above 20 add damage/health/speed/Souls.
  `NavEngine.LoadBenchAsync` (SlotIndex outside 0-2, AgePhase >= 1, not in
  escrow).
- **Banes:** ten Workshop entries with `Guardian`, locked until that guardian
  stops a run (`nav_progress.GuardiansMet` bit). 150 Souls base, 15 levels,
  -4%/level, 75% clamp after Root-craft.
- **Weekly omen** (one guardian x1.5 rule, x2 Souls) and **weekly board**
  (`Week*`/`PrevWeek*` columns, paid on the next GET by
  `NavEngine.SettleWeekAsync`: Ancient/Gold/Silver chest if 2+ descended,
  title "Deepest of the Week").
- **Research: nine lines.** Outward ones (Veles' bounty gold, Memory of the
  dead XP, Mokosh's thread luck) open with Circles 2/3, 10 levels per Circle;
  read by the tick from `NavBlessingsCache` (player id -> levels, loaded at
  start-up, like `GuildBonusesCache`). Gold is a factor in
  `CombatGoldReward.FactorsFor` (`Nav`), XP in `LiveKillXpMultiplierPct`,
  luck in `LiveCombatStats`.
- **Frames of Nav** (4, bound, Souls, `CosmeticSource.Nav`), art in
  `client/Assets/Images/SpritesWeb/Frames/frame_nav_*.webp` (Gemini
  `pframe_nav_*`, keyed and normalised to the Wardrobe frames' hole).
- Migration `NavDepthPass` (8 additive int columns on `nav_progress`).
- Measured: 14 simulated days per account on the restore (doc above).

---

# 2026-11-19 night - Design audit, the int damage ceiling, the Descent into Nav

**Read `docs/design/AUDIT_AND_ENDGAME_2026_11_19.md`.** Owner brief: fix the
login popup overflow, audit every screen in both themes, measure power and
progression, propose an endless endgame (The Tower-like).

- #436 login week tiles no longer overflow at 360-390 px. #438 four audit
  defects (build cards used `.slot`, the icon-socket class; coach pill under
  the Chronicle bubble; World Boss title chips; "Beat the boss before").
  #442 News from **Ancient** up (owner, was Relic) + server art falls back to
  initials. #441 client 1.97.1.
- **#437 the blow was an `int` of milli-HP.** BestHit 2,147,483 on two accounts
  = the ceiling; war multipliers could wrap it negative (heal the monster);
  `HuntingProjection.Landed` went negative and `/api/v1/combat/projection`
  answered 500 for Mivoru. Now `long` (`SimulationEngine.WholeHitPoints`
  clamps only the wire int). Also fixed `AShieldWheelOrder...`, red on main
  since 2026-11-16 (`TreeStrikeFromUtc`).
- **#440 the Descent into Nav. Owner APPROVED 2026-11-19** (Souls, the gold
  research, the numbers; tune after a week of real runs) and asked for it to
  go public only when polished. Production runs `FOLKIDLE_NAV=on`
  (`ops/oracle/.env`); the flag stays as the off switch. NavRules /
  NavSimulator / NavEngine, table `nav_progress` (additive), `/api/v1/nav*`,
  `Nav.svelte`, exercise section `nav` (27 checks).
  - **Own guardians** (owner): ten servants of Nav with one ability each
    (Upir, Strzyga, Mora, Will-o'-wisp, Lady Midday, Navka, Psoglav, Kikimora,
    Drowned One, Black Hound) and Veles every 25th depth (x1.8 health, x1.2
    blows, triple Souls). NOT in `monsters.json` (the regions' 25); all fight
    with Malakor's armour. Art: `client_web/public/nav/*.webp` (Gemini,
    `tools/assets/gemini.json` ids `nav_guardian_*`).
  - Polish: depth-by-depth playback, "stopped by X" + a hint per ability,
    expected depth per character (median of five seeds), "Deepest in Nav"
    board, titles (Veles' Guest; Circles 2/3/5), News on a new Veles or
    Circle, a menu dot when all 12 descents wait, bestiary, wiki.
  - Calibrated on a local restore of the 2026-11-18 backup: first build
    Mivoru 40 / (pro)boss 15 / Tomda 13; with guardians Mivoru 35, (pro)boss
    10-11, Tomda 9-16 - mostly Malakor's armour on every depth, see the
    Modul note above `NavRules.WardenEvery`.
  - Spirits of Nav were first postponed (owner suspected breeding only looks
    fast), then asked for the same afternoon - built in the second pass
    above.
- #444 the Chronicle level is a header chip on a phone (owner approved); a
  desktop keeps the floating bubble.

**Measuring production locally (how this audit did it):** restore
`D:\FolkIdleBackups\dumps\<latest>.dump` into a throwaway `postgres:17-alpine`
on port 5433 (the dev container is too old for the dump format), give the
accounts you want the dev fixture's password hash, run the server against it
with `REDIS_CONNECTION=localhost:6380` (a separate Redis - player ids collide
with the dev box's cache) and read `/api/v1/character/stats` and
`/api/v1/combat/projection` as them. Never point it at the real box.

Owner answered section 6 of the audit doc on 2026-11-19: Nav on, numbers
kept, Chronicle into the header; spirits of Nav postponed.

---

# 2026-11-14/15 night - World boss duel; region-2 catch-22; branch cleanup

**Read `docs/design/WORLD_BOSS_REWORK_2026_11_14.md`.** The owner asked for the
shield wheel to be replaced. Six proposals were written; four model evaluators
(Fable, Sonnet, Haiku, Opus), each seeing only the brief, picked **P4 + P6**
unanimously: your character fights Chernobog and you make three calls (Guard /
Strike / Evade) against named moves; the right answer depends on the move, the
build's stance and the omen of the day.

- **#418 (client 1.90.0)**: `BossDuelRules`, `BossDuelService`, routes
  `/api/v1/worldboss/duel` + `/duel/call`, tick quote
  (`WorldBossTickCoordinator.DrainDuelQuotes`), `BossDuel.svelte`, three
  ElevenLabs SFX (**not yet heard by a person**). Flag
  `FOLKIDLE_BOSS_MINIGAME=duel` (box `.env`; was `wheel`). The wheel code stays
  behind `wheel` until the owner has played the duel - then delete
  ShieldWheel*, the plate UI and the wheel exercise blocks.
- Economy kept: M 1.0..2.0 (ledger: random 1.36-1.45, best 2.00).
- **#417**: a region boss opens the next region's gathering
  (`GatheringReach`), owner option A for the region-2 catch-22.
- Branches: 266 local + ~390 remote merged branches deleted; three WIP
  snapshots kept as tags `archive/*`; night worktrees removed after copying
  `bot-runs/` to `D:\FolkIdleBackupsot-runs\`.

Then **#419** (DEPLOYED 1.0.1882): the Black Serpent's intro opens once per
encounter after the 25% line (localStorage `folkidle.serpentSeen.<endEpoch>`);
`exercise.mjs`'s new-account proof plays a practice duel; `screens.mjs` has a
`World Boss · duel` destination for the geometry checks. **#420**: smoke closes
the serpent intro (production was at 8.2% HP that night); `check:perf` samples
the duel. Verified that night: server suite 2288/2288, full exercise 443/444
(the one red was the wheel's practice button, fixed in #419), clipping 0 of
32 x 3, safearea 0/64, perf in budget, production smoke 32/32.

**Owner questions:** section 7 of the design doc - delete the wheel, the Forge
meter (cosmetic vs damage burst), and three SFX nobody has listened to yet.

Open: the Forge meter (P6's shared moment); re-measure the HP factor after the
first duel week (Mon 2026-11-16 is also the first TreeStrike week, so both
change at once - read the Mon/Tue strikes before blaming either).

---

# 2026-11-13 - Lineage and rebirth overhaul; game review

**Read `docs/design/LINEAGE_REBIRTH_OVERHAUL.md`** (decisions, numbers, what
existing players get) and **`docs/design/GAME_REVIEW_2026_11_13.md`** (where the
game loses players; four questions for the owner). Branch
`claude/lineage-overhaul`, client 1.60.0, one additive migration
(`characters.BornAtEpoch`).

Measured first, on production: both 20-rebirth accounts sat at aptitude 21-23
under a ceiling of 50 (the climb past the village was +0.2-0.33 a generation);
villagers were spread over six races while pairing needed one race; a newborn
needed a working slot for an hour to grow up; Legacy Shards (40k-55k banked)
had no client to spend them on; rebirth refused past 20; 11 of 16 accounts
never left level 1.

Built:
- **Any two races pair**; the child's race is picked (high nibble of
  `BreedingSelectionMask`, no packet change; preview `ChildRaceOptions`).
- **A selected aptitude always grows** (`BreedingAptitudes.SureGrowth`: +1, +2
  while 10+ below the limit; never falls); unselected ones get a 50% catch-up.
  20 -> 50/50/50/50 in a median of 24 generations (`BreedingClimbTests`).
  Selections 1/2/3 at Grounds 1/4/7.
- **Children grow up on their own** (`ChildGrowth`, settled on read: login,
  breeding, Hall, roster, suggest). Rows born before the column read as grown.
  The shutdown age flush is forward-only now (it could demote a promoted child).
- **Best matches**: `BreedingMatchmaker`. Since 2026-12-24 the player says what
  the next child is for (stronger blood, fighting, gathering, the blood goal) and
  `BreedingAdvisor` ranks by it: `GET /api/v1/breeding/advice` gives the best pair
  in the family and the hero's partners; `/suggest` stays for older apps.
  `BloodWorth` says what a person's blood gives at work (birth card, Hall).
- **Rebirth unlimited** (`RebirthRules.BloodlineRebirths` = 20 only for the
  ceiling); shards = level^2/2; titles at 20/30/50 (at-or-past, idempotent).
- **Ancestral Boons** = the old legacy perks, retuned (XP/gold +25%, damage
  +10%, ~74,600 shards to max all) and given a panel on the Rebirth screen;
  result codes 73-75 replace silent refusals.
- **Deeds chapter VI, The Long Blood** (a sixth Seal: +2 skill points).

Verified: full server suite (see the PR), client vitest 879+, exercise
sections breeding/rebirth/ancestors 62/62 and a full run 418/421 before the
script was updated for the new rules, check:touch clean, check:clipping only
the pre-existing Combat finding.

Same night, also DEPLOYED: #338 as 1.0.1685 / client 1.60.0 (backup
`folkidle-20261113T001850Z.dump`), #339 **Rebirth Trials** (Want, Slow Hand,
Frailty, Iron - chosen at rebirth, finished by the rebirth that ends that life,
each pays once) and **life records** as 1.0.1687 / 1.61.0 (backup
`folkidle-20261113T011439Z.dump`), #340 the **Fastest lives** leaderboard tab
(1.62.0). Design doc sections 7-8. Correction recorded in the review: most
nameless level-1 accounts on production are `smoke:screens` guests.

Later the same night, DEPLOYED as 1.0.1703 / client 1.65.0 (backup
`folkidle-20261113T041225Z.dump`): #341 Hall bench nudge, #342 the Home
**Your road** card (`JourneyBoard`), #343 its Dungeon row reads the per-gate
`DungeonProgress` rows, #344 a **fielded child grows up on the live payload**
(`ChildGrowth.AgesThisTick` / `AgeTicksOnLoad`), #345 the **Best blood this
week** leaderboard (`BloodlineWeekBoard`, glory only).

**Dead-column trap:** `PlayerRecord.DungeonBestStage`, `DungeonTickets`,
`DungeonTicketDay` and `DungeonFirstClearMask` are pre-rework columns that
nothing writes. The Dungeon lives in `DungeonProgress`, one row per gate. A
review finding ("the endgame accounts never played the Dungeon") came from
those columns and was wrong: on production the gates stand at 5-13.

Then, same morning: #347 Stats tab **Lifetime bonuses** (1.66.0); #348 a
390px walkthrough - the breeding lab preselects the strongest free hero, the
rebirth road folds to the next four steps, and the Rebirth screen **warns when
the best blood would not carry** (1.67.0); #349 the same warning in the Hall
and **Boons bought several ranks per command** (`RequestedSlotIndex` = ranks,
`LegacyStoreEngine.RanksAffordable`) (1.68.0, 1.0.1716); #350 copy fixes,
build-cache cap in `deploy.sh`, task 37 re-measured. On production the owner's
account had a 75 outside a marked ten whose weakest was 46 (Tomda 60 vs 57).

Late morning: #351 **Swap the marks** (Hall, one tap), #352 **keep a better
child at birth** (birth banner) (1.69.0); #353 **What's new digest** - one
line per release when four or more are waiting; #354 **aptitude milestones**
(owner decision: four aptitudes + milestones at 30/40/50 - crit damage,
gathering yield, block, kill gold; `AptitudeMilestones`, design doc section 9)
(1.70.0).

Endgame content (owner brief: what keeps endgame players busy; proposal
`docs/design/ENDGAME_CONTENT_2026_11_13.md`, owner approved C and A only):
- #355 **Ascension says what it pays** - it already paid a chest a step and
  +2% region damage at step 10, but the panel, Wiki and quest line said
  "cosmetics only"; Your road gets an Ascension row.
- #357 **Expeditions** (1.71.0, additive migration `Expeditions`): benched
  grown ancestors go 4/8/12 h for one loot chest of the top region; 2 slots,
  3 from Breeding Grounds 8; away = cannot be fielded (AssignSlotAsync) or
  bred (cooldown raised to the return). Dev return:
  `/api/v1/expeditions/dev/return` (routes under `/api/v1/dev/*` are taken by
  another handler first). #358 Your road leads with it; #361 titles at
  10/50/100 claimed (`ExpeditionsClaimed`, additive migration; 1.72.0).
- #362 **Dungeon next-stage forecast**: one no-dodge run of the server's own
  simulator per gate (the floor of a live run).
- #359 Chest Worn list clipped at 1500px (grid `minmax(0,1fr)`); #360 flaky
  step-down parity assertion (mode of a 3-3 split) fixed.

Not built (owner did not pick them): B bounty board, D endless dungeon, E
weekly modifier, F paragon/second prestige.

Then: #364 Wiki "The endgame: your long goals" table; #365 Your road's
Dungeon hint names the nearest next stage (online only, live payload);
#366 gold economy note (`docs/design/GOLD_ECONOMY_2026_11_13.md`, owner
decision); #367 Hall nudge to free expedition slots; #368 44px inline links
(check:touch 0); #369 expedition send-all / claim-all. Full exercise on main
(with FOLKIDLE_BOSS_MINIGAME=wheel and FOLKIDLE_DELVE_DEEP=on) 446/446;
check:overlap 0, check:clipping only the old Combat span. First real use:
Tomda bought Boons (gold maxed) and bred three mixed-race children within an
hour of the overhaul reaching him.

Afternoon: #371 monster portraits fit their frame - **check:clipping is 0
on every screen and width** for the first time (the Combat finding stood
for weeks); #372 a visual design pass (24 screens at 390px, 10 at 1500px,
6 in the dark scheme): stale Breeding Grounds copy now derived from
`SELECTION_UNLOCK_LEVELS`, family tabs wrap on phones (Expeditions was cut
off), Leaderboards' Deepest tab label, Forge/Codex copy. check:touch,
check:overlap, check:safearea 0; check:perf within budget. Tomda started
his first three expeditions (12 h, region 5) at 09:39 UTC.

Last of the day: #374 **a username is never an email** - the register
box was `autocomplete="username"`, so a password manager filled the login
email and maxlength cut it to 20; production account 111 has shown a
truncated email on every public board since. Now `nickname`, a warning,
and the server refuses `@`. **Owner: rename account 111** (left as is).
#375 chest reveal heading; #376 a returned expedition stands out; #377 the
rebirth let-go list is a count and twelve names (was ~290), and the 44px
inline links lost the global button rim that drew a line through the text
above them.

Evening (owner: "is it all in the handoff, docs and Wiki; audit every
feature; work till 17:00"): #379 **Wiki caught up** - Rebirth Trials and
Ancestral Boons rendered from the server's rebirth preview
(`WikiRebirthLive`), Expeditions, the three no-pay boards, Best matches,
marks, and two stale ageing lines fixed; #380 `CURRENT_IMPLEMENTATION_STATE`
section 19a (where every new system lives) + two stale lines; #381 an
ancestor on an expedition reads "away" in the breeding picker, not
"resting"; #382 **every slot plays with its own bloodline** - aptitudes,
traits and the epic mark lived on the payload as slot 1's and were never
swapped, so slots 2-3 fought and gathered with slot 1's blood; now on
`CharacterActivityState` and exchanged by `SwapRegisterWith` (1.74.0);
#383 **painted banners** (`ScreenBanner`) for Breeding, Hall, Expeditions,
Rebirth and Village, generated with `gemini-3-pro-image` against the game's
own scenes as style references (prompts in `tools/assets/gemini.json`;
ElevenLabs images still need Pro) (1.75.0).

Image keys: the env `GEMINI_API_KEY` is free tier (images limit 0); the
owner supplied a working key in chat on 2026-11-13 - **rotate it** - and
`tools/assets/gemini.mjs` reads `%USERPROFILE%/skola2025/geminiAPI/apiGEM.txt`.

Late evening (owner: "no daily board for now; the brown brick wall and
brown panels look bad - more colour and ornament, like the Yggdrasil behind
the skill tree; work till 22:00"): #385 **gold-bought expedition slots** -
two more, priced at 24 h and 72 h of the player's own income
(`ExpeditionRules.BoughtSlotPriceHours`, `LootChestEngine.GoldPerMinuteAsync`),
additive migration `ExpeditionSlotsBought` (1.76.0, deployed with a backup).
#386 **a painted scene per section** replaces the tiled `--cobble` page
background: `scene_<section>.webp` (Gemini, prompts in
`tools/assets/gemini.json`) under a dark wash, a paper wash on the light
scheme; `sections.ts` sets `--scene` because sprites come from the game
server's origin (locally: rebuild the server so `bin/Sprites` has them).
Panels are 88% opaque (no backdrop-filter - perf), carry a stitch hem in the
section colour, and a folk-diamond band under the header is masked in
`--section` (1.77.0). Underground (Delve) keeps its stones. #387 **stat
sheet and Statistics audit**: the block cap now reads the tick's clamp
(75 + `BlockCapBonusPct`, Living Fortress); Statistics said "Login streak 1"
for day 1 of the 7-day login week, "Regions done 0" for codex mastery
(1,000/100 kills) at level 93, and "Played" for online time only - all
relabelled, and Level reads the live snapshot.

Then #389 **six more banners** (Crafting, Forge, Market, Guild, Progress,
Wiki) and **panels dyed with their section colour** (1.78.0), and #390
**expedition Provisions** - gold at send time, half the trip in hours of own
income, +25 points on the better chest and a 25% Silver on 4 h trips;
additive migration `Expeditions.Provisioned`, deployed with a backup
(1.79.0). exercise.mjs spends ~108k fixture gold per run on it. #392 the
Delve's underground mood paints a cavern (`scene_underground`) and `--cobble`
is gone; h3 diamonds take `--section` (1.80.0). #393 the gold ledger labels
Respec, Refine, Expedition, LootChest and Dungeon (raw enum names before),
guarded by serverMirrors. #395 embers drift over Combat and Make
(compositor-only `body::after`, off for reduced motion and the light scheme)
(1.81.0). Full exercise on main after #394: 451/451.

Overnight 2026-11-13/14 (owner: "continue till 08:00, add your own
improvements"): #398 **Claim and resend** - one button claims every
returned chest and sends the strongest free ancestors out again; a party away
shows its local return time (1.82.0). #401/#403 expedition odds, slot counts
and aptitude growth constants are exported from `commands.ts` and pinned to
the C# in `serverMirrors.test.ts` (Wiki and the Breeding Grounds card read
them). #404 the Expeditions screen remembers trip length and the provisions
toggle in localStorage (1.83.0). TASK_BOARD 129 (flaky server tests) closed
after five consecutive green full runs (2241/2241, 8.5-8.8 min each); 111,
112, 130 and 131 measured on prod and recorded there. A lockstep rebirth night
(CRON_SCALE 8, 12 bots, 300 h) is in `docs/design/LOCKSTEP_SIM.md`: median
hours to level 50 fall from 42 (first life) to 18 and then 13 after each
rebirth.

**OWNER DECISION open: PR #402** - loot chests (and Provisions prices) price
by income from earned sources only (`GoldRewardScale.EarnedSources`), not
from sales and mail; prod effect Mivoru -28%, Tomda -6%, boss -12%. CI green,
deliberately not merged.

Daily activity board (owner's idea: dungeon, delve, world boss, auto-eat
low, children, village hints) - **owner said not now**; Home's "Your road"
card is the nearest existing thing.

Open: the owner's answers to the review's questions (now five - gold
inflation added). Gold sinks now: bought slots (one-off) and Provisions
(repeating); read the ledger's Expedition category after a week.

---

# 2026-11-03 - Lockstep bot simulation; two production defects it found

**Read `docs/design/LOCKSTEP_SIM.md` "Read this first".** The playtest bots
can now run against a server that waits for them (`FOLKIDLE_SIM_LOCKSTEP=1`,
bots `--lockstep`): results no longer depend on the speed, nights with
everyone offline are jumped, the gameplay crons run on the tick at their
production period (`FOLKIDLE_SIM_CRON_SCALE` stretches them), and every
persona now sleeps 00:30-06:30 game UTC (plus up to an hour either side;
`--no-sleep` for 24/7). 20 bots run about x160, 4 bots about x500.

Merged, NOT deployed: #313 (overnight runs in Release; the exported tick
sum no longer truncates to whole ms - in production too), #314 (lockstep),
#315, #316. Found by the 20-bot runs and fixed in production code:
- **#315: a rollback replaced the 40001 that caused it.** A Serializable
  commit that loses leaves the transaction complete; `catch { await
  tx.RollbackAsync(); throw; }` then threw "This NpgsqlTransaction has
  completed", so nothing retried or refused and SafeDispatchAsync KICKED the
  player (13 kicks in one run). All 300 rollbacks now go through
  `SafeRollbackAsync`; `SafeRollbackTests` has a source guard.
- **The flood abort closed sockets without a log line** - now `[flood]`.
- #316: one loot transaction per player and monster a cycle (`Kills = N`,
  rolled N times), not one per kill; -26% transactions early game.

Open: why a run inside Docker is slower despite a 3.7x faster database
(suspect Nagle/delayed ACK, ~50 ms per wake); phase 3 validation results
(night of 2026-11-04); P5 strategy cohorts (owner spec in the design doc).

---

# 2026-11-02 (audit) - Lost database races no longer lose mail or market matches

Branch `claude/audit-2026-11-02`, slice A of a whole-game audit. #288 taught
`SafeDispatchAsync` that a 40001 conflict is "try again", but an engine that
catches its own exception never reaches it. Counted on `main`: 100
Serializable transactions in 45 files, 29 of those files with no retry at all.

- **Mail claim (data loss).** `CommitMailClaimAsync` swallowed a conflict with
  the mail still `IsPending` from `ClaimMailItemAsync`; nothing ever cleared
  it, the list hides pending mail and the claim refuses it, so the gold,
  diamonds or item were gone until the seven-day cleanup deleted the row. It
  also sent Success before its commit. Two more ways to strand a claim: the
  tick drain skipped a player who had gone offline, and a restart lost the
  in-memory `MailClaimRequestQueue`. Now: retried per attempt, Success after
  the commit, a failed claim is released, the drain commits for offline
  players, start-up releases orphans (`ReleaseOrphanedClaimsAsync`), and the
  commit checks `IsClaimed` under its lock so a duplicate pays nothing.
- **Market matching.** `MatchOrdersAsync` rolled the whole pass back on a
  conflict and only a new placement starts a pass, so crossed orders could sit
  unmatched indefinitely. Retried now; display credits leave after the commit.
- **Refusals.** `TransientDbConflict.RefusalFor` answers a lost race with
  TransactionPending (client: "Something else was being saved at that moment -
  try again."). Applied to the catches that said GenericValidationFailure
  (limit order, fusion x2, affix reroll), BreedingFailed (breeding x2) or
  nothing at all (village recruit/dismiss/upgrade/evict, friends x4, Hall x3,
  Legacy store).
- `LostRaceRecoveryTests` stage real races (a second transaction updates the
  row, the engine's FOR UPDATE waits, the blocker commits). The three race and
  offline tests fail on the old code.

- **Codex kill batches (slice B).** `CodexEngine` dropped a whole batch -
  every player's kills for five seconds, or a whole offline window, which the
  offline catch-up sends as one event - on any failure, a 40001 included
  (its own comment said so). LoadPlayerState derives the defeated-boss mask
  and the unlocked regions from those rows, and the batch also carries the
  first-clear trophy, its chest and race unlocks. The persist is now retried
  (bounded) and the post-commit work runs once outside the retry; mastery
  level-ups were enqueued before the commit and are now staged.
  `ACodexKillBatchThatLosesARace_IsRetried_AndNoKillIsLost`: 8 kills, 5 on
  the old code.
- Slice B checked and found sound: payload fields the flush does not write
  (324 fields cross-checked; the rest are derived at login from durable rows
  or written by their engines), the loot failure path (raw-SQL outbox, so a
  failed context's tracked entities are never re-saved), Boss Ascension /
  challenge / level-chest grants (ReadCommitted, failures told), village
  production (own retry), shutdown flush (SIGTERM + 60 s grace period).
- **GDPR erasure (slice C).** `CompliancePurgeEngine` locks PlayerRecords FOR
  UPDATE (Serializable) while the session that asked may still have a
  checkpoint on the CheckpointWriter for the same row; a 40001 rolled the
  purge back with one console line and nothing asked again, though the session
  had been closed as if the account were gone. `PurgeWithRetryAsync` waits for
  the player's queued flushes, retries (3), and logs an account that survives
  as needing erasure by hand. Race test fails with one attempt.
- **Chest sell/bin and the sweep (slice A rest).** A lost race came back as
  `NotFound` ("it is gone") for a piece still there; a failed sweep came back
  as an empty SUCCESS ("Sold 0 pieces"). `ChestActionResult.Busy` and
  `BulkRemovalOutcome.Failed/LostRace` now say so, the REST handlers retry on a
  fresh context, and Chest.svelte finally shows the reason the server always
  sent (locked, worn, gone, try again) instead of one generic line.
- **The Delve** REST actions are retried on a conflict (each is one
  transaction on its own context); a 40001 was a 500 the client reads as
  "could not reach the server".
- Checked and left: world boss strikes are serialised in-process by
  `_snapshotGate` (conflicts only with other writers - low risk); background
  worker loops all wrap their bodies in try (chat's dispatch loop builds
  packets outside its try - a null announcement would stop chat, no producer
  found that sends one); guild engines not reviewed (Guild Wars hidden).
- **Silent refusals (slice D)** are UX-sized, not stuck buttons: the client's
  `commandInFlight` releases after 3 s and the screens that matter pre-check
  (recruit shows `RecruitBlockedReason`). Left as is: dismissing a newcomer and
  a refused mail claim still answer nothing.
- **Task 119 is a checker bug (slice E).** `safearea-check.mjs`'s
  `markPinned` tagged `display: contents` boxes (Game.svelte's
  `main.screen-main`, an all-zero rect that never "moves"), and `intrude()`
  asks `closest('[data-sa-pinned]')` - so every element on every screen was
  judged as pinned to the glass. Fixed: 49 of 62 -> 0 of 62. Negative control:
  with body's bottom padding removed it still finds 3 real ones. Also fixed:
  `clipping-check` measured SVG children past their own svg's clip (the shield
  wheel's rotated `<g>`), and Wardrobe's "x5" button was 37px wide.
- **exercise's event section** crashed whenever the run began out of season:
  `/dev/event` switches the event on mid-run and EventIntro opens over the
  chip (7 of 7 runs correlated). The step now closes the intro it causes.
- `exercise.mjs`: the Ironbark brew checks demanded exactly +1, but a craft
  can yield an extra unit (`MasterArtisanExtraUnits`); the spare then broke
  the next run's shelf check. Both now accept the extra unit.

**Still open from the audit:** guild engines (contribution, logistics, raid,
war, matchmaking) were not reviewed for the lost-race pattern; dismissing a
newcomer and a refused mail claim answer nothing; mail's display gold is added
on the tick before the claim commits, so a claim that finally fails shows too
much gold until the next login.

---

# 2026-11-02 - The bot plays every system; the conflict kick fixed; rebirth experiment ready

**Live:** 1.0.1557 / client 1.53.0. #285/#286: the chest's bulk sell and
auto-sell reach Mythic (Relic+ still never). #288: a Postgres 40001 conflict
no longer force-disconnects the player - ChangeActivity and Potions.Stock
retry (TransientDbConflict), any other command is refused with
TransactionPending ("try again"); Login keeps the kick.

**Bots (#287, dev only):** the playtest bot plays the whole game and decides
attributes, skill nodes and gear with `POST /api/v1/dev/projection/whatif`.
`MaxTickSpeed` 200; x100 matches x20 milestone for milestone. The overnight
x200 run (63 game days): region 4 at 4.5 days, region 5 at 31, 16 rebirths
in 61, dungeon pushes stalling at stage 5-8.
`docs/architecture/PLAYTEST_BOTS_REPORT.md` section 0 has it all.

**Update 2026-11-03:** the rebirth experiment (eager vs patient, report 0.6)
RAN overnight at x200 (61.7 game days, old offline model - see 0.6.1). The
patient combination (later rebirth + whole kit kept) beat eager on every
axis, but timing and gear are confounded, so no rebirth rule changes.
Read from its logs: the dungeon stall at stage 3-4 is the region gate
(stage N needs the region-N boss), not a regression; the idle bot stuck at
level 4 was the bot's login spending 5 of a check-in's 6 wall seconds
waiting (fixed). Next nights: a casual + idle run at x20, then the controlled
2x2 experiment (report 0.6.2; personas and `--seed` are built).

---

# 2026-11-01 (afternoon) - Real population, playtest bots, the starter kit

**The player count was mostly our own smoke test.** Production showed 69
accounts active in the last 7 days, but 66 of them were guests made by
post-deploy `smoke:screens` runs (level 1, 0 XP, nameless, ids 163-228, one
per deploy). Only 3 people play: the owner (Mivoru), Tomda and player 108.
Only those 3 have beaten the region-2 boss, so only they can open the
dungeon. Tomda cleared stages 1-4 on all three gates with no losses, so
"nobody has cleared stage 1" was a population problem, not a balance one.
Balance cannot be measured with players at n=3.
- **#276** `smoke:screens` reuses one guest (device `e2e-smoke-guest-v1`,
  production id 229); `--fresh-guest` makes a new one. The 66 old guests were
  deleted with the owner's yes, after backup `folkidle-20261101T161642Z.dump`.
  13 accounts remain.

**Playtest bots** (#277, #278, #280, #282, #284) stand in for the missing players:
`server/FolkIdle.Bots` (see its README). Headless guests play over the web
client's own WebSocket + REST surface, on a dev server sped up with
`FOLKIDLE_TICK_SPEED` (dev tools only, max 20, `TickPacer.ResolveTickSpeed`).
There are three personas: optimal, casual (8 h check-ins) and idle (24 h). A
run writes `milestones.csv`, `events.log` and `summary.md` (median game hours
per milestone).
- **Trap fixed on the way:** the snapshot broadcast, and the anti-cheat
  challenge it carries, ran every 10 TICKS. At x10 the answers spent the
  wall-clock token bucket ten times a second and the socket was aborted as a
  flood after about 4 s, with no log line. It now runs every `10 x speed`
  ticks (1 Hz wall). At speed 1 nothing changed.
- **24 game hours** (3 optimal bots, x10, old ten-fish kit): level 10 at
  1.8-1.9 h, level 15 at 4.5-4.7 h, level 20 at 7.7-8.0 h, level 25 at
  11.4-12.7 h, level 30 at 16.2-20.1 h, end at level 32-36. The region-1 boss
  fell at 6.8 / 9.5 / 14.3 h. Two fishing trips each, at most one death. The
  server kept 100 ticks/s for 2.4 h (0.03% dropped, tick p99 0.41 ms).
- **The region-2 catch-22** (the run's main finding): no bot ever fought in
  region 2, even at level 30 with region 2 open since level 18-28. A location's
  fishing opens on the first kill THERE (`ApplyKillProgression`), and on
  region-1 fish every region-2 monster projected "you would die" (first
  monster: a 3.9 s kill, about 874 fish/h). #282 makes the bot scout one fight.
  Whether the game itself should open a region's fishing when the previous
  region's boss falls is measured next, as an owner decision.
- **GameClock (#284):** 149 of 224 `UtcNow` sites read a game clock that runs
  at the tick multiplier. That covers offline, daily keys, expiries, village,
  events, mail and market. It is the wall clock at speed 1, so production is
  unchanged. Casual and idle bots now really log out. A fast clock writes
  future timestamps, so bot runs use a throwaway `folkidle_bots` DB
  (`new-bot-db.ps1`).
- **Full write-up:** `docs/architecture/PLAYTEST_BOTS_REPORT.md`. It covers
  all three runs, x10 against x20 (they agree), the x100 estimate (not run, at
  the owner's request), the bot's mistakes and missing systems, and the next
  steps.

**GDPR purge never worked** (#281): it deleted from "PasswordResetTokens"
while the table is `password_reset_tokens`, so every erasure request rolled
back with one console line. Found while running the same sequence by hand to
delete the smoke guests. The delete now goes through EF, and
`CompliancePurgeTests` covers it.

**The starter kit** (#279): a new account had 10 fish. Measured with the new
`ProgressionRateTests.TheStarterKitWinsTheFirstFights` (the real kit: the
fish, the claymore, auto-eat at 30%), at about four fish a Field Mouse:
1-2 kills, 93-186 XP, still level 1 when the food ran out. After that it got
0 kills without food until it found fishing on its own. The owner raised the
kit to **40** (6-7 kills, level 2 before the first fishing trip).
- **Two checks had not measured a new player:**
  `TheFirstMonsterTakesAboutSeventyFiveSeconds` stocks 1,000,000 fish, and
  `exercise.mjs` only checked that the tutorial POINTS at the fight. The
  new-account block now presses Fight and waits for a kill in
  `/codex/snapshot`.
- `/codex/regions` `CurrentKills` is the MINIMUM over a region's regulars,
  each needing 1,000 for completion. It reads 0 until every regular has been
  fought. This is correct, but it is not a kill counter.

---

# 2026-10-31 (autonomous run) - What shipped, what is open

Owner away ~6 h with "decide by your own recommendation, deploy when CI is
green". Every own decision is written in the design doc it belongs to
(`docs/design/HERBS_POTIONS_ASCENSION.md` 1.2a, `docs/design/CHESTS_DUNGEONS_DIAMONDS.md`
2.7 and 5.8).

**Deployed** (backups taken before each, in `~/folkidle-backups`):
- **1.0.1472 / client 1.47.0** - #250 herbs + potions complete (shelves, three
  slots, offline stretches, measured effects: Ironbark cut to 6%/9% because
  +15% armour broke the region 1-3 walls), herbs in every loot chest, quest
  step 6, **larder race fixed** (restocking restored eaten food, unloading
  duplicated it); #254 unused chest clips deleted.
- **1.0.1482 / client 1.48.0** - #255 Book of Deeds is the one list
  (Getting started = quest line, Closest to done); #256 one reward table
  5/15/40/100, Alchemist achievement, Delve 60 -> 80, inheritance option B
  (10 x 4%, 100 x 1.25^level), offline + Legendary achievement cards.
  NON-additive `DiamondRework` migration: tiers remapped, inheritance levels
  ceil(old / 2) - verified in production.
- **1.0.1486 / client 1.49.0** - #257 the Equipment Dungeon (5 waves + Baba
  Yaga, 15 stages, tickets 2/day cap 4), calibrated on a production copy:
  stage 10 = Malakor A10 x0.24; owner's character clears 9, maxed profile 10.
- **client 1.49.1** - #259 the dungeon is **hidden from players again** at the
  owner's request (it is far from how it should look): non-admin accounts get
  a closed lobby and a refused run, the menu entry shows only to admins. See
  `CHESTS_DUNGEONS_DIAMONDS.md` 2.7 for how to lift it.
- **Dungeon rework, slices 1-2** (owner's direction 2026-10-31, still
  admin-only): three gates (XP / Gold / Equipment) with a stage field each,
  Koschei and Zmey with their four abilities, per-gate tickets in the new
  `DungeonProgress` table (additive migration `AddDungeonProgress`), XP and
  gold paid as minutes of the champion's own income, and the run played back
  as a scene with painted gate and boss art. Plan and the next slices (swipe
  dodges + run-long bonuses on a server-side run session, sweep, roster up to
  three): `CHESTS_DUNGEONS_DIAMONDS.md` 2.8.

**Open, in order:**
1. **thorns_pct - ROLLED again (2026-11-01, client 1.51.0)** at half its
   first size (1-4.2% on the chest, `10, 8` like crushing blow). The parity
   cause was fixed 2026-10-31 (thorns priced per player swing). At half size
   the benchmark chest still nudged the region 2 and 3 walls to their window
   edges, so they moved to the centres: 1.87 -> 1.86, 3.17 -> 3.15
   (`BossFirstClearRules`, windows recorded there).
2. **Inheritance milestones - BUILT (2026-11-01, client 1.51.0).**
   `InheritanceMilestones` holds all twelve; each rides a lever the live tick
   and the away projection already share (combat stats, the food heal, the
   gathering speed and rare weight, loot elevation) or pays outside the tick
   (gate income, the Delve ceiling read from the table, chest opening).
   Changed from the proposal: Max health 10 is +10% armour (a free hourly
   Death Ward needed a persisted cooldown in both fight loops) and Loot luck 5
   is +5% elevation (the same thing as "roll twice", already a lever). Parity
   rows "inheritance milestones r3/r5 fed"; client text mirrored by
   serverMirrors.test.ts.
3. **Dungeon rework** - slices 1-2 built (2.8). Next: the owner looks at
   slices 1-2 (admin account), then slice 3 (dodges, bonuses, run session,
   sweep), 4 (roster), 5 (art and sound), tickets from chests, stage-15
   titles, and the calibration of Koschei and Zmey on the production copy. The dev fixture has not beaten the region 2
   boss, so `exercise`'s dungeon section sees the locked lobby on the real
   gate (it was verified 20/20 with the gate lowered locally).
4. **Phase 2b (simulator) and phase 5 (affix families)** - not started. 2b is a
   rewrite of the offline combat path with a week of production comparison
   behind a flag; it should not be done unsupervised.
5. Known noise: `check:touch` flags Wardrobe and Market cosmetics controls,
   `check:safearea` sits at its baseline (task 119), the Wiki odds check needs
   a kill in the same session.

---

# 2026-10-30 (plans) - What comes next

**`docs/design/ROADMAP_2026_10_30.md` holds the plan for everything open.**
It covers the order, the bugs, balance and measurement, tooling, UI and
cleanup, and detailed plans for phases 2b, 3, 4 and 5, with the owner
decisions collected at the end. Start there.

---

# 2026-10-30 (later) - The War skill tree is live for everyone

**Read `docs/design/SKILL_TREE_HANDOFF.md` sections 4-7 first.** The owner
was away and asked for the rest of the rework to be finished alone. Every
decision and its reason is written there.

- **#225 bridges, #226 tuning (slice 2.4), #227 switch (slice 2.5)**, all
  deployed. Production is 1.0.1352 / client 1.39.0.
- **Tuning:** the War half's best build is 0.98-1.04x today's at every band.
  Bossbreaker became the War half's First Blood, so the walls did not move.
- **Switch:** the old tree was refunded on load. Four production players got
  97/95/3/104 points back and a free respec, and the points held through the
  flush. A respec can now be bought for gold (points x level x 15).
- **Verified:** exercise 388/388, and a real "CRUSH!" callout in a fight.
- **Cleanup PR** (`claude/skill-tree-2-5-cleanup`): deletes the old tree's
  readers and its client mirror, and fixes the Character roster, which
  showed no War stats. Craft, Harvest and Scholar stay at 0 for the Hearth
  half to take over.
- **Open for the owner:** see the handoff, section 7a.

---

# 2026-10-30 - Skill tree rework, phases 1 to 2.3e

**Read `docs/design/SKILL_TREE_HANDOFF.md` first.** It holds the state, the
code map, the approved bridge redesigns and the plan for slices 2.4 and 2.5.
The design and every measurement are in `docs/design/SKILL_TREE_REWORK.md`;
icons, callouts and sounds are in `docs/design/SKILL_TREE_ART.md`.
Production is 1.0.1344 / client 1.38.2.

- **Players see the new tree screen** on today's 20 nodes. It has draft
  mode, a server stat preview, painted icons and rune sounds (#216).
  Node levels left the snapshot for `GET /api/v1/skilltree/state` (#217).
- **The War half is built but switched off.** `WarTreeRegistry` has 35
  nodes, and every mechanic except the three bridges is wired live and
  offline, each held by `WarMechanicParityTests`. It applies only when
  `SkillTreeVersion == 1`, and only tests set it. Slice 2.5 switches it on.
- **Measured findings that changed the design:**
  - Monster armour lets 94-99% of a geared hit through, so armour-ignoring
    nodes are dead.
  - The larder at region 4 is mostly rations, so healing nodes buy almost
    nothing.
  - Today's best combat build gives +8.6% / +18.5% / +26% / +28.6% / +30.1%
    DPS in regions 1-5 and saturates at 58 points.
- **Found and fixed on the way:**
  - A screen chunk that never answered left "Loading..." up forever (#222:
    an 8 s stall message plus idle prefetch).
  - Today's Trophy Hunter promised a material drop that no code ever gave
    (#223, text fixed).
- **Next:** the three bridges (redesigns approved, handoff section 4), then
  2.4 tuning, then the 2.5 switch.

---

# 2026-10-20 - Gear on the slot, a fairer rebirth, the big-chest prompt

A health check after a quiet week, a friend's report ("a new character took
the axe, pickaxe and rod from everywhere - it says someone has them, nobody
does"), and the owner's first rebirth (level 112, Vault kept a region-5 set,
Malakor down again within hours). Client 1.28.0.

- **Gear belongs to the three SLOTS.** `HallOfAncestorsEngine.AssignSlotAsync`
  swaps all eleven equip pointers with the slot swap
  (`EquipmentSlotEngine.SwapAllSlots`), and anyone on the bench wears nothing
  (`StripAllSlots`). Before it, a benched character kept its gear, and the
  Character screen listed it "worn by another character" with Move disabled.
  Measured live: ten benched characters on three accounts held tools and armour.
  `ClearDanglingEquipReferencesAsync` (login) now heals that, and walks all
  eleven slots - it walked eight.
- **"Main character" = whoever stands in slot 1, not PlayerGuid.** On all three
  active accounts the founder was benched (SlotIndex 3, 12, 27). Login read
  tools off slot 1, the equip update off the founder: two answers.
  `FieldedCharacterIdAsync(db, playerId, 0)` is the one answer for an
  empty-Guid equip, `/player/worn`'s fallback and the rebirth's starter tools.
  Other PlayerGuid-as-main readers (profiles, pets, cosmetics) were NOT audited.
- **Tools are per character.** Six tool fields joined `CharacterActivityState`
  and swap with the register; login hydrates slots 2/3; `WithCharacterToolsAsync`
  replaced `WithAccountToolsAsync`.
- **Equip/unequip run READ COMMITTED with the account's character rows locked**
  (`LockRosterAsync`), not Serializable. Serializable made the codex and
  PlayerRecords reads conflict with the tick's constant writes, and the
  execution strategy retried silently with up to 8 s back-off. The cause of the
  owner's "too slow and laggy" is NOT proven: `[equip-slow]` lines in the app
  log now say when an equip takes 750 ms+ or more than one attempt. Grep it
  after a week.
- **Rebirth:** the larder empties; `PeakLevel` is now the level the life just
  ended at (was GREATEST - rebirthing at 50 kept a 112 window open); kept pieces
  carry `EquipmentInstance.VaultLockRegion` and wait until this life has killed
  in that region (`PlayerRecord.LifeHighestRegion`, raised by CodexEngine after
  its commit, reset by the rebirth). Result code 72 `VaultLocked`.
- **Attribute gate 20 -> 25 a region** (region 5 = 100). A full set is now ~71%
  of the points held on arrival; `EquipmentAttributeGateTests`' floor went from
  a third free to a quarter.
- **Big-chest prompt** (`BigChestPrompt.svelte`): at 3,000+ pieces, regions x
  rarity, the count and the MB, optional auto-sell via the region rules. Reads
  `GET /api/v1/chest/summary` (a GROUP BY; the rows never ship). Bulk sell
  takes `regions` and never takes Vault-locked pieces. Opens only after the
  event intro (`eventIntroSeen.ts`). Player 108 held **243,096** pieces; the
  Forge/inventory downloads for it were failing mid-transfer.
- **Disk:** the box was 78% full, 28 GB of it Docker build cache. Pruned to
  20%; `deploy.sh` now prunes build cache older than 72 h on every deploy.
- Still open: why player 108 receives tier 0-4 drops past an auto-salvage floor
  of 5 (some loot path skips auto-salvage - ids up to 341345 on 2026-10-20).

# 2026-10-14 - Design waves 1 and 2: motion and hierarchy

The owner asked for a game that feels "less static". Three waves were agreed,
each its own PR, each measured with `check:perf` and the geometry checks.
Two are live; the third is on the task board (118).

- **Wave 1 - PR #180, 1.0.1226 / client 1.26.0.**
  - Screens cross-fade through the View Transitions API (`Game.svelte`
    `swapScreen`, used by navigation and both back paths). 160ms, opacity
    only - a slide was rejected because moving panels once broke exercise.
    Skipped without the API, under reduced motion and in a hidden tab, and
    every transition promise is caught: a skipped transition rejects, and an
    unhandled rejection is a pageerror that exercise treats as a defect.
  - The header gold and diamonds count to a new value (`countUp.svelte.ts`,
    `Money animate`). Only the digits travel; `data-exact`, the title and
    affordability stay on the real value, which exercise reads.
  - Durations live in `motion.ts` (`MOTION.count`, `MOTION.screen`).
- **Wave 2 - PR #181, 1.0.1228 / client 1.27.0.**
  - Combat recommends one fight: `bestPick()` in `huntingEstimate.ts` - the
    most XP an hour among open monsters farmed WITHOUT food. Its Fight is the
    only filled one while a pick exists; the idle strip offers it
    (`data-testid="combat-best"`). Monster rows lead with XP/h and gold/h.
  - `.dim`, `.tiny` and `.small` are global utilities in `app.css`. They had
    been written 83 times across 52 components, so the reading floor could
    not be raised in one place. `.tiny` is `--fs-note` (0.78rem, was 0.72);
    `--fs-xs`/`--fs-sm` are untouched so no button widened. **A local copy
    of one of these rules overrides the global floor - do not add one back
    unless the difference is deliberate.**
- Village, Chest and Character already had their hierarchy work (task 103
  and earlier); only the Attributes note moved under its heading.
- Gotcha met on the way: exercise's two shield wheel strike checks can fail
  on blind-run schedule luck (blind M 1.83 > the 1.6 ceiling). Re-seed and
  rerun before blaming code; it passed on the rerun.
- Found and not fixed: `check:safearea` reports findings on 48 of 60
  screen/orientation pairs on `main` itself (task 119).

The bloodline ceiling work that shipped earlier the same day (PR #179,
1.0.1224 / 1.25.0) is written up under task 115 on the board.

---

# 2026-10-13 - Chernobog: the world boss gets a name, a week and rewards

Branch `claude/chernobog-world-boss`. Spec (owner decisions, all of them):
`docs/superpowers/specs/2026-10-13-chernobog-world-boss-design.md`.

- **Monster id 30 is Chernobog** (was "Perun's Celestial Avatar"). Art is cut
  by `tools/key_event_art.py` into `SpritesWeb/WorldBoss/` (boss, Black
  Serpent form, three milestone avatars) and `SpritesWeb/Pets/black_serpent.webp`.
- **The week**: Monday/Tuesday registration with the health HIDDEN (0 on the
  wire, `Phase` on the board says why); a strike at level >= 10 registers.
  Wednesday 00:00 UTC (`RevealEpoch`, dev: `POST /api/v1/dev/worldboss/reveal`)
  sets health = sum of each registered player's average daily damage x a hidden
  N in [5.5, 7.0] (`WorldBossHpRules`), less what registration dealt. Only a
  registered player's damage moves it after that. **A kill no longer ends the
  week** - `ProcessDefeatedBossAsync` and the online-population scaling are
  gone; `MaintainActiveBossAsync` is LiveOps' minute pass. A fallen boss is
  still struck (AlreadyDefeated is declared and unproduced).
- **Rewards** (`WorldBossRewards`, bookkeeping in `WorldBossLedger`): six weekly
  milestones paid by mail the moment they are crossed (gold = minutes of the
  player's own income via `GoldRewardScale`, diamonds summing to exactly the
  Delve's 60, avatars/titles/pet once per account); Sunday pays the top three a
  title that moves weekly plus 3/2/1 h of income, and - if he fell - 2 h of
  income + a Legendary cosmetic chest to everyone registered.
- **Sandbagging**: judged on the shield-wheel skill score, not damage, and only
  for a player with an earlier skilled week (`world_boss_profiles`). Penalty is
  25% of the kill gold, no chest, an `account_penalties` row (source 2) and a
  random taunt from Chernobog in World chat (`ChatEngine.EnqueueWorldSpeech`,
  sender id -2, which the client draws as Chernobog).
- **Daily login** (rebuilt 2026-11-15, see `docs/design/CHRONICLE_PASS.md`):
  claimed by hand from a window, keyed on `PlayerRecord.LoginRewardClaimDay`;
  a missed day pauses the week; gold is minutes of earned income
  (`GoldRewardScale`). The old x1/x2/x3 cycle multiplier is gone.
- **Daily missions** (2026-11-15, client 1.95.0, `CHRONICLE_PASS.md` step 2):
  six a day in `PlayerMissionDays`, acts counted through `MissionEvents.Record`
  -> `MissionProgressWorker` -> `PlayerMissionCounters`; XP banks on
  `PlayerMissionDays.XpEarned` for the pass (step 3, next). A new mission act
  needs a `Record` call beside its commit, or `EveryMissionActionHasAWriter`
  fails. Open: a gold-spend ledger (for "spend 12 h of gold"), removing the
  old `QuestEngine`.
- **Wardrobe threads + painted frames** (2026-11-15, client 1.97.0): measured
  first - collections were complete (25-31 avatars, 14-31 frames), 223/328
  chests unopened, ~23 chests/day for the top account. Kill chest odds are a
  quarter of the twin-tier rate (`CosmeticRegistry.KillChestShare`); a
  duplicate unravels into threads (1/3/10/30) instead of a copy
  (`WardrobeThreads`, table `PlayerWardrobes`); spare copies unravel on
  request; threads buy a missing chest piece (10x a duplicate's value) or one
  of four bound "Mokosh" frames (250/400/600/1000). The 16 chest frames are
  Gemini paintings under `SpritesWeb/Frames/`, normalised so the ring's hole
  centroid sits on the portrait (`frames.ts` `art`, drawn at 150% in
  `CosmeticFrame`). Prompts are the `pframe_*` entries in `tools/assets/gemini.json`.
- **Chronicle pass** (2026-11-15, client 1.96.0, `CHRONICLE_PASS.md` step 3):
  free 50-level track per 30-day season, XP = the missions' banked days.
  **Due before 2026-12-15:** Morana's (season 2) avatar + pet paintings, frame
  drawing and pet stat - an undefined season pays chests instead of keepsakes.
- The dead `perun_avatar_reward_token` mail and the percentile brackets are gone.
  World boss mail no longer skips a full mailbox.
- Migration `AddChernobogWorldBoss` is additive. The deploy week is upgraded in
  place (`WorldBossLedger.UpgradeLegacyEncounterAsync`): whoever already struck
  is registered, the 75M health is hidden until Wednesday.
- **To re-measure after the first full week:** the upper milestone thresholds
  (150k / 400k / 1M are estimates from two live strikes) and N's range, from the
  production attempt rows before Monday deletes them.

---

# 2026-10-10 (evening) - character stat sheet, event pet odds, Wiki catch-up

Branch `claude/wiki-pets-stats`:
- **Character -> Stats tab** (`CharacterStatsPanel.svelte`) reads
  `GET /api/v1/character/stats?slot=N`, built by
  `Domain/Combat/CharacterStatSheet.cs` from the live payload with the slot
  swapped into the register (the hunting advisor's snapshot). Every number is
  asked of the tick's own function and every cap is the tick's own clamp:
  attack speed 60%, crit 100%, block 75%, monster hit chance 5-95% (so the
  first ~5 dodge does nothing), crit protection 50%, lifesteal 1% of health
  per hit, swing floor 0.2 s, harvest floor 2 ticks, codex yield 2.0x, Renown
  below 15%. Two compositions were extracted so the sheet cannot drift:
  `SimulationEngine.GatherSpeedTermsFor` (+ `GatheringToolEngine.TotalSpeedBonusPct`)
  and `CombatGoldReward.FactorsFor`. `CharacterStatSheetTests` pins them.
  Bench characters (not in slots 1-3) have no sheet - the Character screen
  only lists fielded ones anyway.
- **The Witch was rolled but never told.** `/api/v1/event` now carries
  `RarePet` + `RarePetChancePerCurrency` and `BossPet` + `BossPetTier`; the
  event shop has a "Pets you cannot buy" section with the odds as a ratio
  (1 in 2,000 per pumpkin, about 1 in 2,000,000 per kill). The pet bonus
  "drop chance" was LOOT LUCK (rarer, not more frequent drops) and now says so.
- **Wiki**: new sections for seasonal events / the seasonal boss / pets (read
  live from the two event endpoints, no copied numbers), Boss Ascension,
  Orders, one character per kind of work, Workshop commissions and Great Works.
- **Pumpkin audit, live, 2026-10-10 ~06:45-19:30 UTC (generation 3):** without
  Cailleach first-clear grants, Mivoru 122, Tomda 42, (pro)boss 22. Codex kills
  alone predicted ~10-17 for Mivoru; the rest is gathering (two of three slots
  gather on every active account). `player_stat_samples.Harvests` - read off
  the Logistics achievement row - stayed flat for Mivoru all day while two
  characters gathered, so the insights' harvest rate looks wrong; not yet
  traced. The pumpkin rate itself is not a bug.
- **Pumpkins x5 again, not reset (owner, same evening):** kill 0.5%, harvest
  0.1%, so an ordinary active account (Tomda: ~85 a day at the old rate, 1,500
  from winters I-III) reaches ~10,400 by 2026-11-02 = 2-3 pets + 2-3 avatars.
  The Witch moved to 1/10,000 per pumpkin so she stays ~1 in 2,000,000 per kill.
  Later that night the owner moved her to **1/20,000 per pumpkin**: at
  1/10,000 the owner's own pace made her ~93% certain over the event.
  **Re-measure ~2026-10-11 22:40 UTC** on the real x5 rate. Baseline balances
  at 2026-10-10 22:39 UTC (event currency, no spending since the reset):
  Mivoru (8) 5,496, Tomda (107) 1,542, (pro)boss (108) 1,522. A balance grows
  only by drops, Cailleach first clears (check `seasonal_boss_clears`) and
  refunds, and shrinks by shop purchases - subtract those before dividing.
- **Pets from ordinary monsters - BUILT (branch `claude/monster-pets`)**:
  any kill, live and offline, rolls 1 in 100,000 for a pet from a small
  permanent pool (not event-bound). Measured kills a day over the last week:
  Mivoru 14,200 (one pet per ~7 days), Tomda 10,900 (~9), (pro)boss 32,600
  (~3). Each pet +8% to ONE stat (between a shop pet's +5% one and the Witch's
  +8% two). A duplicate converts to **50 diamonds** - at 100 the fastest
  account would take ~230 a week once it owned the pool, four times the
  Delve's 60-a-week ceiling.
  Built as `PetSource.Monster` in `PetRegistry` (ten pets, `MonsterPool`,
  `RollMonsterPets` called by the live kill and the offline window), art keyed
  by `tools/key_event_art.py` into `SpritesWeb/Pets/` (masters stay the
  owner's, uncommitted, in `client/Assets/Images/Sprites/pets`). Three new pet
  stats: health (`EffectiveMaxMilliHpFor`), armour (`StatsCalculator`) and
  gathering yield (`GatheringYieldFor`). A duplicate monster pet mails the
  diamonds (`PetEngine.SaveDropCoreAsync`, result 71); an EVENT pet found twice
  still pays nothing. `POST /api/v1/dev/pet-drop` feeds the same queue for
  exercise.mjs. `MonsterPetTests` pins pool, odds, stats and the payout.
 ~230/day on the most
  active account is on the owner's target.

---

# 2026-10-08 (late) - chest opening stage, chest odds

Branch `claude/chest-opening`:
- **A chest's rarity is its odds.** `CosmeticRegistry.ChestContentPermille`
  (per mille, rows = chest): Common 750/200/45/5, Rare 250/600/130/20, Epic
  100/250/550/100, Legendary 0/100/300/600. Measured before it was chosen:
  across the monster-chest mix the legendary share goes 1.52% -> 2.35% (the
  owner's first draft was 3.56%, most of it from Common chests).
  `CosmeticTests` pins sums, mode, dominance and the legendary-supply band.
  The catalogue route sends the table; the Wardrobe shows it per chest.
- **The opening stage** (`ChestOpening.svelte`, rules in `chestOpening.ts`):
  full screen in the cellar (`public/chest/bg-pc.jpg` / `bg-mobile.jpg`),
  three taps shake it, the third sends the open, the burst clip is the
  RESULT's rarity. Closing before the third tap spends nothing.
- **The clips** are the owner's DaVinci renders, which were H.264 - H.264
  has no alpha, so the 3D keyer's alpha was dropped and the background
  rendered black. They were cut to the 608px strip the chest lives in and
  luma-keyed to VP9 WebM with alpha (`public/chest/*.webm`), with an H.264
  `screen`-blended fallback for Safari and a still + CSS shake where neither
  plays (Playwright's Chromium has no H.264). A ProRes 4444 export with
  "Export Alpha" would give cleaner edges. The shake keeps its own sound;
  `chest_open_shine.wav` plays with the burst.
- Trap found on the way: the chest sat in a `<button>` that is disabled during
  the burst, and the global `button:disabled` opacity turned the chest to
  glass. It is a `role="button"` div now.

---

# 2026-10-08 - one character per kind of work, per-character bars

Branch `claude/character-work-exclusivity`:
- **One character per kind of work.** `CharacterSlotEngine.ActivityCategory`
  (combat, woodcutting, mining, fishing, crafting, world boss) replaced the
  "never the same activity id" rule. Checked against the LIVE payload in the
  ChangeActivity handler, again in the `ActivityChangeQueue` drain, in the
  legacy slot-1 path, the automation rules and the Ascension start. The DB
  check in `ChangeCharacterActivityAsync` reads the live slot activities when
  a session passes them (rows lag by a checkpoint). Accounts that already
  fielded two fighters keep the first at hydration
  (`ResolveKindOfWorkConflicts`). Client mirror: `kindOfWork` in `slots.ts`,
  pinned by `tests/kindOfWork.test.ts`.
- **The picked character works.** `stores/selectedCharacter.ts` is one pick
  shared by Character, Combat, Gathering and Crafting; Combat used to send
  every Fight for slot 1.
- **Per-character bars on the wire** (811 -> 855): slots 2 and 3's HP, max HP,
  monster, monster HP/max and job progress. `CachedEffectiveMaxHp` moved into
  `CharacterActivityState` - account-wide, it was whichever slot fought last,
  which is the "max HP 2000 that crept up" report.
- **Rested health.** `RestedHpPending`: login, non-combat work and a deploy
  into combat from elsewhere fill the bar on the first combat tick (slots 2/3
  used to start every session at the 100 HP hydration default).
- **Crafting progress bar**, and Gathering's bar now reads
  `GatheringProgressTicks` (it read `CurrentProgressTicks`, which nothing
  advances, so it sat at 0%).
- **Drop comparison** holds a drop against the FIGHTER's gear
  (`/player/worn?characterId=`), and Wear dresses the fighter.
- Auto-eat at a 100% threshold was checked: the 25-tick cooldown applies
  regardless of threshold, so it cannot heal instantly.

Owner-side data fix the same day: player 107 (Tomda) rebirthed by accident at
18:40 UTC; restored from the 03:17 UTC dump (gear, stock, level 73, tree,
characters, chronicle pass; rebirth count and shards undone). Player 108
((pro)boss) the same at 19:04 UTC, restored from the 18:53 UTC dump (level 79,
240,482 items). Dumps and both extracts kept in `~/backups/tomda-rebirth/` on
the box. Rebirth has no confirmation strong enough to stop two accidents in
one evening - worth a second step before it fires.

---

# HANDOFF 2026-10-07 - START HERE

**`docs/TASK_BOARD.md` was rewritten to hold only open work.** The old
board (tasks 1-110 with every write-up) is
`docs/archive/TASK_BOARD_1-110.md`, unchanged apart from the two sections
below. The handoffs further down this file are history.

Production through PR #139 (1.0.1120) is described in the new board's
"State" block. Branch `claude/larder-46-deep-board` adds:
- **Rations** (board task 111): from region 2 a fighting character eats a
  fish on a fixed interval whether hurt or not; unpaid it is hungry and
  kills pay half. Live tick, offline projection and advisor share it
  (`SimulationEngine.TickRation`, `HuntingProjection.Advance`).
- **Task 46 done:** compressed state frames over the existing HttpListener
  socket (`FrameDeflater`, `frameInflater.ts`), negotiated in the handshake,
  ~39x on a synthetic stream; old APKs keep plain JSON.
- **Task 37:** week-1 Deep numbers recorded (archive section 37); a capture
  of the first week after the retune is scheduled for 2026-10-14.

---

# HANDOFF 2026-09-29 (evening) - superseded by the block above

**Production is 1.0.911** = `main` at `757b014` (PRs #101-#107), deployed
2026-09-29 through the deploy skill. Backup first:
`folkidle-20260929T173129Z.dump`. No migration in this range. Checked live:
`/healthz` 200, `/api/v1/forge/stack-preview` 401 (present),
`/api/v1/stats/online` 200, `smoke:screens` 28/28 with the guided first step.

**What happened today:** a second design audit (claude.ai artifact
5di35DqxEfb5zpNUh5Sxsy, Czech) became `docs/TASK_BOARD.md` tasks 68-88, and
the first seven were built:
- **68** three screens stated rules the game does not have (mastery
  "-112", Diamond Star "forge success", the Welcome back advice) + a guard
  test;
- **69** fuse a whole stack in one action (opcode 78 `FuseStack`,
  `ForgeSplicingEngine.PlanStack`, `/api/v1/forge/stack-preview`, dev route
  `/api/v1/dev/forge/stack`);
- **70** narrowed: a coach card that has been read folds on the next screen;
- **71** quiet chat moves to the header, the empty Store leaves the menu;
  `fetchOnlineStats` read 0 in the APK (bare relative fetch) - fixed;
- **72** "You wear N of 8" under the locked region, Continue, death-card
  Again / One easier, and Combat's stale 5x/2x wall text;
- **74** partly: rarity tooltips, desktop Character dot, no "Mat" prefix.

**Two audit claims were wrong and are corrected on the board:** the Forge
chips always filled the fusion; the coach card is fixed at the bottom (a
full-page screenshot artefact - the second time; take VIEWPORT screenshots
before claiming anything about a fixed element).

**Later the same evening: 77, 81 and 78 were built, as PRs #109, #110 and
the 78 PR.** 78 is stacked on 81, so merge 81 first. None of them is
deployed. **81 carries a migration** (`AddAutoSalvageRegionRules`, one
additive int column). Take the backup first as usual. The TASK_BOARD entries
say what each PR did.
- **77:** the panel was not dead, it was mislabelled. Its rows were the
  character roster, so it was removed. `VillageResidents` and
  `EvictVillager` are now under Known dead code.
- **81:** a row menu, per-region auto-sell rules, and a 5 s undo on a sale.
  `ContextMenu` was dark-on-dark in the light theme; that is fixed too.
- **78:** `HuntingProjection` plus `/api/v1/combat/projection`, held within
  10% of the real `RunCombatTick` by `HuntingProjectionTests`. On the way it
  found that the offline projection ignores dodge and block (not fixed,
  recorded on the board).
- **New trap:** `dotnet ef migrations add` builds BEFORE it writes the
  migration. So `--migrate --no-build` straight afterwards applies nothing,
  and sign-in then answers 500. Build first.

**Next, in order (the board's START HERE has the same list):**
1. ~~Without the owner: 77, 78, 81~~ - built, see above.
2. Screenshot to the owner first: **73** (Home), **82** (desktop header).
3. Owner decisions: **75** (parallel deed chapters), **76** (one Community
   entry), **79** (Treasury on gold spent), **80** (Breeding Grounds above 1),
   then the designs **83-88** one conversation at a time.
4. Left from 74: one number format; reroll history (needs server-side roll
   results, pair it with 86).

**Standing traps met today:**
- **A flaky server test:** `HardenedEngineIntegrationTests.Test_ChatEngine_BlockedListener_DoesNotReceiveWorldChat_WhileBystanderDoes`
  failed CI on the #104 merge (a client-only change) and passed on the next
  two runs. Watch it; fix it if it fails again.
- **`exercise.mjs` "a drop can be worn from the loot list"** is RNG-bound
  (90 s for a wearable drop) and failed once in six runs.
- **After ~6 exercise runs in a day** the Bloodline checks skip with "pool
  spent" even after `--seed-dev`; the count drops from 226 to 216.
- **Never `git reset --hard` in the main tree** - the owner keeps
  uncommitted work there (it wiped their CLAUDE.md rewrite today; restored).
  Test merges go in a `git worktree`.
- **Run the post-deploy smoke from an up-to-date `main`** - a stale local
  branch's `screens.mjs` reported a removed Store as a failure.

---

# HANDOFF 2026-09-28 - superseded by the block above

**The next work is `docs/TASK_BOARD.md` tasks 48-62** (its START HERE
block). A design audit ran on 2026-09-28; its plan and every owner decision
are in `docs/superpowers/plans/2026-09-28-design-audit-phases.md`.

- **Production is 1.0.826** (PRs #68-#70).
- **`main` is ahead** with #71-#74: goal ETA, **season control (the migration
  pauses the active season)**, starter weapon and fish with a guided tutorial,
  and the phone tab bar.
- **Task 48, deploying `main`, is urgent:** the active season ends
  2026-11-02 09:40 UTC and would wipe the owner's level-96 account.

Defects found and fixed that day:
- Village prices came from a drifted client table.
- Support messages were discarded.
- The Chronicle pass granted an item id that is not in the catalogue. It is
  now hidden.
- The client charged region-1 gear "20 Might".
- An exercise check failed about 94% of runs during the Master Artisan week.

---

# HANDOFF 2026-09-26 (evening) - superseded by the block above

**UPDATE, late: all of it is LIVE.**
- Production is 1.0.756 with `FOLKIDLE_BOSS_MINIGAME=wheel`.
- The owner merged #52 at `4895d9d`, before the last three commits reached its
  branch, so those shipped as #53.
- Checks: the migration applied and `smoke:screens` passed 27/27 on
  production.
- **First weekly payout:** Sunday 2026-09-27 23:59:59 UTC. Check the mail.

The status lines below were written before the merge.

**Task 36 Phase 2 is done as PR #52. It is not merged and not deployed.**
Production is still 1.0.742 on `practice`.

What is in the PR:
- **The wheel deals damage.** Per-attempt weak plate, armour regrows at
  midnight, auto-strike over REST, opcode 32 answers "update", and
  `WorldBossSessionEndsEpoch` is off the wire (809 -> 801).
- **The owner's decision that the boss need not fall.** Every encounter pays
  at its end by damage rank, and the World Boss screen shows a damage board
  with the server's total.
- **Two defects found on the way:**
  - the 1,000 damage floor swallowed every multiplier;
  - a strike with no game session was a free re-roll (`security-review`).
- **run-dev.ps1** now runs `wheel`, so exercise.mjs proves skill reaches
  damage.

Next:
1. **Merge #52.** The owner reviews it first.
2. **Deploy with `practice` kept.** The `ArmourDayKey` migration runs on the
   entrypoint.
3. **Flip to `wheel`** before the week of Oct 12 or Oct 19. Rewrite the Wiki's
   strike bullets for the wheel at the flip; the payout bullets are already
   true.
4. **Task 37 Phase 3 on 2026-10-02**, as below.

**Pre-existing geometry findings**, none of them from #52:
- a Forge row at the bottom edge;
- the Village "Got it" overlap;
- the practice ring in landscape (safe-area).

---

# HANDOFF 2026-09-26 (morning) - superseded by the block above

**Live:** production is **1.0.742** (main at `0575bf1`, PRs #38-#48). `smoke:screens` 27/27 on production.

Flags, in the box's `ops/oracle/.env`:
- `FOLKIDLE_DELVE_DEEP=on`: the Deep is live.
- `FOLKIDLE_BOSS_MINIGAME=practice`: shield wheel practice is live; the real strike is still opcode 32 (plate buttons).

The database is on the box (not Supabase). Nightly dumps go to `~/folkidle-backups`, and the owner's PC copies them to `D:\FolkIdleBackups`.

**Since the previous handoff (below):**
- **#47, the shield wheel retune after the owner's first phone playtest:**
  - a 2 s response window (enraged 1.7 s);
  - buttons named by the blow, in one 60 px row, with the tell and a time bar above them;
  - seam 8 and Plate 0. The ledger matches the spec's targets (1.349 / 1.744 / 1.917).
  - **The second playtest PASSED the gate: "it looks good now".**
- **#48, the world boss cadence (owner decision):**
  - **one encounter a week, Monday to Sunday UTC, back to back**;
  - **one strike a day**, refilled at UTC midnight;
  - no 300 s session;
  - code: `WorldBossCalendar` and `player_world_boss_attempts.AttemptDateKey` (migration `AddWorldBossAttemptDateKey`).
  - Found on the way: simultaneous strikes failed with a Postgres serialization error. Every boss-row writer is now queued through one `SemaphoreSlim`.
  - Verified in production: the encounter opened with a Sunday 2026-09-27 23:59:59 UTC end.

**Next session, in order** (also in TASK_BOARD's START HERE block):
1. **Task 36 Phase 2: the wheel deals damage.** Plan: `docs/superpowers/plans/2026-09-24-task-36-world-boss-minigame.md`, Phase 2. Start on a fresh branch from `main`. Changes since the plan was written:
   - **DECIDED 2026-09-26 (spec section 3.3.1): a new weak plate for EVERY attempt, drawn only from the UNBROKEN plates, and armour that REGROWS every UTC midnight.** In `wheel` mode only.
     - The weak plate is held on the challenge (drawn with `RandomNumberGenerator` at issue), not on the snapshot.
     - `WeakPlateRevealed` is not used; four broken plates make the fifth certain.
     - LiveOps clears `BrokenPlateMask` at the same midnight reset that refills strikes.
     - The spec lists the tests.
     - Tuning lever, NOT decided: breaking only on a Seam, if the board strips too fast.
   - **Challenges are metered per DAY:** `WorldBossCalendar.StrikesPerDay` and `WorldBossEngine.MaxAttemptsPerDay`, not 3 per encounter.
   - **Decided, not yet in the spec:** the new reveal rule (a weak hit tells only the thrower; the reveal is by elimination only) applies **only when `FOLKIDLE_BOSS_MINIGAME=wheel`**. Opcode 32 has no private channel to tell a player they hit the weak plate, and in `wheel` mode opcode 32 is refused anyway ("update required"). Write this into the spec first.
   - The 300 s session is already gone from the engine. Phase 2.4 still removes `WorldBossSessionEndsEpoch` from the wire (use the `add-command` skill).
   - `security-review` is a required gate before the merge.
   - Target: flip to `wheel` before the week of **Oct 12 or Oct 19** (the fixed Oct 15-22 window no longer exists).
2. **Task 37 Phase 3, due 2026-10-02.** The owner's PC writes `D:\FolkIdleBackups\deep-phase3-week1.txt` automatically (scheduled task "FolkIdle Deep phase 3 capture"). Copy the numbers into TASK_BOARD section 37, "Week 1".
3. **Watch the new boss cadence in its first weeks.** `player_world_boss_attempts` shows how many strike daily. The snapshot's `BrokenPlateMask`/`WeakPlateRevealed` shows how fast the weak plate is found. **Open owner question:** with about 7 strikes a week, a solo player can find the weak plate alone in 4 days (`docs/world_boss_design.md`, section 3). If that is too easy, the levers are more plates, no elimination reveal, or a weak plate that moves mid-week.
4. Task 38 (Guild Wars) stays parked until the population nears the floor. Measured 2026-09-25: 61 accounts, 1 at level 10 or above, 1 guild.

**Local traps worth knowing:**
- **Vite version stamp.** Running `npm test` re-stamps `public/version.json` under a live Vite. Kill the :5173 listener before the geometry checks.
- **After a migration**, apply it locally with `--migrate` before `run-dev.ps1`.
- **Piping from PowerShell into `ssh ... cat >`** adds a BOM and CRLF.
- **SQL over ssh:** pipe it on stdin.
- **CI runs only on `main`.** Verify combined branches locally before merging them together.

---

# HANDOFF 2026-09-25 (end of day) - superseded by the block above

**Live:** production is **1.0.736**: main through #45, plus this docs PR. `smoke:screens` 27/27 on production, including the practice overlay.
- **The Deep is ON** (`FOLKIDLE_DELVE_DEEP=on`).
- **The shield wheel is in PRACTICE** (`FOLKIDLE_BOSS_MINIGAME=practice`). Both flags are in the box's `ops/oracle/.env`.
- **The database is on the box, not Supabase** (#41-#43; see `ops/oracle/README.md`). Nightly dumps land in `~/folkidle-backups`, and the owner's PC pulls them to `D:\FolkIdleBackups` (scheduled task "FolkIdle backup pull").

**Shipped on 2026-09-25:**
- #38: offline gold parity, guild buffs that finally apply, the 13 dead items deleted.
- #39, #40: the Deep.
- #41, #42: Postgres self-hosted.
- #43: combat material writes batched, Deep spend recorded, backups on D:.
- #44: the Phase 3 baseline.
- #45: shield wheel practice.
- This PR: task 30.

**Shipped and deployed, 2026-09-24:**

| Task | PRs |
|---|---|
| 25 world boss | #23, plus a review-fix commit |
| 27-29 UI | #21 |
| Guild War lock (lvl>=10, >=4 guilds x3 members) | #22 |
| 31 CI on Node 24 | #20 |
| 32 branch cleanup | none |
| 26 rarity (bough = elevation, canonical area completion, drop record + `/api/v1/player/loot-odds`) | #25 |
| 33 legacy materials | #26 |
| 34 Unity retired | #27 |
| 10 legacy ores | #28 |
| 35a warnings + 35c `docs/art_backlog.md` | #29 |
| Seeded rarity test | #30 |
| Leaderboard diamonds reach an online payload via `BillingSyncQueue` | #31 |
| Combat gold is `EconomyDecisions.CombatGoldPercent = 75`; the eco audit only reports | #32 |
| 82 of 95 unobtainable tier-D items deleted | #33 |

The specs and plans for 36/37/38 are in `docs/superpowers/{specs,plans}/2026-09-24-*` (#24). Owner decisions are recorded in those specs.

**Task 37, The Deep, is DONE**, and all of it sits behind the flag:
1. Phase 0.2 (the income profile and the sink table) is PR #34.
2. Phase 1 (descend on a frozen stake, tolls, records, the 7-day high-water mark) is PR #39. It re-opens #35, which stranded on its stacked base. It is deployed as 1.0.717, with migration `AddTheDeep`.
3. Phase 2 (lanterns, six titles, the weekly Deepest board that pays nothing, the Wiki section) is PR #40.
   - Full suite 1024/1024.
   - `exercise` 174/174, then 164/164 twice. The difference is the breeding/feast block, which runs only when a villager pair is ready.
- **Phase 3 is due 2026-10-02.** The owner's PC captures it automatically (scheduled task "FolkIdle Deep phase 3 capture", writing `D:\FolkIdleBackups\deep-phase3-week1.txt`). Copy the numbers into TASK_BOARD section 37.
- **Local trap found on the way:** `vite.config.ts` stamps `public/version.json` on every config load, and `vitest` loads it too. Running `npm test` while the dev server is up makes every open tab show "Update available", and that toast covered 5 controls in `check:overlap`. Restart Vite (kill the :5173 listener) before the geometry checks.

**Owner decisions, resolved 2026-09-25 (branch `fix/offline-gold-parity-and-dead-items`):**
- **The 13 dead items are DELETED.** They were cooked foods 194-203 and potions 376-378. `FoodRegistry`, `BossGearBenchmark` and the dev fixture's larder now use each region's raw fish (`FoodRegistry.FirstRawFishOfTier`). The Death Ward is the only potion left, so the offensive potion slot has no content. Production held none of the 13. The art budget went from 37 to 24.
- **Offline pays what online pays.** Both kill paths call `CombatGoldReward.PerKill`. The offline copy had been missing the legacy gold perk, the guild Gold buff and Trophy Hunter.
- **Found on the way: guild buffs had never worked.** `GuildBonusesCache` had four readers and no writer, so no purchased buff ever changed a number in combat, while the guild screen showed it as active. Now a purchase writes the cache, start-up loads it, and each entry expires by itself. `GuildBuffCacheTests` guards it. **Guilds holding a buff will see Damage/Exp/Gold/DropRate actually apply from this deploy on.**

**Next, in order:**
1. Task 37 Phase 3 (measure) is due on **2026-10-02**, a week after the flag went on. Run `ops/oracle/deep-phase3.sql` on the box and record the result in TASK_BOARD section 37. The day-0 baseline is already recorded there.
2. Task 36, the shield wheel. **Phase 1 (practice) is live.** The first phone playtest (2026-09-25) found it too fast. The retune is shipped: a 2 s window, buttons named by the blow, the tell above them and a time bar. The numbers are decided (seam 8, Plate 0), and the ledger matches the spec. **Next:** the owner plays it once more, then Phase 2 (damage, with a security review before merge), aimed at the Oct 15-22 window.
3. 38 waits until the population nears the floor. **Measured 2026-09-25:** 61 accounts, 1 at level 10 or above, 15 active in 7 days, 1 guild. Re-measure before starting.
4. Task 30 (docs match reality) is **DONE 2026-09-25**.

**Follow-ups:**
- Production proof of a world boss strike during Oct 1-7: a row in `player_world_boss_attempts`.
- Query `loot_tier_daily_counts` to close H6.
- Drop-record lows from the #25 review:
  - the outbox retry loses `OriginalSource`;
  - offline boss drops are tagged `BossGuarantee`;
  - the forge double-counts per-tier;
  - neither table is pruned.
- Pre-existing and not ours: the Village "Got it" hint overlaps "Upgrade" at 1500px.
- Stale worktrees under `.claude/worktrees/` (the agent-* folders) can be removed with `git worktree remove` once their branches are merged. The `agent-ad617…` one holds the task 37 branches, so keep it or rely on origin.

---

# HANDOFF 2026-09-24 - task 25, world boss attack (branch `fix/world-boss-attack`, NOT deployed)

The owner confirmed that his Strike button was grey and that he tried outside a
window. So the production cause was the calendar plus a screen that did not say
why. The server path works: a local repro on a forced window landed the
fixture's strike. It also exposed an empty-larder lockout that stopped every
new account. Fixed on the branch:

- a dev-only window override that LiveOps respects;
- result codes 38-42 for every refusal;
- state races are answered instead of disconnecting;
- opcode 32 is out of the 100 ms rule;
- the attack transaction is inside its `try`;
- the larder rule is dropped (owner decision);
- the grey button's reason sits next to it;
- `exercise.mjs` strikes on any date, and a fresh account strikes too.

Details are in TASK_BOARD §25. **Open:** production proof on Oct 1-7 (one row
in `player_world_boss_attempts`). **New finding, left alone:** every strike is
floored at 1,000 HP and nobody's attack exceeds that yet, so the weak plate's 3x
does nothing (task 36 / balance).

---

# HANDOFF 2026-09-24 - Guild War Phase 0: the population lock (branch `feat/guild-war-lock`)

Task 38's Phase 0, with the owner's final decisions. Every Guild War path now
goes through ONE gate, `GuildWarUnlock` (`Engine/GuildWarUnlock.cs`):
`GuildWarEngine`'s pairing/settlement pass and its payout, the supply burn,
`GuildMatchmakingEngine.ExecutePairingCycleAsync`, and opcodes 23/27/49/50.

- **The floor:** 50 players at `LeaderboardTierRegistry.MinimumRankedLevel`
  (level is the whole definition - no activity window, no quarantine filter)
  AND 4 guilds with 3 such members each. Counted by `QualifyingPopulation`,
  beside the leaderboard's ranked query in `LeaderboardCronEngine.cs`.
- **One-way:** the crossing is a row in `feature_unlocks` (new, snake_case,
  migration `AddFeatureUnlocks`, additive). Once written, nothing re-locks.
- **Below the floor** the four opcodes answer `CommandResultCode.GuildWarsLocked`
  (37) BEFORE any validator - they no longer disconnect - and the Guild screen
  shows the locked line with players M/50 and guilds K/4 from
  `GET /api/v1/guild/war-unlock`. The toast reads "now M/50" from the same query.
- The crons still start (no change to `CronWorkerGuardTests`' inventory); they
  ask the gate every pass, so the unlock happens without a deploy. The
  matchmaking loop's two probes are inside its try now.
- Not done, on purpose: the four orphaned `GuildOps.svelte` handlers (baseline
  stays 4), and everything in Phases 1-6.

---

# HANDOFF 2026-09-23 (end of day) - everything shipped; the next block is TASK_BOARD 25-38

Production runs `main` at `11e89e5` (deployed and smoke-tested 26/26). Shipped
today, each merged and deployed: PR #13 (task 24 - a ReloadState no longer drops
a fighter to idle), #14 (the fielded character's activity is durable, so relogin
and offline catch-up keep it), #15 (loot workers started by tests are stopped -
static queues had been draining one test's loot into another test's database;
the real cause of CI's "all 20 gatherers got nothing"), #16 (task 21 Phase 2+3,
`SimulationEngine.cs` 6,057 -> 5,020 lines, `exercise` 146/146). **Task 21 is
fully closed; tasks 1-24 are all done.**

Owner decisions today: keep the offline cap; no starter weapon (the ~60s first
kill is the design); retire Unity; delete the unused legacy crafting materials;
deploy after every fix.

**Next:** `docs/TASK_BOARD.md` tasks 25-38 - the owner's phone playtest (world
boss attacks never land, a rarity question, three UI defects), approved cleanup,
and three designs to brainstorm with the owner (world boss minigame, late-game
gold sink, Guild Wars). Each task carries the production evidence gathered today.

---

# HANDOFF 2026-09-23 - task 21 Phase 1 reviewed and merged to main

The background agent dispatched below finished Phase 1 on 2026-09-19 (last
commit 12:54) and then sat unreviewed for 4 days — no session picked the
notification back up. Found and reviewed in this session's own `/doctor`
pass: build clean (0 errors, the same 4 pre-existing `svelte-check`-unrelated
warnings), both invariants below confirmed by grep (no coordinator has its
own `Task.Run`/`Timer`; none write directly to `_activePlayers`/
`_guildMembersIndex`), and the full suite run — 875/876, the one failure
(`Test_ContentValidatorScript_MalformedJson_ExitsNonZero`) is this machine's
Python install failing to import `encodings` on ANY script (`python
--version` works, running a script doesn't), reproduced identically against
pre-merge `main`, so it is not a regression from this branch. Merged with
`git merge --no-ff` (commit history preserved, 24 commits), worktree and
branch deleted. Phase 2 and 3 remain not started, same as the owner's
2026-09-19 checkpoint decision below.

---

# HANDOFF 2026-09-19d - task 21 Phase 1 dispatched, IN PROGRESS, unreviewed

Continuation of 2026-09-19c immediately below, same session. With 18 and 22
both at the PR stage (owner to merge), this session moved on to the last of
the three tasks named at the top of this handoff chain: task 21
(`SimulationEngine.cs` split). Per the owner's own 2026-09-19 checkpoint
decision (see 2026-09-19b below), **only Phase 1 (the notification-drain
plane, Tasks 1.1-1.21 of `docs/superpowers/plans/
2026-09-17-simulationengine-split-plan.md`) was dispatched — Phase 2 and 3
are explicitly out of scope for this agent, regardless of how smoothly
Phase 1 goes.**

**Dispatched to a background agent, its own fresh worktree** (isolation:
worktree via the Agent tool, NOT one of the existing worktrees) at
`.claude/worktrees/agent-ab3d7ddeb74716528`, branch
`worktree-agent-ab3d7ddeb74716528`, forked from `main` at `cd0207e` (i.e.
after PRs #11/#12 were opened and today's docs commit landed — this
worktree already has the current state of everything above).

**What Phase 1 is doing:** extracting 36 inline notification-drain blocks
out of `EngineLoop` (`SimulationEngine.cs`, roughly lines 748-1656) into
static per-domain coordinator classes under `Domain/Combat`, `Domain/
Economy`, `Domain/Progression`, `Domain/Social`, `Domain/Shared` — smallest/
safest first, ending at Task 1.21's review gate. Six queues are explicitly
excluded from Phase 1 by the plan itself (they mutate `_activePlayers`/
`_guildMembersIndex` or touch session-lifecycle/register-swap concerns) —
the agent was told explicitly not to "finish the job" by moving those
anyway.

**This is pure refactoring, not a feature — the proof standard is
different from every other task in this chain.** Per the plan's own Global
Constraints: the existing suite must pass with ZERO test changes. If any
existing test needed to change to keep passing, the extraction changed
behaviour and must be treated as a bug in the refactor, not patched away.
The agent was briefed on this explicitly and told to stop and report
rather than push through if it happens.

**When it finishes, review it the same way as tasks 18/22 (see the
6-step checklist in 2026-09-19b below), with one Phase-1-specific addition
to step 2:** confirm the single-writer invariant held (no coordinator
introduced its own `Task.Run`/`Timer`/independent scheduling — every
extracted drain is still a callee of the tick thread) and confirm no
coordinator mutates `_activePlayers`/`_guildMembersIndex` directly (a
`ref` into `_activePlayers` is fine; `_guildMembersIndex` must only be
read, as `IReadOnlyDictionary`). These are exactly the properties no test
in this repo can see if violated — CLAUDE.md's own words for this class of
bug: "the failure mode is a torn struct read at 10Hz."

**Do not merge without the owner's own look**, same as PRs #11/#12 — this
one especially, since a mistake here is architecture-wide rather than
contained to one engine.

---

# HANDOFF 2026-09-19c - tasks 18 and 22 built, tested, and opened as PRs
#11/#12; NOT merged; task 22 found a new real bug (task 24)

Continuation of 2026-09-19b immediately below: this session resumed both
background agents (in their SAME worktrees, not fresh ones), reviewed their
work, rebased both branches onto current `main`, rebuilt and ran the full
suite fresh on each, pushed, and opened PRs. **Neither PR is merged.** The
owner said they will do the merge themselves after their own read — do not
merge either without that.

**PR #11 — task 18 (durable grant retry outbox).** All 4 plan tasks
committed (`7f8ef13`, `f03020e`, `b34894d`, `ab73367`, rebased onto `main`
at `a44fadd`). The agent resuming this worktree found a real defect left by
whichever agent did the original Task 1 pass: the enqueue call in
`GrantVillagePassiveProductionAsync`'s catch block had been left commented
out behind a `TEMP-DISABLED-FOR-RED-CHECK` marker from an earlier TDD
red/green cycle — it logged "queued for retry" but never actually queued
anything. Fixed. Also found the plan's own poison-row test assumption was
wrong: neither `CommodityRecords` nor `EquipmentInstances` actually
declares an FK to `PlayerRecords` in this schema (verified by grep and by
inspecting the EF model), so a missing-`PlayerRecords`-row trick produces
zero failures, not a foreign-key violation. Tasks 2-4's tests use a
test-local Postgres `BEFORE INSERT OR UPDATE` trigger instead (a genuine
forced write failure, cleaned up in `finally`, no schema/production
change). Full suite, fresh rebuild on the rebased branch: **886/888**, the
2 failures both pre-existing/environmental (the DaVinci-Resolve
`PYTHONHOME` content-validator issue, and an `E2EGameLoopTest` port-8081
collision self-inflicted by running this suite concurrently with PR #12's
verification run on the same machine — confirmed clean in isolation).

**PR #12 — task 22 (sustained-load test).** Task 1 (harness extraction) was
already committed; Task 2 (`SustainedLoadTests.cs`) is now committed
(`dd9d5b2`, rebased onto `main`). The pre-existing draft was further along
than expected and already had two corrections beyond the plan's literal
snippet (seeding `GuildId` for the market escrow gate, excluding `"gold"`
from the materials sum so combat gold alone can't mask a dead loot worker).
The resuming agent fixed two harness bugs: epoch was never echoed on
outgoing commands (real epoch drift from checkpoint-triggered bumps blew
past the 5-tick tolerance and got every session security-terminated within
~32s), and cancelling a pending `ReceiveAsync` aborts a `ClientWebSocket`
rather than closing it gracefully (wrapped in try/catch for the reconnect
leg). **The test is genuinely red, on purpose, per the plan's own
instruction to report a real finding rather than patch it green — see task
24 in `docs/TASK_BOARD.md` for the bug it found** (a `ReloadState` from
any market/guild/crafting/breeding command silently drops the legacy
single-character path back to idle, losing an in-progress fight; NOT a
pool-contention artifact — reproduces regardless of the pool bound). Full
suite, fresh rebuild on the rebased branch: **875/877**, the only failures
the documented `SustainedLoadTests` finding plus the same pre-existing
content-validator issue as PR #11.

**Both PRs' branches live in the SAME worktrees as before** —
`.claude/worktrees/agent-a06d113ef8bcf772f` (PR #11) and
`.claude/worktrees/agent-a92b136ad4b9d307b` (PR #12) — pushed to
`task-18-durable-grant-retry` and `task-22-sustained-load-test` on
`origin`. Clean those worktrees up once each PR is merged
(`git worktree remove`), same as every prior round.

**What's still open, unchanged from 2026-09-19b:** task 21 (SimulationEngine
split) remains brainstormed, corrected, and deliberately not started —
nothing in this round touched it. Task 24 (the newly-found `ReloadState`
bug) needs its own scoping/fix pass, not a same-session patch — see its
board entry for the two candidate fix shapes.

---

# HANDOFF 2026-09-19b - two background agents in flight, session paused near
its usage limit before reviewing either

**Read this before anything else if picking up this session's work.** Two
background agents were dispatched and were STILL RUNNING when this session
paused. Neither has been reviewed, verified, or merged. Do not assume either
is correct - every prior task this session merged (17/19/20/23) needed real
fixes found only by reading the actual diff, not by trusting the agent's own
self-report (see 2026-09-19 handoff above for two concrete examples of that).

**Agent 1 - task 18 (durable grant retry outbox).** Implementing
`docs/superpowers/plans/2026-09-17-durable-grant-retry.md`, which was
re-validated against current code and updated in a brainstorming pass just
before dispatch (see that plan file's own "Re-validated 2026-09-19" note and
git history, commit `af2ffda`) - including a NEW Step 1b added during that
brainstorm: when the drain worker applies a row for an online player, notify
their live session (`ChestSaleGoldQueue` for gold, `EnqueueCommandResult` for
materials/equipment) instead of leaving them to find out at next relogin.
Building all 4 of the plan's tasks in order (table+outbox proven on offline
production; gathering; combat loot incl. the hard multi-kill accumulator;
the drain worker). Dispatched in its own git worktree (`isolation: worktree`
via the Agent tool) on a fresh branch off `main` at commit `af2ffda`.

**Agent 2 - task 22 (sustained-load test).** Implementing
`docs/superpowers/plans/2026-09-17-sustained-load-test.md` - a test proving
neither existing E2E test starts the loot worker (its own Task 1
prerequisite), then a scenario combining concurrent combat/gathering/
offline-catchup/checkpoints/reconnects against an artificially bounded
connection pool, the same shape as the 2026-09-06 loot-starvation incident.
Asked to prove the test actually catches a reintroduced version of that bug
before reporting done. Dispatched in its own git worktree, started before
the task-18 agent.

**When either finishes, the review checklist is the same one this session
used four times already:**
1. Read the actual diff (`git show --stat <commit>`, then the substantive
   files) - do not act on the agent's summary alone.
2. Spot-check the riskiest parts by hand (task 18: the Task 3 accumulator's
   interaction with auto-salvage gold and the two-gold-paths rule; the live-
   notify step actually enqueuing to both queues; task 22: whether it really
   proved the test catches a reintroduced bug, or only asserted the happy
   path).
3. Cherry-pick (or take the branch directly) onto a FRESH branch off current
   `main` - `main` has moved since either agent's worktree was forked.
4. Rebuild, run the FULL server suite (and client suite/`check:ratchet` if
   touched) on that clean branch - never trust the agent's own suite numbers,
   which are relative to a stale baseline in its own worktree (this bit two
   different agents this session, in two different ways - see the
   `task-17-offline-production-failure-visibility` PR's description for one
   of them).
5. Push and open a PR against `main`. Do not merge without the owner's own
   look, per how every PR this session got merged.
6. Clean up the worktree and its branch once merged (`git worktree list`,
   remove what's fully landed) - this session left three stray worktrees
   post-merge once already and had to sweep for them.

**Task 21 (SimulationEngine.cs split) - brainstormed, corrected, NOT
started.** Session paused here deliberately (approaching a usage limit) -
the owner explicitly said not to start coding it this session. What's
settled:
- Decisions already on record (2026-09-17, re-confirmed 2026-09-19): Option
  A (drains) then B (command dispatch) then the safer half of C
  (`ProcessSubTick`'s three branch BODIES only, dispatch stays put); static-
  class coordinators taking `ref TickStatePayload`, no DI; phase-gated -
  Phase 2 does not start until Phase 1 is committed and green, Phase 3 not
  until both are.
- **A real correctness bug in the plan itself was found and fixed** (commit
  `4b55377`): Task 3.1 was written around the crafting-fallthrough-to-combat
  bug and explicitly said to PRESERVE it (omit the `return`) - that bug was
  independently fixed by PR #7 two days after this plan was written. Running
  Task 3.1 as originally written would have silently reverted a live
  production bugfix. Corrected; Phase 3's manual-verification step now
  expects the opposite of what it originally said.
- Phase 1 (the drain plane, `SimulationEngine.cs:748-1657`) was re-verified
  against current code and is completely unaffected by any drift since
  2026-09-17 (both the crafting-fix's +13 lines and task 19's +1 line land
  well after Phase 1's range) - **it is ready to dispatch exactly as written,
  the next time someone picks this up.**
- Owner chose to checkpoint after Phase 1 rather than commit to all three
  phases in one sitting - dispatch Phase 1 alone first, verify the full
  suite is green with ZERO test changes (the plan's own proof-of-correctness
  standard for a pure refactor), and only then come back for a fresh
  decision on Phase 2/3, not a continuation on autopilot.
- Phase 3's line numbers beyond Task 3.1 (Task 3.2's gathering extraction,
  etc.) were NOT re-verified - out of scope for a docs-only correction pass,
  needed before Phase 3 actually starts, not before Phase 1.

---

# HANDOFF 2026-09-19 - tasks 17/19/20/23 shipped, only 18/21/22 and Unity retirement remain

Written after the owner asked "is everything done" following the
2026-09-18c handoff below, which needed a real worktree sweep to answer
honestly rather than a yes - and then, once that sweep surfaced tasks
17/19/20/23 as genuinely open, they were implemented and merged the same
session. **Anyone picking this up should read this entry, then
`docs/TASK_BOARD.md`'s tasks 14-23 status line, before touching code.**

**Shipped and merged into `main`:**
- PR #6 - session revocation + password step-up (tasks 14, 15). See
  2026-09-18c below for the full record.
- PR #7 - a crafting character no longer silently fights monster 1 every
  tick (`SimulationEngine.cs`'s `ProcessSubTick`, missing `return` in the
  crafting branch). Found 2026-09-17 while scoping task 21, fixed and
  tested the same day, but left uncommitted on an abandoned worktree until
  recovered and merged 2026-09-18. CLAUDE.md has the trap entry now.
- Docs: all nine 2026-09-17 audit implementation plans (previously stranded
  on the `audit-fixes-14-17-19-20` worktree branch, never merged) are now
  under `docs/superpowers/plans/2026-09-17-*.md` on `main`, and
  `docs/TASK_BOARD.md` tasks 17-23 plus the Unity retirement entry below now
  point at them.
- **PR #8 (task 20)** - the wire's field-coverage guard extended to the
  Redis frame, checkpoint, and REST-cache-invalidation layers. Three new
  source-scan tests, each shaped to its own site rather than a copy-paste
  of the existing wire test.
- **PR #9 (tasks 17 + 19, combined)** - a failed offline production grant is
  now logged and counted (17), and a full warehouse now reports what it
  discarded, as a new wire field (19). Combined into one PR because both
  independently-dispatched agents edited the same method
  (`GrantVillagePassiveProductionAsync`); the two diffs auto-merged cleanly
  and were re-verified together before pushing.
- **PR #10 (task 23)** - Market/Larder/Character/Mailbox stop racing a
  guessed-delay REST refetch against the WebSocket. Not a new mechanism:
  three engines' success paths never called `EnqueueCommandResult`, so
  those screens fell back to a timer instead of the existing
  synchronous command-ack cache bust.

Tasks 17, 19, and 23 were implemented by three agents dispatched in
parallel (`superpowers:dispatching-parallel-agents`), each in its own git
worktree, since the plans themselves stated they were independent with no
shared state. Every agent's diff was read and independently re-verified
(full server + client suites, `check:ratchet`) on a clean branch off `main`
before merging - not just trusted from the agent's own self-reported
numbers, which in two cases (task 17's baseline arithmetic, task 23's
transient port conflict) needed a second look to explain correctly.

**Found and discarded, not shipped:** the `audit-fixes-14-17-19-20` worktree
also held an uncommitted, half-finished, EARLIER attempt at task 14 (its own
`CurrentSessionNonce` column and helper methods, dated 2026-09-17) - the same
feature PR #6 shipped properly two days later with review and tests. Stale
and superseded; discarded rather than merged.

**Cleaned up post-merge:** all worktrees and branches from this handoff
(`audit-fixes`, `session-security`, the three per-task agent worktrees, and
their branches, local and remote) have been removed - everything real that
was in any of them is now on `main`.

**What is genuinely still open:** 18 (durable grant retry) and 21 (the
`SimulationEngine.cs` split) both have plans, but both explicitly ask for a
fresh planning/brainstorming confirmation before code starts - the plans
are a few days old, untouched, and never validated against a real
implementation attempt. **22 (sustained-load test) has a plan and no
unresolved decision - it is the only item left in the "pick up directly"
bucket.** Unity retirement has a plan and is low-risk by design (three
independently-revertible steps) but is explicitly gated on the owner's
go-ahead since the last step touches the live prod Docker build and CI. The
offline-catch-up-cap question (bottom of the tasks 14-23 section) is a
design decision for the owner, not a task - do not "fix" it without being
asked.

**Lesson recorded here on purpose:** "is everything done" is a worktree-sweep
question (`git worktree list`, then `git status --porcelain -uall` and
`git log main..HEAD` in each one), not a single-PR question. A worktree can
sit for two days holding both a superseded duplicate of shipped work and a
live, tested, unmerged bug fix at the same time. Separately: independent
tasks with a written plan and no shared state are exactly what
`dispatching-parallel-agents` is for - doing them one at a time serially,
as this session initially did with task 20 before correcting course, wastes
wall-clock for no quality benefit.

---

# HANDOFF 2026-09-18c - sessions became revocable, and device logins step up

Closes tasks 14 and 15 from `docs/TASK_BOARD.md` (both P0, from the
2026-09-17 Copilot audit). Full spec and 12-task implementation plan:
`docs/superpowers/specs/2026-09-18-session-security-design.md` and
`docs/superpowers/plans/2026-09-18-session-security.md`.

**Task 14 - a logout/reset/theft-detection event now actually ends the
session**, not just future refreshes. A per-account `CurrentSessionNonce`
(nullable, additive migration - `null` means no revocation has ever
happened, so nothing already logged in was force-signed-out by the
migration itself) is checked against the JWT's `nonce` claim on every REST
call and WebSocket handshake, cached the same way the existing
AccountId->PlayerId lookup is. Bumping it - on `HandleAuthRevoke`, on
`PasswordResetEngine.CompleteResetAsync` succeeding, and on
`RedeemRefreshTokenAsync`'s replay-detected branch (which had to stop
returning `Guid.Empty` for the very account it was revoking, a bug in its
own right) - both fails the next validation and immediately force-closes
any live WebSocket for that account, reusing the existing
`ForceDisconnect(playerId)` this server already had for other security
evictions.

**Task 15 - a device-bearer session now has to prove a password before
completing a purchase or linking an OAuth identity**, if the account
actually has one. Every JWT carries a second claim, `m` (`"pw"`/`"dev"`),
threaded through refresh-token rotation via a new
`PlayerRefreshToken.AuthMethod` column. `HandleBillingVerify` and
`HandleOAuthLink` answer `403 {"StepUpRequired":true}` (never `401` - the
session is valid, this is a request for proof) when the session is `"dev"`
and `PlayerRecord.PasswordHash` is not null; a pure guest has nothing to
step up to and is unaffected. Scoped down from the audit's original list
once checked against live code: this game has no password-change,
email-change, or account-deletion command to gate at all.

**A separate, more severe finding surfaced while scoping this work**:
`HandleVerifyReceipt`, a third purchase-verification path reachable over
REST, trusted a client-supplied AccountId with no signature check -
anyone who knew their own AccountId could grant themselves free diamonds.
Fixed and deployed the same day as its own handoff (2026-09-18b, above).

**A final-review finding on Task 15's own migration, fixed before merge**:
`AuthMethod`'s C# default backfills every pre-existing `PlayerRefreshTokens`
row to `""`, which is not `"dev"` - so `RequiresPasswordStepUpAsync` would
have silently and permanently skipped the step-up check for every
device-bearer session that existed before this deploy. `AddSessionSecurity`'s
`Up()` (unshipped, edited in place rather than patched by a second migration)
now backfills those `""` rows to `"dev"` explicitly, the safe direction: a
legacy token on a password-holding account gets one satisfiable step-up
prompt instead of the gate never applying to it at all.

**A finding from Task 10's own review, fixed before merge**: the new
password check on `/api/v1/billing/verify` was not initially covered by
`AuthThrottle` (the rate-limiter every other password check in this server
goes through), which would have made it an unthrottled, 210,000-iteration-
PBKDF2-per-guess password oracle - exactly the kind of exposure this task
exists to close, reopened by the fix itself. Caught in review, fixed before
merge.

**Verified:** full server suite 860/861 (the one failure is a pre-existing,
unrelated local Python environment defect - `ModuleNotFoundError: No module
named 'encodings'`, a corrupted `PYTHONHOME`); full client suite 532/535 (3
pre-existing skips); `check:ratchet` at the pre-existing 4-error
`GuildOps.svelte` baseline; `npm run exercise` 148/149 (the one failure is
a probabilistic breeding-trait check unrelated to this work - trait
inheritance is a 50-90% chance, not guaranteed, and this plan never touched
the breeding engine).

**Not verified in a real browser**: the client-side password-prompt UI
(`Store.svelte`). It is structurally unreachable in an ordinary dev
session - purchases refuse to even attempt on a non-native platform before
any network call fires, and the 403 case specifically requires a
device-bearer session on a password-holding account, which the dev fixture
doesn't produce. A human should click through it once on a native build or
a hand-constructed device-bearer session before this ships to players.

**Deploy note:** the migration is additive (two nullable/defaulted
columns), take a Supabase backup first anyway per this project's own
precedent.

**Follow-up, found by the final review, deliberately not taken here:** the
WebSocket handshake's `"Unknown account"` close reason (a resolved,
non-revoked JWT whose account no longer exists) has the same shape as the
bug this handoff just fixed - it does not contain "token", so
`interpretClose` treats it as a transient drop and loop-reconnects rather
than showing the login screen. Pre-existing, not introduced by this plan,
narrow (requires an account to vanish out from under a still-valid token);
parked rather than folded into this fix wave.

---

# HANDOFF 2026-09-18b - an unauthenticated free-diamonds route was live

Found while scoping the session-security work below, not from the Copilot
audit: `/api/v1/billing/verify-receipt` routed to `HandleVerifyReceipt`,
which trusted a client-supplied `AccountId`/`TransactionId`/`ProductId` out
of the request body and credited diamonds with no signature check - the REST
wrapper around `VerifyPurchaseAsync`, documented as the legacy path for the
internal WebSocket opcode 39 handler, never meant to be reachable over
public HTTP. The web client's own `billing.ts` believed this exact URL was
the hardened, signature-checking endpoint (its own header comment said so)
and had always posted there; the real hardened endpoint (`VerifyReceiptAsync`,
which checks the store's signature) sits at `/api/v1/billing/verify`
instead - a naming trap, not a missing feature. Net effect before the fix:
every real purchase 500'd (mismatched request body), while anyone who knew
their own AccountId could grant themselves unlimited free diamonds by hand
against the same URL, no purchase or signature required.

Fixed by removing the vulnerable route and its dead handler and repointing
the client at `/api/v1/billing/verify`. `Test_E2E_Billing_
UnsafeVerifyReceiptRouteIsGone` pins both halves: the old route is gone, and
the real one refuses an unauthenticated request rather than trusting one.

**DEPLOYED 2026-09-18** (`84fe16c`). No migration. Verified live: the old
route now answers this server's generic 400 for any unmatched path (not a
diamond grant), the real endpoint answers 401 with no bearer token,
production smoke 26/26.

---

# HANDOFF 2026-09-18 - the deploy pipeline was dead, and PR #5 went live

Picked up mid-stream: the breeding-traits plan, round 3's foundation, the
Market fix and the Copilot audit (below) had all already been implemented and
merged to `main` across PRs #1-#5 by earlier sessions, but the local `main`
checkout was 38 commits behind its own remote and nobody had noticed.

**The CI/CD pipeline had been dead since 2026-09-16.** `Build, Test, and
Deploy` failed on every one of the last five pushes to `main` (PRs #1, #2,
#4, #5, and one direct push) - not from anything in those changes, but
because `.github/workflows/deploy.yml`'s "Set up the Android SDK" step asked
for the legacy `tools` package. Google has removed it from the SDK
repository; `sdkmanager` resolves its package list in order and aborts on
the first miss, so it never reached `platform-tools`/`platforms;android-36`
/`build-tools;36.0.0`, and everything gated behind that job - the Docker
build, migrations, deploy - was silently skipped every time. Fixed by
dropping `tools` from the packages list (`d0c548a`); confirmed green on the
next push (`Build and Test`, `Client Checks`, `Build and Push Docker Image`
all pass). Note this workflow's `migrate`/`deploy` jobs are gated on
`vars.KUBE_DEPLOY_ENABLED`, which is unset - they are a dormant Kubernetes
path, not this project's real deploy mechanism, which stays the manual SSH
push described in `ops/oracle/README.md`.

**DEPLOYED 2026-09-18** (`d0c548a`, manual SSH push + `docker compose up -d
--build`). This carried PR #5 (the village/feast gold-sync fix, task 16
below) live for the first time - production had only had round 3's
foundation and the Market fix until now. No new migration in this range (the
breeding-traits migration already applied 2026-09-16); cold-boot
reconstruction: 45 sessions, gateway open; production smoke 26/26.

---

# HANDOFF 2026-09-17 - round 3's foundation deployed, and a Market checkbox fix

`docs/superpowers/plans/2026-09-17-round-3-translation-foundation.md`'s five
tasks (six languages agreeing end to end across server schema, wire bound,
and client schema, plus the two guardrail tools) landed via PR #2, and a
real Market bug found the same day - filter checkboxes stretching to
272-288px and shifting position row to row, because `.filters input` also
matched every checkbox nested inside the fieldset - landed via PR #4.
**DEPLOYED 2026-09-17** (8352a2d). No migration - both changes are content
and code, not schema. Verified live: `/gamedata/localizations.json` serves
real Es/Fr text and corrected Cs diacritics, the app log shows a clean
44-session cold-boot reconstruction, and production smoke is 26/26.

Round 3 is still only its foundation - see `docs/TASK_BOARD.md`'s note on
task ordering; the ~27 screens' actual UI-chrome strings are unmigrated,
per-screen follow-up work.

---

# HANDOFF 2026-09-17 - a GitHub Copilot audit, verified claim by claim

The owner ran GitHub Copilot's repo-analysis tool against this codebase
(`docs/github_analysis.md`, outside this worktree at the main checkout) and
asked every claim to be checked against real code before anything from it
was trusted - the password-reset "still needs the owner" note earlier this
same day had just turned out to be stale, which is exactly the failure mode
an AI-written audit can repeat at scale if believed uncritically.

Four parallel read-only investigations checked all six sections against real
files, line numbers, and measured values. **One claim was false and mattered
more than a wrong line number:** the audit (echoing `CLAUDE.md`'s own text)
described the codex DAMAGE multiplier as "142x and deliberately still open."
It was fixed 2026-09-06 - `CodexEngine.DamageMultiplierFor` is
`1 + 0.04 * sqrt(levelSum)`, a diminishing curve, 5.76x on the account the old
142.8x figure was measured against. `CLAUDE.md` is corrected. Everything else
checked out: five quantitative claims matched exactly (the 1500ms shutdown
drain, the 200,000 offline-burst caps, the 25,000/5,000/200 browser caps),
two security gaps are real and now scoped (device-bearer login, access-token
revocation), and the Village/feast gold gap this file already tracked above
was independently reconfirmed by the same pass.

**Ten confirmed findings are now on the board** as tasks 14-23 in
`docs/TASK_BOARD.md`, each with file:line evidence and enough implementation
detail to be picked up directly - two of the cheapest and most concrete
(the Village/feast gold gap, task 16) already have a full implementation plan
at `docs/superpowers/plans/2026-09-17-village-gold-sync.md`. One item -
whether the 12-hour offline cap being per-login-gap rather than a rolling
daily budget is an exploit worth closing or acceptable idle-game design - is
recorded as a decision for the owner, not a task, since "fix" isn't obviously
the right answer.

---

# OPEN BACKLOG ITEM, added 2026-09-17 - retire the Unity project

The owner wants `client/` (the Unity project) deleted, since the web client is
the only one that ships (`client_web/`, per this file's own header table -
Unity is "retired... kept only for artwork/audio the web client fetches from
the server"). **In progress 2026-09-24 (task 34, owner go-ahead given),
branch `chore/retire-unity`.** Plans: the revalidation
`docs/superpowers/plans/2026-09-23-task-34-retire-unity-revalidated.md`
(read first) and the base plan
`docs/superpowers/plans/2026-09-17-retire-unity-project.md`** (3 conservative,
independently-revertible tasks: confirm every reader, build a keep/delete
manifest and verify all six readers pass locally, then the actual deletion,
**explicitly gated on a separate human go-ahead** since it touches the live
prod Docker build and CI). Recommends leaving `client/Assets` in place rather
than renaming it. Found one reader the note below missed:
`server/FolkIdle.Server.Tests.csproj` compiles a shared tutorial state machine
that lives inside the Unity tree despite not being Unity-specific. The
explicit instruction is to be careful: this is not a clean removal, because
live infrastructure reads out of `client/Assets` today.

Checked before writing this down, so the caution is concrete rather than
generic - `client/Assets` is a load-bearing SOURCE directory for at least:

- `client_web/scripts/generate-sprites.mjs` and `ops/tools/generate_sprites.py`
  read raw art out of it to produce `client_web/src/lib/ui/sprites.generated.ts`
  and the `SpritesWeb` tree.
- `ops/oracle/web.Dockerfile` `COPY`s `client/Assets/Images/SpritesWeb` directly
  into the production image build.
- `ops/validate_audio.py` and `client_web/src/lib/ui/audio.ts` read clips out
  of `client/Assets` (this is the file behind the "Audio: N real clips in the
  publish output" build-time check CLAUDE.md's deploy log shows).
- `server/FolkIdle.Server.csproj` and `server/FolkIdle.Server.Tests.csproj`
  both reference paths under `client/Assets`.
- `.github/workflows/unity_client.yml` still triggers a Unity CI job on every
  push touching `client/**` - gated behind a `UNITY_LICENSE` secret so it
  likely no-ops today, but it is a live workflow, not dead YAML, and deleting
  `client/` without also retiring this file leaves a workflow with nothing to
  build.
- `server/Dockerfile`, via `ops/oracle/docker-compose.yml` (`context: ../..`,
  `dockerfile: server/Dockerfile`) - the image PRODUCTION runs. Its code names
  no `client/` path, but its `COPY . .` of the repo root is what lets the
  csproj globs find the audio and SpritesWeb, and its RIFF check ("Audio: 11
  real clips in the publish output") is the production proof the audio
  survived. A reader in effect.
- Dev-only, not in any build or CI: `tools/clean_sprites.py` (Sprites ->
  SpritesWeb), `tools/prepare_backgrounds.py` (WithWhiteBackground/Background
  -> SpritesWeb/Backgrounds) and `ops/tools/generate_sprites.py`. They read and
  write real paths under `client/Assets/Images`, so a future MOVE of the tree
  must update them too.
- `client_web/src/lib/ui/audio.ts` only mentions `client/Assets` in a comment;
  it fetches `/audio/*` over HTTP.

Decision: **leave `client/Assets` in place** (no reader's path changes). The
deletion frees about **44 MB in ~1,423 tracked files**, not ~1 GB: the ~1 GB
is the source art, which stays, and `.git` does not shrink. The 4.2 GB local
`client/Library` is gitignored and untouched by any commit.

So the task is not "delete `client/`" - it is "separate the raw art/audio
SOURCE assets (which several pipelines still read) from the Unity PROJECT
around them (scenes, `.meta` files, `ProjectSettings/`, `Packages/`,
C# scripts under `Assets/Scripts` or similar, anything Unity-specific), keep
the former somewhere the existing pipelines can still find it (in place, or
moved with every reader above updated to match), and only then delete the
latter, plus `.github/workflows/unity_client.yml` if nothing still needs it."
Scoping and estimating this is future work; this entry exists so it is not
forgotten and not attempted as a single `rm -rf client/`.

---

# HANDOFF 2026-09-16 - breeding round 2: heritable traits replace the genes

The owner's round 2 ("redesign breeding and mutations") is done: the three
invisible genes (Speed, Crit, Yield) are retired outright and replaced by
**fourteen named, heritable traits** (11 helpful, 3 flaws), each a permanent
modifier a player can see on the Breeding, Ancestors, Village and Wiki screens
and that the combat/gathering engines demonstrably read - see the new
"### Traits" section of `docs/breeding_model.md` for the full catalogue and the
inheritance/mutation/newcomer math. `TraitRegistry` pins every trait to a bit
in `character_lineage_registry.TraitMask`; migration `AddBreedingTraits`
(`20260916113501`) only adds that column and `village_newcomers.TraitMask` -
**additive, no backfill**, so every existing ancestor and newcomer simply reads
as traitless until bred or arriving again. Race was not one of the retired
genes and was never invisible - it stays the genome's one live dominant/
recessive locus (`GeneticVector.LocusRace`) and still gates a pairing outright
in `BreedingGateRules`.

Two defects retired along with the genes:
- **The hidden -25% inbreeding growth penalty.** The old genes silently lost
  25% of both copies on an inbred pairing with nothing on the wire or the
  screen to say so - a real cost with no visible cause. The inbreeding penalty
  is now the same 60%-chance-of-a-flaw roll every other trait uses, so an
  inbred pairing's risk is visible in the preview like everything else.
- **Offline kills did not apply the Strength aptitude.** Fixed in `cf96adc`
  through one shared bloodline-bonus formula (`BloodlineBonuses.cs`) that
  online combat, offline combat and gathering all call now, instead of three
  separate reimplementations that had already diverged once (see the
  "Three paths grow a level" trap in `CLAUDE.md`).

Task 13 (this plan's final task) added `exercise.mjs` assertions that the
Breeding preview names the traits a child can inherit and states the mutation
chance, and confirmed the string "And its genes" no longer appears anywhere on
that screen.

**DEPLOYED 2026-09-16** (14bc2a3, PR #1). Backup first:
`~/backups/pre-breeding-traits-round2-20260916T213836Z.sql` on the box
(`characters`, `character_lineage_registry`, `village_newcomers` via a
`postgres:17` throwaway container - the box has no `pg_dump`, and `postgres:16`
refuses a 17.6 server). App log confirmed `Database migrations applied
successfully.` and a clean cold-boot reconstruction of 43 sessions; production
smoke 26/26, including Breeding, Ancestors and Village.

## Standing traps this added

- **A `check:overlap` finding is not evidence against whatever you just
  touched.** Task 13 saw `Village: button:"Upgrade" is covered by
  button:"Got it"` at 1500px and the first suspect was this plan's own trait
  badges, added one task earlier to `VillageFolk.svelte`'s newcomer list.
  Measurement said otherwise: `Village.svelte`'s `.grid` lays the newcomer list
  and the buildings `<section>` out as independent sibling columns
  (`grid-template-columns: repeat(auto-fit, minmax(19rem, 1fr))`), not a
  stacked flow, so the buildings column's "Upgrade" button sat at the same
  pixel whether the newcomer list measured 448px or 5709px tall. The real
  cause is the buildings column's own ~566px height coincidentally landing
  inside `OnboardingCoach.svelte`'s currently-queued fixed band - a
  pre-existing, fixture-state-dependent flake the checker's own header comment
  already warns about, unrelated to breeding and not fixed here.

---

# HANDOFF 2026-09-13 - breeding round 1 of 3: the pickers, the audit, the names

The owner asked for three things in order: fix what is broken in breeding
(round 1, this), then redesign breeding and mutations (round 2), then translate
the whole game into EN/ES/FR/DE/PL/CS (round 3). Rounds 2 and 3 are not started.

**The APK pickers.** Reported: "the selections glitch on mobile and sometimes do
not work". Both Breeding pickers were native `<select>`s whose option text
counted down every second (`resting 3421s`) with `disabled` off the same clock;
Android's WebView draws a select as a system dialog and a re-render under it
closes the dialog or drops the choice. Replaced by `PersonPicker.svelte`
(buttons; a bottom sheet on phones) with the rules in `breedingPicker.ts`, time
rounded to minutes. The Ancestors "Field..." select became slot buttons for the
same reason. Changing the hero now clears a partner who can no longer pair.
**Not verified on a device** - Chromium at 390px only.

**Defects found by auditing the engine:**
- Gold spent on a pairing never reached the live session, so the header showed
  the old balance until relogin. `BirthNotification.GoldSpent` moves
  `CurrentGold` only (the row is already debited). Login reads the DB row, not
  the Redis frame, so this was a stale display, not a dupe.
  **STILL OPEN elsewhere, now planned:** the Village upgrade and the feast
  debit `CommodityRecords["gold"]` the same way and move nothing on the
  session — confirmed still true 2026-09-17 against current code (not just
  this note). Plan: `docs/superpowers/plans/2026-09-17-village-gold-sync.md`.
  Task: `docs/TASK_BOARD.md`, task 16.
- A birth incremented `VillagePopulation` (work slots). Removed.
- `catch (Exception)` in both pairings reported nothing - a Serializable
  conflict (`40001`, which the concurrency test produces) looked like a dead
  button. New `CommandResultCode.BreedingFailed = 36`.
- Relatedness: engine and preview each carried an inline copy that stopped at
  siblings, and `AreRelated` (called by nothing) compared grandparents only to
  grandparents, so it missed the uncle/niece and grandparent cases it claimed.
  One `BreedingRelatedness`, two-generation set overlap. Cousins are inbred now.
- The Hall printed parents as Guid prefixes; it uses names.
- The Chronicle pass sat at the bottom of the Breeding screen. Moved to Progress.

**Names and races.** Character names are Old Celtic (Irish/Welsh/Gaulish), 40+40.
`CharacterNameBackfill` renames any name from the retired Czech tables once, on
`--migrate`. Newcomers get names from their row id (no column). Race display
names are English: Fairy (Vila), Vodyanoy (Vodnik), Bies (Bes); server
`GetRaceName` also stopped answering "Kobold"/"Moosleute".

**Two harness defects found on the way, both fail only in a live dev session:**
`exercise.mjs`'s `dismissToasts` clicked the FIRST button of every `.toast`, and
the "FolkIdle has been updated" prompt is a `.toast` whose first button is
Reload - so any client edit while Vite runs reloaded the page mid-script (three
runs died on Friends and then on the chat handle). It presses only × and
"Later" now. And `screens.mjs`'s `assertMatchesNav` read "Mail 6" as a missing
"Mail". Also: on a phone the first picker sheet was buried under the onboarding
coach and chat (z 40) despite z 1401 - an ancestor stacking context - so the
sheet is portalled to `<body>`, and the hardware back button closes it.
Final exercise 141/142, the one failure the known loot-panel timing flake.

**DEPLOYED 2026-09-13** (b181837). Backup first: `~/backups/pre-celtic-names-20260913T173954Z.sql`.
Live `--migrate` renamed 92 characters; production smoke 26/26.

**Found in the production log the same evening - EMAIL:**
- **A guest could never register on the same device.** The client sends its
  stored deviceId, which "Play as guest" had already bound to an anonymous
  account; `IX_PlayerRecords_DeviceId` collided and registration answered 500
  (three attempts in eight seconds, 18:36). The new account is now created
  without a device binding when the device belongs to someone else - the guest
  keeps it, because it is that account's only credential.
  `EmailRegistrationDeviceTests` failed first, then passed.
- **Password reset cannot send mail in production.** `FOLKIDLE_RESEND_API_KEY`
  and `FOLKIDLE_MAIL_FROM` are not in `ops/oracle/.env`, so `DisabledEmailSender`
  refuses every send while the screen promised "a reset link is on its way".
  The request endpoint now answers `{ EmailDelivery }` - a fact about the server,
  identical for every address, so no enumeration oracle - and the screen says
  plainly when no link was sent.
  **RESOLVED, undated in this doc until now.** The owner registered
  `folkidle.cz`, verified it with Resend, and set both values on the box
  (`FOLKIDLE_MAIL_FROM=FolkIdle <noreply@folkidle.cz>`). Confirmed live
  2026-09-17 by calling the endpoint directly: `curl -X POST
  https://folkidle.duckdns.org/api/v1/auth/request-password-reset -d
  '{"email":"...invalid"}'` answers `{"EmailDelivery":true}` - the server is
  actively running `ResendEmailSender`, not the disabled fallback.

**Round 2 material, observed but deliberately untouched:** `IsInbred` also
multiplies attribute growth by 0.75 for the character's whole life
(`RaceAttributeGrowth`), which neither the preview nor docs/breeding_model.md
mentions - and round 1 made cousins count as inbred. A newcomer's genome
has zero Speed/Crit/Yield, so marrying the village (the recommended strategy)
dilutes genes; gene "mutation" XORs the low five bits, so it can turn 31 into 0;
its rate shrinks per generation; the epic mutation is +1 to four numbers.

**Round 3 material:** `localizations.json` holds 28 keys, its Czech has no
diacritics ("Aktivni", "Zadny" - wrong, not stylistic), ES/FR are absent, and
`ValidateLanguageSwitchRequest` rejects wire ids above 4.

---

# HANDOFF 2026-09-12d - breeding was sealed at both ends

Reported by the developer playing his own game: "I was thinking of trying it but
man it was confusing, first I need to choose a hero that's level 50, I mainly use
one combat character that is level 88 but elder so I think because he is elder I
can't use him... and when I tried to breed the level 88 I couldn't even choose
him."

He was not confused. Measured against the live database:

```sql
SELECT count(*), count(*) FILTER (WHERE "Level" >= 50), max("Level") FROM characters;
-- 80, 0, 1
```

**Breeding has been impossible for every player since launch.** Both pairings
gated on `characters.Level >= 50`, and the only writer of that column anywhere
in the server was `DevFixtureSeeder`. A player's 88 is `PlayerRecords
.CurrentLevel` - the ACCOUNT level. Characters have never had one of their own.
It worked on the dev fixture, which writes the column by hand, and that is
exactly why it survived. The repo's own `grep for a WRITER as well as a reader`
trap, with the fixture doing the hiding.

Both of his other theories were wrong in the way the UI invited:

- **Elder never blocked anything.** The gate was `AgePhase < 1` - a child.
- **`IsElder` on a villager is a different word entirely.** It means "already
  married, spent", not old, and it sat on the same screen as the Elder age
  phase.

## Three more defects underneath it

1. **Ageing was a three-hour treadmill whose only exit was breeding.** Senior at
   two hours (-10%), Old at three (-20%), permanently, for any fielded
   character. The designed remedy is to breed a successor - the half that had
   never worked. His main carried 2,137,634 age ticks, about 59 hours fielded,
   all of it at -20%.
2. **The Breeding Grounds level did nothing.** Read in four places, every one a
   `<= 0` test. His was level 4; those three upgrades changed no number.
3. **`VillagerCeiling = 20` was unreachable.** Villagers rolled
   `2 + rand(0..InnLevel)` against an Inn capped at 12 by the Town Hall, so the
   real cap was 14. The file's own comment described numbers the game could not
   produce.

And `BreedingEngine` had **twenty `RollbackAsync` calls and zero
`EnqueueCommandResult` calls** - every refusal silent.

## What shipped

- **The gate is the building.** No level anywhere. `BreedingGateRules` is one
  pure copy called by the engine AND both preview endpoints - they were three
  hand-written copies that had already drifted (the roster preview checked race
  but not sex, so a woman chosen as the paternal parent priced an ELIGIBLE
  pairing the engine then refused in silence). `characters.Level` is dropped.
- **`AgePhaseCurve`** - one object, replacing four literals in `ProcessAgeSlot`,
  four more in `OfflineSimulationEngine` and a third copy of the penalty in
  `StatsCalculator`. Retuned to 1/40/80 hours at -5%/-10%. **No migration**: the
  phase is derived from `AgeTicks` every tick, so every live character
  re-derives on the first tick after deploy and gets its power back.
- **Two levers, one per phase of the climb.** The Inn's reach is
  `innLevel * 3 / 2`, so a maxed Inn actually reaches 20. The Breeding Grounds
  buys SELECTION - a chosen aptitude takes the better parent outright instead of
  the weighted coin (a 4 against a 6 keeps the 6 only 60% of the time) - 1 at
  level 4, 2 at 7, 3 at 10, never all four, plus `25 + level`% up-mutation.
- **Names.** `FolkNameRegistry` draws a Czech/Slavic name deterministically from
  the character id. The backfill is C# on the `--migrate` entrypoint, not SQL in
  the migration; see `CharacterNameBackfill` for why.
- **One flow instead of two tabs**, a `Breed for` panel that states what each
  building buys, and a Wiki page whose Inn and Grounds tables are DERIVED rather
  than hand-written.
- **Nine command result codes**, one per refusal, asserted distinct.

## Measured, printed and asserted (`BreedingClimbTests`)

| | Grounds 1 (no selection) | Grounds 4 | Grounds 12 |
|---|---|---|---|
| Inn 1 | stalls at 5 | 20 in 69 gens | 20 in 43 gens |
| Inn 5 | stalls at 11 | 20 in 51 gens | 20 in 39 gens |
| Inn 12 | 20 in 10 gens | 20 in 14 gens | 20 in 11 gens |

Past the village's reach the drift goes +0.210 to +0.326 a generation, so 25 to
the cap of 50 falls from 119 generations to 77. The Grounds-1 rows are the
reported complaint, reproduced.

## Three defects found by doing the work rather than by looking for them

- **The season payout was counting heads.** `SeasonalRotationEngine` summed
  `level²` across `CharacterRecords` for the end-of-season legacy shards, so
  with every character stuck at 1 the whole level component was a count of
  characters - a level-88 account and a fresh one earned the same. It reads
  `PlayerRecords.CurrentLevel` now.
- **A granted adult was demoted to a child.** `CharacterGrantEngine` wrote
  `AgePhase = 1, AgeTicks = 0`, and the tick derives the phase from the ticks -
  so a new account's founder and every boss race-pair reward became CHILDREN the
  instant they were fielded and could not breed for an hour.
- **`BreedingGateTests`' own source assertions searched the file PATH** rather
  than its contents, so "there is no `Level < 50` in the engine" could never
  have failed.

## Standing traps this added

- **A column with no writer is not a field, it is a trap.** Before gating
  anything on a stored value, grep for what writes it. `characters.Level` had a
  reader in five places and a writer only in the dev fixture.
- **A fixture that can do something no real account can is worse than no
  fixture.** This one wrote the gate's own column, so the single account
  anybody tested on was the single account that could pass. It has now also
  been caught seeding a Breeding Grounds BELOW the level that buys a selection,
  which made the new feature undriveable by hand.
- **Two fields describing one fact will disagree.** `AgePhase` beside
  `AgeTicks`, where one is derived from the other every tick. Store the durable
  one; derive the cache.
- **When a word means two things on one screen, the player will pick the wrong
  one.** "Elder" was an age phase and also a spent villager. The second is not
  called that anywhere a player can see any more.
- **`exercise.mjs` needs the browser closed.** A Playwright session left signed
  in as the fixture disables every Fight button, and the script reports it as
  "every Fight button is disabled" rather than as a session conflict.
- **Two of `exercise.mjs`'s combat checks are timing-flaky** - the monster
  health bar's distinct-width count and the loot panel's row count both sample
  an async result on a fixture geared to kill between samples. A clean run is
  134/134; a run that fails one of those two and nothing else is not a
  regression.

---

# HANDOFF 2026-09-12c - the boss wall, and why health could not be the gate

Reported by the developer playing his own game: "today I have beaten the tier 4
boss, so out of curiosity and as dev I tried to beat Malakor too, and to my
surprise if I didn't stop he would be dead with just all tier 4 gear".

Measured from the live database, the set doing it was eight pieces of
**RegionTier 4** at quality tiers 8-12 with **every affix Legendary**. Malakor is
the last monster in the game.

## The cause

`BossFirstClearRules` carried a flat 5x health / 2x attack for all five region
bosses. One pair of numbers cannot be a real fight at level 10 and at level 100
against gear that has grown by two orders of magnitude in between.

It is a per-region table now (3/4/6/9/14 health, 3.7/2.6/5.7/11.4/21.4 attack),
and the numbers are SOLVED rather than chosen - see below.

## The measurement that changed the design, and is the real lesson

The first attempt calibrated everything against a level-100 character, on the
reasoning that "the wall is about gear". Three things came out of the projection:

1. **Gear is under 1% of the health bar at level 100.** 624,491 HP in region-4
   T14 against 630,648 in region-5 T11. `ProgressionEngine.BaseMilliHpForLevel`
   is the bar; gear is noise beside it.
2. **Nothing can kill a fed character.** Auto-eat restores 12% of max HP per food
   tier every 2.5 s, so a level-100 character with region-5 food sustains about
   **147,000 HP/s** against a boss dealing 34,000/s. The larder out-healed
   Malakor more than fourfold. This is the trap the tick already records:
   *"nothing could kill a player who owned fish, so a boss was a check on
   inventory rather than on equipment, and every attempt to make gear the gate
   failed against it."*
3. **Calibrating the early bosses at the cap would have been catastrophic.** The
   region-1 boss needs roughly 4,000x its authored attack to threaten a level-100
   character - and would then one-shot every real new player meeting it at level
   20.

So the reference level is the top of each region's own band: **twenty levels a
region**, the design's own pacing and the same mapping `ProgressionRateTests`
uses. Region 5's band top is level 100, which is where Malakor is actually fought
and why the wall must hold at the cap. The live account was level 88 - inside
region 5's band, one region behind on gear, exactly the case now refused.

**What makes the wall work is MITIGATION, not health.** Incoming DPS across the
three region-5 candidates is 33,991 / 21,695 / 15,940 - a 2.1x spread, all of it
armour and block from the gear's own region and rarity. The attack multipliers are
set so the larder covers the required set and not the sets below it, and the
windows were found by bisection.

## An invisible ceiling this uncovered

`SimulationEngine` saturated incoming `rawDamage` at `int.MaxValue`. That was a
correct overflow fix (a 5.3M-attack monster overflowed int and dealt 1 HP a hit)
and also a CEILING on any future wall: 2.147e9 milli-damage is about twelve times
Malakor's authored attack, and region 5 needs twenty-one. The path is `long` now,
with the subtraction onto the `int` PlayerHp clamped (`MinimumRepresentableHp`).
Without it the tuning table would have been silently truncated and the wall would
have looked tuned while being capped.

## Measured outcome

| boss | required set | two tiers below | a full set one region behind |
|---|---|---|---|
| Alpha Wolf | wins in 194 s | dies in 40 s | - |
| Shadow Lynx | wins in 346 s | dies in 66 s | dies in 2 s at EVERY tier 1-14 |
| Magma Wyrm | wins in 592 s | dies in 32 s | dies in 2 s at EVERY tier 1-14 |
| Frost Titan | wins in 815 s | dies in 6 s | dies in 2 s at EVERY tier 1-14 |
| Malakor | wins in 1,190 s | dies in 16 s | dies in 2 s at EVERY tier 1-14 |

The required ladder is quality 4 / 7 / 8 / 10 / 11 in the boss's OWN region, with
Rare / Epic / Legendary affixes for regions 3 / 4 / 5. Region 2 asks for 7 rather
than the 6 first sketched: affix count steps at 4, 7, 10 and 13, and tiers 4 and 6
both carry two, so "6 wins, 4 loses" was a 4% window between two mechanically
identical sets.

## The Transcendent trophy

The first clear of each region boss now grants one QualityTier-14 piece of that
boss's own gear - five per account, ever, and the game's only reliable source of
tier 13-14 (fusion stops at the Forge ceiling of 12 and the drop weight is 0.0001
against 196.7). Granted inside the codex transaction that moves the boss's
KillCount off zero, which is the same durable first-kill transition the race
unlocks hang off. NOT from `DefeatedRegionBossMask`, which is a payload cache a
reconnecting session re-presents - granting from that pays a trophy per relogin.
Affix rarity rolls normally: the trophy is the best item FRAME, not a finished
item, and the reroll economy is how a player finishes it.

## Standing traps this added

- **A wall tuned against the level cap is not a wall, it is a level gate.** Health
  scales with level and gear does not, so "gear decides survival" is false at the
  cap in both directions. Calibrate at the top of the region's own band.
- **The larder is the real boss-fight ceiling.** Any future attempt to make a
  fight harder by raising attack has to clear ~147,000 HP/s of sustain at level
  100 first, or it changes nothing at all.
- **An int saturation is a silent balance ceiling.** It was introduced as an
  overflow guard and became a cap on content nobody could see; the guard was
  right and the type was wrong.
- **`BossWallTests` is the ledger.** It projects the reference character and
  asserts where the break-even falls. Retune freely; that test says what you did.
  `BossGearBenchmark` calls the LIVE damage model rather than a copy, so a change
  to armour, crit or attack speed moves the projection with the game.

---

# HANDOFF 2026-09-12b - auto-reroll tells the truth once

Driven by a player report in two halves: "when I try to do like 50 rerolls I
think it sometimes skips the legendary", and "on mobile I get many notifications
(green done) when I do rerolls, because every reroll it's popping next
notification".

Both were real, and a third defect sat underneath them that nobody had reported
because its symptom is silence.

## What was wrong

1. **The loop decided on uncommitted state.** `AffixRerollEngine` held
   `LastRerollResultRarity` / `LastRerollResultAffixId` as INSTANCE fields,
   assigned before `SaveChangesAsync` and never cleared on a rollback - and
   `Program.cs` constructs ONE engine for the whole server while
   `SimulationEngine` dispatches reroll commands through `SafeDispatchAsync`,
   which is concurrent. A Serializable conflict therefore left the loop reading a
   roll that had been rolled back, so a run could stop on a Legendary the player
   never received. The file's own comment claimed "not thread-shared: one engine
   instance handles one request at a time", which was false.
2. **Every attempt reported itself.** `ExecuteRerollAsync` ended with
   `EnqueueCommandResult(Success)` inside the attempt, so a fifty-attempt run was
   fifty toasts.
3. **No reroll said anything at all.** Measured in a browser on the dev fixture:
   a single reroll, a fifty-attempt run and a deliberately impossible stop
   condition produced NO message of any kind. The affix changed and the gold was
   deducted, so the command worked - only the answer was missing.

## Why (3) happened, and what it means beyond rerolls

The reroll path sets `IsSuspended = true`, so the per-player broadcast loop skips
that player; and it finishes by enqueuing `ReloadState`, whose drain replaces the
live payload with one `LoadPlayerState` built from the database. The command
result ring (`CommandResultSlot0-3`) and `CommandResultTickCounter` live on the
payload and in no table, so the server's reply was written into the ring, never
broadcast, and then overwritten with zeros.

**Fusion, the market, the village and crafting all end with `ReloadState` too**,
so all of them lost their result messages the same way.

`StateReloadMerge.CarryLiveOnlyFields` now carries that ring across a reload.

**The open half of this, deliberately not fixed here:** the ring is one member of
a whole family of runtime-only payload fields, and a mid-session `ReloadState`
zeroes all of them. The inventory is
`StateUpdatePacketFieldCoverageTests.RuntimeOnlyByDesign` - the victory and death
cards, the offline summary, `CurrentMonsterId`/`CurrentMonsterHp`,
`GatheringProgressTicks`. Each is a separate judgement about what a mid-command
reload should mean (rerolling mid-fight currently discards the damage done to the
current monster), and carrying them over blind would trade a known defect for an
unknown one. Whoever picks this up: decide them one at a time, and extend
`StateReloadCarryTests`.

## What the player sees now

One message per run, naming which ending happened - `AutoRerollConditionMet`
(23), `AutoRerollAttemptsSpent` (24), `AutoRerollConditionImpossible` (25). The
first two are not failures and are styled like Success (`COMMAND_RESULT_OK_CODES`);
the third replaces "the server rejected that" for a target the item can never
roll, which is how the feature came to look dead. The panel also states its own
rule - "Stops only on Legendary Hp - it keeps rolling through every other stat" -
because the rarity floor and the stat constraint combine with AND and nothing on
screen had ever said so.

The cost was already correct: `RerollGoldStreakGrowth` is 1.0 and the charge
happens per attempt performed, so a run that stops on its fifth attempt bills
five. That is now pinned by a test and stated on the panel.

## Standing traps this added

- **A result written while a player is suspended is a result nobody will see.**
  The broadcast loop skips suspended players, so anything written into the ring
  during a suspended window depends entirely on surviving the reload that ends
  it.
- **`client_web/tests/commandResults.test.ts` used to check codes 0-15 with a
  hand-written bound, while the enum had reached 22.** Seven codes were added
  after it and it checked none of them; codes 16 and 17 did ship with nothing to
  render them. It parses `CommandResultCode` out of the C# now. A ratchet nobody
  watches fails open - the same lesson as the sprite walk and the typecheck
  ratchet.
- **The auto-reroll loop is pure now (`AutoRerollRunner`) and its tests need no
  Docker.** Every earlier reroll bug was found in production because every reroll
  path needed Testcontainers. Keep new decisions on that side of the line.

---

# HANDOFF 2026-09-12 - the app updates itself, and nine more device findings

Two blocks of work, both driven by a phone rather than by a test.

## The app updates itself now

Asked for as "like some game when the player logs in and the game downloads the
update". That is the standard shape and it is what was built: the install is a
SHELL (the APK - Java, plugins, permissions) and the CONTENT is `dist/`, which
arrives over the air. `@capgo/capacitor-updater`, self-hosted - `statsUrl` and
`channelUrl` are `""` so nothing reports to a third party.

**`notifyAppReady` is the whole feature.** Over-the-air updates introduce a
failure mode nothing else here has: a bundle that cannot boot. This repository
has shipped exactly that (`<Snippet />` instead of `{@render Snippet()}`,
svelte-check clean, screen dead). In an APK the fix is another APK; over the
air, without a rollback, every phone that took it is bricked - and the updater
is INSIDE the broken bundle. The plugin's dead-man's switch restores the
previous bundle unless the app confirms it booted, so the call is made AFTER the
Svelte mount, never at import time, and deliberately does not wait for the
server.

**The endpoint fails closed.** `/api/v1/app/bundle` answers "no bundle
configured" unless both `FOLKIDLE_BUNDLE_VERSION` and `FOLKIDLE_BUNDLE_URL` are
set. A wrong answer to an update check is not a failed request - it is every
phone applying something broken.

Version is the commit count as `1.0.<n>`: monotonic, reproducible, and above the
APK's `versionName` of "1.0" under semver so a fresh install does not ignore
every bundle for ever. Computed on the HOST, because the image's build context
has no `.git`. One `dist` feeds both the site and the zip in one image build.

Verified against production: the endpoint names 1.0.462, that URL serves
18,035,100 bytes of `application/zip`, and the archive opens with `index.html`
AT THE ROOT - the one structural property that decides whether an applied bundle
is the game or a blank page.

Known and deliberate: the whole bundle travels, ~17 MB of which ~16.9 MB is
artwork that did not change. The plugin supports differential downloads via a
file manifest (~25x smaller), but the hash format must match byte for byte and
getting it wrong fails SILENTLY. Needs a device.

**Not verified on hardware.** No update has been watched landing on a phone. The
first device session should install an old APK, deploy, and confirm the cold
start picks it up - then deliberately ship a BROKEN bundle to a test device,
because a rollback nobody has seen is a rollback nobody has.

## Nine more findings, and two pairs shared a cause

- **`export let` is a different reactivity system, not old syntax.**
  PlayerProfileModal was the last legacy component; paired with rune-based
  `createQuery` its template read `isPending` once and never updated. "Fetching
  profile data" for ever, working on the second click only because the cache was
  warm. `tests/runesMode.test.ts` greps for it now.
- **Scroll anchoring hid the best drop AND nudged the page** - one cause. Loot
  is sorted rarity-descending so better pieces are inserted at the TOP, and
  anchoring pushes scroll down by exactly the inserted height.
  `overflow-anchor: none`.
- **Village upgrades were 30-40s at every level, for ever.** Duration was
  `max(30, cost/10)` fed from a cost curve that does `level % 5` - it reset
  every five levels, and it used the PRODUCTION cost even for service buildings.
  Now keyed to level: 45s at 0, x1.6, capped at six hours (3h31 at the level-12
  ceiling). `VillageUpgradeDurationTests` prints the table and asserts the shape.
- **World boss "always 0" was correct data.** The account had spent three
  attempts during the window that closed on the 7th; the report came on the
  11th, between windows (1st-7th and 15th-22nd). The screen knew "no encounter"
  and could not say WHEN - it names the next window now.
- **A silent refusal, found on the way.** Upgrade was enabled on capped
  buildings, the command travelled, the server rolled it back, and the player
  saw nothing. Both ceilings are mirrored so the button refuses first.
- Plus the friend name in the corner of its 44px touch box, the offline
  summary's unshrinkable rows, and the market filters' flex-wrap raggedness.

**A check that could only pass once.** `exercise.mjs` dismisses onboarding cues,
`OnboardingSeenIds` became durable server-side, and `--seed-dev` did not clear
it - so the tier-three check failed on a working game against 216 characters of
dismissed ids. The seeder resets it to NULL now (not `"[]"` - absent and empty
mean opposite things there).

**The character portrait is NOT a CSS bug.** Measured across all twelve files:
the male artwork's bright centroid sits +4.7% to +11.6% right of its canvas
while every female one is within 2%. The frame centres the image correctly and
the art is not symmetric. Left alone deliberately - compensating in CSS for
asymmetric artwork is a decision somebody should make on purpose.

## Open

- **The gold stockpile still has no sink.** 119M and climbing on the live
  account. The Delve is a RECURRING sink and cannot drain a stockpile; that is a
  separate design problem and deliberately not solved by inflating the Delve.
- **`RarityRollDistributionTests` is flaky** - failed once, passed alone and in
  two full re-runs. A sampling test that wants a seed rather than a shrug.

---

# HANDOFF 2026-09-11 (b) - nine things a player found in an hour on a phone

The first real device session produced a list, and almost all of it was real.
Two items on that list turned out to be the same defect wearing different
clothes, and one of them explains why the game LOOKED broken when it was not.

## The screen was working and could not say so

Reported as "combat does nothing, it looks frozen, nothing is added to loot
drops". Checked against the live database: that account has **162,258 codex
kills and 12,791 equipment rows**, is not quarantined, and its larder is full,
while the server log was reporting `tick saw 12 kills` every second.

At level 87 an early monster dies BETWEEN TWO SNAPSHOTS - the health bar cannot
render a fight that is over before the next packet, which is the measured reason
`ResponseCombatEventPacket` exists at all. So the only evidence a player has is
the loot arriving, and `SessionLoot` was the LAST panel on the screen, after the
drop table and twenty-five monster rows. On a desktop the auto-fit grid merely
put it in the right-hand column; **a phone has one column, and one column means
DOM order is reading order.**

Reordered to: the fight, what it just gave you, what this monster can give you,
then where the other monsters are.

## Two checkers were blind in ways that had already cost us

**A control squeezed to ZERO width is invisible to all five scripts.** The
Chest's row at 360px: five 44px buttons that may not shrink left nothing for the
name, so flex took it - the name measured 0 wide with a scrollWidth of 99, and
the rarity label 0 wide and **121 tall**, wrapped to six lines inside a row
pinned to 34px by `VirtualList`'s contract. Nothing was clipped, overlapping,
undersized or off-screen. It simply was not there. The line that hid it was
`if (el.clientWidth === 0) continue`, added because *inline* elements
legitimately report 0 - so the check uses `getBoundingClientRect` now.

**`check:clipping` skipped SVG entirely** because `clientWidth` is meaningless
on an SVG child. True, and it was generalised into "SVG cannot be wrong": the
Skill Tree's "Fortune" label ran off the left edge of the phone at `left=-6px`,
found by a player. `getBoundingClientRect` is viewport pixels for every element,
so SVG is measured against the viewport now.

## The rest

- **Race portraits were pinned left.** `object-position: left center`, justified
  by a comment about "sheets with two figures side by side". Measured, every one
  of the twelve files is a single portrait figure (`Human_Male` 451x512), so
  `contain` letterboxed them and `left` jammed them against the edge. The
  comment described the master sheets, not what is served.
- **"5.11Mg"** - the compactor's magnitude suffix glued to the currency letter.
  A 5px gap was measured and was not enough; two adjacent letters are a word. The
  unit spells itself out once a number is compacted.
- **The Forge rendered every owned item as an `<option>`**, 12,791 of them,
  across three selects. Fusion needs three matching pieces and `fusableSets`
  already knew which those were, so the dropdown was not merely slow - most of
  what it offered could never complete.
- **A partial translation reads as a bug.** `navigator.language` switched the
  whole client to Czech on a Czech device against a table of 28 rows, 25
  translated, versus 516+ inline English strings. Under five per cent. The
  device is no longer asked; the Settings picker still is.

## Leaderboard ranks and rewards

Built, and deliberately paying nothing yet.

`LeaderboardTierRegistry` is the one table: eight rungs (#1, #2, #3, top 10, 50,
100, 500, 1000), each with a name, a weekly diamond payout and - on the client -
a colour and a glow. `serverMirrors.test.ts` compares the two element by element,
because an ordered table crossing the wire by index is exactly how
`KNOWN_AFFIX_IDS` drifted into ten wrong entries out of twelve.

**The population floor is the load-bearing part.** Measured live: 29 registered
accounts, ONE above level 5, and the board carried `exercise######` throwaways
left by the end-to-end suite. Paying by rank against that would have been an
uncapped diamond tap handed to the only person playing. So a tier pays nothing
unless the RANKED population clears `MinimumRankedPopulation` (20) and is at
least as large as the tier itself - "top 100 of 40" is the bottom half - and
`MinimumRankedLevel` (10) keeps throwaways off the board to begin with.

First place is 60 a week, which is exactly the Delve's own ceiling;
`LeaderboardRewardTests` asserts that against `DelveRegistry.MaxDiamondsPerWeek`
rather than trusting the comment. The payout is idempotent per ISO week off a
new column pair on `PlayerRecord`, reusing `DelveEngine.CurrentWeekKey` rather
than defining a second week key.

**Today this ladder pays zero**, and that is the correct answer rather than a
broken one. The first test in the file asserts it.

## Open

- **The equipment-slot text overlap could not be reproduced.** Probed at 360,
  390 and 414px on the dev fixture: no element spills its parent, no text
  intersects a slot box it does not belong to. Needs a screenshot from the
  device that saw it, or the account's own longer item names.
- **The gold stockpile has no sink.** One live account holds 84,915,755 gold -
  230 hours of region-5 income. The Delve's fee is correctly sized at ~40
  minutes of that region's income per run, which is a RECURRING sink and can
  never drain a stockpile. That is a separate design problem and is deliberately
  not solved by inflating the Delve.

---

# HANDOFF 2026-09-11 - the mobile app had no native half, and CI had been red for four commits

An audit rather than a feature: "what is missing before this is a real phone
app, and what of that can be answered without a phone." Everything below was
found by reading what is on disk rather than what the documents claim, and
every fix carries a mechanical guard, because five of the six findings were
invisible to every check that existed.

## 1. The two plugins the app is built around were never installed

`push.ts`, `lifecycle.ts` and `backButton.ts` each read their plugin off the
runtime-injected `Capacitor.Plugins` object rather than importing it, and each
explains at length why: an import would drag a native-only module into every
browser bundle. The reasoning is right. **But `@capacitor/app` and
`@capacitor/push-notifications` were not in package.json**, so `cap sync` linked
neither, so the native shell injected neither, so on a device both objects were
`undefined` - and every access is defensively guarded, so both degraded in
silence.

- **The hardware back button exited the game from any screen.** That is the
  exact bug `backButton.ts` was written to fix, shipped one commit earlier with
  its fix inert. A store reviewer reads it as a crash.
- **Push was dead regardless of Firebase.** MOBILE.md's "not built yet: a
  Firebase project" understated it by a whole layer.

**The rule: reading a plugin off the global is a statement about the WEB
BUNDLE, not about installation.** "Not imported" and "not installed" are
indistinguishable in a browser and opposite on a phone.
`tests/nativeProjects.test.ts` pins every plugin the client reads to a
dependency AND to both native projects.

Two things travelled with it: `POST_NOTIFICATIONS` is declared in the app
manifest (the plugin requests it and does not declare it; Android 13+ refuses an
undeclared runtime request *silently*, and Settings only ever gets one ask), and
`android:allowBackup` is now `false` (Capacitor's template copies the WebView's
localStorage - and so the 60-day refresh token - into Google Drive; nothing is
lost by declining, because the simulation is on the server).

## 2. CI had been failing on every push since the sprite gate was added

`Client Checks` is red on the last four commits, `build-and-push` skipped on all
four, and nobody knew. The cause is two lines away from the ratchet its own
comment is so careful about:

**`generate-sprites.mjs` walked the art tree in `readdirSync` order, which is
not an order.** NTFS returns case-insensitive alphabetical; ext4 returns hash
order. So the generator emitted a different file on Windows than on Linux from
identical art, and `--check` - which byte-compares the committed file against a
fresh generation - failed on every CI run with nothing wrong.

Worse than the flake: where two files reduce to the same lookup key, **the last
one walked wins**, so which picture an item got was decided by directory order
too. That is the "wrong picture on an item" the alias table's own comment calls
a lie the player cannot detect, arriving through the back door. (It had not
actually bitten - the regenerated file is a pure reordering, no mapping
changed.)

`.sort()` on the entries, and the fix is proven by generating under a reversed
walk and getting the same bytes.

**The lesson is not "sort your readdir".** It is that a ratchet nobody watches
is a ratchet that fails open: the gate was red for four commits and the signal
it produced was indistinguishable from the noise of nobody looking.

### 2b. And behind it, a second dead step nobody could see

Fixing the sprite gate did not turn CI green - it moved the failure to
`Sync the native projects`, which turned out to have been dead far longer:
**`@capacitor/cli` v8 declares `engines: { node: ">=22.0.0" }` and enforces it
itself**, while the workflow pinned `node-version: "20"`. `npx cap sync` exits
with `The Capacitor CLI requires NodeJS >=22.0.0` and does nothing, so the
entire native lane - the sync, the staleness check and the APK assemble - had
been inert since Capacitor was bumped to v8.

**One broken step was hiding another**, which is the part worth remembering: a
job reports its FIRST failure, so a red pipeline tells you about one defect no
matter how many it has. Fixing the visible one is how you find out.

Diagnosed without the log, which needs admin on the repository, by running the
job's own commands in a `node:20` container. The same reproduction on `node:22`
then proved the rest of the lane: `cap sync` succeeds, the Android tree is
unchanged, and **Package.swift comes out byte-identical to the committed one** -
so the normaliser in finding 3 produces exactly what the Linux runner would.

## 3. `cap sync` on Windows writes a Package.swift that Swift cannot parse

The CLI interpolates a `path.relative` result into a Swift string literal, and
on Windows that is `..\..\..\node_modules\@capacitor\app`. A backslash there is
an **escape introducer**: `\.` and `\@` are invalid escapes, `\n` is a newline.
The committed iOS project could not have been built on a Mac at all - invisible
because this project's only Apple toolchain is hypothetical.

It was also the next thing CI would have failed on, once the sprite step let it
through: the Linux runner regenerates forward slashes and `git diff
--exit-code -- android ios` is never empty.

`scripts/normalize-native.mjs` runs after `cap sync` in both sync scripts, so
the separator is right by construction. A guard alone would have made every
Windows sync produce a tree needing hand-repair, which is how it got this way.

## 4. The status bar was sitting on top of the game

`index.html` asks for `viewport-fit=cover`; Capacitor's `SystemBars` reads that
as consent and, on a WebView from 140, stops padding the view and passes insets
to CSS. Android 15 removed the opt-out for targetSdk 35+ and this app targets
36. **The client handled one of the four insets.** The header - which carries
the menu button - was going to render under the clock on every modern phone.

Fixed through `--sa-*` custom properties rather than bare `env()`, because
Android's WebView does not implement `env()` reliably and Capacitor injects
`--safe-area-inset-*` itself. That indirection is also what makes the whole
thing **testable without a device**, which is the point:
`npm run check:safearea` sets those four properties exactly as the native layer
does, across 26 screens in both orientations, and asserts both that nothing
lands in a reserved band and that the layout actually MOVES.

Two smaller defects fell out of it. `body`'s phone-width rule was *replacing*
the 4.5rem chat-dock clearance rather than adding to it (same selector, same
specificity, later in the file) - so under 40rem the clearance stopped existing,
at the width where the dock is most in the way. And ChatDock was setting
`:global(body) { padding-bottom: 4.25rem }`, a third copy of the same number.

## 5 and 6, smaller

`privacy.html` and `delete-account.html` both said the literal string
`CONTACT_EMAIL` - on the one page Play requires to work for somebody who has
already uninstalled. Now folkidle.support@gmail.com, guarded by
`tests/storeCompliance.test.ts`. **That mailbox has to exist and be read.**
`ITSAppUsesNonExemptEncryption` is answered in Info.plist, so App Store Connect
stops asking a human on every upload.

## What was measured, and what it said

Server suite **681 passed / 0 failed**. Client suite **446 passed** (was 431;
the 15 are the new guards). `exercise.mjs` **137/137**, including the
new-account path. `check:touch`, `check:overlap`, `check:clipping` and the new
`check:safearea` all **0**. `check:ratchet` at its baseline of 4.

## Left open, deliberately

- **The Chest row does not fit 320px** and the fix is a product decision.
  Measured: the item name and rarity have already collapsed to zero width and
  five 44px buttons remain, which cannot shrink because the touch floor is
  deliberate. Wrapping is barred - `.row`'s height is a contract with
  `VirtualList`. 360px and 414px are clean.
- **Nothing here has been on a phone.** Six of the findings above could not have
  been found on one either, but the converse holds: the device checklist in
  MOBILE.md was, until today, measuring a build with no native half.

---

# HANDOFF 2026-09-09 (b) - two board tasks shipped, and four defects found building them

Four commits. `docs/TASK_BOARD.md` now reads **1-12 done**.

## What shipped

**11. The Delve** - the game's first recurring gold sink, built as a game rather
than a fee. Measured first: every existing recurring sink costs under 3% of an
hour of region-5 income, so gold at the top had stopped being a currency. Eight
floors, three doors each, bank-or-push after every one; the fee follows the
region reached (7,000 to 250,000, landing at **39-41 minutes of that region's
own income at every tier**) and the reward follows the attribute sheet, because
floor requirements are absolute. Fortune finally does something visible: it
decides how often a door admits what it wants.

Two rules shipped in v1 rather than "later": the client's whole vocabulary is
start / door N / bank, and the diamond tap has a **60-a-week ceiling** past
which a run pays gold back so the sink keeps working after the tap shuts.

**12. Tier three, the objective track** - nine objectives that fire when a player
is READY for something and has not done it, which is the mirror of tier two
firing once they have already arrived. Same rule as the working tiers: a pure
predicate over the state packet.

## The four defects, all found by measuring rather than reading

**A mutation could invent a species.** `SpliceLocus` flips the low five bits and
applied that to all four loci including race: a Human is 1, `1 ^ 0x1F` is 30,
and about **one pairing in seventy** produced a child with no mastery table, no
passives and no artwork. It surfaced as an intermittent test - the worst failure
rate there is. `GeneticRaceStabilityTests` runs 20,000 pairings, and separately
asserts the quality loci still mutate, because disabling the roll wholesale
would have been a balance change wearing a bug fix's clothes.

**CodexEngine and GuildMatchmakingEngine could die silently.** Both had an inner
try that began AFTER `CreateScope`/`BeginTransactionAsync` - the calls that
actually throw when the pooler refuses a client. All fourteen `StartCron` loops
wrap their bodies now.

**221 touch targets were under 44px.** A redesign brief asserted the client was
unusable with a thumb. `npm run check:touch` was written to find out rather than
to agree, and the brief was right: the chrome every screen shares sat at 37px,
invisible to `check:clipping` and `check:overlap` because nothing was clipped
and nothing was covered. 221 to 0. The traps are recorded in CLAUDE.md; the
short version is that specificity, `min-width: 0 !important` and `flex-shrink`
each defeat a touch floor independently.

**`<Snippet />` throws at runtime.** Replacing the UI's text glyphs with drawn
SVG introduced it: component-tag syntax for a Svelte 5 snippet type-checks clean
and takes the whole screen down. `exercise.mjs` caught it timing out on a door
it could see in the API response.

## Standing traps this added

- **A field only `FlushState` writes is not persisted by a live session** - see
  the earlier handoff today. Still the most expensive lesson of the day.
- **A checker that does not exist is a standard nobody keeps.** Three of the four
  defects above were found by a script, and the fourth by a test that had been
  failing intermittently for long enough to be dismissed. There is now a fourth
  geometry checker; the next one worth writing is a NUMBER FORMATTING check -
  the fixture holds five million gold and every screen prints it in full.

## Left open on purpose

- **The Delve's consolation payout is gold**, which is a smaller sink working
  against a bigger one. Materials would be better and were scoped out of v1.
- **Teaching is per-device** - the onboarding seen-set is `localStorage` keyed by
  player id, so a phone re-teaches everything. More visible now that there is
  more to re-teach.
- **Chat has no objective and no discovery.** Nothing on the packet reflects chat
  at all, and the fetched-fact route used for guild membership has no equivalent.
- **The codex DAMAGE multiplier is still 142x and uncapped**, deliberately.

---

# HANDOFF 2026-09-09 - the checkpoint was not a checkpoint

Reported as *"I distribute my attribute points and after F5 they are all back
in the pool."* Exactly right, and it was never only the attributes: **two
independent defects meant the durable half of a session had no reliable route
to Postgres at all.**

## 1. A Redis frame stood in for the checkpoint

`StateCheckpointManager.TrackState` returned the moment `RedisSessionCache
.TryStoreFrame` accepted a frame - **including at the checkpoint boundary
itself.** Redis is up in dev (`run-dev.ps1`) and in production (`ops/oracle`
runs a Redis beside the app), so the periodic path never reached `FlushState`
on a normal session.

The frame is **twelve fields**: player id, level, xp, lineage, logout stamp,
time bank, epoch, quarantine, a gold snapshot and three counters. `FlushState`
writes far more than that - `BaseStrength/Dexterity/Constitution/Luck`,
`UnspentAttributePoints`, diamonds, skill points, the larder, potions, daily
quests, the chronicle pass, lifetime statistics. **None of it had a periodic
route to the database.** Level and XP survived precisely because they are among
the twelve; that is why nobody noticed until a discrete, deliberate action was
the thing being lost.

Fixed: the frame is still written first (it is the session cache, and it is
gold's durable path - see the delta note on `RedisPendingGoldDelta`), but it no
longer short-circuits the boundary. `CheckpointBoundaryTicks` is now a named
public constant because a command can pull the next checkpoint forward by
setting `TicksSinceLastFlush` to it; `SpendAttributePoint` and
`RespecAttributes` do, which coalesces a burst of clicks into one write on the
next tick rather than a synchronous flush per click.

## 2. The server's own Logout was read as a desynchronized client

The safety net that should have caught defect 1 on an F5 was broken too. **No
client sends opcode 6** - grep `client_web`, it has no Logout at all. The only
producer is `NetworkBroadcastSystem`'s socket-closure `finally` block, which
enqueues `new ClientCommandPacket { Command = Logout }` with
`LogicEpochCounter` left at its default **0**. Any payload past its fifth
checkpoint is further from 0 than `EpochDriftTolerance` (5), so the command
loop's epoch gate answered the server's own shutdown packet with
`TerminateSessionForSecurity` - which removes the player **without** the flush
the Logout handler exists to perform, and wrote "split brain" telemetry while
doing it.

Fixed: `SimulationEngine.IsServerInternalCommand` now names both
server-generated commands (`ReloadState`, `Logout`) and the gate exempts them.

## Why the tests did not have this

`PostgresTestFixture` registers an `IConnectionMultiplexer` but **never a
`RedisSessionCache`**, so every existing checkpoint test ran the
Redis-is-null path - the branch that was already correct.
`Test_StateCheckpointManager_RedisFrameDoesNotSubstituteForTheCheckpoint`
registers one, and fails on `BaseStrength` (50, not 71) without the fix.
`Test_EpochGate_AcceptsTheServersOwnLogoutPacket` pins the second half.

`exercise.mjs` asserted the spend in-session, which passed the whole time the
placement was being thrown away - the command reached the tick, the payload
moved, the packet carried it, the panel drew it, all in memory. It now spends,
**reloads**, and asserts Might held. 130/130, and the server suite is 619/619.

## Standing trap

**A field that only `FlushState` writes is not persisted by a live session.**
Anything added to `PlayerRecords` and written from the tick has to survive a
checkpoint, and the checkpoint is the only writer of most of that row. If you
add a field, ask which of the two paths carries it: the Redis frame (fast,
twelve fields, gold) or `FlushState` (everything else, at the boundary). Adding
to the frame alone is adding to a cache.

---

# HANDOFF 2026-09-05 - Tasks 8, 9 and 10 closed, and what closing them found

`docs/TASK_BOARD.md` now reads 1-10 done. The detail lives there, phase by
phase; this is the short version and the loose ends.

## The three tasks

**8. "I can't see the fight."** The health bar was never broken - the wire was
empty. Measured before changing anything: across 27 consecutive snapshots
`CurrentMonsterHp` took **exactly one value**, because snapshots arrive every
~1090 ms and a geared character kills an early monster every ~1400 ms. Spawn and
death both happened between two samples. A control run against a 71,000 HP boss
produced 20 distinct values, which proves the bar animates fine when there is
something to animate.

So the wire carries combat events now (`ResponseCombatEventPacket`, 26 bytes,
one per resolved blow) and the screen has the fight log the player asked for.
The **miss** is the load-bearing event: it moves no health, so no inference from
a health difference could ever have produced it.

Two defects fell out: both health bars had **fictional maximums** - the
monster's from a hand-copy of `BossFirstClearRules` that predates First Blood,
the player's from a session high-water mark caught reading "2320 / 2320" while
`PlayerHp` was 3701. Both are on the wire now.

## CLOSED 2026-09-06 (e) - the attributes got a system

Making them a choice exposed how little they did: **two of their eleven effects
were dead.** `Mitigate` never took an armour-penetration term, so Might's second
effect and every `armor_pen_flat` affix was worth zero (the live account carries
1,122 of it); and nothing in combat reads `FlatRangedDamage`, so Finesse's
headline effect was worth zero too - which made Finesse a strictly better Might
and Fortune a dump stat.

Now: four identities that each beat the others at something (Finesse grants no
damage at all), penetration wired as `K + pen` so it diminishes and can never do
better than ignoring armour, percentage effects on a square root while flat ones
stay linear, and **five milestone rungs per attribute** at 25/60/120/200/300 -
every one landing on a CombatStats field that already has a reader, which was
the constraint the table was written under. Fortune's track is the only one that
reaches outside a fight. Free respec, on the tick, for the reasons in the doc.

The window is `AttributePanel.svelte` on the Character screen: live derived
stats, a pip row per track, what one more point buys, and a jump button to the
next rung.

Detail: `docs/attribute_rework_2026_09_06.md`.

**Open: no attribute gates gear.** Every other RPG that does this uses attribute
minimums on items to make a choice binding; here nothing stops a pure-Vigour
character wielding the best weapon in the game. That is the natural next step if
the tracks turn out not to be commitment enough.

## CLOSED 2026-09-06 (d) - attributes became a choice, and the power ledger

**Attributes are spent, not dealt.** A level pays 7 points and the player places
them (`CommandType.SpendAttributePoint`, Character screen). Seven is what a
Human used to be dealt automatically, so the pacing model is unchanged; races
keep their identity through passives rather than a one-point-a-level difference
nothing surfaced. The migration backfills `7 * (level - 1)` minus what was
already received - which is also the REPAIR for the levels the offline path
never paid, so player 8 is owed about 595 points.

**`PowerCeilingTests` is the ledger nobody had.** It prints every multiplicative
lever with its documented maximum and asserts the total against the monster
ladder rather than an invented number - currently 1,729x against a 750x ladder,
2.3x headroom. Under the old linear codex curve it would have read 87,000x
(116x headroom) and failed months before a player reported it. Three rules:
headroom in band, no single lever bigger than all the others combined, and every
uncapped lever must be a measurably diminishing curve.

It found **uncapped crit chance** on its first run - five affix rolls on one
region-5 Legendary weapon already exceed 100%, so crit was a flat multiplier and
every further crit-chance roll was a dead affix. Clamped at 100%.

Detail: `docs/attribute_points_2026_09_06.md`.

**Open: the four attributes are thin.** STR is attack power, DEX accuracy and
crit, CON health/armour/block, LCK loot and forge. Making them a choice is what
makes that worth fixing - a player who can now see them will notice one is a
strictly better buy.

## CLOSED 2026-09-06 (c) - the stats audit and two forge defects

Asked for after the combat rework: audit the whole stats pipeline, not just what
turned up by accident. **The affix -> stat -> combat pipeline is intact** - every
affix maps to a total, every total is consumed, every CombatStats field has a
reader, and the live tick reads accuracy, crit, lifesteal, dodge, crit
mitigation and block. Crit chance from gear does apply; it was invisible under
the 142x codex multiplier, not unwired.

Four real defects found and fixed:

1. **Offline levels granted no attributes.** Three paths grow a level and only
   two called `RaceAttributeGrowth`. In an idle game the offline path is most
   levels - the live account is level 86 with a fresh registration's
   50/50/50/25. Worse now than it was, because DEX is `AccuracyRating` and
   monsters have dodge as of the same day.
2. **Auto-reroll's stop-on-stat pointed at the wrong stat.** The index into
   `AffixRegistry.Definitions` had drifted for ten of twelve entries; crit
   chance sent the index for `range_dmg_pct`, weapon-only, so the run was
   refused before rolling once.
3. **Auto-reroll refused to roll away a result it liked**, silently - a
   Legendary satisfies "Rare or better", so the button did nothing and the
   player had to switch to manual to continue.
4. **A brittle literal count** in the client affix test made a correct registry
   change look like a regression.

Full write-up: `docs/stats_and_forge_audit_2026_09_06.md`.

**Open: player 8's ~85 levels of missing attribute growth.** The fix stops the
loss and does not backfill it; backfilling is a deliberate one-off write.

## CLOSED 2026-09-06 (b) - combat had no identity

Reported: "every monster is one-shot and then the boss instakills me... I deal
73,500 to all monsters but my damage should be lower on the harder monsters in
that location". Three separate causes, two of them content defects in systems
that were already fully built:

1. **Monster armour cancelled against its own halving constant** (`10 * tier`
   against `30 * tier`), so all 115 monsters mitigated exactly 25%; and
   **DodgeRating was 0 on all 25 canonical monsters**, pinning `HitChance` at
   its ceiling. Derived from rank-in-region now (`MonsterDefenceCurve`).
2. **The codex damage multiplier was 142.8x**, uncapped, doing 99.3% of the
   player's damage. A diminishing curve now, `1 + 0.04*sqrt(levelSum)`.
3. **Player HP was linear in level against geometric monster attack.** In
   region 5 an ordinary regular took 104% of the geared bar per second and the
   boss's single blow exceeded the whole pool. `ProgressionEngine
   .BaseMilliHpForLevel` compounds at 9.2% a level.

`ProgressionRateTests` had printed (3) for months without asserting on it; it
asserts now. Two test fixtures that set a character's LEVEL without its
ATTRIBUTES were exposed by (1) and fixed. Full write-up with every table:
`docs/combat_rework_2026_09_06.md`.

**Still open there: the lineage HP disparity.** `HpScalePerLevelPct` is 8 for a
Tank and 0 for a Warrior, applied to the base - so with a geometric base a Tank
has ~7.5x a Warrior's pool. A real choice now rather than the difference between
playable and not, but wider than a lineage should probably buy.

## CLOSED 2026-09-06 - the second loot fault, and the gathering economy

**Live kills paid no loot because GATHERING was starving the loot worker.**
One background loop drains two queues, and the gathering half was
`while (queue.TryDequeue(...))` with an `await` inside - which terminates only
when the producer pauses. The producer does not pause: a harvest enqueues one
grant PER ROLL, the roll count is scaled by the codex yield multiplier, and that
multiplier was **71.9x** on the reporting account. ~290 grants a second against
a worker that could write thirty, each grant paying for its own transaction and
three round trips to Supabase. The loop entered the gathering drain and never
came out.

Every symptom of the previous handoff falls out of that: `tick saw 0` was the
last honest line printed *before* the wedge (the report sits above the drain),
the log going silent was the same loop, and "loot only arrives at a relogin" is
the queue finally emptying when gathering stops. Confirmed live before changing
anything - codex +54 kills a minute, `EquipmentInstances.Id` unmoved,
`CommodityRecords` taking 52 writes a second, last log line eleven minutes old.

Fixed by budgeting both drains, coalescing grants per (player, material) into
one transaction, and reporting the gathering queue in the heartbeat. Full
evidence: `docs/drop_rates_investigation_2026_09_05.md`, section "THE SECOND
FAULT".

**The gathering economy was rebalanced against its own sinks.** The codex yield
multiplier is capped at 2.0x and mastery speed is `40 * sqrt(level)` where it
was `10 * level` uncapped; the tool curve is untouched. Supply at the top falls
36x, a new player is unaffected, and the most expensive recipe in the game moves
from eight minutes to 3.2 hours. `GatheringEconomyTests` prints supply and every
sink in the same units and fails when they drift apart. Details and the tables:
`docs/gathering_balance_2026_09_06.md`.

**STILL OPEN, and deliberately not taken: the codex DAMAGE multiplier is
`1 + 0.01 * levelSum`, uncapped, and stands at 142x on that same account.** It
is one line above the one that was capped, and capping it would divide a live
character's output by a hundred - a re-pacing of the whole game, not a bug fix.
The arithmetic and what to read first are at the bottom of the gathering doc.

**A 24-hour JWT with no refresh token** logs every player out mid-session; the
client now signs them out cleanly instead of retrying a dead token forever, but
the product decision is unmade.

**Reported after those landed: "it looks like no items are dropping."** The
pipeline was intact - the roll matches its authored table across 2,000,000
samples, nothing caps the ladder, every monster's table is its own region's,
`EquipmentDropChance` has only ever gone up, and the player's last 91 drops
averaged tier 2.26 against a theoretical 1.918. **The panel was throwing them
away**: one shared 100-entry ring held materials and equipment, and two
characters gathering turned the whole buffer over in about four minutes. Split
into two stores and two lists; the odds (Legendary+ is 1 kill in ~780) are now
stated on screen, because they never had been. Full evidence in
`docs/drop_rates_investigation_2026_09_05.md` - read it before "fixing" drop
rates in response to a similar report.

**9. "Rarity barely does anything."** True, and worse than reported. The whole
fourteen-tier ladder was worth **1.48x** against a region step's **3.00x** -
walking from the worst item in the game to the best one bought less than half a
region. Nine of thirteen adjacent tiers were mechanically identical, Godly and
Transcendent among them.

Decided with the player: rarity is worth one region step, 1:1. It is **3.00x**
now, the region curve is untouched, and monster health rose per region so kill
time and XP/sec land within **0.2%** of where they were. Region 1 is deliberately
unbuffed - a new player is only 1.07x stronger and this game has shipped a
closed entrance once already.

**10. World boss.** Five armour plates, one soft, re-seeded every encounter.
The design went in `docs/world_boss_design.md` before any code, and the
arithmetic overturned its first answer: three plates matched the attempt budget
exactly, which meant a blind player could not fail, so knowing was worth 1.2x
and nobody would read the board. Five puts it at 1.67x.

The half worth reading is smaller than the mechanic: **the client stopped
sending a damage figure.** It posts a plate index and the server takes the
damage from the player's own cached attack power. There is no longer a quantity
to inflate.

## What building them turned up

Four silent-failure defects, none of them in the new code:

1. **World boss attempts did not survive a logout** - written by one
   notification, loaded by nothing, so the screen offered three spent attempts
   to a server that refused them in silence.
2. **The battle session cap was invisible from every angle.** Five minutes from
   the first strike, inside a seven-day encounter, and nothing carried the
   deadline. An idle player who strikes once and comes back later is the NORMAL
   case in this genre; it cost them two thirds of their participation and never
   said why.
3. **The affix lock was inert** - read in ten places, set to true by nothing.
   The inverse of this codebase's usual defect. Built.
4. **The lock meant less than its name** - honoured by reroll and fusion,
   ignored by both removal paths, so a "locked" item could still be swept.

## Two new guards, because both of those found their own defect

- `StateUpdatePacketFieldCoverageTests` now checks the wire BOTH ways: every
  field is copied into the packet, and either loaded at login or on
  `RuntimeOnlyByDesign` with a reason. That is what would have caught (1).
- `serverMirrors.test.ts` gained the world boss and combat-log constants. The
  log ones matter most: a mismatch there does not throw, it relabels every line.

## Loose ends, all in `docs/audit_2026_09_05.md`

- **`stores/damage.ts` still infers the floating numbers** from snapshot
  differences. The feed makes that redundant and it should end as one source of
  truth - deliberately not done in the commit that introduced the replacement.
- **The 300-second battle session cap should probably go.** Now that it is
  visible, it punishes the player who strikes once and closes the game and
  rewards the one who sits on the screen. Same shape as the clicker ban and the
  active skills, both reverted.
- **Four orphan logs** in `items.json` that nothing can obtain.
- **`RegisterWorldBossDamage` (opcode 19)** is retired but still declared.

---

# HANDOFF 2026-09-03 (c) - The chest had no drain, and that is what made it lag

Reported as "it's starting to lag because of the amount of items I have".
Correct, and measurable. The live database:

| Player | EquipmentInstances rows |
|---|---|
| **8** | **17,836** |
| 7 | 49 |
| 6 | 26 |
| everyone else | 3 |

**The database was never the problem.** `select * from "EquipmentInstances"
where "PlayerId"=8` runs in **5.3 ms**. The cost was on both sides of it.

## Why it grew: a 15% drop rate against no removal at all

`CombatLootEngine.EquipmentDropChance` is 0.150 and every drop writes a row.
The only removal anywhere in the game was the per-item Sell button on the chest
screen. `CombatLootEngine`'s own comment said so plainly - *"The chest grows;
the player sells or bins what they do not want."*

The trap in that: **the only cleanup tool was on the screen the volume had made
unusable.** A player could not dig out one click at a time, and nothing warned
them they would ever need to. ~50 hours of play reaches 17,836 rows.

## What it cost

- **Payload.** `/api/v1/player/inventory` returned every row: **3.2 MB of
  JSON**, built by calling `JsonNode.Parse` once per row. `/api/v1/forge/inventory`
  did the identical thing again.
- **Render.** `Chest.svelte` was `{#each equipment}` with no window, inside a
  `max-height: 26rem` box - ~180,000 DOM nodes to show about twenty.
  `ItemBrowser.svelte` (Forge, Market) was the same.
- **Four multipliers.** `ItemIcon` called `loadContent()` from its own
  `onMount`, *per icon*, and `content.ts` cached the resolved value rather than
  the in-flight promise - so a cold cache meant tens of thousands of concurrent
  fetches for three files. `prettifyBaseId` (regex + split + join, uncached) ran
  ~4x per item per render and inside a sort comparator. `Character.svelte`'s
  `wornBy` linear-scanned all rows 33 times per render. Larder, Boosts and the
  guild depot each downloaded the whole 3.2 MB to read `Stacks`, which is **63
  rows**.
- **Per kill, for nothing.** `CountOccupiedBackpackSlotsAsync` ran two COUNTs
  and a roster read inside a Serializable transaction on **every kill**, to
  produce a number `SimulationEngine`'s drain overwrote with `InventoryCapacity`
  unconditionally, because the backpack was retired.

## What changed

Rendering and payload:

- `lib/ui/VirtualList.svelte` - a uniform-row windowed list. Used by the chest
  and the item browser. **Rows must match the `rowHeight` passed in**; it
  positions by arithmetic, not measurement, and a taller row overlaps rather
  than pushes.
- `/api/v1/player/materials` - stacks only, two queries, no JSON parsing.
  Larder, Boosts and the guild depot use it. `invalidateOwnedItems`
  (`net/queryClient`) invalidates both keys, because they answer from the same
  tables and a call site that remembers one is a stale screen.
- Memoised `prettifyBaseId` and `ItemBrowser`'s `slotLabel`; `loadContent`
  caches the promise; `net/registry.svelte.ts` is one shared reactive registry
  so `ItemIcon` no longer loads content per instance; `wornBy` is a Map.

The drain (this is the part that stops it coming back):

- **Bulk sweep.** `/api/v1/chest/bulk-sell` and `/bulk-discard` clear a whole
  rarity band in ONE transaction - `VillageChestEngine.RemoveEquipmentUpToTierAsync`.
  Measured: **1,472 items in 131 ms**, gold exact, worn items skipped.
- **Auto-salvage.** `PlayerRecord.AutoSalvageBelowTier`, off by default, set in
  Settings. A drop at or below it is sold on the way in and never becomes a row,
  for the same gold a chest sale pays (one `ValueEquipment`, so the two cannot
  become two economies). Crafted and market items are deliberately untouched -
  those were asked for.
- Both are capped at **Epic (6)** by `VillageChestEngine.MaxSweepableQualityTier`.
  Legendary and above is never sweepable and never auto-salvaged; there is no
  undo. A request above the cap is **refused, not clamped** - clamping hands the
  player a destructive setting they did not choose.

## Standing traps this added

- **Two gold paths that must not be confused.** `AutoSalvageQueue` wrote no row,
  so its drain adds to `CurrentGold` *and* `RedisPendingGoldDelta` (the combat
  idiom). `ChestSaleGoldQueue` follows an engine that ALREADY credited
  `CommodityRecords["gold"]`, so its drain moves `CurrentGold` only and must
  leave the pending delta alone - the checkpoint applies that as an increment
  and would pay the sale twice, one checkpoint later, where nothing connects the
  two. Both are commented at the struct.
- `AutoSalvageBelowTier` is hydrated onto `TickStatePayload` at login, so the
  settings route posts to `ChestSettingsQueue` as well as writing the row -
  otherwise the toggle does nothing until the next sign-in.

## A real bug found on the way

`VillageChestEngine.RemoveEquipmentAsync`'s worn-item guard listed the **eight
combat slots and stopped at `EquippedRingId`** - so a worn **axe, pickaxe or
rod could be sold or binned out from under the character wearing it**, leaving
exactly the dangling pointer `ClearDanglingEquipReferencesAsync` exists to heal.
The eleven-slot truncation again; see CLAUDE.md. Both the single and bulk paths
now go through `LoadWornEquipmentIdsAsync`, which is the one place the slot list
is written down.

---

# HANDOFF 2026-09-03 (b) - Offline loot was a worse game than online loot

Reported as "when I am offline almost nothing good drops for equipment". True,
for two independent reasons, and the second is the larger one.

## Offline rolled rarity with up to 73 points less luck

`CombatLootEngine.RollTier(lootLuckPct)` decides rarity and nothing else does -
tiers 2-14 scale by `1 + luck/100` while Normal keeps a flat weight - so that
one figure IS the drop table. The live tick summed six terms into it. The
offline path summed **two**, and passed no `BonusRarityTiers` at all:

| source | live | offline |
|---|---|---|
| gear/affix luck, inheritance | yes | yes |
| Fortune root (loot rarity skill), cap +10 | yes | **no** |
| Rarity bough, cap +8 | yes | **no** |
| guild DropRate buff (tier x2), cap +10 | yes | **no** |
| Fortune breeding aptitude, cap +45 | yes | **no** |
| Golden Fleece (+2 tiers every 100th kill) | yes | **no** |

Measured against the real weight table, at a zero-gear baseline that is Normal
**50.8% offline against 37.4% online**, and Rare-or-better 11.0% against 14.0%.
Every point a player had spent on rarity stopped existing when they closed the
tab.

The live copy of that sum already carried a comment begging for it to be kept
contiguous, because an edit had once slid a term out of it. That is the same
failure twice, and a comment cannot fix it. **The sum now exists once**, in
`CombatLootDropRequest.Build`, which both paths call.

## Offline equipment was capped at 500 rolls - worth 25 pieces, ever

`equipmentDropsToGrant = Math.Min(totalKills, 500)`. Equipment drops at **5% a
kill**, so that cap is 25 pieces however long the player was away, while the
materials beside it were capped at 200,000 and were effectively uncapped. Hence
"materials fine, gear nothing".

| kill time | kills in 12h | pieces online | offline | share |
|---|---|---|---|---|
| 15s | 2,880 | 144 | 25 | **17%** |
| 30s | 1,440 | 72 | 25 | **35%** |
| 60s | 720 | 36 | 25 | 69% |

The cap was not arbitrary: every request cost its own scope, SERIALIZABLE
transaction and commit, and thousands of those on one login is real load. So the
fix is not to raise it - `CombatLootDropRequest.Kills` lets ONE request carry the
whole window, and the loot engine rolls it inside a single transaction. The rate
is now the online rate at one transaction per catch-up instead of thousands.
`MaxOfflineKillsPerSlot` (200,000) replaces it as a runaway guard only; the
twelve-hour window cannot reach it.

Two struct fields were chosen so that `default` preserves live behaviour, which
is load-bearing: `CombatLootDropRequest` is a **struct with no field
initialisers** and the live tick does not set them. `Kills` reads 0 as 1 (0 as
"no kills" would switch off every drop in the game), and the material flag is
named `SkipMaterialRoll` rather than `RollMaterials` for the same reason.

Also fixed here: offline material rolls ignored `GlobalEngineState
.GlobalDropMultiplier`, so an admin's double-drop event paid double only to
players who sat and watched it.

Also found: offline was granting materials TWICE - once from its own bulk
projection and again from each of the (up to 500) equipment requests. The cap
was hiding it. Equipment requests from offline now skip the material roll.

## Two notes for anyone testing this

- **The canonical monster ladder is ids 91-115.** Ids 1-90 are legacy rows that
  resolve to no fight at all: a payload with `ActiveActivityId = 1` runs a full
  offline window and earns zero XP, zero gold and zero kills, silently.
- A test that asserts "offline is not capped at 500" has to produce **more than
  500 kills**, or it passes against the bug. A bare level-40 statline kills a
  Field Mouse every ~143 seconds - 301 kills in twelve hours - and never reaches
  the cap. Both new tests were mutation-checked against the un-fixed engine.

## And the cap that is left is now something players are told about

With the 500-drop cap gone, the only cap remaining is the one that was always
meant to be there: the **twelve-hour offline earning window**
(`OfflineSimulationEngine.MaxOfflineSeconds`, eighteen hours with Vodnik mastery
25). Time past it is discarded, deliberately - so there is a real moment, known
server-side, after which being away earns nothing.

`OfflineCapNotifier` mails a player once when they reach it. Three rules it does
not bend, because this is the only thing the server sends to a person rather
than to a client:

- **Opt-in.** `PlayerRecord.EmailNotificationsConsented` starts false for every
  account, the migration does not backfill it true, and the only thing that
  writes it is the player's own toggle in Settings.
- **Once per absence.** `OfflineCapEmailSentEpoch` is compared against
  `LastLogoutTimestamp`, not against now, so a player away for a week is told
  once rather than nightly. Opting out clears the marker so opting back in later
  is not silently blocked.
- **A refused send is not recorded.** With no provider configured the registered
  `IEmailSender` is `DisabledEmailSender`, which returns false; the player then
  stays eligible, so an outage delays the mail rather than cancelling it.

Consent lives on the account rather than in `localStorage` on purpose: a
background job decides to mail somebody hours after the tab closed, and a
consent flag in a browser is one nobody can ask. `/api/v1/player/email-consent`
GETs and POSTs it, and refuses consent (409) on an account with no address, so
a guest is told why instead of being shown a toggle that does nothing.

## MIGRATIONS DO NOT RUN ON APP START LOCALLY

`CLAUDE.md` says they do. They run on the **container entrypoint** in
production (`--migrate && exec ...`, see `ops/oracle/docker-compose.yml`), which
is why deploys are fine - but `run-dev.ps1` starts the server with no arguments
and `Program.cs` only migrates under an explicit `--migrate`.

The failure this produces looks nothing like a migration problem: the server
starts, `/gamedata` answers **200**, and then signing in hangs forever with no
shell, because the first query touching the changed table fails on a column that
does not exist. After adding a migration, run it by hand:

```powershell
$env:FOLKIDLE_DB_CONN='Host=localhost;Database=folkidle_dev;Username=postgres;Password=postgres'
dotnet run --project server/FolkIdle.Server/FolkIdle.Server.csproj --migrate
```

## Still open here

- The offline "drops" summary counts materials only. Equipment is rolled later on
  the loot engine's own thread, so the number is not knowable at projection time;
  it used to report the REQUEST count, which overstated the truth twentyfold.
- The notifier's copy is written for the twelve-hour window and names eighteen
  hours correctly for Vodnik, but it is **English only** - the game ships four
  languages and this mail ignores `LocalizationMatrix`.
- Nothing tells a player the mail exists other than the Settings toggle itself.

---

# HANDOFF 2026-09-03 - Two bugs that made gear and the village look decorative

Both were reported from play, not found by a checker, and both are the same
shape as this codebase's usual worst defect: the screen renders perfectly while
the number on it describes something else.

## The paper doll showed slot 1's combat rating under every tab

Reported as "I click between slots 1-3 and their stats are identical except the
set bonuses". Exactly right, and the set bonuses were the tell: they are the one
part of that panel already computed per character, from the inventory snapshot.

`Character.svelte` read `snap.PlayerAccuracyRating` / `PlayerArmorRating` /
`PlayerBlockStrengthPct` straight off `StateUpdate`, and **that packet carries
the ACTIVE character's combat rating only** - deliberately, for the same reason
the three tool slots have no wire field: gear changes on a button press, not at
10Hz. So switching tabs changed the gear on screen and left the numbers beside
it describing whoever was actually fighting.

`/api/v1/player/inventory` now also carries `RosterCombatStats`, one entry per
playable slot, computed by `EquipmentSlotEngine.ComputeCharacterCombatStatsAsync`
from that character's own gear. That method is the reusable half of
`GuildWarSnapshotEngine.BuildMemberCombatStatsAsync`, which had been doing this
correctly for guild war all along - for the account's first character only.

**STR/DEX/CON/LCK and skill points are genuinely account-wide** and still read
identical across tabs. They live on `PlayerRecord.BaseStrength` and friends;
`CharacterRecord` has no attributes at all. That half of the report was not a
bug, and the new test says so out loud so nobody "fixes" it later.

### The trap inside the fix

The first version narrowed the roster query to three characters and used it for
BOTH questions the handler asks. That was wrong, and the live database said so:

```
PlayerId | SlotIndex | weap | axe
       1 |         0 |    1 |   1
       1 |         4 |    1 |   1     <- benched, and still holding gear
```

**A benched character past slot 2 really does keep its `EquippedWeaponId`.**
Narrowing the worn-item map would have reported those items as free, offered
them in the picker, and let one `EquipmentInstance` be worn by two characters
the moment that ancestor was fielded. The handler now runs two queries on
purpose: every character for "who wears this", the three playable slots for
"what is this character's rating".

Also worth writing down, because it was assumed and was false: **`CharacterRecord
.IsLockedInEscrow` is false for every character row** (167/167 locally). It is an
equipment-escrow flag. What actually bounds the canonical roster query in
`StateCheckpointManager` is `OrderBy(SlotIndex).Take(3)`, not that filter.

## Town Hall and the Crafting Workshop never left material tier 0

Reported as "upgrades are too easy, I am on Town Hall 5 and have never once used
a tier-2 material". Measured and true, for a reason that is pure arithmetic.

`GetTierMaterials` bands every five levels (`currentLevel / 5`), which is right
for a building that keeps climbing - production and service buildings reach 12
under a maxed Town Hall, so they walk tiers 0/1/2. But the two STRUCTURAL
buildings hard-cap at `MaxStructuralBuildingLevel` (5), so their `CurrentLevel`
is only ever 0-4 when an upgrade is priced, and `currentLevel / 5` is therefore
**always 0**. The two buildings that gate the whole village - Town Hall raises
every other building's ceiling and unlocks character slots 2 and 3, the Workshop
feeds crafted-item rarity - could be taken to their cap on region 1's
`copper_ore` and `birch_log` alone.

Structural buildings now walk **one tier per two levels** (tiers 0,0,1,1,2), so a
maxed Town Hall costs region-3 materials.

**One tier per LEVEL was the other candidate and was deliberately not taken.** It
prices the last Town Hall level in `ebon_log`/`darksteel_ore`, and Town Hall 5 is
what unlocks the third character slot - so the third character would become an
endgame reward gated behind region 5. That is a re-pacing of the game, not a fix
to this bug, and `BaseUpgradeCost`'s own comment records a pass that deliberately
CUT village costs because a wall had formed in exactly this place.

Note that the two formulas are now a matched pair only for non-structural
buildings: `CalculateProductionUpgradeCost` still resets on `currentLevel % 5`,
and the comment on `Test_VillageManagementEngine_ProductionUpgradeCost_
ScalesExponentially` describing that pairing is about those buildings.

**Nobody already at Town Hall 5 pays anything back** - this only bites a village
still being built, or a fresh season.

## What is still open here

- **Quantity, not just tier, is the other "too easy" lever.** A structural
  upgrade costs 100/150/225/338/506 units, and an established account measured
  152,968 `birch_log`. Raising the tier makes the ladder real; it does not by
  itself make the numbers demanding. Untouched deliberately - that is a balance
  decision, and `ProgressionRateTests`/`GatheringShareTests` are where it would
  have to be argued.
- The Character panel falls back to the wire packet when `RosterCombatStats` has
  not loaded yet. Correct for slot 1, briefly wrong for slots 2 and 3.
- **`exercise.mjs`'s "the market pages rather than dumping the book" is flaky.**
  It failed once in three runs here and passed either side of that, unchanged.
  Both it and the check above it read ONE `innerText` snapshot taken right after
  navigation; the earlier check accepts `"Loading the market"` as a pass, this
  one requires `Page N of M`, so a slow market load fails only the second. The
  snapshot wants a `waitForFunction` on the listing having rendered, not a
  wider regex - a wider regex would make it assert nothing.
- Two `exercise.mjs` runs without an intervening `--seed-dev` do not compare:
  the second run reported 93 checks against the first's 99, because steps that
  spend fixture state stop being reachable. Re-seed between runs before reading
  anything into a changed total.

---

# HANDOFF 2026-09-02 - The game had no entrance (READ THIS FIRST)

Two sessions landed in one commit: the seven task-board tasks, and then the
verification pass that was the top open item on that board. Read
`docs/TASK_BOARD.md` for the per-task state; this is the one finding that
changes how the game plays.

## A new player could not get in, and had not been able to for some time

Onboarding's first instruction was "open Combat and press Fight on Field
Mouse". Driven against the live server on a **brand-new registration**:

| start | outcome |
|---|---|
| naked, empty larder | dead at **29 s**, Field Mouse still on **264 of its 465 HP** |
| after 60 s of fishing (16 perch) | dead at **65 s**, mouse down to **73** - closer, still a loss |
| a properly stocked larder | the fight is won, at about the 75 s the model predicts |

The character has 100 HP and the mouse deals 8 every 2 s; it out-damages the
player better than two to one, and the monster resets on death, so no number of
retries wins. Tier one **blocks in order**, so step 1 could never be completed
and the food advice - step 3, behind two steps that a kill has to finish - was
never shown to the only people who needed it. The tutorial's own first
instruction killed the player and then said nothing more, forever.

**The balance was not at fault and was not touched.** `ProgressionRateTests`
`.TheFirstMonsterTakesAboutSeventyFiveSeconds` passes, and passes because
`FreshPayload` hands its simulated character 1,000,000 bites of food; its own
comment says that without them "the character dies in about thirty seconds",
which is within four seconds of what a real account does. Region 1's attack was
deliberately left un-tripled for the same reason ("The whole ladder was raised
threefold", below). The model was always right *given food*. Onboarding was what
failed to deliver the food.

**Fixed by reordering tier one to larder -> fight -> gear**, which is the true
dependency: you cannot win the first fight without food, and you cannot wear a
drop before the kill that drops it. Client-only; no content or balance number
moved. See `docs/onboarding_steps.md` section 2.

Guarded two ways, because a test alone would not have caught it: `tutorial.test.ts`
("starts with the larder, because the first fight cannot be won without it"), and
`exercise.mjs`, which now registers a real account, fishes with the granted rod,
stocks the larder and asserts the step advances.

## Why nothing caught it: the fixture is the wrong witness

`dev@folkidle.local` is level 40, geared, stocked and an admin. It has already
done everything onboarding asks, so the coach panel is empty for it and every
tier-one predicate reads true - signing in as the fixture proves nothing about
onboarding at all. It also masked `/api/v1/admin/status` answering **403** to
ordinary accounts, which is correct behaviour whose console error simply never
appeared until a non-admin drove the client.

This is now a load-bearing rule in `CLAUDE.md`.

## `exercise.mjs` had been rotting, quietly

Three checks were failing on a working game because the script **consumed the
fixture state its own later steps needed**, so it could only ever pass on a
fresh fixture and had been degrading run by run:

- **Ancestors "Keep"** - marking is a flag nothing clears. Each run marked one
  more member until all 23 non-main ancestors read "Kept" and the check failed
  permanently with "no Keep button rendered". Now a **round trip** that asserts
  both directions of the same button and puts the flag back, so the hundredth
  run reads like the first.
- **Doll "Wear"** - the picker lists the piece already worn and sorts it first,
  so `wear.first()` re-equipped what was already on, the slot text was identical
  before and after, and a working game read as a failure. Now picks an item
  whose row does not name the worn one.
- **Village / breeding** - "Send on" ran first and ate the last villager who had
  not married in, which is exactly the villager the breeding step then needed.
  It holds the last one back now. An exhausted pool is reported honestly, and
  the assertion became "a greyed-out option **states a reason**" rather than a
  list of reasons I enumerated - the first attempt at that failed on
  "(both women)".

`DevFixtureSeeder`'s standing villager pool went **2 -> 6 per sex**. The comment
there already said "a fixture that survives one pass is not re-runnable", but
the top-up only runs on an explicit `--seed-dev` and nothing calls it between
runs, so two-per-sex lasted about two passes and the pool had measured empty
with twenty elders standing in it.

## Deploying found two more things, both in the verification itself

**`git pull` on the Oracle box does not work and had not for some time.** The
repository is private and the box carries no GitHub credentials at all - no
helper, no `~/.git-credentials`, no deploy key - so it fails with `could not
read Username for 'https://github.com'`, which reads like a dead network. The
route that works needs no credentials on the box: set
`receive.denyCurrentBranch=updateInstead` there once, then
`git push ssh://folkidle-server/home/ubuntu/folkidle main` from a machine that
has the commit. Written up in `ops/oracle/README.md` and the deploy skill.

**`smoke:screens` hardcoded localhost and ignored `FOLKIDLE_E2E_BASE`** - the
exact variable the deploy skill tells you to set to aim it at production. The
post-deploy check had therefore been smoke-testing the developer's own dev
server and reporting a pass for a box it had never opened. It honours the
variable now, and its screen list - which had gone stale in both directions -
is checked against the nav rather than trusted: it was still asking for
`Larder` (now `Auto-Eat`), `Social` (now `Friends`), `Chat` (a dock, not a
screen) and `Bank` (the chrono bank, deleted in this very release), while never
visiting Map, Leaderboards, Ancestors, Inheritance, Skill Tree or Wiki at all.
Six screens had been going unchecked, silently, which is the half a click
timeout never reports.

Production now reads **25/25 screens clean**.

## The clipping audit became a script, and found one

Task 2b was "look at every panel for cropped content", which does not scale to
25 screens and does not run again next month. It is `npm run check:clipping`
now: every screen at 1500 / 900 / 390px, reporting content wider than its box
in a container that cannot scroll. **0 findings.**

Three exclusions carry the whole signal-to-noise ratio, and each was learned by
getting it wrong first: `overflow-x: auto` is a deliberate scroller (CLAUDE.md
asks for those); `text-overflow: ellipsis` announces its own truncation with a
visible "..." and the Chest does it 724 times on a phone, correctly; and SVG
reports `clientWidth` in another coordinate system, which made the Skill Tree's
labels look like 91px overflows in 29px boxes.

The real one: **Gathering's node rows** hung 9px past their panel at the 900px
breakpoint, slicing the Gather button, because `minmax(7rem, 1.4fr)` plus
`minmax(5rem, auto)` plus three gaps demand more than a 245px panel has. The
floors are `minmax(0, ...)` now - a `fr` track still takes its proportional
share, so the name column stays widest and keeps wrapping, without demanding a
width the panel cannot give.

`overlap-check.mjs` reads 0 as well. Its four findings were all the fixed
ChatDock sitting on whatever occupies the bottom-right corner at the current
scroll offset; each was measured freely reachable by scrolling, so a fixed
overlay no longer counts as an overlap. Four permanent false positives on a
check with four findings is the entire signal. `app.css` now reserves
`padding-bottom` so a control at the very END of a screen - where there is
nothing left to scroll - can still be brought clear.

## Three checkers, one rotting list

`SCREENS` was copied into smoke-screens, overlap-check and the new clipping
check, and every copy rotted its own way. It lives once now in
`scripts/screens.mjs`, along with the sign-in, a hamburger-aware `go()` and
`assertMatchesNav`, which makes the nav itself the authority instead of the
file. The shared sign-in also stopped waiting on a visible `text=Combat`: below
the mobile breakpoint that button exists but never becomes visible, so every
narrow-viewport run died on a 25-second timeout that named a locator and said
nothing about the breakpoint.

## The Wiki was finally opened, and taught the old order

Fifteen pages, no console errors, and the layout holds. But its **core loop**
still opened with "Fight", put the larder third, and said it was the *fourth*
monster of a region that kills an unfed character. That is the closed entrance
again, preserved in the one place a player goes to look things up. Corrected to
match: larder first, and it is the FIRST monster.

## State at hand-off

537/537 server, 294/294 client, **99/99 `npm run exercise`**, 25/25
`smoke:screens` against both localhost and production, 0 clipping findings,
0 overlaps, and `svelte-check` at the documented 4 errors (the pre-existing
`GuildOps.svelte` ones) and 16 warnings.

One thing is still open, and it is a decision rather than a defect: the 40
legacy `*_crafting_material` entries are classified and deliberately undeleted
(`docs/crafting_material_audit.md`).

---

# HANDOFF 2026-09-01 - Tooling, and the guild donate panel that never worked

Three weeks passed with no commits. Nothing was half-finished when work stopped
at `4397a7f`; the tree was clean and deployed.

## The repository now carries its own instructions

There was no `CLAUDE.md`, no skills, no hooks and no agents, so every session
re-derived the project by reading this 134 KB file. That is fixed:

- **`CLAUDE.md`** holds the rules that actually bite - the stale-DLL build,
  Docker before `dotnet test`, generated wire types, the snake_case table
  overrides, why `npm run exercise` is the only verification that proves
  gameplay. **`AGENTS.md` points at it rather than copying it**, so Antigravity
  and any other tool read the same file. A copy would be the largest instance
  of the drift this codebase keeps losing to.
- **Four skills** in `.claude/skills/`: `run-stack`, `verify`, `add-command`,
  `deploy`.
- **Three hooks** in `.claude/hooks/` make rules mechanical instead of
  remembered. `guard_stale_build` BLOCKS `dotnet build`/`dotnet test` while
  `FolkIdle.Server.exe` holds the output directory - it caught a real one
  within the hour. `packet_struct_guard` fires on wire-struct edits.
  `validate_content` BLOCKS on bad `GameData` JSON. Both blocking hooks fail
  OPEN: a guard with no workaround is worse than the trap it guards.
- **A `client` CI job**, parallel to `test`, gating `build-and-push`. Its real
  purpose is `generate-protocol.mjs --check` - the packet-drift check that
  script's own comment says CI should run, and that had never been wired up.
- **`.gitignore` was ignoring all of `**/.claude/`**, which silently made
  project skills untrackable. Narrowed to the machine-local files.

**A `wiring-auditor` subagent** exists in `.claude/agents/`. It walks command →
handler → effect → persistence → wire → client call → screen → exercised and
reports the first break. It was written for this project's dominant defect
class and the bug below is exactly what it looks for.

## The guild Donate Materials panel was dead in production

Found while clearing lint, not while hunting bugs. **Every button in that panel
was permanently disabled** - To depot, To chain and Donate alike.

`depotMaterial` was `$state(0)`, a numeric item id, but the `<select>` binds
`<option value={baseId}>` - strings. `depotMax` looked up
`row.definition.Id === depotMaterial`, compared a number against a string,
never matched, and stayed 0 forever. All three buttons carry `depotMax === 0`
in their `disabled` expression.

**The live database confirmed it before the fix was written.**
`GuildDepotBalances`, `GuildContributionLedgers` and `GuildActiveBuffs` all held
zero rows. The guild buff system shipped 2026-08-11 has never been activated by
anyone, because the only way to fuel it could not be clicked. That reading came
from the read-only Supabase MCP, which answers the question this document has
asked since 2026-08-06 - "nothing is measured against real players" - and should
be used that way again.

Two more layers surfaced only by driving it in a browser, which is the point of
driving it in a browser:

- **The materials were filtered out of the panel entirely.** `depositable`
  dropped any stack with no `ItemDefinition`. See the namespace trap below.
- **Donating needs a catalogued item after all.** `GuildDepotBalances` is keyed
  on `ItemDefinitionId` and the engine bails on
  `TryGetItemDefinitionByBaseId`, so an uncatalogued commodity is a 400 however
  much the player holds. The buttons now match the server's rule.

## THE MATERIAL NAMESPACES - the single most expensive idea in this codebase

Six separate defects traced to this in one day. It belongs here rather than
only in `DevFixtureSeeder`'s comments, where it was already written twice.

Materials all live in one `CommodityRecords` table, keyed by a STRING, and
several different string spaces were in play at once:

| Space | Examples | In `items.json`? | Resolved by |
|---|---|---|---|
| gathering slugs | `raw_log`, `oak_log`, the village's `wood`/`stone` | No | `ContentRegistry.GetMaterialString` (ids 1-6) |
| catalogued items | the region logs and ores, all equipment | Yes | `GetItemBaseId` / `TryGetItemDefinitionByBaseId` |
| `*_crafting_material` | `copper_ore_crafting_material` | Yes, separate ids | recipe ingredients |

Anything keyed on `ItemDefinitionId` silently rejects the first space, and the
client's `registry.itemsByBaseId.get()` returns undefined for it - which is how
a player holding 5,000 copper ore saw it listed as "x0".

**ORE IS NOW ONE SPACE, as of 2026-09-01.** There is exactly one ore per region
and everything uses it - mining pays it, the village spends it, tool recipes
consume it, guild buffs take it:

| Region | Common (90%) | Rare (10%) |
|---|---|---|
| 1 Sunlit Plains | `copper_ore` | `malachite_ore` |
| 2 Whispering Woods | `iron_ore` | `hematite_ore` |
| 3 Scorched Wasteland | `sulfur_ore` | `obsidian_ore` |
| 4 Frozen Peaks | `silver_ore` | `cobalt_ore` |
| 5 Shadow Citadel | `darksteel_ore` | `astralite_ore` |

That pairing was always in the gathering loot tables and in the guild's
`BuffTierMaterials`. It did not work because **four of the commons had no
`items.json` entry when those tables were written**, so their loot rows were
pointed at the `*_crafting_material` variants as stand-ins (ids 165, 111, 57,
147). Sulfur and darksteel looked correct only because those two ores did
already exist. So mining paid out `copper_ore_crafting_material` while the
village charged `copper_ore` - the ore a player earned could never buy the
thing it was for. Measured live: seven players holding 175 `copper_ore`
between them, one holding 5,017 of the crafting-material name, which WAS their
mining under a name nothing spends.

The four ores are catalogued (438-441) and every table names them.

**KNOWN, NOT MIGRATED:** existing balances of `copper_ore_crafting_material`,
`iron_ore_crafting_material`, `obsidian_ore_crafting_material` and
`silver_ore_crafting_material` are now unspendable - nothing consumes them any
more. Sulfur and darksteel players are unaffected, having always earned the
right name. Converting those balances is a one-off `UPDATE` and a decision, not
a bug fix.

Before touching a material feature, check which space it needs and that the id
exists there. `EveryRecipeIngredientIsObtainableFromSomeSource` is the guard
that catches half of this and it earned its keep on the day it was needed.

**The fixture could not drive the guild depot at all.** It stocked the four
gathering slugs and the village's three, none catalogued, so every material the
account held answered 400 on the screen that exists for driving things by hand.
It now also carries `birch_log`, `golden_birch_log`, `malachite_ore`,
`willow_log` and `hematite_ore`.

## Tools could be equipped but never SHOWN

Reported as "I equip a tool and nothing appears in the slot". Equipping worked
the whole time - `EquipItemAsync` resolved the slot and `WriteSlot` has handled
all eleven since tools were added. What never happened was the snapshot saying
so: the inventory endpoint recorded the eight combat slots and not the three
tool ones, so an axe written to `EquippedAxeId` came back with
`EquippedByCharacterSlot: -1`. The doll drew the slot empty AND the axe stayed
in its own picker as available - worn and offered at once.

**FolkIdle has ELEVEN equipment slots.** 0 Weapon, 1 Helmet, 2 Chest, 3 Gloves,
4 Leggings, 5 Boots, 6 Amulet, 7 Ring, **8 Axe, 9 Pickaxe, 10 Rod**. Every list
that stopped at eight has been a bug, and three more were found in the same
sitting: `IsEquippedAnywhereAsync` (so one axe counted across the whole roster),
`ReadSlot` (answering "empty" for slots its own writer can fill), and the
fixture's equip switch. **Grep for `EquippedRingId`** - it is the last of the
eight, so every truncated list ends there.

A re-seed also renumbers `EquipmentInstances`, and a character slot still naming
a deleted row is indistinguishable from equipping being broken: the item cannot
appear in the snapshot, so the slot draws empty for ever. The fixture now drops
slots pointing at nothing, across all eleven, before deciding whether the
character is dressed.

## The village could not be upgraded at all, for four separate reasons

Reported as "I cannot even upgrade stuff", diagnosed against the live account.

1. **No player could build anything.** `ExecuteUpgradeBuildingAsync` rolled back
   when the player had no `VillageInfrastructures` row, and the ONLY place such
   a row was ever created is `DevFixtureSeeder`. Real accounts are born with
   none, so every building was permanently unupgradable - including the Town
   Hall, which caps every other building, so the village was frozen behind a
   building that could not be started. The seeded fixture had rows, so every
   village test passed while no real player could upgrade anything. **The
   fixture-shaped blind spot in its purest form.** A missing row now means "not
   built yet" and is created at level 0, still paid for.
2. **The cost was in a currency nobody earned** - see the ore section above.
3. **Upgrading made buildings worse.** Production and storage were computed from
   `level % 5`, so every fifth upgrade reset the building to its weakest band: a
   Mine paid 500 ore an hour at level 4 and 100 at level 5; a Warehouse held
   2,500 then 500. The cost reset too, so it read as a bargain until the output
   collapsed. **Tiers govern COST and MATERIALS; output may only rise.** Pinned
   by `Test_Village_UpgradingNeverReducesOutput`, which was verified by
   reintroducing the `% 5` and watching it fail.
4. **Every refusal was silent.** Each rejection rolled back and returned, and the
   client's button is only disabled while another upgrade is in flight - so an
   unaffordable or ceiling-blocked press did nothing at all. All five paths now
   report a result code, and the Town Hall ceiling has its own
   (`TownHallCeilingReached = 21`) rather than borrowing the one that talks
   about item rarity.

Gold now funds every non-structural upgrade, so the abundant currency shares the
load with the scarce one. The offline path also stopped computing its own
warehouse capacity, which disagreed with `CalculateWarehouseMaxStorage`.

## Crafting was a job and only a job

Assigning a character crafted one unit per interval FOREVER while materials
lasted - right for idling, wrong for "I need a pickaxe", so making one tool
meant assigning a worker and remembering to stop them.

A one-shot path already existed and reached nothing: `startTreeCraft` ->
`CommandType.InitializeCrafting` had zero callers on the client while the server
handler was live. It is a Craft button now, beside Put to work rather than
replacing it. `ExecuteCraftingAsync` takes a `batchSize` (clamped at 10 IN THE
ENGINE - it multiplies cost and output, so it is not a number to trust a client
with), and the batch rides `DepositQuantity`, an existing field this opcode does
not read, so there was no wire change.

## Private messages were never written down

Chat was Redis Pub/Sub fan-out to whoever was connected, with the client holding
200 lines in a store a reload wiped. So there was no history - and **a whisper
to an OFFLINE player was silently DROPPED**, a bare `return` after the
connected-client lookup missed.

`conversation_messages` is the durable record; the packet stays the live
delivery. The pair is stored SORTED so one thread has one key whoever spoke. The
write sits inside `PublishWhisperMessageAsync` BEFORE the Redis branch, so it
lands whether Redis is up, down or absent - and downstream of
`DispatchInboundChatRequest`, the single choke point where `ChatProfanityFilter`
runs. **Anything that ever writes that table from elsewhere must filter first**:
the filter is applied at neither the engine layer nor the database.

History is REST (`/api/v1/conversations/list|history|read`), deliberately not on
the wire, and pages by timestamp rather than offset because messages arrive
while a player scrolls. The Whispers tab is a list of people, then a thread.

## `exercise.mjs` had been dead for three weeks and nobody noticed

It died at `go('Social')`. That nav item became **'Friends'** when the menu was
reorganised on 2026-08-10 and this script was not updated with it, so every run
since then failed at navigation rather than at a check. The one verification
that proves gameplay works had not run since.

It is now 79/79, and the guild section asserts the donation rather than
asserting the screen renders. **If a `go()` target times out, check
`App.svelte`'s labels before suspecting the screen.**

## The fixture stopped being repeatable, twice

`exercise.mjs` buys an inheritance level every run, and those levels persist and
escalate - so after enough runs the next purchase cost more than the fixture's
fixed diamond grant could ever cover, and the script did not fail a check, it
CRASHED on a disabled button with every later check unrun. The seeder resets the
ladder now, on the same principle it already recomputes attributes: **a re-seed
has to return the account to a known state or it is not a fixture, it is a save
file.**

Still true and NOT fixed: the village pool exhausts the same way. Every run
marries a villager and the roster grows, so two checks fail on a well-used
fixture. Re-seed before trusting a run.

## Open, and each is a decision rather than a defect

1. **Orphaned `*_crafting_material` ore balances.** Now that one ore per region
   is canon, existing stocks of `copper_ore_crafting_material`,
   `iron_ore_crafting_material`, `obsidian_ore_crafting_material` and
   `silver_ore_crafting_material` are unspendable - nothing consumes them.
   Sulfur and darksteel players are unaffected. Converting the balances is a
   one-off `UPDATE`; leaving them is defensible too, since the amounts are
   small. A decision, not a fix.
2. **Guild War is ON HOLD**, decided 2026-09-01. `defend`, `attackShard`,
   `takeTurn` and `damageDelta` in `GuildOps.svelte` stay, and they are the four
   remaining `svelte-check` errors - the CI baseline exists to hold them.
   Independently of the hold, **`shardMatch` still polls every 30 seconds for a
   panel behind `display:none`** - a live cost on every guild member's client,
   worth killing either way. Resolving the hold lets CI gate at zero.
3. **The Logistics section is inside the hidden Raid panel**, so the "To chain"
   button in the visible Depot feeds a production bar players cannot see.
4. **Receiving conversations is untested.** Both directions share one code path
   and the schema records sender and recipient separately, but every message
   driven so far was outgoing. A two-browser check would confirm the unread
   badge and incoming rendering.
5. **"Craft instantly" was deliberately not done.** The x10 button was the fix
   for what felt broken; cutting `CraftingTimeMs` is a pacing decision worth
   feeling first. Tool craft times are 5s/10s/15s/20s/25s by tier.
6. **The village ceiling is now a real lever for the first time.**
   `GetMaxBuildingLevelCeiling` is `2 + townHallLevel * 2` with the Town Hall
   capped at 5, so 12 is the maximum for anything else. Nobody has ever felt
   that curve, because nobody could build. Worth watching before tuning.
7. **Git LFS**: 1,025 MB of source PNGs nothing at runtime uses, on a PUBLIC
   repo, so every clone by anyone bills the owner. The sprites the game serves
   are `.webp` and are NOT in LFS. Deploys do not fetch LFS at all - git-lfs is
   not installed on the box, so the live `.wav` files are pointer stubs.

## Security

**The Supabase Data API has been turned OFF.** The advisor flagged RLS disabled
on all 61 tables, which exposed every row - `PlayerRecords`,
`password_reset_tokens`, every gold and item table - to anyone with the anon
key, a value that is public by design. That would have bypassed the entire
`Serializable` + `FOR UPDATE` double-spend model by writing to the tables
directly. This server talks to Postgres through Npgsql and never uses PostgREST,
so switching the door off was the right fix and nothing in the game changed.
RLS itself is still disabled; if the Data API is ever switched back on, enabling
RLS is a prerequisite, not an option.

**`svelte-check`'s baseline is 4, and the count is a weak guard.** It sat at 9
for a long time and silently turned over into an entirely different 9. Read the
error list, not the total.

---

# HANDOFF 2026-08-08 - The Long Game

The design for all of it is `docs/architecture/LONG_GAME_SPEC.md`. It is
agreed with the player and should not be re-litigated; read it before touching
anything below. Section 6 of that spec tracks status and is kept current.

**Shipped 2026-08-08:** the achievement toast, Book of Deeds chapter I, all
three rings of the skill tree with **all 15 node effects wired**, the respec
gate, the season reset that was missing, breeding aptitudes end to end, and the
village gene pool (table, arrival, endpoint, panel).

**Shipped 2026-08-09: L3, the Book of Deeds.** All five chapters, every deed
with a live x / y, and the Seals - **+2 permanent skill points per Seal, every
season, forever**, which is the coupling the whole document turns on. The
chapters moved to the SERVER (`DeedRegistry`, `DeedProgressSource`,
`SealEngine`, `/api/v1/deeds/snapshot`): a Seal pays permanent skill points, so
a client that decided when it had earned one could award itself the tree.
`chapterOne.ts` is deleted rather than kept - a second copy of the content is a
second copy that drifts.

Three deeds substitute for spec entries this game does not count (which
materials a craft consumed, a narrow escape below 10% HP, cooking totals), and
each substitution is named in `DeedRegistry`'s own comment. Two new lifetime
counters (fusions, rerolls) and `BestSeasonRank`, written where the rollover
already ranks the roster.

**Shipped 2026-08-09: L2, the Hall of Ancestors.** The 10-to-14 cap, the
diamond slot purchase, the keep marks, the rollover cull, and an Ancestors
screen showing the pedigree and who the rollover would let go. **And the door
that never existed: nothing in this server had ever written a
`CharacterRecord.SlotIndex` after creation**, so every child bred past the
third slot was permanently unplayable and "begin the next season with your best
child" could not be performed. `AssignCharacterSlot` (75) swaps.

Three defects found on the way, all fixed: the aptitudes migration backfilled
**0** into every lineage row that predated it while a fresh character starts at
4 (every founder on every account older than 2026-08-08 was four points down on
the one axis that never resets); the dev fixture's repair path assumed slot 0
always held the account's own character, which stopped being true the moment
slots could move, and re-seeding threw on the primary key; and a breeding test
ignored the 5% epic bonus, so it failed one run in twenty.

**Shipped 2026-08-09: L4, the village roster.** `RecruitVillager` (70) and
`DismissNewcomer` (71), a `VillagerRecruitmentsThisSeason` counter that prices
the escalation, and both buttons on the Village screen. **And the rollover wipe
that `VillageNewcomer` documented in capitals and nobody had written** - the
roster, the arrival clock and the recruitment price now reset with the season,
so this season's Inn decides this season's gene pool. `character_lineage_registry`
is still untouched by the rollover, and is now asserted rather than left to
chance.

**Shipped 2026-08-09: L1, hero x villager pairing - the gene pool is live.**
`ExecuteHeroVillagerBreedingAsync`, `CommandType.ExecuteVillagerBreeding` (69),
`/api/v1/breeding/village-preview`, and a two-tab Breeding screen. Driven end
to end in a browser by `client_web/scripts/exercise.mjs` (58/58), which marries
a villager, reads the new child back off the roster and checks the villager is
spent. Detail and the two defects it uncovered are in `LONG_GAME_SPEC.md`
section 6 item 5.

Everything below is what remains, in the order I would do it.

---

## L5. The respec purchase flow - DEFERRED TO THE MOBILE LAUNCH

The gate works: one free respec a season, then a `PaidRespecGrants` grant.
**Nothing increments that counter** - the purchase flow does not exist, and as
of 2026-08-09 it is deliberately not being built.

**Decided with the player: no payments on web. Nothing ships until the Google
Play launch.** That is the right call for a reason worth writing down: on Play
and the App Store, **Google and Apple are the merchant of record** for digital
goods in the EU - they collect and remit the buyer's-country VAT themselves.
Stripe on web makes the seller the merchant, which is where OSS registration and
quarterly filing come from. Waiting does not just postpone the work, it removes
most of the tax burden from it.

The client already has Capacitor purchase plumbing and `BillingVerificationEngine`
already validates store receipts with a duplicate-transaction guard, so the
remaining work at that point is small.

**Selling GOLD for money was considered and should not be done.** Measured, from
`ProgressionRateTests`: region 1's entire economy is **7,124 gold**, while
region 4 yields **53 million** and region 5 about **24 gold a second**. So a
fixed pack is worth roughly a hundred times more to a beginner than to a
veteran - the smallest pack discussed (10k) is more gold than the whole first
region contains, which deletes the early game for anyone who buys one. Gold is
also **wiped at every rollover**, and it buys market gear and affix rerolls,
which is more direct power than the inheritance percentages diamonds buy.

**Diamonds are already the earn-or-buy currency and that is the F2P-friendly
shape.** They are earned from achievements, the daily login, season placement
and the world boss, and four packs are already priced in
`GameBalanceConfig.json` (`IapProductPrices`). Nothing needs a second paid
currency.

---

## Standing traps for whoever picks this up

- **Nine pre-existing `svelte-check` errors** are unrelated to this work
  (Combat/Forge "used before declaration", Market/Forge index-signature
  variance, one unused variable). Do not treat a count of 9 as a regression.
- **Running the local stack**: `--seed-dev` seeds and EXITS, it needs
  `FOLKIDLE_ALLOW_DEV_SEED=1`, and without
  `FOLKIDLE_WEB_ORIGINS="http://localhost:5173"` every request is blocked by
  CORS and the UI says "Could not reach the server" - which reads as a dead
  server when the server is fine.
- **Stop the running server before `dotnet build`/`dotnet test`** or the build
  fails on a locked `FolkIdle.Server.exe`.
- **Do not edit multi-line C# initialisers with blind string replacement.** A
  Plenty edit this session inserted a field into the middle of a four-term
  `LootLuckPct` sum, silently re-parenting three bonuses onto the wrong field.
  It compiled and all 470 tests passed. There is now a guard test, but the
  lesson generalises.
- **`SkillTreeRegistry.EffectPending` is empty and must stay empty.**
  `SkillNodeEffectTests` asserts zero. If a node loses its effect, restore the
  effect rather than re-adding the id.
- **The dev fixture is what makes a feature drivable by hand, and it silently
  was not.** Breeding needed three things the fixture lacked, each fatal on its
  own and none of which logs anything: the building, a
  `character_lineage_registry` row per character, and sexes. If a screen on the
  fixture looks empty, suspect the fixture before the screen -
  `DevFixtureInvariantTests` is where that suspicion gets written down.
- **`isDisabled()` does not work on an `<option>`.** Playwright's editability
  check is defined for inputs and selects and answers "not disabled" whatever
  an option's attribute says, so an exercise step happily picked a choice the
  screen had greyed out and then reported the feature broken. Read `o.disabled`
  through `evaluate` instead.

---

# HANDOFF - 2026-08-06

Everything below `## Client UI Hook Points` predates the web client.

**Where things stand.** The game is live at https://folkidle.duckdns.org, open
to anyone with the link, and the server suite is green at 341/341 - which it
was NOT at the start of this session, and nobody had noticed. Combat, gathering
and the larder were rebalanced against each other in one pass and every number
in that pass is measured by a test that prints it, not authored by hand.

## A region boss is an EVENT the first time and a chore afterwards

Reported from play: "I killed the first boss almost without fish, wearing only
Field Mouse and Horned Rabbit drops at about rarity 2."

Simply enlarging the boss does not answer that. A boss sized to demand a full
set of high-rarity gear is then a wall every time a player wants the thing it
drops, and farming a wall is a tax, not a fight. So the two cases were split:

**Until a player puts a boss down once it carries 5x the health and 2x the
attack.** After that it reverts to its authored stats and can be farmed.
`BossFirstClearRules` owns the rule; the four fight-start sites and the two
incoming-damage sites all route through it, live AND offline.

| region | boss | farmed | first clear |
|---|---|---|---|
| 1 | Alpha Wolf | 5,850 HP / 130 atk | 29,250 / 260 |
| 2 | Shadow Lynx | 14,200 / 1,625 | 71,000 / 3,250 |
| 3 | Magma Wyrm | 34,600 / 6,800 | 173,000 / 13,600 |
| 4 | Frost Titan | 84,300 / 28,400 | 421,500 / 56,800 |
| 5 | Malakor | 205,100 / 118,400 | 1,025,500 / 236,800 |

**The state is the state that already unlocks regions** - a boss is beaten or
it is not, per the monster codex - cached onto the payload as a five-bit mask.
`TickStatePayload` is NOT the wire packet, so this cost nothing on the network
and needed no protocol regeneration.

**`HighestUnlockedRegion` cannot stand in for the mask.** Clearing region 5's
boss opens no sixth region, so that number stays at 5 before and after: the
last boss in the game would read as never beaten and stay at first-clear stats
forever, unfarmable by the only players who can reach it. The mask is also set
OUTSIDE the `< LastRegion` guard that raises the unlock, for the same reason.

## The whole ladder was raised threefold, and region 1's ATTACK was not

Asked for directly: "3x HP and damage on everything, bosses especially". HP is
tripled everywhere. Attack is tripled from region 2 onward.

**Region 1's attack exemption is a hard constraint, not a preference.** The
first fight of a new account happens with nothing equipped. At 3x, Field Mouse
takes 25 off a 100-point bar every 1.5 seconds while one bite of food every 2.5
seconds returns 12 - so a new player dies before landing a single kill.
`TheFirstMonsterTakesAboutSeventyFiveSeconds` measured it as 300 seconds a
kill, which was the simulation reporting that the game had no entrance.

The step out of region 1 therefore reads 5.75x on attack against 1.9x at the
later borders. That is the right direction - by then the player is wearing what
region 1 dropped.

**Boss base multipliers went BACK to 5x/3.25x** from the 8x/5x tried first: the
boss-specific steepening now lives in the first clear, and stacking both made a
capstone a fifteen-minute slog rather than a hard fight.

**`EquipmentDropChance` 5% -> 15%, and this is a change nobody asked for on its
own.** A drop is rolled PER KILL and kills now take three times as long, so
leaving it would have quietly undone the drop-rate decision made two changes
earlier. Drops per HOUR are held where they were. If a slower drip is wanted,
that is the one line to change - the difficulty raise does not depend on it.

Opening kill: ~20s -> ~75s. Worst regular on arrival: 166s (Wild Boar, fought
naked - those four monsters ARE the gearing-up). Gathering share rose again
with the damage, to 67-78%; see the open item below.

## The monster ladder used to go DOWNHILL at every region border

Reported from play as "monsters at the start of a tier have too little HP and
attack - the player does not start from zero there", and it was worse than it
looked. Measured, the old ladder read:

```
104  Sandstone Golem   1325 HP    520 atk
105  Magma Wyrm        6625 HP   1690 atk  (BOSS)
106  Ice Bat           1690 HP    152 atk  <-- 0.09x the attack before it
...
114  Death Knight      8760 HP   1000 atk
111  Grave Ghoul       3440 HP    200 atk  <-- a fifth of it, one region LATER
```

**The cause was structural, not a typo.** Monsters were sized as a percentage
of the health pool expected in THEIR region - 8% of it for the first, 40% for
the fourth. Inside a region that is a clean fivefold ramp. Across a border the
percentage resets to 8% while the pool grows only about twice, so the product
is 2 x 0.2 = 0.4: the first monster of a region hit for less than half of what
the last one did. Every border in the game was a step down, and no retuning of
the percentages fixes a shape that multiplies a reset by a smaller growth.

**Difficulty is now one continuous curve across all twenty regulars.** Region 1
is authored by hand and unchanged - a starting character's own power multiplies
several times inside it, which no later region repeats, and that is why its
8-to-40 interior is fair and why nothing else copies it. Regions 2-5 step +15%
HP and +30% attack per monster, so every monster is a gear check rather than
the fourth one alone, and each border steps 1.6x HP and 1.9x attack. Bosses
stay 5x HP and 3.25x attack over their own region's fourth monster.

`MonsterLadderTests` pins the SHAPE, not the numbers: every regular beats the
one before it, every border out-steps any step inside a region, every boss tops
its own region and the boss before it, and rewards still track HP exactly
(XP = HP/5, gold = HP/20). Retune the steps freely; the ladder may not descend.

**A boss is deliberately above the next region's first monster.** The first
version of the check compared them and reported the design as a break. Bosses
are a separate ladder, checked against their own region and the previous boss.

## The player model in two tests wore armour affixes and no weapon affixes

Both balance models dressed the player inconsistently: armour was modelled with
affixes (correctly - they carry the spread between loadouts now), damage was
modelled as `15 + weapon` with none. So a player who rolls their armour was
compared against one who never touches their weapon, kills came out slow, and
the slow kills were then read as time spent fishing.

Two further errors in the same model, both fixed:

- **Affix rarity was pinned at Rare for all five regions.** Rising rarity is
  not optimism, it is the design - every monster is a gear check and clearing
  one pays for the next. A frozen-gear model reports the late game as
  impossible and blames the larder. `RarityForRegion` runs Common to Legendary.
- **The armour rating was used as the size of the health bar.** Two different
  stats off two different affix curves, and the chosen one does not feed the
  bar at all. It matters because a bite heals a PERCENTAGE of max HP.

## CLOSED: gathering was most of the playtime, and the tool curve was why

Gathering reached 78% of region 4 against an intent of a fifth. It is back to
36%, 44%, 35%, 27%, 17% across regions 1-5 - and it FALLS as the game goes on,
which is the right shape, because that is where the gathering is heaviest.

**Nothing about the monsters was softened.** The fix was the tool curve, which
ran +10% to +200% speed across the ENTIRE game: the best tool in existence was
three times a bare hand and only 2.7 times the first tool a player ever crafts.
Fishing therefore barely improved across five regions while the reason to fish
grew steeply, and the gap became the game.

**The curve is geometric now, 1.35x a tier** - Void Bark is +1912%, twenty
times a bare hand. Every gear band is two tiers, so the within-region upgrade
is worth about 1.35x whichever band a player is in: a steady reason to go back
to the forge rather than a payoff that only exists at the end of the game.

### Two defects found while wiring it

- **`gather_speed_pct` affixes did nothing at all.** `StateCheckpointManager`
  computed the figure off the equipped tools, stored it on the payload as
  `ToolGatherSpeedPct` and shipped it to the client - and no code read it back.
  Same shape as the five "output side never wired" defects found before it: the
  input half complete, convincing, and connected to nothing.
- **Offline gathering kept a private copy of the speed formula**, and the copy
  predated the fix to the live one: it read `CachedCurrentToolTier`, which is
  the FORGE BUILDING'S level rather than any tool. No matching tool, no
  percentage curve, no village bonus, no affixes. A player who logged out
  mid-fishing came back to a different game than the one they left. Both paths
  call `GatheringToolEngine.ComputeRequiredTicks` now.

### The flip side, recorded

Tools are cheap in TIME now - 12% of region 1 down to 2.6% of region 5 - because
a tool makes gathering its own materials fast. The `toolShare` floor moved from
8% to 2% to record that. What a tool costs in MATERIALS did not change, and
whether it is a real investment is what `Test_Gathering_EveryToolTierPaysBackIts
OwnCost` checks. **If tools should feel like a bigger commitment the dial is the
recipe material cost, not the speed curve** - roughly threefold puts region 3
back near 17% and leaves the overall share inside its band.

## Where it runs

**https://folkidle.duckdns.org** — the address to give people, with
**https://92-5-0-94.sslip.io** still answering beside it so older links keep
working. Both come out of one Caddy block and share one certificate. The built
bundle points at the duckdns name, because `VITE_FOLKIDLE_SERVER` is a build
ARG and pointing it at a name rather than at an address means the day this box
changes IP, only DNS moves. `FOLKIDLE_WEB_ORIGINS` in `.env` must list BOTH,
comma separated - getting it wrong presents as a login screen that simply
refuses, with nothing in the console naming the origin list.

Both names reach the same machine: the whole game, client and API, on the
Oracle Ampere box. **Render is no longer used for anything** and both its
services can be suspended. The database is still Supabase.

    ssh folkidle-server
    cd ~/folkidle/ops/oracle && docker compose up -d --build

See `ops/oracle/README.md`. Secrets live in `.env` there, mode 600, gitignored.

Traps, in the order they will bite:

- **Caddy orders directives by its own rules, not by the file.** `try_files`
  sorts before `reverse_proxy`, so bare matchers made the SPA fallback run
  first and every API call returned 200 with the client's own HTML - a game
  that loads, looks alive, and knows about no items or monsters, with a green
  health check. Use `handle` blocks. `caddy validate` called the broken version
  valid; only a dry run against a throwaway database caught it.
- **`VITE_FOLKIDLE_SERVER` is a build ARG.** Vite inlines it, so changing the
  hostname is a rebuild, not a restart.
- **Supabase MCP is read-only.** Run writes with psql from the box.
- **Supabase pooler port 5432**, never 6543 - the latter hangs EF migrations.
- **The item catalogue has HOLES.** Ids are positional (`_itemBaseIds[id - 1]`)
  and 161 entries were removed (111 in `d423b5b`, 40 legacy crafting
  materials in task 33, the last ten `*_crafting_material` ores the same
  day), so never renumber and never assume 1..N.
  `ItemCatalogueIntegrityTests` + `server/FolkIdle.Server.Tests/ItemIdLedger.txt`
  enforce it: no shifted id, no reused retired id, no reachable loot row or
  recipe naming a hole. A new item appends a line; a retired one becomes `-`.
- **52 of the 107 loot rows are dead padding** (indices 0-21, 47-76): no
  `_lootSegments` entry reaches them, and they cannot be deleted because
  segments slice `_lootEntries` by position. The integrity test pins the set.

## What shipped

- **Self-hosting**, one origin for client and API. The WebSocket connects to
  `/` where `index.html` also lives, so the upgrade is matched by its headers
  before any path routing.
- **Per-monster drop tables.** Each location's gear is dealt across its five
  monsters; nothing is orphaned and no monster drops only weapons.
- **There is no offhand slot.** It was invented, along with five items to fill
  it. Amulet and Ring were the genuinely missing pair - one of each per tier
  had been in the catalogue all along resolving to no slot.
- **Catalogue cut 437 -> 326**, leaving exactly the 75 canonical pieces.
- **One gold reroll** rolling type, rarity and magnitude together. The diamond
  path was broken anyway and auto-reroll could not start.
- **Market**: type checkboxes, tier filter, price history, payout breakdown.
- **Combat freeze fixed** (the send lock), **gold made durable without Redis**,
  **three damage models unified**.

## The balance, as of the season curve

**The 13-hour figure below is history.** The level curve became
`250 * 1.13^level` (was `400 * 1.06^level`), which is a season-length game
rather than a weekend one. Each region now costs roughly four times the one
before it - 12.1x XP growth against 3x gear growth - and the base was lowered
so the opening stays brisk:

    region 1  2.5 h | 2  10.9 | 3  47.6 | 4  197 | 5  784   (1042 h, no affixes)
    with gear 0.8 h | 2   3.6 | 3  15.9 | 4   66 | 5  261   ( 347 h, ~3x gear)

At 200 active hours a season, region 4 falls in the first season and region 5
in the second. Monsters and their rewards were not touched, so XP = HP/5 still
holds and `ProgressionRateTests` still prints the real curve.

**These are intent, not measurement of players.** Once a few people have played
a month, compare where they actually are against what that test prints - the
model is worth checking against reality rather than re-estimating.

## What a season leaves behind

Three things now survive a rollover: **the village you built, the race mastery
you learned, and the inheritance levels you bought**. Everything else still
goes - levels, gear, gold, materials, the market, the chronicle pass - because
the season is the ladder and the ladder is the game.

Inheritance is six permanent bonuses (damage, health, XP, gold, gathering
yield, loot luck), 20 levels of 2%, 40 diamonds on a x1.28 curve. It exists as
much to give diamonds a sink - they had nine producers and one real use - as to
make a rollover a step rather than a loss.
`Test_SeasonalRotation_KeepsTheVillageTheMasteryAndTheInheritance` pins both
halves of the rule, which is otherwise observable only once every ninety days.

## One store, one number

`VillageStashInstances` folded into `CommodityRecords`. The split was never a
feature - every spend already drew from the sum - and it produced the same bug
three times, each found separately: the larder, the boosts panel and the guild
deposit each filtered on one half. The API returns a single `Quantity`.

`BankEquipmentInstances` **is now merged too, and then dropped** - see the
`RetireTheBank` migration. It was a hundred-slot store that existed to relieve a
backpack cap the game no longer has, and it did active harm: `EquipmentSlotEngine`,
forge fusion, affix reroll and every market listing read `EquipmentInstances`, so
an item in the Bank could not be worn, upgraded, rerolled or sold. Depositing
was a way to make your own gear inert and nothing said so. Its rows were moved
across rather than dropped with the table, and commands 12/13 are ignored rather
than routed.

## The suite was red, and the red was not being read

Ten of 337 server tests were failing when this session started, none of them
noticed. The "155/155" in the last few commit messages is a FILTERED SUBSET,
not the suite - run `dotnet test` on the test project with no filter.

One of the ten was a live hole rather than a stale expectation:

**The market's price corridor failed OPEN for an unpriceable item.** It ran
only when a rolling average or a catalogue baseline could be computed, and
skipped silently otherwise - which was harmless until the catalogue was cut
from 437 entries to its 75 canonical pieces. Every instance of a removed item
still sits in `EquipmentInstances`, has no baseline, has never traded, and
could therefore be listed at ANY price: the exact gold-laundering route the
corridor exists to close, opened by a content change. Both the direct SELL path
(`MarketEscrowEngine`) and the BUY order path (`MarketOrderBookEngine`) now
reject an item they cannot price.

`RegionUnlockGate.CanWearItem` fails open on the same input and deliberately
stays that way - wearing an obsolete item you already own is a small power
gain, pricing one freely moves gold between accounts.

The other nine, briefly: the level curve moved to 1.13 and two tests still
asserted 1.06 and a 45-260 minute band per region; the packet ceiling was
crossed twice without either pass noticing this assertion; the stash fold moved
where deposits land; the catalogue cut invalidated three hard-coded item ids;
the offline projection kept a private copy of a damage model that has since
been unified; and `python3` on Windows is an App Execution Alias that exits
zero while printing "Python was not found".

Three of those are one lesson: **a test that re-derives what the engine
computes will drift, and it drifts silently.** Every one of them is now asked
of the authority - `ContentRegistry.TryGetRecipe`, `CombatDamageModel`,
`ContentRegistry.GetMonsterRegionTier` - instead of spelling the answer out.
(One of them pointed at `CraftingReceptuary` for a few hours; that whole system
was removed later the same session, which rather makes the point.)

**And behind the `python3` alias, a second real defect.** Once the test could
actually run `ops/validate_content.py`, the script rejected the live catalogue
on every one of the 111 ids above the entry count: it still required item ids
to be a contiguous 1..N, a rule `ContentRegistry` dropped when it began sizing
its arrays by the HIGHEST id so that removing an item leaves an inert hole
rather than repointing every loot table and owned row. The pre-build validator
CI depends on would have failed the build on correct content - invisible for as
long as the interpreter probe was wrong. Item ids are positive and unique now;
gaps are legal and documented as such in the script's own header.

## Monsters, rebalanced twice in one pass - 2026-08-06

**Attack is derived from armour now.** The strongest regular of each region
hits for roughly what a fully geared player of that region is wearing, the
other three scale below it, and a boss is 1.5x its region's strongest. The
cliff described below is closed: net damage is a trickle in every region
instead of nothing through region 3 and a full health bar afterwards.

**AND HP IS SIZED BY HOW LONG A FIGHT SHOULD LAST.** This is the change that
matters more, and it came from a question worth repeating: equipment only drops
from monsters, so a kill IS a loot roll. At the old table a region-5 regular
took thirteen minutes and Malakor seventy-six - at a 2% equipment chance that
is one piece of gear every three to eleven HOURS, at the point in the game
where a player most needs gear, and a fight nobody would watch. The drop rate
was never the problem; the kill rate was.

    region        1      2      3      4      5
    weakest      80    110    335   1985   4575   .. hit points
    strongest   190    265    800   4760  10975
    boss        950   1325   4000  23800  54875

Measured by `ProgressionRateTests` driving the real tick with tier-appropriate
gear: **11.7 / 6.2 / 7.0 / 15.0 / 11.9 seconds a kill**. On arrival in a region,
carrying the previous region's weapon, the same monsters run 25-60 seconds and
get faster as the region equips you. Equipment now drops about every eight
minutes rather than every several hours.

THREE RULES THAT ARE EASY TO BREAK BY ACCIDENT, all of them load-bearing:

1. **Sizing monsters is not balancing them.** XP is MaxHp/5 and gold MaxHp/20,
   so hit points are the size of the bite and nothing else. The season stays
   the length it is - region 4 in the first season, region 5 in the second or
   third - no matter what this table says. `ProgressionRateTests` prints both
   halves; check the region hours, not the kill times, when asking whether
   pacing moved.
2. **Do not buy the gathering share by making gathering slower.** A node is
   3-10 seconds a unit and with a tier-appropriate tool 2.6-3.6 - under the
   ten-second bar a kill is held to. The share comes from how MUCH a tool
   costs, never from how long a swing takes.
3. **Region 1's attack cannot be derived from armour.** Every other region's
   arriving player wears the previous region's gear; region 1's wears nothing.
   Priced against region 1's authored armour (40) a hit takes two fifths of a
   bare 100 HP bar, and a normal hit followed by a crit kills before auto-eat's
   50% threshold fires twice. `ProjectedKillRateMatchesTheLiveOne` caught it by
   simulating a real character and getting zero kills in seventeen minutes.

**This cost nothing in pacing, and that is not a coincidence.** Rewards are a
flat function of health across the whole file - XP is MaxHp/5, gold MaxHp/20 -
so cutting a monster's health cuts what it pays and multiplies how many are
killed per hour by the same factor. XP per hour is identical. Health is purely
the size of the bite, and it had been authored as though it were difficulty.

`Test_Content_EveryMonsterDiesInsideTheAttentionSpan` pins the band.
`Test_Content_RegionBossesAreContinuousWithTheirRegionCurve` now compares
regions in SECONDS rather than in hit points, because a region-5 monster has
fewer hit points than a region-1 one used to and is far harder - the player's
weapon grew 80x in between.

## The health pool, finally measured - and the pair it decided

Every attempt to size the larder had stood in a guess for one number: what a
player's health bar actually is. `HowLongARegionTakes` prints it now, because
it already builds the tier-appropriate character the question is about.

**The bar is 100 HP at level 1 and about 2,500 by region 5.** It grows through
CON, which `RaceAttributeGrowth` adds at roughly two points a level and
`StatsCalculator` pays at 15 HP each. Nothing else moves it except `flat_hp`
affixes. Note the first reading of that print said 100 HP in EVERY region -
that was the fixture setting `CurrentLevel` directly instead of levelling up,
not the game. A number that surprising is worth re-deriving before acting on.

With the pool known, the arithmetic stops being a matter of taste:

    one fish restores (tier x 12%) of the bar
    for gathering to stay near a fifth of playtime,
    one fish must cover ~35 seconds of combat
    => a normal hit may take about 1.6% of the bar

So **attack and the heal move together or not at all.** Raising attack above
armour - which is what stops damage being entirely crit-driven, and it was,
because a hit equal to the armour it faces lands on the 1 HP floor unless it
crits - spends food one for one. Both moved:

- monster attack is `region armour + 1.6% of that region's health pool`, so an
  ordinary swing lands for a real amount in every region rather than nothing
  followed by everything
- `FoodRegistry.HealPercentOfMaxHpPerTier` is 12, up from 5. Not 20, which
  would let a tier-5 fish restore the whole bar and make every deeper tier
  worthless - the wrong shape for a profession the player should keep
  investing in.

Measured result: gathering is **33-39% of playtime, flat across regions 2-5**.
The cliff is gone; the share is at the top of the one-fifth-to-one-third band
rather than the middle, and the honest reason to leave it there is that the
health pool model still ignores `flat_hp` affixes, which can only make the bar
bigger and the share smaller.

**Armour subtracted rather than reduced - SINCE FIXED, see "Armour reduces
now" above.** Kept because the numbers in this section were all tuned under
subtraction and only make sense against it: monster attack had to out-scale the
armour table, so region 5's strongest hit for 3,290 where it now hits for 80.
If a figure here disagrees with one above, the one above is current.

**Known flake, do not chase it as a regression.**
`Test_BreedingPair_GrantedRacePairCanBreedAndSameSexIsRefused` failed once in a
full-suite run (child race 27 instead of Kobold), passed in isolation, and
passed on an immediate re-run of the whole suite. Same shape as the market
escrow concurrency test in item 16: order-dependent contention on the shared
Postgres fixture, not a defect in breeding. If it starts failing REPEATEDLY,
that is a different finding and worth the dig.

## The cliff this replaced, kept for the reasoning

Found while sizing the gathering economy, and much more important than what it
was found looking for. The strongest REGULAR monster of each region, against
the best armour authored for that region:

    region        1      2      3       4       5
    attack       32     96    330    1200    4800
    armour       40    120    360    1080    3240
    net hit    floor  floor  floor     120    1560

Through region 3 armour exceeds attack, every hit lands on the 1 HP floor, and
the larder is almost decorative. From region 4 it does not, and incoming damage
goes from nothing to more than a player's whole health pool in a handful of
swings. This is not a curve with a steep end; it is a cliff with nothing before
it.

It surfaces as a food problem - fishing was 756% of region 5's playtime, and is
89% after food was made a share of max HP - but food is the symptom. No larder
can answer a hit that takes a large fraction of the bar, and a fish that could
would make food decorative again from the other side.

Closing it means changing one of three things, and it is a design decision:
monster attack power, the authored armour curve, or how max HP scales.
`Test_Gathering_ShareOfPlaytimeStaysInBand` prints the measured share every run
and holds regions 4-5 at "no worse than today" - a ratchet, not an
endorsement. It fails the moment someone improves it, which is when the comment
in it should go.

**Gathering itself is now sized.** Every tool recipe cost a flat 8 + 4 units
regardless of tier, so the entire ten-tier ladder was 360 units for the whole
game. Costs now ramp with the tier, sized from the pacing model, and wood and
ore land at 11-15% of each region. Equipment is monster loot and tools are
crafted: `CraftingReceptuary` and `ExecuteEquipmentCraftingAsync` - a second
crafting system that turned ore into armour - are gone, and
`Test_Crafting_ProducesToolsAndNothingWearable` keeps them gone.

Two fidelity defects fell out of the same measurement, both the familiar shape
of "the live tick learned something and the projection beside it did not":
offline healed a flat 50 HP per food unit while the live tick had moved to
FoodRegistry's 40-to-82,000 scale, and the warp path fed gathering the FORGE
BUILDING'S LEVEL instead of the equipped tool - so every hour spent offline
threw away the entire reason to craft tools. A larder stocked with
gold_ore_crafting_material healed for years in three test fixtures, because a
flat constant never asks what is in the slot.

## The older measurement, kept for the reasoning

**Gathering is now a rounding error.** Measured, per region:

    region        1      2       3        4         5
    gathering   7.6   11.4    15.2     20.3      25.3   minutes
    combat       94    572    2036    11417     45186   minutes
    share      7.5%   2.0%   0.74%    0.18%     0.06%

Gathering does scale - 3.3x across the five regions - but combat scales 480x.
Nothing about gathering changed; the thing beside it got much larger, because
the season curve multiplies XP per region ~12x while a full loadout stays a
flat 38 bars and the node threshold only moves 30 -> 100 ticks.

In region 1 that is one minute in thirteen. In region 5 it is one minute in
eighteen hundred: gather for twenty minutes, craft the tier, then fight for a
month. The 104-recipe tree stops being a system a player meets and becomes a
formality at the start of a region.

The band test's old "gathering is at least 2% of a region" floor could not
survive that and is a ceiling only now - a test can say "gathering must not
become the bottleneck", but it cannot decide whether the right share is 7% or
0.06%. Three ways out, in the order they are worth considering:

1. Leave it. Gear also drops per-monster and the market exists, so crafting is
   an onboarding system and the late game runs on drops and trade.
2. Scale recipe costs with the region (~4x each, to hold the share). Holds the
   ratio and turns region 5 into ~27 hours of gathering - one grind traded for
   two.
3. Point gathering somewhere else late: materials into rerolls, the forge and
   consumables rather than into base gear, so the tree stays alive without
   gating progression.

Not yet, though. The curve itself is a model rather than a measurement (see
above), and tuning recipe costs to fit an unvalidated model stacks one guess
on another.

## Traps found the hard way, 2026-08-05 (late)

- **A migration without a `.Designer.cs` never runs.** EF discovers migrations
  by scanning for `[Migration]` and then filtering on `[DbContext]`; both are
  generated into that file. `FoldStashIntoCommodities` was hand-written without
  it, so it shipped, deployed, and moved nothing, while the server logged
  "Database migrations applied successfully". Caught by reading the live
  `__EFMigrationsHistory` and noticing the row was absent.
  `Test_Migrations_EveryMigrationTypeIsDiscoverableByEf` now catches it.
- **Two enum names on one value is silent in C#.** `PurchaseInheritanceLevel`
  was given 65, which `StockFoodSlot` already held, so the server would have
  read every larder stocking as a diamond purchase. It surfaced only because
  the protocol generator emits one entry per NAME and produced a duplicate key
  in the client's opcode map. Check the list before adding to it.
- **A crashed check hides every check below it.** `exercise.mjs` called
  `selectOption` on a market filter that had become a checkbox; it threw rather
  than failed, so everything after the market stopped running - and nothing
  said so, because the summary line never printed.

## Armour reduces now - SHIPPED, and it moved everything

`raw * K / (K + armour)` in `CombatDamageModel.Mitigate`, with K the armour
that halves damage, taken from the monster's REGION rather than from the
defender - an armour term derived from the defender's own armour cancels out
and stops being a stat. Best-in-slot takes half, half-geared takes two thirds,
over-geared takes a third.

**Monster attack became a statement about the player.** It had to out-scale the
armour table before, because a hit below the armour it faced did nothing:
region 5's strongest regular hit for 3,290. It is 80 now - 3.2% of the region's
health pool, landing as 1.6% after mitigation - and one rule writes every
region. Incoming damage measures 1.0-1.3% of the bar per second everywhere.

**There were FIVE copies of the subtraction, not four.** The fifth sat in the
live tick's own outgoing damage - the copy that decides what actually happens -
and it kept subtracting after the model stopped. Every projection then claimed
a kill took half as long as it did. `ProjectedKillRateMatchesTheLiveOne` caught
it inside one run, which is the whole argument for that test existing.

**The first swing at a new monster costs a full interval.** The tick zeroes the
swing accumulator on respawn, so the timer restarts and the player waits before
landing anything. The projection modelled continuous swinging and ran fast by
one interval per kill - invisible at minute-long fights, a sixth of a
ten-second one. Now in `ExpectedSecondsPerKill`.

Current shape: 22-55 seconds a kill on arrival, 13-22 with the region's own
gear, gathering 17-32%, regions 2.3 / 11.2 / 57.3 / 258 / 1120 hours. Longer
than the subtraction model gave, because 25% mitigation on the monster side is
more than the 5% flat subtraction was worth at region 5.

**Method note worth more than the numbers:** the first hit-point pass scaled
from a table measured BEFORE the live tick was corrected, and overshot
fourfold. Measure, change, measure again - never measure, change, then apply
the first measurement.

## Security, audited 2026-08-06

Triggered by Chrome warning on the registration page. **That warning was about
password REUSE** - Chrome recognised a password saved for another site being
typed here - not a Safe Browsing flag on the domain. A deceptive-site flag
shows a full red interstitial before the page loads, not a dialog after typing.
`duckdns.org` is a shared suffix popular with phishers, so the reputation is
inherited and there is nothing to fix in the code for it.

Measured, not assumed. What was actually wrong:

- **No rate limit on authentication.** Eight wrong passwords in a row returned
  eight plain 401s. Unlimited guessing, and - since every attempt runs PBKDF2
  at 210,000 iterations - about a tenth of a second of server CPU per guess,
  which is a denial of service from a laptop. `AuthThrottle` now gives each
  address fifteen requests a minute across the four auth endpoints. It counts
  REQUESTS not failures (failures leave a valid-looking flood unbounded) and
  reads X-Forwarded-For, because behind Caddy every request arrives from the
  Docker gateway and keying on that would let one attacker lock out everyone.
- **A default admin password in a public repository.** `ADMIN_SECRET_KEY ??
  "supersecretadmin123"`, with the variable unset on the box. Unreachable by
  luck: the Caddyfile's api matcher does not list `/admin/*`, so the static
  file server answers it. That is an accident of a path list, not a decision.
  Unset means closed now, and the compare is constant-time.
- **No security headers at all.** HSTS, nosniff, frame-ancestors,
  Referrer-Policy, Permissions-Policy, and the `Server` banner removed.

What is sound, checked rather than assumed: PBKDF2-HMAC-SHA256 at 210k with a
random salt and a constant-time compare; a hand-rolled JWT that verifies the
signature BEFORE parsing the payload and always computes HMAC with the server
key, so the `alg` header is never trusted; parameterised SQL everywhere with no
string-built queries; no `@html` anywhere in the client; `.env` gitignored and
never committed; CORS restricted to the two real origins.

**No Content-Security-Policy beyond frame-ancestors, deliberately.** A CSP
written without the built bundle in front of you breaks the page in ways that
look like random bugs. It wants its own pass.

## Open

**THE MOCK OAUTH VALIDATOR WAS REGISTERED IN PRODUCTION - fixed 2026-08-09.**
`MockOAuthTokenValidator` accepts `mock:Google:{id}` with no cryptography, its
own comment says never to register it outside local development, and
`Program.cs` registered it unconditionally. `/api/v1/auth/login` is
unauthenticated by design and accepts an `oauthProviderToken`. Not yet
exploitable, and only by luck - nothing in the client can link an OAuth
identity, so the lookup finds no row - but that luck ends the day OAuth ships,
and a Google `sub` is not a secret. Production now gets
`DisabledOAuthTokenValidator`, which refuses everything. **Writing a real
validator (Google tokeninfo / Apple JWKS) is a prerequisite for the mobile
launch**, not an optional extra.

**~~NO PASSWORD RESET~~ - BUILT 2026-08-09.** `/api/v1/auth/request-password-reset`
and `/api/v1/auth/reset-password`, a `password_reset_tokens` table, and an
`IEmailSender` with Resend as the concrete provider (chosen for having no SDK -
one POST with a bearer key). **Configure `FOLKIDLE_RESEND_API_KEY` and
`FOLKIDLE_MAIL_FROM` before the next deploy**: without them production gets
`DisabledEmailSender` and the flow refuses rather than pretending, while
development gets `ConsoleEmailSender`, which prints the link and is what makes
the whole thing drivable with no provider account.

The properties, all tested: a request answers 200 for every outcome (an unknown
address must not be distinguishable - that is the oracle `check-email` was
deleted for), the token is 32 CSPRNG bytes stored only as a SHA-256 hash,
single-use, one hour, a new request supersedes the old link, and a successful
reset also clears `DeviceId` because that field signs somebody in with NO
password at all.

**KNOWN LIMIT:** a reset does not end sessions already signed in. This server
issues self-contained 24-hour JWTs and has no revocation list -
`PlayerRecord.AuthenticatorToken` exists and is read by nothing - so an attacker
who had the old password keeps their session until it expires. Closing that
means a revocation check on every authenticated request, which is its own piece
of work.

**EMAIL VERIFICATION IS STILL NOT BUILT**, and is now the cheaper half: the
sender, the token table and the throttle all exist, so it is one more token
kind and one more endpoint.

**~~Two auth decisions left~~ - BOTH DONE 2026-08-09.** The password minimum is
**eight**, length only and no composition rule (see `PasswordPolicy` for why
NIST argues against required symbols), enforced at registration ONLY so nobody
holding an old six-character password is locked out. And
`/api/v1/auth/check-email` is **deleted**, along with `IsEmailAvailableAsync`
and the client's `isEmailAvailable` - it answered "does this address have an
account here" unauthenticated and unthrottled, and no screen ever called it.
Registration still refuses a duplicate, which is where a real player finds out.

**~~The health pool ignores `flat_hp` affixes~~ - DONE, and the reading moved
a long way.** Both models carry gear HP now, and `GatheringShareTests` was also
sizing every fish against a hardcoded **level-1** bar while modelling region 5.

    region 1  100 hp bare, 175 geared     gathering 37% of playtime
    region 2  700 hp bare, 960 geared               37%
    region 3  1,300 bare, 2,225 geared              29%
    region 4  1,900 bare, 5,170 geared              23%
    region 5  2,500 bare, 14,010 geared             15%

Two things fall out and neither was visible before. Gear **quintuples** the
region-5 bar, which turns the strongest regular monster there from 583% of the
bar per second (lethal in a fifth of a second, i.e. region 5 unplayable) into
104% - dangerous, which is the intent. And the gathering share is no longer
flat: it runs 37% early and 15% late, so the previously recorded "33-39% flat
across regions 2-5" was an artefact of the level-1 bar.

**The share now leaves the one-fifth-to-one-third band at BOTH ends** and that
is a balance decision, deliberately not taken here: the guard in
`GatheringShareTests` is 15-80% and region 5 sits on its floor. If it is worth
flattening, the levers are `FoodRegistry.HealPercentOfMaxHpPerTier` and the
monster attack formula, and they move together - see the section below.

**Nothing is measured against real players.** Every figure here comes from a
model driving the real tick, which is a much better thing than an estimate and
still not the same as a person playing for a month. `ProgressionRateTests` and
`GatheringShareTests` both print their tables; compare them to reality once
there is reality to compare to.

**H3. Sprite coverage.** Now measurable against a clean catalogue: 326 items,
and the asset list names what should exist. `scripts/generate-sprites.mjs`
holds the alias table where a wrong mapping would live.

**THE TWO LOUDEST MOMENTS WENT UNMARKED - fixed 2026-08-09.** A first boss
clear carries 5x health and 2x attack, the hardest fight in the game, and
produced no acknowledgement of any kind: a player learned they had unlocked a
race by noticing a new option on another screen. A death showed a small badge
reading "Died" and could not even name the killer, because the respawn clears
`CurrentMonsterId` before any broadcast runs.

Both are now cards, carried on the packet like the offline summary (769 -> 799
bytes) and edge-triggered off a tick byte so they show exactly once. The victory
card names the fight length, gold and xp, and derives the UNLOCKS client-side
from the boss id - the race, the region that opened and the five monsters in it.
The death card names the killer and diagnoses the cause, pointing at the larder
when it is empty.

**And the dev fixture had every attribute at zero.** Setting `CurrentLevel`
directly leaves STR/DEX/CON/LCK at 0 - the trap `ProgressionRateTests` already
documents - so the level-40 fixture had a **148 HP** health bar against the
~3,100 a real one carries, and died to a first-clear boss a genuine player of
that level beats. It now grows its attributes the way the game does.

**THE CHRONO BANK HAD NO SOURCE AT ALL - fixed 2026-08-09.** Its only producer
was `ChronoCoreEngine`, which spends a "chrono core" item that **is not in
items.json** - the engine's own comment already admitted it could never fire. So
`BankedChronoSeconds` was zero for every player who has ever played, both of its
buttons sat permanently disabled, and the Boosts screen claimed it "fills on its
own" and that "login rewards and the season pass" grant it. Three false
statements on one panel.

Now fed by three rewards (`ChronoGrantRules`): a seventh login-streak day (1h),
each Book of Deeds chapter (4h), and each first boss clear (2h). A full season
pays **43 hours against the 168-hour cap**, so late rewards still land.

**And acceleration could not be turned off where it was turned on.**
`ActivateChronoAcceleration` ignored any multiplier that was not 2 or 4, and the
validator treated one as tampering - so asking to stop **disconnected the
player**. The only working off-switch was on the Store screen. 1x now means stop,
is allowed even with an empty bank (which is when it is most needed), and the
Boosts screen has the button.

**`BankOverflowSeconds` is an empty method** - offline time past the 12-hour cap
is discarded, not banked, which is the third thing that panel was wrong about.
Left as-is deliberately: offline pays in full up to the cap, and banking the
overflow would make the bank a second, hidden copy of offline progress.

**MONSTERS DROPPED "ALMOST THE WHOLE SET PLUS BOOTS" - fixed 2026-08-09.**
Reported from reading the tables and it was real: the deal alternated between a
slot's two candidates by INDEX, and the index came from items.json's own order,
which is not consistent per set. So region 1 gave one monster four linen pieces
and a steel boot, and the next the mirror image - two sets with a swapped shoe.
`ArmourSetRegistry` now orders each slot's candidates by SET, which makes the
same rotation deal **three pieces of one set and two of the other, flipping
between monsters**. No monster is "the linen one" and completing a set means
killing more than one thing.

**AND THE SET BONUS HAS NEVER FIRED FOR ANYBODY.** `EquipmentInstance.SetId`
exists, `SetBonusEngine` reads it, and **nothing in this server has ever written
it** - nine places construct an EquipmentInstance and not one assigns a set, so
every item every player owns is set 0. Two consequences: set bonuses are dead
content, and the Book of Deeds entries "wear two pieces of one set" (chapter II)
and "wear five pieces" (chapter V) are **unachievable**, which blocks those two
Seals permanently. `ArmourSetRegistry` is what a fix would be built from -
stamping a set id on drops is a few lines - but it turns a dead mechanic on and
is therefore a BALANCE change, so it is left as a decision rather than slipped
in.

**~~Gloves, amulets and rings are thin in the drop tables~~ - DONE, and it was
code rather than content.** One authored amulet per location dealt to exactly
one of five monsters meant four of them dropped none, so a player with a
favourite could farm it forever and never see one. Each slot is now dealt round
robin with wrap-around: every monster carries exactly one piece of all eight
slots, so an equipment roll is an even eight-way choice. `EquipmentDropTable`
needs no change when a second amulet is authored - it starts alternating them.

**~~`BankEquipmentInstances`~~ - DONE.** Merged into `EquipmentInstances` and
the table dropped; see "One store, one number" above.

**~~`ExecuteUpgradeToolAsync` is an empty stub~~ - DONE.** The button, the
helper, the command handler and the whole twenty-four-line
`VillageBuildingEngine` are gone. The dead door was wider than this entry
knew: the engine was constructed in `Program`, threaded through the simulation
constructor and dispatched to on every request, and a request that failed
validation DISCONNECTED the player - over a command with no effect to protect.

## How to verify a gameplay change

`client_web/scripts/exercise.mjs` drives every interactive feature against a
real server, database and browser and asserts the world CHANGED. **58/58 as of
2026-08-09**, including the inheritance purchase and marrying a villager. Needs
Postgres, the server with `--seed-dev`, and vite on 5173.

Server suite: **480/480**. Client: **238**. Run the server suite with NO
filter - see the section on the red suite for why that sentence is here.

Read the last line of its output, not the last check: a Playwright call that
THROWS ends the process without a summary, and every check below the throw
simply never runs. That is how the market's filter rework silently disabled a
third of the suite.

Two of its steps pick their subject rather than naming it, and both learned it
the hard way: combat fights the strongest unlocked NON-boss monster (the
weakest dies in one tick and shows a frozen bar; a boss can kill the fixture
and turn the check into a coin toss), and the inheritance step reads the card
that owns the Buy button it clicked (levels are permanent, so a well-exercised
fixture caps its first stat).

## Client UI Hook Points`
predates the web client and describes Unity work.

## Where it runs

| | |
|---|---|
| Game (players) | https://folkidle.onrender.com - Render static site `srv-d9or28m7bikc73ft5250` |
| API | https://idlehra.onrender.com - Render web service `srv-d9opsd5bedkc73dfi8h0` |
| Database | Supabase project `copqoxrngbvnvnebybzc` |
| Cache | Render Key Value `red-d9orkqm7bikc73fu43o0` (free, 25 MB, no persistence) |

`idlehra.onrender.com` serves NO page - a plain GET returns 400 by design,
because that path only accepts a WebSocket upgrade. Health is `/healthz`.

Traps that cost time and will cost it again:

- **Supabase pooler port.** Use **5432** (session mode). Port 6543 passes
  ordinary queries but hangs EF migrations on the command timeout.
- **The client build cannot run `npm run build` on Render** - that chains
  `generate:protocol`, which shells out to `dotnet`. The deploy build command
  is `cd client_web && npm ci && npx vite build`.
- **Five minutes of CDN cache on `index.html`.** Verify a client change by
  fetching the bundle and grepping it, not by the deploy status.
- **A player's browser holds the old bundle** across a deploy. Ask for a hard
  reload before investigating anything the code says is already fixed.

## M1. Migration to the Oracle box - BUILT, BLOCKED ON ONE CONSOLE CHANGE

`ops/oracle/` holds the compose file, the Caddyfile, `.env.example` and a
runbook. The image builds cleanly on the box's aarch64. The hostname is
settled: **92-5-0-94.sslip.io**, which already resolves to 92.5.0.94 with no
account and no cost - and it is not cosmetic, because Let's Encrypt will not
issue for a bare IP and an https page cannot open a `ws://` socket.

Instance iptables for 80/443 is open and persisted. **Oracle's cloud Security
List is not**, and it cannot be changed from the box - there is no OCI CLI and
no instance principal. Console steps are in `ops/oracle/README.md`. Until that
is done there is no certificate, so no `wss://`, so no cutover. Verified
closed: a listener on port 80 is unreachable from the internet with the
instance firewall open.

Still needed at cutover, and NOT obtainable through the Render API (there is
no read endpoint for environment variables): `JWT_SECRET_KEY` and the Supabase
password, both from the Render dashboard. **Copy the JWT secret, do not
regenerate it** - tokens are signed with it and a new one bounces every
logged-in player to the login screen with no explanation.

## What shipped 2026-08-05

**Loot: each monster drops its own gear.** Equipment was picked by scanning
the whole region for a BaseId containing a category substring, so every
monster in a location dropped the same pool, ordinary monsters dropped only
weapons and offhands (armour was on a boss-only roll), and the canonical bows
could not drop anywhere because the code grepped `_ranged_weapon_slot_`
against ids authored `_range_weapon_slot_`. `EquipmentDropTable` deals each
location's equipment across its five monsters; the RegionTier 6-10 endgame
ladder, which no reachable monster carried, goes to Malakor. *(2026-12-15: the
same day's catalogue cut, `d423b5ba`, removed every tier 6-10 piece, so that
loop has found nothing since. See ENDGAME_PROGRESSION_AUDIT_2026-12-15.md.)*

**H1 was misdiagnosed and is now measured.** A fresh character on region 1,
driven through the real tick for a simulated hour, reaches **level 7** - the
87x is not reachable on the live path, and the reward arithmetic was never
wrong (XP is exactly 4x gold for every monster, and the report's own figures
are consistent with that). Two real defects behind it: three disagreeing
damage models, two of which ignored monster armour entirely, so offline and
warp paid for combat that could not have happened; and gold having no durable
path that did not go through Redis, which is the "two gold figures on one
screen". Both fixed, both pinned by tests.

**H2 was the send lock.** Sends took a semaphore with no timeout from a
fire-and-forget 10 Hz broadcast, so a peer that stopped reading left one send
pending forever and every later frame queued behind it. Nothing threw, nothing
closed - the socket stayed open and silent, which is why the client never
reconnected and F5 fixed it. Frames are dropped rather than queued now.

**H4** did not need a new table: `historical_market_archives` has recorded
every completed trade with a timestamp since the market shipped. Price
history, day/week/month change, and the fee-plus-guild-cut breakdown are in.

**H5/H6** done. Both stale tests asserted deliberately removed content; the
reroll now has a door in the Chest, where the items are.

## Open

**H3. Sprite coverage.** `sprites.generated.ts` holds 234 entries against 437
items, so more than half fall back to initials. Needs an audit of what exists,
what is missing, and what is mapped to the wrong item. The alias table in
`scripts/generate-sprites.mjs` is where a wrong mapping would live.

**Balance is now measurable and probably wants attention.** An hour of region
1 reaching level 7 is the other end of the complaint that started H1 -
`ProgressionRateTests.OneHourOfCombatIsMeasured` prints the number, and
`AnHourDoesNotFinishTheGame` bounds it loosely at level 40 so it catches
another 87x without freezing the balance. The design's own intent, in
`ProgressionEngine`'s comment, is roughly 72 minutes for region 1.

**Gloves and offhands are thin.** Each location authors only two gloves and
one offhand against five monsters, so some monsters offer neither. That is a
content gap, not a code one - `EquipmentDropTableTests` deliberately does not
require every location to cover those two slots.

## How to verify a gameplay change

`client_web/scripts/exercise.mjs` drives every interactive feature against a
real server, database and browser and asserts the world CHANGED - unlike
smoke-screens.mjs, which only proves a screen renders. 44/44 as of this
handoff. It needs Postgres, the server with `--seed-dev`, and vite on 5173.

## Client UI Hook Points

### 1. Region-Completion Codex UI - ALREADY SHIPPED, item was stale

Resolved, and had been for some time before anyone noticed this entry was
out of date. `client/Assets/Scripts/Engine/CodexRegionsCache.cs` and
`client/Assets/Scripts/UI/UiCodexRegionsWindow.cs` both exist, and
`UiCombatLocationPanel` consumes the same cache. The description below,
which asserts "there is no client-side reference to `RegionCompletion`
anywhere under `client/Assets/Scripts/`", is simply no longer true.
Original description follows.



The server fully implements per-region completion tracking
(`PlayerRegionCompletions` table, `TickStatePayload.CompletedAreaFlags`,
`RegionCompletionNotification` queue drained every tick, and
`CachedCodexDamageMultiplier`/yield multiplier bonuses that already affect
live combat math - see `GAME_DESIGN_SPEC.md` Section 1.3). There is no
client-side reference to `RegionCompletion` anywhere under
`client/Assets/Scripts/` - not in `UiCommandDispatcher.cs`, not in any UI
binder. The existing Monster Codex UI stack
(`UI/UiCodexListBinder.cs`, `UI/UiCodex3DViewer.cs`, `UI/UiCodexBonusBinder.cs`,
`UI/UiCodexListRow.cs`, `UI/MonsterCodexEntryView.cs`,
`Engine/CodexInventoryCache.cs`) is the concrete pattern to follow for a
new region-completion view: a cache component that mirrors
`CompletedAreaFlags` from the inbound `StateUpdatePacket`, a list/grid
binder, and a bonus-summary binder analogous to `UiCodexBonusBinder`.

### 2. Market Order-Book Browser UI - SHIPPED, item retained for reference

Resolved. `UiMarketBrowserWindow`, `UiMarketDataBinder`, `UiMarketListingRow`,
`UiMarketBuyOrderPanel` and `UiMarketSellPanel` all exist and are constructed
by `MainSceneBuilder.BuildMarketBankWindow`. Original description follows.

`UI/UiCommandDispatcher.cs` already exposes `DispatchMarketListItem()` and
`DispatchMarketBuyItem()`, which send real `MarketListItem`/`MarketBuyItem`
packets - but both read their arguments from bare public fields
(`MarketTargetInstanceId`, `MarketListingPrice`) that nothing in the client
currently populates from user interaction. `UI/UiMarketDataBinder.cs` is a
read-only HUD (current gold, tax bracket, net-payout preview for a price the
player has already decided on) - it is not a listings browser. Needed: a
view that requests/displays active `MarketOrderRecords` for a chosen
`(BaseItemId, QualityTier)`, lets the player select a target order or a bag
item + price, and wires the selection into the dispatcher fields before
calling the existing `Dispatch*` methods. The server-side corridor and tax
logic (`GAME_DESIGN_SPEC.md` Section 3) does not need any changes to
support this - it is purely a client presentation gap.

## Architecture

### 3. Real horizontal-scaling design for SimulationEngine (do not do the literal "stateless PlayerSessionRegistry" ask)

A prior task asked to make `PlayerSessionRegistry` stateless via Redis to
unblock Kubernetes HPA. That specific class is not the blocker (see
`CURRENT_IMPLEMENTATION_STATE.md` Section 10) - the actual constraint is
that `SimulationEngine._activePlayers` holds every online player's full
live tick state in one process's memory, so a given player's session is
pinned to whichever pod accepted their WebSocket connection. Two real paths
forward, in order of implementation cost:

1. **Sticky routing / pod affinity**: keep the current in-memory
   architecture unchanged, add a Redis-backed `playerId -> podId` (or
   `playerId -> podAddress`) mapping written on connect, and route/proxy a
   reconnecting client back to the pod already holding their session (or
   reject and force a clean reconnect if that pod is gone). This does not
   allow arbitrary pod interception of an in-progress session but does
   allow HPA to add pods for new connections and drain old pods gracefully
   before termination.
2. **Full state externalization**: move `TickStatePayload` itself into
   Redis (or another shared store) with per-player distributed locking for
   the duration of a tick's mutation. This is a full rewrite of the tick
   loop's core execution model, touches every engine that currently takes
   a `ref TickStatePayload`, and should not be attempted without a
   dedicated design pass and load testing plan.

### 4. Market lock contention - partition before abandoning transactional integrity

A prior task asked to replace the order book's `Serializable` + `FOR UPDATE`
matching with Redis ZSETs and an async write-behind pipeline. Do not do
this as literally specified (see `CURRENT_IMPLEMENTATION_STATE.md`
Section 10 for why - it reverses this codebase's anti-double-spend
hardening for a real-money-adjacent subsystem). If matching throughput
becomes a measured, real bottleneck (not a hypothetical one), the lower-risk
next step is partitioning contention by `(BaseItemId, QualityTier)` - e.g.
per-partition advisory locks or per-partition worker affinity - so unrelated
items no longer serialize against each other, while keeping every
individual match inside a real ACID transaction. Only reach for
eventual-consistency/write-behind designs after partitioning is proven
insufficient, and only with an explicit reconciliation/crash-recovery plan.

### 5. Domain namespace reorg for Engine/ and Models/ (deferred, do incrementally)

`Engine/` (71 files) and `Models/` (57 files) are flat. A full mass
relocation into domain namespaces (`FolkIdle.Server.Core`,
`.Combat`, `.Economy`, `.Social`, `.Infrastructure`,
`.Utils.Cryptography`, plus a Models split between EF entities and
DTOs/seed routines) was requested and deferred this pass as too large a
diff for the value delivered right now. If picked back up, do it file group
by file group (e.g. move the market trio first: `MarketOrderBookEngine.cs`,
`MarketEscrowEngine.cs`, `CraftingEngine.cs` into `FolkIdle.Server.Economy`),
verifying `dotnet build` and the full test suite after each group, rather
than as one mass move.

## Cleanup

### 6. Dead engine duplicates - ENTIRELY STALE, do not act on this

All three claims below were re-checked and every one is wrong. Kept only so
nobody rediscovers the entry and "fixes" something that is either gone or
load-bearing.

- `Engine/SeasonEraEngine.cs` **does not exist**. It was deleted in commit
  `39d204c`; there is no file matching `*SeasonEra*` anywhere in `server/`.
- `PlayerChronoRegistry` is **not dead code and is not an engine**. It is
  `Models.PlayerChronoRegistry`, a live EF entity: all 22 references are
  migration snapshots of the DbContext model. Removing it would need a real
  migration, not a file deletion.
- `ChronoBufferEngine.ProcessLoginHandshake` has **exactly one overload and
  exactly one caller** (`StateCheckpointManager` line ~1022). There is no
  unused second overload.

The general lesson, which is worth more than the entry: a "delete this dead
code" item is only as good as the day it was written. Re-verify before acting.

### 6b. UpgradeTool - SHIPPED, item retained for reference

Resolved. The Village screen has a TOOLS section with an Upgrade Tools
button and a line naming the current tier and its gathering speed bonus,
which was previously invisible - the bonus is applied inside
`GatheringToolEngine`'s tick threshold with nothing on screen attributing
it. Note the server's `ExecuteUpgradeToolAsync` takes only a player id:
there is a single account-wide tool tier, not a tier per tool type.
Original description follows.



`CommandType.UpgradeTool = 21` is validated and implemented server-side, and
tool tier is a substantial gathering multiplier - `GatheringToolEngine`
grants +10% through +200% speed across its ten tool tiers, and the measured
pacing model assumes tier 0. The only sender,
`WebSocketClient.SendUpgradeCommandZeroAlloc`, is reachable exclusively from
`UiCommandDispatcher.DispatchUpgradeTool`, which nothing wires up. So no
player can ever upgrade a tool.

Do NOT delete the sender - it is the wiring for a real feature, not dead
code. It needs a button, most naturally on the Village or Workshop screen
next to the other infrastructure upgrades.

`SendPingCommandZeroAlloc` is the other unreferenced sender; that one is
network diagnostics and is plausibly meant to be manual-only.

### 7. ForgeSplicingEngine BaseItemId parse - SHIPPED, item retained for reference

Resolved. The method already resolved the same definition a few lines above
for the tier cap, so the affix roll now reuses that value instead of doing a
second lookup that could never succeed. Note the file has moved to
`Domain/Economy/ForgeSplicingEngine.cs`. Original description follows.



`Engine/ForgeSplicingEngine.cs` line ~165 does
`int.TryParse(targetItem.BaseItemId, out int baseId)`, but `BaseItemId` is
always a slug string (e.g. `gilded_sabatons_boots_armor_slot_base`), never
numeric, so this always fails and `regionTier` silently defaults to 1 for
every forge-fusion affix roll regardless of the item's actual region tier.
Fix: use `ContentRegistry.TryGetItemDefinitionByBaseId(targetItem.BaseItemId, out var definition)`
(added this pass for the market fallback-price feature, see
`GAME_DESIGN_SPEC.md` Section 3.1) to get the real `RegionTier` instead.

## Content and Balance

### 8. Region 3-5 balance - SHIPPED, item retained for reference

Resolved. The curve is now measured rather than merely reachable, and
`Test_Progression_EveryRegionClearsInsideThePlayableTimeBand` fails if any
region leaves the playable band. Three compounding defects were found:

1. Item base `FlatAttackPower` reached `StatsCalculator` from nowhere, so all
   five gear tiers were identical in combat.
2. The level curve grew `1.15^level` (16.4x per region) against 3x more player
   power per region. Level 100 was ~59 days of uninterrupted combat.
3. Region bosses sat at 17-29x their own region's strongest regular.

Modelled clear time per region, using weapon base power alone and ignoring
affixes/STR/set bonuses (a floor, not an estimate): 76 / 127 / 169 / 199 / 222
minutes, ~13.2 hours total. Gathering is a steady 9-11% of each region, so the
31 node thresholds and the 103 recipe costs were measured and deliberately left
unchanged. Original description follows.

Every recipe ingredient is now obtainable and every gathering node drops
something (`Test_ContentRegistry_EveryRecipeIngredientIsObtainableFromSomeSource`
and `Test_ActivityIdBands_EveryRekeyedNodeKeptItsLootTable` both pin this).
What has NOT been done is any balance pass over the numbers: node tick
thresholds, drop weights, and the 103 recipes' material costs were authored to
be reachable, not to be paced. Nobody has played a full progression curve end
to end, so the shape of the mid-game is unmeasured.

### 9. Set bonuses collapsing four armour slots - SHIPPED, item retained for reference

Resolved, and it was worse than this entry described. `SetBonusEngine` awards
its tiers by counting how many worn pieces share a SetId, and it was always
sized for seven slots (`MaxTrackedSlots` is 8). Its caller handed it three.
So a player in a full matching set produced a count of at most 3 and **no
4-piece bonus in the game was reachable by anyone, ever** - not a fidelity
loss, a whole tier of content that could not fire. Fixed by replacing the
weapon/armour/leggings triple with `EquippedSetIds` (all seven slots, one
value type, same bundling rationale as `EquippedAffixTotals`).
`Test_SetBonusEngine_FourMatchingArmourPiecesReachTheFourPieceTier` pins it.
This also folded in item 17. Original description follows.



`EquipmentSlotEngine.ComputeEquippedTotalsAsync` returns a weapon/armour/
leggings SetId triple because that is what `SetBonusEngine.Evaluate` consumes.
With six equip slots, the four armour pieces all fold onto the single armour
set id, taking the first one found. Widening set bonuses to six slots is a
balance change rather than a refactor and was deliberately left out of the
equipment pass.

### 10. Helper/offhand slot - SHIPPED, item retained for reference

Resolved. `EquipmentSlotEngine.SlotOffhand` (index 6, `SlotCount` 7),
`CharacterRecord.EquippedOffhandId` plus migration
`20260731182136_AddCharacterOffhandSlot`, the `StateUpdatePacket` field, and the
client slot row. Note the estimate below understated it: the change touched 13
mirror sites, including `SeasonalRotationEngine`'s era wipe - missing that one
would have re-opened the cross-player equipped-id leak for offhand items.
Original description follows.

`AffixRegistry.EquipmentSlotMask` includes `Shield`, and
`AffixRegistry.ResolveSlot` matches the `_helper_offhand_` BaseId marker, so
helper items already roll slot-correct affixes. There is no seventh equip
slot, so they cannot be worn - the same shape as the helmet/gloves/boots gap
that the six-slot pass closed. Adding it is one entry in
`EquipmentSlotEngine`'s slot constants plus one column.

## Client UI Hook Points (continued)

### 11. Per-character loadouts for slots 2 and 3 - SHIPPED, item retained for reference

Resolved. The blocker was not the UI: `/api/v1/player/inventory` reported an
account-wide `IsEquipped` flag, which can say an item is worn but never by
WHICH character, so the Roster had no way to attribute gear even though it
had the data in front of it. The snapshot now carries
`EquippedByCharacterSlot` (-1 when carried) and `UiRosterPanel` renders a
"Gear (n/7): ..." line per slot. Original description follows.



The wire carries the ACTIVE character's six equipment slots only. Gear changes
on a button press rather than at 10Hz, so the other characters' loadouts are
deliberately left to `/api/v1/player/inventory` rather than costing 96 bytes a
frame. The Roster screen currently shows each character's activity and status
but not what they are wearing; wiring the REST snapshot into a per-character
equipment view is the remaining piece.

### 12. Race unlock feedback - SHIPPED, item retained for reference

Resolved. `UiRaceUnlockToast`, fed by `StateUpdatePacket.UnlockedRaceBitmask`.
Carried as a monotonic ownership mask rather than a one-shot event so the
announcement survives a reconnect and cannot fire twice; the first mask seen in
a session is a baseline, never an announcement. Original description follows.

`PlayerRaceUnlocks` is written and a male/female pair is granted on a region
boss's first kill, but nothing tells the player it happened - no toast, no
entry on the Roster or Race Mastery screens. The unlock is currently only
visible as two new characters appearing in the roster.

## Tooling

### 13. Unity CI - licence RESOLVED, release build needs one variable

`UNITY_LICENSE` is configured and the Unity jobs run. As of 2026-08-01 the
licence check passes and **both the EditMode and PlayMode suites are green** -
client-side verification is no longer manual-only.

The jobs now run under a GitHub Environment named `Unity`, so secrets and
variables must be defined there rather than at repository level.

**Still outstanding: the Android release build.** It fails because no
`FOLKIDLE_CDN_BASE_URL` variable is set. `BuildPipelineController` creates the
`Production` Addressables profile from it on first run and fails loudly when
it is absent, deliberately refusing to default it - Production content built
against a placeholder URL would ship and then fail to load, which is the exact
failure the surrounding code exists to prevent. Add
`FOLKIDLE_CDN_BASE_URL` to the `Unity` environment, set to the CDN root that
will serve the remote catalog and bundles.

Note this is the FIRST time the release build has ever been exercised - it
previously required an Addressables profile that only existed in a
developer's local settings asset, so it could never have passed on a clean
checkout. Expect further genuine failures on the first successful run past
the profile stage; nothing downstream of it has been proven yet.

### 15. No audio clips exist

The audio trigger layer is built and wired (`GameAudioDirector`,
`GameAudioEventRelay`, `UiButtonClickSfx` on every button, plus combat, loot,
crafting, level-up, race-unlock and error triggers), but
`client/Assets/Resources/Audio/` is empty, so the game is silent. This is
deliberate and safe - a missing clip resolves to null, `Play` returns
immediately, and nothing logs - and it is verified: all ten effects fire with
zero clips present and no exception. Dropping correctly named files into that
folder starts them playing with no code change and no scene rebuild. See that
folder's README for the names and their trigger sites. Nothing registers a
music track either, so `AmbientAudioEngine`'s crossfade has no bed to fade.

### 16. Test_MarketEscrow_ConcurrentListings - SHIPPED, item retained for reference

Resolved by fixing the engine rather than the test, exactly as this entry
proposed: `MarketEscrowEngine.ListItemAsync` now runs under a retrying
execution strategy built on `RetryingDbContextOptions`, with the command
result and log line hoisted out of the retried delegate into a
`ListAttemptOutcome` so a retry cannot enqueue a duplicate result. Original
description follows.



`Test_MarketEscrow_ConcurrentListings_ExactReplicaNoSerializationDrift` fires
six concurrent `Serializable` listings for one player and asserts all six
commit. Under full-suite load against the shared Postgres container, five
routinely lose the serialization race and `ListItemAsync` returns false after
catching the transient failure rather than retrying; in isolation it passes
every time. Confirmed pre-existing by stashing an unrelated working tree and
reproducing the identical failure on the untouched baseline - do not chase it
as a regression. The real fix is to wrap `MarketEscrowEngine.ListItemAsync` in
a retrying execution strategy the way the equip path already is (commit
`7a95764`), rather than weakening the test.

### 17. Set bonuses and the offhand slot - SHIPPED, folded into item 9

Resolved together with item 9: `EquippedSetIds` carries all seven slots, so
the offhand now contributes its set id alongside its base stats and affixes.

### 18. Client server address is now configurable - SHIPPED, new item for the record

Twenty-five classes each declared their own
`ServerBaseUrl = "http://localhost:8080"` and **nothing anywhere ever assigned
a different value to any of them**. Only `UiLoginWindow`'s copy affected
authentication and the WebSocket handshake, so a build could authenticate
against a real server and then have all twenty-two HTTP caches - inventory,
market, guild roster, mailbox, leaderboard, codex - silently query localhost
and come back empty. In practice the client only ever worked on the machine
running the server, which made every non-shipped item above untestable
anywhere else.

Now one `ClientServerConfig.BaseUrl`, resolved from `FOLKIDLE_SERVER_URL`,
then a saved preference, then the localhost default, with `UiLoginWindow` as
the sole writer.

### 19. 4-piece set tier - FULLY SHIPPED

All five 4-piece effects are now consumed by the live combat tick.

The fifth, `CcImmunityActive`, was replaced rather than implemented. It could
never fire: this game models no player-facing crowd control - Vulnerable,
Chilled and Burning are all applied BY the player TO the monster - so there
was nothing to be immune to, and building a CC system to justify one set
bonus would have been the tail wagging the dog.

It is now `DamageCapActive`: any single incoming hit is capped at 20 percent
of effective max HP. Same tank/mitigation archetype, and it answers the
failure mode this game actually has. Region bosses sit at roughly 2.5x the
attack power of their region's regular monsters, and the auto-eat larder can
only respond BETWEEN hits, never during one - so a single large hit is
unsurvivable in a way that the same total damage spread over several hits is
not. At 20 percent a wearer always survives at least five consecutive
maximum hits from full, which is exactly the window auto-eat needs.

Applied after armour and block so it is a true ceiling rather than another
mitigation term, and before the HP subtraction so the set's own thorns
reflects the CAPPED figure - the set cannot convert its defence into extra
offence. `Test_SetBonus_DamageCapLimitsASingleHitToAShareOfMaxHp` pins the
arithmetic, not merely the flag. Verified the progression pacing band is
unchanged. Original description follows.



Resolved for four of the five effects, all now consumed by the live combat
tick: `FireDamageMultiplierPct` and `BurnApplicationActive` in the outgoing
damage step, `ThornsReflectionActive` in the incoming one, and
`CooldownReductionActive` at the skill-cast site. Burn is a deterministic
fraction of the hit that applied it rather than a timed DoT - this combat
loop has no per-target effect timers, and adding a scheduler for one effect
would be a far larger change than the effect is worth.

**`SetCcImmunityActive` remains deliberately unconsumed.** This game models
no player-facing crowd control at all: the only status effects that exist
(Vulnerable, Chilled, and the new Burning) are applied BY the player TO the
monster, so there is nothing to be immune to. Implementing it would mean
inventing a CC system, which is a design decision rather than a wiring fix.
Either add player-facing CC and connect it, or give that slot in the Eternal
Dreadnought 4-piece an effect that does something. Original description
follows.



`SetBonusEngine` produces five 4-piece effects and **not one is consumed by
anything**: `ThornsReflectionActive`, `CooldownReductionActive`,
`BurnApplicationActive`, `CcImmunityActive` and `FireDamageMultiplierPct`
are copied onto `CombatStats` by `StatsCalculator` (lines ~274-277) and
read by zero call sites in the entire server.

This was harmless while the 4-piece tier was unreachable. **Item 9 made it
reachable**, so a player can now assemble four matching pieces, be told
they have a set bonus, and receive only the 2-piece flat stat. Both
authored sets are affected: Chiming Steel's 4-piece is Fire damage + Burn
(both inert) and Eternal Dreadnought's is Thorns + CC immunity + cooldown
reduction (all three inert).

Either implement them in the combat tick or stop advertising them. Do not
leave a tier that visibly qualifies and silently pays nothing - that is
worse than not having it.

### 20. Luck and Constitution bonuses - SHIPPED, item retained for reference

Resolved. `ForgeSuccessPct` is now added to the fusion roll in
`ForgeSplicingEngine`, clamped at 95 percent so enough Luck can improve the
odds without turning the forge into a guaranteed upgrade and removing the
tier sink. `OutOfCombatHpRegen` is applied by an idle-only regen tick, gated
on `ActiveActivityId == 0` on purpose: regenerating mid-fight would undercut
the auto-eat larder, which is the intended sustain mechanic and the thing
every halt reason is built around. Original description follows.



`StatsCalculator` documents Luck as granting "+0.05% Forge Success" and
Constitution as granting "+0.1 Out-of-Combat HP Regen/sec", computes both
into `ForgeSuccessPct` and `OutOfCombatHpRegen`, and **nothing anywhere
reads either field**. The forge's success roll does not consult
`ForgeSuccessPct`, and no regen tick exists.

So a player investing in Luck for forge safety, or Constitution for
regeneration, gets nothing for it. Same class of defect as item 19 and as
the item-base-power bug: the value is computed correctly and thrown away.

### 21. Broadcast dirty-checking - SHIPPED, but NOT as this entry proposed

Resolved - and the approach suggested below would have been a real bug.

This entry proposed gating on `TickStatePayload.IsDirty` and clearing it
after dispatch. `IsDirty` is owned by `StateCheckpointManager`, which uses
it to decide whether to persist to Postgres/Redis and resets it when it
does. Consuming it in the broadcast would have silently skipped saves -
trading data loss for bandwidth.

Instead each packet is compared against the last one actually sent to that
player, excluding `TicksSinceLastFlush` (which increments every tick, so
including it would make every packet differ and the check would save
nothing). Cache entries are dropped through `RemoveActivePlayer`, the
existing single choke point for session cleanup.

Verified live: an idle session receives no packets at all, while a session
in combat receives one per tick.
`Test_Broadcast_SuppressesIdenticalPacketsButStillKeepalives` pins both
halves, including the 10-tick keepalive - which is the half that cannot be
observed from the client and would starve interpolation if it silently
stopped firing. Original description follows.



`SimulationEngine`'s broadcast loop iterates all of `_activePlayers` and
calls `SendToPlayer` unconditionally - there is no check against
`TickStatePayload.IsDirty`, even though that flag exists, is maintained
throughout the tick, and is exactly the signal needed.

Cost: 695 bytes x 10 Hz = **~7 KB/s per connected player, whether or not
anything changed**. About 55 Mbps sustained at 1,000 concurrent players and
556 Mbps at 10,000 - for a game where an idle player's state is identical
frame to frame.

This is the single largest optimisation available. The obvious shape is to
send on dirty, plus a forced keepalive every N ticks so the client's
interpolation and save-trust indicator never starve. Note the client
interpolates between two snapshots (`VisualSyncProxy`), so the keepalive
interval has to stay short enough not to make motion stutter - measure
before picking it.

### 22. Hot-table indexes - SHIPPED, item retained for reference

Resolved by migration `AddHotTableCompositeIndexes`. Verified against a real
database that the planner now uses `IX_CommodityRecords_PlayerId_ItemId`
with BOTH columns as the index condition for the gold lookup, rather than
scanning the whole `ItemId` index. The pre-existing single-column indexes
were kept: they still serve the market's cross-player searches, which
genuinely do lead with the item. Original description follows.



`FolkIdleDbContext` adds exactly three indexes for this family, and each is
on the low-selectivity column rather than the one every query filters by:

| Table | Indexed on | Actually queried by |
|---|---|---|
| `CommodityRecords` | `ItemId` | `PlayerId` + `ItemId` |
| `EquipmentInstances` | `BaseItemId` | `PlayerId` |
| `MarketOrderRecords` | `BaseItemId` | `BaseItemId` + `QualityTier` + `Status` |
| `CharacterRecords` | (nothing) | `PlayerId` |

`CommodityRecords` is the worst case: the index is on `ItemId`, and
`ItemId = "gold"` matches **one row per player in the game**. Reading a
single player's gold balance - which happens on every login, every kill
reward and every purchase - scans that entire index. `CharacterRecords` has
no secondary index at all and is read on every login, equip and inventory
snapshot.

Fix: composite `(PlayerId, ItemId)` on `CommodityRecords`, `(PlayerId)` on
`EquipmentInstances` and `CharacterRecords`, and
`(BaseItemId, QualityTier, Status)` on `MarketOrderRecords`. Cheap, one
migration, no behaviour change.

Note this only affects tables using a conventional `Id` primary key. The
many tables with a composite `(PlayerId, X)` key - codex entries, race
masteries, region completions, village infrastructure, quests - are already
covered by their primary key index.

### 23. EvictVillager - SHIPPED, item retained for reference

Resolved, and the real blocker was not the missing button. The client was
never told WHICH village slots are occupied - the wire carries a population
count and nothing else - so there was no way to name a target even with a
button present. The player statistics snapshot now carries the villager
slots, and the Village screen renders a roster with a per-villager Evict
that sends the resident's real `SlotIndex` rather than its row position
(slots go sparse after an eviction, so sending the row would evict the wrong
resident). Original description follows.



`CommandType.EvictVillager` is validated and implemented server-side and
has no client reference outside the dead `UiCommandDispatcher`. Same shape
as item 6b (`UpgradeTool`), smaller stakes. Do not delete the sender.

### 24. OfflineStateEngine - SHIPPED (deleted), with one correction

Deleted. But the entry below was not quite right, and the correction is the
useful part: it had zero PRODUCTION references, not zero references. One
integration test instantiated it directly. The first sweep missed that
because it was scoped to `server/FolkIdle.Server/` and did not include the
test project.

Deleting the test along with the engine would have silently dropped the only
guard on a rule that is still live: backpack capacity is
`SimulationEngine.DefaultBackpackCapacity` plus the Human vault mastery
bonus, which `StateCheckpointManager` uses for real and which had no direct
test of its own. The test was therefore retargeted at the live formula
rather than deleted -
`Test_RaceMastery_BackpackCapacityUsesHumanVaultBonusNotAHardcodedValue`.

Reinforces item 6's lesson from the other direction: verify the scope of a
"no references" claim, not just its result. Original description follows.



Zero references anywhere, including `Program.cs` - unlike the phantom
entries in item 6, this one was verified to exist and to be unreferenced.
`OfflineSimulationEngine` is the live offline path. Safe to delete after a
final check.

### 14. Play Mode harness needs a seeded fixture account - SHIPPED, item retained for reference

Resolved. `--seed-dev` provisions a repeatable account (three characters, all
seven equip slots filled, Town Hall 5, materials, gold) and is double-guarded:
the flag alone is not enough, `FOLKIDLE_ALLOW_DEV_SEED=1` must also be set,
because unlike the other operator flags this one writes a known password. See
`DevFixtureSeeder`. Original description follows.



Verifying multi-character, equipment and progression behaviour in Play Mode
currently requires hand-seeding the database (Town Hall level, roster,
equipment) with a throwaway console app. A committed, idempotent dev-seed
entry point - alongside `--migrate` and `--lift-quarantine` - would make the
audit repeatable instead of improvised. Note it must stay clearly
non-production, guarded the way `--lift-quarantine` is.

## Audit Findings, 2026-08-01

Logged from a full sweep across server, tests and client. Grouped because
they share a cause: the wire and the command surface both grew faster than
the UI that was meant to consume them.

### 25. Thirty-two VisualSyncProxy properties have no reader

The client mirrors 32 wire values into `VisualSyncProxy` properties that
nothing in `client/Assets/Scripts/` reads. Most are harmless mirroring, but
several are live server features with no player-facing surface at all. The
two worth doing first:

- **`VisualInventorySpaceRemaining` / `VisualInventoryCapacity`.** The
  backpack "13/20" readout. `InventoryCapacity` was added to the wire
  specifically so this could exist - see the inventory census work - and the
  display was never built. A player has no way to see how full their
  backpack is until loot starts being silently discarded.
- **`VisualGatheringProgress` / `VisualProgressTicks`.** There is no
  gathering progress indicator anywhere in the client. In an idle game whose
  gathering loop is 9-11 percent of total playtime, the player watches
  nothing happen.

Also unread, lower priority: `VisualMentorCount` (the Academy XP bonus,
previously fixed for being "invisible client-side" and still not shown),
`VisualSlot1/2/3AgePhase` and `VisualChildMaturationMs` (character aging and
breeding maturation), `VisualMaxMana`, `VisualGlobalEventId`, and the three
village population fields.

Not every one of the 32 needs UI - some are genuinely internal. The point of
the entry is that nobody has ever gone through the list and decided.

### 26. TotalItemsCraftedCount is never assigned - SHIPPED, and the audit was wrong about it

This entry proposed "assign it or delete it and reclaim four bytes." Deleting
it would have been a silent regression: `UiTutorialController` reads
`VisualTotalItemsCraftedCount` and detects a completed craft purely from that
value rising. The field was not unused - it had a consumer that could never
fire. The removal compiled cleanly on the first attempt and was only caught
by grepping for readers before trusting the audit.

Shipped as the assign branch. `TickStatePayload.LifetimeItemsCrafted`
hydrates at login from `PlayerRecords."TotalItemsCrafted"`, the tick thread
increments it as `CraftingCompletionQueue` drains, and the packet clamps it
into its uint.

Deliberately NOT written back by `StateCheckpointManager`, unlike
`LifetimeDeaths` directly above it in the payload. `CraftingEngine` persists
the column inside the same transaction as the item grant, making it the
single author; a checkpoint flushing an absolute snapshot on top would
clobber any craft committed between hydration and flush.

Lesson worth keeping: "no server code writes it" and "nothing reads it" are
different claims. This audit checked the first and assumed the second.

### 27. Five commands remain unreachable from any UI

Implemented and validated server-side with no client path:
`ConsumeChronoCore`, `SubmitShardAttack`, `RegisterWorldBossDamage`,
`InitiateNodeMigration`, `PingNetworkDiagnostics`.

Two are real player features. `ConsumeChronoCore` is **not** covered by
`UiChronoBankPanel`, which sends `ActivateChronoBoost` and
`ConsumeTimeWarpCore` - different commands. `SubmitShardAttack` is mentioned
only in a comment in `UiGuildWarPanel`. The last two are plausibly
ops/diagnostics and may be fine to retire formally rather than wire.

When checking this yourself: `SendWorldBossAttackCommandZeroAlloc` looks
unreachable to grep and is NOT - it is wired through
`UnityEventTools.AddPersistentListener` in `MainSceneBuilder`, which no text
search can see. Always check the builder before believing a sender is dead.

### 28. CombatStats.SetCooldownReductionActive is redundant - SHIPPED (removed)

The cooldown-reduction effect reads its flag straight off
`SetBonusEngine.Evaluate(...)` at the skill-cast site, so the mirrored
`CombatStats` property has no consumer. The effect works; the property is
dead weight that invites someone to "fix" it by wiring a second path.
Delete the property or switch the cast site to read it - one or the other,
not both.

### 29. AssignMentor carries a slot index in the LimitPrice field

`CommandType.AssignMentor` reads its mentor slot index out of
`cmd.LimitPrice`, a market price field. It works, and it is not urgent - but
it is the same shape as the numeric-id-as-identity bugs that have bitten
this codebase repeatedly. Give it a named field if that packet is touched
for any other reason.

### 30. Stale TODO in the AssignMentor command branch - SHIPPED (deleted)

`SimulationEngine.cs` around line 1872 carries a TODO asking whether a
validator check is needed. `ClientCommandValidator.ValidateMentorshipAssignment`
is called on the very next line. One line to delete. Noted only because it
is the single TODO marker in the entire codebase and reads as a gap when it
is not.

### 31. Character stat rows render bare numbers with no labels - SHIPPED

`UiCharacterStatsPanel` writes only the integer into each row's char buffer -
`WriteIntToBuffer(_strBuffer, 0, str)` with no "STR: " prefix - so the
top-left HUD shows eight unlabelled values reading `0 / 0 / 0 / 0 / 0 / 0 /
0.0% / 0`. The placeholder text passed by the scene builder ("STR: 0") is
overwritten on the first refresh.

Confirmed in a Play Mode screenshot. Pre-existing, unrelated to the activity
status work that sits directly below it in the same panel - and invisible to
any structural check, since every row exists and is correctly wired.

Fix is the same shape as `UiActivityStatusPanel.RefreshBackpack`: write the
label into the buffer before the number.

### 32. Art history is still 472 MB of plain git blobs

`.gitattributes` now routes `*.png` and the other art formats through LFS,
but forward-only. The 127 PNGs already committed - 472 MB across three
commits (`a859802`, `885d87f`, `5d7ee3b`) - remain ordinary blobs, so every
clone still pays for them.

Migrating them is `git lfs migrate import --include="*.png" --everything`,
which rewrites 76 commits and requires a force-push. That part is mechanical.
The reason it is deferred is quota, not difficulty:

- GitHub Free allows 1 GB LFS storage and 1 GB/month LFS bandwidth.
- Migrating puts roughly 472 MB into storage, plus 124 MB of art currently
  untracked on disk, for about 596 MB - already 60 percent of the storage
  allowance with no room for future revisions of the same files.
- `unity_client.yml` checks out with `lfs: true` in TWO jobs. One CI run
  would therefore pull about 1.19 GB and exhaust the entire monthly
  bandwidth allowance on its own.
- LFS overage blocks pushes, not just fetches. The failure mode is the CI
  that was unblocked in `6af382f` breaking again, plus an inability to push
  until the next billing cycle or a paid data pack.

So this is a billing decision before it is an engineering one. Three viable
routes:

1. Buy a data pack (50 GB storage + 50 GB bandwidth). Makes the migration
   safe as specified and is the least invasive to the workflow.
2. Migrate, but drop `lfs: true` from CI and have the Unity jobs build
   against placeholder art. Free, but the build stops covering the real
   asset pipeline, which is exactly what the Android build failure was about.
3. Move art out of git entirely and serve it from the CDN already configured
   via `FOLKIDLE_CDN_BASE_URL`, keeping only import settings in the repo.
   Best long-term, largest change, and it interacts with how the client
   loads sprites today.

Until one is chosen, the forward-only `.gitattributes` is the correct state:
it stops the growth without spending quota.

## Audit Findings, 2026-08-01 (second pass)

### 33. Monster milli-HP overflowed int - SHIPPED, and it was a self-inflicted regression

`CurrentMonsterHp` held milli-HP in an `int`, capping monster HP at
2,147,483. The pacing rebalance set region bosses to
3500/14000/82000/440000/**3000000** without checking that ceiling, so
Malakor wrapped to -1,294,967,296, satisfied the `CurrentMonsterHp <= 0`
death check on spawn, and paid a full kill reward every tick: 6,000,000 XP
and 1,500,000 gold per second from ordinary progression content.

41 of 115 monsters were affected. The mirror defect on the damage side made
the four strongest monsters deal exactly 1 HP per hit.

Fixed by widening to `long` and making the endgame scaling cast saturate.
The scaling fix matters independently of the data: the multiplier compounds
at 1.25 per tier without bound, so wrapping was guaranteed eventually.

The lesson is not "check for overflow." It is that a balance change and a
representation limit lived in two files that nobody cross-checked, and
neither the test suite nor a playtest could reach the region-5 boss to
notice. The guard that now prevents recurrence is the type system - the
`int` revert fails compilation in 10 places - not a test.

### 34. Gathering mastery was never persisted - SHIPPED

Woodcutting/mining mastery was earned by three code paths, consumed for
gathering yield, and carried on the wire, but had no database column, no
hydration, and no UI. Every logout reset both professions to zero, and
nothing on screen could reveal it. Now has columns, hydration, write-back,
proxy mirrors for the levels, and `UiGatheringMasteryPanel`.

### 35. Corrections to the first audit pass

Three findings from the earlier report did not survive verification. Logged
because the wrong methods are worth remembering:

- **"155 dead buttons"** - false. Buttons are wired by serialized field
  reference and runtime `AddListener`, not `AddPersistentListener` (6 vs 56
  files). Cross-checking every button against BOTH mechanisms gives **0
  unwired of 190**. A persistent-listener scan alone is meaningless here.
- **"Command rejections are never surfaced"** - false. `VisualLastCommandResultCode`
  has no reader by design; `VisualSyncProxy` documents that UI must subscribe
  to `OnCommandResultReceived`, which `UiCommandResultToast` does correctly.
  An unread property is not automatically an unwired feature.
- **"UiChatWindow leaks an event subscription"** - false.
  `HandleRowPrefabLoaded` fires exactly once and pools rows for the window's
  lifetime, so the subscription never accumulates.

Also corrected: `AccumulatedWood/Stone/Iron` are sub-1.0 fractional carries,
so their absence from login hydration is by design, not lost state.

Standing methodological note: for this codebase, "X has no reference" is only
a finding once it has been checked against every wiring mechanism the
codebase actually uses. Three of the four false positives above came from
checking exactly one.

### 36. Remaining known gaps

- 27 `VisualSyncProxy` members still have no reader. `VisualMiningXp`/
  `VisualWoodcuttingXp` are now consumed; the rest need triage into "wire a
  UI" or "delete", individually rather than as a batch.
- 8 scene texts still overflow their rect. All come from creators other than
  `CreateHelpText`, which now auto-sizes.
- The art history migration to LFS remains open - see item 32.

### 27b. Unreachable-command triage - RESOLVED, and it surfaced a live server stall

Worked through the five commands in item 27 plus `ConsumeConsumableAsset`.
The triage mattered less than what it uncovered.

**Live defect found: `RegisterGuildDefense` blocked the tick thread.**
`SimulationEngine` ran `RegisterGuildDefenseAsync(...).GetAwaiter().GetResult()`
inline in the 10 Hz loop - a Serializable transaction taking two `FOR UPDATE`
row locks, executed synchronously, for every player. `UiGuildWarPanel` sends
it from a button, so any player could stall the entire simulation for as long
as those locks took, and blocking the tick thread while EF holds locks is a
deadlock shape as well as a latency one. Converted to `SafeDispatchAsync`.

**`SubmitShardAttack` (50) has the same shape and is NOT fixed.** It writes
its result back into `currentPayload`, so it needs the notification-queue
pattern rather than a straight `SafeDispatchAsync`. It is unreachable, which
is the only reason it has never stalled production. The call site now carries
a DO-NOT-WIRE warning. Restructuring it belongs with item 3.

**`RegisterWorldBossDamage` (19) - RETIRED.** A second entry point into the
same `WorldBossEngine.QueueAttack` that `AttackWorldBoss` already reaches,
but with weaker validation: it took the damage figure straight from
`cmd.TargetId` and merely clamped it, where `AttackWorldBoss` validates the
boss instance id, that the event is live, and that the boss is not dead. No
client path sent it. Removed the handler, `WorldBossEngine.RegisterDamage`,
`ValidateWorldBossRegistration`, and the client sender.

**`ConsumeChronoCore` (24) - cannot be wired; it has no content.** The
handler consumes a `CommodityRecords` row and grants 4 hours of banked chrono
time, but no Chrono Core item exists in the 379-entry catalogue, so every
send would fail the `core == null` check. This is a content gap, not a wiring
gap. The dispatcher method is retained with that explanation.

**`InitiateNodeMigration` (44) and `PingNetworkDiagnostics` (52) - client
halves removed.** Migration is server-orchestrated (item 3); the ping handler
echoes a token into `StateUpdatePacket.NetworkDiagnosticsToken` that no client
code reads, so the round trip measured nothing. Server handlers retained for
ops use. Fully retiring 52 would additionally reclaim 4 wire bytes and remove
an unconsumed field - worth doing next time the packet is touched.

**`ConsumeConsumableAsset` (45) was never unreachable.** The earlier audit
called it "a landmine, not a live outage" on the strength of
`DispatchConsumeConsumableAsset` having no builder binding. That was wrong:
`UiCombatLocationPanel` sends opcode 45 directly from `UseFoodButton` and
`UsePotionButton`. Combined with the broken SQL in that handler, **every food
or potion use force-disconnected the player**. Both are now fixed, but the
severity call was wrong for the same reason item 35 documents - one wiring
mechanism checked out of several.

## Affix Rarity, Reroll and Social Layer, 2026-08-01

### 37. Affix rarity system - SHIPPED

A second rarity axis, deliberately smaller than the GDD's 14 item tiers.
Items keep those tiers and keep deciding affix COUNT (GDD 5.2's 1/2/3/4/5,
cap 5, unchanged); affixes gained their own Common..Legendary scale deciding
MAGNITUDE at `floor(base * region * 1.6^(rarity-1))`.

Region keeps the growth term it always had, so progression through the five
regions still drives raw power on its own. Legendary is 6.55x Common. Rolled
values vary +/-20% around that centre, deliberately narrower than one rarity
step so a lucky Common can never beat an unlucky Uncommon - rarity stays
strictly dominant over luck, which is what keeps the Diamond upgrade
worth buying. A test asserts that ordering directly.

Affix count is NOT redefined in AffixRegistry. `RarityTier.GetAffixCount`
already implements GDD 5.2 and every drop path calls it.

Payload keys became `id`, `id@rarity`, `id#stack@rarity`. Both
`AffixRegistry.StripStackSuffix` and `ClientAffixRegistry.StripStackSuffix`
strip the marker; a key either side failed to strip would resolve to no
definition and contribute silently nothing.

### 38. Reroll economy and auto-reroll - SHIPPED

Three operations, two currencies. Value and stat rerolls cost GOLD, escalating
1.35x per consecutive attempt and saturating at a documented ceiling; only a
rarity upgrade costs Diamonds. Auto-reroll burns attempts in bulk, so pricing
it in premium currency would have made the headline convenience feature a
pay-to-win treadmill - and gold needed an endgame sink.

Auto-reroll checks reachability BEFORE spending. Targeting a shield-only
affix on a sword, or asking a value reroll to raise rarity, are rejected up
front rather than discovered by burning the budget. Rarity is a floor, not an
equality, so "stop at Epic" is satisfied by a Legendary. The logic is a pure
evaluator in `AutoRerollPlanner` - no database, no async - so it is testable
without Testcontainers.

Operation and stop condition travel as NAMED packet fields (352 -> 359),
deliberately not smuggled through `LimitPrice` - see item 29.

### 39. Announcements, congratulate button, generated audio - SHIPPED

Epic and above announce to global chat on channel type 3, at the same
threshold `UiRarityPalette` uses for glow so the two cannot disagree.
Enqueued only AFTER the transaction commits and cleared on rollback: the
queue drains on another thread, and nothing can retract a chat line.

**Superseded 2026-10-02** (owner decisions): rerolls are NOT announced at all
(the `RerollAnnouncementPolicy` of the same morning was deleted, manual and
auto-reroll alike); a drop is announced from Mythic up
(`CombatLootEngine.AnnounceableRarityTier = RarityTier.Mythic`, tier 8 of 14,
not Epic); boss first clears and season placements keep announcing. Every
announcement's wording lives in `AnnouncementText` as one compact line with no
"Congratulations!"; the old drop sentence could overrun the 128-byte chat
buffer.

The congratulate button sends through the ordinary chat path, inheriting the
server's rate limiting, mute and profanity handling. A dedicated command
would have bypassed all three.

All ten SFX are synthesised from code by `ProceduralSfxGenerator` -
oscillators, filtered noise and ADSR into 16-bit PCM. **Item 15 is closed.**
216 KB total, deterministically seeded so regeneration is byte-identical.
These are placeholders, not authored audio.

### 40. Still open after this work

- **Legendary voice line.** Not possible from here - the synthesiser produces
  tones and noise, not speech. Needs a recording or an external TTS.
- **Font restyle.** TMP needs a font asset built from a TTF/OTF. Sizes,
  weights and colour can be restyled against a supplied face; choosing or
  authoring the typeface cannot be done from code.
- **`ConsumeChronoCore` still has no item** - see item 27b. Unchanged.
- **LFS history migration** - item 32. The audio is the first content actually
  routed through LFS (206 KB), which validates the `.gitattributes` but does
  not change the quota maths for the 472 MB of art history.

### 41. Targeted sweep: dropped deltas and split currency stores, 2026-08-01

Run after three bugs of the same family turned up in a row. Two invariants
were swept exhaustively rather than subsystem by subsystem.

**Invariant 1 - a notification dropped on the tick thread must not destroy
value.** All 33 queue drains in `SimulationEngine` were classified. The
distinguishing property is SNAPSHOT versus DELTA:

- A notification carrying a snapshot (`LegacyStoreUpdate` new balance,
  `BillingSync` balance, `InfrastructureUpdate` building levels) is SAFE to
  drop. The database already holds the value and login re-hydrates it; only a
  live display refresh is lost.
- A notification carrying a delta is NOT safe. The producer has already
  committed the cost, so dropping it destroys what the player paid for.

Only three delta-carrying fields exist in the entire registry:
`MarketMatchNotification.GoldDelta` (fixed - see the market commit),
`ChronoAccelerationNotification.SecondsToAdd` (fixed here), and
`DamageDelta` (guild raid, idempotent - the raid boss row is authoritative).

`MailClaimRequestQueue` deserves note as the correct pattern already: if the
payload is gone the drain does nothing, so `CommitMailClaimAsync` never runs
and the mail simply stays unclaimed. Do-nothing equals no-loss by
construction, rather than by a rescue path.

`CraftingCompletionQueue` drops one quest-progress increment if the player
logs out mid-craft. The item itself is committed by `CraftingEngine`, so this
is a lost counter tick, not lost value. Left alone deliberately - a rescue
path would cost more complexity than the defect.

**Invariant 2 - every currency has exactly one authoritative store.**

- Gold: `CommodityRecords["gold"]` in all ten engines that touch it, with
  `TickStatePayload.CurrentGold` as an in-memory mirror flushed as a DELTA.
  The checkpoint never writes it back as a snapshot, which is what makes a
  direct database credit safe. No split.
- Diamonds: `PlayerRecords."PremiumDiamonds"` only. Was split; fixed.
- Legacy shards: `PlayerLegacyLedger.LegacyShardBalance` only, and the
  checkpoint only READS it (summing ledgers), so there is no snapshot
  write-back to clobber. No split.

**The generalisation worth keeping:** gold is delta-persisted and diamonds
are snapshot-persisted, and that difference decides whether an off-thread
credit is safe or gets silently refunded by the next checkpoint. Anyone
adding a currency should decide which of the two it is before writing the
first spend path.

## Live Play Mode session, 2026-08-01

Ran against the dev fixture (`--seed-dev`, player 1) with Postgres and Redis
in Docker and a real WebSocket session. Everything below was measured against
the database, not inferred.

### 42. Verified working end to end

- **Diamond rarity upgrade.** Uncommon -> Rare -> Epic -> Legendary, costing
  17, 57 and 196 Diamonds - matching `5 * 3.4^(rarity-1)` exactly. This is the
  path that was impossible before the store fix, and the balance survived a
  relog (client read 5186 after reconnect, matching the row).
- **Gold value reroll.** Cost 902 on a tier-3 item, matching
  `250 * 1.9^(tier-1)`. Diamonds unchanged, proving the currency split holds.
  Rarity preserved, magnitude moved 177 -> 151, inside the +/-20% band.
- **Legendary announcement.** Reached the client as
  `1|5|crit_dmg_pct|177` with `IsAnnouncement = true` on channel 3.

### 43. ChatEngine subscribes to Redis once at boot and never retries

Found by accident: the server was started before Redis, and chat was
completely dead - zero messages delivered, no error anywhere. Starting Redis
afterwards did not help. Only restarting the server fixed it, after which the
identical test delivered immediately.

`InitializeAsync` checks `redis == null || !redis.IsConnected` and returns
early, skipping all three channel subscriptions. There is no reconnect
handler and no retry, so a server that boots while Redis is unavailable has
permanently dead global, guild and whisper chat for the lifetime of the
process.

This is a realistic production failure, not a lab artefact: container start
order is not guaranteed, and Redis restarting under a running server produces
the same silent outcome. Same shape as the guild war bug - a condition
observed once and assumed to hold forever.

Fix direction: subscribe on the multiplexer's `ConnectionRestored` event as
well as at boot, and make the subscribe path idempotent (it already is for
the dispatch worker).

### 44. Chat rows are Addressables-only, so chat renders nothing in the Editor

`UiChatWindow.RowPrefabAddressableKey = "UiChatMessageRow"` resolves through
`AssetManager.LoadAsync`. Without built Addressables content the load fails
silently, `_rows` stays entirely null, and the window shows nothing even
while messages arrive correctly (verified: `_totalMessagesAccepted` reached 2
with zero rows instantiated).

So chat is untestable in Play Mode without an Addressables build, and if a
player build ever ships without that content, chat is invisible with no error.
Worth either bundling the row prefab as a direct reference like every other
pooled row in the project, or failing loudly when the key does not resolve.

### 45. The dev fixture seeds gear with empty affix payloads

All four seeded `EquipmentInstances` carry `AffixPayload = '{}'`, so the
reroll and affix UI cannot be exercised from the fixture at all - this
session had to write a payload in by hand. `DevFixtureSeeder` should roll a
real affix set through `AffixRegistry.RollAffixes`, exactly as a drop would,
so the fixture exercises the same path players do.

### 46. World Boss audit, 2026-08-01

Audited because it combines the two categories this codebase repeatedly gets
wrong: currency (rewards) and timers (respawn). Most of it holds up.

**Verified correct:**

- Reward delivery goes through the mailbox, whose claim path is already
  safe-by-construction: if the payload is gone the claim never commits and
  the mail is simply still there next login.
- No duplicate reward distribution. `ProcessDefeatedBossAsync` has an
  interlocked re-entry guard, takes the snapshot row `FOR UPDATE`, re-checks
  `CurrentHp > 0`, and on completion sets `EventState = 2` so the scheduler's
  `IsEventActive` check stops re-firing it. HP is reset to `BaseHp` in the
  same transaction, so the next window starts a fresh boss.
- The lifecycle is a recurring date-window poll (1st-7th, 15th-22nd UTC), not
  a one-shot equality check, so downtime spanning a boundary self-heals on the
  next tick. This is NOT the guild war bug shape.
- The 3-attempt cap reads `PlayerWorldBossAttempts` inside the transaction, so
  it cannot be bypassed by relogging - unlike the payload mirror, which is
  display only.

**Fixed: a full mailbox silently destroyed the whole reward.**
`existingMail.Count >= 50` did a bare `continue`, so a player who fought the
boss and placed in any bracket received nothing - no tokens, no gold, no log,
no telemetry, nothing visible to them or to ops. Now logged and streamed as a
telemetry event.

**Open design question, deliberately not decided here:** should an earned,
non-repeatable reward bypass the 50-item mailbox cap, or be held and
delivered when space frees up? Force-inserting would quietly break an
invariant that exists for a reason, and holding needs a retry store. Both are
design calls rather than bug fixes, which is why this pass only made the loss
visible.

**Not covered:** live end-to-end verification of a full kill. The event window
is date-gated (day 1-7 or 15-22 UTC) and today falls outside it, so exercising
a real defeat requires either clock manipulation or forcing the snapshot's
EventState - neither of which tests the scheduler that would run in
production. Static audit plus the reward-path reasoning above is what this
pass could honestly establish.

### 47. Leaderboard audit, 2026-08-01

**Fixed: every entry was named "Player".** The global leaderboard hardcoded
`DisplayName = "Player"` for all fifty rows, making it impossible to tell
anyone apart - while `PlayerRecords."Username"` sat on the very record already
loaded into the lookup dictionary two lines above. Now uses the real username,
falling back to `Player #id` because the column is nullable for accounts
created before it existed. The guild leaderboard was already correct
(`g.Name`), and the `"LocalRank"` string is a deliberate offline-fallback
placeholder, not a defect.

**Paging is correct.** `skip`/`take` are validated, the Redis call is
`SortedSetRangeByRankWithScoresAsync(key, skip, skip + take - 1, Descending)`,
and rank is `skip + i + 1` derived from the Redis index rather than the
filtered list - so a player id present in Redis but missing from Postgres
(deleted account, drift) shortens the page without corrupting the ranks below
it.

**Not a cold-start gap.** `SyncLeaderboardsAsync` runs BEFORE the 5-minute
delay, so a freshly booted server populates immediately. I initially misread
the loop order and recorded the opposite; corrected here.

### 48. Anti-cheat quarantined the dev account during a normal headless session

The live leaderboard test returned nothing, and the cause was that player 1
had `IsQuarantined` and `Quarantine_Active` both true - the leaderboard query
excludes quarantined accounts. `DevFixtureSeeder` explicitly sets both false,
so this happened AT RUNTIME during the session.

Source is the integrity-challenge path: `ConsecutiveChallengeMisses >=
AntiCheatTelemetryEngine.ConsecutiveChallengeMissLimit` sets both flags and
calls `RequestShadowBan`. The client DOES answer challenges
(`WebSocketClient.cs:269` responds on packet receipt), so this is not simply
an unimplemented responder.

That leaves two possibilities, and this pass could not distinguish them:

1. The verification hash disagrees between client and server, in which case
   every real player accumulates misses and is eventually shadow-banned.
2. The responses are correct but too slow under some conditions, in which case
   a laggy or backgrounded client is punished for its connection.

Either would be severe: quarantine silently removes a player from
leaderboards, and `RequestShadowBan` is not something a player can see or
appeal. This echoes the earlier anti-cheat finding about irreversible
penalties needing a reversal path - `--lift-quarantine <playerId>` exists and
was used to restore the fixture, but nothing surfaces that a player needs it.

Highest-priority item to investigate next: compare the client's hash
computation against the server's verifier directly, with a single challenge
round-trip logged on both sides.

### 48b. Anti-cheat challenge race - ROOT-CAUSED AND FIXED

Item 48 left two possibilities open. It was neither a hash mismatch nor slow
responses: `ComputeChallengeHash` and `XorShift32` are byte-identical on both
sides. The inputs disagreed.

The client hashes the epoch it saw in the broadcast. The server validated
against `payload.LogicEpochCounter` as it stood when the ANSWER arrived. That
counter advances on every successful checkpoint flush - and ordinary play
flushes constantly, including an explicit flush on every reroll command. So
any flush landing between broadcast and reply turned a correct answer into a
recorded miss, and enough misses meant quarantine plus `RequestShadowBan`,
invisible to the player and with no appeal.

Latency made it strictly worse, so the players most likely to be banned were
the ones with the worst connections - and the most active, since activity is
what drives flushes.

Fixed by pinning `ActiveChallengeIssuedEpoch` when the challenge is issued and
validating against that, so the answer is judged against the state the client
was actually shown.

Verified live: a session driving repeated rerolls advanced the epoch 18 times
- the exact condition that previously banned the account - and the account
stayed clean with zero challenge rejections. The same activity pattern
quarantined it before the fix.

A regression test asserts the hash genuinely depends on the epoch, which is
why pinning is required rather than optional.

### 49. Remaining subsystems: multitasking, friendlist, guild discovery, 2026-08-01

**Multitasking - audited clean.** The concern was resource duplication or
state lockout across concurrent character slots. `ProcessMultiSlotTick` swaps
a slot into the active register, runs `ProcessSubTick`, and swaps back - a
symmetric pair, so the register is always restored. Account-wide work
(`ProcessAccountTick`) runs once per tick OUTSIDE the slot loop, so it cannot
be applied three times. Slots 2 and 3 are skipped unless a real character
occupies them, with slot 0 deliberately exempt so injected virtual players
still run. Per-slot gold and loot accrue into account-wide fields, which is
the intended behaviour of multitasking rather than duplication.

One latent fragility worth noting rather than fixing: if `ProcessSubTick`
ever threw, the second swap would not run and the register would keep the
wrong slot's data while the payload believed it held slot 0. A try/finally
around the pair would make the restore unconditional. Not urgent - an
exception on the tick thread is already catastrophic - but it is a cheap
guarantee.

**Guild discovery - does not exist.** This is a feature gap, not a bug, and
the spec's "search functionality for players/guilds" has no implementation on
either side. The server exposes create, join, roster and the three
application endpoints; there is no guild list, browse or search endpoint
anywhere. Joining is BY EXACT NAME, so a player who has not been told a
guild's precise name has no way to find one at all. The application/approval
half is complete and works; only discovery is missing.

Smallest useful addition would be a paged `/api/v1/guilds/list` with an
optional name filter, mirroring the leaderboard's skip/take shape which is
already proven correct.

**Friendlist - only partially audited.** `/api/v1/friends/list` exists and
name resolution goes through the shared `HandlePlayerNames` path rather than
a second implementation, which is the right shape. Add/remove/invite flows
and online-status accuracy were NOT verified in this pass - recorded as
uncovered rather than claimed, since context ran out before they could be
exercised live.


### 49b. Item 49 follow-ups - SHIPPED

- **Slot register hardened.** The swap-back around `ProcessSubTick` is now in
  a `finally`, so an exception cannot leave the active register holding one
  slot's character while every later reader assumes slot 0. The corruption
  would have outlived the exception and been blamed on something else.
- **Dev fixture rolls real affixes.** Was a literal `{}` on every seeded item,
  so the reroll, affix and rarity UI could not be exercised without
  hand-writing a payload into the database first - which is exactly what the
  2026-08-01 live session had to do. Now goes through
  `AffixRegistry.RollAffixes` like a real drop. Verified: the fixture produced
  `attack_speed_pct@1` on a weapon, `crit_chance_pct@2` on a helmet and
  `flat_hp@3` on a chest - slot-legal, with per-affix rarities.
- **Guild discovery now exists.** `GET /api/v1/guilds/list` with `skip`/`take`
  and an optional case-insensitive `name` filter, ordered by active members.
  Paging deliberately mirrors the leaderboard's shape rather than inventing a
  second convention. Returns enough per guild - members, tier, MMR, tax, join
  type, minimum level - to decide whether to apply without a second
  round-trip. Verified live: 401 unauthenticated, and a genuinely unmatched
  path still 400s, so the route is real rather than a catch-all.

**Still open from item 49:** the client has no UI for the new endpoint yet -
this pass added the capability, not the screen. And the friendlist
add/remove/invite and online-status flows remain unaudited.

**Noted while testing, not a product bug:** deleting `EquipmentInstances` rows
leaves `characters.Equipped*Id` pointing at them, and the fixture's
"already equipped" guard then refuses to re-seed. Only reachable by editing
the database by hand, but worth knowing before the next fixture reset.

### 50. Friendlist audit, 2026-08-02

**Verified correct.** `RelationshipEngine.AddFriendAsync` validates properly
before touching anything: rejects self-friending and non-positive ids, checks
the target actually exists, and takes the existing relationship row `FOR
UPDATE` inside a Serializable transaction. Its raw SQL quotes identifiers
correctly. The command handlers dispatch through `SafeDispatchAsync` with no
tick-thread blocking. Validation living in the engine rather than the handler
is the right split - the handler cannot reach the database.

**Fixed: the friend list carried no online status at all.**
`FriendEntryResponse` returned PlayerId, Username, Level and IsBlocked, so the
list could not answer the one question a friend list exists to answer - who is
around right now. Neither the server DTO nor the client cache had the field.
Added on both sides, sourced from the live connection table rather than a
persisted column, since a stored flag goes stale the instant a process dies
without a clean logout and would then claim someone is online forever.

**Known limitation, deliberately not papered over:** the online answer is
POD-LOCAL. It reads this pod's own WebSocket table, so a friend connected to a
different pod reads as offline. That is correct for the single-pod deployment
this runs as today. A multi-pod answer needs a Redis presence key, and
inventing one inline would have created a second source of truth about who is
online - the exact class of split this codebase has already been bitten by
twice (diamonds, gold).

**Still not exercised live.** Add, remove, block and the online flag itself
were audited by reading, not by running two accounts against each other. The
mechanics are simple and the validation is visibly correct, but "looks right"
and "works" have diverged three times in this project within two days, so this
is recorded as unverified rather than passed.

### 51. Achievement rewards were silently refunded for online players, 2026-08-02

Same shape as the reroll diamond bug from 2026-08-01, found by looking for it
deliberately rather than by accident.

`AchievementEngine` credits `PlayerRecords."PremiumDiamonds"` and stops there.
For an ONLINE player the live payload owns `PremiumCurrency`, and
`StateCheckpointManager` writes it back with plain assignment
(`player.PremiumDiamonds = state.PremiumCurrency`), so the next flush
overwrote the reward with the payload's stale balance. The diamonds simply
disappeared.

Offline players were unaffected, since no payload existed to overwrite them -
which is precisely what made this hard to notice, and why the earlier session
saw an achievement grant survive while a different one would not have.

Fixed by enqueuing `BillingSyncNotification`, the same hand-off the reroll fix
uses: the tick thread is the only thread allowed to touch the payload.

**Checked and NOT affected:** `DailyLoginRewardEngine` grants at
`/api/v1/auth/login` and `/api/v1/auth/register`, both of which run before the
session payload is hydrated - so hydration reads the already-updated column.
Verified rather than assumed.

**Unresolved:** `StateCheckpointManager.EvaluateAndAwardTierAsync` also does
`player.PremiumDiamonds += diamondsAwarded`. It runs inside the checkpoint
itself and is a static method with no payload reference, so whether its award
survives the next flush depends on ordering this pass could not trace safely.
Recorded as open rather than guessed at. It is the last known instance of this
pattern.

### 52. Registration needs the backend running - not a bug

The user could not register from a self-launched Unity session. Cause: no
backend. The client alone cannot register; it needs Postgres, and the server
process listening on 8080. Verified working once started - POST
/api/v1/auth/register returned 200 with a JWT.

To play locally:
1. `docker start folk-idle-db folk-idle-redis` (Redis is optional but chat and
   leaderboards need it - and the server must start AFTER Redis, or see item
   43, now fixed by the retry loop).
2. `FOLKIDLE_DB_CONN="Host=localhost;Database=folkidle_dev;Username=postgres;Password=postgres" dotnet run --project server/FolkIdle.Server/FolkIdle.Server.csproj`
3. Then enter Play Mode.

Worth considering a startup check in the client that says "cannot reach
server" plainly, since the current failure gives no indication that the
backend is simply absent.

### 53. Combat audit, 2026-08-02

**CRITICAL, FIXED: attack speed bonuses made the player attack SLOWER.**

Both attack timers used `(tickAccumulator * 100) % intervalMs == 0`, which
only fires when elapsed time lands EXACTLY on the interval. Any interval that
is not a divisor of a multiple of the 100ms tick therefore fired at the least
common multiple instead:

| bonus | intended | actual  | effect      |
|-------|----------|---------|-------------|
| 0%    | 1500ms   | 1500ms  | correct     |
| 5%    | 1425ms   | 5700ms  | 4x slower   |
| 10%   | 1350ms   | 2700ms  | 2x slower   |
| 20%   | 1200ms   | 1200ms  | correct     |
| 33%   | 1004ms   | 25100ms | 25x slower  |

Only bonuses landing on a multiple of 100 worked. `attack_speed_pct` is one of
the twelve rerollable affixes, so players were spending gold and diamonds to
make their character worse - and the same fault applied to any monster whose
authored `AttackIntervalMs` was not a multiple of 100.

Replaced with a boundary-crossing test (`HasCrossedInterval`): an attack is due
when elapsed/interval increases across the tick. Exact for any interval and
needs no extra payload state.

**Combat is NOT turn-based alternating.** Player and monster run independent
cadences off the same tick clock, which is the right model for an idle game -
attack speed only means something if the two sides are not locked in
lockstep - but it is worth stating plainly since the request assumed
alternation.

**Already working, verified:** session loot appears under the monster with
rarity in square brackets exactly as requested (`Iron Ore x3`,
`Doomblade [Legendary]`), skipping tier-0 materials. Inventory
(`UiInventoryPanel`), the village bank vault (`UiBankVaultWindow`,
`UiBankDepositCandidateRow`) and `WithdrawFromBank` all exist.

**Missing: per-monster drop preview.** Selecting a monster does not show what
it drops or the chance. The data cannot reach the client today: loot tables
are a hardcoded `_lootEntries` array inside the server's `ContentRegistry`,
and while monsters carry a `LootTableId` client-side, no loot table file ships
in StreamingAssets. Needs either a `/api/v1/monsters/{id}/loot` endpoint or a
generated `loot_tables.json` alongside the other content files. The endpoint is
probably better - drop rates are balance data and should not be a client asset
that can drift from the server's table.

**Not verified this pass:** that the bank vault round-trip actually works end
to end - deposit from inventory, then market or equip straight from the vault.
The screens and the command exist; the flow was not exercised.

### 54. Monster drop preview endpoint - SHIPPED (server half)

`GET /api/v1/monsters/loot?monsterId=N` returns what a monster can drop and
the REAL per-kill probability of each entry.

An endpoint rather than a shipped content file, deliberately: drop rates are
balance data, and as a client asset they would drift from the server table and
show players odds the server does not honour. For the same reason the rates
are read from `CombatLootEngine`'s own constants, which were made public
rather than copied - a second set of numbers in the API layer is exactly the
split that has produced three currency bugs this week.

ChancePct is the true probability, combining the 35% material roll with the
entry's share of its table's weight. Raw weights would be meaningless to a
player without the total. Equipment is reported separately because it does not
come from the weighted table at all - it rolls flat per-slot chances (melee
0.5%, ranged 0.4%, magic 0.4%, helper 0.33%), so omitting it would have
claimed monsters drop no gear.

Verified live against Malakor: `mat_demon_heart` at 35% (single-entry table,
so the full material share) plus the four equipment lines. Invalid ids 400.

**Client UI still to build.** The data is reachable; nothing consumes it yet.
The natural home is the monster selection list in `UiCombatLocationPanel`,
shown on select.

**Flaky test noted:** `Test_BreedingPair_GrantedRacePairCanBreedAndSameSexIsRefused`
failed once in a full run and passed both in isolation and on the next full
run. Unrelated to this change. Worth watching - an intermittently failing test
erodes trust in the suite faster than a consistently failing one.
