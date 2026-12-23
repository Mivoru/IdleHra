// Modul: THE MARKET, FOR ONE SET (2026-12-23). The planner knew which pieces a
// character still lacks and the Market could only be asked for one name at a
// time. This turns a plan into the Market's exact-item filter. The set travels
// as the request's tab ("set:12"), like every other cross-screen link.
import type { SetPlan } from './setPlanner';

const PREFIX = 'set:';

export const marketSetTab = (setId: number) => `${PREFIX}${setId}`;

/** The set a request asks for, or null when the tab is something else. */
export function setFromTab(tab: string | null): number | null {
  if (!tab?.startsWith(PREFIX)) return null;
  const id = Number(tab.slice(PREFIX.length));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The pieces nobody on the account owns: a bagged or worn copy is not shopping. */
export function wantedPieces(plan: SetPlan | null): string[] {
  return plan ? plan.pieces.filter((p) => p.state === 'missing').map((p) => p.piece.BaseItemId) : [];
}
