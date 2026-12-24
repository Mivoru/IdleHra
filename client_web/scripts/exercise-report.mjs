// Modul: THE MACHINE-READABLE HALF OF exercise.mjs. The runner
// (exercise-run.mjs) needs three things a log cannot give it reliably: which
// section a check belongs to, how long each section took, and whether the
// script reached its end. The file is written from the 'exit' event, so a
// crash half way still leaves what was proved so far, with `completed: false`
// and the error. Written only when EXERCISE_REPORT names a file.
import { writeFileSync } from 'node:fs';

/** Checks outside every section: the sign-in before the first, the artwork and console checks after the last. */
export const AT_START = '(start)';
export const AT_END = '(end)';

export function startReport(results, skips) {
  const seconds = {};
  const entered = [];
  const noisy = {};
  const startedAt = Date.now();
  let current = AT_START;
  let since = startedAt;
  let error = null;
  let completed = false;

  const close = () => {
    seconds[current] = (seconds[current] ?? 0) + (Date.now() - since) / 1000;
    since = Date.now();
  };

  // A monitor, not a handler: Node still prints the error and exits non-zero.
  process.on('uncaughtExceptionMonitor', (e) => { error = String(e?.stack ?? e).slice(0, 1500); });
  process.on('exit', (code) => {
    close();
    const file = process.env.EXERCISE_REPORT;
    if (!file) return;
    writeFileSync(file, JSON.stringify({
      completed, exitCode: code, error, crashedIn: completed ? null : current,
      totalSeconds: (Date.now() - startedAt) / 1000,
      seconds, entered, noisy, results, skips,
    }, null, 1));
  });

  return {
    get section() { return current; },
    /** Seconds since the start, to see which check a slow section spends its time on. */
    elapsed() { return Math.round((Date.now() - startedAt) / 100) / 10; },
    enter(name) {
      close();
      current = name;
      if (name !== AT_END && !entered.includes(name)) entered.push(name);
    },
    /** A console error or a 404. The checks for those come at the very end, so this is what names the section. */
    noise(message) { (noisy[current] ??= []).push(String(message).slice(0, 200)); },
    /** Called on the last line before the summary: everything ran. */
    finish() { completed = true; },
  };
}
