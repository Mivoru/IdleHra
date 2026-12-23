// Modul: WHERE A MATERIAL COMES FROM (2026-12-23). A recipe or an upgrade said
// "3 / 20 Birch Log" and left the player to search the Wiki for the place.
//
// This is gatheringNodes.ts read backwards, not a second table: the node ->
// material pairs live there once and are held to the server's loot rows by
// gatheringAndCrafting.test.ts. Every material the game charges today comes
// from a node (materialSources.test.ts reads the server's recipes and tiers).
// A material no node gives has no entry, and the caller then offers nothing
// to press rather than an invented place.
import { requestScreen, type ScreenRequest } from '../stores/navigation';
import { nodeRareBaseId, nodeYieldBaseId } from './gatheringNodes';
import { LOCATION_COUNT } from './locations';
import { PROFESSIONS } from './slots';

export interface MaterialNode {
  activityId: number;
  profession: string;
  /** 1-based, as locationName takes it. */
  location: number;
  /** The node's one-in-ten find rather than what it gives every time. */
  rare: boolean;
}

const nodesByMaterial = new Map<string, MaterialNode[]>();
for (const profession of PROFESSIONS) {
  for (let location = 1; location <= LOCATION_COUNT; location++) {
    const activityId = profession.band + location;
    for (const [baseId, rare] of [[nodeYieldBaseId(activityId), false], [nodeRareBaseId(activityId), true]] as const) {
      if (!baseId) continue;
      const node = { activityId, profession: profession.name, location, rare };
      nodesByMaterial.set(baseId, [...(nodesByMaterial.get(baseId) ?? []), node]);
    }
  }
}

const NONE: readonly MaterialNode[] = [];

/** The gathering nodes that give `baseId`; empty for gold, gear and anything no node gives. */
export function materialNodes(baseId: string): readonly MaterialNode[] {
  return nodesByMaterial.get(baseId) ?? NONE;
}

/** One line of a price: what it is, how much is held, how much is asked. */
export interface CostLine {
  id: string;
  held: number;
  need: number;
}

/** Whether a price line is worth a press: short of it, and there is a place to send the player. */
export function offersSource(line: CostLine): boolean {
  return line.held < line.need && materialNodes(line.id).length > 0;
}

/** Open Gathering on one node. Starts nothing: the player still presses Gather. */
export function goToNode(activityId: number): void {
  requestScreen('gathering', { focusNodeId: activityId });
}

// Taken once, as takeHuntRequest does and for its reason: the request store
// keeps its last value and Gathering mounts afresh on every visit.
let takenNonce = 0;

/** The node `request` asks Gathering for, the first time it is seen; otherwise 0. */
export function takeNodeRequest(request: ScreenRequest | null): number {
  if (!request || request.screen !== 'gathering' || !request.focusNodeId) return 0;
  if (request.nonce === takenNonce) return 0;
  takenNonce = request.nonce;
  return request.focusNodeId;
}
