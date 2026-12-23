<script lang="ts">
  // What one piece would do to the fight this character is in (gearPreview.ts).
  // Says nothing for somebody who is not fighting, or when the server cannot
  // answer: the base-stat line beside it is still there.
  import { createQuery } from '@tanstack/svelte-query';
  import { fetchGearPreview, fetchListingPreview, queryKeys } from '../net/rest';
  import { isCombatActivity } from './slots';
  import { playerState } from '../stores/game';
  import { previewLine, type PreviewLine } from './gearPreview';
  import { workersOf } from './workers';

  let {
    slot,
    pieceId = 0,
    listingId = 0,
    monsterName,
    line = $bindable(null),
  }: {
    /** 1-based character slot. */
    slot: number;
    pieceId?: number;
    /** Instead of pieceId: a Market listing, by its order. */
    listingId?: number;
    monsterName: (id: number) => string | undefined;
    /** The answer, for a caller whose button depends on it. */
    line?: PreviewLine | null;
  } = $props();

  const activity = $derived(workersOf($playerState).find((w) => w.slot === slot)?.activity ?? 0);
  const monsterId = $derived(isCombatActivity(activity) ? activity : 0);
  const larderEmpty = $derived(
    $playerState
      ? Number($playerState.Food1_Count) + Number($playerState.Food2_Count) + Number($playerState.Food3_Count) === 0
      : false,
  );

  const preview = createQuery(() => ({
    queryKey: listingId > 0
      ? queryKeys.listingPreview(slot - 1, monsterId, listingId)
      : queryKeys.gearPreview(slot - 1, monsterId, [pieceId]),
    queryFn: () => (listingId > 0 ? fetchListingPreview(slot - 1, monsterId, listingId) : fetchGearPreview(slot - 1, monsterId, [pieceId])),
    enabled: monsterId > 0 && (pieceId > 0 || listingId > 0),
    staleTime: 30_000,
    retry: false,
  }));
  const answer = $derived.by(() => {
    // An old answer after a failed read would describe other gear.
    if (preview.isError) return null;
    const fight = listingId > 0 ? preview.data?.Listing : preview.data?.Pieces.find((p) => p.Id === pieceId)?.Fight;
    return preview.data && fight ? previewLine(preview.data.Now, fight, larderEmpty) : null;
  });
  $effect(() => {
    line = answer;
  });
</script>

{#if answer}
  <p class="fight" class:better={answer.tone === 'better'} class:worse={answer.tone === 'worse'} data-testid="fight-preview" data-tone={answer.tone}>
    Against {monsterName(monsterId) ?? 'the same monster'}: {answer.text}
  </p>
{/if}

<style>
  .fight {
    margin: 0;
    font-size: var(--fs-meta);
    color: var(--text-dim);
  }

  .fight.better {
    color: var(--good);
  }

  .fight.worse {
    color: var(--danger-text);
  }
</style>
