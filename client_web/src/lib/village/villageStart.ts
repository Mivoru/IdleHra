// Modul: SEVEN BUILDINGS, ONE PRICE, NO FIRST STEP (2026-12-24). A new player's
// Village listed seven buildings at the same 100 logs and 100 ore, every
// button grey. The server names the first one and says what it makes and how
// long this character gathers for it (VillageStart.cs); these are the words.
import type { VillageStartAdvice } from '../net/rest';
import { prettifyBaseId } from '../net/content';
import { formatNumber } from '../ui/format';
import { materialNodes, type CostLine } from '../ui/materialSources';

export interface StartNeed {
  id: string;
  /** "Birch Log 12 / 100", and how long the rest takes when it is gathered. */
  text: string;
  time: string;
  /** The gathering node to open, or 0 when no node gives it (gold). */
  node: number;
}

export interface StartWords {
  makes: string;
  needs: StartNeed[];
  /** All of the gathering together; empty when there is nothing to gather. */
  total: string;
}

function span(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return 'under a minute';
  return `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/** Null once anything is built or being built: the server then names no building. */
export function startWords(advice: VillageStartAdvice, costs: readonly CostLine[]): StartWords | null {
  if (!advice.BuildingId || !advice.Item) return null;
  const gather = new Map((advice.Gather ?? []).map((g) => [g.ItemId, g.Seconds]));
  const rare = advice.RareItem && advice.RarePerHour
    ? ` and ${formatNumber(advice.RarePerHour)} ${prettifyBaseId(advice.RareItem)}`
    : '';

  let seconds = 0;
  const needs = costs
    .filter((line) => line.held < line.need)
    .map((line): StartNeed => {
      const left = gather.get(line.id) ?? 0;
      seconds += left;
      return {
        id: line.id,
        text: `${line.id === 'gold' ? 'Gold' : prettifyBaseId(line.id)} ${formatNumber(line.held)} / ${formatNumber(line.need)}`,
        time: left > 0 ? span(left) : '',
        node: materialNodes(line.id).find((n) => !n.rare)?.activityId ?? 0,
      };
    });

  return {
    makes: `At level 1 it makes ${formatNumber(advice.PerHour ?? 0)} ${prettifyBaseId(advice.Item)}${rare} an hour while you play. Every building asks for logs.`,
    needs,
    total: seconds > 0 ? `This character gathers that in ${span(seconds)}. It does not fight meanwhile.` : '',
  };
}
