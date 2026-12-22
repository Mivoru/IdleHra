# Visual direction, 2026-12-22

What would make FolkIdle look like a game made by one hand, in order of what a
player notices for the work it costs. Observed on 390 and 1366 px screenshots
of the running game. Earlier audits: `UI_AUDIT_2026_11_29.md` and its re-score.

## What already works

Painted banners, monsters and gates share one style. The rarity ramp and the
brass action colour are consistent. Combat puts its subject in the middle.

## 1. Lettering - BUILT (1.160.0)

Every device drew a different game: Georgia on a PC, whatever serif an Android
phone had. Now Alegreya (headings) and Nunito Sans (text, numbers), bundled,
with Czech letters. 46 hand-written sizes under 12 px went up to the floor and
a test keeps them there. Danger as text passes 4.5:1.

## 2. Less chrome on a phone (S-M, client)

The top bar, the garland, the event pill, "Do this next" and the tab bar take
about 230 of 844 px before a screen begins. Modern mobile games keep the frame
quiet and let one thing call. Proposal:

- the event pill only on Home; elsewhere a dot on More, where the shop is;
- "Do this next" folds to its arrow after the player has opened that screen
  once today;
- the garland stays: it is decoration, 10 px high.

Check: the free height on each screen before and after; onboarding still
passes for a new guest.

## 3. One subject per screen (M, client)

Most screens open with several panels of equal weight. Give each one hero
block (Combat has it: the fight) and make the rest visibly quieter: no corner
brackets, no dashed top edge, no gradient. Start with Home, Chest, Character.

## 4. A fight that moves (M, client and art)

The hero and the monster are still pictures under floating numbers. Cheapest
first: a short lunge on a hit, a recoil and flash on being hit, a slow
breathing scale at rest - CSS transforms on the pictures that exist, driven by
the combat event feed, off under reduced motion and inside the `check:perf`
budget. Sprite sheets only if that is not enough.

## 5. Moments worth a pause (S each)

Level up, first boss win, a new region and a finished set deserve a full-width
painted card once, with sound. Kills and ordinary drops stay quiet: a moment
that comes every minute is noise.

## 6. Later

Bigger item pictures in lists (40 px), and one tab component instead of
several styled alike. Both are tidy rather than exciting.

## Not doing

Gacha-style flashing offers, red dots without a reason, or copied looks from
other games. The folk-tale tone is what sets this one apart.
