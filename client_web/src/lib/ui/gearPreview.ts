// Modul: WHAT WEARING IT DOES TO A FIGHT (2026-12-23). The picker compared
// base ATK/DEF and rarity, and coloured the winner green. That cannot see
// affixes or set bonuses, so a piece that ends a five-piece set was drawn as
// the better one. The server now fights the same monster twice, as you are and
// with the piece on (POST /combat/gear-preview), and this file only words the
// difference. The base line stays, without its verdict, once this one is in.
import type { HuntingEstimate } from '../net/rest';
import { hourSafety } from './huntingEstimate';

export type PreviewTone = 'better' | 'worse' | 'mixed' | 'same';

export interface PreviewLine {
  tone: PreviewTone;
  text: string;
}

/** Under this share a difference is rounding, not a reason to change gear. */
const NOTICEABLE = 0.01;

const SAFETY_RANK = { danger: 0, food: 1, safe: 2 } as const;
const FIRST_WIN_RANK = { Unlikely: 0, FoodRunsOut: 1, Likely: 2 } as const;

/** Signed share of `now`; 0 for anything too small to notice. */
function change(now: number, next: number): number {
  if (now <= 0) return 0;
  const share = (next - now) / now;
  return Math.abs(share) < NOTICEABLE ? 0 : share;
}

function percent(share: number): string {
  return `${Math.round(Math.abs(share) * 100)}%`;
}

/**
 * One line and one verdict. "mixed" is a real answer - faster kills that eat
 * more food - and is said without a colour, because which matters is the
 * player's choice.
 */
export function previewLine(now: HuntingEstimate, next: HuntingEstimate, larderEmpty = false): PreviewLine {
  if (now.CanDamage !== next.CanDamage) {
    return next.CanDamage
      ? { tone: 'better', text: 'you could hurt it' }
      : { tone: 'worse', text: 'you could no longer hurt it' };
  }
  if (!now.CanDamage) return { tone: 'same', text: 'you still could not hurt it' };

  const parts: string[] = [];
  let good = 0;
  let bad = 0;
  const count = (better: boolean) => (better ? good++ : bad++);

  const nowWin = now.FirstWin ?? 'None';
  const nextWin = next.FirstWin ?? 'None';
  if (nowWin !== 'None' && nextWin !== 'None' && nowWin !== nextWin) {
    count(FIRST_WIN_RANK[nextWin] > FIRST_WIN_RANK[nowWin]);
    parts.push(
      nextWin === 'Likely'
        ? 'the first win becomes likely'
        : nextWin === 'FoodRunsOut'
          ? 'the first win would come down to food'
          : 'the first win becomes unlikely',
    );
  }

  const [nowSafe, nextSafe] = [hourSafety(now, larderEmpty), hourSafety(next, larderEmpty)];
  const safetyChanged = nowSafe.tone !== nextSafe.tone;
  if (safetyChanged) {
    count(SAFETY_RANK[nextSafe.tone] > SAFETY_RANK[nowSafe.tone]);
    parts.push(nextSafe.text);
  }

  const kill = change(now.SecondsPerKill, next.SecondsPerKill);
  if (kill !== 0) {
    count(kill < 0);
    parts.push(`${percent(kill)} ${kill < 0 ? 'less' : 'more'} time a kill`);
  }

  // Food per hour rises with kills per hour. Counted per kill, a faster
  // character is not called hungrier for doing more of the same.
  if (!safetyChanged) {
    const food = change(now.FoodPerHour * now.SecondsPerKill, next.FoodPerHour * next.SecondsPerKill);
    if (food !== 0) {
      count(food < 0);
      parts.push(`${percent(food)} ${food < 0 ? 'less' : 'more'} food`);
    }
  }

  if (parts.length === 0) return { tone: 'same', text: 'no real difference' };
  const tone: PreviewTone = good > 0 && bad > 0 ? 'mixed' : good > 0 ? 'better' : 'worse';
  return { tone, text: parts.join(', ') };
}
