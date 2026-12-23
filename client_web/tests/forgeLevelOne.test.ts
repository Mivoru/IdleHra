import { describe, it, expect } from 'vitest';
import { FIRST_FUSING_FORGE_LEVEL, forgeTooSmallToFuse } from '../src/lib/ui/fusionRows';
import { BUILDINGS } from '../src/lib/net/commands';

describe('a Forge too small to fuse', () => {
  it('is level 1 only: 0 is not built, 2 makes the first fusion', () => {
    expect([0, 1, 2, 5].map(forgeTooSmallToFuse)).toEqual([false, true, false, false]);
  });

  it('is said on the Village building', () => {
    const forge = BUILDINGS.find((b) => b.name === 'Forge')!;
    expect(forge.what).toContain('level 1 it cannot fuse anything');
    expect(forge.what).toContain(`level ${FIRST_FUSING_FORGE_LEVEL}`);
  });
});
