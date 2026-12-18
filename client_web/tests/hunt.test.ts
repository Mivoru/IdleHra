import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { huntMonster, huntNotice, huntPlace, takeHuntRequest } from '../src/lib/ui/hunt';
import { requestScreen, screenRequest } from '../src/lib/stores/navigation';

// Five regions of five, as the content registry lists them. The ids are not
// 91-115 on purpose: huntPlace must read the registry's lists, not do sums.
const regions = [1, 2, 3, 4, 5].map((r) => [1, 2, 3, 4, 5].map((m) => ({ Id: r * 100 + m })));

describe('huntPlace', () => {
  it('finds a monster in an opened region', () => {
    expect(huntPlace(regions, 203, 2)).toEqual({ kind: 'open', region: 2 });
    expect(huntPlace(regions, 101, 1)).toEqual({ kind: 'open', region: 1 });
  });

  it('calls the next region locked: Combat lists it, Fight is disabled', () => {
    expect(huntPlace(regions, 305, 2)).toEqual({ kind: 'locked', region: 3 });
  });

  it('calls regions further on unlisted: Combat does not show them', () => {
    expect(huntPlace(regions, 402, 2)).toEqual({ kind: 'unlisted', region: 4 });
    expect(huntPlace(regions, 501, 1)).toEqual({ kind: 'unlisted', region: 5 });
  });

  it('does not guess for an id the map does not hold', () => {
    expect(huntPlace(regions, 999, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace(regions, 0, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace(regions, -3, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace(regions, Number.NaN, 5)).toEqual({ kind: 'unknown' });
    expect(huntPlace([], 101, 5)).toEqual({ kind: 'unknown' });
  });
});

describe('huntNotice', () => {
  it('says nothing when the card can simply be shown', () => {
    expect(huntNotice({ kind: 'open', region: 2 }, 'Wolf', 2)).toBeNull();
  });

  it('names where the monster lives and what opens it', () => {
    const locked = huntNotice({ kind: 'locked', region: 3 }, 'Ghoul', 2);
    expect(locked).toMatch(/^Ghoul lives in .+, which opens when the .+ boss falls\.$/);
    const unlisted = huntNotice({ kind: 'unlisted', region: 5 }, 'Wraith', 2);
    expect(unlisted).toMatch(/^Wraith lives in .+, still locked\. Beat the .+ boss first\.$/);
    expect(huntNotice({ kind: 'unknown' }, 'Monster #999', 5)).toBe('Monster #999 is not on the Combat map.');
  });
});

describe('the hunt request', () => {
  it('opens Combat with the monster and the planner set to return to', () => {
    huntMonster(203, 7);
    const request = get(screenRequest);
    expect(request).toMatchObject({ screen: 'combat', focusMonsterId: 203, returnToSet: 7 });
  });

  it('is taken once, so a later visit to Combat is not pulled back to the card', () => {
    huntMonster(204, 3);
    const request = get(screenRequest);
    expect(takeHuntRequest(request)).toEqual({ monsterId: 204, returnToSet: 3 });
    expect(takeHuntRequest(request)).toBeNull();
  });

  it('takes a second hunt of the same monster, because each tap is a new request', () => {
    huntMonster(205, 3);
    expect(takeHuntRequest(get(screenRequest))).toEqual({ monsterId: 205, returnToSet: 3 });
    huntMonster(205, 3);
    expect(takeHuntRequest(get(screenRequest))).toEqual({ monsterId: 205, returnToSet: 3 });
  });

  it('ignores requests that are not a hunt', () => {
    requestScreen('combat');
    expect(takeHuntRequest(get(screenRequest))).toBeNull();
    requestScreen('gathering', { tab: 'Mining' });
    expect(takeHuntRequest(get(screenRequest))).toBeNull();
    expect(takeHuntRequest(null)).toBeNull();
  });
});
