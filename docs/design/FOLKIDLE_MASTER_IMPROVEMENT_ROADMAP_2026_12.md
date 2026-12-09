# FolkIdle master improvement roadmap (2026-12)

Deliverable D. It orders every proposal from the phase-2 audit. The
proposals are specified in full elsewhere:

| Ids | Topic | Document |
|---|---|---|
| G1-G10 | Gameplay | `FULL_GAME_DESIGN_ANALYSIS_2026_12.md` (A) section 11 |
| U1-U5 | UX | A section 9 |
| R1-R8 | Retention | `RETENTION_AND_PLAYER_EXPERIENCE_2026_12.md` (C) |
| T1-T10 | Technical | `TECHNICAL_ARCHITECTURE_AUDIT_2026_12.md` (B) |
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

---

## P0 - Critical

Player loss, data errors and serious operational risk.

| Item | Impact | Effort | Confidence | Tech risk | Depends on | Evidence enough? | Owner |
|---|---|---|---|---|---|---|---|
| **Deploy the D3 income fix with the 1.148.0 patch note** (branch `claude/audit-fixes-2026-12-09`) | Correctness of every income-scaled reward | XS (done, not deployed) | High | Low | Owner review of the branch | Yes: code, 7 tests | **Owner** (push and deploy) |
| **G1** First minute plays itself (D1) | Highest: first-session loss | S | Medium-high (phase-1 recordings; the funnel direction agrees but n is tiny) | Low | Run `vw`, owner | Yes for the larder seed; measure the opening multiplier | **Owner** |
| **R8** Away time never stops (D2) | High: first nights | XS | High (code, bots) | Low (already parity-tested) | Run `vw`, owner | Yes | **Owner** |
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

## P3 - Long term

Social, endgame and scale.

| Item | Impact | Effort | Confidence | Tech risk | Depends on | Evidence enough? | Owner |
|---|---|---|---|---|---|---|---|
| **Valley** visits, gifts and a shared world-boss bar (A section 8) | Medium now, high with growth | L | Medium | Medium | U2, mail, chests | Needs 2+ active players to matter | **Owner** |
| **Marriage between households** | High for identity with a population | L | Low-medium | Medium (aptitude economy) | Valley, G7 | Needs a population | **Owner** |
| **G10** Long-horizon goals: Ascension II, Great Bestiary, dynasty records, seasonal ladders | High for the top 3 accounts | L | Medium | Low-medium | G3, G7 | Yes for the direction | **Owner** |
| **Folklore calendar events** (Kupala, Dziady, Maslenitsa) on one event engine | Medium recurring | M per event after the engine | Medium | Low | Event shop exists | Yes | **Owner** (art) |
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
| 1 | G1: starter larder, auto first fight, opening XP | Yes to the larder seed and auto-start. Measure the opening multiplier on a 30-min bot run first | Run `vw`; phase-1 recordings |
| 2 | R8: step down on death by default | Yes, for new accounts | Run `vw` |
| 3 | Push: create the Firebase project | Yes | - |
| 4 | Privacy text for anonymous play statistics (R4) | Yes | - |
| 5 | Crowd threshold for social screens (R6) | Market at 10 active in 7 days; guild at 2 members | - |
| 6 | The dynasty direction and the family-tree art (G7) | Yes; commission the tree art | - |
| 7 | Economy: side-loop signatures, the Omen, gold destination (G6, R5, G9) | Measure on a bot week, then decide | 28-day ledgers in A 4.3 |
| 8 | Monster traits (G3) after the kernel (T2) | Yes, after T2 | Wall rescans |
| 9 | Deploy branch `claude/audit-fixes-2026-12-09` | Review, then deploy with the 1.148.0 notes | Phase-1 report addendum |
