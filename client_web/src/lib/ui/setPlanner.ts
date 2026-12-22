// Modul: THE SET PLANNER (Variant A follow-up, 2026-12-16).
//
// The set line on the Character screen answers for the sets a character
// already WEARS two pieces of. A player chasing a set from nothing - or
// holding one piece - had no view of it at all: which five pieces it has,
// which of them they already own (in the bag, or on another person), and
// where the rest drop. This plans one set for one character from what the
// game already knows: the server's set catalogue (GET /api/v1/sets/sources,
// which also carries the piece counts at which the bonus steps up) and the
// inventory. It decides nothing. Wearing a piece goes through the ordinary
// EquipItem command, which the server validates as it always does.

import type { SetPieceSource, SetSources, SetStepBonus } from './setSources';

/** The fields of an inventory piece the planner reads (InventoryEquipment). */
export interface PlannerItem {
  Id: number;
  BaseItemId: string;
  QualityTier: number;
  /** 0-based character slot that wears it, -1 when loose. */
  EquippedByCharacterSlot: number;
  /** The equipment slot it is worn in, -1 when loose. */
  EquippedInSlotIndex: number;
}

/**
 * What the planner can say about one piece, for one character:
 * - worn: this character wears a copy;
 * - bag: a loose copy exists, so it can be put on now;
 * - elsewhere: the only copies are worn by other characters;
 * - missing: no copy at all, so the monsters that drop it are what matters.
 */
export type PieceState = 'worn' | 'bag' | 'elsewhere' | 'missing';

export interface PlannedPiece {
  piece: SetPieceSource;
  state: PieceState;
  /** worn: the copy worn; bag: the copy Wear would put on; elsewhere: the best worn copy; missing: null. */
  item: PlannerItem | null;
  /** elsewhere: the 0-based slot of the character who wears `item`. */
  ownerSlot: number | null;
  /** bag/elsewhere: what this character wears in that slot now and would take off; null when the slot is empty. */
  replaces: PlannerItem | null;
}

export interface SetPlan {
  set: SetSources;
  pieces: PlannedPiece[];
  worn: number;
  bag: number;
  elsewhere: number;
  missing: number;
  /** The piece count of the next bonus step this character has not reached; null at the top step. */
  nextStep: number | null;
  /** Bonus steps reached by the pieces worn now (0 = no bonus). */
  stepsReached: number;
}

/**
 * Which loose copy Wear puts on: one the character can wear (`usable`, the
 * screen's Vault-lock check) before one it cannot, then the highest rarity,
 * then the lowest id so the choice is stable between renders.
 */
function bestCopy(copies: readonly PlannerItem[], usable: (item: PlannerItem) => boolean): PlannerItem | null {
  if (copies.length === 0) return null;
  return [...copies].sort(
    (a, b) => Number(usable(b)) - Number(usable(a)) || b.QualityTier - a.QualityTier || a.Id - b.Id,
  )[0];
}

export function planSet(
  set: SetSources,
  equipment: readonly PlannerItem[],
  characterSlot: number,
  usable: (item: PlannerItem) => boolean = () => true,
): SetPlan {
  const pieces: PlannedPiece[] = set.Pieces.map((piece) => {
    const copies = equipment.filter((e) => e.BaseItemId === piece.BaseItemId);
    const worn = copies.find((e) => e.EquippedByCharacterSlot === characterSlot) ?? null;
    if (worn) return { piece, state: 'worn', item: worn, ownerSlot: null, replaces: null };

    const inSlot = equipment.find(
      (e) => e.EquippedByCharacterSlot === characterSlot && e.EquippedInSlotIndex === piece.Slot,
    ) ?? null;
    const loose = bestCopy(copies.filter((e) => e.EquippedByCharacterSlot < 0), usable);
    if (loose) return { piece, state: 'bag', item: loose, ownerSlot: null, replaces: inSlot };

    const onOthers = copies.filter((e) => e.EquippedByCharacterSlot >= 0);
    const other = bestCopy(onOthers, () => true);
    if (other) return { piece, state: 'elsewhere', item: other, ownerSlot: other.EquippedByCharacterSlot, replaces: inSlot };

    return { piece, state: 'missing', item: null, ownerSlot: null, replaces: null };
  });

  const count = (state: PieceState) => pieces.filter((p) => p.state === state).length;
  const worn = count('worn');
  const steps = set.TierPieces ?? [];
  return {
    set,
    pieces,
    worn,
    bag: count('bag'),
    elsewhere: count('elsewhere'),
    missing: count('missing'),
    nextStep: steps.find((n) => n > worn) ?? null,
    stepsReached: steps.filter((n) => n <= worn).length,
  };
}

export function planAll(
  sources: readonly SetSources[],
  equipment: readonly PlannerItem[],
  characterSlot: number,
  usable?: (item: PlannerItem) => boolean,
): SetPlan[] {
  return sources.map((set) => planSet(set, equipment, characterSlot, usable));
}

/**
 * The set the planner opens on when the player has not chosen one: the set
 * this character is furthest into (worn, then owned), the higher region on a
 * tie; the first set when nothing of any set is owned.
 */
export function defaultSetId(plans: readonly SetPlan[]): number | null {
  if (plans.length === 0) return null;
  const owned = (p: SetPlan) => p.worn + p.bag + p.elsewhere;
  const best = [...plans].sort(
    (a, b) => b.worn - a.worn || owned(b) - owned(a) || b.set.Region - a.set.Region || a.set.SetId - b.set.SetId,
  )[0];
  return owned(best) > 0 ? best.set.SetId : plans[0].set.SetId;
}

/**
 * The loose pieces one tap of "Wear all from the bag" puts on: every piece in
 * the bag state whose copy this character can wear (`wearable` - the screen's
 * attribute and Vault checks, the same ones its picker shows). The pieces of
 * one set sit in different slots, so no two of them replace each other.
 */
export function wearableFromBag(plan: SetPlan, wearable: (item: PlannerItem) => boolean): PlannerItem[] {
  return plan.pieces
    .filter((p) => p.state === 'bag' && p.item !== null && wearable(p.item))
    .map((p) => p.item as PlannerItem);
}

/** "Linen" from "linen". */
export function familyLabel(family: string): string {
  return family.length > 0 ? family[0].toUpperCase() + family.slice(1) : family;
}

/**
 * The bonus line under the plan: how many more pieces the next step needs,
 * counting only what this character wears.
 */
export function stepLine(plan: SetPlan): string {
  if (plan.nextStep === null) return 'Full set: every bonus step is active.';
  const more = plan.nextStep - plan.worn;
  const which = plan.stepsReached === 0 ? 'the first bonus' : 'the next bonus step';
  const pays = stepBonusText(plan.set.StepBonuses?.[plan.stepsReached]);
  return `${more} more ${more === 1 ? 'piece' : 'pieces'} worn for ${which} (${plan.nextStep} of ${plan.set.Pieces.length})`
    + (pays ? `: ${pays} with Rare pieces, more with better ones.` : '.');
}

/** "+26% damage and burn", in the Wiki's words; empty when the server sent nothing. */
export function stepBonusText(bonus: SetStepBonus | undefined): string {
  if (!bonus) return '';
  const parts: string[] = [];
  if (bonus.DamagePct > 0) parts.push(`+${bonus.DamagePct}% damage`);
  if (bonus.ArmourPct > 0) parts.push(`+${bonus.ArmourPct}% armour`);
  if (bonus.Burn) parts.push('burn');
  if (bonus.Thorns) parts.push('thorns');
  if (bonus.Bulwark) parts.push('bulwark');
  return parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/**
 * The goal badge on the Character header (2026-12-17): a person's goal set in
 * one line, read from the same plan the planner draws. `owned` counts the
 * pieces this person has but does not wear (bag, or worn by someone else);
 * `toFind` the pieces nobody has.
 */
export interface GoalSummary {
  name: string;
  worn: number;
  total: number;
  owned: number;
  toFind: number;
  complete: boolean;
}

export function goalSummary(plan: SetPlan): GoalSummary {
  const total = plan.set.Pieces.length;
  return {
    name: familyLabel(plan.set.Family),
    worn: plan.worn,
    total,
    owned: plan.bag + plan.elsewhere,
    toFind: plan.missing,
    complete: total > 0 && plan.worn === total,
  };
}

/** "1 owned · 2 to find", or "complete". One string, so template whitespace cannot glue the parts. */
export function goalRest(summary: GoalSummary): string {
  if (summary.complete) return 'complete';
  const parts: string[] = [];
  if (summary.owned > 0) parts.push(`${summary.owned} owned`);
  if (summary.toFind > 0) parts.push(`${summary.toFind} to find`);
  return parts.join(' · ');
}

/** The badge's accessible name: everything the pips and numbers show, in words. */
export function goalAriaLabel(summary: GoalSummary): string {
  const head = `Set goal ${summary.name}: ${summary.worn} of ${summary.total} pieces worn`;
  if (summary.complete) return `${head}, complete. Open it in the set planner.`;
  const rest: string[] = [];
  if (summary.owned > 0) rest.push(`${summary.owned} owned but not worn`);
  if (summary.toFind > 0) rest.push(`${summary.toFind} still to find`);
  return `${head}${rest.length ? `, ${rest.join(', ')}` : ''}. Open it in the set planner.`;
}
