import { describe, it, expect } from 'vitest';
import {
  parseAffixKey,
  isPercentageAffix,
  formatAffixValue,
  affixLabel,
  toDisplayAffixes,
  LEGACY_AFFIX_RARITY,
  KNOWN_AFFIX_IDS,
  describeStopCondition,
} from '../src/lib/ui/affixes';
import { bossGearProgress, describeBossGearRequirement } from '../src/lib/ui/victories';
import { formatNumber } from '../src/lib/ui/format';

// Modul: this file exists because the first version was wrong in production
// and the browser caught it. Real payload keys arrive as "crit_dmg_pct@2" -
// affix id, then rarity - and a "_pct" suffix test run against the UNSTRIPPED
// key fails, so a +6.0% critical-damage affix rendered as "+60".
//
// That is not cosmetic. One integer field carries two units (whole points for
// flat affixes, TENTHS OF A PERCENT for percentage ones), so getting the
// discriminator wrong makes the client lie about what an item does.

describe('parseAffixKey', () => {
  it('reads the forge\'s old "<id>_<4 hex>" keys as the affix they are', () => {
    expect(parseAffixKey('range_dmg_pct_7bda')).toEqual({ id: 'range_dmg_pct', stack: 1, rarity: LEGACY_AFFIX_RARITY });
    expect(parseAffixKey('armor_pen_flat_37f6').id).toBe('armor_pen_flat');
    // Not a known id, or not four hex digits: left alone.
    expect(parseAffixKey('mystery_stat_7bda').id).toBe('mystery_stat_7bda');
    expect(parseAffixKey('flat_hp_7bdz').id).toBe('flat_hp_7bdz');
  });

  it('parses a bare id', () => {
    expect(parseAffixKey('flat_hp')).toEqual({ id: 'flat_hp', stack: 1, rarity: LEGACY_AFFIX_RARITY });
  });

  it('parses the rarity suffix', () => {
    expect(parseAffixKey('flat_hp@4')).toEqual({ id: 'flat_hp', stack: 1, rarity: 4 });
  });

  it('parses a stacked duplicate', () => {
    expect(parseAffixKey('flat_hp#2')).toEqual({ id: 'flat_hp', stack: 2, rarity: LEGACY_AFFIX_RARITY });
  });

  it('parses both, in the documented order (rarity AFTER stack)', () => {
    expect(parseAffixKey('flat_hp#2@4')).toEqual({ id: 'flat_hp', stack: 2, rarity: 4 });
  });

  it('reports a legacy key as Rare, matching the server', () => {
    // Deliberate on the server's part: magnitudes are absolute and never
    // recomputed on read, so Common would misrepresent strong old gear as junk
    // and Legendary would misrepresent junk as a trophy.
    expect(parseAffixKey('crit_dmg_pct').rarity).toBe(3);
  });

  it('ignores an out-of-range or unparseable rarity rather than trusting it', () => {
    expect(parseAffixKey('flat_hp@9').rarity).toBe(LEGACY_AFFIX_RARITY);
    expect(parseAffixKey('flat_hp@x').rarity).toBe(LEGACY_AFFIX_RARITY);
  });

  it('recovers the bare id for every known affix, suffixed or not', () => {
    for (const id of KNOWN_AFFIX_IDS) {
      expect(parseAffixKey(id).id).toBe(id);
      expect(parseAffixKey(`${id}@5`).id).toBe(id);
      expect(parseAffixKey(`${id}#3`).id).toBe(id);
      expect(parseAffixKey(`${id}#3@5`).id).toBe(id);
    }
  });
});

describe('unit selection', () => {
  it('treats every _pct affix as tenths of a percent', () => {
    // Derived rather than a literal count: KNOWN_AFFIX_IDS is the server's
    // registry order and grows when the registry does (it gained the three
    // tool affixes when the auto-reroll index mismatch was fixed). Pinning a
    // number here made a correct registry change look like a regression.
    const percentage = KNOWN_AFFIX_IDS.filter((id) => id.endsWith('_pct'));
    const flat = KNOWN_AFFIX_IDS.filter((id) => !id.endsWith('_pct'));
    expect(flat).toEqual(['flat_hp', 'flat_armor', 'armor_pen_flat']);
    expect(percentage).toHaveLength(KNOWN_AFFIX_IDS.length - flat.length);
    for (const id of percentage) expect(isPercentageAffix(id)).toBe(true);
  });

  it('treats the three flat affixes as whole points', () => {
    // armor_pen_flat is the one that breaks a "flat_" PREFIX rule, which is
    // why the discriminator is the _pct suffix instead.
    for (const id of ['flat_hp', 'flat_armor', 'armor_pen_flat']) {
      expect(isPercentageAffix(id)).toBe(false);
    }
  });

  it('renders the exact case that shipped wrong', () => {
    // The screenshot said "+60" for what the server means as +6.0%.
    const parsed = parseAffixKey('crit_dmg_pct@2');
    expect(formatAffixValue(parsed.id, 60)).toBe('+6.0%');
  });

  it('renders flat affixes as whole points', () => {
    // Grouped by the UI language, derived from the one formatter rather
    // than hardcoded - "+1,250" and "+1 250" are both correct depending on
    // where the browser is, and pinning one makes this test fail on a Czech
    // machine for no reason.
    expect(formatAffixValue('flat_hp', 1250)).toBe(`+${formatNumber(1250)}`);
    // The tool speed affix is applied in whole percent, so it is shown so.
    expect(formatAffixValue('gather_speed_pct', 55)).toBe('+55%');
    expect(formatAffixValue('gather_yield_pct', 55)).toBe('+5.5%');
    expect(formatAffixValue('armor_pen_flat', 3)).toBe('+3');
  });
});

describe('affixLabel', () => {
  it('strips the unit markers rather than showing them to the player', () => {
    expect(affixLabel('crit_dmg_pct')).toBe('Crit Dmg');
    expect(affixLabel('flat_hp')).toBe('Hp');
    expect(affixLabel('armor_pen_flat')).toBe('Armor Pen');
  });

  // The server sums all three into one damage bonus; a "Magic Dmg" label on a
  // sword promised a damage type combat does not have.
  it('names the three weapon damage ids for what they do', () => {
    expect(affixLabel('melee_dmg_pct')).toBe('Damage');
    expect(affixLabel('range_dmg_pct')).toBe('Damage');
    expect(affixLabel('magic_dmg_pct')).toBe('Damage');
  });
});

describe('toDisplayAffixes', () => {
  it('renders a real payload map correctly', () => {
    const rows = toDisplayAffixes({ 'crit_dmg_pct@2': 60, 'magic_dmg_pct@1': 19, 'flat_hp@5': 800 });

    expect(rows.map((r) => r.value)).toEqual(['+6.0%', '+1.9%', '+800']);
    expect(rows.map((r) => r.rarity)).toEqual([2, 1, 5]);
    expect(rows.map((r) => r.rarityName)).toEqual(['Uncommon', 'Common', 'Legendary']);
  });

  it('marks a stacked affix so two identical rows are distinguishable', () => {
    const rows = toDisplayAffixes({ 'flat_hp@3': 100, 'flat_hp#2@3': 90 });
    expect(rows[0].label).toBe('Hp');
    expect(rows[1].label).toBe('Hp (2)');
  });
});

// Modul: THE DISPLAYED LIST IS THE REROLL COMMAND'S ARGUMENT.
//
// The reroll addresses an affix by INDEX - the packet carries a position, not
// an affix id - and AffixRerollEngine builds the list it indexes into while
// SKIPPING "is_affix_locked". toDisplayAffixes kept every key, so on any item
// carrying that flag the two lists were off by one and a player selecting the
// first affix rerolled the second.
//
// Reported twice, both times as an affix "jumping in" that the player had not
// chosen. Two independent bugs produced that one symptom; fixing the server's
// ordering left this.
describe('toDisplayAffixes membership matches the server', () => {
  it('skips is_affix_locked so the indices line up', () => {
    const rows = toDisplayAffixes({
      is_affix_locked: 1,
      'lifesteal_pct@3': 25,
      'crit_chance_pct@2': 40,
    } as unknown as Record<string, number>);

    expect(rows).toHaveLength(2);
    expect(rows[0].key).toBe('lifesteal_pct@3');
    expect(rows[1].key).toBe('crit_chance_pct@2');
  });

  it('keeps payload order, because index 0 must mean the same thing on both sides', () => {
    const rows = toDisplayAffixes({
      'flat_armor@1': 6,
      'lifesteal_pct@3': 25,
      'crit_dmg_pct@2': 40,
    });

    expect(rows.map((r) => r.key)).toEqual([
      'flat_armor@1',
      'lifesteal_pct@3',
      'crit_dmg_pct@2',
    ]);
  });

  it('ignores anything that is not a numeric magnitude', () => {
    const rows = toDisplayAffixes({
      'flat_armor@1': 6,
      some_flag: true,
    } as unknown as Record<string, number>);

    expect(rows).toHaveLength(1);
    expect(rows[0].key).toBe('flat_armor@1');
  });
});

// Modul: THE AUTO-REROLL PANEL DID NOT SAY WHAT IT WOULD DO.
//
// Its two controls - "stop at rarity" and "stop on stat" - combine with AND on
// the server, and nothing on the screen said so. A player who had set Legendary
// and Flat HP could not tell whether the run would stop on a Legendary of any
// stat, and reported exactly that doubt: "I need it to only stop at legendary hp
// stat, not anything else". It already did. The defect was that the panel never
// claimed it.
//
// The stat list was also raw ids - "crit_chance_pct" - and offered stats the
// selected item can never roll, which the server then refuses before spending
// anything. A refusal the panel could have predicted is a refusal the panel
// should have prevented.
describe('describeStopCondition', () => {
  const flatHp = KNOWN_AFFIX_IDS.indexOf('flat_hp') + 1;
  const critChance = KNOWN_AFFIX_IDS.indexOf('crit_chance_pct') + 1;

  it('names the stat when one is required, and says the match is exclusive', () => {
    const text = describeStopCondition(5, flatHp);
    expect(text).toContain('Legendary');
    expect(text).toContain('Hp');
    expect(text).toContain('only');
  });

  it('treats the rarity as a floor below the top of the scale', () => {
    expect(describeStopCondition(4, critChance)).toContain('Epic or better');
    expect(describeStopCondition(4, critChance)).toContain('Crit Chance');
  });

  it('does not promise a stat when any stat will do', () => {
    const text = describeStopCondition(5, 0);
    expect(text).toContain('Legendary');
    expect(text).toContain('any stat');
  });

  it('warns about the condition the server refuses instead of letting it be sent', () => {
    // Rarity 1 is "any", and no stat constraint - so it would accept the very
    // first roll, and AutoRerollPlanner.IsTriviallySatisfied rejects it rather
    // than charge for a guaranteed outcome.
    expect(describeStopCondition(1, 0)).toContain('first roll');
  });

  it('is satisfied by a rarity floor alone once one is set', () => {
    expect(describeStopCondition(3, 0)).toContain('Rare or better');
    expect(describeStopCondition(3, 0)).not.toContain('first roll');
  });
});

// Modul: TWO RARITY SCALES, ONE SET OF WORDS.
//
// The 14 GDD quality tiers and the 5 affix rarities share names - "Legendary" is
// quality tier 7 AND affix rarity 5 - and this project has conflated them
// before, which is why rarity.ts and affixes.ts are separate files with that
// warning at the top of each.
//
// The first-clear tooltip managed to print both in one breath: "region-2 gear at
// Legendary or better with Common affixes", where "Legendary" was quality tier 7
// and "Common" was affix rarity 1. Both correct, and together unreadable.
describe('describeBossGearRequirement', () => {
  it('names the quality tier as a tier, not just a word', () => {
    const text = describeBossGearRequirement(2);
    expect(text).toContain('region-2');
    // Region 2 asks for quality 8 since task 63 (the set-bonus retune).
    expect(text).toMatch(/rarity 8|tier 8/);
    expect(text).toContain('Mythic');
  });

  it('says nothing about affixes when any affix will do', () => {
    // Regions 1 and 2 ask for Common, which every affix already is.
    expect(describeBossGearRequirement(1).toLowerCase()).not.toContain('affix');
    expect(describeBossGearRequirement(2).toLowerCase()).not.toContain('affix');
  });

  it('states the affix rarity once it is a real requirement', () => {
    expect(describeBossGearRequirement(3)).toContain('Rare');
    expect(describeBossGearRequirement(4)).toContain('Epic');
    // Region 5's quality tier is 11 (Demonic), so the only "Legendary" in its
    // sentence is the affix clause - which is the point being asserted.
    expect(describeBossGearRequirement(5)).toContain('Legendary');
    expect(describeBossGearRequirement(5)).toContain('affixes');
  });

  it('says a higher level wins with less, and never that older gear cannot', () => {
    for (const region of [1, 2, 3, 4, 5]) {
      const text = describeBossGearRequirement(region);
      expect(text).toContain('A higher level wins with less');
      expect(text).not.toMatch(/will not survive/);
    }
    expect(describeBossGearRequirement(5)).toContain('previous region');
    // Region 1 has no region before it.
    expect(describeBossGearRequirement(1)).not.toContain('previous region');
  });
});

// 2026-10-11: boss 4 gates on Epic AFFIXES, and the wall line used to count
// only quality - a Rare-affix set read "8 of 8" and still died in seconds.
describe('bossGearProgress counts affix rarity too', () => {
  const piece = (slot: number, tier: number, rarities: number[]) => ({
    SlotIndex: slot, QualityTier: tier, BaseItemId: 'eq_r4', AffixRarities: rarities,
  });

  it('counts affixes at or above the boss rarity across the combat slots', () => {
    const p = bossGearProgress(4, [piece(0, 10, [4, 3, 5]), piece(1, 9, [2, 4]), piece(8, 12, [5, 5])], () => 4);
    expect(p.meets).toBe(1); // only slot 0 is tier 10+
    expect(p.affixRarity).toBe(4);
    expect(p.affixesMeet).toBe(3); // 4, 5 and 4 - the tool in slot 8 does not count
    expect(p.affixesOf).toBe(5);
  });

  it('names the item rarity by its word and explains the affix scale', () => {
    const text = describeBossGearRequirement(4);
    expect(text).toMatch(/rarity 10 of 14/);
    expect(text).toContain('Common up to Legendary');
    expect(text).toContain('Forge');
  });
});

