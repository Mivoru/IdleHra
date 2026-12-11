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
  */
  import {
    fetchBuildPresets,
    saveBuildPreset,
    deleteBuildPreset,
    applyBuildPresetTree,
    bindBuildPreset,
    BUILD_ACTIVITY,
    type BuildActivityName,
    type BuildPreset,
    type BuildTemplate,
  } from '../net/rest';
  import { applyAttributeSplit, attributePool, templateValues } from './buildTemplates';
  import { ATTRIBUTES, respecAttributes, spendAttributePoint } from '../net/commands';
  import { formatNumber } from './format';

  type Key = 'STR' | 'DEX' | 'CON' | 'LCK';

  let {
    values,
    unspent,
    onnotice,
  }: {
    values: Record<Key, number>;
    unspent: number;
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

  async function load() {
    try {
      const list = await fetchBuildPresets();
      maxSlots = list.MaxSlots;
      presets = list.Presets;
      templates = list.Templates ?? [];
      for (const p of list.Presets) if (names[p.Slot] === undefined) names[p.Slot] = p.Name;
    } catch {
      // The panel keeps what it showed; the next action asks again.
    } finally {
      loaded = true;
    }
  }
  $effect(() => {
    void load();
  });

  const slots = $derived(Array.from({ length: maxSlots }, (_, i) => i + 1));
  const bySlot = $derived(new Map(presets.map((p) => [p.Slot, p])));

  function sameAttributes(p: BuildPreset): boolean {
    return ATTRIBUTES.every((a) => (values[a.key] ?? 0) === (p[a.key] ?? 0));
  }

  function summary(p: BuildPreset): string {
    const keystone = p.Keystone ? ` · ${p.Keystone}` : '';
    return ATTRIBUTES.map((a) => `${a.label} ${formatNumber(p[a.key] ?? 0)}`).join(' · ') + ` · tree ${formatNumber(p.PointsSpent)} pts${keystone}`;
  }

  function bound(p: BuildPreset, flag: number): boolean {
    return ((p.BoundActivities ?? 0) & flag) !== 0;
  }

  async function save(slot: number) {
    if (busy) return;
    busy = true;
    try {
      const saved = await saveBuildPreset(slot, names[slot] ?? '', { ...values });
      if (saved) {
        names[slot] = saved.Name;
        onnotice(`Saved "${saved.Name}".`, 'info');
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
   * The attributes, through the ordinary respec and spend commands only - see
   * buildTemplates.ts, where a test holds that no other path is used.
   */
  function applyAttributes(p: BuildPreset): string | null {
    return applyAttributeSplit(p, values, unspent, ATTRIBUTES, {
      respec: respecAttributes,
      spend: spendAttributePoint,
    });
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

  async function apply(p: BuildPreset) {
    if (busy) return;
    busy = true;
    try {
      if (!p.TreeMatches) {
        const res = await applyBuildPresetTree(p.Slot, false);
        if (res.Reason) {
          onnotice(res.Reason, 'error');
          await load();
          return;
        }
      }
      const attrNote = applyAttributes(p);
      onnotice(attrNote ?? `Switched to "${p.Name}".`, attrNote ? 'error' : 'info');
      await load();
    } catch {
      onnotice('The server did not answer. Nothing was changed.', 'error');
    } finally {
      busy = false;
    }
  }
</script>

<section class="presets" data-testid="build-presets" data-guide="build-presets">
  <header>
    <h3>Builds</h3>
    <p class="dim tiny">
      Save your attributes and skill tree as a build and switch between builds for free. Bind a build to the world boss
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
            {#if p.TreeMatches && sameAttributes(p)}
              <p class="tiny active">This is your current build.</p>
            {:else if p.Affordable === false}
              <p class="tiny warn">Costs more skill points than you have now - it cannot be used until you have them.</p>
            {/if}
            <div class="row">
              <button disabled={busy || (p.TreeMatches && sameAttributes(p)) || p.Affordable === false} onclick={() => apply(p)}>Use</button>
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
