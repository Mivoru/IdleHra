// Modul: BUILD TEMPLATES AND APPLYING A BUILD (masterplan P1-2, 2026-12-11).
//
// The owner's condition: a preset never bypasses the respec rules or costs.
// So there is ONE way attributes change here - the ordinary RespecAttributes
// command, then the ordinary spend command, the same two a player presses by
// hand. Both functions below take those commands as arguments so a test can
// prove no other path is used. A template only computes numbers for an empty
// saved build; it never applies itself.
import type { BuildPreset, BuildTemplate } from '../net/rest';

export type AttrKey = 'STR' | 'DEX' | 'CON' | 'LCK';
export interface AttrDef {
  id: number;
  key: AttrKey;
  start: number;
}
export interface CommandOutcomeLike {
  ok: boolean;
  reason?: string;
}
export interface AttributeCommands {
  respec: () => CommandOutcomeLike;
  spend: (attributeId: number, amount: number, available: number) => CommandOutcomeLike;
}

function share(t: BuildTemplate, key: AttrKey): number {
  return key === 'STR' ? t.MightPct : key === 'DEX' ? t.FinessePct : key === 'CON' ? t.VigourPct : t.FortunePct;
}

/** Every point the character could place: unspent plus everything already placed. */
export function attributePool(values: Record<AttrKey, number>, unspent: number, attrs: readonly AttrDef[]): number {
  return unspent + attrs.reduce((sum, a) => sum + Math.max(0, (values[a.key] ?? 0) - a.start), 0);
}

/**
 * The attribute values a template asks for, from this character's pool.
 * Rounding remainders go to the largest share, so the whole pool is placed.
 */
export function templateValues(t: BuildTemplate, pool: number, attrs: readonly AttrDef[]): Record<AttrKey, number> {
  const placed = attrs.map((a) => Math.floor((pool * share(t, a.key)) / 100));
  const rest = pool - placed.reduce((x, y) => x + y, 0);
  let biggest = 0;
  attrs.forEach((a, i) => {
    if (share(t, a.key) > share(t, attrs[biggest].key)) biggest = i;
  });
  placed[biggest] += Math.max(0, rest);
  const out = {} as Record<AttrKey, number>;
  attrs.forEach((a, i) => (out[a.key] = a.start + placed[i]));
  return out;
}

/** The template the advisor names for a region boss's first clear, if any. */
export function wallTemplateFor(region: number, templates: readonly BuildTemplate[]): BuildTemplate | null {
  return templates.find((t) => t.Key !== 'farm' && region >= t.FromRegion && region <= t.ToRegion) ?? null;
}

export interface AttributePlan {
  /** Points to place in each attribute after the respec, in attrs order. */
  amounts: number[];
  /** The values the character ends at. */
  result: Record<AttrKey, number>;
  /** Points that stay unspent afterwards. */
  left: number;
  /** The build wants more points than the character has, so it was scaled down. */
  scaled: boolean;
}

/**
 * Where a build's attributes would end up. A build wanting more points than
 * the pool (fewer levels after a rebirth) is scaled down evenly. The preview
 * and the apply step both read this, so they cannot disagree.
 */
export function planAttributes(
  target: Pick<BuildPreset, AttrKey>,
  values: Record<AttrKey, number>,
  unspent: number,
  attrs: readonly AttrDef[],
): AttributePlan {
  const pool = attributePool(values, unspent, attrs);
  const wanted = attrs.map((a) => Math.max(0, (target[a.key] ?? 0) - a.start));
  const total = wanted.reduce((x, y) => x + y, 0);
  const scaled = total > pool;
  const amounts = wanted.map((w) => (scaled ? Math.floor((w * pool) / total) : w));
  const result = {} as Record<AttrKey, number>;
  attrs.forEach((a, i) => (result[a.key] = a.start + amounts[i]));
  return { amounts, result, left: pool - amounts.reduce((x, y) => x + y, 0), scaled };
}

/**
 * Applies a build's attributes: return every placed point (the ordinary,
 * free respec), then place the plan's numbers with the ordinary spend
 * command. Returns why it was refused, or null. Null means SENT, not done.
 */
export function applyAttributeSplit(
  target: Pick<BuildPreset, AttrKey>,
  values: Record<AttrKey, number>,
  unspent: number,
  attrs: readonly AttrDef[],
  cmds: AttributeCommands,
): string | null {
  const { amounts, result } = planAttributes(target, values, unspent, attrs);
  if (attrs.every((a) => (values[a.key] ?? 0) === result[a.key])) return null;

  if (attrs.some((a) => (values[a.key] ?? 0) > a.start)) {
    const r = cmds.respec();
    if (!r.ok) return r.reason ?? 'The respec was refused.';
  }
  let left = attributePool(values, unspent, attrs);
  for (let i = 0; i < attrs.length; i++) {
    if (amounts[i] <= 0) continue;
    const r = cmds.spend(attrs[i].id, amounts[i], left);
    if (!r.ok) return r.reason ?? 'A point could not be placed.';
    left -= amounts[i];
  }
  return null;
}
