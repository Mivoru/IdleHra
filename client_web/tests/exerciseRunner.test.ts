import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Modul: THE RUNNER MUST NOT BE ABLE TO TURN A FAILURE INTO SILENCE. It splits
// exercise.mjs over two stacks and repeats what failed; each way a red check
// could get lost on that path is written down here.

// Loaded by a computed name: the scripts are plain JavaScript without types.
const load = (name: string) => import(/* @vite-ignore */ `../scripts/${name}.mjs`);
const { TOGETHER, failOnlyChecks, notReached, sectionsIn, split, toRepeat, verdict, withPartners } = await load('exercise-plan');
const { isLocalDatabase, isLocalUrl } = await load('exercise-reset');

type Check = { section: string; name: string; ok: boolean; detail?: string };
type Finding = { section: string; name: string; detail: string; note?: string };

const scripts = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts');
const source = readFileSync(join(scripts, 'exercise.mjs'), 'utf8');
const sections = sectionsIn(source);

const run = (names: string[], results: Check[], more: Record<string, unknown> = {}) => ({
  stack: 'A',
  sections: names,
  report: {
    completed: true, crashedIn: null, error: null,
    entered: names, noisy: {}, results, skips: [], seconds: {}, totalSeconds: 1, ...more,
  },
});
const ok = (section: string, name = 'works'): Check => ({ section, name, ok: true });
const bad = (section: string, name = 'works'): Check => ({ section, name, ok: false, detail: 'why' });

describe('sharing the sections out', () => {
  it('finds the sections of the real script and gives each to exactly one stack', () => {
    expect(sections.length).toBeGreaterThan(20);
    const shares = split(sections, {}, 2);
    expect([...shares[0], ...shares[1]].sort()).toEqual([...sections].sort());
  });

  it('keeps sections that need each other together, in the order of the script', () => {
    for (const group of TOGETHER) for (const name of group) expect(sections).toContain(name);
    const share = split(sections, {}, 2).find((s: string[]) => s.includes('breeding'));
    for (const name of TOGETHER[0]) expect(share).toContain(name);
    expect(share).toEqual(sections.filter((n: string) => share.includes(n)));
    expect([...withPartners(['ancestors'])].sort()).toEqual([...TOGETHER[0]].sort());
  });

  it('balances by the measured times', () => {
    expect(split(['a', 'b', 'c'], { a: 100, b: 60, c: 50 }, 2, [])).toEqual([['a'], ['b', 'c']]);
    expect(split(['a', 'b'], {}, 1, [])).toEqual([['a', 'b']]);
  });
});

describe('what is run again', () => {
  it('repeats a section with a failed check and the one the script crashed in', () => {
    const crashed = run(['a', 'b', 'c'], [bad('a')], { completed: false, crashedIn: 'b', entered: ['a', 'b'] });
    expect(toRepeat(crashed)).toEqual(['a', 'b', 'c']);
    expect(notReached(crashed)).toEqual(['c']);
  });

  it('repeats the sections that made the noise an end check complains about', () => {
    expect(toRepeat(run(['a', 'b'], [ok('a'), ok('b'), bad('(end)')], { noisy: { a: ['TypeError'] } }))).toEqual(['a']);
  });

  it('repeats everything when a run left no report', () => {
    expect(toRepeat({ stack: 'A', sections: ['a'], report: null })).toEqual(['a']);
  });
});

describe('the verdict', () => {
  it('lists a check that passed the second time apart from the failures', () => {
    const v = verdict([run(['a'], [bad('a'), bad('a', 'other')])], [run(['a'], [ok('a'), bad('a', 'other')])]);
    expect(v.passedOnRepeat.map((f: Finding) => f.name)).toEqual(['works']);
    expect(v.failed.map((f: Finding) => [f.name, f.note])).toEqual([['other', 'failed twice']]);
  });

  it('does not clear a failure whose check did not come up again', () => {
    expect(verdict([run(['a'], [bad('a')])], [run(['a'], [ok('a', 'another')])]).failed).toHaveLength(1);
    expect(verdict([run(['a'], [bad('a')])], []).failed).toHaveLength(1);
  });

  it('clears a check that is only ever recorded as a failure when a clean repeat does not record it', () => {
    const only = failOnlyChecks("record('a', false, 'x'); record('b', ok, 'x'); record('b', false); record('it\\'s', false);");
    expect([...only]).toEqual(['a', "it's"]);
    expect(failOnlyChecks(source).has('the commission button opens once a piece and an affix are chosen')).toBe(true);
    const first = [run(['s'], [bad('s', 'a'), bad('s', 'b')])];
    const v = verdict(first, [run(['s'], [ok('s')])], ['s'], only);
    expect(v.passedOnRepeat.map((f: Finding) => f.name)).toEqual(['a']);
    expect(v.failed.map((f: Finding) => f.name)).toEqual(['b']);
    const skipped = run(['s'], [ok('s')], { skips: [{ section: 's', name: 'a' }] });
    expect(verdict([run(['s'], [bad('s', 'a')])], [skipped], ['s'], only).failed).toHaveLength(1);
  });

  it('counts a failure that appears only in the repeat', () => {
    const v = verdict([run(['a'], [bad('a')])], [run(['a'], [ok('a'), bad('a', 'new')])]);
    expect(v.failed.map((f: Finding) => f.note)).toEqual(['failed only in the repeat']);
  });

  it('reports a crash, a missing report and a section that checked nothing', () => {
    const crash = run(['a'], [], { completed: false, crashedIn: 'a', error: 'Timeout' });
    expect(verdict([crash], []).failed[0].detail).toBe('Timeout');
    expect(verdict([crash], [run(['a'], [ok('a')])]).passedOnRepeat).toHaveLength(1);
    expect(verdict([{ stack: 'A', sections: ['a'], report: null }], []).failed).toHaveLength(1);
    expect(verdict([run(['a', 'b'], [ok('a')])], []).failed[0].section).toBe('b');
  });
});

describe('a section that never ran', () => {
  it('is run again after a crash in the sign-in, and is a failure when it still did not run', () => {
    // Seen for real: the sign-in crashed, one section was repeated, and the
    // other three were neither run nor mentioned.
    const crash = run(['a', 'b'], [bad('(start)')], { completed: false, crashedIn: '(start)', entered: [], error: 'Timeout' });
    expect(toRepeat(crash)).toEqual(['a', 'b']);
    const v = verdict([crash], [run(['a'], [ok('(start)'), ok('a')])], ['a', 'b']);
    expect(v.failed.map((f: Finding) => [f.section, f.note])).toEqual([['b', 'never reached']]);
  });

  it('clears a sign-in check by a later process of the same stack, never by the other stack', () => {
    const crash = run([], [bad('(start)')], { completed: false, crashedIn: '(start)', entered: [], error: 'Timeout' });
    const next = run(['a'], [ok('(start)'), ok('a')]);
    expect(toRepeat(crash)).toEqual([]);
    expect(verdict([crash, next], [], ['a']).failed).toEqual([]);
    expect(verdict([crash, next], [], ['a']).passedOnRepeat).toHaveLength(2);
    expect(verdict([crash, { ...next, stack: 'B' }], [], ['a']).failed).toHaveLength(2);
  });
});

describe('only a dev server on this machine', () => {
  it('knows a local address and a local database from any other', () => {
    expect(isLocalUrl('http://localhost:5196/')).toBe(true);
    expect(isLocalUrl('https://folkidle.duckdns.org/')).toBe(false);
    expect(isLocalUrl('http://localhost.example.com/')).toBe(false);
    expect(isLocalDatabase(undefined)).toBe(true);
    expect(isLocalDatabase('Host=localhost;Database=x')).toBe(true);
    expect(isLocalDatabase('Database=x;Host=db.example.com;Username=y')).toBe(false);
    expect(isLocalDatabase('Database=x')).toBe(false);
  });
});
