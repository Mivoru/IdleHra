"""Village builders and build queue: what a measurement run did with them.

Usage:
    python analyze-village.py <run folder> [<run folder> ...]

Reads, per run folder (measure.ps1 output):
  - server.log      the [village-build] lines (VillageManagementEngine.LogBuild)
  - run.json        GameStartUtc and Hours (written by the bots)
  - village.json    the builder and queue flags of the run (written by measure.ps1)
  - milestones.csv  the bot names
and the run's database (folkidle_measure_<tag>, in the folk-idle-db container)
for which player id is which bot: DeviceId "bot-<prefix>-<n>" is the bot whose
name ends in <n>.

Per bot it reports, for the game time of the run:
  - when Town Hall 3..7 finished (game hours)
  - upgrades finished
  - builder utilisation: busy builder-hours / available builder-hours
  - idle builder time split into "the queue held something" (waiting for
    materials, gold or the Town Hall ceiling) and "nothing was planned"
    (no queue, or an empty one - the time a player who is away loses)
  - the average and the largest queue length

Then the median per persona, and one table across all runs, so variants A-E
read side by side. Medians of hours are over the bots that got there; the
"n" column says how many did.
"""
import json
import re
import statistics
import subprocess
import sys
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

TOWN_HALL = 9
TH_LEVELS = [3, 4, 5, 6, 7]
LINE = re.compile(r"\[village-build\] (\w+) p=(\d+) b=(\d+) lvl=(\d+) start=(-?\d+) end=(-?\d+) via=(\S+) queued=(-?\d+)")


def parse_builders(flag):
    """Mirror of VillageBuilders.ParseBuilders."""
    flag = (flag or "").strip()
    if not flag:
        return 1, 1, 0
    parts = [p.strip() for p in flag.split(",")]
    try:
        base = int(parts[0])
    except ValueError:
        return 1, 1, 0
    if len(parts) == 1:
        return base, base, 0
    unlocked, at = (int(x.strip()) for x in parts[1].split("@"))
    return base, unlocked, at


def builders_for(rules, town_hall):
    base, unlocked, at = rules
    return unlocked if at > 0 and town_hall >= at else base


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def player_names(folder, tag):
    names = set()
    with open(folder / "milestones.csv", encoding="utf-8") as f:
        next(f)
        for line in f:
            names.add(line.split(",")[0])
    by_number = {}
    for name in names:
        m = re.search(r"(\d+)$", name)
        if m:
            by_number[int(m.group(1))] = name
    db = f"folkidle_measure_{tag}"
    out = subprocess.run(
        ["docker", "exec", "folk-idle-db", "psql", "-U", "postgres", "-d", db, "-At", "-c",
         'select "Id", "DeviceId" from "PlayerRecords"'],
        capture_output=True, text=True, check=True).stdout
    ids = {}
    for row in out.splitlines():
        pid, device = row.split("|", 1)
        m = re.search(r"-(\d+)$", device or "")
        if m and int(m.group(1)) in by_number:
            ids[int(pid)] = by_number[int(m.group(1))]
    return ids


def analyse(folder):
    folder = Path(folder)
    run = read_json(folder / "run.json")
    village = read_json(folder / "village.json") if (folder / "village.json").exists() else {}
    tag = village.get("Tag") or re.match(r"measure-(\w+?)-\d", folder.name).group(1)
    rules = parse_builders(village.get("VillageBuilders", "1"))
    queue_on = str(village.get("VillageQueue", "off")).lower() in ("on", "1")
    t0 = int(datetime.fromisoformat(run["GameStartUtc"].replace("Z", "+00:00")).astimezone(timezone.utc).timestamp())
    t_end = t0 + int(float(run.get("GameHoursRun") or run["Hours"]) * 3600)
    names = player_names(folder, tag)

    events = defaultdict(list)  # player -> [(time, kind, building, level, start, end)]
    with open(folder / "server.log", encoding="utf-8", errors="replace") as f:
        for line in f:
            m = LINE.search(line)
            if not m:
                continue
            kind, p, b, lvl, start, end, via, queued = m.groups()
            events[int(p)].append((kind, int(b), int(lvl), int(start), int(end), via, int(queued)))

    bots = {}
    for pid, evs in events.items():
        name = names.get(pid, f"player{pid}")
        # Timeline points: (time, delta_active, delta_queue, town_hall_level_or_None)
        points = []
        th_done = {}
        finished = 0
        for kind, b, lvl, start, end, via, queued in evs:
            if kind == "start":
                points.append((start, +1, 0, None))
                if end <= t_end:
                    points.append((end, -1, 0, lvl if b == TOWN_HALL else None))
                    finished += 1
                    if b == TOWN_HALL and lvl not in th_done:
                        th_done[lvl] = (end - t0) / 3600
                if via == "queue":
                    points.append((start, 0, -1, None))
            elif kind == "queued":
                points.append((start, 0, +1, None))
            elif kind in ("unqueued", "dropped"):
                points.append((start, 0, -1, None))
        points.sort(key=lambda x: (x[0], -x[1]))

        busy = idle_queued = idle_empty = queue_area = 0.0
        active = queue = town_hall = max_queue = 0
        t = t0
        for time, d_active, d_queue, th in points + [(t_end, 0, 0, None)]:
            time = min(max(time, t0), t_end)
            span = time - t
            if span > 0:
                cap = builders_for(rules, town_hall)
                used = min(active, cap)
                busy += used * span
                if queue > 0:
                    idle_queued += (cap - used) * span
                else:
                    idle_empty += (cap - used) * span
                queue_area += queue * span
                t = time
            active += d_active
            queue = max(0, queue + d_queue)
            max_queue = max(max_queue, queue)
            if th is not None:
                town_hall = max(town_hall, th)
        available = busy + idle_queued + idle_empty
        # Why queued entries waited: a "wait" line (2026-12-09 builds on) opens
        # a reason for (building); the entry's next event of any kind closes it.
        waits = defaultdict(float)
        open_wait = {}
        for kind, b, lvl, start, end, via, queued in sorted(evs, key=lambda e: e[3]):
            if b in open_wait:
                since, reason = open_wait.pop(b)
                waits[reason] += max(0, min(start, t_end) - since)
            if kind == "wait":
                open_wait[b] = (max(start, t0), via)
        for since, reason in open_wait.values():
            waits[reason] += max(0, t_end - since)
        bots[name] = {
            "th": th_done,
            "finished": finished,
            "util": busy / available if available else 0,
            "idle_queued": idle_queued / available if available else 0,
            "idle_empty": idle_empty / available if available else 0,
            "avg_queue": queue_area / (t_end - t0),
            "max_queue": max_queue,
            "waits": dict(waits),
        }
    label = f"{folder.name} (builders {village.get('VillageBuilders', '1')}, queue {'on' if queue_on else 'off'})"
    return label, bots


def persona(name):
    return re.sub(r"\d+$", "", name)


def summarise(bots):
    by = defaultdict(list)
    for name, b in bots.items():
        by[persona(name)].append(b)
    rows = {}
    for p, items in sorted(by.items()):
        row = {"bots": len(items)}
        for lvl in TH_LEVELS:
            hours = [b["th"][lvl] for b in items if lvl in b["th"]]
            row[f"TH{lvl}"] = (statistics.median(hours) if hours else None, len(hours))
        for key in ("finished", "util", "idle_queued", "idle_empty", "avg_queue", "max_queue"):
            row[key] = statistics.median(b[key] for b in items)
        total = {r: sum(b["waits"].get(r, 0) for b in items) for r in ("gold", "materials", "ceiling")}
        row["waits"] = total
        rows[p] = row
    return rows


def fmt_th(value):
    hours, n = value
    return "-" if hours is None else f"{hours:.0f} h ({n})"


def main(folders):
    print("| run | persona | TH3 | TH4 | TH5 | TH6 | TH7 | upgrades | builders busy | idle, queue held work | idle, nothing planned | avg queue | max queue |")
    print("|---|---|---|---|---|---|---|---:|---:|---:|---:|---:|---:|")
    for folder in folders:
        label, bots = analyse(folder)
        for p, row in summarise(bots).items():
            print(f"| {label} | {p} ({row['bots']}) | " + " | ".join(fmt_th(row[f'TH{l}']) for l in TH_LEVELS)
                  + f" | {row['finished']:.0f} | {row['util']:.0%} | {row['idle_queued']:.0%} | {row['idle_empty']:.0%}"
                  + f" | {row['avg_queue']:.1f} | {row['max_queue']:.0f} |")
    print()
    print("TH hours are medians over the bots that got there; (n) is how many did.")
    print("Builder percentages are of the builder-hours available, which grow with the Town Hall under 2,3@6.")
    print()
    print("Why queued upgrades waited (entry-hours, summed over the persona's bots; runs from 2026-12-09 on log it):")
    print()
    print("| run | persona | gold | materials | Town Hall ceiling |")
    print("|---|---|---:|---:|---:|")
    for folder in folders:
        label, bots = analyse(folder)
        for p, row in summarise(bots).items():
            w = row["waits"]
            total = sum(w.values())
            if total == 0:
                continue
            print(f"| {label} | {p} | " + " | ".join(f"{w[r] / 3600:.0f} h ({w[r] / total:.0%})" for r in ("gold", "materials", "ceiling")) + " |")
    return


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    main(sys.argv[1:])
