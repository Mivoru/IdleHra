<script lang="ts">
  // Modul: WHERE A PIECE COMES FROM, and the way there (2026-12-23). The Wiki
  // named the monsters as plain text and the Chest did not name them at all,
  // so "where do I get another one of these" ended in a search. The list is
  // the server's own drop tables read backwards (SetSourceCatalog.
  // MonstersByBaseId); each name opens that monster's card on Combat.
  // A gathered material names its node instead (materialSources.ts), and the
  // link opens Gathering on that row.
  import { createQuery } from '@tanstack/svelte-query';
  import { authedGet } from '../net/auth';
  import { monsterName, type ContentRegistry } from '../net/content';
  import { huntMonster } from './hunt';
  import { locationName } from './locations';
  import { goToNode, materialNodes } from './materialSources';
  import { resolveSlotIndex } from './slots';

  let { registry, baseId }: { registry: ContentRegistry | null; baseId: string } = $props();

  const FIRST_TOOL_SLOT = 8;

  const nodes = $derived(materialNodes(baseId));

  const sources = createQuery(() => ({
    queryKey: ['itemSources'],
    queryFn: () => authedGet<Record<string, number[]>>('/api/v1/items/sources'),
    staleTime: Infinity,
    enabled: nodes.length === 0,
  }));
  const monsters = $derived(sources.data?.[baseId] ?? []);
  // The three normal_* tools are what a new character starts with (StarterEquipmentGrant).
  const other = $derived(
    resolveSlotIndex(baseId) < FIRST_TOOL_SLOT ? '' : baseId.startsWith('normal_') ? 'You start with one' : 'Crafted in the Workshop',
  );
</script>

{#if nodes.length > 0}
  <span class="dim tiny source" data-testid="item-sources">
    {#each nodes as node (node.activityId)}
      <span>{node.profession}{node.rare ? ', a rare find' : ''} in</span>
      <button type="button" class="link" data-node-id={node.activityId} onclick={() => goToNode(node.activityId)}>{locationName(node.location)}</button>
    {/each}
  </span>
{:else if sources.isError && resolveSlotIndex(baseId) < FIRST_TOOL_SLOT}
  <span class="dim tiny source">Could not load where it drops.</span>
{:else if monsters.length > 0}
  <span class="dim tiny source" data-testid="item-sources">
    Drops from
    {#each monsters as id (id)}<button type="button" class="link" data-monster-id={id} onclick={() => huntMonster(id, 0)}>{monsterName(registry, id)}</button>{/each}
  </span>
{:else if other}
  <span class="dim tiny source" data-testid="item-sources">{other}</span>
{/if}

<style>
  /* Wraps as boxes, not as text: up to five names, and links with a target
     taller than their line covered the line above once they wrapped. */
  .source {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 0.7rem;
    font-size: var(--fs-note);
  }

  .link {
    min-height: 1.7rem;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    color: var(--accent);
    font: inherit;
    text-decoration: underline;
    text-underline-offset: 0.15em;
  }

  @media (max-width: 40rem), (pointer: coarse) {
    .link {
      min-height: 44px;
    }
  }
</style>
