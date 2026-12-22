// The playtest bots stand among the players at the place their progress would
// give them, and take none: no rank, no tier, no prize. The order is the
// board's own (level, hardest monster, kills of it); a player goes before a
// bot that is level with them.
import type { BotStandingRow, LeaderboardEntry } from '../net/rest';

export type StandingRow = { bot: false; row: LeaderboardEntry } | { bot: true; row: BotStandingRow };

type Progress = Pick<BotStandingRow, 'Level' | 'HardestMonsterId' | 'KillsOfHardest'>;

function ahead(a: Progress, b: Progress): boolean {
  if (a.Level !== b.Level) return a.Level > b.Level;
  if (a.HardestMonsterId !== b.HardestMonsterId) return a.HardestMonsterId > b.HardestMonsterId;
  return a.KillsOfHardest > b.KillsOfHardest;
}

export function withBots(players: readonly LeaderboardEntry[], bots: readonly BotStandingRow[]): StandingRow[] {
  const waiting = [...bots].sort((a, b) => (ahead(a, b) ? -1 : ahead(b, a) ? 1 : 0));
  const rows: StandingRow[] = [];
  for (const row of players) {
    while (waiting.length > 0 && ahead(waiting[0], row)) rows.push({ bot: true, row: waiting.shift()! });
    rows.push({ bot: false, row });
  }
  return [...rows, ...waiting.map((row) => ({ bot: true as const, row }))];
}
