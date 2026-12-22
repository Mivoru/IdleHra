# FolkIdle

An idle/incremental RPG. A **C# server owns the entire simulation** and a
**Svelte web client renders it**. The client is a WebSocket peer, not a game —
it decides nothing. Any change to what the game *does* is a server change.

Live at https://folkidle.duckdns.org (and https://92-5-0-94.sslip.io, same
Oracle Ampere box). Postgres runs on the same box since 2026-09-25, as the
`postgres` compose service. It moved off Supabase because of the egress
quota. Backups are `ops/oracle/backup-db.sh`, run nightly from cron on the
box, and the owner's PC copies them to `D:\FolkIdleBackups` with the
scheduled task "FolkIdle backup pull" (`ops/oracle/pull-backups.ps1`). The
Supabase project is a frozen pre-move copy, so do not read production state
from it.

## Layout

| Path | What |
|---|---|
| `server/FolkIdle.Server/` | The game server. `Domain/` split into `Combat`, `Economy`, `Progression`, `Social`, `Shared`; `Engine/` is still flat. |
| `server/FolkIdle.Server.Tests/` | xUnit + Testcontainers (a real Postgres 16 per collection). |
| `server/GameData/*.json` | Content: monsters, items, gathering nodes, skills, balance, localizations. |
| `server/FolkIdle.Bots/` | Playtest bots: headless guests that play the game on a dev server sped up with `FOLKIDLE_TICK_SPEED`, and write when each milestone was reached. See its README. Dev box only. |
| `client_web/` | **The client players actually run.** Svelte 5 + Vite, screens in `src/routes/`. |
| `client/` | Retired Unity project. **Do not write C# here.** Kept only for artwork/audio the web client fetches from the server. |
| `docs/architecture/` | The real documentation. See below. |
| `ops/oracle/` | Deployment: docker compose + Caddy on the Oracle box. |
| `scratch/` | One-shot patch scripts committed by accident. Not part of the build. |

There is **no `.sln`** — always target a `.csproj`.

## Commands

```powershell
.\run-dev.ps1        # the whole local stack; opens http://localhost:5173
```

See the `run-stack` skill for what that script does and what to check when it
doesn't come up.

```powershell
# Build / test  (stop the running server first — see rules)
dotnet build server/FolkIdle.Server/FolkIdle.Server.csproj
dotnet test  server/FolkIdle.Server.Tests/FolkIdle.Server.Tests.csproj   # needs Docker

# Client
cd client_web
npm run check          # svelte-check, raw — exits 1 on the 4-error baseline
npm run check:ratchet  # the same, failing only if the count GROWS
npm run build          # protocol + sprites, ratcheted check, then builds
npm run exercise       # THE verification — see below
npm run smoke:screens  # weaker: proves screens render
npm run check:clipping # content cut off, every screen × 3 widths
npm run check:overlap  # controls buried under other controls
npm run check:touch    # controls too small for a thumb, 390px
npm run check:perf     # main-thread cost with the CPU throttled 4x
npm run check:safearea # anything under a phone's status bar or gesture bar
npm run generate:icons # rasterise the app icons from resources/*.svg
```

They all read `FOLKIDLE_E2E_BASE`, but only **`smoke:screens` is safe to aim at
production** — it signs in as a throwaway guest and only navigates. `exercise`
*spends* (items, villagers, affix rerolls) and the geometry checks sign in as
the dev fixture, which does not exist in production; those are dev-box tools.
They share the screen list in `client_web/scripts/screens.mjs` — add a
destination there, once.

Dev fixture login: `dev@folkidle.local` / `FolkIdleDev123!`. Seeding it (if
never seeded on this machine) is covered by the `run-stack` skill.

## Rules that are load-bearing

**The GitHub repository is PUBLIC.** Commits, PR texts and docs are readable by
anyone the moment they are pushed. Describe a security or exploit fix neutrally
until it is deployed, and never commit a key, a player's data or a review that
lists open holes.

Rules that only matter on one side live beside the code: `server/CLAUDE.md` and
`client_web/CLAUDE.md` load when you work in that directory. The ones below
cross both, or are prohibitions that must always be in view.

**Verify gameplay with `npm run exercise`, not with smoke tests.** A screen
full of buttons that all silently do nothing renders perfectly, and
`smoke:screens` will pass it. `exercise.mjs` clicks things and asserts the
world *changed* — the inventory shrank, the affix moved. This project's worst
shipped defects were all "the output side was never wired", and this script is
what catches that class. Point it elsewhere with `FOLKIDLE_E2E_BASE`.

**Stop the running server before `dotnet build`.** A server holding the output
directory makes the build *succeed* while producing a stale DLL, so the next
run is the previous build with none of your changes in it. `run-dev.ps1` kills
`dotnet` for exactly this reason.

**`dotnet test` needs a working Docker daemon.** Without it the whole suite
fails at once with `PostgresTestFixture` NullReferenceExceptions, which looks
nothing like a code error. Check Docker before debugging a mass failure.
It breaks often on this machine, and `docker ps` can still answer while it
is broken, so read the first exception rather than the count. The two
faces it shows, and the recovery that fixed both (2026-10-30):

- `stat /var/lib/docker/overlay2/...: input/output error` from
  `InspectImageAsync`: hundreds of tests fail in seconds.
- `docker desktop start` then fails with `preparing block device /dev/sdd:
  ... device or resource busy`: the WSL data disk is still held.

```powershell
docker desktop stop; wsl --shutdown; Start-Sleep -Seconds 5
docker desktop start --timeout 240; docker ps
```

`wsl --shutdown` is the step a plain stop/start lacks. Never repair it
destructively (no `docker system prune`, no resetting or unregistering the
`docker-desktop` distro, no deleting the data disk): the dev database lives
there. If this recovery fails, restart the PC.

**Never hand-write a wire type.** `client_web/src/lib/net/protocol.generated.ts`
is generated from the server's own `--dump-protocol`. Change a packet struct →
run `npm run generate:protocol`. A hand-mirrored `StateUpdatePacket` would be
the biggest two-sources-of-truth surface in the repo, and drift between two
copies of one truth is this codebase's dominant bug class.

**There are ELEVEN equipment slots, not eight.** 0-7 are the combat slots and
**8 Axe, 9 Pickaxe, 10 Rod** are tools. Every list that stopped at eight has
been a bug — a worn tool rendering as an empty slot, one axe counting across
the whole roster, a fixture that could not dress them. Grep for
`EquippedRingId`: it is the last of the eight, so every truncated list ends
there.

**The wire carries combat EVENTS now, and the health bars have honest
maximums.** `ResponseCombatEventPacket` reports each resolved blow - hit, miss,
the monster's reply, lifesteal, kill - dispatched off the tick like loot drops.
It exists because the snapshot stream cannot describe a fast fight: measured,
`CurrentMonsterHp` took *one* value across 27 consecutive snapshots, because a
geared character kills an early monster between two samples. Anything that wants
to show what happened in a fight reads the feed; do not add a second inference
from a health difference. `stores/damage.ts` reads the feed too - its snapshot
inference was deleted rather than kept as a fallback, because two sources for
one truth is this codebase's dominant bug class.

**An INDEX on the wire is a two-sources-of-truth surface.** Auto-reroll's
"stop on stat" travels as a 1-based index into `AffixRegistry.Definitions`
because `ClientCommandPacket` is fixed-layout, so the client's
`KNOWN_AFFIX_IDS` is that ordering written down twice. Ten of its twelve entries
had drifted: picking crit chance sent the index the server reads as
`range_dmg_pct`, weapon-only, so the run was refused before it rolled once and
the feature looked dead. `serverMirrors.test.ts` compares the two element by
element now. An ordered list that crosses the wire as a position needs a
mechanical guard, not a comment.

**Grep for a WRITER as well as a reader.** The recurring "computed but never
consumed" trap has an inverse that is just as bad: `IsAffixLocked` was read in
ten places - reroll, fusion, the validator, both removal paths - and set to true
by nothing, so none of it could ever run. A thoroughly wired read side is not
evidence a feature exists.

**If a screen looks empty on the dev fixture, suspect the fixture.** It has
silently lacked a building, a lineage row and character sexes before now, none
of which log anything. `DevFixtureInvariantTests` is where that suspicion gets
written down.

**The fixture cannot verify the new-player experience, by construction.** It is
level 40, geared, stocked and an *admin* — so it has already done everything
onboarding asks and is allowed everything the client asks about. It hid a closed
entrance for as long as it existed: a brand-new account that followed
onboarding's own first instruction died to the first monster in the game and the
tutorial stalled there forever. Anything a new player meets has to be checked by
registering one; `exercise.mjs` does that in its own browser context at the end.

**A check that spends fixture state passes once and fails forever.** Three
`exercise.mjs` steps had been red on a working game for a long time because they
marked a flag nothing clears, re-equipped the item already worn, or consumed the
last villager a later step needed. Make a check round-trip and restore what it
touched. The villager pool refills only on an explicit `--seed-dev`, which is
idempotent — re-seed when the breeding or village steps report a spent pool.

## Code intelligence

Language servers cover C#, TypeScript and Svelte. For "who calls this" or
"where is this read and written", use the LSP tool's `findReferences` before
grep: it does not confuse a symbol with a comment or a same-named field. The
first C# query in a session takes about 25 s while the projects load. Grep is
still right for strings, SQL, JSON slugs and anything that crosses the wire,
because no language server connects the C# side to the TypeScript side.

After editing a `.svelte` file, run the `svelte-autofixer` tool on it (or
`npx @sveltejs/mcp svelte-autofixer <file>`). It catches Svelte 5 mistakes that
`svelte-check` accepts. It does not replace `npm run exercise`.

The global `typescript` package must stay on 5.x: version 7 ships no
`tsserver.js`, and the TypeScript language server then fails to start.

## Conventions

- **`// Modul:` comments** (1600+ of them) explain *why*, especially where
  something is counter-intuitive or was a bug once. Match this when you write
  non-obvious code. Don't add ordinary restate-the-code comments.
- **Four pre-existing `svelte-check` errors are not a regression** — `defend`,
  `attackShard`, `takeTurn` and `damageDelta` in `GuildOps.svelte`, the
  handlers of the Guild War UI that was hidden rather than removed. Deleting
  them is a product decision (Guild Wars is on the roadmap), not a cleanup.
  Treat the count as a weak guard: it sat at 9 for a long time and silently
  turned over into a different 9. The ratchet lives in
  `client_web/scripts/typecheck-ratchet.mjs`, and CI and `npm run build` both
  call it — it used to be a shell block inside `deploy.yml` and nowhere else,
  which is why `npm run build` chained raw `svelte-check`, exited 1 on the
  baseline, and had been BROKEN ON EVERY MACHINE for months, taking
  `npm run sync` and `npm run build:android` down with it.
- Prose in the repo is English. `docs/CHANGELOG_ANTIGRAVITY.md` and
  `docs/guild_buffs_and_donations.md` are Czech and written by a different
  tool; the Czech changelog lags git and is not authoritative.
- Recorded test counts in the docs disagree (182 / 341 / 470 appear in
  different places). Run the suite; don't quote a number from a document.

## What is enforced for you

Three hooks in `.claude/hooks/` (Python — this machine has no `jq`) make the
rules above mechanical rather than remembered:

| Hook | Fires | Does |
|---|---|---|
| `guard_stale_build.py` | before any shell command | **Blocks** `dotnet build`/`dotnet test` while `FolkIdle.Server.exe` runs |
| `packet_struct_guard.py` | after editing a wire struct | Reminds you about the size guard and `generate:protocol` |
| `validate_content.py` | after editing `server/GameData/*.json` | **Blocks** on validation failure |

Both blocking hooks fail OPEN — if the check itself cannot run, the work
proceeds. A guard with no workaround is worse than the trap it guards.

CI (`.github/workflows/deploy.yml`) gates the image push on both the server
suite and a `client` job that runs `generate-protocol.mjs --check`. That check
is the mechanical answer to packet drift; treat a failure there as "someone
changed a struct and did not regenerate", not as a flaky step.

## Where the documentation is

- **`docs/architecture/NEXT_STEPS_BACKLOG.md`** — the living handoff. Read the
  top ~145 lines first: the current state, what's open, and "Standing traps".
  It's 134 KB; do not read it whole.
- `docs/architecture/CURRENT_IMPLEMENTATION_STATE.md` — technical layout, tick
  architecture, table-name overrides, known dead code.
- `docs/architecture/LONG_GAME_SPEC.md` — cross-season progression. §6 is
  status, §7 says which balance is deliberately left alone.
- **`docs/TASK_BOARD.md`** — the next block of work: seven scoped tasks with
  acceptance criteria. Several are half-built already, so read the "what is
  actually true" section of a task before estimating it.
- `docs/FUTURE_PLANS.md` — ideas only, nothing committed.
- `ops/oracle/README.md` — deployment, and the two firewalls that both must be
  open.

Update the relevant doc when a structural change lands. A half-built system
that looks finished is how this project has shipped its worst defects.

## Deploying

See the `deploy` skill for the full procedure — **notably, `git pull` does
not work on the box** (its remote has no credentials there); the skill
documents pushing over SSH instead.

**Migrations run on the container ENTRYPOINT (`--migrate && exec ...`), not on
app start** — so deploys apply them, and `run-dev.ps1` does not. After adding a
migration, apply it locally by hand or the next sign-in hangs with no shell
while `/gamedata` still answers 200:

```powershell
$env:FOLKIDLE_DB_CONN='Host=localhost;Database=folkidle_dev;Username=postgres;Password=postgres'
dotnet run --project server/FolkIdle.Server/FolkIdle.Server.csproj --migrate
```

Some migrations are not additive.
