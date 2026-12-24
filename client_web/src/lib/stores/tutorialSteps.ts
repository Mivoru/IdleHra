// Modul: THE RULE, with nothing else in it.
//
// Which of the three onboarding steps is outstanding is a pure function of one
// state packet - no stores, no browser, no network. It lived in the store file
// next to localStorage and a derived over the live connection, which meant a
// test could not reach the rule without dragging in an AudioContext and a
// WebSocket that do not exist in a node runner.
//
// Testing the wiring is not the same as testing the rule, and only one of the
// two is worth a test here.
import type { StateUpdate } from '../net/protocol.generated';
import { xpToNextLevel } from '../ui/levelCurve';

// Modul: these numbers are IDENTITY, not order. The order is the order of
// STEPS below, and it changed on 2026-09-02 without these moving: a step's
// number appears in no storage and on no wire, so renumbering them would be
// churn that could only introduce a mismatch.
export const TutorialStep = {
  Inactive: 0,
  WinAFight: 1,
  EquipADrop: 2,
  StockTheLarder: 3,
  Completed: 4,
} as const;

export type TutorialStepValue = (typeof TutorialStep)[keyof typeof TutorialStep];





/**
 * Each step, and the fact on the wire that means it is done.
 *
 * Modul: THE LARDER COMES FIRST, and this order is a hard dependency rather
 * than a preference. Measured on a brand-new account against the live server
 * on 2026-09-02:
 *
 *   naked, empty larder : dead at 29 s, Field Mouse still on 264 of its 465 HP
 *   after 60 s fishing  : dead at 65 s, Field Mouse down to 73 - closer, still lost
 *   a properly stocked larder is what turns that into a win
 *
 * The pacing model agrees and always did: the test that pins the opening kill
 * at about seventy-five seconds, ProgressionRateTests
 * .TheFirstMonsterTakesAboutSeventyFiveSeconds, hands its simulated character
 * a million bites of food, and its own comment says that without them "the
 * character dies in about thirty seconds". Region 1's attack was deliberately
 * left un-tripled for the same reason. So the balance is right GIVEN food, and
 * nothing here needs retuning.
 *
 * What was wrong was that onboarding asked for a kill first. The steps block
 * each other in order, so a new player was told to fight, could not win, and
 * never saw the food advice at all - it was step three, behind two steps that
 * a fight has to complete. The game's entrance was closed, and closed in a way
 * that looked like the player being bad at it.
 *
 * Equipment moves to last because that is also its real position: a weapon
 * comes off a corpse, so it cannot precede the kill that drops it.
 */
/*
 * Modul: 2026-09-28 - A STARTER KIT, AND THE WEAPON MOVES UP. The owner
 * reversed "no starter weapon": a new account now starts with sixty fish (ten until 2026-11-01, forty until 2026-12-25) and a
 * Normal claymore in the chest (StarterEquipmentGrant). So the order is
 * larder, weapon, THEN the fight - the fight is winnable once both are done,
 * and wearing the weapon no longer has to wait for a drop. The first two
 * steps are GUIDED (guided.ts): the screen dims and only the one control the
 * step needs can be pressed.
 */
/**
 * Modul: LEVEL 2 ENDS THE TUTORIAL, and it has to say so (2026-12-11).
 *
 * The steps are a pure function of the snapshot, with no latch, so a step
 * whose fact later stopped being true came BACK. The larder is the one that
 * does: forty starter fish last about six Field Mice, which is about level 2,
 * and the starter order then sends the character fishing with an empty
 * larder. Measured on a fresh guest against RC12: level 2 at 194.5 s, the
 * cue gone, and at 212.6 s the guided overlay was back over the whole screen
 * - "Load your fish into the larder", nothing pressable but "Go to Auto-Eat"
 * and Skip - for every new player who had not skipped the tutorial, and for
 * every later empty larder after that. A fence that returns is exactly the
 * "locks a player out of their own village" the guided minute promised not
 * to be (guided.ts).
 *
 * Level 2 is the last step's own fact, so a player who has reached it has
 * done the tutorial; the two earlier steps count as done from then on,
 * whatever the larder or the weapon slot holds later.
 */
const pastTheTutorial = (s: StateUpdate) => s.CurrentLevel >= 2;

const STEPS = [
  {
    step: TutorialStep.StockTheLarder,
    done: (s: StateUpdate) =>
      pastTheTutorial(s) || Number(s.Food1_Count) + Number(s.Food2_Count) + Number(s.Food3_Count) > 0,
    screen: 'larder' as const,
    title: 'Fill the larder',
    // P0-3: a new account's fish start IN the larder, so whoever sees this
    // has eaten them (or is an account from before). Not "in the chest".
    body:
      'Your larder is empty. Load fish into Auto-Eat - it heals you mid-fight, and without food ' +
      'the first monsters will kill you. No fish left? Go fishing, then load the catch.',
  },
  {
    step: TutorialStep.EquipADrop,
    done: (s: StateUpdate) => pastTheTutorial(s) || Number(s.EquippedWeaponId) > 0,
    screen: 'character' as const,
    title: 'Wear your weapon',
    body:
      'A claymore is waiting in your chest. Open Character, tap the weapon slot and wear it - ' +
      'gear is where nearly all of your power comes from, not levels.',
  },
  {
    step: TutorialStep.WinAFight,
    /** Level 2 is the first thing that cannot happen without a kill. */
    done: pastTheTutorial,
    screen: 'combat' as const,
    title: 'Pick a fight',
    body:
      'Now open Combat and press Fight on Field Mouse. Your character keeps fighting on its ' +
      'own, even after you close the page.',
  },
] as const;

/**
 * The fight step's copy once the fight is under way.
 *
 * Modul: "PICK A FIGHT" STAYED UP FOR THREE MINUTES AFTER THE PLAYER DID.
 * The step completes at level 2 - the first thing that cannot happen without
 * a kill - and a new account needs about six kills to get there. Measured on
 * a fresh guest (record:motion, 2026-12-11): Fight pressed at 25 s, level 2 at
 * 192 s. For those three minutes the cue kept telling the player to do the
 * thing they had already done. The rule stays (sprint 1, section 12.6,
 * option b); only the words change, once the first kill has paid XP. CurrentXp
 * is the XP WITHIN the level, so at level 1 it is exactly what the kills so
 * far have earned.
 */
function fightUnderWay(snapshot: StateUpdate): { title: string; body: string } | null {
  const xp = Number(snapshot.CurrentXp);
  if (snapshot.CurrentLevel >= 2) return null;
  if (!(xp > 0)) {
    // P0-3: a new account's founder is fighting from the first second, so
    // "press Fight" would ask for something already happening.
    const activity = Number(snapshot.ActiveActivityId);
    if (!(activity >= 1 && activity <= 999)) return null;
    return {
      title: 'Win your first fight',
      body:
        'Your founder is already fighting. Watch the first kill, or come back later - ' +
        'the fight goes on without you. Level 2 finishes this step.',
    };
  }
  const need = xpToNextLevel(1);
  return {
    title: 'Keep fighting',
    body:
      `Your first kill is in. ${Math.min(xp, need)} of ${need} XP to level 2, which finishes this step. ` +
      'Your character keeps fighting on its own, even after you close the page.',
  };
}

export type TutorialPrompt = {
  step: TutorialStepValue;
  index: number;
  total: number;
  screen: 'combat' | 'character' | 'larder';
  title: string;
  body: string;
};

/**
 * The current step, or null when there is nothing to say.
 *
 * Modul: split into a PURE function and the store that feeds it. The logic is
 * "given a snapshot, what is outstanding", which needs no stores and no
 * browser - and a test that had to import the state store to reach it dragged
 * in localStorage, an AudioContext and a WebSocket, none of which exist in a
 * node test runner. Testing the wiring is not the same as testing the rule.
 *
 * Modul: it does NOT arm from IsFreshAccount any more. That flag is true only
 * while the first character has never aged, so it goes false on its own after
 * a while and took the tutorial with it, mid-onboarding, for a player who had
 * done none of it. What matters is whether the three things are done, not how
 * old the account is - and a returning player who has done them sees nothing
 * either way.
 */
export function nextTutorialStep(snapshot: StateUpdate | null): TutorialPrompt | null {
  if (!snapshot) return null;

  // Modul: A LARDER THAT IS ALREADY FULL IS NOT A STEP (P0-3). A new account
  // starts with its fish loaded, so counting the larder step would open the
  // tutorial on "Step 2 / 3". It is counted only while it is outstanding.
  const steps = STEPS.filter((s) => s.step !== TutorialStep.StockTheLarder || !s.done(snapshot));
  for (let i = 0; i < steps.length; i++) {
    if (!steps[i].done(snapshot)) {
      const copy = steps[i].step === TutorialStep.WinAFight ? fightUnderWay(snapshot) : null;
      return {
        step: steps[i].step,
        index: i + 1,
        total: steps.length,
        screen: steps[i].screen,
        title: copy?.title ?? steps[i].title,
        body: copy?.body ?? steps[i].body,
      };
    }
  }
  return null;
}
