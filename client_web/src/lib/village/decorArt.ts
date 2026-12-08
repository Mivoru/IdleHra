// Modul: HOW A DECORATION LOOKS (2026-12-08). Until a piece's painted art
// exists (DECOR_ART, filled by tools/village-art for client_web/public/
// village/decor/<id>.webp), it is drawn as a simple shape in its own colour,
// so the shop and the editor work before the art lands - the same rule as
// the buildings' coloured blocks. Path tiles are always flat ground.

import decorArtJson from './decorArt.json';

export type DecorShape = 'tree' | 'conifer' | 'bush' | 'flat' | 'block' | 'round' | 'tall';

export interface DecorLook {
  shape: DecorShape;
  color: number;
  /** Height of the shape in world pixels at zoom 1. */
  height: number;
}

export const DECOR_LOOK: Readonly<Record<string, DecorLook>> = {
  birch: { shape: 'tree', color: 0x8fbf4a, height: 90 },
  spruce: { shape: 'conifer', color: 0x2f6b3a, height: 100 },
  bush: { shape: 'bush', color: 0x4f8f3a, height: 28 },
  flower_bed: { shape: 'flat', color: 0xd96b8a, height: 6 },
  stone: { shape: 'round', color: 0x8a8f86, height: 18 },
  dirt_path: { shape: 'flat', color: 0x9c7a4f, height: 0 },
  wattle_fence: { shape: 'block', color: 0x8d6b42, height: 22 },
  bench: { shape: 'block', color: 0x7a5232, height: 16 },
  hay_bales: { shape: 'round', color: 0xd9b84a, height: 24 },
  log_pile: { shape: 'block', color: 0x6b4a2a, height: 22 },
  cottage: { shape: 'block', color: 0xa07850, height: 70 },
  well: { shape: 'round', color: 0x7f8590, height: 30 },
  vegetable_patch: { shape: 'flat', color: 0x5f7f2f, height: 8 },
  stone_path: { shape: 'flat', color: 0x9a9890, height: 0 },
  carved_idol: { shape: 'tall', color: 0x8a5a32, height: 70 },
  beehives: { shape: 'block', color: 0xc9a227, height: 24 },
  cart: { shape: 'block', color: 0x8a6232, height: 26 },
  pond: { shape: 'flat', color: 0x3f7fae, height: 2 },
  footbridge: { shape: 'flat', color: 0x8d6b42, height: 6 },
  palisade: { shape: 'tall', color: 0x6b4a2a, height: 46 },
  wayside_shrine: { shape: 'tall', color: 0x9a7a52, height: 56 },
  market_stall: { shape: 'block', color: 0xb5523b, height: 44 },
  stone_wall: { shape: 'block', color: 0x8a8a84, height: 32 },
  watchtower: { shape: 'tall', color: 0x7a5a3a, height: 140 },
  founder_statue: { shape: 'tall', color: 0xb8b4a8, height: 90 },
  fountain: { shape: 'round', color: 0x9aa4ae, height: 36 },
  // Event decorations (package 4); painted ones replace these via DECOR_ART.
  harvest_lantern: { shape: 'round', color: 0xe08a2c, height: 18 },
  straw_guardian: { shape: 'tall', color: 0xd9b25a, height: 70 },
  harvest_bonfire: { shape: 'round', color: 0xd9542c, height: 30 },
  snow_lantern: { shape: 'round', color: 0xdfe8ef, height: 18 },
  winter_feast_table: { shape: 'block', color: 0x8a5a3a, height: 22 },
  decorated_spruce: { shape: 'conifer', color: 0x2f5a3a, height: 80 },
  egg_basket: { shape: 'round', color: 0xc9a26a, height: 14 },
  flower_arch: { shape: 'tall', color: 0xd98ab0, height: 64 },
  willow_garland: { shape: 'tall', color: 0x9aa860, height: 56 },
  wreath_stand: { shape: 'tall', color: 0x8fb05a, height: 40 },
  ribbon_maypole: { shape: 'tall', color: 0xd9c25a, height: 90 },
  kupala_bonfire: { shape: 'round', color: 0xe0702c, height: 30 },
};

export const DEFAULT_LOOK: DecorLook = { shape: 'block', color: 0x999999, height: 20 };

export function lookOf(kind: string): DecorLook {
  return DECOR_LOOK[kind] ?? DEFAULT_LOOK;
}

/** Painted pieces: id to the sprite's size and the ground point under its footprint's centre. */
export interface DecorArt {
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
}
// Written by tools/village-art/decor.py for every piece whose picture exists.
export const DECOR_ART: Readonly<Record<string, DecorArt>> = decorArtJson;

export function decorArtUrl(kind: string): string {
  return `/village/decor/${kind}.webp`;
}
