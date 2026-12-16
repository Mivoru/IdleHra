// Modul: A KEPT EQUIPMENT DROP MAKES THE OWNED-ITEMS QUERIES STALE (signposts
// review, 2026-12-16).
//
// The inventory is a REST query refreshed when a command is acknowledged
// (processCommandResults). A drop is not a command, so a set piece that fell
// while the Character screen was open left the set line saying "still to
// find" until the player did something else or changed screens - exactly
// the moment the set panel exists for. Every kept equipment drop (one with
// an EquipmentInstances row; salvaged and material drops have InstanceId 0)
// now asks for one refresh, coalesced: drops arrive in bursts (a boss
// guarantee, offline catch-up, a fast build), and one refetch after the burst
// says the same as one per drop.

export const DROP_REFRESH_DELAY_MS = 2500;

export interface DropRefreshTimers {
  setTimeout: (fn: () => void, ms: number) => unknown;
}

export function createDropRefresh(fire: () => void, timers: DropRefreshTimers = globalThis, delayMs = DROP_REFRESH_DELAY_MS) {
  let pending = false;
  return {
    /** A drop arrived: refresh once, after the burst it belongs to. */
    noteDrop(dropKind: number, instanceId: number): void {
      if (dropKind !== 1 || !(instanceId > 0) || pending) return;
      pending = true;
      timers.setTimeout(() => {
        pending = false;
        fire();
      }, delayMs);
    },
  };
}
