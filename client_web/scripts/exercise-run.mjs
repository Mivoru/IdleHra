// Runs exercise.mjs over one or more local dev stacks and prints one result.
//
//   npm run exercise:all                      every section
//   npm run exercise:all -- market,chest      these sections (and their partners)
//   npm run exercise:all -- --save-times      also store the section times
//
// Each stack is a client, a server, a database and a Redis of its own, all on
// this machine. Name them in client_web/exercise-stacks.local (git ignores
// *.local), or in the file EXERCISE_STACKS points at:
//
//   [{ "name": "A", "base": "http://localhost:5196/", "api": "http://localhost:8096",
//      "env": { "FOLKIDLE_DB_CONN": "Host=localhost;...", "FOLKIDLE_E2E_SERVER_LOG": "C:/logs/a.log" } }]
//
// Without that file there is one stack, taken from the same variables
// exercise.mjs reads. The stacks must be up: this starts no server.
//
// The sections are shared out by their measured times (exercise-times.json).
// Every process starts by putting the fixture back (exercise-reset.mjs). The
// sections with a failure run once more, from that clean state; a check that
// then passes is listed as "passed on repeat", never dropped. Exit code 1 when
// a check stays failed. Logs and reports are kept in the folder it prints.
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { isLocalDatabase, isLocalUrl } from './exercise-reset.mjs';
import { failOnlyChecks, notReached, sectionsIn, split, toRepeat, verdict, withPartners } from './exercise-plan.mjs';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const SCRIPT = here('./exercise.mjs');
const TIMES = here('./exercise-times.json');
const TIME_LIMIT_MS = 40 * 60 * 1000;

const args = process.argv.slice(2);
const saveTimes = args.includes('--save-times');
const asked = args.filter((a) => !a.startsWith('--')).join(',').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

function stop(message) {
  console.error(message);
  process.exit(2);
}

function loadStacks() {
  const file = process.env.EXERCISE_STACKS || here('../exercise-stacks.local');
  const stacks = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : process.env.EXERCISE_STACKS
      ? stop(`EXERCISE_STACKS names ${file}, which does not exist.`)
      : [{ name: 'local', base: process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/', api: process.env.FOLKIDLE_E2E_API ?? 'http://localhost:8080' }];
  for (const s of stacks) {
    // The run spends, resets and seeds. That is for a dev box only.
    if (!isLocalUrl(s.base) || !isLocalUrl(s.api)) stop(`Refused: stack ${s.name} is not on this machine (${s.base}, ${s.api}).`);
    if (!isLocalDatabase(s.env?.FOLKIDLE_DB_CONN ?? process.env.FOLKIDLE_DB_CONN)) stop(`Refused: stack ${s.name} names a database on another machine.`);
  }
  if (new Set(stacks.map((s) => s.api)).size !== stacks.length) stop('Refused: two stacks share one server, so they would play on the same account.');
  return stacks;
}

const stacks = loadStacks();
const source = readFileSync(SCRIPT, 'utf8');
const known = sectionsIn(source);
const unknown = asked.filter((n) => !known.includes(n));
if (unknown.length > 0) stop(`No such section: ${unknown.join(', ')}. There are: ${known.join(', ')}`);
const wanted = asked.length > 0 ? withPartners(asked) : new Set(known);
const names = known.filter((n) => wanted.has(n));
const times = existsSync(TIMES) ? JSON.parse(readFileSync(TIMES, 'utf8')) : {};

for (const s of stacks) {
  for (const url of [s.base, new URL('/healthz', s.api).href]) {
    // A client that was just started answers its first request slowly.
    let up = false;
    for (const until = Date.now() + 90000; !up && Date.now() < until;) {
      up = await fetch(url, { signal: AbortSignal.timeout(15000) }).then((r) => r.ok).catch(() => false);
      if (!up) await new Promise((r) => setTimeout(r, 1000));
    }
    if (!up) stop(`Stack ${s.name} is not up: ${url} does not answer.`);
  }
}

const outDir = process.env.EXERCISE_OUT ?? mkdtempSync(join(tmpdir(), 'folkidle-exercise-'));
mkdirSync(outDir, { recursive: true });
const startedAt = Date.now();
const minutes = (ms) => `${(ms / 60000).toFixed(1)} min`;
console.log(`exercise: ${names.length} sections on ${stacks.length} stack(s), logs in ${outDir}`);

let runCount = 0;
const running = new Set();
process.on('exit', () => { for (const child of running) child.kill(); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));

function runOnce(stack, sections, label) {
  const id = `${String(++runCount).padStart(2, '0')}-${stack.name}-${label}`;
  const reportFile = join(outDir, `${id}.json`);
  console.log(`[${stack.name}] ${label}: ${sections.join(', ')}`);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT], {
      env: {
        ...process.env,
        ...stack.env,
        FOLKIDLE_E2E_BASE: stack.base,
        FOLKIDLE_E2E_API: stack.api,
        EXERCISE_ONLY: sections.join(','),
        EXERCISE_REPORT: reportFile,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    running.add(child);
    const log = createWriteStream(join(outDir, `${id}.log`));
    let timedOut = false;
    const limit = setTimeout(() => { timedOut = true; child.kill(); }, TIME_LIMIT_MS);
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on('line', (line) => {
        log.write(`${line}\n`);
        if (/^(FAIL|seed  WARNING|reset |tidy )/.test(line)) console.log(`[${stack.name}] ${line.slice(0, 220)}`);
      });
    }
    child.on('close', () => {
      clearTimeout(limit);
      running.delete(child);
      log.end();
      const report = existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, 'utf8')) : null;
      resolve({ stack: stack.name, sections, report, timedOut });
    });
  });
}

/** All the sections of one share; after a crash the ones behind it get their run in a new process. */
async function runShare(stack, sections, label) {
  const runs = [];
  let left = sections;
  let retried = false;
  while (left.length > 0) {
    const run = await runOnce(stack, left, label);
    runs.push(run);
    const next = notReached(run);
    if (next.length === 0) break;
    // It fell over before its first section. One more try right away: left for
    // the repeat, the whole share would wait until the other stack is done.
    if (next.length === left.length) {
      if (retried) break;
      retried = true;
    }
    left = next;
    run.sections = run.sections.filter((n) => !next.includes(n));
  }
  return runs;
}

const pass = async (sections, label) =>
  (await Promise.all(split(sections, times, stacks.length).map((share, i) => runShare(stacks[i], share, label)))).flat();

const first = await pass(names, 'run');
const firstTook = Date.now() - startedAt;
const failing = withPartners(first.flatMap(toRepeat));
const repeats = failing.size > 0 ? await pass(names.filter((n) => failing.has(n)), 'repeat') : [];
const { failed, passedOnRepeat } = verdict(first, repeats, names, failOnlyChecks(source));

const seconds = {};
for (const run of first) for (const [n, s] of Object.entries(run.report?.seconds ?? {})) if (known.includes(n)) seconds[n] = Math.round(s);
if (saveTimes) writeFileSync(TIMES, `${JSON.stringify(Object.fromEntries(known.map((n) => [n, seconds[n] ?? times[n]])), null, 2)}\n`);

const line = (f) => `  [${f.stack}] ${f.section}: ${f.name}${f.detail ? ` - ${String(f.detail).slice(0, 300)}` : ''}`;
console.log('');
if (failed.length > 0) {
  console.log(`FAILED (${failed.length}):`);
  for (const f of failed) console.log(`${line(f)} (${f.note})`);
}
if (passedOnRepeat.length > 0) {
  console.log(`PASSED ON REPEAT (${passedOnRepeat.length}) - failed first, passed from a clean state:`);
  for (const f of passedOnRepeat) console.log(line(f));
}
const skips = first.flatMap((run) => (run.report?.skips ?? []).map((k) => ({ ...k, stack: run.stack })));
if (skips.length > 0) {
  console.log(`Not run (${skips.length}, not counted):`);
  for (const k of skips) console.log(`  [${k.stack}] ${k.section}: ${k.name} - ${k.reason}`);
}
console.log('Section times (s): ' + Object.entries(seconds).sort((a, b) => b[1] - a[1]).map(([n, s]) => `${n} ${s}`).join(', '));
for (const s of stacks) {
  const total = first.filter((r) => r.stack === s.name).reduce((sum, r) => sum + (r.report?.totalSeconds ?? 0), 0);
  console.log(`Stack ${s.name}: ${minutes(total * 1000)} in the first pass`);
}
const checks = first.reduce((sum, r) => sum + (r.report?.results.length ?? 0), 0);
console.log(`\n${checks} checks: ${failed.length} failed, ${passedOnRepeat.length} passed on repeat, ${skips.length} not run. `
  + `${minutes(firstTook)}${repeats.length > 0 ? ` + ${minutes(Date.now() - startedAt - firstTook)} repeat` : ''}`);
// exitCode, not exit(): the log files are still being flushed.
process.exitCode = failed.length > 0 ? 1 : 0;
