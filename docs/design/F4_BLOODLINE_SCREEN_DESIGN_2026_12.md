# F4: one Bloodline screen (design, 2026-12-11; built the same day)

> **As built** (`feature/f4-bloodline-chronicle`, 072a4573 server, 8a4b3167
> client): the new tab is **History** (screen key `familyhistory`), not
> "Chronicle" - that word, its query key and its fetch function already
> belong to the daily Chronicle pass, and two "Chronicle" screens would be
> the vocabulary collision spec section 6 forbids. The tab order is
> unchanged (Breeding, Hall, Family, Household, History, Inheritance):
> moving Family first would change the tab the Bloodline entry opens for
> every player and gains little. The route is
> `GET /api/v1/family/chronicle`. F5 added a "Deeds" filter.

Slice F4 of `FAMILY_DESIGN_SPEC_2026_12.md` (section 5.6), after F2 (the
tree) and F3 (the Head and the heir). Owner brief of 2026-12-11: one clear
entry into the family, with tabs for the tree, the members, the chronicle,
the Head and heir, and the family's statistics and history. Duplicate
nothing that already exists; do not add another complicated menu.

## 1. Today (on `feature/f3-head-heir`)

The menu entry "Bloodline" opens five tabs: Breeding, Ancestors (the Hall:
cap, keep marks, slots, the rebirth link), Family (F2: tree and members),
Household (F3: Head, heir, their history), Inheritance (the diamond shop
of permanent account bonuses, which the spec says needs another name).

What is missing: the chronicle itself has no screen. Births, retirements,
handovers and Head changes are recorded, but only the Head changes are
readable (in Household). The family statistics the server already
computes (`FamilyTree.Summary`: members by generation and race, founders,
unknown ancestors, Inn newcomers) show as two counters.

## 2. Proposal

Keep one menu entry and five tabs. Change what two of them hold:

| Tab | Holds | Change |
|---|---|---|
| **Family** | The tree and the members (F2) | Unchanged. It becomes the first tab, the one the entry opens |
| **Household** | The Head, the heir, the handover line, who can take a role | Its history list moves to Chronicle; it keeps the last three changes and a link to the Chronicle filtered to the household |
| **Chronicle** (new) | Every chronicle row as a timeline, newest life first, with a filter: all, births, departures, households (Head, heir, handover). Above it, the family in numbers: members, generations, members per generation and per race, founders, ancestors not recorded, Inn newcomers who joined, lives lived, the deepest generation | Replaces nothing; it is the screen the chronicle never had |
| **Hall** (today "Ancestors") | Cap, keep marks, slots, who carries | Renamed in the tab only, because "ancestor" now means everyone in the chronicle (spec section 6) |
| **Breeding** | As today | Unchanged |

Inheritance stays reachable where it is until the owner names it
(spec decision 6); F4 does not move it.

## 3. Server

One read route, paged like F2's members:
`GET /api/v1/family/chronicle?kind=&cursor=&limit=` over
`family_chronicle_events` (index `(PlayerId, Kind)` exists; add
`(PlayerId, Id)` ordering by the primary key). Names come from the Birth
rows, so a culled member keeps its name. The numbers come from
`FamilyTree.Summary`, plus a count of Handover rows for lives lived. No
write, no migration.

## 4. Tests

Server: paging and filters on a 5,000-row chronicle (the F2 fixture), a
foreign account's rows never appear, names resolve for culled members.
Client: vitest for the timeline wording (shared with `household.ts`), the
exercise ancestors section checks the Chronicle tab after the household
round trip (the rows it wrote appear), and the geometry checks at three
widths.

## 5. Open for the owner

- The Inheritance name (spec decision 6) - unchanged by F4.
- Whether Breeding belongs under Bloodline or under the Village (the Inn
  and the Grounds are buildings). Recommendation: stay, because breeding is
  the family's main verb.
