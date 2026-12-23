import { get } from 'svelte/store';
import { describe, expect, it } from 'vitest';
import type { ExpeditionBoard } from '../src/lib/net/rest';
import { anyReturned, expeditionReturned, noteExpeditions } from '../src/lib/stores/expeditions';

const board = (...returned: boolean[]) =>
  ({ Slots: 2, Region: 1, Durations: [4], Candidates: [], Active: returned.map((Returned, Id) => ({ Id, Returned })) }) as unknown as ExpeditionBoard;

describe('the Expeditions dot', () => {
  it('is on only while somebody is back', () => {
    expect(anyReturned(null)).toBe(false);
    expect(anyReturned(board())).toBe(false);
    expect(anyReturned(board(false))).toBe(false);
    expect(anyReturned(board(false, true))).toBe(true);
  });

  it('goes out when the haul is taken, and an unanswered read changes nothing', () => {
    noteExpeditions(board(true));
    expect(get(expeditionReturned)).toBe(true);
    noteExpeditions(null);
    expect(get(expeditionReturned)).toBe(true);
    noteExpeditions(board(false));
    expect(get(expeditionReturned)).toBe(false);
  });
});
