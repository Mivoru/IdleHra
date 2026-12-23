// How the two fighters move, once heroScene.ts has decided that they do.
//
// Modul: ELEMENT.ANIMATE, NOT A KEYED REMOUNT. Every blow used to rebuild the
// monster's picture inside {#key}, because that is how a CSS animation is made
// to run twice. In a fast fight that was a new image, a new filter and a new
// layer several times a second (6 fps with the CPU throttled 4x, measured
// 2026-12-23). The nodes stay now, and an animation that is overtaken is
// cancelled, so nothing can queue. Transform and opacity only.
import { prefersReducedMotion } from 'svelte/motion';
import type { HeroMotion, MonsterMotion } from './heroScene';

interface Motion {
  ms: number;
  frames: Keyframe[];
  /** Played instead under reduced motion: a fade only. Without it, nothing plays. */
  calm?: Keyframe[];
}

// The hero reaches the monster at about 90 ms, and the recoils below stand
// still until then: cause first, then effect.
const lunge = (reach: string): Motion => ({
  ms: 320,
  frames: [
    { transform: 'none', easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
    { transform: `translate(${reach}, -0.15rem) rotate(5deg) scale(1.06)`, offset: 0.28 },
    { transform: `translate(${reach}, -0.15rem) rotate(5deg) scale(1.06)`, offset: 0.42, easing: 'cubic-bezier(0.3, 0, 0.3, 1)' },
    { transform: 'none' },
  ],
});

/** A blade closes the distance; a bow or a wand leans into the shot. */
const MELEE = lunge('2.6rem');
const RANGED = lunge('0.8rem');

export function heroMotionFor(motion: NonNullable<HeroMotion>, weaponKind: number): Motion {
  switch (motion) {
    case 'lunge':
      return weaponKind === 0 ? MELEE : RANGED;
    case 'flinch':
      return {
        ms: 260,
        frames: [
          { transform: 'none', opacity: 1, offset: 0 },
          { transform: 'none', opacity: 1, offset: 0.2 },
          { transform: 'translateX(-0.6rem) rotate(-5deg)', opacity: 0.75, offset: 0.45 },
          { transform: 'none', opacity: 1, offset: 1 },
        ],
      };
    // A blocked blow is taken standing: a dip behind the shield, no step back.
    case 'guard':
      return {
        ms: 280,
        frames: [
          { transform: 'none', offset: 0 },
          { transform: 'none', offset: 0.2 },
          { transform: 'translateX(-0.15rem) scale(0.94)', offset: 0.45 },
          { transform: 'none', offset: 1 },
        ],
      };
  }
}

// The recoils keep the owner's 2026-10-28 ruling: one push and an eased settle,
// no shake. A critical hit pushes further and settles longer.
export const MONSTER_MOTION: Record<NonNullable<MonsterMotion>, Motion> = {
  struck: {
    ms: 380,
    frames: [
      { transform: 'none', offset: 0 },
      { transform: 'none', offset: 0.18 },
      { transform: 'translate(9px, 1px) rotate(1deg) scale(0.98)', offset: 0.38 },
      { transform: 'none', offset: 1 },
    ],
  },
  heavy: {
    ms: 520,
    frames: [
      { transform: 'none', offset: 0 },
      { transform: 'none', offset: 0.14 },
      { transform: 'translate(20px, 3px) rotate(3deg) scale(0.95)', offset: 0.32 },
      { transform: 'none', offset: 1 },
    ],
  },
  // A short lean back, then in: the lean is what makes it read as a swing.
  lunge: {
    ms: 340,
    frames: [
      { transform: 'none', offset: 0 },
      { transform: 'translateX(6px) scale(0.985)', offset: 0.2 },
      { transform: 'translate(-24px, 4px) rotate(-2deg) scale(1.05)', offset: 0.5 },
      { transform: 'none', offset: 1 },
    ],
  },
};

/** The white silhouette over a struck monster. */
export const FLASH: Record<'struck' | 'heavy', Motion> = {
  struck: { ms: 230, frames: [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 0.38, offset: 0.36 }, { opacity: 0 }] },
  heavy: { ms: 300, frames: [{ opacity: 0 }, { opacity: 0, offset: 0.23 }, { opacity: 0.65, offset: 0.28 }, { opacity: 0 }] },
};

/** The next monster steps in as the last one's pieces clear. */
export function arrival(clearAfterMs: number): Motion {
  const ms = clearAfterMs + 180;
  return {
    ms,
    frames: [
      { opacity: 0, transform: 'scale(0.94)', offset: 0 },
      { opacity: 0, transform: 'scale(0.94)', offset: clearAfterMs / ms },
      { opacity: 1, transform: 'none', offset: 1 },
    ],
    // Without it the fading body would lie over its identical successor.
    calm: [{ opacity: 0 }, { opacity: 0, offset: clearAfterMs / ms }, { opacity: 1 }],
  };
}

const running = new WeakMap<Element, Animation>();

/** Plays `motion`, dropping whatever the node was still doing. */
export function playMotion(node: Element | undefined, motion: Motion): void {
  if (!node) return;
  running.get(node)?.cancel();
  const frames = prefersReducedMotion.current ? motion.calm : motion.frames;
  if (frames) running.set(node, node.animate(frames, { duration: motion.ms }));
}
