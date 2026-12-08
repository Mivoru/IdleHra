#!/usr/bin/env bash
# Overnight regression for the village release (claude/village-release).
# Runs the full server suite, then `npm run exercise` against the release build
# and against origin/main, section by section, so a failure can be told apart
# as a regression or as something main already does. Long: run it overnight
# (owner rule), with the PC otherwise idle.
#
# Prerequisites: Docker up (Postgres + Redis containers), no FolkIdle.Server
# running from IdleHra-cards or IdleHra-vbuild, ports 8080 and 5173 free.
# It stops only processes started from those two checkouts.
# Usage: bash ops/village-release-overnight.sh [out-dir]
set -u
OUT="${1:-$HOME/village-release-overnight}"
CARDS=/c/Users/promi/skola2025/IdleHra-cards
MAIN=/c/Users/promi/skola2025/IdleHra-vbuild   # detached at origin/main
DB='Host=localhost;Database=folkidle_dev;Username=postgres;Password=postgres'
FLAGS="FOLKIDLE_WEB_ORIGINS=http://localhost:5173 FOLKIDLE_DB_CONN=$DB FOLKIDLE_DEV_TOOLS=1 FOLKIDLE_DELVE_DEEP=on FOLKIDLE_BOSS_MINIGAME=duel FOLKIDLE_NAV=on"
SECTIONS="home combat gathering world-boss the-delve dungeon nav character chest auto-eat village crafting forge breeding community guild market progress wiki potions inheritance ancestors new-player"
mkdir -p "$OUT"

echo "== server suite (release) $(date)"
( cd "$CARDS" && dotnet test server/FolkIdle.Server.Tests/FolkIdle.Server.Tests.csproj > "$OUT/suite-release.log" 2>&1 )
grep -E "Úspěšné!|Neúspěšné!|Passed!|Failed!" "$OUT/suite-release.log" | tail -1

run_exercise() {   # $1 = checkout, $2 = label
  local dir="$1" label="$2"
  ( cd "$dir" && dotnet build server/FolkIdle.Server/FolkIdle.Server.csproj > "$OUT/build-$label.log" 2>&1 )
  ( cd "$dir" && env $FLAGS dotnet run --no-build --project server/FolkIdle.Server/FolkIdle.Server.csproj -- --seed-dev > /dev/null 2>&1 ) || true
  ( cd "$dir" && env $FLAGS dotnet run --no-build --project server/FolkIdle.Server/FolkIdle.Server.csproj > "$OUT/server-$label.log" 2>&1 ) &
  local server=$!
  ( cd "$dir/client_web" && npx vite --port 5173 --strictPort > "$OUT/vite-$label.log" 2>&1 ) &
  local vite=$!
  until curl -s -o /dev/null http://localhost:8080/gamedata && curl -s -o /dev/null http://localhost:5173/; do sleep 3; done
  mkdir -p "$OUT/ex-$label"
  for s in $SECTIONS; do
    ( cd "$dir/client_web" && EXERCISE_ONLY=$s timeout 1200 node scripts/exercise.mjs > "$OUT/ex-$label/$s.log" 2>&1 )
    printf '%s\t%s\t%s\n' "$s" "$(grep -c '^ok' "$OUT/ex-$label/$s.log")" "$(grep -c '^FAIL' "$OUT/ex-$label/$s.log")" >> "$OUT/ex-$label/summary.tsv"
  done
  kill $server $vite 2>/dev/null
  # Only this checkout's server: another session's (Yule, :8095) must live.
  local name; name=$(basename "$dir")
  powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='FolkIdle.Server.exe' OR Name='node.exe' OR Name='esbuild.exe'\" | Where-Object { (\$_.CommandLine + ' ' + \$_.ExecutablePath) -like '*\\${name}\\*' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force }" > /dev/null 2>&1 || true
  sleep 5
}

echo "== exercise release $(date)"; run_exercise "$CARDS" release
echo "== exercise main $(date)";    run_exercise "$MAIN" main
echo "== done $(date)"
paste <(cut -f1-3 "$OUT/ex-release/summary.tsv") <(cut -f2-3 "$OUT/ex-main/summary.tsv")
