# FolkIdle - retention and player experience (2026-12, phase 2)

Deliverable C. It covers:

- onboarding;
- the activation funnel and what can actually be measured;
- motivation at every time scale;
- retention proposals.

Evidence labels as in F: **Code**, **Prod** (read-only production queries,
2026-12-09), **Bots**, **Doc**, **Judgement**. Gameplay proposals G1-G10 are
in A, and technical proposals T1-T10 are in B.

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

**What this means for this document.** Section 2 (the funnel) and
section 2.3 (where players may abandon) are read as **activation** evidence
about the first experience, not as evidence that the game cannot keep
players. Section 5's proposals are product hypotheses until closed testing
gives a sample. R1 (push) is deferred to the stage before or after the
public release. R4 (telemetry) belongs to the preparation of closed
testing, apart from the test-account flag, which keeps today's data clean
and costs under a day.

---

## 1. Summary

1. **What is known about why players leave is anecdote, not data.**
   *(Project stage: there is no acquisition yet, so "leaving" here means
   the first-experience behaviour of the few people who opened the game. It
   is an activation signal, not a retention result.)*
   - The funnel cohort has 16 accounts. 2 are the veterans, whose
     registration was baselined, 3 are named newcomers and 10 are guests
     (Prod).
   - 66 of the 82 accounts that ever registered have been deleted, so their
     path is gone.
2. **The one clear signal is a cliff at the first kill.**
   - 9 of the 10 guest accounts in the cohort never killed a monster. One
     of those 9 is the deploy smoke test's reused guest; the other 8 cannot
     be told apart from real visitors.
   - All 3 named newcomers killed something; none reached level 5.
3. **The strongest retention levers are not content:**
   - a first minute that plays itself (A, G1);
   - not stopping when away (phase 1 D2, R8);
   - a reason to come back that arrives on the phone (R1);
   - a return screen that rewards the return (R2).
4. **The strongest long-term lever is identity** (A, G7): the dynasty.
   Phase 3 (G section 4) adds production evidence: the lineage is the
   veterans' most played long-term system, and the account that stopped
   playing did so after its 20th rebirth, five days after it maxed the
   bloodline ceiling. Target experiences per phase are in G section 6.
5. **Measure before tuning.** Proposal R4 makes the funnel trustworthy, and
   adds session and return telemetry. Without it, every later change is
   unmeasurable at this population size.

---

## 2. The activation funnel - what the data says and does not say

### 2.1 What is recorded

`FunnelRecorder` (Code) writes one row per player per step, once, to
`player_funnel_events`. `docs/ops/funnel.sql` reads it. The steps are:

| # | Step | Writer (Code) |
|---|---|---|
| 1 | registered | `AuthenticationEngine` |
| 2 | first_kill | `SimulationEngine.CombatTick` |
| 3 | first_equip | `EquipmentSlotEngine` |
| 4 | first_craft | `CraftingEngine` |
| 5 | onboarding_done | the tutorial completion fact |
| 6 | region1_boss | the combat tick |
| 7-9 | level 5, 10, 20 | `ProgressionEngine` |
| 10 | joined_guild | `GuildManagementEngine` |
| 11 | returned_d1 | a login 1+ day after registration |
| 12 | returned_d7 | a login 7+ days after registration |

**Not recorded:**

- **Sessions.** There is no start, end or length.
- **Platform.** Web or Android, and the referrer.
- **The first fight's result.** A death, a win, or a flee.
- **Screen views and taps.**
- **Push, mail and gift opens.**
- **Accounts marked as tests.** Only the username prefix `exercise` and the
  name `dev` exclude an account. The smoke guest and `--fresh-guest` runs
  are not excluded.

### 2.2 The cohort, read-only, 2026-12-09

| Group | Accounts | Furthest step | D1 | D7 |
|---|---:|---|---:|---:|
| Veterans (baselined, level 115 and 123) | 2 | joined_guild | 2 | 2 |
| Named newcomers | 3 | first_kill, first_equip, onboarding_done | 0 | 1 (level 4) |
| Guests, October | 1 | first_equip | 0 | 0 |
| Guests, November | 10 | registered (9), first_equip (1) | 1 | 1 |

*Prod.* The single November guest with D1 and D7 at step 1 is almost
certainly the smoke test's reused guest (`SMOKE_DEVICE_ID`). It signs in
after every deploy and never fights (Code: `smoke-screens.mjs`).

**What may be concluded:**

- Of 11 non-veteran guests, 9 never fought. If even half of those were real
  visitors, the first minute loses them.
- This is the same place phase 1's recordings and the 2026-11-13 review
  found the loss.
- The 3 named newcomers fought, and none reached level 5.

**What may not be concluded:**

- Any rate. D1, D7 and D30 retention cannot be measured meaningfully:
  - the cohort is tiny;
  - test accounts are in it;
  - 66 of 82 registrants have been deleted, along with their history.
- The funnel's own rule (in `funnel.sql`) needs at least 30 registrations
  before the first-kill decision is reopened. The cohort is far below
  that.

### 2.3 Where players may abandon, by hypothesis

The order is by confidence. All of these are hypotheses until R4 is in
place. *Project stage:* items 1-3 are first-experience (activation) risks
and are acted on now; items 4-5 concern three veterans and are progression
and endgame findings, not retention measurements.

1. **Before the first kill.** The larder chore. Three screens. Death after
   "Skip tutorial". "Cannot be turned into an account later" on the guest
   button (A 2.1).
2. **Minutes 2-10.** Nothing levels up. The first level-up comes at about
   minute 5 at the earliest.
3. **The first night.** An empty larder, or a death, stops the character.
   There is no push to say so. Every casual and idle bot starved on its
   first nights until #470 (Bots).
4. **Day 4-7.** The Renown wall, and a rebirth that takes everything for
   3%.
5. **20 rebirths.** The goals run out. One of the two 20-rebirth accounts
   has not logged in for 17 days (Prod).

---

## 3. Motivation, category by category

For each category: what exists, what is weak, and what to do.

### 3.1 Immediate - the next 30 seconds

- **Exists.**
  - Floating damage, hit sparks and a portrait shake.
  - The count-up wallet.
  - The rich advisor list.
- **Weak.**
  - No hero on screen.
  - No staged level-up.
  - A fight can start lethal.
- **Do.**
  - The Combat scene (A U1).
  - A first fight that plays itself (A G1).
  - A staged level-up and notable drop (A U5).

### 3.2 Short-term - the next 5-15 minutes

- **Exists.**
  - Levels every few minutes after minute 10.
  - The Forge from level 5.
  - Quest-line steps.
  - "Closest goal".
- **Weak.**
  - The quest card is locked below level 5 (D5).
  - Three daily checklists compete for the same minutes.
- **Do.**
  - The Next card (A U2).
  - Near-miss bars, "2 kills to level 23", on Home (phase 1 idea 6).

### 3.3 Daily - why come back tomorrow

- **Exists.**
  - 6 daily missions from a pool of 22.
  - The login gift.
  - The free Delve run.
  - Chronicle XP.
  - The 12 h offline cap.
- **Weak.**
  - Every daily reason is a checklist the game hands out. None comes from
    the player's household.
  - Nothing reaches the player outside the game. There is no push, and
    e-mail reaches 7 of 22 accounts (Prod).
- **Do.**
  - Push for real events (R1).
  - One daily card that mixes a household event with three mission picks
    (R3).
  - A return screen (R2).

### 3.4 Weekly

- **Exists.**
  - The world boss week with its Sunday payout.
  - The Delve and Nav ladders.
  - The bloodline week board.
  - The weekly deepest Deep floor.
- **Weak.** Every week is the same week.
- **Do.** The weekly Omen (R5): one rotating folklore modifier.

### 3.5 Long-term - hundreds of hours

- **Exists.**
  - Rebirth (Renown 3-13%, unlimited).
  - Ancestral Boons.
  - Ascension.
  - Nav circles.
  - The Shrine.
  - 48 deeds and 28 titles.
- **Weak.**
  - These are multipliers, not experiences (A 2.5).
  - Rebirth past 10 adds 0-1% power.
- **Do.**
  - The dynasty (A G7).
  - Long-horizon goals (A G10).

### 3.6 Social

- **Exists.**
  - Guild, market, chat, friends and leaderboards.
  - With three people, most of them are empty.
- **Weak.** Every social system in the game needs other people to be
  online.
- **Do.**
  - Asynchronous kinship: visits, gifts, a shared world boss bar (A
    section 8).
  - Hide crowd-bound screens below a threshold (R6).

### 3.7 Collection

- **Exists.**
  - The Codex.
  - 293 cosmetics, frames and titles.
  - Pets.
  - Races.
  - Set pieces.
- **Weak.** There are no silhouettes and no "?" slots. The player cannot see
  what is left.
- **Do.** Collection grids with silhouettes for the Codex, pets, frames and
  races (R7).

### 3.8 Identity and ownership

- **Exists.**
  - A household that ages and breeds.
  - Six races.
  - The painted village with drag-to-arrange and decor.
  - The Hall of Ancestors.
  - Life records.
- **Weak.**
  - All of it is spread over five screens.
  - Rebirth erases instead of honours.
- **Do.**
  - The dynasty (G7): the family tree, epitaphs and heirlooms.
  - Share cards for the village and the tree.

**What is not proposed, on purpose:**

- paid timers;
- energy systems;
- loss-aversion streak punishments;
- fake scarcity;
- streak resets that remove earned rewards;
- push that nags without a real event.

They raise short-term numbers and cost trust. With three loyal players,
trust is the asset.

---

## 4. What to measure

| Metric | Definition | What it reveals | Decisions it informs | Needs |
|---|---|---|---|---|
| First-combat success | Share of registrations with a first kill within 10 min and no death | Whether the first minute works | G1, U1 | Exists partly; add the first-fight outcome |
| Time to first level-up | Median minutes from registration to level 2 | Opening pace | G1 opening multiplier | Add level 2 as a step |
| Time to first upgrade | Median minutes to the first equip that raises the power score | Whether drops matter early | G2 | Add the power delta to first_equip |
| Tutorial completion | onboarding_done / registered | Coach clarity | Coach steps | Exists |
| First-day progression | Level at 24 h | Day-1 pacing against the bots | Balance | Derive from level steps |
| D1 / D7 / D30 return | Login on day 1-2 / 7-8 / 30-31 after registration | Retention | Everything | D1 and D7 exist; add D30 and fix the definitions |
| Session frequency and length | Sessions a day, median length | Check-in rhythm | Offline cap, push | **Add session start and end** (R4) |
| Progress per active hour | Levels or power per online hour | Whether active play matters | Active and idle balance | Derive from sessions and levels |
| Return after offline | Share of offline windows that end within 2 h of the cap | Whether the 12 h cap pulls players back | Cap length, push | Sessions plus the offline window |
| Death stops | Deaths that end a character's activity while away | Lost idle time | D2 / R8 | Add an event |
| System unlock conversion | Share who use a system within 24 h of its unlock | Which systems land | Unlock order | Screen views (R4) |
| Event participation | Share of active accounts that earn event currency | Event pull | Event design | Exists in the event ledger |
| Guild participation | joined_guild / level 10 | Social pull | Section 8 of A | Exists |
| Drop-off by stage | The last step before 14 days of absence | Where they leave | Roadmap priority | Derive |

**Do not mistake playtime for satisfaction.** A longer session after an
energy timer is worse, not better. The primary health metric is:

> **D7 return with at least three sessions in the week.**

Read it with the first-kill rate and the death-stop count beside it.

---

## 5. Retention proposals

Same 14-point form as A section 11.

### R1 - Push notifications for real events only

*Deferred (owner, 2026-12-09):* push does not solve the fact that people do
not know the game. It moves to the stage before or after the public
release, depending on closed testing. The specification below is kept for
then.

1. **Current.** Push is not configured in production: there is no Firebase
   project and no `google-services.json` (TASK_BOARD C5). Registering push
   without Firebase crashes Android (memory note "push needs Firebase").
2. **Problem.** Nothing reaches a player outside the game.
3. **Why it hurts.** Every return mechanic depends on memory: missions,
   expeditions, the 12 h cap, the world boss.
4. **Solution.**
   - Configure FCM.
   - Send at most 2 notifications a day, only for events the player opted
     into:
     - an expedition is home;
     - a character stopped (death, an empty larder);
     - the offline cap was reached;
     - the world boss was revealed;
     - a child came of age.
5. **Player-facing behaviour.**
   - Opt in per event in Settings, all off by default except "a character
     stopped".
   - Each message names the household: "Mila the Vila finished her
     expedition."
6. **Client.**
   - The Capacitor push plugin, registered only when the Firebase config
     exists.
   - Settings toggles.
7. **Server.**
   - The push route exists (memory: phase B added it).
   - Add event triggers in the engines named, plus a per-account daily
     cap.
8. **Data.** Preference flags. Additive.
9. **Economy and balance.** None.
10. **Dependencies.**
    - The owner's Firebase project (outward-facing, so the owner's step).
    - B T4 for delivery monitoring.
11. **Complexity.** M.
12. **Expected impact.** High. It is the only out-of-game return channel
    for Android.
13. **Success measure.**
    - Notification-to-session conversion.
    - D7 return for push-enabled accounts against others.
14. **Test.**
    - Unit: the triggers and the cap.
    - A device test on the release APK, on a real phone.

### R2 - The return screen

1. **Current.** The offline catch-up applies silently. A death sets the
   character idle without a summary.
2. **Problem.** Coming back is not rewarding, and a stop is not explained.
3. **Why it hurts.** The moment of return is the idle genre's signature
   pleasure.
4. **Solution.** On a login after at least 30 min away, show one card:
   - time away, and levels, gold and XP gained;
   - the single best notable drop (G2);
   - household events: a child born, an elder, an expedition;
   - any stop, with its reason and a one-tap fix: "Larder empty: refill
     from chest".
5. **Player-facing behaviour.** A full-width card with big numbers and one
   highlight. "Continue" closes it.
6. **Client.** A new component, built on the existing `ChestOpening` and
   count-up pieces.
7. **Server.** The offline result is already computed. Return it as a
   summary payload on login, as a REST response, not a packet.
8. **Data.** None; it is transient.
9. **Economy and balance.** None.
10. **Dependencies.** T1 (generated REST types), preferred.
11. **Complexity.** S to M.
12. **Expected impact.** High. Every return becomes a reward moment.
13. **Success measure.**
    - The share of returns that issue a command within 60 s.
    - The time to the first command.
14. **Test.**
    - Unit: the summary is built from an offline result.
    - `exercise.mjs`: sign in after a simulated away window and see the
      card. Lockstep time can drive it.

### R3 - One daily card instead of four checklists

1. **Current.** Daily missions, the login gift, the free Delve run and
   Chronicle XP each have their own place.
2. **Problem.** Four checklists, all handed out by the game.
3. **Why it hurts.** It feels like chores, and it fragments attention.
4. **Solution.** A "Day in the valley" card on Home holds:
   - the login gift, claimed on open;
   - three missions picked from the existing six. The other three stay
     available but are not shown first;
   - one household event of the day;
   - the free Delve run.

   Chronicle XP accrues in the background and is shown as a bar only.
5. **Player-facing behaviour.** One card. Done in 5-15 minutes. Completion
   shows a seal stamp.
6. **Client.** The card, and the existing mission data.
7. **Server.** Mostly none. Optionally a "household event of the day"
   chooser.
8. **Data.** None.
9. **Economy and balance.** Rewards unchanged.
10. **Dependencies.** U2 (Home).
11. **Complexity.** S.
12. **Expected impact.** Medium.
13. **Success measure.** Daily card completion rate, and session count a
    day.
14. **Test.** Component tests; `exercise.mjs` claims through the card.

### R4 - Trustworthy telemetry

1. **Current.**
   - 12 funnel steps.
   - Test accounts mixed in.
   - No sessions, platform or screen views.
   - 66 of 82 registrants deleted along with their history.
2. **Problem.** No decision in this document can be measured afterwards.
3. **Why it hurts.** At this population size, every player's path matters.
4. **Solution.**
   - **(a) Flag test accounts.**
     - An `IsTest` column, set for the smoke `SMOKE_DEVICE_ID`, for
       `--fresh-guest` runs (send a header), for `exercise*` and for `dev`.
     - `funnel.sql` excludes it.
   - **(b) Sessions.**
     - Record a start on the WebSocket handshake and an end on disconnect.
       This is one row per session, with the platform (web or Android) and
       the client version.
   - **(c) New steps:** level 2, the first fight's outcome (died or won),
     the first notable drop, the first rebirth, a death stop.
   - **(d) Keep the funnel rows when a guest is purged.** Anonymise them:
     detach them from the account but keep step and time. This is
     GDPR-compatible, because no personal data remains.
   - **(e) Screen views**, sampled, as one row per screen per session. Use
     this to measure unlock conversion.
5. **Player-facing behaviour.** None. Add a privacy-policy line about
   anonymous play statistics.
6. **Client.** A platform field in the handshake; the test header on the
   smoke runs; screen-view batching.
7. **Server.** `FunnelRecorder` steps, a sessions table, the purge change.
8. **Data.**
   - New tables: `player_sessions` and `screen_views`.
   - Add the `IsTest` column.
   - Additive migrations.
9. **Economy and balance.** None.
10. **Dependencies.** The owner's approval of the privacy text. The purge
    change touches GDPR deletion, so it needs a careful review.
11. **Complexity.** M.
12. **Expected impact.** Enabling. Without it, impact cannot be shown.
13. **Success measure.** A weekly funnel report with test accounts excluded
    and a session histogram.
14. **Test.**
    - Unit: each step's writer appears exactly once
      (`FunnelRecorder`'s one-writer rule is already tested).
    - Purge tests: anonymised rows remain with no personal fields.

### R5 - The weekly Omen

1. **Current.** Every week is the same week.
2. **Problem.** No variety in the long middle of the game.
3. **Why it hurts.** Weekly structures exist, but nothing changes inside
   them.
4. **Solution.**
   - Each Monday a folklore Omen is announced. Examples:
     - "The Rusalki are restless": Vila characters +20% damage, river
       monsters Evasive.
     - "Perun's week": world boss shield wheel favours lightning.
     - "Dziady": double Hall carry-over this week.
   - Six to eight Omens, rotating.
   - Each doubles one side loop's signature output (A, G6) or favours one
     race.
5. **Player-facing behaviour.** A banner on Home and a line on each
   affected card.
6. **Client.** The banner and the badges.
7. **Server.**
   - A weekly rotation, like the world boss's.
   - Modifiers applied where the loop's rewards are computed.
8. **Data.** A schedule. Additive.
9. **Economy and balance.** Bounded by design: one loop at a time, ×2 at
   most.
10. **Dependencies.** G6. G3 for trait-based Omens.
11. **Complexity.** M.
12. **Expected impact.** Medium-high for weeks 2+.
13. **Success measure.** Participation in the favoured loop against its
    baseline.
14. **Test.** A rotation unit test, and each modifier's unit test.

### R6 - Hide crowd-bound screens until the crowd exists

1. **Current.** The market, guild, friends and chat are visible from level
   10 and empty.
2. **Problem.** An empty social screen reads as a dead game.
3. **Why it hurts.** It tells a new player that nobody plays.
4. **Solution.**
   - Show these screens only when at least N active accounts exist. The
     server reports the count; for example, 10 active in 7 days for the
     market.
   - Until then, show the asynchronous valley features from A section 8,
     when they exist.
   - The world boss already works for one player.
5. **Player-facing behaviour.** Fewer tiles. Nothing broken-looking.
6. **Client.** The unlock rules in `unlocks.ts`.
7. **Server.** An active-account count in the game data response.
8. **Data.** None.
9. **Economy and balance.** None.
10. **Dependencies.** None.
11. **Complexity.** XS to S.
12. **Expected impact.** Medium for first impressions.
13. **Success measure.** Not directly measurable at this size. It removes
    a visible defect.
14. **Test.** Unit tests on the unlock rules.

### R7 - Collections with silhouettes

1. **Current.** The Codex lists rows. Pets, frames and races have no "what
   is left" view.
2. **Problem.** Collectors cannot see the gaps.
3. **Why it hurts.** Missing slots are the strongest collection pull, and
   they are invisible.
4. **Solution.** One Collections page with four grids: monsters (with
   legacy wanderers later), races, pets, frames and titles. Each entry is a
   silhouette until it is found, with a hint ("Region 3 boss").
5. **Player-facing behaviour.** "23 of 31 monsters", and "one race left: beat
   the Frost Titan".
6. **Client.** The page. The existing art is reused, darkened for
   silhouettes.
7. **Server.** Counts exist. A REST view to list them.
8. **Data.** None.
9. **Economy and balance.** None.
10. **Dependencies.** None.
11. **Complexity.** S to M.
12. **Expected impact.** Medium, mostly for veterans.
13. **Success measure.** Visits to the Collections page, and completion
    deltas.
14. **Test.** A component test; a REST unit test.

### R8 - Away time never stops

*The owner-deferred phase-1 item D2, specified here so the decision after
tonight's run is quick. Not implemented.*

1. **Current.** A death sets the character idle unless order 2, "step down
   on death", is enabled.
2. **Problem.** "Your character stood still for 8 hours" is the worst
   return.
3. **Why it hurts.** It lands on beginners, who have no orders.
4. **Solution.**
   - Default "step down on death" to on for new accounts.
   - Show what happened in the return screen (R2).
5. **Player-facing behaviour.** After a death the character fights one
   monster lower and the return card says so.
6. **Client.** Return-card copy.
7. **Server.** The registration default for automation rule 2. It is
   already built and parity-tested (`AutomationRuleParityTests`).
8. **Data.** None. Existing accounts are not migrated unless the owner
   wants it.
9. **Economy and balance.** More away kills for new accounts.
10. **Dependencies.** The owner's decision after run `vw`.
11. **Complexity.** XS.
12. **Expected impact.** High for first nights.
13. **Success measure.** The death-stop count (R4c), and first-week levels
    of new accounts.
14. **Test.** A unit test for the registration default; an offline parity
    test.

---

## 6. Order of work for retention

*Project stage (owner, 2026-12-09): this order is superseded by D's
roadmap by release stage. Now: G1 + R8 (activation), R2 and the daily card
as product quality, R6 as a small first-impression fix. Closed-testing
preparation: R4 (b-e). Before or after public release: R1. The phase-2 and
phase-3 orders are kept below for the record.*

*Phase 3 (2026-12-09): steps 1 and 2 below disagreed with D, which put
G1 + R8 first. They are now one release: R4(a) and the funnel steps "first
fight started" and "first death" ship together with G1 + R8, and the rest of
R4 (b-e) follows. G section 7 splits every proposal into what comes from
real data, what is a hypothesis, what must be instrumented first, and what
can be tested by experiment. The phase-2 order is kept below for the
record.*

1. **R4: telemetry.** Measure first. Without it, nothing below can be
   judged.
2. **G1 + R8.** The first minute and away time. These wait for the owner's
   decision after run `vw`.
3. **R2: the return screen.**
4. **R1: push.** It needs the owner's Firebase project.
5. **R3 + U2: the daily card and Home.**
6. **R6.** Hide empty social screens.
7. **R7 and R5.** Collections, then Omens.
8. **G7, the dynasty.** It is the long-term identity work, and it runs in
   parallel with the above.
