# Release candidate 2026-12-16: `integration/rc-candidate-2026-12-16`

Written 2026-12-15, late evening, for the owner's brief "SPLIT-BRAIN FIX &
FINAL INTEGRATION CANDIDATE". It replaces `integration/rc-candidate-2026-12-15b`
(`a1eeb31c`), which stays as it is for reference. Status: **NO-GO** until a
GitHub CI run on this branch's exact HEAD is green and the owner approves.
Nothing has been pushed.

## What it is

`a1eeb31c` plus three fixes, each cherry-picked from its own branch with
`-x`. There were no conflicts.

| commit | from | what |
|---|---|---|
| base `a1eeb31c` | `integration/rc-candidate-2026-12-15b` | the RC (`1bde14b2`, 136 commits over production `0e36c63b`, including Morana's Chronicle season 2), STATS_TABLES `13d3b2de`, session R1/R2 and the F18 takeover (`a47d4354`, `7e1cf960`, `168ea5f3`, merge `8c7382c8`, `330e4dcb`), R-1 back-fill test and runbook (`8507d858`, `70d47d49`), the Ancestors provisioning check (`b01fa83d`), `RC_CANDIDATE_2026-12-15b.md` |
| H4 | `fix/asset-check-before-takeover` `66183983` | the asset-integrity check runs before the session takeover |
| H8 | `fix/hall-confirm-by-server` `1305b281` | the Hall reads a mark back from the server instead of trusting a 900 ms clock |
| F1 | `fix/split-brain-owner-session` `81cfde0b` | a refused payload disconnects its own connection, never a newer one; one login load at a time per player |
| this file | - | candidate description |

Not in it: signposts (`feat/endgame-signposts`, a separate gameplay release),
tiers 6-10, Variant B, any gold sink, fusion, drop-rate, reward or price change.
The split-brain compensation (1000 gold, once per database epoch) is
unchanged; see F2 in the release closure report.

## F1 in one paragraph

Two simultaneous logins of one account each loaded the player at the same
`LogicEpochCounter`. The newer login wrote first, so the superseded login's
copy became stale. That copy was still adopted, its flush was refused as a
split brain, and the refusal disconnected the NEWER login with the security
reason and mailed 1000 gold. On `a1eeb31c` the original race theory failed 7 of
30 repeats. 15 rounds of double login on one account produced 12 incidents and
12,000 gold. With F1 the race theory passes 30 of 30 with no split brain, and
the 15 rounds mail nothing. Each payload now carries the connection that
loaded it (`OwnerSessionId`), and every decision about that payload reaches
that connection only. A refused flush of the LIVE connection's payload still
disconnects it, exactly as before.

## Verification

The results on this branch's exact HEAD are recorded in
`docs/release/RELEASE_CLOSURE_REPORT_2026-12-15.md` ("Day run 4") on
`sprint/post-yule-2026-12`. They are not recorded here, because recording them
here would change the SHA that was tested.

## Deploy notes (unchanged from 15b)

Migrations over production: `AddFamilyChronicle`, `AddGuestAccountClaims`,
`AddPlayerIsTest`, `AddHouseholdHeadAndHeir`. `ops/oracle/docker-compose.yml`
gains log rotation and the erasure-journal bind mount (`./erasure`). The
runbook is `docs/release/DEPLOYMENT_RUNBOOK_2026_12.md`, which includes the R-1
back-fill after a return from rollback. F1 adds a field to the in-memory
`TickStatePayload`, so a node-migration dump from an older build is refused
with a retryable close. Production runs one replica, so this does not arise in
a normal deploy.
