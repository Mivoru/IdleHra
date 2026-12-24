# Making weapon types differ: proposal (2026-12-24)

Status: idea C was chosen by the owner and built on 2026-12-24 as Weapon Mastery (`WeaponMastery.cs`). Ideas A, B, D and E are not built. Measured on 1.177.0 (`bc4bc2c3`) by calculation, not by bot runs.

## For the decision

| Idea | What a player would notice | Bosses easier or harder? | Does someone's weapon get worse? | Effort / risk | Verdict |
|---|---|---|---|---|---|
| **C. Leave combat alone, give each type its own titles** | A kill count and three titles per weapon type | No, nothing in combat changes | No | Medium / low | **Recommended** |
| D. Crit shape: bow crits more often but smaller, staff rarer but bigger | Yes at full strength, barely at mild strength | No | Full strength: staff up to 5.3% slower, and one build loses 3 Nav depths. Mild: up to 2.7% slower | Medium / medium | Second choice, mild only |
| A. Rhythm: bow fast and light, staff slow and heavy | Yes, clearly | No | Yes. Staff up to 15% slower in region 1, bow up to 25% faster on weak monsters | Large / high | No |
| B. Character: melee defence, bow crit, staff crit damage | A little | Yes, melee armour lets 43 weaker sets win | Yes, some builds lose 5% to 10% | Medium / high | No |
| E. A small bonus per type, no price | A little | Only if first boss kills are left out | No, but everybody gets about 3% stronger | Medium / medium | No |

**The main finding:** each combat version strong enough to notice breaks one of the owner's limits. The one version that stays inside
them (mild D) changes nearly all results by less than 3%, so few players would notice it.

## What separates the types today

- Nothing but the look. The three weapons of a region have the same attack (12 / 36 / 108 / 324 / 972), the same gold value
  and the same possible affixes. The type picks the hit animation and sound.
- Weapons belong to no armour set, and everybody starts with the region 1 melee weapon.

## How it was measured

- Typical characters: level 15 / 35 / 55 / 75 / 95 in regions 1-5, quality 4 / 6 / 7 / 8 / 9, Uncommon affixes. Eleven builds each:
  no skill tree, eight tree builds, two gear builds. Over-geared characters were measured separately.
- Kills and food come from `HuntingProjection`, the calculation the game itself shows.
- Boss walls: all 2,730 gear sets of the benchmark, checked in both directions. It covers gear only, no skill tree.
- Differences under about 1% are rounding (whole hits per kill). In region 1 a kill takes about 4 hits, so up to 3% there can be rounding.

| Today, no tree | R1 | R2 | R3 | R4 | R5 |
|---|---|---|---|---|---|
| Kills per hour | 642 | 278 | 167 | 104 | 76 |
| Food per hour | 30 | 504 | 599 | 634 | 712 |
| Hits per kill | 4.0 | 9.8 | 17.4 | 29.0 | 43.6 |

## Results: change in kills per hour, no skill tree

| Variant | R1 | R2 | R3 | R4 | R5 | Boss sets easier / harder |
|---|---|---|---|---|---|---|
| A bow, 20% faster, 20% smaller hits | +7.4% | +0.9% | +0.7% | +0.2% | +0.7% | 0 / 0 |
| A staff, 25% slower, 25% bigger hits | +4.6% | -1.4% | -1.3% | -0.7% | 0.0% | 0 / 0 |
| B melee, armour +5%, damage -1% | 0.0% | -1.7% | -1.3% | -1.4% | -1.0% | **43 / 0** |
| B bow, crit chance +5 points, damage -3% | +0.1% | -2.1% | -0.6% | -0.2% | 0.0% | 0 / 0 |
| B staff, crit damage +20 points, damage -3% | +1.8% | -0.7% | +0.3% | +0.7% | +1.3% | 0 / 0 |
| B staff, armour piercing +100 | +3.0% | +0.7% | +0.3% | +0.2% | +0.3% | **1 / 0** |
| D bow, crits x1.5 as often, smaller | +0.6% | +0.1% | +0.1% | -0.2% | +0.3% | 0 / 0 |
| D staff, crits x0.667 as often, bigger | -0.9% | -0.6% | 0.0% | -0.2% | 0.0% | 0 / 0 |
| D mild bow x1.2 | -1.0% | +0.1% | +0.1% | 0.0% | +0.3% | 0 / 0 |
| D mild staff x0.833 | +0.4% | -0.1% | -0.4% | 0.0% | 0.0% | 0 / 0 |
| E any type, damage +3% | +3.0% | +3.2% | +3.0% | +3.1% | +3.0% | **1 / 0** |

Food per hour from region 2 up moves by about 0.1% or less for A and D. Melee armour saves 4.2 / 1.1 / 0.9 / 0.7 / 0.8% (regions 1-5).
The dungeon's highest stage stayed the same (4 in each) for all variants and builds, at level 100 with quality 9, 12 and 14.
The Delve does not read combat stats, so no idea changes it.

## Each idea

**A. Rhythm.** Equal damage per second is not equal results. A small hit wastes less on the last blow, so the bow wins on weak
monsters: up to +25.4% for region 3 gear in region 1. The staff loses 7.2% for region 5 gear in region 3. In region 1 the staff loses
14.6% with Ruin and 11.1% with First Strike + Executioner. The world boss strike ignores swing speed, so it would move by -20% (bow)
and +25% (staff) without an extra correction. A half-size version (10%) still moves it by 10%, and its staff still loses up to 7.3% in region 1.
Fails "no type best everywhere" for over-geared farming and "nobody's weapon clearly worse".

**B. Character.** Melee armour +5% breaks the walls: in regions 2 and 3, gear one step below the requirement starts to win.
Lifesteal strength +20% does nothing without a lifesteal affix and still lets one set through. Bow crit and staff crit damage hurt
Living Fortress builds, which never crit: -1.9 to -5.6% kills. With Ruin in region 1 the loss is 9 to 11%. Armour piercing is nearly worthless late, because monster armour
already lets 94-99% of a hit through.

**D. Crit shape (my idea).** The average damage of a swing stays exactly the same; only its pattern changes. At region 5 a bow would crit about 38%
of the time, melee 25%, staff 17%. Skills that trigger on a crit make the difference: at full strength bleed gives the bow up to +2.9%
and costs the staff up to 2.8%, Frenzy costs the staff up to 3.2%, and Echo + Double Strike gives the staff +1.1 to +2.4% from
region 2. Over-geared characters: staff down to -5.3%, bow up to +5.4%. World boss strike: +3.1% to -2.1%. One result fails a limit: a quality 9 staff with Ruin
goes from Nav depth 9 to 6. The mild version keeps that 9 and stays between -2.7% and +4.7% on kills. It moves other Nav results by at most 1 depth and the world boss by at most
1.3%, but at region 5 the crit chances are 30 / 25 / 21%, which is hard to notice.

**E. A bonus with no price (my idea).** For example bow +3% damage to ordinary monsters, staff +3% against bosses already beaten,
melee rations that last 10% longer. Nobody loses, but it is about 3% more income and power for all, and the best type then follows
from the activity. Only the plain +3% and +5% damage was measured, not the three-way split. First boss kills would have to be excluded.

## What each would need

| | Card line (short enough for the item row's two-line limit) | Offline and projection | Bots | Anti-cheat |
|---|---|---|---|---|
| A | "Fast, light hits" / "Slow, heavy hits" | Shared functions, plus separate changes in the boss benchmark, character sheet, world boss and guild war | Ask the projection, so they would drift to the bow on weak monsters | None: it judges the timing of commands, not swings |
| B | "+5 crit chance" | Shared functions | As A | None |
| D | "Crits often, smaller" / "Crits rarely, bigger" | Shared crit functions | As A, tiny effect | None |
| E | "+3% damage to ordinary monsters" | A rule for each activity, in each mode | As A | None |
| C | None on the item; a line on the title screen: "Bow kills 1,240 / 10,000" | The offline window must credit its kills to the worn weapon | None | None |

Weapons players own need no rewriting in any idea, because the type is read from the item's name.
The live fight and offline were compared with A and D switched on, 80 checks each. Staff A passed them all. The two D runs each failed only one
test that expects an exact crit number. Bow A failed one row (70 kills offline, 58 live, a character with no food); that would need a look
before A could ship. Without a switch all 80 pass.

## Recommendation: C, with these numbers

Leave combat as it is and give each type its own **titles**, with no stats, gold or drops:

| Kills with one weapon type | Reward | Time at 167 kills per hour (region 3) | Time at 76 (region 5) |
|---|---|---|---|
| 1,000 | Title, plain | 6 hours | 13 hours |
| 10,000 | Title with an existing animated effect | 60 hours | 132 hours |
| 50,000 | Title with a rarer existing effect | 299 hours | 658 hours |

- Nine titles in all, using the title system and effects the game already has, so no new art is needed.
- It gives a reason to keep a good bow or staff that drops, which today is only a different picture.
- It needs a stored count per account and weapon type, so a **database migration**, and the weapon type on each kill record.
- Everybody starts at zero: past kills do not record which weapon was used. The player note should say so.
- Honest limit: this gives the types a purpose, not a different way to fight. If the owner wants a different fight, choose mild D
  (bow x1.2, staff x0.833) and accept that it is subtle.
- Doing nothing is also reasonable: there is no balance problem to repair.

## To test before a release of C

1. Kills count once and for the right type: live, offline, after a weapon swap and after a restart.
2. Each title is granted once, at exactly 1,000 / 10,000 / 50,000, and survives a rebirth.
3. No combat number changes: the existing boss wall, projection and offline tests pass untouched.
4. The progress line at 390 px, with the longest title, in every supported language.

If D is chosen instead: the 2,730-set scan again on real code, real boss fights with bleed and Frenzy trees (the scan has no tree),
Nav for all eleven builds, and an offline against live comparison.

## Not measured

Real players' characters, guild war, boss fights with a skill tree, the split version of E, and how noticeable D feels in play.
