import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECOR_LOOK } from '../src/lib/village/decorArt';
import { paintOrder, type Placement } from '../src/lib/village/iso';

const here = dirname(fileURLToPath(import.meta.url));
const catalogSource = readFileSync(
  join(here, '..', '..', 'server', 'FolkIdle.Server', 'Domain', 'Progression', 'VillageDecorations.cs'),
  'utf8',
);
const serverIds = [...catalogSource.matchAll(/(?:Piece|PathTile)\("([a-z_]+)"/g)].map((m) => m[1]);

// Modul: the decoration catalog is the server's (VillageDecorations.Catalog);
// the client only knows how each kind looks. A kind sold without a look would
// draw as a grey box, a look without a kind is dead weight.
describe('village decorations', () => {
  it('have a look for every kind the server sells, and none it does not', () => {
    expect(serverIds.length).toBeGreaterThan(20);
    expect(Object.keys(DECOR_LOOK).sort()).toEqual([...serverIds].sort());
  });

  it('draw hundreds of pieces in order without stalling', () => {
    // The nine buildings plus a 20x20 field of one-tile pieces around them.
    const placements: Placement[] = [{ BuildingId: 9, X: 10, Y: 10, Size: 4 }];
    let id = 1_000_000;
    for (let x = 0; x < 24; x++)
      for (let y = 0; y < 24; y++)
        if ((x < 10 || x >= 14 || y < 10 || y >= 14) && (x + y) % 2 === 0) placements.push({ BuildingId: id++, X: x, Y: y, Size: 1 });
    const started = performance.now();
    const order = paintOrder(placements);
    expect(performance.now() - started).toBeLessThan(500);
    expect(order).toHaveLength(placements.length);
    // A piece in the Town Hall's row, right of it, is drawn after it.
    const hall = order.findIndex((p) => p.BuildingId === 9);
    const right = order.findIndex((p) => p.X === 14 && p.Y === 10);
    expect(right).toBeGreaterThan(hall);
  });
});

describe('village decoration art', () => {
  it('ships a picture for every piece the manifest lists', async () => {
    const { DECOR_ART } = await import('../src/lib/village/decorArt');
    const { existsSync } = await import('node:fs');
    for (const kind of Object.keys(DECOR_ART)) {
      expect(existsSync(join(here, '..', 'public', 'village', 'decor', `${kind}.webp`)), kind).toBe(true);
      expect(serverIds).toContain(kind);
    }
  });
});

describe('event decorations', () => {
  it('uses the server number for a decoration in the event shop', async () => {
    const { EVENT_SHOP_KIND } = await import('../src/lib/net/seasonalEvent');
    const registry = readFileSync(join(here, '../../server/FolkIdle.Server/Domain/Progression/SeasonalEventRegistry.cs'), 'utf8');
    expect(registry).toMatch(new RegExp(`Decoration = ${EVENT_SHOP_KIND.Decoration},`));
  });

  it('knows how every event decoration looks', () => {
    const events = [...catalogSource.matchAll(/EventPiece\("([a-z_]+)"/g)].map((m) => m[1]);
    expect(events).toHaveLength(12);
    for (const id of events) expect(DECOR_LOOK[id], id).toBeDefined();
  });
});
