import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { locationBackground } from '../src/lib/ui/sprites';
import { LOCATION_COUNT } from '../src/lib/ui/locations';

describe('region paintings', () => {
  it('has one file of its own for every region, and none outside them', () => {
    const urls = Array.from({ length: LOCATION_COUNT }, (_, i) => locationBackground(i + 1)!);
    expect(new Set(urls).size).toBe(LOCATION_COUNT);
    for (const url of urls) {
      const file = join(__dirname, '..', '..', 'client', 'Assets', 'Images', 'SpritesWeb', ...url.split('/sprites/')[1].split('/'));
      expect(existsSync(file), file).toBe(true);
    }
    expect(locationBackground(0)).toBeNull();
    expect(locationBackground(LOCATION_COUNT + 1)).toBeNull();
  });
});
