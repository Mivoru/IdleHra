import type { InnEffect } from '../net/rest';

const hours = (seconds: number) => `${Math.round(seconds / 3600)} h`;

/**
 * What the Inn gives now and what its next level changes, in one line.
 *
 * Modul: ONLY WHAT CHANGES. The places stop growing at level 10 and the wait
 * at 12, so a fixed list would print "16 places, then 16 places" and hide the
 * one number the level is really bought for.
 */
export function innNote(now: InnEffect | undefined, next: InnEffect | null | undefined): string {
  if (!now) return '';
  const traits = (e: InnEffect) => `${e.TraitPercent}% of them bring a trait`;
  const at = (e: InnEffect) =>
    `one arrives every ${hours(e.IntervalSeconds)}, room for ${e.PopulationCap}, aptitudes ${e.AptitudeMin}-${e.AptitudeMax}, ${traits(e)}`;
  if (now.Level < 1) return next ? `At level 1: ${at(next)}.` : '';
  const current = `Now ${at(now)}.`;
  if (!next) return current;

  const changes: string[] = [];
  if (next.IntervalSeconds !== now.IntervalSeconds) changes.push(`one every ${hours(next.IntervalSeconds)}`);
  if (next.PopulationCap !== now.PopulationCap) changes.push(`room for ${next.PopulationCap}`);
  if (next.AptitudeMin !== now.AptitudeMin || next.AptitudeMax !== now.AptitudeMax)
    changes.push(`aptitudes ${next.AptitudeMin}-${next.AptitudeMax}`);
  if (next.TraitPercent !== now.TraitPercent) changes.push(traits(next));
  if (next.LegendaryTraits && !now.LegendaryTraits) changes.push('Legendary traits can appear');
  return changes.length ? `${current} Level ${next.Level}: ${changes.join(', ')}.` : current;
}
