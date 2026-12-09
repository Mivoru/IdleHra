# FolkIdle master improvement roadmap (2026-12)

Deliverable D. It orders every proposal from the phase-2 audit. The
proposals are specified in full elsewhere:

| Ids | Topic | Document |
|---|---|---|
| G1-G10 | Gameplay | `FULL_GAME_DESIGN_ANALYSIS_2026_12.md` (A) section 11 |
| U1-U5 | UX | A section 9 |
| R1-R8 | Retention | `RETENTION_AND_PLAYER_EXPERIENCE_2026_12.md` (C) |
| T1-T10 | Technical | `TECHNICAL_ARCHITECTURE_AUDIT_2026_12.md` (B) |
| G11, G12, T11 | Phase 3 additions | `LINEAGE_IDENTITY_BUILDS_AND_GAPS_2026_12.md` (G) section 8 |
| D1-D11 | Phase 1 | `FULL_GAME_AUDIT_2026_12_09.md` |

**Working rules that apply** (the owner's CLAUDE.md):

- A balance, economy, onboarding, naming or outward-facing decision needs
  the owner's yes, with a measurement behind it, before code.
- Those items are marked **Owner**.
- D1 and D2 (G1 and R8 here) are explicitly waiting for the overnight run
  `vw` and a separate decision.

**Effort scale.**

| Size | Meaning |
|---|---|
| XS | Under a day |
| S | 1-2 days |
| M | 3-10 days |
| L | 2-4 weeks |
| XL | More than a month |

**Confidence** is confidence in the diagnosis, not in the fix.

**Phase 3 re-check (2026-12-09).** The order was re-checked against impact,
technical risk and dependencies (G section 8). The changes are marked
*phase 3* in the tables below; the phase-2 rows are kept as they were, so
the history of the decision stays readable. In short:

- R4(a) and two funnel steps ship **in the same release** as G1 + R8,
  because G1's effect is otherwise unmeasurable. This also resolves the
  phase-2 disagreement between C section 6 (R4 first) and this document
  (G1 + R8 first).
- The long-term direction is **owner decision 0**, before P1 UX work.
- G7's design spec moves to P1; G5 is rescoped to situational presets.
- New: T11 (mentorship cleanup), G11 (race as a build axis), G12 (rebirth
  as the handover).

---

## Roadmap by release stage (owner, 2026-12-09) - the current order

> **Development First.** FolkIdle is deliberately in development and
> polish: no marketing, no public acquisition, no Google Play release yet.
> The goal of this stage is a game worth presenting publicly, not more
> players. So:
>
> - **Acquisition** is not a goal yet; a low player count follows from no
>   distribution and is not evidence against the game.
> - **Activation** (the first experience of anyone who opens the game) is a
>   goal now.
> - **Retention** is not measurable yet; retention claims are product
>   hypotheses until closed testing.
> - **Social systems** are judged on readiness; no large social build to
>   fill empty screens.
> - **Push** moves to the stage before or after the public release.
>
> This section supersedes the P0-P3 ordering below. The P0-P3 tables, the
> phase-3 re-check and the top-10 list are kept unchanged as the history of
> the decision.

**The owner's priority decisions (2026-12-09):**

| Recommendation | Decision |
|---|---|
| Fix the first minutes and onboarding | High priority |
| Stop death from ending the session (away time never stops) | High priority |
| Finish the gameplay loop and progression | High priority |
| Improve the economy and build diversity | High priority |
| Lineage, generations and long-term goals | Strategic priority |
| Push notifications | Later |
| Marketing and promotion | Not yet |
| Google Play release | Not yet |
| Large social systems for a small population | Not yet |

### Stage 1 - Development before the public release (now)

Quality, gameplay loop, balance, progression, content, UX, technical
stability and testing. Ordered within each group; the groups run in
parallel where people and risk allow.

| Order | Item | Group | Size | Owner decision needed |
|---|---|---|---|---|
| 1 | Deploy the D3 income fix with the 1.148.0 notes | Stability | XS (done) | Push and deploy |
| 2 | **G1** First minute plays itself (larder seed, auto first fight) | Activation | S | Yes, after run `vw` |
| 3 | **R8** Away time never stops: step down on death | Activation, loop | XS | Yes, after run `vw` |
| 4 | D4 / D5 / D11 copy (quest card below level 5, "at least 20,000") | Activation | XS | No |
| 5 | **Decision 0**: the long-term direction (G section 9) | Identity | - | Yes |
| 6 | **G5** Situational attribute presets (farm, wall, dungeon, gatherer) | Build diversity | S-M | Yes (as a feature) |
| 7 | **G2 + T3** Notable drops and smart salvage | Loop, economy, stability | M | Yes (default line) |
| 8 | **U1 + U5** Combat scene; staged level-up and notable drop | Activation, UX | M + S | No |
| 9 | **R2** Return screen (product quality: the idle genre's core pleasure) | Loop, UX | S-M | No |
| 10 | **G7 spec**, then **G12** rebirth as the handover, **G11** race as a build axis | Identity, progression | S, then M + S-M | Yes (balance; never retroactive) |
| 11 | **T2** One swing kernel, then **G3** monster traits and **G4** a reward curve that pays for difficulty | Loop, build diversity | L, then L + S | Yes (balance) |
| 12 | **G6** Side-loop signatures incl. fish and herb outlets; **G9** gold destination and the Shrine's purpose | Economy | M each | Yes (economy, after a bot week) |
| 13 | **U2 + R3** Home "Next" card and one daily card; **U3** navigation and badges; **R6** hide crowd-bound screens (a small first-impression fix, not a social build) | UX | S-M | R6 threshold |
| 14 | **G7 build + U4** Bloodline screen, family tree, heirlooms; **G8** vows; **R7** collections; **G10** long-horizon goals | Identity, content | M-L | Yes (art, direction) |
| 15 | Folklore calendar events on one engine; seasonal boss with a trait and a record | Content | M per event | Yes (art) |
| 16 | Technical stability: T9 doc invariant, T8 content validation, **T4** uptime check, T6 restore drill, T1 REST generation, T11 mentorship cleanup, T5 / R4(a) test-account flag (data hygiene) | Stability | XS-M each | T4 service |

How Stage 1 is verified without real players: `exercise.mjs` (including its
newly registered account), the bot runs (`measure.ps1`), the build harness
(G section 2), the boss and wall benchmarks, and the owner's own play.

### Stage 2 - Preparing closed testing

Telemetry, funnel, cohorts and measuring real players.

| Item | Size | Owner decision needed |
|---|---|---|
| **R4(b, c, e)** Sessions, the new funnel steps ("first fight started", "first death"), screen views | M | Privacy text |
| **R4(d)** Keep anonymised funnel rows on guest purge | S | Privacy text |
| Cohort definitions: tester flag, invite source, exclusion of test and staff accounts (extends T5) | S | No |
| The metrics of C section 4 as a dashboard or a saved query set | S-M | No |
| A feedback channel inside the game for testers | S | Yes (channel) |
| A closed-testing plan: size, length, what decides "ready for public" | - | Yes |

### Stage 3 - Before the public release

Distribution, onboarding in production, notifications, scaling and, if
chosen, Google Play.

| Item | Size | Owner decision needed |
|---|---|---|
| **R1** Push for real events (Firebase project, opt-in), if closed testing shows a need | M | Yes (Firebase) |
| Onboarding checked in production with fresh accounts on real devices | S | No |
| **T10** Load test at 100 / 500 / 1,000 sessions; **T7** slot array if the test calls for it | M / L | No |
| Google Play preparation (store listing, signing, policy, the Android push config) | M | Yes (whether to publish) |
| The SEO and about pages refreshed for the release | S | No |

### Stage 4 - After the release

Acquisition, marketing, community growth, retention and multiplayer
expansion.

| Item | Owner decision needed |
|---|---|
| Acquisition and marketing | Yes |
| Retention work driven by measured cohorts (R5 weekly Omen tuned on data, return mechanics) | Yes |
| The valley: visits, gifts, a shared world-boss bar | Yes |
| Marriage between households | Yes |
| Guild Wars (existing rule: 4+ guilds) | Yes |
| Seeded NPC market orders, guild and market expansion, sized to the real population | Yes |

---

## P0 - Critical

*Phase-2 ordering, kept as history; the current order is "Roadmap by
release stage" above. Where this table says "player loss", read "first
experience": there is no acquisition yet (owner, 2026-12-09).*

Player loss, data errors and serious operational risk.

| Item | Impact | Effort | Confidence | Tech risk | Depends on | Evidence enough? | Owner |
|---|---|---|---|---|---|---|---|
| **Deploy the D3 income fix with the 1.148.0 patch note** (branch `claude/audit-fixes-2026-12-09`) | Correctness of every income-scaled reward | XS (done, not deployed) | High | Low | Owner review of the branch | Yes: code, 7 tests | **Owner** (push and deploy) |
| **G1** First minute plays itself (D1) | Highest: first-session loss | S | Medium-high (phase-1 recordings; the funnel direction agrees but n is tiny) | Low | Run `vw`, owner | Yes for the larder seed; measure the opening multiplier | **Owner** |
| **R8** Away time never stops (D2) | High: first nights | XS | High (code, bots) | Low (already parity-tested) | Run `vw`, owner | Yes | **Owner** |
| *Phase 3:* **R4(a) + funnel steps "first fight started" and "first death"**, in the same release as G1 + R8 | Makes G1 and R8 measurable | XS | High | Low | - | Yes | No |
| *Phase 3:* **Owner decision 0: the long-term direction** (G section 9) | Decides what U2, R2 and U4 show, and what G3, G6 and G9 serve | - (a decision) | - | None | G | Yes, for a direction; not for numbers | **Owner** |
| **R4(a) / T5** Mark test accounts | Data error: the funnel is unusable | XS-S | High (Prod) | Low | - | Yes | No |
| **R4(d)** Keep anonymised funnel rows on guest purge | Data loss: 66 of 82 registrants' history is gone | S | High (Prod) | Medium (GDPR deletion path) | Review the privacy text | Yes | **Owner** (privacy text) |
| **T4 (part)** External uptime check and heartbeat alert | Outages are found by players | S | High | Low | Choice of service | Yes | **Owner** (service) |
| **T9** Fix the stale XP invariant in the architecture document | Prevents balance work on a false premise | XS | High | None | - | Yes | No |

## P1 - High impact

Onboarding, clarity, the core loop and return.

| Item | Impact | Effort | Confidence | Tech risk | Depends on | Evidence enough? | Owner |
|---|---|---|---|---|---|---|---|
| **R4(b,c,e)** Sessions, new steps, screen views | Enables every later measurement | M | High | Low | R4(a) | Yes | **Owner** (privacy text) |
| **R2** Return screen | High: every return | S-M | High (Judgement, genre-standard) | Low | T1 preferred | Yes | No |
| **R1** Push for real events | High: the only out-of-game channel | M | High | Medium (Android crash without config) | Firebase project | Yes | **Owner** (Firebase) |
| **U1** Combat scene with a risk-coloured primary | High: the most-watched screen | M | Medium-high | Low | G1 | Yes | No |
| **U5** Staged level-up and notable drop | Medium-high | S | Medium | Low | G2 for "notable" | Yes | No |
| **G2 + T3** Notable drops and smart salvage | High for veterans (14,557-row account) | M | High (Prod) | Medium (parity of the offline loot path) | Offline loot parity tests | Yes for bloat; measure the salvage gold | **Owner** (default salvage line) |
| **U2 + R3** Home "Next" card and one daily card | Medium-high | S-M | Medium | Low | - | Yes | No |
| **G5** Attribute presets | Medium: removes a trap | S-M | Medium-high (Model) | Low | New opcode | Check the boss benchmarks | **Owner** (balance check) |
| *Phase 3:* **G5 rescoped: situational presets** (farm, wall, dungeon, gatherer) | Medium-high: the right split flips ×0.2 to ×2 between farm and wall, and real players keep one split | S-M | High (Sim, Prod) | Low: each preset is a split the player could already set | New opcode | Yes; bots for wall deaths | **Owner** (presets as a feature) |
| *Phase 3:* **G7 design spec** (the handover, teaching elders, family chronicle; G section 5) | Unblocks U2, R2, U4 | S | Medium-high (Prod: lineage is the veterans' main system) | None | Decision 0 | Yes | **Owner** |
| **R6** Hide crowd-bound screens below a threshold | Medium: first impression | XS-S | High | Low | - | Yes | **Owner** (the threshold) |
| **U3** Navigation by rhythm and badge hygiene | Medium | S | Medium | Low | - | Yes | No |
| **T1** Generate REST types (D6) | High for maintainability | M (incremental) | High | Low | - | Yes | No |
| **T6** Restore drill and RTO | Medium (insurance) | S | High | Low | - | Yes | No |
| **D4 / D5 / D11** remainder: the quest card for level 1-4 and "at least 20,000" copy | Low-medium | XS | High | None | - | Yes | No |

## P2 - Medium term

Depth, variety and identity.

| Item | Impact | Effort | Confidence | Tech risk | Depends on | Evidence enough? | Owner |
|---|---|---|---|---|---|---|---|
| **T2** One swing kernel | High for development speed | L (incremental) | High (Code: 7+ implementations) | Medium (parity tests are the net) | - | Yes | No |
| **G3** Monster traits | High for the mid and long game | L (M after T2) | Medium (Judgement plus Code) | Medium (walls, parity) | T2, wall rescans | Measure with bots | **Owner** (balance) |
| **G4** Reward curve that pays for difficulty | Medium | S plus measurement | Medium-high (Model) | Low | Do it together with G3 | Measure first | **Owner** (balance) |
| **G7 + U4** The dynasty: one Bloodline screen, generations, heirlooms, family tree | High for identity and long-term | M (L with tree art) | Medium (Judgement) | Low | - | Player testing advised | **Owner** (direction, art) |
| **G8** Vows instead of the single lineage | Low on its own | S | High | Low | G7 | Yes | **Owner** (naming) |
| **G6 + R5** Side-loop signature outputs and the weekly Omen | Medium-high | M | Medium | Low | 28-day ledger baseline | Measure economy | **Owner** (economy) |
| **G9** Give gold a destination: income-sized village and Shrine prices, reward gold to materials | Medium-high for veterans | M | Medium (Prod) | Low | G6, run `vw` | Measure | **Owner** (economy) |
| **R7** Collections with silhouettes | Medium | S-M | Medium | Low | - | Yes | No |
| **T8** Content data that means what it says | Low-medium | XS-S | High | Low | - | Yes | No |
| *Phase 3:* **T11** Remove mentorship remnants (dead XP term, Academy gate, stale client text) | None for players; removes a false lead | XS | High (Code) | Low | - | Yes | No |
| *Phase 3:* **G11** Race as a build axis: race picks the default preset and adds one race trait to the trait pool | Medium-high for identity | S-M | Medium (Sim: race creates no style today) | Low | G5 | Measure trait values | **Owner** (balance) |
| *Phase 3:* **G12** Rebirth as the handover: heir chosen from the Hall; ceiling and Renown from achievement, not count | High for the long game | M | High for the problem (Prod: 19 of 20 rebirths below level 50 on two accounts); medium for the fix | Medium (balance; must not take from existing accounts) | G7 spec | Measure first | **Owner** (balance) |
| *Phase 3:* **Fish and herb outlets** inside G6 | Medium for veterans | M | High (Prod: 95-99% of top fish unspent) | Low | G6 | A bot week | **Owner** (economy) |

## P3 - Long term

Social, endgame and scale.

| Item | Impact | Effort | Confidence | Tech risk | Depends on | Evidence enough? | Owner |
|---|---|---|---|---|---|---|---|
| **Valley** visits, gifts and a shared world-boss bar (A section 8) | Medium now, high with growth | L | Medium | Medium | U2, mail, chests | Needs 2+ active players to matter | **Owner** |
| **Marriage between households** | High for identity with a population | L | Low-medium | Medium (aptitude economy) | Valley, G7 | Needs a population | **Owner** |
| **G10** Long-horizon goals: Ascension II, Great Bestiary, dynasty records, seasonal ladders | High for the top 3 accounts | L | Medium | Low-medium | G3, G7 | Yes for the direction | **Owner** |
| **Folklore calendar events** (Kupala, Dziady, Maslenitsa) on one event engine | Medium recurring | M per event after the engine | Medium | Low | Event shop exists | Yes | **Owner** (art) |
| *Phase 3:* **Seasonal boss with one folklore trait and a record** (fastest clear, no-food clear) | Medium: six fights per event become a week of build decisions | S after G3 | Medium (Prod: all veterans cleared 1-5) | Low | G3 | Yes | **Owner** |
| **Seeded NPC market orders** | Low-medium (gives crafting an outlet) | S-M | Medium | Low (economy leak risk) | R6 | Measure | **Owner** (economy) |
| **T7** Slot register to slot array (D7) | Medium long-term | L | High | Medium | T2 live-tick step | Yes | No |
| **T10** Load test at 100 / 500 / 1,000 sessions | Enables growth | M | High | Low | - | Yes | No |
| **Guild Wars** | Low until 4+ guilds exist | L | - | - | Population | No | **Owner** (existing rule) |

---

## By size

### Quick wins (under 1-2 days)

1. Deploy the D3 fix with its patch note. **Owner**
2. R8: step down on death by default. **Owner, after `vw`**
3. G1: larder seed and auto-started first fight. **Owner, after `vw`**
4. T5 / R4(a): the `IsTest` flag and funnel exclusion.
5. T9: fix the architecture document's XP invariant.
6. R6: hide crowd-bound screens. **Owner** (the threshold)
7. D5 / D11 copy: the quest card below level 5; "at least 20,000 gold".
8. T8: content placeholder validation.
9. T4: uptime check and heartbeat line. **Owner** (service)
10. U3: badge hygiene (badge per tile, dot on the More sheet).
11. *Phase 3:* T11, the mentorship remnant cleanup.
12. *Phase 3:* R4(a) and the two funnel steps, bundled with items 2-3.

### Medium tasks (several days to two weeks)

- R2 return screen.
- R1 push.
- U1 Combat scene.
- U5 staged moments.
- G2 + T3 notable drops and smart salvage.
- U2 + R3 Home and the daily card.
- G5 attribute presets.
- R4(b-e) telemetry.
- T1 REST generation (first slices).
- T6 restore drill.
- R7 collections.
- G8 vows.

### Larger features (several weeks)

- T2 swing kernel.
- G3 monster traits.
- G7 + U4 the dynasty.
- G6 + R5 side-loop signatures and Omens.
- G9 gold destination.

### Long-term strategic projects

- The valley and marriage between households.
- G10 long-horizon goals.
- The folklore event calendar.
- T7 slot array.
- T10 and scale work.

---

## The ten most valuable improvements

Ranked by expected value per unit of effort at today's population, which
is three loyal veterans and a trickle of newcomers.

1. **G1 + R8: the first minute plays itself, and away time never stops.**
   - Both are small and both are already built in parts.
   - They sit on the two places where the game measurably loses people: the
     first kill and the first night.
   - Nothing else in this list matters if a newcomer is gone in 18 seconds.
2. **R4: trustworthy telemetry.**
   - Every other item here is a hypothesis.
   - At this population, each player's path is worth recording.
   - It is cheaper than any feature and makes all of them measurable.
3. **R2: the return screen.**
   - The idle genre's core pleasure is coming back to progress, and today
     the return is silent.
   - It touches every session of every player, including the veterans.
4. **R1: push for real events.**
   - The game has no voice outside itself, so every daily and weekly hook
     depends on memory.
   - Few, real, opt-in events respect the player.
5. **U1 + U5: the Combat scene and staged moments.**
   - The screen players watch most has no hero, and the big moments are not
     staged.
   - The parts exist (`ChestOpening`, `HitSpark`, the portraits); this wires
     them.
6. **G7 + U4: the dynasty.**
   - It is the game's unique identity, and today it is scattered over five
     screens.
   - It turns rebirth from a loss into a ceremony, at almost no balance
     risk.
   - It is what veterans can be proud of and show.
7. **G2 + T3: notable drops and smart salvage.**
   - It puts the excitement where the value is.
   - It fixes a confirmed production bloat of 14,557 rows on one account.
8. **T2: the swing kernel.** It does nothing for players directly. It is the
   enabler for every combat mechanic after it, G3 first. Without it, depth
   costs five to seven times as much.
9. **G3: monster traits.**
   - It gives the mid and long game decisions instead of multipliers.
   - It gives the War tree, attributes, potions and bred aptitudes a reason
     per fight.
   - No new art is needed.
10. **G6 + R5: side-loop signatures and the weekly Omen.**
    - It turns six loops that pay the same currencies into six reasons.
    - The weekly Omen gives every week a different shape.
    - It also lowers reward gold, which the economy needs.

**Phase 3 adjustment (2026-12-09).** The ranking stands, with three
amendments from G:

- Item 1 now includes R4(a) and the two funnel steps, in the same release.
- Item 6 (the dynasty) is preceded by owner decision 0 and the G7 design
  spec, which are cheap and unblock items 3 and 5. The section 4 data (the
  lineage is what veterans play, and its vertical climb is exhausted) raises
  its confidence from judgement to production evidence.
- G5, rescoped to situational presets, would enter the list at about rank
  7-8 on the simulation's evidence: a small change that removes a measured
  ×0.2 to ×2 trap.

**Why not the usual alternatives:**

- **More regions or monsters.** The problem is not quantity but
  sameness. G3 and the legacy wanderers reuse what exists first.
- **Guild Wars, the market, more social features.** They need a
  population that does not exist. Building them now produces more empty
  screens.
- **A new currency or a new side loop.** The economy already has more
  sources than goals (A 4.3).
- **A visual reskin.** The art is the strongest asset. The problem is the UI
  chrome's hierarchy, which U1-U4 address screen by screen.

---

## Decisions waiting for the owner

| # | Decision | Recommendation | Evidence to read first |
|---|---|---|---|
| 0 | *Phase 3:* the long-term direction: the family, the climb or the home | The family as the spine, the climb as its activity, the home as its stage | G sections 4, 5 and 9 |
| - | *Decided 2026-12-09:* the project stage (Development First) and the priority table in "Roadmap by release stage" | Recorded; push, marketing, Google Play and large social systems are not in this stage | The owner's message of 2026-12-09 |
| 1 | G1: starter larder, auto first fight, opening XP | Yes to the larder seed and auto-start. Measure the opening multiplier on a 30-min bot run first | Run `vw`; phase-1 recordings |
| 2 | R8: step down on death by default | Yes, for new accounts | Run `vw` |
| 3 | Push: create the Firebase project | Yes. *Deferred by the owner (2026-12-09) to Stage 3, depending on closed testing* | - |
| 4 | Privacy text for anonymous play statistics (R4) | Yes | - |
| 5 | Crowd threshold for social screens (R6) | Market at 10 active in 7 days; guild at 2 members | - |
| 6 | The dynasty direction and the family-tree art (G7) | Yes; commission the tree art | - |
| 7 | Economy: side-loop signatures, the Omen, gold destination (G6, R5, G9) | Measure on a bot week, then decide | 28-day ledgers in A 4.3 |
| 8 | Monster traits (G3) after the kernel (T2) | Yes, after T2 | Wall rescans |
| 9 | Deploy branch `claude/audit-fixes-2026-12-09` | Review, then deploy with the 1.148.0 notes | Phase-1 report addendum |
| 10 | *Phase 3:* situational attribute presets (G5) | Yes | G section 2 |
| 11 | *Phase 3:* rebirth as the handover; what raises the bloodline ceiling (G12) | Design first, measure on bots, never retroactive | G section 4 |
| 12 | *Phase 3:* mixed-race children (today both parents must share a race) | Consider with G11; it makes race unlocks far more valuable | G section 5.2 |
| 13 | *Phase 3:* the Shrine's purpose: an ancestors' shrine, or a resized gold sink (G9) | Decide the purpose before the price | G section 3.3 |
