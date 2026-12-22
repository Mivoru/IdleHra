<script lang="ts">
  // The Masterwork keystone (Hearth tree, Workshop column): every piece you
  // craft rolls one affix three ways, and you keep the one you want. The piece
  // is already yours and already carries the first option - this only changes
  // which, so walking away costs nothing and an idle bench never waits.
  //
  // Everything here is the server's answer (GET /api/v1/workshop/masterwork);
  // the panel is not drawn at all when nothing waits.
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { fetchMasterwork, pickMasterwork, queryKeys, type MasterworkOffer } from '../net/rest';
  import { invalidateOwnedItems } from '../net/queryClient';
  import { prettifyBaseId } from '../net/content';
  import { pushLocalNotice } from '../stores/game';
  import { toDisplayAffixes } from './affixes';
  import QueryError from './QueryError.svelte';
  import { rarityColor, rarityName } from './rarity';

  const client = useQueryClient();
  const query = createQuery(() => ({ queryKey: queryKeys.masterwork, queryFn: fetchMasterwork, refetchInterval: 20_000 }));
  const offers = $derived(query.data?.Offers ?? []);

  let all = $state(false);
  let working = $state(false);
  const shown = $derived(all ? offers : offers.slice(0, 2));

  const REFUSALS: Record<string, string> = {
    NotFound: 'That piece is no longer waiting for a choice.',
    NotOffered: 'That affix was not one of the three.',
    Expired: 'That piece was rerolled since, so its choice is gone.',
    Restricted: 'This account is restricted.',
  };

  function options(offer: MasterworkOffer) {
    return offer.Options.map((o) => toDisplayAffixes({ [o.Key]: o.Magnitude })[0]);
  }

  async function pick(offer: MasterworkOffer, key: string, label: string): Promise<void> {
    if (working) return;
    working = true;
    try {
      const view = await pickMasterwork(offer.InstanceId, key);
      client.setQueryData(queryKeys.masterwork, view);
      invalidateOwnedItems(client);
      if (view.Result === 'Ok') pushLocalNotice(`${prettifyBaseId(offer.BaseItemId)} keeps ${label}.`, 'info');
      else pushLocalNotice(REFUSALS[view.Result ?? ''] ?? 'The choice was refused.', 'error');
    } catch {
      pushLocalNotice('The choice did not go through - try again.', 'error');
    } finally {
      working = false;
    }
  }
</script>

{#if query.isError && query.data === undefined}
  <QueryError {query} what="your Masterwork choices" />
{:else if offers.length > 0}
  <section class="panel masterwork" data-testid="masterwork">
    <h2>Masterwork <span class="count">{offers.length}</span></h2>
    <p class="dim small">Keep one of three on each piece. The first is what it has now.</p>
    <ul>
      {#each shown as offer (offer.InstanceId)}
        <li>
          <span class="piece" style:color={rarityColor(offer.QualityTier)}>{rarityName(offer.QualityTier)} {prettifyBaseId(offer.BaseItemId)}</span>
          <div class="options" role="group" aria-label="Affix to keep on {prettifyBaseId(offer.BaseItemId)}">
            {#each options(offer) as o, i (o.key)}
              <button disabled={working} class:current={i === 0} onclick={() => pick(offer, o.key, `${o.label} ${o.value}`)} data-testid="masterwork-option">
                <span class="label">{o.label}</span>
                <strong>{o.value}</strong>
                <span class="tier dim">{o.rarityName}{i === 0 ? ' · on it now' : ''}</span>
              </button>
            {/each}
          </div>
        </li>
      {/each}
    </ul>
    {#if offers.length > 2}
      <button class="secondary more" aria-expanded={all} onclick={() => (all = !all)}>{all ? 'Show fewer' : `Show ${offers.length - 2} more`}</button>
    {/if}
  </section>
{/if}

<style>
  h2 {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0 0 0.25rem;
  }
  .count {
    font-size: 0.8rem;
    padding: 0 0.45rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
  }
  p {
    margin: 0 0 0.6rem;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 0.75rem;
  }
  .piece {
    font-weight: 600;
  }
  .options {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.4rem;
    margin-top: 0.3rem;
  }
  .options button {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 0.1rem;
    min-height: 44px;
    min-width: 0;
    padding: 0.4rem 0.25rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: transparent;
    box-shadow: none;
    color: var(--text);
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .options .current {
    border-color: var(--accent);
  }
  .label {
    font-size: var(--fs-sm);
  }
  .tier {
    font-size: var(--fs-xs);
  }
  .more {
    margin-top: 0.6rem;
    min-height: 44px;
  }
</style>
