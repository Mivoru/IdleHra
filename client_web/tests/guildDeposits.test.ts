import { describe, it, expect } from 'vitest';
import { DEPOSIT_DESTINATIONS, OPEN_DESTINATIONS, isDestinationOpen } from '../src/lib/ui/guildDeposits';

describe('guild deposit destinations', () => {
  it('offers the Treasury only, and keeps the other two defined', () => {
    expect(OPEN_DESTINATIONS.map((d) => d.key)).toEqual(['treasury']);
    expect(DEPOSIT_DESTINATIONS.map((d) => d.key)).toEqual(['depot', 'chain', 'treasury']);
    expect(isDestinationOpen('depot')).toBe(false);
    expect(isDestinationOpen('chain')).toBe(false);
  });
});
