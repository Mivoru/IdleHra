export type DepositDest = 'depot' | 'chain' | 'treasury';

export interface DepositDestination {
  key: DepositDest;
  label: string;
  hint: string;
  /** False while the server refuses it: the choice is not drawn. */
  open: boolean;
}

/**
 * Modul: DEPOT AND CHAIN ARE HIDDEN, NOT REMOVED. Both belong to Guild Wars,
 * which is on hold. The client sends item catalogue ids and the server accepts
 * only six old material ids, so every such gift was refused. Set `open` again
 * together with the server side when Guild Wars returns.
 */
export const DEPOSIT_DESTINATIONS: readonly DepositDestination[] = [
  { key: 'depot', label: 'Depot', hint: 'Fills the requirements listed above. The material leaves your backpack for good.', open: false },
  { key: 'chain', label: 'Chain', hint: 'Feeds the logistics production bar instead of the requirements.', open: false },
  { key: 'treasury', label: 'Treasury', hint: 'Pays for buffs and earns weekly ranking points. Buff materials only. The material leaves your backpack for good.', open: true },
];

export const OPEN_DESTINATIONS = DEPOSIT_DESTINATIONS.filter((d) => d.open);

export function isDestinationOpen(key: DepositDest): boolean {
  return OPEN_DESTINATIONS.some((d) => d.key === key);
}
