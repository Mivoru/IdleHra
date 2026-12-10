# Pre-release audit (2026-12)

The findings of the pre-release hardening sprint of 2026-12-10, run against
the local candidate `rc/prerelease-2026-12-10` (worktree
`C:\Users\promi\skola2025\IdleHra-rc`). Earlier audits this builds on:
`docs/design/FULL_GAME_AUDIT_2026_12_09.md` (defects D1-D11) and the phase-2
and phase-3 documents beside it. Test commands and raw counts are in
`RELEASE_TEST_RESULTS_2026_12.md`; how the candidate was assembled is in
`INTEGRATION_REPORT_2026_12.md`.

Nothing was pushed, merged into the real `main`, deployed, or run against
production. Production data was only ever read as the owner's own nightly
backup dumps, restored into a throwaway local Postgres 17 container.

> **Phase 2 (2026-12-10, day).** The owner approved F1 with its release
> note, proposals A and B, and the Dolya rename, and asked for work on F6,
> F9, F12, F13, F17 and F18. That work is on a new local candidate,
> `rc/prerelease-2026-12-11`. Each finding below ends with a "Phase 2"
> line, and F19 is new. The summary and verdict are in
> `PHASE2_RELEASE_REPORT_2026_12_11.md`.

## 1. Repository status

| Item | State |
|---|---|
| `origin/main` | `0e36c63b`, identical to local `main`; it is what production runs (bundle 1.0.2251, 145 migrations) |
| Candidate | `rc/prerelease-2026-12-10` = `origin/main` + the audit branch (10 commits) + sprint commits |
| Village chain (map, cards, decor, paths) | Already in `main` and deployed; nothing to integrate |
| `claude/village-ambience` | WIP audio only; excluded |
| Main checkout (`IdleHra`) | On `claude/docs-design-waves`, 1,022 commits behind; carries the owner's own uncommitted edits (hooks, CLAUDE.md, untracked art). **Not touched.** |
| Long-running process | Bot measurement `measure-vw-20261209-2203` (server on 8091 from `IdleHra-measure`); left running throughout |
| Migrations in the candidate | None |
| Wire changes in the candidate | None (`generate-protocol.mjs --check` passes) |

## 2. Findings

Severity follows the brief: P0 blocks release, P1 high, P2 medium, P3
deferred. "Blocks push" and "blocks deploy" refer to **this candidate**.

### F1 - Income-scaled rewards overstated income by up to 14% (P1, FIXED)

- **Evidence.** `GoldRewardScale.HourlyIncomeAsync` and
  `LootChestEngine.GoldPerMinuteAsync` summed ledger rows for
  `Day >= today - 7` (seven whole UTC days plus today so far, i.e. `168 + h`
  hours) and divided by a flat 168.
- **Impact.** Every "N minutes of your income" reward and price moved with the
  UTC clock: 0% high at 00:00, 7.1% at noon, 14.3% just before midnight.
  World boss milestones and payout, Gold dungeon, daily login, Chronicle
  pass gold, Nav payouts, loot chest gold, expedition slot and provision
  prices.
- **Fix.** `95129fe3`: one window definition (`WindowStart`, `WindowHours`,
  `HourlyFrom`) used by both measures. Already-issued currency is untouched.
- **Tests.** `GoldRewardScaleWindowTests` (00:00, 12:00, 23:00, 23:30,
  23:59:59 -> 00:00:00 rollover, a known ledger read end to end, a young
  account plus the 20,000 floor) - PASS. All 17 callers pass a UTC instant
  (`GameClock.UtcNow` or a `utcNow` parameter derived from it) - checked by
  reading each call site.
- **Player-facing.** Rewards drop by 0-12.5% (6.5% averaged over a day);
  prices drop by the same share. Stated in the 1.148.0 release notes.
- Blocks push: no. Blocks deploy: no.

### F2 - Quest progress read differently on Home and in the Book of Deeds (P2, FIXED)

`785596ca`. The Book counted *claimed* steps ("0 / 17") while Home counted
*done* steps ("12 of 17 done"). Both now count done steps; the Book adds
"N to claim". Tests: `questLine.test.ts` - PASS; exercise checks
"the quest line is the Book's Getting started chapter" and "says what is
still to claim" - see the test results.

### F3 - "Fortune" named two different things (P2, FIXED)

`98a96622`. The bred aptitude is displayed as **Dolya** (DOL); the attribute
keeps "Fortune". Field names, database columns, the wire and all
calculations are unchanged. `serverMirrors.test.ts` pins the client constant
to `BreedingAptitudes.NameOf`. The owner approved the name on 2026-12-09.

### F4 - Ten milestone names collided with skill tree nodes (P2, FIXED)

`6389e123`. Attribute milestones and two traits were renamed; skill tree node
ids and names were not touched, so saved builds and unlocks are unaffected
(they are keyed by id). `PermanentBonusNameTests` guards uniqueness across
milestones, nodes and traits - PASS.

### F5 - Rarity order: no defect (verified)

Order, names and drop shares match between `CombatLootEngine` and the client;
`serverMirrors.test.ts` now pins them. Probabilities were not changed.

### F6 - Account deletion leaves most of a player's game data behind (P1, pre-existing, NOT FIXED - proposal ready, owner decision)

- **Evidence (code).** `CompliancePurgeEngine.ExecuteGdprPurgeAsync` deletes
  13 named tables and then `PlayerRecords`. The schema has **no foreign key
  to `PlayerRecords`** (checked on a fresh migration of the candidate), so
  nothing cascades. 69 tables carry a `PlayerId`; **59 are never touched by
  the purge** (full list in the appendix), among them `characters`, `EquipmentInstances`,
  `CommodityRecords`, `MailboxInstances`, `GuildMembers`,
  `PlayerRelationships`, `cosmetic_items`, `player_pets`,
  `gold_income_daily`, `player_funnel_events`, `village_newcomers`.
- **Evidence (data).** In the owner's 2026-12-09 backup, restored into a
  local throwaway container: rows whose `PlayerId` has no `PlayerRecords` row
  exist for **66 deleted accounts** - 132 `characters`, 264
  `EquipmentInstances`, 132 `CommodityRecords`, 132 `gold_income_daily`,
  66 `player_funnel_events`, 173 `village_newcomers`.
- **Impact.** An erasure request does not erase the game data. Character
  names are player-chosen text. Orphaned rows are not reachable by any login
  (the account and its tokens are gone), so this is a data-protection
  completeness problem, not a security hole or a gameplay bug.
- **Why not fixed tonight.** Which rows must go and which must stay is a
  decision: purchase ledgers (`PrimaryPurchaseLedgers`,
  `ProcessedTransactions`) may have to be retained for accounting;
  `GuildMembers` needs the leader succession that `LeaveGuildAsync` already
  implements; items in market escrow belong to a trade with another player.
  A deletion bug is irreversible, so it should be reviewed, not written at
  night.
- **Proposal.** (1) Extend the purge to every per-player table, run through
  `LeaveGuildAsync` first, with an explicit allow-list of retained ledgers.
  (2) A guard test that lists every table with a `PlayerId` column and
  fails unless each is either purged or on the allow-list - so a new table
  cannot be forgotten again. (3) A one-off cleanup of the existing orphans,
  after a backup, as its own reviewed step.
- Not a regression: `main` and production behave the same. Blocks push: no.
  Blocks deploy: no. Blocks a **public** release: yes, in my view.
- **Phase 2 (proposal only, not in the candidate).** Branch
  `proposal/f6-complete-erasure`, commit `4da19c1e` (worktree `IdleHra-f6`).
  - `AccountErasurePlan` lists every table holding a person: 64 deleted by
    player id, 13 handled separately, and 4 kept on purpose as the
    allow-list. The 13: the account row, refresh tokens, analytics,
    quotas, guild membership with succession, relationships in both
    directions, lineage, market orders, guild trade and cosmetic listings,
    chat, conversations, and the market archive anonymised. The 4 kept:
    `PrimaryPurchaseLedgers`, `ProcessedTransactions`,
    `EventHorizonPremiumLedgers`, `account_penalties`.
  - A schema guard test fails when a new table with a person column is
    in none of the lists. A purge test puts one row in every table and
    asserts that only the allow-list survives.
  - `ops/maintenance/f6-orphan-cleanup.sql` is a dry run of counts for
    rows that previous deletions left behind. Its delete part ends in
    `ROLLBACK`. It was **never run against any real data**.
  - Decisions R1-R7 for the owner are in
    `docs/release/F6_ACCOUNT_ERASURE_PROPOSAL_2026_12.md` on that branch.
    No production row was deleted, and no purge was run.

### F7 - The first fight can kill a new player who skips the tutorial (P1, design - proposal B APPROVED, in `rc/prerelease-2026-12-11`)

Audit item D1, re-checked tonight.
- The 40 starter fish and the claymore are granted into the **chest**, by the
  owner's 2026-09-28 design (`StarterEquipmentGrant`: "Both go in the CHEST,
  not on the character, for exactly that reason" - the tutorial teaches
  where they live).
- The guided first minute walks the player through loading the larder and
  wearing the claymore; `exercise.mjs` checks that the first instruction is
  the larder and that a brand-new account then wins its first fight.
- A player who skips the tutorial and presses Fight on the Field Mouse at
  level 1 with an empty larder dies (measured 2026-12-09: dead at 18 s,
  mouse at about 300 of 465 HP). The row shows a "you would die" verdict,
  but Fight stays the filled primary button.
- **Not a software defect**: the code does what was designed. It is the
  owner's call. Options, smallest first:
  1. Client only: while the larder is empty and the verdict is lethal, draw
     Fight as secondary and make "Stock the larder" the primary action on
     that row. No server change, no balance change.
  2. Server: put the 40 starter fish in larder slot 1 at registration
     (reverses part of the 2026-09-28 design; the tutorial step that loads
     the larder would then have nothing to teach).
  3. Accept as is, with the tutorial as the guard.
- **Recommendation:** option 1. It keeps the owner's teaching design and
  removes the one trap. Implemented on `proposal/new-player-safety` as
  `quietFight` (client only), with unit tests; not in the candidate.
- Blocks push: no. Blocks deploy: no. Blocks a public release: until the
  owner decides.
- **Phase 2.** Proposal B, approved on 2026-12-10, is merged into the
  candidate (`24fe9cb7`). While the larder is empty, a fight the character
  would not survive shows Fight quiet and "Stock the larder" filled. The
  change is client-only.

### F8 - Death leaves a new character idle while the player is away (P1, design - proposal A APPROVED, in `rc/prerelease-2026-12-11`)

Audit item D2 / R8, re-checked tonight.
- New characters start with `AutomationRules = 0`. A death sets the activity
  to idle (`ApplyCombatDeath`), and nothing restarts it.
- Rule slot 1 opens at level 1. "Fish when the larder runs dry" prevents the
  commonest first-night death (starvation); "step down after a death"
  restarts after one, but cannot help at the Field Mouse, which has nothing
  below it.
- The overnight bots never meet this: they load the larder and set the
  fishing order in their first game minute (`events.log` of the vw run). Bot
  success therefore says nothing about a human's first night.
- **Proposal, migration-free:** give the first character of a **new**
  account the order "fish at region 1's first spot when the larder runs
  dry". Existing characters are never touched; the player can clear it.
  Implemented and tested on the separate local branch
  `proposal/new-player-safety` (worktree `IdleHra-proposal`), **not** in the
  candidate. See section 5.
- Blocks push: no. Blocks deploy: no. Blocks a public release: until the
  owner decides.
- **Phase 2.** Proposal A, approved on 2026-12-10, is merged into the
  candidate (`24fe9cb7`). The first character of a new account starts with
  the order "fish when the larder runs dry". Existing characters are
  unchanged.

### F9 - `exercise.mjs` depends on a hand-grown dev database (P2, test infrastructure, FIXED in phase 2)

- On a freshly migrated and seeded database the run fails or stops early,
  for reasons that are all fixture state, not code:
  - The fixture is in **no guild** (`--seed-dev` creates none), so market and
    cosmetic Sell stay disabled, ten guild and whisper checks fail, and the
    cosmetic Sell click times out and aborts the run.
  - The fixture has **defeated no boss**, so it cannot re-wear its own
    seeded region-2 helmet after the loot-row check takes it off
    (`Equip rejected: ... has not unlocked the region`), and the Ascension
    ladder step the script clicks does not exist, which aborts the run.
- On a copy of the long-lived `folkidle_dev`, other checks fail because
  earlier runs spent state (for example the forge fusion stack).
- **Tried and withdrawn:** founding the guild from inside `exercise.mjs`,
  right after sign-in. On a fresh database it made the combat section fail
  three checks it otherwise passes ("the event introduces itself", "the login
  week answers", "the daily missions answer") and then time out on the
  Wardrobe tab. The same candidate code with the unchanged script passed
  the section (40 ok). The cause was not pinned down; the change was reverted
  and is not in the candidate. A copy is kept with the evidence.
- **Worked around for this release:** the release harness
  (`run-sections.sh`, kept with the evidence) founds the fixture's guild
  over HTTP before the first section runs, and runs each section on its own
  so one abort cannot hide the rest. It waits 65 s between sections, because
  each section signs in again and the server allows 15 sign-ins a minute
  from one address (`AuthThrottle`). Without the pause later sections stop at
  the sign-in screen.
- **Not fixed (proposal):** `--seed-dev` should record the boss clears that
  match the gear it hands out (region 1 at least). That changes what several
  later checks see, so it needs one full, reviewed exercise pass of its own.
- **Consequence for this release.** Exercise results are judged against the
  baseline (`main`) run on an identical database copy: a check is a
  regression only if it passes on `main` and fails on the candidate.
- **Phase 2 (`68855874`).** `--seed-dev` now records the region-1 boss
  kill in the codex, which is the one gate the fixture's gear is behind.
  It founds "Dev Fixture Guild" through `GuildManagementEngine`, the same
  path a player takes, including the level-20 gate. Both steps are
  idempotent. Nothing skips game rules: the clear is the codex row the
  game itself writes on a kill. `DevFixtureInvariantTests` gained two
  tests. Every owned item must be wearable, and re-seeding must not add a
  second guild. The guild-founding workaround in the evidence script now
  turns itself off when the seed reports a guild.

### F10 - Server tests bind fixed ports 8081-8099 (P2, test infrastructure)

`HardenedEngineIntegrationTests` and `SustainedLoadTests` start real
listeners on fixed localhost ports. With the bot measurement on 8091 and the
sprint's own server on 8095, three tests failed with
`HttpListenerException ... conflicts with an existing registration`.
Re-run once the port was free: PASS (8095); the 8091 one waits for the
measurement to end. Proposal: take an ephemeral port per test. Meanwhile,
local servers should use ports outside 8081-8099 (`run-dev.ps1` uses 8080;
`measure.ps1` defaults to 8091 and collides).

### F11 - The documented restore drill could not work on the owner's PC (P2, FIXED in the runbook)

Production runs Postgres 17.11 and its dumps are archive format 1.16. The
local `folk-idle-db` is Postgres 16.14; `pg_restore` refuses with
`unsupported version (1.16) in file header`. The runbook now restores into a
throwaway `postgres:17-alpine` container. Drill done tonight: PASS.

### F12 - Dependency advisories (P2/P3, the high server one FIXED in phase 2)

- **Server:** `Microsoft.Extensions.Caching.Memory` 8.0.0 (transitive, through
  EF Core 8.0.4) - GHSA-qj66-m88j-hmgj, high. Fix: move EF Core and Npgsql to
  the latest 8.0.x patch, or pin `Microsoft.Extensions.Caching.Memory`
  8.0.1. A dependency bump needs its own full suite run; not done tonight.
- **Client runtime:** `npm audit --omit=dev` reports `devalue` (through
  `svelte`), high. It is **not in the shipped bundle** (searched `dist/`);
  it serves server-side rendering, which this client does not use.
- **Client tooling:** 18 advisories in total (5 critical: `@capacitor/android`
  and `@capacitor/ios` 8.5.0, `cross-spawn`, `vitest`/`tinypool`). They are
  build and test tools, not shipped code. Capacitor 8.5.1 is a patch bump and
  worth doing before the next APK; vitest 5 is a major bump.
- Nothing was auto-updated.
- **Phase 2 (`63468450`).** `Microsoft.Extensions.Caching.Memory` is pinned
  to 8.0.1, a patch release on the same major as EF Core 8.0.4. Build: 0
  warnings for the package. Targeted suites PASS (51 tests). The full
  suite is in the night run. Still flagged and **not changed**:
  - `System.Text.Json` 10.0.9 (GHSA-jhxf-6qff-p2jg, fixed in 10.0.16). It
    is a separate bump, proposed.
  - The test project's transitive `SSH.NET`, `System.Net.Http` 4.3.0 and
    `System.Text.RegularExpressions` 4.3.0. They are test-only.
  - The client tooling advisories.
- **`System.Text.Json`: the evidence the owner asked for (2026-12-10).
  Not updated.**
  - **Advisory.** GHSA-jhxf-6qff-p2jg = CVE-2026-128145, published
    2026-12-10 01:42 UTC. ".NET Denial of Service": validating crafted
    JSON or CBOR input can consume excessive CPU, so an unauthenticated
    attacker can cause a denial of service. CVSS 3.1 7.5 (High),
    `AV:N/AC:L/PR:N/UI:N`, CWE-407. Affected: `System.Text.Json` 10.0.0 to
    10.0.15 and 11.0.0. Fixed in 10.0.16 and 11.0.1. Announcement:
    dotnet/announcements#527.
  - **Why the server has a 10.x package.** `dotnet nuget why` shows it
    comes in two ways:
    - `Microsoft.Extensions.Configuration.Json` 10.0.9, a direct
      reference since the first commit (`e836bc79`, 2026-07-13);
    - `Microsoft.EntityFrameworkCore.Design` 8.0.4, through
      `Microsoft.Extensions.DependencyModel` 8.0.0, which needs 8.0 or
      later and so resolves to 10.0.9.
  - **It is the one that runs.** `FolkIdle.Server.deps.json` loads
    `lib/net8.0/System.Text.Json.dll` from the 10.0.9 package (assembly
    10.0.0.0), not the framework's own 8.0 copy. So production runs an
    affected version.
  - **The path is reachable.** The sign-in and registration routes
    (`NetworkBroadcastSystem.Auth.cs`) parse request bodies with
    `JsonDocument.Parse` before any authentication. The login throttle
    limits the rate but not the cost of one request.
  - **Compatibility with .NET 8.** 10.0.16 exists on NuGet and ships a
    `net8.0` build, as do `Microsoft.Extensions.Configuration.Json`
    10.0.16 and its dependencies. It is a patch release on the same line
    as today's 10.0.9.
  - **Options.**
    - A, recommended: pin `System.Text.Json` 10.0.16, one line, the same
      pattern as the `Caching.Memory` pin.
    - B: move `Microsoft.Extensions.Configuration.Json` to 10.0.16, which
      brings `System.Text.Json` 10.0.16 and four other
      `Microsoft.Extensions.Configuration.*` packages to 10.0.16.
    - C: drop to the 8.0 line. This is rejected, because .NET 8 is no
      longer patched (F20).
  - **Risks.** A patch release can still change behaviour at the edges,
    such as error messages or limits on malformed input. The server
    serialises every REST answer and every saved JSON column with it. So
    the bump needs its own commit and a full server suite, as the owner
    asked, and `exercise.mjs`, because the client reads those answers.

### F20 - .NET 8 reached end of support on 2026-11-10 (P1, platform, pre-existing)

Found while checking the advisory above.
- **Evidence.** Microsoft's release metadata for .NET 8
  (`release-metadata/8.0/releases.json`): `support-phase` "eol",
  `eol-date` 2026-11-10, last release 8.0.34 on 2026-11-10.
- **What uses it.** The server targets `net8.0`. Its image is built on
  `mcr.microsoft.com/dotnet/sdk:8.0` and runs on `aspnet:8.0`
  (`server/Dockerfile`). So production runs a runtime that receives no
  more security fixes.
- **Why the advisory does not mention .NET 8.** It lists only the
  serviced lines, 10 and 11. Whether .NET 8's own `System.Text.Json` has
  the same flaw is therefore unknown, not "no".
- **Proposal.** Move the server to .NET 10 (LTS, supported to November
  2028) as its own project, with its own branch, full suite, exercise and
  a staged deploy. Not part of this candidate.
- Blocks push: no. Blocks deploy: no, because the risk is the same as
  today's production. It is a priority for after the release.

### F13 - A Google-API-key-shaped string in a design document (P2 - CHECKED in phase 2: not an active key)

`IdleHraGDD/CombinedGDD.txt:2712`, committed in `e836bc79`, inside an example
JSON payload. Its value was not printed or used. If it was ever a real key,
it should be rotated in the Google console; if it is a placeholder, nothing
is needed. Owner check.
- **Phase 2.** The string was sent once to two free, read-only Google APIs.
  It went in the `x-goog-api-key` header and was not printed or logged.
  Both answered HTTP 400 `API_KEY_INVALID`. **It is not an active key, so
  no rotation is needed.** It still sits in `origin/main` history since
  2026-07-13. Replacing it with a placeholder in the document is optional
  and cosmetic. Nothing was changed or revoked.

### F14 - Old memory note: "STR/DEX/CON/LCK appears 31 times" (no defect)

30 of them are internal keys; the one visible string (Wiki search title) is
fixed in the candidate.

### F15 - Intermittent HTTP 401 errors in the browser console (P3, test signal, not investigated to the cause)

- `exercise.mjs` ends each section with "no unexpected console errors".
  In the per-section runs it failed at random with `Failed to load
  resource: the server responded with a status of 401 (Unauthorized)`: on
  `main` in forge, market, auto-eat and inheritance; on the candidate in
  inheritance and ancestors. Same code, different sections each run.
- Likely cause, not proven: each section signs the fixture in again, and the
  server evicts the previous session ("superseded by a new login" in the
  server log), so a request still in flight with the old token is refused.
  A player who signs in on a second device would see the same thing once.
- Not a regression (it fails on `main` too). Blocks push: no. Blocks
  deploy: no. Worth a look: if the client retries such a request after
  refreshing its token, the error is noise; if it does not, a screen can miss
  one load.

### F16 - `exercise.mjs` did not know a live event's introduction comes first (P2, test infrastructure, FIXED)

- `DailyLoginWindow` waits until a live event's one-time introduction has
  been closed (`introPending`). The Yule event went live on 2026-12-10, so a
  new account met the event's window after the guided minute, not the login
  week. The game did what it was designed to do.
- The new-player section waited for the login week alone, found none, and
  the introduction's scrim then swallowed the World Boss click. The section
  aborted on both `main` and the candidate **before the new player's first
  fight was checked** - the check the owner's third concern needs.
- Fixed in commit `643ac3e6` (test only). With it the section passes on both
  sides: 55 ok, 0 fail, including "a brand-new account wins its first fight
  with the starter kit" (codex kills 0 -> 1) and "a new account is met by the
  onboarding coach" with the larder as its first instruction.
- Lesson for the script: a check that waits for one specific window has to
  know every window the client may show before it. Seasonal events change
  that order for about a month a year.

### F17 - Two mobile checks are red during the Yule event, on `main` too (P3, test infrastructure, FIXED in phase 2)

- `check:safearea`: 33 of 66 screen/orientation pairs report "3 under a
  system bar", every portrait screen, identically on `main` and the
  candidate. A probe after sign-in found the cause: the event's decorative
  snow layer (`div.yule-snow`, `position: fixed`, full height,
  `pointer-events: none`). It sits under the status bar by design and
  covers nothing a player touches. The check does not skip decorative,
  non-interactive layers. Landscape: no findings.
- `check:mobile` signs in on its own and never closes the event's
  introduction, so its first Menu click times out behind the introduction's
  scrim, on both sides. Same class as F16.
- Not changed tonight. Proposal: have `safearea-check` ignore elements with
  `pointer-events: none` and `aria-hidden`, and have `mobile-check` sign in
  through `screens.mjs` (`signIn`, which already closes the introduction).
- Status: BASELINE FAILURE. Blocks push: no. Blocks deploy: no.
- **Phase 2 (`17cf1621`).** Both proposals were carried out.
  `safearea-check` skips a layer that is `aria-hidden` and
  `pointer-events: none` (the Yule snow), and still checks everything else.
  `mobile-check` signs in through `screens.mjs`. Once it got past the
  introduction it reported 5 overflows. All 5 were false: the plate
  ribbons on Home were measured with their padding and border, and
  Progress's tab row sits in a side-scroller (`overflow-x: auto`) that
  scrolls inside a page that does not. Both rules were corrected. Result
  on a fresh database: `check:safearea` 66 pairs, 0 findings (was 33).
  `check:mobile` reports "nothing overflows at 320, 360 or 414px". A
  negative control (a forced wrap) is still flagged.

### F18 - A late eviction notice can disconnect the NEWER session of the same account (P2, pre-existing, FIXED in phase 2)

Found in the bot measurement `measure-vw` (code `5a3cb4c9`, an ancestor of
`main`), confirmed by reading the code; not reproduced in a test.

- **Evidence.** From game hour 96 on, bot `casual6` met "logged in but no
  state arrived; reconnecting" at almost every login: 194 reconnects in
  storms of 8 to 21 attempts, at 96, 104, 112, 128, 136, 144, 152 and 160 h;
  `casual7` once (14, at 152 h). The server log has 211 "Session eviction:
  player N superseded by a new login" lines, 197 of them for one player.
  Every storm ended the same way: the bot was throttled (HTTP 429), which
  slowed it down, and the next login held. The storms began when the
  sprint's own test stacks loaded the PC (about 00:55), so delay makes it
  worse.
- **Mechanism (from the code).** Every WebSocket login calls
  `RedisPlayerSessionLock.ForceAcquireAndEvictAsync`, which publishes
  `"{playerId}:{newToken}"` on `session-evict`.
  `NetworkBroadcastSystem.HandleSessionEvictionMessage` disconnects whatever
  session is registered for that player if its token differs from the one in
  the notice. Nothing says which login is newer. If the notice of login N is
  handled after login N+1 has registered, it disconnects N+1.
  `ForceDisconnect(playerId)` removes the entry by key alone. It releases
  that session's lock and closes the socket with "token no longer valid".
  The web client reads that reason as "go to the sign-in screen", not as
  "reconnect". The bot reconnects at once, so its next notice can land late
  in the same way: a loop.
- **Who can meet it.** One account that signs in twice within the delivery
  delay of a Redis message: a reconnect straight after a dropped connection,
  two tabs or two devices. With today's handful of players and a lightly
  loaded box it is rare. Its symptom is a player sent back to sign in for
  no visible reason.
- **Proposal G (not implemented).** Make the notice carry the order of the
  logins (for example the acquire time, or a per-player counter in Redis),
  and evict only a session registered **before** that login. Remove the entry
  only if it is still the same session
  (`TryRemove(KeyValuePair)`), not by key alone. A regression test can
  deliver two notices out of order and assert the newer session survives.
  This touches the session and anti-multi-boxing path, so it should go
  through its own PR and a full suite run.
- **Possibly related:** F15 (intermittent 401s) and the run-2 exercise logs
  on the dev copy, which show the same storm of "superseded" and "[kick]"
  lines.
- Blocks push: no. Blocks deploy: no (unchanged from production).
- **Phase 2 fix (`86c9ac97`, `0b34c5cd`).**
  - Every forced login takes a per-player **generation** from Redis
    (`INCR lock:player:{id}:gen`). The notice now reads
    `"{playerId}:{token}:{generation}"`. A session whose own generation is
    at least the notice's ignores it and logs "ignored a late notice". A
    legacy two-part notice keeps the old token rule.
  - Registration and removal for one player run under a per-player gate.
    Removal is conditional (`TryRemove(KeyValuePair)`), so a retired
    session's cleanup can no longer remove its successor. The old
    session's Logout is queued **before** the new Login, so the simulation
    sees `Login, Logout, Login`, never `Login, Login, Logout`. Without that
    order, the late Logout took the new session's player out of the
    simulation. That is the "logged in but no state arrived" storm.
  - A login that loses to a newer one closes itself.
  - Tests: `SessionSupersedeTests`, 4 of 4, three runs in a row. They
    cover a replaced session's cleanup, a late notice sent directly and
    through Redis, a legacy notice, and six concurrent logins. With the old
    cleanup restored, 3 of the 4 fail.
  - **The follow-up was found only by a browser test.** A two-browser
    end-to-end run (`session-recovery.mjs` in the evidence folder) failed
    on `86c9ac97` alone: the newer tab got 0 frames in 10 s, and the run
    showed 13 takeovers and one split-brain. The client read the
    "Superseded" close as an ordinary drop, reconnected at once, and took
    the session back; the two tabs ping-ponged. `0b34c5cd` closes every
    "newer login" path with one reason (`SupersededCloseReason`). The
    client reads it as a new phase, `superseded`: the tab stays down and
    says "Playing somewhere else", with a **Play here** button. The same
    run then passed 9 of 9: no split-brain, no reconnect from the old tab
    in 30 s, and "Play here" moves the game back.
  - This is a visible behaviour change. A second tab or device no longer
    reconnects on its own. It is in the 1.148.0 release notes.

### F19 - Two tabs of one account can trigger split-brain compensation (P2, pre-existing on `main`, FIXED with F18)

Found in phase 2 by the same two-browser run, on the **baseline** `main`
(`0e36c63b`). It passed its checks, but in 60 s its server logged two
"Split-brain: player 1 db epoch N > session epoch N-1" lines. Each one
mailed `SplitBrainCompensationGold` (1000 gold, owner decision D1) and
discarded the session's unsaved state. The cause is the reconnect
ping-pong described under F18. Each takeover loads the player row while
the other session's flush is in flight. The candidate with `0b34c5cd`
logged none. On production this means: a player with the game open in two
places can be paid 1000 gold per incident and lose up to one checkpoint of
progress. Blocks push: no. Blocks deploy: no (fixed by the candidate).

## 3. Database and persistence

| Scenario | Result |
|---|---|
| Fresh database from zero (candidate `--migrate`) | PASS - 145 migrations, 101 tables, 9 s |
| Upgrade from the 2026-12-06 production backup (142 migrations) to the candidate | PASS - 98 tables, row counts unchanged; the 3 village tables created empty |
| Re-run `--migrate` on the 2026-12-09 production backup (already at 145) | PASS - no-op; all 101 tables' exact row counts identical before and after |
| Restore drill from the owner's off-box dump | PASS on Postgres 17 (F11) |
| Account deletion after village use | Village tables are purged (`AccountDeletion_RemovesEventDecorations` PASS); most other tables are not (F6) |
| Mixed versions during a deploy | No packet or migration change, so an old tab against the new server and the reverse speak the same protocol; the client's build-id check asks old tabs to reload |

The candidate adds no migration, so "upgrade with village / decorations /
paths / active construction queues" is the identity: those tables and rows
are untouched by deploying it. The restored 2026-12-09 backup contains real
village, decoration and queue rows, and the idempotent migrate kept every one.

## 4. Security and economy integrity

- Password hashing (PBKDF2) and `AuthThrottle`: unchanged since the previous
  audit judged them sound; not weakened.
- Concurrency: decoration purchases (4 racing buys for gold that pays for
  one), kind limits under a race, path strokes the gold covers only in part,
  two strokes racing for one stroke's gold, builder queue passes, and the
  layout save - all charge exactly once and leave no partial state. Each is
  a test in the candidate and PASSES.
- Path strokes run in one transaction with `FOR UPDATE` on the gold row; the
  in-memory gold is corrected through `InfrastructureUpdateQueue`, the same
  route the building upgrades use.
- Secret scan of tracked files and history: no live secret found; F13 is the
  one item for the owner. The root `docker-compose.yml` dev JWT differs
  from production (compared by hash only).
- Production environment switches that must never be set there are listed
  in the runbook (dev seed, dev tools, simulation clocks).

## 5. Proposals waiting for the owner

| # | Decision | Recommendation | State after phase 2 |
|---|---|---|---|
| A | F8: new accounts start with the "fish when the larder runs dry" order | Yes | **Approved 2026-12-10**, in the candidate (`24fe9cb7`) |
| B | F7: first fight with an empty larder | Option 1 | **Approved 2026-12-10**, in the candidate (`24fe9cb7`) |
| C | F6: complete account deletion | Yes, with the allow-list | Implemented and tested on `proposal/f6-complete-erasure` (`4da19c1e`); **waits for decisions R1-R7**; orphan cleanup not run |
| D | F9: seed the fixture's boss clears | Yes | Done (`68855874`) |
| E | F12: server dependency patch bump | Yes | `Caching.Memory` 8.0.1 done (`63468450`); `System.Text.Json` 10.0.16 proposed, not done |
| F | F13: key-shaped string | - | Checked: not an active key; no rotation |
| G | F18: a late eviction notice must not disconnect a newer session | Yes | Done (`86c9ac97`, `0b34c5cd`); changes what a second tab does |

## Appendix - account deletion coverage (finding F6)

Tables of a freshly migrated candidate database that carry a `PlayerId`
column, against what `CompliancePurgeEngine.ExecuteGdprPurgeAsync` deletes.

**Deleted by the purge (by name):** `MarketOrderRecords`, `PlayerCraftingSlots`, `PlayerDeviceRegistrations`, `PlayerRecords`, `PlayerRefreshTokens`, `VillageInfrastructures`, `VillageResidents`, `diamond_daily`, `gold_spend_daily`, `quest_line_claims`, `village_build_queue`, `village_decoration`, `village_layout`, `password_reset_tokens`
(`MarketOrderRecords` by `SellerId`, `PlayerRefreshTokens` by account).

**Never deleted (59):** `CommodityRecords`, `DailyQuestRecords`, `DelveRunRecords`, `DungeonProgress`, `EquipmentInstances`, `EventHorizonPremiumLedgers`, `Expeditions`, `GuildApplications`, `GuildContributionLedgers`, `GuildMembers`, `LootChestWeeks`, `LootChests`, `MailboxInstances`, `MarketEquipmentInstances`, `PlayerChroniclePasses`, `PlayerChronicleSeasons`, `PlayerLegacyLedgers`, `PlayerMissionCounters`, `PlayerMissionDays`, `PlayerProductionRegistries`, `PlayerRegionCompletions`, `PlayerRelationships`, `PlayerSegmentationProfiles`, `PlayerSkillUnlocks`, `PlayerWardrobes`, `PrimaryPurchaseLedgers`, `ProcessedTransactions`, `VillageStashInstances`, `account_penalties`, `boss_ascension_progress`, `boss_challenge_completions`, `characters`, `cosmetic_items`, `gold_income_daily`, `great_works_progress`, `loot_tier_daily_counts`, `material_flow_daily`, `monster_codex_entries`, `nav_progress`, `notable_item_events`, `pending_grants`, `player_achievements`, `player_build_presets`, `player_collection`, `player_funnel_events`, `player_gold_daily_high`, `player_inheritance_stats`, `player_lifetime_achievements`, `player_pets`, `player_race_masteries`, `player_race_unlocks`, `player_skill_tree`, `player_stat_samples`, `player_titles`, `player_world_boss_attempts`, `seasonal_boss_clears`, `split_brain_incidents`, `village_newcomers`, `world_boss_profiles`.

Candidates to KEEP on purpose, for the owner to decide: `PrimaryPurchaseLedgers`,
`ProcessedTransactions` (payments), `EventHorizonPremiumLedgers`,
`account_penalties` (anti-cheat history), `split_brain_incidents` (ops
diagnostics). Everything else is a player's own game state or history.
