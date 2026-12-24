<script lang="ts">
  // Modul: FROM BOUGHT OR MADE TO WORN (2026-12-23). A purchase and a collected
  // commission both ended in the chest with a toast, and wearing the piece meant
  // finding it there among hundreds. The piece stands here with one button for
  // each person it is better for; whoever is picked when it is better for nobody.
  import { createQuery } from '@tanstack/svelte-query';
  import { prettifyBaseId } from '../net/content';
  import { wearOn } from '../net/commands';
  import { contentRegistry } from '../net/registry.svelte';
  import { playerState } from '../stores/game';
  import { play } from './audio';
  import { commandInFlight } from './commandInFlight';
  import { gainers, setLoss, wornIn, type OwnedPiece } from './gearPath';
  import ItemIcon from './ItemIcon.svelte';
  import { compareCandidate, comparisonLine, dropRequirement } from './lootCompare';
  import { rarityColor, rarityName } from './rarity';
  import { regionLockReason } from './regionLock';
  import { fetchSetSources, setSourceKeys } from './setSources';
  import { resolveSlotIndex } from './slots';
  import { workerName, type Worker } from './workers';

  interface Props {
    piece: OwnedPiece;
    equipment: readonly OwnedPiece[];
    people: readonly Worker[];
    names: ReadonlyMap<string, string>;
    /** 1-based slot of the character picked on every screen. */
    pickedSlot: number;
  }
  const { piece, equipment, people, names, pickedSlot }: Props = $props();

  const registry = $derived(contentRegistry.current);
  const sets = createQuery(() => ({ queryKey: setSourceKeys.all, queryFn: fetchSetSources, staleTime: 60 * 60_000 }));
  const slot = $derived(resolveSlotIndex(piece.BaseItemId));
  const wearer = $derived(people.find((p) => p.slot - 1 === piece.EquippedByCharacterSlot) ?? null);
  const picked = $derived(people.find((p) => p.slot === pickedSlot) ?? people[0] ?? null);
  const offered = $derived.by(() => {
    const better = gainers(registry, piece, equipment, people);
    return better.length > 0 ? better : picked ? [picked] : [];
  });
  const blocked = $derived.by(() => {
    const region = Number(registry?.itemsByBaseId.get(piece.BaseItemId)?.RegionTier ?? 0);
    const locked = regionLockReason(region, Number($playerState?.HighestUnlockedRegion) || 1);
    if (locked) return locked;
    const need = dropRequirement(registry, piece.BaseItemId, $playerState ?? {});
    return need && !need.met ? need.text : null;
  });
  const key = $derived(`wear:${piece.Id}`);

  function versus(person: Worker): string {
    const line = compareCandidate(registry, piece, wornIn(equipment, person.slot, slot), slot);
    return line ? comparisonLine(line) : '';
  }

  function wear(person: Worker) {
    commandInFlight.run(key, () => wearOn(piece.Id, person.id));
    play('itemEquipped');
  }

  // It appears after an answer from the server, by then maybe off the screen.
  let root: HTMLElement | undefined = $state();
  $effect(() => {
    root?.scrollIntoView({ block: 'center', behavior: 'auto' });
  });
</script>

<div class="new" data-testid="new-piece" data-piece-id={piece.Id} data-worn={wearer !== null} bind:this={root}>
  <div class="what">
    <ItemIcon baseItemId={piece.BaseItemId} name={prettifyBaseId(piece.BaseItemId)} qualityTier={piece.QualityTier} size="sm" />
    <span>
      <span style="color: {rarityColor(piece.QualityTier)}">{prettifyBaseId(piece.BaseItemId)}</span>
      <span class="dim tiny">{rarityName(piece.QualityTier)}. {wearer ? `${workerName(wearer, names)} wears it now.` : 'It is yours, in the chest.'}</span>
    </span>
  </div>
  {#if !wearer}
    {#if blocked}<p class="warn tiny">You cannot wear it yet: {blocked}.</p>{/if}
    {#if sets.isError && !sets.data}<p class="dim tiny note">Set bonuses could not be checked.</p>{/if}
    {#each offered as person (person.slot)}
      {@const loss = setLoss(sets.data ?? [], equipment, person.slot, piece.BaseItemId)}
      <div class="who">
        <span class="dim tiny">{versus(person)}{#if loss}. <span class="loss">{loss}</span>{/if}</span>
        <button
          class="btn-sm"
          class:primary={person.slot === picked?.slot}
          data-testid="new-piece-wear"
          data-person-slot={person.slot}
          disabled={blocked !== null || $commandInFlight.has(key)}
          onclick={() => wear(person)}
        >Wear on {workerName(person, names)}</button>
      </div>
    {/each}
  {/if}
</div>

<style>
  .new {
    display: grid;
    gap: 0.4rem;
    margin: 0.4rem 0 0.7rem;
    padding: 0.5rem 0.6rem;
    border: 1px solid var(--good);
    border-radius: var(--radius);
  }

  .what,
  .who {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .what > span {
    display: grid;
    min-width: 0;
  }

  .who {
    justify-content: space-between;
  }

  .who span {
    min-width: 0;
  }

  .who button {
    flex-shrink: 0;
    max-width: 60%;
  }

  .loss {
    color: var(--danger-text);
  }

  .note {
    margin: 0;
  }

  .warn {
    margin: 0;
    color: var(--warn);
  }
</style>
