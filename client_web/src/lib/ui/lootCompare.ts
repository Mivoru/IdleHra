import type { ContentRegistry } from '../net/content';
import type { WornPiece } from '../net/rest';
import { ATTRIBUTES, equipRequirement } from '../net/commands';
import { powerMultiplier, rarityName } from './rarity';
import { EQUIPMENT_SLOTS, resolveSlotIndex } from './slots';
import { TOOL_TIERS } from './wikiData';

/*
 * Modul: TASK 49 - "is this drop better than what I wear?", answered on the
 * loot row itself. Pure, so the arithmetic is tested without a browser.
 *
 * Compares BASE power only, scaled by quality exactly as EquipmentSlotEngine
 * scales it. Affixes are deliberately left out: they are a vector of unlike
 * stats (crit, lifesteal, gathering speed) with no honest single sum, and a
 * line that folded them in would have to invent the exchange rate. The line
 * says what it measures - ATK, DEF and the rarity step - and nothing more.
 */

export interface PieceTotals {
  attack: number;
  defense: number;
}

export interface DropComparison {
  slotIndex: number;
  slotLabel: string;
  attackDelta: number;
  defenseDelta: number;
  /** Drop tier minus the worn piece's tier; the drop's own tier on an empty slot. */
  tierStep: number;
  /**
   * Tools only (slots 8-10), else null: the drop's TOOL tier (the wood,
   * 1-10) minus the worn tool's. A tool has no ATK or DEF, so without this
   * the comparison fell to rarity alone and called a Rare Birch axe an
   * upgrade over a Common Voidbark one.
   */
  toolTierStep: number | null;
  worn: WornPiece | null;
}

/** C#'s Math.Round, which rounds a midpoint to EVEN - JS rounds it up. */
function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (Math.abs(diff - 0.5) > 1e-9) return Math.round(value);
  return floor % 2 === 0 ? floor : floor + 1;
}

export function pieceTotals(registry: ContentRegistry | null, baseItemId: string, qualityTier: number): PieceTotals {
  const item = registry?.itemsByBaseId.get(baseItemId);
  if (!item) return { attack: 0, defense: 0 };
  const scale = powerMultiplier(qualityTier);
  return {
    attack: roundHalfEven(Number(item.FlatAttackPower ?? 0) * scale),
    defense: roundHalfEven(Number(item.FlatDefenseRating ?? 0) * scale),
  };
}

/**
 * ContentRegistry.GetToolTier: the leading wood token, longest first
 * ("golden_birch_" before "birch_"). 0 for a starter tool ("normal_"), null for
 * anything that is not a tool.
 */
export function toolTierOf(baseItemId: string): number | null {
  if (!baseItemId.endsWith('_tool')) return null;
  const tier = [...TOOL_TIERS].sort((a, b) => b.slug.length - a.slug.length).find((t) => baseItemId.startsWith(`${t.slug}_`));
  return tier ? tier.tier : 0;
}

export function compareDrop(
  registry: ContentRegistry | null,
  baseItemId: string,
  qualityTier: number,
  worn: readonly WornPiece[],
): DropComparison | null {
  const slotIndex = resolveSlotIndex(baseItemId);
  if (slotIndex < 0) return null;

  const current = worn.find((p) => p.SlotIndex === slotIndex) ?? null;
  const next = pieceTotals(registry, baseItemId, qualityTier);
  const now = current ? pieceTotals(registry, current.BaseItemId, current.QualityTier) : { attack: 0, defense: 0 };

  return {
    slotIndex,
    slotLabel: EQUIPMENT_SLOTS.find((s) => s.index === slotIndex)?.label ?? 'Slot',
    attackDelta: next.attack - now.attack,
    defenseDelta: next.defense - now.defense,
    tierStep: qualityTier - (current?.QualityTier ?? 0),
    toolTierStep: toolStep(baseItemId, current),
    worn: current,
  };
}

function toolStep(baseItemId: string, current: WornPiece | null): number | null {
  const next = toolTierOf(baseItemId);
  if (next === null) return null;
  return next - (current ? (toolTierOf(current.BaseItemId) ?? 0) : 0);
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0';
}

/**
 * Which of these dropped pieces the player no longer has, going by the last
 * inventory any screen loaded. Instance ids only grow, so a piece newer than
 * everything in that inventory may simply have dropped after it was read: it
 * is left alone, and the server answers for it.
 */
export function gonePieces(ids: readonly number[], owned: readonly { Id: number }[] | undefined): Set<number> {
  if (!owned) return new Set();
  const have = new Set<number>();
  let newest = 0;
  for (const piece of owned) {
    have.add(piece.Id);
    if (piece.Id > newest) newest = piece.Id;
  }
  return new Set(ids.filter((id) => id < newest && !have.has(id)));
}

/** One line: "+12 ATK · −3 DEF · 2 tiers above your Rare". */
export function comparisonLine(c: DropComparison): string {
  const parts: string[] = [];
  if (c.attackDelta !== 0) parts.push(`${signed(c.attackDelta)} ATK`);
  if (c.defenseDelta !== 0) parts.push(`${signed(c.defenseDelta)} DEF`);
  if (c.worn && c.toolTierStep !== null && c.toolTierStep !== 0) {
    const n = Math.abs(c.toolTierStep);
    parts.push(`${n} tool tier${n === 1 ? '' : 's'} ${c.toolTierStep > 0 ? 'above' : 'below'} yours`);
  }
  if (!c.worn) {
    parts.push(`${c.slotLabel.toLowerCase()} slot is empty`);
  } else if (c.tierStep === 0) {
    // Task 109: with nothing else on the line, "same rarity as yours" read as
    // a verdict. Same base and rarity means the affixes decide - say so.
    parts.push(parts.length === 0 ? 'same base stats - compare affixes' : 'same rarity as yours');
  } else {
    const n = Math.abs(c.tierStep);
    parts.push(`${n} tier${n === 1 ? '' : 's'} ${c.tierStep > 0 ? 'above' : 'below'} your ${rarityName(c.worn.QualityTier)}`);
  }
  return parts.join(' · ');
}

/**
 * Task 138 (audit C-3): the same answer for a candidate in Character's slot
 * picker, against the piece that slot holds now. The picker listed four
 * "Sentry Helm [Relic]" rows that looked identical; this is the line that
 * tells them apart, measured exactly as a loot row's (compareDrop): base
 * ATK/DEF scaled by quality and the rarity step, affixes deliberately not
 * folded into a sum.
 */
export function compareCandidate(
  registry: ContentRegistry | null,
  candidate: { BaseItemId: string; QualityTier: number },
  worn: { Id: number; BaseItemId: string; QualityTier: number } | null,
  slotIndex: number,
): DropComparison | null {
  const wornPieces: WornPiece[] = worn
    ? [{ InstanceId: worn.Id, BaseItemId: worn.BaseItemId, QualityTier: worn.QualityTier, SlotIndex: slotIndex }]
    : [];
  return compareDrop(registry, candidate.BaseItemId, candidate.QualityTier, wornPieces);
}

/** Worth a green line: more power, or equal power and a rarer piece (more affixes). */
export function isUpgrade(c: DropComparison): boolean {
  const power = c.attackDelta + c.defenseDelta;
  if (!c.worn) return true;
  // A tool's power is its wood; rarity decides only between two of one tier.
  if (c.toolTierStep !== null) return c.toolTierStep > 0 || (c.toolTierStep === 0 && c.tierStep > 0);
  return power > 0 || (power === 0 && c.tierStep > 0);
}

/**
 * The attribute minimum a piece asks for, exactly as Character's picker shows
 * it (equipRequirement; region 1 asks for nothing). `attributes` is the
 * snapshot's STR/DEX/CON/LCK - account-wide, so any character's will do.
 */
export function dropRequirement(
  registry: ContentRegistry | null,
  baseItemId: string,
  attributes: Partial<Record<'STR' | 'DEX' | 'CON' | 'LCK', number>>,
): { text: string; met: boolean } | null {
  const def = registry?.itemsByBaseId.get(baseItemId);
  if (!def) return null;
  const need = equipRequirement(resolveSlotIndex(baseItemId), Number(def.RegionTier ?? 0));
  if (!need) return null;
  const attribute = ATTRIBUTES.find((a) => a.id === need.attribute);
  if (!attribute) return null;
  return {
    text: `needs ${need.minimum} ${attribute.label}`,
    met: Number(attributes[attribute.key] ?? 0) >= need.minimum,
  };
}
