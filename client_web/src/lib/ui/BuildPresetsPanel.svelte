<script lang="ts">
  /*
    Build presets (owner, 2026-11-07): up to three saved builds - the four
    attributes and the War half of the skill tree.

    Skill tree v3 step A (owner, 2026-11-14): switching the tree is FREE (the
    server replays the whole skill point budget from an empty tree), and a
    build can be bound to the world boss or the dungeon - that activity then
    fights with the build's tree while your live tree stays the farming one.
    Only the tree is bound; the attributes are applied here with the ordinary
    respec and spend commands, because the tick owns them.

    Gear and pets (2026-12-23): Save also keeps what the shown person wears and
    who follows them, and Use puts it back. A build from a template, or one saved
    before that, holds none and leaves the gear alone. See buildGear.ts.
  */
  import {
    fetchBuildPresets,
    saveBuildPreset,
    deleteBuildPreset,
    applyBuildPresetTree,
    applyBuildPresetGear,
    bindBuildPreset,
    fetchSkillTreeDefinition,
    fetchSkillTreeState,
    BUILD_ACTIVITY,
    type BuildActivityName,
    type BuildPreset,
    type BuildTemplate,
  } from '../net/rest';
  import { applyAttributeSplit, attributePool, planAttributes, templateValues } from './buildTemplates';
  import { attributeChanges, cannotGoBackOn, switchBuild, treeChange, type TreeChange, type WornGear } from './buildPreview';
  import { gearPlan, gearWaits, putGearOn, shortList } from './buildGear';
  import { queryClient, invalidateOwnedItems } from '../net/queryClient';
  import { petKeys } from '../net/pets';
  import { connectionStatus } from '../stores/game';
  import { ATTRIBUTES, respecAttributes, spendAttributePoint } from '../net/commands';
  import { formatNumber } from './format';
  import { tick, untrack } from 'svelte';

  type Key = 'STR' | 'DEX' | 'CON' | 'LCK';

  let {
    values,
    unspent,
    worn,
    person,
    nameOf,
    asked = 0,
    onasked,
    onnotice,
  }: {
    values: Record<Key, number>;
    unspent: number;
    /** What all characters wear; null while it cannot be read. Attributes are the account's. */
    worn: WornGear[] | null;
    /** Whose gear and pets a save keeps: the person shown on this screen. */
    person: { id: string; name: string } | null;
    nameOf: (characterId: string) => string;
    /** The build another screen sent the player to look at; 0 for none. Only its preview opens. */
    asked?: number;
    onasked?: () => void;
    onnotice: (message: string, kind?: 'info' | 'error') => void;
  } = $props();

  let maxSlots = $state(3);
  let presets = $state<BuildPreset[]>([]);
  let loaded = $state(false);
  let busy = $state(false);
  let names = $state<Record<number, string>>({});
  let templates = $state<BuildTemplate[]>([]);

  const ACTIVITIES: { key: BuildActivityName; flag: number; label: string }[] = [
    { key: 'worldboss', flag: BUILD_ACTIVITY.WorldBoss, label: 'World boss' },
    { key: 'dungeon', flag: BUILD_ACTIVITY.Dungeon, label: 'Dungeon' },
  ];

  async function load(): Promise<BuildPreset[] | null> {
    try {
      const list = await fetchBuildPresets();
      maxSlots = list.MaxSlots;
      presets = list.Presets;
      templates = list.Templates ?? [];
      for (const p of list.Presets) if (names[p.Slot] === undefined) names[p.Slot] = p.Name;
      return list.Presets;
    } catch {
      // The panel keeps what it showed; the next action asks again.
      return null;
    } finally {
      loaded = true;
    }
  }
  $effect(() => {
    void load();
  });

  const slots = $derived(Array.from({ length: maxSlots }, (_, i) => i + 1));
  const bySlot = $derived(new Map(presets.map((p) => [p.Slot, p])));

  /** Using the build would change nothing - also when it is scaled down to the points held. */
  function isCurrent(p: BuildPreset): boolean {
    return p.TreeMatches && attributeChanges(p, values, unspent, ATTRIBUTES).length === 0 && !gearWaits(p.Gear);
  }

  function summary(p: BuildPreset): string {
    const keystone = p.Keystone ? ` · ${p.Keystone}` : '';
    return ATTRIBUTES.map((a) => `${a.label} ${formatNumber(p[a.key] ?? 0)}`).join(' · ') + ` · tree ${formatNumber(p.PointsSpent)} pts${keystone}`;
  }

  function gearSummary(p: BuildPreset): string {
    if (!p.Gear) return 'No gear saved.';
    const count = p.Gear.Pieces.length;
    const pets = p.Gear.Pets.map((x) => x.Name);
    const who = p.Gear.CharacterId ? `${nameOf(p.Gear.CharacterId) || 'Character'}: ` : '';
    return `${who}${count} piece${count === 1 ? '' : 's'} of gear${pets.length > 0 ? ` · ${pets.join(', ')}` : ''}`;
  }

  function bound(p: BuildPreset, flag: number): boolean {
    return ((p.BoundActivities ?? 0) & flag) !== 0;
  }

  async function save(slot: number) {
    if (busy) return;
    busy = true;
    try {
      const saved = await saveBuildPreset(slot, names[slot] ?? '', { ...values }, person?.id);
      if (saved) {
        names[slot] = saved.Name;
        onnotice(saved.Gear && person ? `Saved "${saved.Name}" with what ${person.name} wears.` : `Saved "${saved.Name}".`, 'info');
      } else onnotice('The build could not be saved.', 'error');
      await load();
    } catch {
      onnotice('The server did not answer. Nothing was saved.', 'error');
    } finally {
      busy = false;
    }
  }

  async function remove(slot: number) {
    if (busy) return;
    busy = true;
    try {
      await deleteBuildPreset(slot);
      delete names[slot];
      await load();
    } catch {
      onnotice('The server did not answer.', 'error');
    } finally {
      busy = false;
    }
  }

  async function toggleBind(p: BuildPreset, activity: (typeof ACTIVITIES)[number]) {
    if (busy) return;
    busy = true;
    try {
      const on = !bound(p, activity.flag);
      const reason = await bindBuildPreset(p.Slot, activity.key, on);
      if (reason) onnotice(reason, 'error');
      else onnotice(on ? `"${p.Name}" now fights the ${activity.label.toLowerCase()}.` : `The ${activity.label.toLowerCase()} uses your current tree again.`, 'info');
      await load();
    } catch {
      onnotice('The server did not answer. Nothing was changed.', 'error');
    } finally {
      busy = false;
    }
  }

  /**
   * P1-2: a template fills an EMPTY slot with its split of this character's
   * points (and the current tree, as any save does). It applies nothing; "Use"
   * on the saved build does that, through the ordinary commands.
   */
  async function saveTemplate(slot: number, t: BuildTemplate) {
    if (busy) return;
    busy = true;
    try {
      const split = templateValues(t, attributePool(values, unspent, ATTRIBUTES), ATTRIBUTES);
      const saved = await saveBuildPreset(slot, t.Name, split);
      if (saved) {
        names[slot] = saved.Name;
        onnotice(`Saved "${saved.Name}" (${t.MightPct}/${t.FinessePct}/${t.VigourPct}/${t.FortunePct}). Press Use to switch to it.`, 'info');
      } else onnotice('The build could not be saved.', 'error');
      await load();
    } catch {
      onnotice('The server did not answer. Nothing was saved.', 'error');
    } finally {
      busy = false;
    }
  }

  const firstEmpty = $derived(slots.find((slot) => !bySlot.get(slot)) ?? 0);

  // The slot whose "Use" is being looked at, and what its tree would change.
  // null tree: the build's tree is already the live one. 'unknown': not readable.
  let previewSlot = $state(0);
  let previewTree = $state<TreeChange | null | 'unknown'>(null);
  let switching = $state(0);
  let failure = $state<{ slot: number; message: string } | null>(null);
  let panel = $state<HTMLElement>();

  async function focusIn(slot: number, selector: string) {
    await tick();
    panel?.querySelector<HTMLElement>(`[data-testid="build-slot-${slot}"] ${selector}`)?.focus();
  }

  async function openPreview(slot: number) {
    if (busy) return;
    busy = true;
    failure = null;
    try {
      // Read again: the tree may have changed since the panel loaded.
      const [list, state, definition] = await Promise.all([
        load(),
        fetchSkillTreeState().catch(() => null),
        fetchSkillTreeDefinition().catch(() => null),
      ]);
      const p = (list ?? presets).find((x) => x.Slot === slot);
      // The card itself says "This is your current build." or what it costs.
      if (!p || isCurrent(p) || p.Affordable === false) return;
      previewTree = p.TreeMatches ? null : state && definition ? treeChange(p, state, definition.Nodes) : 'unknown';
      previewSlot = slot;
    } finally {
      busy = false;
    }
    if (previewSlot === slot) await focusIn(slot, '.preview h4');
  }

  // Once per request: the tab is mounted again whenever the player returns to it.
  $effect(() => {
    if (asked === 0 || !loaded || busy) return;
    const slot = asked;
    onasked?.();
    void untrack(() => openPreview(slot));
  });

  function closePreview() {
    const slot = previewSlot;
    previewSlot = 0;
    void focusIn(slot, '[data-use]');
  }

  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

  async function wearGear(slot: number, puts: string[]) {
    try {
      const { Reason, Gear } = await putGearOn(() => applyBuildPresetGear(slot), puts, sleep);
      return { Reason, skipped: gearPlan(Gear)?.skips ?? [] };
    } finally {
      // Also after a lost answer: the pieces may well be on.
      invalidateOwnedItems(queryClient);
      void queryClient.invalidateQueries({ queryKey: petKeys.all });
    }
  }

  /** The attributes go through the ordinary respec and spend commands only - see buildTemplates.ts. */
  async function apply(p: BuildPreset) {
    if (busy) return;
    busy = true;
    switching = p.Slot;
    previewSlot = 0;
    try {
      const target = planAttributes(p, values, unspent, ATTRIBUTES).result;
      const puts = gearPlan(p.Gear)?.puts ?? [];
      const result = await switchBuild({
        online: () => $connectionStatus.phase === 'live',
        treeNeeded: !p.TreeMatches,
        applyTree: () => applyBuildPresetTree(p.Slot, false),
        treeIsBuilds: async () => (await load())?.find((x) => x.Slot === p.Slot)?.TreeMatches ?? null,
        target,
        read: () => values,
        sendAttributes: () =>
          applyAttributeSplit(p, values, unspent, ATTRIBUTES, { respec: respecAttributes, spend: spendAttributePoint }),
        sleep,
        gear: puts.length > 0 ? () => wearGear(p.Slot, puts) : undefined,
      });
      if (!result.ok) failure = { slot: p.Slot, message: result.message };
      onnotice(result.ok ? `Switched to "${p.Name}".${result.message ? ` ${result.message}` : ''}` : result.message, result.ok ? 'info' : 'error');
      await load();
    } finally {
      busy = false;
      switching = 0;
    }
  }
</script>

<section class="presets" bind:this={panel} data-testid="build-presets" data-guide="build-presets">
  <header>
    <h3>Builds</h3>
    <p class="dim tiny">
      Save your attributes, skill tree, worn gear and pets as a build and switch between builds for free. Bind a build to the world boss
      or the dungeon and that fight uses its skill tree, while your current tree keeps farming.
    </p>
    <!-- P1-2: what applying costs, in one line. The attribute respec is free by
         design ("the cost is the placing, not the paying"), and a saved tree
         switches back for free since 2026-11-14. -->
    <p class="dim tiny" data-testid="build-cost">Using a build is free: your attribute points come back and are placed again.</p>
  </header>

  {#if !loaded}
    <p class="dim tiny">Loading…</p>
  {:else}
    <div class="slots">
      {#each slots as slot (slot)}
        {@const p = bySlot.get(slot)}
        <article class="build" class:empty={!p} data-testid={`build-slot-${slot}`}>
          <input
            class="name"
            maxlength="24"
            placeholder={`Build ${slot}`}
            aria-label={`Name of build ${slot}`}
            bind:value={names[slot]}
          />
          {#if p}
            <p class="dim tiny">{summary(p)}</p>
            <p class="dim tiny" data-testid="build-gear-summary">{gearSummary(p)}</p>
            {#if switching === slot}
              <p class="tiny" role="status">Switching…</p>
            {:else if isCurrent(p)}
              <p class="tiny active">This is your current build.</p>
            {:else if p.Affordable === false}
              <p class="tiny warn">Costs more skill points than you have now - it cannot be used until you have them.</p>
            {:else if failure?.slot === slot}
              <p class="tiny warn" data-testid="build-failure">{failure.message}</p>
            {/if}
            {#if previewSlot === slot && !isCurrent(p)}
              {@render preview(p)}
            {:else}
              <div class="row">
                <button data-use disabled={busy || isCurrent(p) || p.Affordable === false} onclick={() => openPreview(slot)}>Use</button>
                <button disabled={busy} onclick={() => save(slot)}>Save current here</button>
                <button class="ghost" disabled={busy} onclick={() => remove(slot)}>Clear</button>
              </div>
              <div class="row bind" role="group" aria-label={`Activities that fight with build ${slot}`}>
                {#each ACTIVITIES as a (a.key)}
                  <button
                    class="chip"
                    class:on={bound(p, a.flag)}
                    aria-pressed={bound(p, a.flag)}
                    data-testid={`build-bind-${a.key}-${slot}`}
                    disabled={busy}
                    onclick={() => toggleBind(p, a)}
                  >{a.label}</button>
                {/each}
              </div>
            {/if}
          {:else}
            <button disabled={busy} onclick={() => save(slot)}>Save current build here</button>
            {#if slot === firstEmpty && templates.length > 0}
              <div class="row templates" role="group" aria-label="Start this slot from a template" data-testid="build-templates">
                <span class="dim tiny">or start from</span>
                {#each templates as t (t.Key)}
                  <button
                    class="chip"
                    title={`${t.Why} Might ${t.MightPct}%, Finesse ${t.FinessePct}%, Vigour ${t.VigourPct}%, Fortune ${t.FortunePct}%.`}
                    data-testid={`build-template-${t.Key}`}
                    disabled={busy}
                    onclick={() => saveTemplate(slot, t)}
                  >{t.Name}</button>
                {/each}
              </div>
            {/if}
          {/if}
        </article>
      {/each}
    </div>
  {/if}
</section>

{#snippet preview(p: BuildPreset)}
  {@const plan = planAttributes(p, values, unspent, ATTRIBUTES)}
  {@const changes = attributeChanges(p, values, unspent, ATTRIBUTES)}
  {@const gear = gearPlan(p.Gear)}
  {@const stuck = worn ? cannotGoBackOn(worn, values, plan.result, ATTRIBUTES) : []}
  <div class="preview" role="group" aria-label={`What changes with ${p.Name}`} data-testid="build-preview">
    <h4 tabindex="-1">What will change</h4>
    <dl>
      {#each changes as c (c.label)}
        <dt>{c.label}</dt>
        <dd>
          {formatNumber(c.from)} → {formatNumber(c.to)}
          <span class={c.delta > 0 ? 'up' : 'down'}>{c.delta > 0 ? '+' : '-'}{formatNumber(Math.abs(c.delta))}</span>
        </dd>
      {:else}
        <dt>Attributes</dt>
        <dd>No change</dd>
      {/each}
      {#if previewTree === null}
        <dt>Skill tree</dt>
        <dd>No change</dd>
      {:else if previewTree === 'unknown'}
        <dt>Skill tree</dt>
        <dd>Changes to {formatNumber(p.PointsSpent)} points{p.Keystone ? `, ${p.Keystone}` : ''}</dd>
      {:else}
        <dt>Tree points</dt>
        <dd>
          {previewTree.pointsFrom === previewTree.pointsTo ? '' : `${formatNumber(previewTree.pointsFrom)} → `}{formatNumber(previewTree.pointsTo)}
          <span class="dim">({previewTree.skillsChanged} skill{previewTree.skillsChanged === 1 ? '' : 's'} change{previewTree.skillsChanged === 1 ? 's' : ''})</span>
        </dd>
        {#if previewTree.keystoneFrom !== previewTree.keystoneTo}
          <dt>Keystone</dt>
          <dd>{previewTree.keystoneFrom || 'None'} → {previewTree.keystoneTo || 'None'}</dd>
        {/if}
      {/if}
      {#if gear}
        <dt>Puts on</dt>
        <dd data-testid="build-puts-on">
          {#if gear.puts.length > 0}{(p.Gear?.CharacterId && nameOf(p.Gear.CharacterId)) || 'Character'}: {gear.puts.join(', ')}{:else}Nothing new{/if}
        </dd>
      {/if}
    </dl>
    {#if plan.scaled}
      <p class="tiny warn">You have fewer attribute points than this build was saved with, so each one is lowered to fit.</p>
    {/if}
    {#if plan.left > 0 && changes.length > 0}
      <p class="tiny">{formatNumber(plan.left)} attribute point{plan.left === 1 ? '' : 's'} will be left to place.</p>
    {/if}
    {#if !gear}
      <p class="dim tiny">This build holds no gear, so your gear and pet stay as they are.</p>
    {:else if gear.skips.length > 0}
      <p class="tiny warn" data-testid="build-gear-skips">Stays off: {shortList(gear.skips)}.</p>
    {/if}
    {#if stuck.length > 0}
      <p class="tiny warn" data-testid="build-gear-warning">
        Worn gear keeps working, but once off, these cannot go back on with this build:
        {stuck.slice(0, 3).join(', ')}{stuck.length > 3 ? ` and ${stuck.length - 3} more` : ''}.
      </p>
    {:else if worn === null}
      <p class="tiny warn">Your worn gear could not be checked against this build.</p>
    {/if}
    <div class="row">
      <button class="primary" data-testid="build-confirm" disabled={busy} onclick={() => apply(p)}>Use this build</button>
      <button class="ghost" disabled={busy} onclick={closePreview}>Cancel</button>
    </div>
  </div>
{/snippet}

<style>
  .presets {
    margin-top: 1.25rem;
  }

  header h3 {
    margin: 0 0 0.25rem;
  }

  .slots {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr));
    /* An open preview must not stretch the empty slots beside it. */
    align-items: start;
    gap: 0.75rem;
    margin-top: 0.5rem;
  }

  /* Modul: not ".slot" - app.css gives every .slot the dark recessed icon
     socket, which turned three build cards into muddy grey slabs on the light
     scheme (screenshot audit, 2026-11-19). */
  .build {
    border: 1px solid var(--line, rgba(255, 255, 255, 0.12));
    background: var(--bg-raised);
    border-radius: 10px;
    padding: 0.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    min-width: 0;
  }

  .build > p {
    margin: 0;
  }

  /* Modul: AN EMPTY SLOT IS ONE LINE. Three empty cards - a name box, the
     word "Empty." and a button each - were the tallest thing on a phone's
     Attributes tab (about 480px of nothing saved yet). The name box and its
     Save button share a row now and wrap only when the row is too narrow. */
  .build.empty {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    padding: 0.5rem 0.6rem;
    border-style: dashed;
  }
  .build.empty .name {
    flex: 1 1 7rem;
    width: auto;
  }
  .build.empty > button {
    min-height: 44px;
    flex: 0 0 auto;
  }

  .name {
    font: inherit;
    font-weight: 600;
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .row button {
    min-height: 44px;
  }

  .active {
    color: var(--good, #7fc97f);
  }

  .ghost {
    background: transparent;
  }

  .warn {
    color: var(--warn, #e0b050);
  }

  .preview {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    border-top: 1px solid var(--line, rgba(255, 255, 255, 0.12));
    padding-top: 0.5rem;
  }

  .preview h4,
  .preview p,
  .preview dl,
  .preview dd {
    margin: 0;
  }

  .preview h4:focus {
    outline: none;
  }

  .preview dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0.2rem 0.75rem;
  }

  .preview dd {
    font-variant-numeric: tabular-nums;
  }

  .up {
    color: var(--good, #7fc97f);
  }

  .down {
    color: var(--danger-text);
  }

  .bind .chip,
  .templates .chip {
    background: transparent;
  }

  .templates {
    flex-basis: 100%;
    align-items: center;
  }

  .bind .chip.on {
    border-color: var(--section, var(--brass-lit));
    box-shadow: inset 0 0 0 1px var(--section, var(--brass-lit));
  }
</style>
