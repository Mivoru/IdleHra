/** GatheringToolEngine.MinRequiredTicks: no harvest takes under 0.2 s. */
export const MIN_GATHER_TICKS = 2;

/**
 * Ticks one harvest takes, from the stat sheet's speed row. The same floor as
 * GatheringToolEngine.ComputeRequiredTicks; the row carries the fraction of a
 * percent, because a rounded one could land a whole tick away from the server.
 */
export function harvestTicks(baseTicks: number, speedPct: number): number {
  // The nudge keeps an exact division exact: 7.999999999 is eight ticks.
  const ticks = Math.floor((baseTicks * 100) / (100 + speedPct) + 1e-9);
  return Math.max(MIN_GATHER_TICKS, ticks);
}
