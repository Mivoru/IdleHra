// Modul: WHAT "USE" ON A SAVED BUILD WILL DO, AND WHAT IT DID
// (docs/design/BUILD_MANAGER_PROPOSAL.md, step 1).
//
// Two halves. The preview compares the build with what the player holds now,
// from the same plan the apply step sends (planAttributes), so the numbers
// shown are the numbers placed. The switch runs the two separate server calls
// - the tree over REST, the attributes as commands - and reports which of them
// really landed: a command has no answer of its own and is dropped in silence
// on a closed socket, so "sent" is never taken for "done".
import type { BuildPreset, SkillTreeNodeDef } from '../net/rest';
import { equipRequirement } from '../net/commands';
import { resolveSlotIndex } from './slots';
import { planAttributes, type AttrDef, type AttrKey } from './buildTemplates';

type Values = Record<AttrKey, number>;
type NamedAttr = AttrDef & { label: string };

export interface AttributeChange {
  label: string;
  from: number;
  to: number;
  delta: number;
}

/** The attributes that would really change; an empty list means none do. */
export function attributeChanges(
  build: Pick<BuildPreset, AttrKey>,
  values: Values,
  unspent: number,
  attrs: readonly NamedAttr[],
): AttributeChange[] {
  const { result } = planAttributes(build, values, unspent, attrs);
  return attrs
    .map((a) => {
      const from = values[a.key] ?? 0;
      return { label: a.label, from, to: result[a.key], delta: result[a.key] - from };
    })
    .filter((c) => c.delta !== 0);
}

export interface TreeChange {
  pointsFrom: number;
  pointsTo: number;
  /** '' for no keystone. */
  keystoneFrom: string;
  keystoneTo: string;
  skillsChanged: number;
}

/** `nodes` is the War half's definition: the rank buffer also holds the Hearth, which a build never touches. */
export function treeChange(
  build: Pick<BuildPreset, 'Levels' | 'PointsSpent' | 'Keystone'>,
  current: { Levels: readonly number[]; PointsSpent: number },
  nodes: readonly Pick<SkillTreeNodeDef, 'Id' | 'Name' | 'Kind'>[],
): TreeChange {
  const rank = (levels: readonly number[], id: number) => levels[id] ?? 0;
  return {
    pointsFrom: current.PointsSpent,
    pointsTo: build.PointsSpent,
    keystoneFrom: nodes.find((n) => n.Kind === 'Keystone' && rank(current.Levels, n.Id) > 0)?.Name ?? '',
    keystoneTo: build.Keystone ?? '',
    skillsChanged: nodes.filter((n) => rank(current.Levels, n.Id) !== rank(build.Levels, n.Id)).length,
  };
}

export interface WornGear {
  baseItemId: string;
  name: string;
  regionTier: number;
}

/**
 * Worn pieces whose attribute minimum is met now and would not be after.
 *
 * Modul: THEY KEEP WORKING. EquipmentAttributeGate is asked only when a piece
 * is put on, never on the tick, so nothing worn is stripped or weakened by a
 * respec. The one real consequence is that such a piece cannot go back on once
 * it is off, and that is all the screen may claim. buildPreview.test.ts holds
 * that the gate still has that single caller.
 */
export function cannotGoBackOn(
  worn: readonly WornGear[],
  before: Values,
  after: Values,
  attrs: readonly NamedAttr[],
): string[] {
  const out = new Set<string>();
  for (const piece of worn) {
    const need = equipRequirement(resolveSlotIndex(piece.baseItemId), piece.regionTier);
    const attr = need && attrs.find((a) => a.id === need.attribute);
    if (!need || !attr) continue;
    if (before[attr.key] >= need.minimum && after[attr.key] < need.minimum) {
      out.add(`${piece.name} (${need.minimum} ${attr.label})`);
    }
  }
  return [...out];
}

export interface SwitchSteps {
  /** The live connection; commands sent without it vanish. */
  online: () => boolean;
  treeNeeded: boolean;
  applyTree: () => Promise<{ Reason: string | null }>;
  /** Asks the server again whether the tree is the build's; null when it cannot say. */
  treeIsBuilds: () => Promise<boolean | null>;
  /** The values the attributes should end at. */
  target: Values;
  /** The server's own values, off the latest snapshot. */
  read: () => Values;
  /** Sends the respec and the spends; a reason when refused before sending. */
  sendAttributes: () => string | null;
  sleep: (ms: number) => Promise<void>;
  /** Puts the saved gear on and answers what stayed behind; absent when there is none to put on. */
  gear?: () => Promise<{ Reason: string | null; skipped: string[] }>;
}

export interface SwitchResult {
  ok: boolean;
  /** What did and did not change, for the player. When ok: '' or the pieces that stayed behind. */
  message: string;
}

const POLL_MS = 200;
const POLLS = 40;

/**
 * Modul: GEAR LAST. A piece can ask for the attributes this very build places,
 * so it goes on after them; and when they fail, the gear is left alone and the
 * message says so.
 */
export async function switchBuild(s: SwitchSteps): Promise<SwitchResult> {
  const numbers = await switchNumbers(s);
  if (!s.gear) return numbers;
  if (!numbers.ok) return /^Nothing was changed|Nothing was changed\.$/.test(numbers.message) ? numbers : { ok: false, message: `${numbers.message} Your gear was not changed.` };
  try {
    const { Reason, skipped } = await s.gear();
    if (Reason) return { ok: false, message: `Your attributes and skill tree are set, but your gear was not changed. ${Reason}` };
    return { ok: true, message: skipped.length > 0 ? `Not put on: ${skipped.join(', ')}.` : '' };
  } catch {
    return { ok: false, message: 'Your attributes and skill tree are set, but the server did not answer about your gear. Check it on the Gear tab.' };
  }
}

async function switchNumbers(s: SwitchSteps): Promise<SwitchResult> {
  const fail = (message: string): SwitchResult => ({ ok: false, message });
  if (!s.online()) return fail('You are not connected right now. Nothing was changed.');

  if (s.treeNeeded) {
    try {
      const { Reason } = await s.applyTree();
      if (Reason) return fail(`Nothing was changed. ${Reason}`);
    } catch {
      // The call may have landed and only its answer been lost: ask, never guess.
      const landed = await s.treeIsBuilds();
      if (landed === null) {
        return fail('The server did not answer, so your skill tree may or may not have switched. Your attributes were not changed.');
      }
      if (!landed) return fail('The skill tree could not be switched. Nothing was changed.');
    }
  }

  const keys = Object.keys(s.target) as AttrKey[];
  const same = (a: Values, b: Values) => keys.every((k) => a[k] === b[k]);
  const before = { ...s.read() };
  if (same(before, s.target)) return { ok: true, message: '' };

  const tree = s.treeNeeded ? 'Your skill tree switched, but ' : '';
  const sentence = (text: string) => (tree ? tree + text : text[0].toUpperCase() + text.slice(1));

  const refused = s.sendAttributes();
  for (let i = 0; i < POLLS && !refused; i++) {
    if (same(s.read(), s.target)) return { ok: true, message: '' };
    await s.sleep(POLL_MS);
  }
  if (!s.online()) return fail(sentence('the connection dropped before your attributes were confirmed. Check them above.'));
  if (same(s.read(), before)) return fail(sentence('your attributes did not change. Press Use to try again.'));
  return fail(sentence('your attribute points were not all placed. The rest are unspent: press Use to try again, or place them above.'));
}
