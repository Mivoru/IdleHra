// Modul: A KNOWN STARTING STATE FOR exercise.mjs.
//
// The dev fixture is a real account that every run plays on, so whatever a run
// loots, wears or leaves half done is there for the next one. Those leftovers
// were most of the red checks on a working game: a looted pair of linen
// sandals took away the "missing piece" seven set checks need, an interrupted
// run left a dungeon open and people dressed, and the Chest remembered a
// filter another section had pressed.
//
// `--seed-dev` restores levels, gold, stock and villagers. This file undoes
// what the seed does not touch, through the game's own commands and the dev
// routes. Everything here is idempotent, and everything it had to correct is
// printed ("reset ..." / "tidy  ..."), so a section that leaves a mess is
// visible instead of silently cleaned up after.
//
// It only ever runs against a dev server on this machine - see isLocalUrl.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function isLocalUrl(url) {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** An Npgsql connection string: every host it names must be this machine. Unset means the server's local default. */
export function isLocalDatabase(connectionString) {
  if (!connectionString) return true;
  const hosts = /(?:^|;)\s*(?:host|server)\s*=\s*([^;]*)/i.exec(connectionString)?.[1];
  if (!hosts) return false;
  return hosts.split(',').every((h) => LOCAL_HOSTS.has(h.trim().replace(/:\d+$/, '').toLowerCase()));
}

// The region 1 set the character section dresses people in. /dev/sets/partial
// makes the four pieces it needs, so no loose copy may be lying about: extra
// copies turn up "in the bag" and the sandals must be missing.
const LINEN = /^eq_linen_/;

// What the fixture's main character wears (DevFixtureSeeder.FixtureLoadout),
// by slot index. Only used to put back a piece an interrupted run took off.
const MAIN_LOADOUT = [
  'eq_hunter_dagger_melee_weapon_slot_base',
  'eq_sentry_helm_helmet_armor_slot_base',
  'eq_sentry_cuirass_chest_armor_slot_base',
  'eq_sentry_gauntlets_gloves_armor_slot_base',
  'eq_sentry_leggings_leggings_armor_slot_base',
  'eq_sentry_sabatons_boots_armor_slot_base',
  'eq_hunter_amulet_amulet_slot_base',
  'eq_iron_signet_ring_1/2_slot_base',
  'birch_axe_tool',
  'birch_pickaxe_tool',
  'birch_fishing_rod_tool',
];

// Those, and the two pieces the seeder leaves loose to swap to.
const KEEP = new Set([
  ...MAIN_LOADOUT.filter((base) => !base.endsWith('_tool')),
  'eq_moss_staff_magic_weapon_slot_base',
  'eq_obsidian_cleaver_melee_weapon_slot_base',
]);

// Every fight leaves loot, and nothing ever took it away. The gear picker
// draws 50 rows per slot, best first (equipPicker.ts, PICKER_ROW_LIMIT), so on
// a fixture with 60 loose gloves the plain pair a check wants to put on was not
// in the list, and ten set checks failed. Room is left for what a run loots.
const LOOSE_PER_SLOT = 25;
const slotOf = (baseId) => /_(weapon|helmet|chest|gloves|leggings|boots|amulet|ring)_/.exec(baseId)?.[1] ?? baseId;

// Remembered choices that change what a screen shows. What the player was
// TOLD (introductions, the login week, the what's-new version) stays: clearing
// those would put windows over the next section.
const SCREEN_PREFS = [
  'folkidle.chest.filter',
  'folkidle.chest.minRarity',
  'folkidle.wiki.tab',
  'folkidle.forgeTab',
  'folkidle.rerollGuardRarity',
  'folkidle.expedition.hours',
  'folkidle.expedition.provision',
  'folkidle.settings.openPanels',
  'folkidle.setPlanner.open',
];

export function createReset({ page, apiGet, apiPost, log = console.log }) {
  const equipment = async () => (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? null;

  // The same connection the screens use: Vite serves the module the page
  // already loaded. Equip and unequip exist only as socket commands.
  const send = (draft) => page.evaluate(async (command) => {
    const { connection } = await import('/src/lib/net/connection.ts');
    const { CommandType } = await import('/src/lib/net/protocol.generated.ts');
    connection.send({ ...command, Command: CommandType[command.Command] });
  }, draft);

  /** Sends one equip or unequip and waits for the server's inventory to agree. */
  async function sendAndConfirm(draft, done) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await send(draft);
      for (let i = 0; i < 12; i++) {
        await page.waitForTimeout(250);
        if (done((await equipment()) ?? [])) return true;
      }
    }
    return false;
  }

  /** People other than the main character wear nothing, no loose linen lies about. Returns what it changed. */
  async function tidyEquipment() {
    const items = await equipment();
    if (items === null) return ['could not read the inventory'];
    const changed = [];

    const strays = items.filter((e) => e.EquippedByCharacterSlot > 0);
    if (strays.length > 0) {
      const people = (await apiGet('/api/v1/automation-rules'))?.Characters ?? [];
      for (const e of strays) {
        const person = people.find((p) => p.Slot === e.EquippedByCharacterSlot);
        const off = person !== undefined && await sendAndConfirm(
          { Command: 'UnequipItem', TargetId: e.EquippedInSlotIndex, TargetGuid: person.CharacterId },
          (now) => now.some((i) => i.Id === e.Id && i.EquippedByCharacterSlot < 0),
        );
        changed.push(`${off ? 'took' : 'COULD NOT take'} ${e.BaseItemId} off person ${e.EquippedByCharacterSlot + 1}`);
      }
    }

    const loose = ((strays.length > 0 ? await equipment() : items) ?? []).filter((e) => e.EquippedByCharacterSlot < 0);
    const linen = loose.filter((e) => LINEN.test(e.BaseItemId));
    for (const e of linen) {
      if (e.IsAffixLocked) await apiPost('/api/v1/chest/lock', { equipmentId: e.Id });
      await apiPost('/api/v1/chest/discard', { equipmentId: e.Id });
    }
    if (linen.length > 0) {
      const left = new Set(((await equipment()) ?? []).map((e) => e.Id));
      const kept = linen.filter((e) => left.has(e.Id)).length;
      changed.push(`discarded ${linen.length - kept} loose linen piece(s)${kept > 0 ? `, ${kept} REFUSED` : ''}`);
    }

    if (changed.length > 0) {
      // The pieces moved behind the screens' back; their cached list is stale.
      await page.evaluate(async () => {
        const { queryClient } = await import('/src/lib/net/queryClient.ts');
        await queryClient.invalidateQueries();
      });
    }
    return changed;
  }

  /** Discards the plainest loose gear above LOOSE_PER_SLOT per slot; the fixture's own pieces and spares stay. */
  async function thinLoot() {
    const bySlot = new Map();
    const kept = new Set();
    // Oldest first: of a base the fixture owns, the first loose copy is its own
    // and the rest are drops like any other.
    for (const e of ((await equipment()) ?? []).sort((a, b) => a.Id - b.Id)) {
      if (e.EquippedByCharacterSlot >= 0 || e.IsAffixLocked) continue;
      if (KEEP.has(e.BaseItemId) && !kept.has(e.BaseItemId)) {
        kept.add(e.BaseItemId);
        continue;
      }
      const slot = slotOf(e.BaseItemId);
      bySlot.set(slot, [...(bySlot.get(slot) ?? []), e]);
    }
    let gone = 0;
    for (const pieces of bySlot.values()) {
      const extra = pieces.sort((a, b) => b.QualityTier - a.QualityTier).slice(LOOSE_PER_SLOT);
      for (const e of extra) if ((await apiPost('/api/v1/chest/discard', { equipmentId: e.Id }))?.Success) gone++;
    }
    return gone > 0 ? [`discarded ${gone} pieces of piled-up loot`] : [];
  }

  async function dressMain() {
    const items = (await equipment()) ?? [];
    const changed = [];
    for (const [slot, base] of MAIN_LOADOUT.entries()) {
      if (items.some((e) => e.EquippedByCharacterSlot === 0 && e.EquippedInSlotIndex === slot)) continue;
      const piece = items.find((e) => e.BaseItemId === base && e.EquippedByCharacterSlot < 0);
      const on = piece !== undefined && await sendAndConfirm(
        { Command: 'EquipItem', TargetId: piece.Id },
        (now) => now.some((i) => i.Id === piece.Id && i.EquippedByCharacterSlot === 0),
      );
      changed.push(on ? `put ${base} back on` : `slot ${slot} is EMPTY and ${base} is ${piece ? 'refused' : 'gone'}`);
    }
    return changed;
  }

  async function resetBosses() {
    const changed = [];
    for (const b of (await apiGet('/api/v1/boss-ascension'))?.Bosses ?? []) {
      // The fixture has beaten region 1's boss and no other (the seeder's rule).
      const beaten = b.Region > 1 && b.BossDefeated;
      if (!beaten && !(b.HighestStep > 0)) continue;
      await apiPost('/api/v1/dev/boss-ascension/restore', { Region: b.Region, Step: 0, ...(beaten ? { BossDefeated: false } : {}) });
      changed.push(`boss ${b.Region} back to ${beaten ? 'not beaten' : 'ascension 0'}`);
    }
    return changed;
  }

  async function resetDungeon() {
    await apiPost('/api/v1/dev/dungeon/unlock', { Regions: 0 });
    // Asking for a run settles one that was left open; with the dungeons
    // closed again the new run itself is refused, so nothing is started.
    const view = await apiGet('/api/v1/dungeon');
    if (view?.Open === false) await apiPost('/api/v1/dungeon/run', { Kind: 1, Stage: 1 });
    await apiPost('/api/v1/dev/dungeon/tickets', { Tickets: view?.TicketCap ?? 4 });
    return view?.Open === false ? [] : ['the dungeons are STILL OPEN, a run left behind was not settled'];
  }

  async function resetSettings() {
    const changed = [];
    const chest = await apiGet('/api/v1/chest/settings');
    if (chest && (chest.AutoSalvageBelowTier > 0 || (chest.AutoSalvageRegionTiers ?? []).some((t) => t > 0))) {
      await apiPost('/api/v1/chest/settings', {
        AutoSalvageBelowTier: 0,
        AutoSalvageRegionTiers: (chest.AutoSalvageRegionTiers ?? []).map(() => 0),
      });
      changed.push('auto-salvage off');
    }
    for (const c of (await apiGet('/api/v1/automation-rules'))?.Characters ?? []) {
      if (!c.Rules.some((r) => r.Type > 0)) continue;
      await apiPost('/api/v1/automation-rules', { CharacterId: c.CharacterId, Rules: c.Rules.map(() => ({ Type: 0, Param: 0 })) });
      changed.push(`${c.Name}'s automation rules cleared`);
    }
    return changed;
  }

  async function cancelListings() {
    const mine = (await apiGet('/api/v1/market/mine')) ?? [];
    for (const o of mine) await apiPost('/api/v1/market/cancel', { OrderId: o.OrderId });
    return mine.length > 0 ? [`cancelled ${mine.length} market order(s)`] : [];
  }

  // A run that stopped between sending ancestors away and claiming them left
  // every slot taken, and three round trips were then skipped without a word.
  async function bringEveryoneHome() {
    const away = (await apiGet('/api/v1/expeditions'))?.Active ?? [];
    if (away.length === 0) return [];
    await apiPost('/api/v1/expeditions/dev/return', {});
    for (const e of away) await apiPost('/api/v1/expeditions/claim', { Id: e.Id });
    const left = (await apiGet('/api/v1/expeditions'))?.Active?.length ?? -1;
    return [`brought ${away.length - left} of ${away.length} expedition(s) home`];
  }

  return {
    /** Before the first section: undo what an earlier run left on the account. */
    async start() {
      if ((await apiGet('/api/v1/dev/gold-ledger').catch(() => null)) === null) {
        log('reset skipped: this server has no dev routes (FOLKIDLE_DEV_TOOLS=1), so the fixture is as it was left');
        return;
      }
      await apiPost('/api/v1/dev/event', { EventId: 0 });
      await apiPost('/api/v1/dev/potions/expire', {});
      const changed = [];
      // Bosses first: a beaten region 2 boss keeps the dungeons open.
      for (const step of [resetBosses, resetDungeon, resetSettings, cancelListings, bringEveryoneHome, tidyEquipment, dressMain, thinLoot]) {
        try {
          changed.push(...await step());
        } catch (e) {
          changed.push(`${step.name} FAILED: ${String(e?.message ?? e).split('\n')[0]}`);
        }
      }
      log(`reset ${changed.length > 0 ? changed.join('; ') : 'nothing left over from an earlier run'}`);
    },

    /** Between two sections: the next one starts from no remembered choice and nobody dressed up. */
    async between(previous) {
      try {
        await page.evaluate(async (keys) => {
          for (const k of Object.keys(localStorage)) {
            if (keys.includes(k) || k.startsWith('folkidle.setPlanner.goal.')) localStorage.removeItem(k);
          }
          // Two choices live in a store as well as on the device.
          const { selectedCharacterSlot } = await import('/src/lib/stores/selectedCharacter.ts');
          selectedCharacterSlot.set(1);
          const { setGoals } = await import('/src/lib/ui/setGoal.ts');
          setGoals.set(new Map());
        }, SCREEN_PREFS);
        const changed = await tidyEquipment();
        if (changed.length > 0) log(`tidy  after ${previous}: ${changed.join('; ')}`);
      } catch (e) {
        log(`tidy  FAILED after ${previous}: ${String(e?.message ?? e).split('\n')[0]}`);
      }
    },
  };
}
