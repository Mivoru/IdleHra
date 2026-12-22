import { describe, expect, it } from 'vitest';
import type { BotStandingRow, LeaderboardEntry } from '../src/lib/net/rest';
import { withBots } from '../src/lib/ui/botStanding';

const player = (Rank: number, Level: number, HardestMonsterId = 100) =>
  ({ Rank, PlayerId: Rank, Level, HardestMonsterId, KillsOfHardest: 5 }) as LeaderboardEntry;
const bot = (PlayerId: number, Level: number, HardestMonsterId = 96): BotStandingRow => ({
  PlayerId, Name: `Bot ${PlayerId}`, Level, HardestMonsterId, HardestMonsterName: '', KillsOfHardest: 5,
});

describe('withBots', () => {
  it('puts a bot where its progress is, and leaves every rank alone', () => {
    const rows = withBots([player(1, 90), player(2, 30), player(3, 12)], [bot(50, 29), bot(51, 30)]);
    expect(rows.map((r) => r.row.PlayerId)).toEqual([1, 2, 51, 50, 3]);
    expect(rows.filter((r) => !r.bot).map((r) => (r.row as LeaderboardEntry).Rank)).toEqual([1, 2, 3]);
  });

  it('keeps a player before a bot that is level with them', () => {
    expect(withBots([player(1, 30, 96)], [bot(50, 30, 96)]).map((r) => r.bot)).toEqual([false, true]);
  });

  it('is the plain board without bots, and still lists bots without players', () => {
    expect(withBots([player(1, 30)], []).length).toBe(1);
    expect(withBots([], [bot(50, 12)]).length).toBe(1);
  });
});
