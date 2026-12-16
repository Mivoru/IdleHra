import { describe, expect, it } from 'vitest';
import type { BuildTemplate } from '../src/lib/net/rest';
import { ATTRIBUTES } from '../src/lib/net/commands';
import { applyAttributeSplit, attributePool, templateValues, wallTemplateFor } from '../src/lib/ui/buildTemplates';

const T = (Key: string, M: number, F: number, V: number, L: number, FromRegion: number, ToRegion: number): BuildTemplate => ({
  Key, Name: Key, Why: '', MightPct: M, FinessePct: F, VigourPct: V, FortunePct: L, FromRegion, ToRegion,
});
const templates = [T('farm', 70, 30, 0, 0, 1, 5), T('wall', 40, 30, 30, 0, 2, 3), T('deep-wall', 40, 0, 60, 0, 4, 5)];
const starts = Object.fromEntries(ATTRIBUTES.map((a) => [a.key, a.start])) as Record<'STR' | 'DEX' | 'CON' | 'LCK', number>;

describe('build templates (masterplan P1-2)', () => {
  it('places the whole pool in the template split', () => {
    const v = templateValues(templates[1], 101, ATTRIBUTES);
    const placed = ATTRIBUTES.map((a) => v[a.key] - a.start);
    expect(placed.reduce((x, y) => x + y, 0)).toBe(101);
    expect(placed).toEqual([41, 30, 30, 0]);
  });

  it('counts placed and unspent points as the pool', () => {
    const values = { ...starts, STR: starts.STR + 10, CON: starts.CON + 5 };
    expect(attributePool(values, 7, ATTRIBUTES)).toBe(22);
  });

  it('names the wall template by region, and none for region 1', () => {
    expect(wallTemplateFor(1, templates)).toBeNull();
    expect(wallTemplateFor(3, templates)?.Key).toBe('wall');
    expect(wallTemplateFor(4, templates)?.Key).toBe('deep-wall');
  });
});

describe('applying a build uses the ordinary respec and spend commands only', () => {
  function recorder(respecOk = true) {
    const calls: string[] = [];
    return {
      calls,
      cmds: {
        respec: () => { calls.push('respec'); return respecOk ? { ok: true } : { ok: false, reason: 'refused' }; },
        spend: (id: number, n: number) => { calls.push(`spend ${id} ${n}`); return { ok: true }; },
      },
    };
  }

  it('returns every point through RespecAttributes, then spends the new split', () => {
    const values = { ...starts, STR: starts.STR + 20 };
    const target = templateValues(templates[0], 20, ATTRIBUTES);
    const r = recorder();
    expect(applyAttributeSplit(target, values, 0, ATTRIBUTES, r.cmds)).toBeNull();
    expect(r.calls).toEqual(['respec', 'spend 0 14', 'spend 1 6']);
  });

  it('skips the respec when nothing is placed, and does nothing for the same split', () => {
    const r = recorder();
    const target = templateValues(templates[1], 10, ATTRIBUTES);
    applyAttributeSplit(target, starts, 10, ATTRIBUTES, r.cmds);
    expect(r.calls[0]).toMatch(/^spend/);
    const again = recorder();
    expect(applyAttributeSplit(target, target, 0, ATTRIBUTES, again.cmds)).toBeNull();
    expect(again.calls).toEqual([]);
  });

  it('stops when the respec is refused - no point is placed around it', () => {
    const r = recorder(false);
    const values = { ...starts, STR: starts.STR + 20 };
    expect(applyAttributeSplit(templateValues(templates[2], 20, ATTRIBUTES), values, 0, ATTRIBUTES, r.cmds)).toBe('refused');
    expect(r.calls).toEqual(['respec']);
  });
});
