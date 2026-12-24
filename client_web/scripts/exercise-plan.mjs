// The decisions behind exercise-run.mjs, kept free of processes and files so
// tests/exerciseRunner.test.ts can check them: which sections exist, how they
// are shared out, and what the results of two passes add up to.
import { AT_END, AT_START } from './exercise-report.mjs';

// Modul: SECTIONS THAT MUST SHARE A STACK AND A PROCESS. Ancestors looks for
// the child Breeding bred (a variable in the script) and fields the member it
// left on the bench; Progress reads the deeds of that same family. Every other
// section makes the state it needs, which is what EXERCISE_ONLY relies on.
export const TOGETHER = [['breeding', 'progress', 'ancestors']];

/** Assumed for a section nobody has timed yet. */
export const UNKNOWN_SECONDS = 45;

/** The section names in the order the script runs them. */
export function sectionsIn(source) {
  const found = [...source.matchAll(/^if \(want\('([^']+)'\)\) \{/gm)].map((m) => m[1]);
  return [...new Set(found)];
}

/** Checks the script records with a literal `false` and nowhere else: they exist only as failures. */
export function failOnlyChecks(source) {
  const outcomes = new Map();
  for (const [, , name, outcome] of source.matchAll(/\brecord\(\s*(['"])((?:\\.|(?!\1).)*)\1\s*,\s*(false\b)?/g)) {
    const key = name.replace(/\\(.)/g, '$1');
    outcomes.set(key, (outcomes.get(key) ?? true) && outcome === 'false');
  }
  return new Set([...outcomes].filter(([, only]) => only).map(([name]) => name));
}

/** The sections plus whatever has to run with them. */
export function withPartners(names, together = TOGETHER) {
  const all = new Set(names);
  for (const group of together) if (group.some((n) => all.has(n))) group.forEach((n) => all.add(n));
  return all;
}

/** Shares the sections out, longest first to the stack with the least to do. Each share keeps the script's order. */
export function split(names, seconds, stackCount, together = TOGETHER) {
  const cost = (n) => seconds[n] ?? UNKNOWN_SECONDS;
  const units = [];
  const placed = new Set();
  for (const name of names) {
    if (placed.has(name)) continue;
    const unit = (together.find((g) => g.includes(name)) ?? [name]).filter((n) => names.includes(n));
    unit.forEach((n) => placed.add(n));
    units.push({ unit, cost: unit.reduce((sum, n) => sum + cost(n), 0) });
  }
  units.sort((a, b) => b.cost - a.cost);
  const shares = Array.from({ length: stackCount }, () => ({ names: [], cost: 0 }));
  for (const { unit, cost: c } of units) {
    const lightest = shares.reduce((a, b) => (b.cost < a.cost ? b : a));
    lightest.names.push(...unit);
    lightest.cost += c;
  }
  return shares.map((s) => names.filter((n) => s.names.includes(n)));
}

/** Asked for but never entered: the script stopped before them, so they have not had a first run yet. */
export function notReached(run) {
  return run.sections.filter((n) => !run.report?.entered.includes(n));
}

/** What a run leaves to do: sections it never got to, sections with a failed check, the one it crashed in, and the ones behind an end check. */
export function toRepeat(run) {
  const again = new Set();
  const { report } = run;
  if (!report) return run.sections;
  // Still here means even a fresh process did not get to them.
  notReached(run).forEach((n) => again.add(n));
  for (const r of report.results) if (!r.ok && run.sections.includes(r.section)) again.add(r.section);
  if (!report.completed && run.sections.includes(report.crashedIn)) again.add(report.crashedIn);
  if (report.results.some((r) => !r.ok && r.section === AT_END)) {
    // The console and 404 checks come last but speak for every section, so the
    // ones that made noise run again; with none named, the last one does (the
    // artwork check looks at the screen that section left open).
    const noisy = Object.keys(report.noisy).filter((n) => run.sections.includes(n));
    (noisy.length > 0 ? noisy : report.entered.slice(-1)).forEach((n) => again.add(n));
  }
  // The sign-in belongs to no section; any section repeats it.
  if (again.size === 0 && report.results.some((r) => !r.ok && r.section === AT_START)) again.add(run.sections[0]);
  return run.sections.filter((n) => again.has(n));
}

const failuresOf = (run) => {
  const list = (run.report?.results ?? []).filter((r) => !r.ok).map((r) => ({ section: r.section, name: r.name, detail: r.detail ?? '' }));
  if (run.report?.completed) {
    const ran = new Set([...run.report.results, ...run.report.skips].map((r) => r.section));
    for (const n of run.sections) if (!ran.has(n)) list.push({ section: n, name: `the ${n} section checks something`, detail: 'it recorded no result at all' });
  } else {
    const where = run.report?.crashedIn ?? AT_START;
    const why = run.timedOut ? 'the run was stopped at its time limit' : (run.report?.error ?? 'the script ended without a report').split('\n')[0];
    list.push({ section: where, name: `the script gets through ${where}`, detail: why });
  }
  return list;
};

/**
 * One verdict from the first pass and the repeat.
 *
 * Modul: A FAILURE IS CLEARED ONLY BY THE SAME CHECK PASSING. A check that did
 * not come up again - skipped, renamed by its own detail, or behind a new
 * crash - has not been shown to work, so it stays failed. A check that fails
 * only in the repeat is a failure too.
 */
export function verdict(first, repeats, names = [], onlyWhenFailing = new Set()) {
  const failed = [];
  const passedOnRepeat = [];
  const later = repeats.flatMap((run) => failuresOf(run).map((f) => ({ ...f, stack: run.stack })));
  const repeatedFine = (f, i) => {
    // The sign-in is walked through by every process, so a later one of the
    // same stack repeats its checks too.
    const again = f.section === AT_START ? [...repeats, ...first.slice(i + 1).filter((run) => run.stack === first[i].stack)] : repeats;
    if (f.name === `the script gets through ${f.section}`) {
      return again.some(({ report }) => {
        if (!report || report.crashedIn === f.section) return false;
        if (f.section === AT_START) return report.entered.length > 0;
        return f.section === AT_END ? report.completed : report.entered.includes(f.section);
      });
    }
    const same = again.flatMap((run) => run.report?.results ?? []).filter((r) => r.section === f.section && r.name === f.name);
    if (same.length > 0) return same.every((r) => r.ok);
    // Not seen again proves something only for a check that is written down
    // when it fails and at no other time.
    return onlyWhenFailing.has(f.name) && repeats.some(({ report }) =>
      report?.entered.includes(f.section) && report.crashedIn !== f.section && !report.skips.some((k) => k.name === f.name));
  };
  const key = (f) => `${f.section}|${f.name}`;
  const seen = new Set();
  for (const [i, run] of first.entries()) {
    for (const f of failuresOf(run)) {
      const entry = { ...f, stack: run.stack };
      if (repeatedFine(f, i)) {
        passedOnRepeat.push(entry);
      } else {
        const again = later.find((l) => key(l) === key(f));
        failed.push({ ...entry, note: again ? 'failed twice' : 'did not come up again in the repeat' });
      }
      seen.add(key(f));
    }
  }
  for (const f of later) if (!seen.has(key(f))) failed.push({ ...f, note: 'failed only in the repeat' });
  // The last net: whatever went wrong above, a section that was asked for and
  // never entered is a failure, not an absence.
  const entered = new Set([...first, ...repeats].flatMap((run) => run.report?.entered ?? []));
  for (const n of names) if (!entered.has(n)) failed.push({ section: n, name: `the ${n} section runs`, detail: '', stack: '-', note: 'never reached' });
  return { failed, passedOnRepeat };
}
