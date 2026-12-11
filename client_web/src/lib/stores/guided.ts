import { writable } from 'svelte/store';
import type { StateUpdate } from '../net/protocol.generated';
import { nextTutorialStep, TutorialStep } from './tutorialSteps';

/*
 * Modul: THE GUIDED FIRST MINUTE (owner, 2026-09-28).
 *
 * The first two tutorial steps are not advice, they are a walk-through in the
 * style of a mobile game's tutorial: the screen dims, ONE control is lit, and
 * nothing else can be pressed until the player presses it. An earlier pass
 * deliberately removed a fence like this ("the panel points; it does not
 * fence" - tutorial.ts), because a fence that lasts locks a player out of their
 * own village. The owner chose the fence knowingly, so it is kept small instead:
 * two actions, about twenty seconds, a Skip on screen the whole time, and a
 * layer that FAILS OPEN - if the control it wants is not on the page, it does
 * not block at all (GuidedOverlay.svelte).
 *
 * Pure, like tutorialSteps.ts: given a snapshot, which stage is due. The DOM
 * half lives in the component.
 */

export interface GuideStage {
  /** Nav key of the screen the stage happens on. */
  screen: string;
  /** What the "take me there" button says. */
  screenLabel: string;
  /**
   * `data-guide` values, MOST specific first. The overlay lights the first one
   * present on the page - so "wear this" wins over "open the slot" once the
   * picker is open.
   */
  targets: readonly string[];
  /** One line per target, same order. */
  captions: readonly string[];
}

/*
 * Modul: ONE GUIDED STAGE NOW, THE WEAPON (masterplan P0-3, 2026-12-11).
 *
 * A new account starts with its forty fish already in larder slot 1 and its
 * founder already fighting the Field Mouse (StarterEquipmentGrant
 * .StartInTheFight), so the larder walk-through has nothing left to teach on
 * day one. It is also the stage that could not stay small: its control only
 * exists while there is something to load, so a player below level 2 with an
 * empty larder and no fish was covered on every screen by "Go to Auto-Eat",
 * sent to a larder with nothing to press, and covered again on the way out.
 * The larder step is still a coach cue for that player (tutorialSteps.ts) -
 * it points, it does not fence.
 */
const WEAPON: GuideStage = {
  screen: 'character',
  screenLabel: 'Go to Character',
  targets: ['wear-first', 'slot-0'],
  captions: ['Wear your claymore.', 'Tap the weapon slot - your claymore is in the chest.'],
};

/** The same stage while the founder is already fighting - bare-handed, which is the reason. */
const WEAPON_IN_A_FIGHT: GuideStage = {
  ...WEAPON,
  captions: [
    'Wear your claymore.',
    'Your founder is fighting bare-handed. Your claymore is in the chest - tap the weapon slot.',
  ],
};

/** A fight is running: activity ids 1-999 are monsters (ActivityIdBands on the server). */
export function isFighting(snapshot: StateUpdate): boolean {
  const activity = Number(snapshot.ActiveActivityId);
  return activity >= 1 && activity <= 999;
}

export function guidedStage(snapshot: StateUpdate | null, dismissed: boolean): GuideStage | null {
  if (dismissed || !snapshot) return null;
  const step = nextTutorialStep(snapshot);
  if (!step) return null;
  if (step.step === TutorialStep.EquipADrop) return isFighting(snapshot) ? WEAPON_IN_A_FIGHT : WEAPON;
  return null;
}

/**
 * Modul: task 109 - whether GuidedOverlay is covering the screen right now,
 * written by the overlay alone. The coach panel hides while it is: the guided
 * card and the coach pill used to show at once, two tutorials talking over
 * each other. A stage can be due while the overlay is off (a modal is up, or
 * the control never appeared), so this is the overlay's own `mode`, not
 * `guidedStage() !== null`.
 */
export const guidedShowing = writable(false);
