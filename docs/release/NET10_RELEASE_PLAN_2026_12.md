# .NET 10 release plan (after RC13), 2026-12-13

**Status: plan.** The spike branch is `spike/p0-5-net10-rc13`. Nothing is
pushed, merged or deployed. This is a separate release after RC13, not part
of it.

## Why now

- .NET 8 left support on 2026-11-10. The December 2026 servicing release
  (8 December, 26 CVEs) patched .NET 10 and 11, not .NET 8. Production runs
  the `aspnet:8.0` image (8.0.34 on 2026-12-13), and those fixes will never
  reach it.
- .NET 10 is LTS, supported until 2028-11-14.
- .NET 11 is the newer major version, but it is STS. For a long-lived
  backend the owner prefers the LTS (review of 2026-12-13), so this plan
  does not take .NET 11 just because it is newer.

## Versions (checked 2026-12-13; the owner confirmed them at Microsoft the same day)

Target: SDK **10.0.405**, runtime **10.0.16** (both released 2026-12-08),
and every Microsoft package at **10.0.16**.


| Item | Current | In the spike | Action |
|---|---|---|---|
| Runtime | 10.0.16 (2026-12-08) | the image's `aspnet:10.0` resolved to 10.0.16 | none; record the image digest at deploy |
| SDK | bands 10.0.405 and 10.0.116 | `global.json` 10.0.301, `rollForward: latestFeature` | install 10.0.405 locally; pin `global.json` to `10.0.405` (or leave `latestFeature` from 10.0.400). CI `setup-dotnet` `10.0.x` already takes the newest |
| EF Core / System.Text.Json / Extensions | 10.0.16 | 10.0.16 | none |
| `Microsoft.Extensions.Configuration.Json` | 10.0.16 | 10.0.16 since `340377d4` (was 10.0.9) | done |
| Npgsql.EntityFrameworkCore.PostgreSQL | 10.0.x | 10.0.4 | check for a newer 10.0.x on the day; take it only with a test run |
| Local SDK and runtime on this PC | SDK 10.0.405, runtime 10.0.16 | **SDK 10.0.301, runtime 10.0.9** installed | install both (needs the owner's go-ahead, it changes the machine), or local tests run on an older patch than production |
| Container images | `sdk:10.0`, `aspnet:10.0` | `server/Dockerfile` and, since `340377d4`, `server/FolkIdle.Server/Dockerfile` (`10.0-alpine`) | record the resolved digests at deploy |

## Already verified on RC13 (2026-12-13, `e3569ee6`)

- Build: 0 errors. EF reports no pending model changes.
- Server suite 2644/0/4 in 9.5 min (net8: 11.4 min). Note: on this PC it
  ran on runtime 10.0.9.
- Live sections new-player 57/0, combat 42/0, ancestors 72/0, chest 53/0.
- Production image on `aspnet:10.0` (runtime 10.0.16), Postgres 17 + Redis:
  - starts in 6 s and migrates 150;
  - creates the journal on the bind mount;
  - guest login returns 200;
  - a restart is a no-op migration;
  - the negative control (no journal path) refuses to start.

## Fixed on the spike today

`f3a0f897`: three tools named the `bin/*/net8.0` folder by hand.

- `generate-protocol.mjs` would read an old net8.0 build on any machine
  that still had one, and write a wrong protocol without failing. This
  worktree had both folders.
- `measure.ps1` and `night-lockstep-validation.ps1` would run stale net8
  binaries: the "measure.ps1 runs stale bin/Release" trap again.

`340377d4`, found by a second sweep for `8.0` across the repository:
- **`server/FolkIdle.Server/Dockerfile` still built on `sdk:8.0-alpine`.**
  CI's image job (`DOCKERFILE_PATH`) builds from this file, and so does
  the root `docker-compose.yml`. With every project on `net10.0`, the
  first push would have failed at the image step. Production builds from
  `server/Dockerfile`, which the spike had already moved. Both are on
  10.0 now. Verified: the image builds, has ASP.NET Core 10.0.16, and
  `--dump-protocol` runs in it.
- `Microsoft.Extensions.Configuration.Json` 10.0.9 became 10.0.16. The
  build is clean, and the erasure journal and migration discovery tests
  pass 10/10.
- The remaining `8.0` hits are history in `docs/` and `IdleHraGDD/`, and
  the unrelated `@capacitor/*` 8.x npm packages.

## Still to do before it is a release candidate

1. Rebase the spike onto the final RC13 (with the F6 preflight). Resolve
   `Program.cs` and the csproj files; nothing else overlaps.
2. Do the remaining version actions above. Install SDK 10.0.405 and
   runtime 10.0.16 on this PC, with the owner's go-ahead, then pin
   `global.json` to 10.0.405. Configuration.Json is done.
3. Run the full verification on the rebased SHA, overnight:
   - full suite and vitest;
   - `npm run build`;
   - all exercise sections, one by one and in order;
   - the geometry checks;
   - migrations on Postgres 17 (empty, previous schema, volume);
   - the production image start and its negative control.
4. Run one bot measurement night (`measure.ps1`, Release build) against a
   net8 baseline. The tick loop and the offline simulation are the
   CPU-heavy parts, so compare their timing.
5. Check that the GitHub Actions runner image has the SDK
   (`setup-dotnet@v6` with `10.0.x`). The test job and the image job
   must both pass on the branch before any merge. The image job builds
   `server/FolkIdle.Server/Dockerfile`; production builds
   `server/Dockerfile`. Test both.
6. `CLAUDE.md`, `server/CLAUDE.md` and the skills do not name net8.0
   (checked). The `guard_stale_build.py` hook matches `FolkIdle.Server.exe`
   by name, so it needs no change. Update the release documents that
   describe the stack (`RELEASE_TEST_RESULTS`, the audit notes) when the
   release is written.

## Deploy and rollback

- **Deploy:** as any release (runbook). The image changes its base. The
  schema does not change, because the spike adds no migration.
- **Rollback:** the RC13 (net8) image on the same database. No schema
  difference, so this is a plain image swap. Test it once: the net8 image
  on a database the net10 image has used.
- **Box:** the first deploy pulls about 100 MB of new base layers. Check
  free disk on the box before the deploy.

## Recommendation

Ship it as its own release one to two weeks after RC13, once RC13 has run
cleanly in production. Do not fold it into RC13: two independent changes in
one deploy make a fault harder to place.
