// Modul: F4, THE CHRONICLE'S WORDS (docs/design/F4_BLOODLINE_SCREEN_DESIGN_2026_12.md).
// The server sends each chronicle row as structure; this file turns it into
// one English sentence. Head, heir and handover rows read exactly as the
// Household tab reads them (historyLine), so the two screens never word the
// same fact two ways.

import type { FamilyChronicleRow } from '../net/rest';
import { historyLine } from './household';
import { raceName } from './races';

function child(isFemale: boolean | undefined): string {
  return isFemale === true ? 'daughter' : isFemale === false ? 'son' : 'child';
}

function parents(row: FamilyChronicleRow): string {
  const named = [row.FatherName, row.MotherName].filter((n): n is string => !!n);
  if (row.Origin === 4) {
    const race = row.NewcomerRaceId ? `${raceName(row.NewcomerRaceId).toLowerCase()} ` : '';
    const newcomer = `a ${race}newcomer from the Inn`;
    return named.length > 0 ? `${named[0]} and ${newcomer}` : newcomer;
  }
  if (named.length === 2) return `${named[0]} and ${named[1]}`;
  if (named.length === 1) return named[0];
  return '';
}

/** One sentence for one chronicle row. */
export function chronicleLine(row: FamilyChronicleRow): string {
  const who = row.Name ?? 'A member no longer recorded';
  switch (row.Kind) {
    case 'birth': {
      if (row.Origin === 1) return `${who} founded the family.`;
      if (row.Origin === 2) {
        const race = row.RaceId ? `the ${raceName(row.RaceId)} blood` : 'a new blood';
        return `${who} joined the family, bringing ${race}.`;
      }
      if (row.IsBackfill && !row.FatherName && !row.MotherName && row.Origin !== 4) {
        return `${who} was already in the family when the chronicle began.`;
      }
      const of = parents(row);
      return of ? `${who} was born, ${child(row.IsFemale)} of ${of}.` : `${who} was born.`;
    }
    case 'departure':
      return `${who} left the Hall at the rebirth.`;
    case 'greatwork': {
      const ord = ['first', 'second', 'third', 'fourth', 'fifth'][(row.WorkStage ?? 0) - 1] ?? 'next';
      const work = row.WorkName ?? 'A Great Work';
      const stage = row.WorkStageName ? `, the ${row.WorkStageName},` : '';
      // U2/U3: Name is the Head when the stage was built (the signer), not
      // the builder - the account built it. "Life" is kept for the rebirth
      // cycle, so the sentence says who was leading, not whose life it was.
      return row.Name
        ? `${work}'s ${ord} stage${stage} was raised while ${row.Name} led the family.`
        : `${work}'s ${ord} stage${stage} was raised.`;
    }
    case 'newblood': {
      const race = row.BloodRaceId ? raceName(row.BloodRaceId) : 'New';
      const under = row.Name ? ` while ${row.Name} led the family` : '';
      const after = row.BloodBossName ? `, after the first ${row.BloodBossName} fell` : '';
      return `${race} blood came to the valley${under}${after}.`;
    }
    case 'head':
    case 'heir':
    case 'handover':
      return historyLine({ Kind: row.Kind, Life: row.Life, At: row.At, CharacterId: row.CharacterId, Name: row.Name, Value: row.Value });
    default:
      return '';
  }
}

/** A short detail under a birth: race and generation. Empty for other rows. */
export function birthDetail(row: FamilyChronicleRow): string {
  if (row.Kind !== 'birth') return '';
  const parts: string[] = [];
  if (row.RaceId) parts.push(raceName(row.RaceId));
  if (row.Generation !== undefined && row.Generation !== null) parts.push(`generation ${row.Generation}`);
  return parts.join(' · ');
}

export interface LifeGroup {
  /** 0 for rows written before the chronicle began. */
  life: number;
  heading: string;
  rows: FamilyChronicleRow[];
}

/**
 * Rows grouped under one heading per life, in the order the server sent them
 * (newest life first). Rows of one life always arrive together, because the
 * server orders by life before id.
 */
export function groupByLife(rows: readonly FamilyChronicleRow[], currentLife: number): LifeGroup[] {
  const groups: LifeGroup[] = [];
  for (const row of rows) {
    const life = row.Life ?? 0;
    let group = groups[groups.length - 1];
    if (!group || group.life !== life) {
      const heading =
        life === 0 ? 'Before the chronicle began' : life === currentLife ? `Life ${life} (current life)` : `Life ${life}`;
      group = { life, heading, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}
