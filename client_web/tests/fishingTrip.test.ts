import { describe, expect, it } from 'vitest';
import { tripWords } from '../src/lib/ui/fishingTrip';
import { isFishingByOrder } from '../src/lib/ui/slots';
import type { FishingErrand } from '../src/lib/net/rest';

const NAMES: Record<number, string> = { 91: 'Field Mouse', 94: 'Wild Boar' };
const name = (id: number) => NAMES[id] ?? '?';
const trip = (over: Partial<FishingErrand>): FishingErrand => ({
  ReturnTo: 91, WouldFight: 0, SecondsLeft: 1700, FoodSeconds: 24, Falls: false, WorthSeconds: 300, ...over,
});

describe('the fishing trip, in words', () => {
  it('says nothing for a character on no such trip', () => {
    expect(tripWords(trip({ ReturnTo: 0 }), 10, name)).toBeNull();
  });

  it('offers no way back while the food would not last, and says how much is enough', () => {
    const w = tripWords(trip({}), 18, name)!;
    expect(w.state).toBe('wait');
    expect(w.fight).toBe(0);
    expect(w.text).toBe('The larder holds 18 food: less than a minute against Field Mouse. It is worth going back from 5 minutes of food.');
    expect(w.auto).toContain('in 29 minutes');
  });

  it('offers the fight once the order itself would take it', () => {
    const w = tripWords(trip({ WouldFight: 91, FoodSeconds: 484, SecondsLeft: 60 }), 106, name)!;
    expect(w.state).toBe('ready');
    expect(w.fight).toBe(91);
    expect(w.text).toBe('The larder holds 106 food: enough for about 8 minutes against Field Mouse.');
    expect(w.auto).toContain('in 1 minute.');
  });

  it('does not blame the food for a fight that is lost with food left', () => {
    const w = tripWords(trip({ ReturnTo: 94, WouldFight: 91, Falls: true, FoodSeconds: 80 }), 200, name)!;
    expect(w.state).toBe('easier');
    expect(w.fight).toBe(91);
    expect(w.text).toContain('Wild Boar is too dangerous');
    // Plenty of food and still refused: a crit decides it.
    expect(tripWords(trip({ ReturnTo: 94, FoodSeconds: 3600 }), 900, name)!.text).toContain('too dangerous');
  });

  it('names the easier fight when only the food is short', () => {
    expect(tripWords(trip({ ReturnTo: 94, WouldFight: 91, FoodSeconds: 200 }), 90, name)!.text).toContain('the food lasts longer there');
  });

  it('covers both reasons the order leaves a character at the water', () => {
    expect([1, 2, 6, 7, 8, 9].filter(isFishingByOrder)).toEqual([6, 8]);
  });
});
