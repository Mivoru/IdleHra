# FolkIdle - executive summary (2026-12)

Deliverable E of the phase-2 audit. The other deliverables are:

- A: `FULL_GAME_DESIGN_ANALYSIS_2026_12.md`
- B: `TECHNICAL_ARCHITECTURE_AUDIT_2026_12.md`
- C: `RETENTION_AND_PLAYER_EXPERIENCE_2026_12.md`
- D: `FOLKIDLE_MASTER_IMPROVEMENT_ROADMAP_2026_12.md`
- F: `SYSTEM_INVENTORY_AND_COVERAGE_2026_12.md`

The evidence is the code, read-only production data from 2026-12-09, the
bot weeks in `PLAYER_PATH.md`, and phase 1's screen captures. Phase 3 added
G: `LINEAGE_IDENTITY_BUILDS_AND_GAPS_2026_12.md`.

## Why there are few players: the stage, not the product

FolkIdle is **deliberately in development** (owner, 2026-12-09:
"Development First"). It is not promoted, there is no marketing, no public
acquisition, and it is not on Google Play. **The low number of players is
primarily the consequence of no distribution and no promotion. It is not a
proven shortcoming of the game.** This audit does not attribute it to the
gameplay.

What follows from that:

- **Acquisition** is not a goal yet.
- **Activation** is a goal now: anyone who opens the game must understand
  what to do, survive the first fight, get a reward and see interesting
  progress. The first-minute findings below stand.
- **Retention** cannot be measured yet: there is no representative sample.
  Retention statements in these documents are product hypotheses.
- **Social screens** are quiet because the game has three active players,
  as expected at this stage. They are judged on readiness, not on use.

The real product problems below are not softened by this; they are only
kept apart from the lack of players. The goal of this stage is a game worth
presenting publicly; closed testing, measurement of real players and the
public release come after.

## What is good

- **A distinctive premise.**
  - A folklore household that ages, breeds and passes on its strengths.
  - Six races earned from the region bosses.
  - Rebirth as a new generation.

  No mainstream idle RPG has this.
- **Excellent art.**
  - Painted, candle-lit, consistent.
  - The world boss duel is the best screen in the game.
- **An honest idle core.**
  - Offline time pays close to online, through a per-swing simulator that
    is parity-tested against the live game.
  - The hunting advisor is the best decision support in the game.
- **Solid engineering.**
  - A server-owned simulation and a generated wire.
  - 2,010 server tests and 976 client tests.
  - An end-to-end exercise script that plays the real game.
  - Careful transactions on every money path.
- **Real long-term structure.**
  - The village, the bloodline, the Hall of Ancestors, Ascension, Nav,
    dungeons, events.
  - Three veterans have played to level 115-143 with 4-20 rebirths.

## What is fundamentally weak

1. **The first minute.**
   - The first instruction is a chore (load the larder).
   - The first fight can kill in 18 seconds.
   - Nothing levels up in the first five minutes.
   - 9 of the 10 recent guest accounts never killed a monster. One of them
     is a test account. The sample is tiny; it points at the first
     experience, not at a lack of interest in the game.
2. **Breadth without differentiation.**
   - About 45 systems.
   - Six side loops that mostly pay the same chests, gold and diamonds.
   - 25 monsters that differ only in four numbers.
3. **A reward economy.**
   - More than half of new gold is reward gold sized by the player's own
     income: 131B against 117B earned in 28 days.
   - Rewards can never feel big. Gold has two real sinks: fusion and
     expeditions.
4. **A firehose of drops.**
   - 3.4M drops in 28 days for three players, 99.9% of the low tiers
     salvaged.
   - One account holds 14,557 items.
   - Real upgrades are not celebrated.
5. **A silent game.**
   - No push (deferred to the pre-release stage, owner 2026-12-09).
   - No return screen.
   - A death or an empty larder stops a character while the player is away.
6. **Nobody to play with.**
   - Social screens need a crowd that does not exist, and look broken
     without one.
   - *Project stage:* expected while the game is not distributed. The
     finding is about how the empty state looks (activation), not a call to
     build more social systems.
7. **No reliable data.**
   - The funnel cohort is 16 accounts, test accounts are mixed in, and 66 of
     82 registrants' histories were deleted.
   - No retention figure can be stated. *Project stage:* that is normal
     before closed testing; the measurement belongs to its preparation.

## What should be improved first

*Superseded by the final priority list (owner's decisions, 2026-12-09) in D,
"Roadmap by release stage". The phase-2 list is kept below for the record.*

1. The first minute plays itself, and away time never stops (G1, R8).
   Waiting for tonight's bot run and the owner's decision.
2. Trustworthy telemetry: test accounts flagged, sessions recorded, funnel
   rows kept anonymously (R4). *Phase 3:* the test-account flag and two
   first-session funnel steps ship in the same release as item 1, so its
   effect can be measured.
3. A return screen that rewards coming back (R2), then push for real events
   (R1).
4. Deploy the income-window fix with its transparent patch note (branch
   `claude/audit-fixes-2026-12-09`).

## What FolkIdle should become

> **An idle RPG about a family, not a hero.**

The player raises a folklore household across generations. Each generation
fights a little further into the old forests, inherits the last one's
strengths and heirlooms, and is remembered in a painted family tree. Every
feature should answer one question: *what does this do for the family?*
A feature that only adds a multiplier is not a FolkIdle feature.

*Phase 3:* the full cycle (race, ageing, children, traits, active
characters, village, rebirth as the handover) and what it offers after 100,
500 and 1,000 hours are in G section 5. G section 9 compares it with two
other directions, the climb and the home, and recommends the family as the
spine. That choice is owner decision 0 in D.

## The biggest positive impact

**For newcomers:** a first minute that shows a fight, a level-up and a drop.
**For everyone:** coming back to a summary of what the household did, told
by a phone notification. **For veterans:** the dynasty, which turns rebirth
from a loss into a ceremony and gives 1,000 hours a shape.

## The ten most valuable improvements

*Phase-2 ranking, kept for the record. The current order, which moves push
later and keeps social expansion and acquisition out of this stage, is in
D, "Roadmap by release stage".*

1. **G1 + R8.** First minute plays itself; away time never stops.
2. **R4.** Trustworthy telemetry, test accounts excluded.
3. **R2.** The return screen.
4. **R1.** Push notifications for real, opt-in events.
5. **U1 + U5.** A Combat scene with the hero, and staged level-ups and
   notable drops.
6. **G7 + U4.** The dynasty: one Bloodline screen, generations, heirlooms,
   a family tree.
7. **G2 + T3.** Personal notable drops and smart salvage, which also fixes
   the item bloat.
8. **T2.** One combat swing kernel, so new mechanics cost one edit instead
   of seven.
9. **G3.** One trait per monster, built from mechanics the engine already
   has.
10. **G6 + R5.** Each side loop gives one thing only it gives, and a weekly
    folklore Omen.

The reasons for this order, and why more content, Guild Wars or a new
currency are not on the list, are in D.

## What this audit cannot tell you

- Why real players leave. There are too few of them in the data, because
  the game is not distributed yet; closed testing is where this gets
  measured.
- Whether the proposed changes will be enjoyed. That needs player testing.
- ~~Combat build balance across all keystones.~~ *Phase 3* simulated it (G
  section 2): no degenerate build, but one attribute answer per situation;
  Vigour matters only at first-clear walls, because with food nothing dies
  in a farm.
- ~~Materials, Great Works, the Shrine, the seasonal boss and mentorship.~~
  *Phase 3* (G section 3): fish and herbs have no outlet, Great Works are
  finished for the top account, no Shrine level exists anywhere, the
  seasonal boss is six fights per event, and mentorship was removed.
- *Phase 3:* the lineage's vertical climb is already exhausted for two of
  three veterans (aptitude 50, 20 rebirths, 19 of them below level 50), so
  the long game needs a horizontal layer (G section 4).

F section 3 holds the full coverage matrix.
