// Modul: F3, THE HOUSEHOLD'S WORDS (docs/design/F3_HEAD_AND_HEIR_DESIGN_2026_12.md).
// The server answers with structure - a refusal code, a kinship as steps up
// and down, a history row with a reason number - and this file is the one
// place that turns it into English. The rules themselves are the server's:
// nothing here decides who may lead, it only says why the server said no.

import type { HouseholdHistoryRow, HouseholdRefusal, Kinship } from '../net/rest';
import { agePhaseName } from './slots';

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

function ordinal(n: number): string {
  return ORDINALS[n - 1] ?? `${n}th`;
}

function times(n: number): string {
  if (n === 1) return 'once';
  if (n === 2) return 'twice';
  return `${n} times`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "great-" repeated: 0 -> "", 2 -> "great-great-". */
function greats(n: number): string {
  return 'great-'.repeat(Math.max(0, n));
}

/**
 * How a member is related to the Head, as a noun phrase that reads after the
 * member's name: "granddaughter of the Head".
 */
export function kinshipLabel(kinship: Kinship | undefined, isFemale: boolean): string {
  if (!kinship) return 'not in the chronicle';
  if (!kinship.Related) {
    return kinship.CoParents ? 'parent of a child with the Head' : 'no recorded blood relation to the Head';
  }
  const { Up: up, Down: down, Half: half } = kinship;
  const f = isFemale;
  let noun: string;
  if (up === 0 && down === 0) return 'the Head';
  if (up === 0) {
    noun = down === 1 ? (f ? 'daughter' : 'son') : greats(down - 2) + (f ? 'granddaughter' : 'grandson');
  } else if (down === 0) {
    noun = up === 1 ? (f ? 'mother' : 'father') : greats(up - 2) + (f ? 'grandmother' : 'grandfather');
  } else if (up === 1 && down === 1) {
    noun = (half ? 'half-' : '') + (f ? 'sister' : 'brother');
  } else if (up === 1) {
    noun = greats(down - 2) + (f ? 'niece' : 'nephew');
  } else if (down === 1) {
    noun = greats(up - 2) + (f ? 'aunt' : 'uncle');
  } else {
    const degree = Math.min(up, down) - 1;
    const removed = Math.abs(up - down);
    noun = `${half ? 'half-' : ''}${ordinal(degree)} cousin${removed > 0 ? `, ${times(removed)} removed,` : ''}`;
  }
  const tail = kinship.CoParents ? ', and parent of a child with the Head' : '';
  return `${noun} of the Head${tail}`;
}

/** Why a member cannot take a role. The same sentence for both roles where the rule is the same. */
export function refusalText(code: HouseholdRefusal | undefined): string {
  switch (code) {
    case undefined: return '';
    case 'child': return 'Still a child: a child grows up within an hour.';
    case 'race-locked': return 'Their race is not unlocked on this account yet.';
    case 'is-head':
    case 'already-head': return 'Already the Head.';
    case 'already-heir': return 'Already the heir.';
    case 'not-found': return 'No longer in the family.';
    default: return 'Not possible right now.';
  }
}

/** "Veteran, 52 h", the age as the Character screen counts it: hours fielded. */
export function ageLabel(phase: number, hours: number): string {
  const rounded = hours >= 10 ? Math.round(hours) : Math.round(hours * 10) / 10;
  return `${agePhaseName(phase)}, ${rounded} h`;
}

/** One line of the household's history. */
export function historyLine(row: HouseholdHistoryRow): string {
  const who = row.Name ?? 'A member no longer recorded';
  switch (row.Kind) {
    case 'head':
      return row.Value === 2 ? `${who} became the Head at the handover.` : `${who} was named the Head.`;
    case 'heir':
      switch (row.Value) {
        case 1: return `${who} was named the heir.`;
        case 3: return `${who} was set aside as the heir at the handover: they no longer qualified.`;
        case 4: return `${who} is no longer the heir: they became the Head.`;
        case 5: return `${who} was set aside as the heir.`;
        default: return 'The heir changed.';
      }
    case 'handover': {
      const level = row.Value ? ` at level ${row.Value}` : '';
      return row.Name || row.CharacterId
        ? `Life ${row.Life ?? '?'} ended${level}. ${capitalise(who)} led it.`
        : `Life ${row.Life ?? '?'} ended${level}.`;
    }
    default:
      return '';
  }
}

/**
 * U1 (RC13 pre-night review): "life 3" on the Household and "2 rebirths" on
 * the Rebirth panel are ONE count, and nothing said so. A life is the stretch
 * from one rebirth to the next, so the life in progress is the number of
 * rebirths completed plus one - the server's FamilyChronicle.LifeOf. Every
 * screen that names the cycle uses this one phrase, so the two numbers are
 * always seen together.
 */
export function currentLifeLabel(rebirthsCompleted: number): string {
  const n = Math.max(0, Math.floor(rebirthsCompleted));
  const done = n === 0 ? 'no rebirths completed yet' : `${n} ${n === 1 ? 'rebirth' : 'rebirths'} completed`;
  return `Current life ${n + 1} · ${done}`;
}

/**
 * U3: what a signed deed is. The chronicle writes a Great Works stage or a
 * new blood under the name of whoever led the family when it happened (the
 * server's FamilyChronicle.SignerAsync: the named Head, else the founder). It
 * is the ACCOUNT's milestone, not that person's act, and it gives them no
 * bonus - the name only dates the event by who was leading. Who actually did
 * it is not recorded, so it is never shown (familyHistory.deedAttribution).
 */
export const SIGNED_DEEDS_EXPLAINED =
  'A signed deed is a milestone credited to the whole family - a Great Works stage, a new blood. The history writes it with the name of whoever led the family at the time: that dates it, it does not say they did it. Who actually did it is not recorded. A signed deed gives no bonus.';

/** What the next rebirth will do to the household, for the Household tab and the rebirth panel. */
export function handoverLine(headName: string | undefined, heirName: string | undefined, heirProblem: HouseholdRefusal | undefined): string {
  if (!heirName) {
    return headName
      ? `No heir is named. ${headName} stays the Head into the next life.`
      : 'No heir is named. The Head stays into the next life.';
  }
  if (heirProblem) {
    return `${heirName} no longer qualifies as the heir (${refusalText(heirProblem).replace(/\.$/, '').toLowerCase()}). At the rebirth ${headName ?? 'the Head'} stays the Head and the heir is set aside.`;
  }
  return `At the rebirth ${heirName} becomes the Head. ${headName ?? 'The Head'} and ${heirName} are both kept in the Hall.`;
}
