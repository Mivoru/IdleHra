# Evidence for four balance decisions (D1, D2, D5, D6)

2026-12-23, from `main` at `3003c1bd`. The questions come from
[PROGRESSION_GRAPH](PROGRESSION_GRAPH.md) section 11. Nothing in the game was changed.

## Summary

| Decision | Recommendation | Evidence |
|---|---|---|
| D1 region 2 XP | leave it | computed and simulated |
| D2 half gold two regions down | not now; say it on Combat instead | computed; the simulation shows no effect |
| D5 lifesteal, dodge | strengthen both, retire neither | computed |
| D6 rare fish | do not raise the healing; let them stretch rations | computed only |

## How it was measured

- **Computed**: a throwaway test asked the server's own code (`HuntingProjection`, `BossGearBenchmark`,
  `AffixRegistry`). The character is a Human in Uncommon-affix gear with a stocked larder and **no skill tree, set,
  pet, potion or bloodline**. Compare rows; do not read its hours as real hours.
- **Simulated**: `measure.ps1`, lockstep, 8 bots (3 beginner, 5 casual), 96 game hours, seeds 1-3, one switch per arm,
  the same server build for every arm. Village builders `2,3@6` and the build queue on.
- **How far to trust the bots.** A casual bot looks in every 8 hours and a beginner every 12, so a boss time moves in
  steps of 8 or 12 hours. Three seeds do not prove a small effect. All-day (`optimal`) bots were left out: with them a
  run advanced only about 12 game hours per real hour on this machine.

Baseline, D1 and D2 ran three seeds each, nine runs. D6 was not simulated: the calculation settled it. Runs that
started after midnight UTC began on 24 December instead of the 23rd, so their calendar days differ by one.

| 15 casual and 9 beginner bots per arm | Baseline | D1 raised | D2 gold rule |
|---|---:|---:|---:|
| Region 2 boss, casual, mean (range) | 43.9 h (40-56) | 40.6 h (32-48) | 42.3 h (40-48) |
| Region 2 boss, beginner, mean (range) | 50.9 h (48-60) | 53.4 h (48-60) | 52.2 h (48-60) |
| Region 3 boss beaten in 96 h, casual | 10 of 15 | 13 of 15 | 11 of 15 |
| Level at 72 h, casual, mean (range) | 57.0 (50-61) | 61.8 (53-65) | 58.6 (50-63) |
| Level at 96 h, casual, mean (range) | 61.3 (56-65) | 65.6 (58-68) | 62.6 (56-68) |
| Level at 96 h, beginner, mean (range) | 53.8 (52-57) | 56.4 (54-58) | 54.9 (52-57) |
| Gold earned per bot, million, by seed | 19.8 / 21.0 / 18.3 | 24.3 / 25.1 / 20.2 | 17.2 / 19.9 / 23.1 |

Beating the region 2 boss is what opens region 3, so the first two rows are also the time to region 3. No beginner beat
the region 3 boss in any arm.

## D1. Should region 2 pay as much XP per health point as region 1?

Computed, best monster of each region that the character survives, thousand XP per hour, codex x1:

| Character | Region 1 | Region 2 today | Region 2 raised | Region 3 |
|---|---:|---:|---:|---:|
| L24, region 2 open | 125 | 95 | 129 | |
| L38, region 2 open | 198 | 146 | 198 | |
| L40, region 3 open | 102 | 149 | **203** | 145 |
| L50, region 3 open | 149 | 216 | **294** | 209 |
| L62, region 3 open | 179 | 266 | **361** | 255 |

| Climb, always on the best XP | Today | Raised | Change |
|---|---:|---:|---:|
| L24 to L40, region 2 open | 54.9 h | 54.4 h | -1% |
| L40 to L62, region 3 open | 511 h | 376 h | -26% |

- The raise only makes region 2 **equal** to region 1 while region 2 is new. A player who already farms the best XP
  gains 1%. A player who stays in region 2 for its gear gains more: 74 h becomes 55 h for the same levels.
- **It moves the trap up one region.** Region 2 is one region below region 3, so the half-pay rule does not touch it.
  Today region 2 leads region 3 by 3-5%. Raised, it leads by about 40% for the whole of region 3.

Simulated:

- **Levelling is faster**: casual bots end four days about 4 levels higher, beginners about 3. The median casual level
  of every raised seed (67, 68, 65) is above every baseline seed (63, 63, 57).
- **Boss 2 and region 3 do not clearly move.** Casual bots were 3 hours faster on average and beginners 2.5 hours
  slower, both less than one check-in.
- **The trap appears as computed.** Of the online hourly samples spent fighting after region 3 opened, region 2 took
  75% (80 of 107) against 43% (46 of 107) in the baseline, and region 3 took 14% against 22%.
- 13 against 10 of 15 region 3 bosses points the same way as the levels, but is too few to prove.

**Recommendation: leave region 2 alone.** It buys speed, not a better path: levels come faster, and bots spend them in the
wrong region. The gear pick on Combat already sends players into region 2. If faster levels 40-62 are wanted, that is a
separate decision, and regions 2 and 3 should then be raised together.

**Risk for the three real players:** none if left alone. If raised: anyone between levels 40 and 62, including after a
rebirth, is paid best for standing in region 2 instead of region 3.

## D2. Should the half pay two regions down also cover gold?

Computed, best gold per hour, thousands, codex x1. The rule would halve the starred figures.

| Character | Best today | Where | Best with the rule | Change for a gold farmer |
|---|---:|---|---:|---:|
| L40, region 3 open | 38.2 | region 1 boss * | 27.5 (region 2) | -28% |
| L50, region 3 open | 55.9 | region 1 boss * | 40.2 (region 2) | -28% |
| L62, region 3 open | 67.0 | region 1 boss * | 49.8 (region 2) | -26% |
| L72, region 4 open | 108.0 | region 1 boss * | 78.2 (region 3) | -28% |
| L82, region 5 open | 140.2 | region 1 boss * | 110.7 (region 5) | -21% |
| L90, region 5 open | 245.4 | region 1 boss * | 175.3 (region 5) | -29% |

- Someone who picks fights by XP already earns the lower figure and loses nothing.
- Before region 3 opens the rule does nothing.

Simulated, first four days: 20.1M gold per bot with the rule against 19.7M without. The seeds of one arm differ by up to
6M, so **no effect was found, and one below roughly 15% would not have been seen**. Bots choose fights by XP and never farm for
gold, so they cannot show the loss in the table above. That loss is the calculation's.

**Recommendation: not now.** The rule would do nothing for players who follow XP and would cut the income of those who found
the gold fight, while gold is already what limits fusion. Show "best gold per hour" on Combat instead (UX-3 in
PROGRESSION_GRAPH). Revisit it if real players are seen parked in region 1. **This differs from PROGRESSION_GRAPH, which
recommended the rule.**

**Risk for the three real players:** a character parked on the region 1 boss for gold loses 21-29% of its best gold.
A character that kills everything in one hit is paid per kill and stands in region 5, so it is not affected.

## D5. Lifesteal and dodge

Computed: one more **Rare** affix on typical gear, against a regular monster of the region. "Damage taken" is the share
of the health bar lost per kill, so attack and defence can be compared.

| Affix | Region 2 (L35, rarity 6) | Region 3 (L55, rarity 7) | Region 4 (L75, rarity 8) |
|---|---:|---:|---:|
| Armour | -7.1% | -7.8% | -7.8% |
| Weapon damage | -4.4% | -4.1% | -4.0% |
| Block | -2.9% | -3.0% | -2.9% |
| Crushing blow | -2.5% | -2.5% | -2.4% |
| Attack speed | -2.3% | -2.4% | -2.4% |
| Health | -2.1% | -1.3% | -0.6% |
| Crit damage | -1.5% | -1.8% | -1.9% |
| **Dodge** | -1.4% | -1.3% | -1.3% |
| Thorns | -0.5% | -1.3% | -3.5% |
| Crit chance | -0.7% | -0.8% | -0.8% |
| Armour penetration | -0.6% | -1.0% | -1.2% |
| **Lifesteal** | **-5.9%** | -2.1% | **-0.8%** |

- **Correction to PROGRESSION_GRAPH: lifesteal is not dead after region 1.** It is the best weapon affix for food in
  region 2, average in region 3 and dead from region 4. In region 1 the same affix gives back 73% of the damage.
- **Why it fades:** it returns a share of the damage dealt. From region 2 to region 4 the character's damage grows
  3.8x and the damage it takes 28x. The cap of 1% of the bar per hit is not the cause; it is far from reached.
- **Against region bosses it is worth under 1%** from region 2 on (first clear), at any rarity but Legendary (1.1%).
- **Dodge is weak everywhere, not fading**: about 1.3%, a sixth of armour on the same slots. Health fades below it.

What a larger number would do (Rare, damage taken): dodge x2 -2.6%, x4 -5.2% in every region. Lifesteal in region 3
x2 -4.2%, x4 -8.3%; in region 4 x4 -3.1%, x10 -7.7%.

| Boss gear requirement (lowest winning rarity) | R1 | R2 | R3 | R4 | R5 |
|---|---:|---:|---:|---:|---:|
| Today | 4 | 8 | 8 | 10 | 10 |
| Dodge x3 | 4 | 8 | 7 | 10 | 10 |
| Lifesteal x8 | 4 | 8 | 8 | 10 | 10 |

**Recommendation: triple dodge, and let lifesteal grow with the region** (about x1, x1, x3, x8 for regions 1-4;
region 5 not measured) instead of retiring them. Lifesteal is too useful in regions 1 and 2 to remove. The wall
benchmark carries no lifesteal below rarity 13, so its row above shows only that the tests stay green; the boss figures
show that real fights barely notice it either. Before shipping, run the full `WallWindowScanTests` for dodge: only the
rule "two rarities under the requirement loses" was checked here, not the previous-region sets.

**Risk for the three real players:** low. Existing rolls keep their numbers, so nobody loses anything, but old dodge
pieces would be weaker than new ones.

## D6. Should a rare fish heal one step more?

One step is 12% of the health bar: a region 2 rare fish would heal 36% instead of 24%. Computed, larder full of rare
fish only:

| Region boss | First win at level, common fish | With rare fish | Levels earlier |
|---|---:|---:|---:|
| 2 (rarity 6 gear) | 40 | 33 | 7 |
| 3 (rarity 8 gear) | 66 | 62 | 4 |
| 4 (rarity 10 gear) | 89 | 88 | 1 |
| 5 (rarity 10 gear) | 115 | 115 | 0 |

| Lowest rarity that beats the boss at the region's level | R1 | R2 | R3 | R4 | R5 |
|---|---:|---:|---:|---:|---:|
| Common fish | 4 | 8 | 8 | 10 | 10 |
| Rare fish | 1 | 3 | 4 | 6 | 10 |

- **It breaks the boss walls of regions 1-4**, and region 1 gear of rarity 13 would beat the region 2 boss.
- A boss fight eats few fish and auto-eat takes the best bite first, so the 10% of rare fish in a catch are enough.
- In ordinary hunting it saves 0-22% of the food per hour, and that only if every fish were rare.

**Recommendation: do not raise the healing.** If a rare fish should feel rare, let it count as several common fish when
the character eats its regular ration (360-600 fish an hour from region 2). With 10% rare in a catch, "counts as three"
makes a catch last 20% longer for rations. Rations heal nothing, so the boss walls do not move. This was computed from
the drop table, not simulated.

**Risk for the three real players:** none for the ration version. The healing version would make the next bosses easier
for anyone who has saved rare fish.

## Not verified

- Production data: no real player's gear, food or gold was read.
- Skill tree, sets, bloodline and potions in the computed tables.
- All-day players, and anything after day four.
- D1 as a content edit also raises Chronicle XP from region 2 monsters; the simulation raised character XP only.
