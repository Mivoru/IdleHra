import { describe, expect, it } from 'vitest';
import { BUILDING_LINKS } from '../src/lib/village/buildingLinks';
import { SCREEN_KEYS } from '../src/lib/ui/screens';
import { BUILDINGS } from '../src/lib/net/commands';
import { PROFESSIONS } from '../src/lib/ui/slots';

// Modul: a building card's Open button must never lead nowhere. Every screen
// link names a real screen key, every section link a test id the Village
// screen renders, and a Gathering link a profession section that exists.
describe('building card links', () => {
  it('point only at screens that exist', () => {
    for (const link of Object.values(BUILDING_LINKS)) {
      if (link.kind === 'screen') expect(SCREEN_KEYS as readonly string[]).toContain(link.screen);
    }
  });

  it('name only buildings that exist', () => {
    const ids = BUILDINGS.map((b) => b.id);
    for (const id of Object.keys(BUILDING_LINKS)) expect(ids).toContain(Number(id));
  });

  it('open Gathering on a real profession section', () => {
    const names = PROFESSIONS.map((p) => p.name);
    for (const link of Object.values(BUILDING_LINKS)) {
      if (link.kind === 'screen' && link.screen === 'gathering') expect(names).toContain(link.tab);
    }
    expect(BUILDING_LINKS[7]).toMatchObject({ screen: 'gathering', tab: 'Mining' });
    expect(BUILDING_LINKS[5]).toMatchObject({ screen: 'gathering', tab: 'Woodcutting' });
  });

  it('give the Shrine no Open button, since it has no screen', () => {
    expect(BUILDING_LINKS[11]).toBeUndefined();
  });
});
