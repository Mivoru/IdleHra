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
  title: string;
  /** What it does and why it comes now. */
  why: string;
  needs: StartNeed[];
  /** Whose time it is and what it costs; empty when there is nothing to gather. */
  note: string;
}

function span(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 1 ? 'under 1 min' : `about ${minutes} min`;
}

// Modul: AND THEN THE WAREHOUSE (2026-12-25). Without one the store for what is
// made while the player is away holds nothing, and no screen said so before the
// first night was already lost.
function reason(advice: VillageStartAdvice, building: { name: string; what: string }): Pick<StartWords, 'title' | 'why'> | null {
  if (advice.Keeps) {
    return {
      title: `Next, the ${building.name}`,
      why: `Without it, nothing your village makes while you are away is kept. At level 1 it keeps up to ${formatNumber(advice.Keeps)} of each material and adds ${advice.BonusPercent ?? 0}% to what the Lumberjack and the Mine make.`,
    };
  }
  if (!advice.Item) return null;
  const rare = advice.RareItem && advice.RarePerHour
    ? ` and ${formatNumber(advice.RarePerHour)} ${prettifyBaseId(advice.RareItem)}`
    : '';
  return {
    title: `Start with the ${building.name}`,
    why: `${building.what} At level 1 it makes ${formatNumber(advice.PerHour ?? 0)} ${prettifyBaseId(advice.Item)}${rare} an hour while you play. Every building asks for logs.`,
  };
}

/** Null when the server names no building. */
export function startWords(
  advice: VillageStartAdvice,
  building: { name: string; what: string },
  costs: readonly CostLine[],
): StartWords | null {
  const why = advice.BuildingId ? reason(advice, building) : null;
  if (!why) return null;
  const gather = new Map((advice.Gather ?? []).map((g) => [g.ItemId, g.Seconds]));

  const needs = costs
    .filter((line) => line.held < line.need)
    .map((line): StartNeed => {
      const left = gather.get(line.id) ?? 0;
      return {
        id: line.id,
        text: `${line.id === 'gold' ? 'Gold' : prettifyBaseId(line.id)} ${formatNumber(line.held)} / ${formatNumber(line.need)}`,
        time: left > 0 ? span(left) : '',
        node: materialNodes(line.id).find((n) => !n.rare)?.activityId ?? 0,
      };
    });

  return {
    ...why,
    needs,
    note: needs.some((n) => n.time !== '') ? 'The times are for this character. It does not fight while it gathers.' : '',
  };
}
