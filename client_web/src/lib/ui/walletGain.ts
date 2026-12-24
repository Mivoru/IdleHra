// Modul: WHAT THE HEADER'S "+1 250" SAYS (owner, 2026-12-23).
//
// The server counts what rewards have paid this connection (WalletGainGold and
// WalletGainDiamonds on the snapshot) and sends it with the balance that holds
// it. This turns the count into the amount on screen: how far it rose, with
// gains that come close together added into one. It never touches the balance.
//
// Kills are not in the count, and neither is anything spent.

/** How long an amount stays after the last gain that went into it. */
export const GAIN_SHOWN_MS = 2600;

export interface GainState {
  /** The server's count at the last snapshot; null before the first one. */
  readonly total: number | null;
  /** The amount on screen, 0 when there is none. */
  readonly amount: number;
}

export const NO_GAIN: GainState = { total: null, amount: 0 };

/** The state after a snapshot whose count is `total`. */
export function noteTotal(state: GainState, total: number): GainState {
  // An older server sends no count.
  if (!Number.isFinite(total)) return state;
  // The first snapshot is where counting starts. So is a lower count: that is
  // a new connection, and its rewards were not paid just now.
  if (state.total === null || total < state.total) return { total, amount: state.total === null ? 0 : state.amount };
  if (total === state.total) return state;
  return { total, amount: state.amount + (total - state.total) };
}

/** The state once the amount has been on screen long enough. */
export function dismiss(state: GainState): GainState {
  return state.amount === 0 ? state : { ...state, amount: 0 };
}

/** One sentence for a screen reader, or '' when nothing came in. */
export function gainMessage(gold: number, diamonds: number, format: (n: number) => string): string {
  const parts: string[] = [];
  if (gold > 0) parts.push(`${format(gold)} gold`);
  if (diamonds > 0) parts.push(`${format(diamonds)} ${diamonds === 1 ? 'diamond' : 'diamonds'}`);
  return parts.length ? `Received ${parts.join(' and ')}` : '';
}
