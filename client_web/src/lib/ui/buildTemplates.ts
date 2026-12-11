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

/**
 * Applies a build's attributes: return every placed point (the ordinary,
 * free respec), then place the build's numbers with the ordinary spend
 * command. A build wanting more points than the pool (fewer levels after a
 * rebirth) is scaled down evenly. Returns a note for the player, or null.
 */
export function applyAttributeSplit(
  target: Pick<BuildPreset, AttrKey>,
  values: Record<AttrKey, number>,
  unspent: number,
  attrs: readonly AttrDef[],
  cmds: AttributeCommands,
): string | null {
  if (attrs.every((a) => (values[a.key] ?? 0) === (target[a.key] ?? 0))) return null;
  const placed = attrs.reduce((sum, a) => sum + Math.max(0, (values[a.key] ?? 0) - a.start), 0);
  const pool = unspent + placed;
  const wanted = attrs.map((a) => Math.max(0, (target[a.key] ?? 0) - a.start));
  const total = wanted.reduce((x, y) => x + y, 0);
  const scale = total > pool && total > 0 ? pool / total : 1;
  const amounts = wanted.map((w) => Math.floor(w * scale));

  if (placed > 0) {
    const r = cmds.respec();
    if (!r.ok) return r.reason ?? 'The respec was refused.';
  }
  let left = pool;
  for (let i = 0; i < attrs.length; i++) {
    if (amounts[i] <= 0) continue;
    const r = cmds.spend(attrs[i].id, amounts[i], left);
    if (!r.ok) return r.reason ?? 'A point could not be placed.';
    left -= amounts[i];
  }
  return scale < 1 ? 'Not enough attribute points for all of it; placed what fits.' : null;
}
