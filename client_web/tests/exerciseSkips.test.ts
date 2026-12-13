import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Modul: A SKIP IS NEVER AN OK (2026-12-13, owner review of the RC13 night).
// exercise.mjs printed "ok" for 23 checks that did not run: record(name, true)
// with the reason in the name or the detail. One was the guest-claim section,
// which reported 20 ok while it never claimed. skip() is the only way to say
// "did not run" now. This test reads the script and fails on any record()
// whose outcome is the literal `true`, unless the check is listed below with
// the reason a constant is honest there.
const ALLOWED_LITERAL_TRUE = new Map<string, string>([
  ['sign in with the dev fixture', 'recorded after the sign-in above succeeded; a failed sign-in exits first'],
  ['a listed piece shows under My orders', 'inside the branch where the orders API returned the listed order'],
  ['benched members can be fielded', 'inside the branch where the Hall lists a benched member; the fielding is asserted after it'],
]);

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, '..', 'scripts', 'exercise.mjs'), 'utf8');

/** Every record(...) call: its first two top-level arguments, as written. */
function recordCalls(text: string): { name: string; outcome: string; line: number }[] {
  const calls: { name: string; outcome: string; line: number }[] = [];
  const opener = /(^|[^.\w])record\(/g;
  let match: RegExpExecArray | null;
  while ((match = opener.exec(text))) {
    let i = match.index + match[0].length;
    const args: string[] = [];
    let current = '';
    let depth = 0;
    let quote: string | null = null;
    for (; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        current += c;
        if (c === '\\') { current += text[++i]; continue; }
        if (c === quote) quote = null;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') { quote = c; current += c; continue; }
      if (c === '(' || c === '[' || c === '{') depth++;
      if (c === ')' || c === ']' || c === '}') {
        if (depth === 0) break;
        depth--;
      }
      if (c === ',' && depth === 0) { args.push(current.trim()); current = ''; continue; }
      current += c;
    }
    args.push(current.trim());
    const line = text.slice(0, match.index).split('\n').length;
    calls.push({ name: args[0] ?? '', outcome: args[1] ?? '', line });
  }
  return calls;
}

const unquote = (s: string) => s.replace(/^['"`]|['"`]$/g, '');

describe('exercise.mjs reports a check that did not run as a skip', () => {
  const calls = recordCalls(source).filter((c) => !c.name.startsWith('name'));

  it('finds the record() calls it is checking', () => {
    expect(calls.length).toBeGreaterThan(400);
  });

  it('never records a literal true outside the allowed list', () => {
    const offenders = calls
      .filter((c) => c.outcome === 'true' && !ALLOWED_LITERAL_TRUE.has(unquote(c.name)))
      .map((c) => `line ${c.line}: ${c.name}`);
    expect(offenders).toEqual([]);
  });

  it('never names a recorded check as skipped', () => {
    // "(skipped: why)", "... skipped)" or a name ending in "skipped" - the
    // old disguise. A game word stays legal: "skipped ones included" names
    // quest steps the player skipped.
    const offenders = calls
      .filter((c) => /\(skipped|skipped\s*[:)]|skipped\s*['"`]$/i.test(c.name))
      .map((c) => `line ${c.line}: ${c.name}`);
    expect(offenders).toEqual([]);
  });

  it('keeps the allowed list honest: every entry is still recorded with a literal true', () => {
    for (const name of ALLOWED_LITERAL_TRUE.keys()) {
      expect(calls.some((c) => unquote(c.name) === name && c.outcome === 'true'), name).toBe(true);
    }
  });

  it('counts skips apart from passes in the summary', () => {
    expect(source).toMatch(/checks passed, \$\{failed\.length\} failed, \$\{skips\.length\} skipped \(not counted\)/);
  });
});
