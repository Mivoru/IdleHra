// Modul: THE LARDER RUNS DRY IN MINUTE FOUR (2026-12-24). A new character eats
// its forty starting fish right after the tutorial, and the order sends it
// fishing. Played as a fresh guest: the screen said only that the fight resumes
// "after half an hour", with 21,000 gold, seven unplaced points and a better
// piece in the chest - while two minutes at the water already fed five minutes
// of fighting. These are the words for that trip. Every figure in them is the
// server's (AutomationRules.DescribeErrand); nothing here judges a fight.
import type { FishingErrand } from '../net/rest';
import { formatNumber } from './format';

export interface TripWords {
  /** ready: the order would go back to that monster now. easier: to another one. wait: to none yet. */
  state: 'ready' | 'easier' | 'wait';
  /** What the food is good for so far. */
  text: string;
  /** What happens if the player does nothing. */
  auto: string;
  /** The monster the button fights, or 0 for no button. */
  fight: number;
}

function span(seconds: number): string {
  if (seconds >= 3600) return 'an hour or more';
  if (seconds >= 60) {
    const minutes = Math.floor(seconds / 60);
    return `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }
  return seconds > 0 ? 'less than a minute' : 'no time at all';
}

/** Null while the character is not on such a trip. */
export function tripWords(trip: FishingErrand, food: number, monster: (id: number) => string): TripWords | null {
  if (trip.ReturnTo <= 0) return null;
  const chosen = monster(trip.ReturnTo);
  const minutes = Math.max(1, Math.ceil(trip.SecondsLeft / 60));
  const time = `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const holds = `The larder holds ${formatNumber(food)} food`;

  if (trip.WouldFight === trip.ReturnTo) {
    return {
      state: 'ready',
      text: `${holds}: enough for ${span(trip.FoodSeconds)} against ${chosen}.`,
      auto: `You can go back now. Or let it fish on: it goes back by itself in ${time}.`,
      fight: trip.ReturnTo,
    };
  }

  // More fish does not help a fight that is lost with food still there.
  const unsafe = trip.Falls || trip.FoodSeconds >= trip.WorthSeconds;
  if (trip.WouldFight > 0) {
    const easier = monster(trip.WouldFight);
    return {
      state: 'easier',
      text: unsafe
        ? `${holds}, but ${chosen} is too dangerous for this character now. ${easier} is not.`
        : `${holds}: ${span(trip.FoodSeconds)} against ${chosen}. ${easier} is easier and the food lasts longer there.`,
      auto: `By itself it looks again in ${time}.`,
      fight: trip.WouldFight,
    };
  }
  return {
    state: 'wait',
    text: unsafe
      ? `${holds}, but ${chosen} is too dangerous for this character now.`
      : `${holds}: ${span(trip.FoodSeconds)} against ${chosen}. It is worth going back from ${Math.round(trip.WorthSeconds / 60)} minutes of food.`,
    auto: `It fishes on, and looks again by itself in ${time}.`,
    fight: 0,
  };
}
