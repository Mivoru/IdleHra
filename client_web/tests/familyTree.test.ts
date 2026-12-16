import { describe, expect, it } from 'vitest';
import { countLabel, householdRole, layoutFocus, nodeTitle, parentLine, rowLabel } from '../src/lib/ui/familyTree';
import { familyMembersQueryString, type FamilyEdge, type FamilyFocusView, type FamilyNode } from '../src/lib/net/rest';

function member(key: string, name: string): FamilyNode {
  return { Key: key, Kind: 'member', CharacterId: key.slice(2), Name: name, MoreUp: false, MoreDown: false };
}
function edge(parent: string, child: string, role: FamilyEdge['Role']): FamilyEdge {
  return { Parent: parent, Child: child, Role: role };
}

// Brigid is the mother of both Aed and Eithne, whose child is Cian.
const collapse: FamilyFocusView = {
  Focus: 'm:cian', Up: 3, Down: 2, Truncated: false,
  Nodes: [member('m:cian', 'Cian'), member('m:aed', 'Aed'), member('m:eithne', 'Eithne'), member('m:brigid', 'Brigid'), member('m:donn', 'Donn'), member('m:sister', 'Fand')],
  Edges: [
    edge('m:aed', 'm:cian', 'father'), edge('m:eithne', 'm:cian', 'mother'),
    edge('m:aed', 'm:sister', 'father'), edge('m:eithne', 'm:sister', 'mother'),
    edge('m:donn', 'm:aed', 'father'), edge('m:brigid', 'm:aed', 'mother'),
    edge('m:donn', 'm:eithne', 'father'), edge('m:brigid', 'm:eithne', 'mother'),
  ],
};

describe('the family tree layout', () => {
  it('puts each node in one row by its distance from the focus', () => {
    const layout = layoutFocus(collapse);
    expect(layout.rows.map((r) => r.depth)).toEqual([-2, -1, 0]);
    expect(layout.rows[0].nodes.map((n) => n.Name).sort()).toEqual(['Brigid', 'Donn']);
    expect(layout.rows[1].nodes.map((n) => n.Name).sort()).toEqual(['Aed', 'Eithne']);
    // The focus leads its own row; the sibling follows.
    expect(layout.rows[2].nodes.map((n) => n.Name)).toEqual(['Cian', 'Fand']);
    const all = layout.rows.flatMap((r) => r.nodes.map((n) => n.Key));
    expect(new Set(all).size).toBe(all.length);
  });

  it('marks an ancestor on both sides of the focus, and nobody else', () => {
    const layout = layoutFocus(collapse);
    expect([...layout.collapsed].sort()).toEqual(['m:brigid', 'm:donn']);
  });

  it('names the parents father first, and placeholders by what they are', () => {
    const layout = layoutFocus(collapse);
    expect(parentLine(layout, 'm:cian')).toBe('Child of Aed and Eithne');
    expect(parentLine(layout, 'm:brigid')).toBe('');
    expect(nodeTitle({ Key: 'u:x', Kind: 'unknown', MoreUp: false, MoreDown: false })).toBe('Unknown ancestor');
    expect(nodeTitle({ Key: 'n:7', Kind: 'newcomer', RaceId: 5, MoreUp: false, MoreDown: false })).toBe('Inn newcomer');
  });

  it('places descendants below and labels far rows', () => {
    const view: FamilyFocusView = {
      Focus: 'm:a', Up: 0, Down: 2, Truncated: false,
      Nodes: [member('m:a', 'A'), member('m:b', 'B'), member('m:c', 'C')],
      Edges: [edge('m:a', 'm:b', 'father'), edge('m:b', 'm:c', 'mother')],
    };
    expect(layoutFocus(view).rows.map((r) => [r.depth, r.label])).toEqual([[0, 'Same generation'], [1, 'Children'], [2, 'Grandchildren']]);
    expect(rowLabel(-5)).toBe('3× great-grandparents');
    expect(rowLabel(4)).toBe('2× great-grandchildren');
  });

  it('builds the members query string in a fixed order and drops empty fields', () => {
    expect(familyMembersQueryString({ q: 'ai', generationFrom: 2, status: 'retired', race: undefined, limit: 50 }))
      .toBe('generationFrom=2&status=retired&q=ai&limit=50');
    expect(familyMembersQueryString({ q: '' })).toBe('');
  });
});

describe('householdRole (F3 marks in the tree)', () => {
  const head = '6f1c2a3b-0000-4000-8000-000000000001';
  const heir = '6f1c2a3b-0000-4000-8000-000000000002';
  it('marks the Head and the heir, and nobody else', () => {
    expect(householdRole(head, head, heir)).toBe('head');
    expect(householdRole(heir, head, heir)).toBe('heir');
    expect(householdRole('6f1c2a3b-0000-4000-8000-000000000003', head, heir)).toBeNull();
  });
  it('compares ids without regard to case', () => {
    expect(householdRole(head.toUpperCase(), head, undefined)).toBe('head');
  });
  it('marks nothing while the household is unknown or for a node without a character', () => {
    expect(householdRole(head, undefined, undefined)).toBeNull();
    expect(householdRole(undefined, head, heir)).toBeNull();
  });
});

describe('countLabel', () => {
  it('says one generation, not one generations', () => {
    expect(countLabel(1, 'generation', 'generations')).toBe('1 generation');
    expect(countLabel(3, 'generation', 'generations')).toBe('3 generations');
    expect(countLabel(0, 'member', 'members')).toBe('0 members');
  });
});
