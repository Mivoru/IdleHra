<script lang="ts">
  // The way back from the Market or the Workshop to the slot, or to the boss,
  // that sent the player there (gearPath.ts).
  import { monsterName } from '../net/content';
  import { contentRegistry } from '../net/registry.svelte';
  import { requestScreen } from '../stores/navigation';
  import { gearTab, type GearTrip } from './gearPath';
  import { huntMonster } from './hunt';
  import { EQUIPMENT_SLOTS } from './slots';

  const { trip, person = '' }: { trip: GearTrip; /** Who the piece is for. */ person?: string } = $props();

  const label = $derived(EQUIPMENT_SLOTS.find((s) => s.index === trip.slot)?.label ?? 'Gear');
  const boss = $derived(trip.bossId > 0 ? monsterName(contentRegistry.current, trip.bossId) : '');
</script>

<div class="trip" data-testid="gear-trip" data-slot-index={trip.slot}>
  <span>{label}{person ? ` for ${person}` : ''}{boss ? `, to fight ${boss}` : ''}</span>
  <button
    class="btn-sm"
    data-testid="gear-trip-back"
    onclick={() => (trip.bossId > 0 ? huntMonster(trip.bossId, 0) : requestScreen('character', { tab: gearTab(trip) }))}
  >‹ {trip.bossId > 0 ? 'Back to the boss' : 'Back to the slot'}</button>
</div>

<style>
  .trip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    margin: 0.4rem 0;
    padding: 0.35rem 0.6rem;
    border: 1px solid var(--brass);
    border-radius: var(--radius);
    font-size: 0.85rem;
  }

  span {
    min-width: 0;
  }

  button {
    flex-shrink: 0;
  }
</style>
