// Modul: F2, THE FAMILY TREE'S LAYOUT (docs/design/F2_FAMILY_TREE_DESIGN_2026_12.md).
// The server sends one focus window as nodes and edges; this turns it into
// rows a phone can read: generations above the focus, the focus's own
// generation (its siblings), and generations below. No drawing library and no
// canvas - rows of cards that each name their parents, which stays legible at
// 390px where a wide SVG tree does not.
//
// A ROW IS A DISTANCE FROM THE FOCUS, not the stored GenerationIndex. Kin
// breeding can make one ancestor both a grandparent and a great-grandparent;
// a breadth-first walk places it ONCE, at its nearest distance, and
// `collapsedAncestors` marks it so the card can say it stands on both sides.

import type { FamilyEdge, FamilyFocusView, FamilyNode } from '../net/rest';

export interface FamilyRow {
  /** Negative above the focus, 0 the focus's generation, positive below. */
  depth: number;
  label: string;
  nodes: FamilyNode[];
}

export interface FamilyLayout {
  rows: FamilyRow[];
  /** Child key -> the edges to its parents that are in the window. */
  parentsOf: Map<string, FamilyEdge[]>;
  /** Ancestors reached through both of the focus's parents (pedigree collapse). */
  collapsed: Set<string>;
  byKey: Map<string, FamilyNode>;
}

export function rowLabel(depth: number): string {
  if (depth === 0) return 'Same generation';
  if (depth === -1) return 'Parents';
  if (depth === -2) return 'Grandparents';
  if (depth === -3) return 'Great-grandparents';
  if (depth < -3) return `${-depth - 2}× great-grandparents`;
  if (depth === 1) return 'Children';
  if (depth === 2) return 'Grandchildren';
  if (depth === 3) return 'Great-grandchildren';
  return `${depth - 2}× great-grandchildren`;
}

/** Ancestors of `start` within the window, `start` excluded. */
function ancestorsOf(start: string, parentsOf: Map<string, FamilyEdge[]>): Set<string> {
  const seen = new Set<string>();
  const stack = (parentsOf.get(start) ?? []).map((e) => e.Parent);
  while (stack.length > 0) {
    const key = stack.pop()!;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const e of parentsOf.get(key) ?? []) stack.push(e.Parent);
  }
  return seen;
}

export function layoutFocus(view: FamilyFocusView): FamilyLayout {
  const byKey = new Map(view.Nodes.map((n) => [n.Key, n] as const));
  const parentsOf = new Map<string, FamilyEdge[]>();
  const childrenOf = new Map<string, string[]>();
  for (const edge of view.Edges) {
    if (!byKey.has(edge.Parent) || !byKey.has(edge.Child)) continue;
    (parentsOf.get(edge.Child) ?? parentsOf.set(edge.Child, []).get(edge.Child)!).push(edge);
    (childrenOf.get(edge.Parent) ?? childrenOf.set(edge.Parent, []).get(edge.Parent)!).push(edge.Child);
  }

  // Breadth first from the focus: a parent is one row up, a child one row
  // down, so a sibling (up to a parent, down again) lands on row 0.
  const depth = new Map<string, number>([[view.Focus, 0]]);
  const queue = [view.Focus];
  while (queue.length > 0) {
    const key = queue.shift()!;
    const d = depth.get(key)!;
    for (const e of parentsOf.get(key) ?? []) {
      if (!depth.has(e.Parent)) { depth.set(e.Parent, d - 1); queue.push(e.Parent); }
    }
    for (const child of childrenOf.get(key) ?? []) {
      if (!depth.has(child)) { depth.set(child, d + 1); queue.push(child); }
    }
  }

  const rows = new Map<number, FamilyNode[]>();
  for (const node of view.Nodes) {
    const d = depth.get(node.Key);
    if (d === undefined) continue; // not connected to the focus: the server never sends one
    (rows.get(d) ?? rows.set(d, []).get(d)!).push(node);
  }
  // The focus first on its own row, then the server's order (oldest first).
  const own = rows.get(0);
  if (own) own.sort((a, b) => (a.Key === view.Focus ? -1 : b.Key === view.Focus ? 1 : 0));

  const focusParents = (parentsOf.get(view.Focus) ?? []).map((e) => e.Parent);
  const collapsed = new Set<string>();
  if (focusParents.length >= 2) {
    const sides = focusParents.map((p) => new Set([p, ...ancestorsOf(p, parentsOf)]));
    for (const key of sides[0]) if (sides.slice(1).some((s) => s.has(key))) collapsed.add(key);
  }

  return {
    rows: [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([d, nodes]) => ({ depth: d, label: rowLabel(d), nodes })),
    parentsOf,
    collapsed,
    byKey,
  };
}

/** What a card calls a node: a name, or what is known instead of one. */
export function nodeTitle(node: FamilyNode): string {
  if (node.Kind === 'unknown') return 'Unknown ancestor';
  if (node.Kind === 'newcomer') return 'Inn newcomer';
  return node.Name && node.Name.length > 0 ? node.Name : 'Unnamed';
}

/** "Child of Aed and Eithne" from the edges in the window; empty for a founder. */
export function parentLine(layout: FamilyLayout, key: string): string {
  const edges = layout.parentsOf.get(key) ?? [];
  if (edges.length === 0) return '';
  const names = edges
    .slice()
    .sort((a, b) => (a.Role === 'father' ? -1 : b.Role === 'father' ? 1 : 0))
    .map((e) => nodeTitle(layout.byKey.get(e.Parent)!));
  return `Child of ${names.join(' and ')}`;
}

export const STATUS_LABEL: Record<string, string> = {
  roster: 'In the roster',
  retired: 'Retired',
  remembered: 'Remembered',
};

/** F1's ChronicleBirthOrigin, as a phrase. 0 is a row backfilled without one. */
export function originLabel(origin: number | undefined): string {
  switch (origin) {
    case 1: return 'Founder of the line';
    case 2: return 'Joined with a new race';
    case 3: return 'Born to two of the family';
    case 4: return 'Born to a newcomer from the Inn';
    default: return 'Origin not recorded';
  }
}

/**
 * The household role a family member holds (F3), for the tree's marks.
 *
 * Modul: ONE FAMILY, ONE HEAD (family design review, 2026-12-12). The Head
 * and the heir were named on the Household tab and badged in the Hall, but
 * the tree - the screen where a player looks for "who is who" - drew them as
 * any other member. Ids compare case-insensitively: the household and the
 * family graph are two endpoints, each formatting a Guid itself.
 */
export function householdRole(
  characterId: string | undefined,
  headId: string | undefined,
  heirId: string | undefined,
): 'head' | 'heir' | null {
  if (!characterId) return null;
  const id = characterId.toLowerCase();
  if (headId && id === headId.toLowerCase()) return 'head';
  if (heirId && id === heirId.toLowerCase()) return 'heir';
  return null;
}

/** "1 member", "3 members": the counters above the tree said "1 generations". */
export function countLabel(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
