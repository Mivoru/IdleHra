// Modul: THE FIRST MORNING (2026-12-23). A new character eats its forty fish
// in minutes, and its standing order then sends it fishing for the rest of the
// night. Measured with beginner bots: about one level and 49,000 fish. The
// return card told that player "you are fighting without healing. Fish, then
// load food" - while the character fished and the chest was full of the catch.
import { formatNumber } from './format';
import { ACTIVITY_BANDS, isCombatActivity } from './slots';

export interface ReturnLarder {
  text: string;
  tone: 'plain' | 'warn';
}

/**
 * What the return card says about food. `chestFood` is every edible thing in
 * the chest, or null while that is not known - which is not the same as none.
 */
export function returnLarderLine(bites: number, activity: number, chestFood: number | null): ReturnLarder {
  if (bites > 0) return { text: `Larder: ${formatNumber(bites)} bites left.`, tone: 'plain' };

  const fighting = isCombatActivity(activity);
  const fishing = Math.floor(activity / 1000) * 1000 === ACTIVITY_BANDS.fishing;
  if (chestFood !== null && chestFood > 0) {
    const wait = `${formatNumber(chestFood)} fish and other food ${chestFood === 1 ? 'waits' : 'wait'} in your chest.`;
    if (fishing) return { text: wait, tone: 'plain' };
    if (fighting) return { text: `Your larder is empty, so you are fighting without healing. ${wait}`, tone: 'warn' };
    return { text: `Your larder is empty. ${wait}`, tone: 'warn' };
  }
  if (fishing) return { text: 'Your larder is empty. Load the catch before the next fight.', tone: 'plain' };
  return {
    text: fighting
      ? 'Your larder is empty, so you are fighting without healing. Fish, then load food into Auto-Eat before you close the page.'
      : 'Your larder is empty. Fish, then load food into Auto-Eat before the next fight.',
    tone: 'warn',
  };
}
