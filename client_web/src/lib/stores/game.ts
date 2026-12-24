// Modul: the live-state stores, fed by the WebSocket. The descendant of
// VisualSyncProxy (1100 lines), minus everything the browser already does.
//
// One store per packet domain, as the port plan specifies. The raw snapshot
// and the smoothed one are deliberately SEPARATE stores rather than one merged
// object: mixing an interpolated health value into the same object as
// authoritative fields is how a UI ends up making decisions ("is it dead?")
// from a value that is a rendering artefact rather than a fact. Anything that
// decides reads `playerState`; anything that animates reads `visualState`.

import { noteEventCurrencyGain, playEventCue } from '../ui/eventSounds';
import { refreshUnopenedChests } from './cosmeticChests';
import { derived, writable, get } from 'svelte/store';
import { connection, fromBase64, type ConnectionStatus } from '../net/connection';
import { FLASH_MIN_TIER, LootFeelGate, LootSoundGate, LOOT_SOUND_WINDOW_MS, shouldReplaceReveal } from '../ui/lootFeel';
import { resolveSlotIndex, isAutomationNote } from '../ui/slots';
import { loadContent, itemName } from '../net/content';
import { accountIdOf } from '../net/auth';
import { watchAppLifecycle } from '../net/lifecycle';
import { refreshDeviceTokenIfPermitted, watchNotificationTaps } from '../net/push';
import { tap } from '../net/haptics';
import { noteOfflineCap } from '../net/localNotify';
import { registerPlatformStore } from '../net/storeRegistration';
import {
  SnapshotInterpolator,
  extractInterpolated,
  shouldPublishVisual,
  type InterpolatedFields,
} from '../net/interpolation';
import { DamageFeed, type DamageEvent, type DamageSource } from './damage';
import { pushCombatEvent, resetCombatLog, CombatEventKind, CombatEventFlag } from './combatLog';
import { claimSeasonalDeath, noteSeasonalCombatEvent, noteSeasonalResults, resetSeasonalFightSession } from './seasonalFight';
import { CommandResultFeed, COMMAND_RESULT_SUCCESS, shouldPlayErrorTone, type CommandResultEntry } from './commandResults';
import { queryClient, invalidateOwnedItems } from '../net/queryClient';
import { createDropRefresh } from './dropRefresh';
import type { QueryClient } from '@tanstack/svelte-query';
import { createTitleWatch, newTitles, titleCardText } from './titleNews';
import { replaceSeen, seenExplanations, seenSettledFor } from './tutorialSeen';
import { topOverlay } from './sheet';
import { pageActive, play, playHit, playSkill } from '../ui/audio';
import { calloutFor } from '../ui/skillProcs';
import { playDeathFor } from '../ui/deathSound';
import { fetchAchievements, fetchRecords, fetchTitles, fetchChatHistory, type AchievementEntry } from '../net/rest';
import { mergeChatHistory, alreadyLogged, type ChatEntry } from './chatHistory';
import { RecordWatch, dropRecordMessage } from './records';
import { clearMoments, LevelCheer, pushMoment } from './moments';
import {
  createWatermark,
  observeTierTotal,
  diffTiers,
  tierLabel,
  achievementName,
  crossedTierReward,
  isLegendaryReward,
  mergeDeeds,
  type AchievementToast,
} from './achievementToasts';
import { CommandType, type StateUpdate, type ResponseChatMessage, type ResponseLootDrop, type ResponseCombatEvent } from '../net/protocol.generated';

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

export const connectionStatus = writable<ConnectionStatus>({
  phase: 'idle',
  detail: '',
  attempt: 0,
});

// ---------------------------------------------------------------------------
// Authoritative state
// ---------------------------------------------------------------------------

export const playerState = writable<StateUpdate | null>(null);

// Modul: the player's maximum health is `PlayerMaxHp` on the snapshot. A
// session high-water mark of PlayerHp (`observedMaxPlayerHp`) stood in for it
// before the field reached the wire, and outlived it on the Character sheet,
// which read "2320 / 2320" beside a PlayerHp of 3701. Deleted rather than kept
// as a fallback: two sources for one number is this codebase's dominant bug.

// ---------------------------------------------------------------------------
// Smoothed state
// ---------------------------------------------------------------------------

const interpolator = new SnapshotInterpolator();
export const visualState = writable<InterpolatedFields | null>(null);

let animationHandle = 0;
/** The last frame actually handed to `visualState`, for the change test. */
let lastPublishedVisual: InterpolatedFields | null = null;

// Tutorial and audio edge detection. -1 / 0 mean "no baseline yet", so the
// first packet of a session never fires a cue for progress made while away.
let lastCraftedCount = -1;
const levelCheer = new LevelCheer();
// -1 so the FIRST packet of a session never counts as a change - a reconnect
// would otherwise announce every race the player already had.
let lastUnlockedRaceMask = -1;
let lastEventCurrency = -1;
let lastHaltReason = 0;

// ---------------------------------------------------------------------------
// Floating damage
// ---------------------------------------------------------------------------

const damageFeed = new DamageFeed();
export const damageEvents = writable<DamageEvent[]>([]);

/**
 * The median of this player's last sixteen observed hits, or null before any
 * have been seen.
 *
 * Exists because the world boss asks the client for a damage number and there
 * is no stat on the wire to compute one from - the state snapshot carries no
 * attack power, only outcomes. Measuring what hits actually land for is the
 * only honest answer available, and it updates on the same path the floating
 * numbers do rather than on a timer of its own.
 */
export const typicalHit = writable<number | null>(null);

// Modul: THE LOOP RUNS ONLY WHILE SOMETHING IS MOVING.
//
// It used to reschedule itself unconditionally and `set` visualState on every
// frame, so an idle character redrew its bars sixty times a second for hours.
// It now publishes only a frame that moved (see shouldPublishVisual) and stops
// once the interpolator has settled AND nothing it expires is still alive -
// damage numbers and toasts are pruned from here, so they keep it running too.
// Anything that gives it new work calls startPump(): a snapshot, a combat
// event, a local notice. A late snapshot on a stopped loop is therefore never
// missed, and the Combat bar still glides between two snapshots as before.
function pump(): void {
  animationHandle = 0;
  const now = performance.timeOrigin + performance.now();

  const sampled = interpolator.sample(now);
  const settled = interpolator.isSettled(now);
  if (sampled !== null && shouldPublishVisual(lastPublishedVisual, sampled, settled)) {
    lastPublishedVisual = sampled;
    visualState.set(sampled);
  }

  // Expiry is driven from the render loop rather than a setTimeout per hit:
  // one timer per damage number would be dozens of live timers a minute, and
  // a backgrounded tab throttles them into a burst on return.
  const before = damageFeed.current.length;
  const kept = damageFeed.prune(now);
  if (kept.length !== before) damageEvents.set(kept);

  let liveResults = 0;
  commandResults.update((entries) => {
    const live = entries.filter((e) => now - e.atMs < COMMAND_RESULT_LIFETIME_MS);
    liveResults = live.length;
    return live.length === entries.length ? entries : live;
  });

  if (!settled || kept.length > 0 || liveResults > 0) {
    animationHandle = requestAnimationFrame(pump);
  }
}

function startPump(): void {
  if (animationHandle === 0) animationHandle = requestAnimationFrame(pump);
}

function stopPump(): void {
  if (animationHandle !== 0) {
    cancelAnimationFrame(animationHandle);
    animationHandle = 0;
  }
}

// ---------------------------------------------------------------------------
// Loot feed
// ---------------------------------------------------------------------------

export interface LootEntry {
  id: number;
  itemId: number;
  quantity: number;
  monsterId: number;
  qualityTier: number;
  dropKind: number;
  atMs: number;
  /** EquipmentInstances.Id of an equipment drop, 0 otherwise (task 49). */
  instanceId: number;
  /** Task 109: a best-drop record, shown as a badge on the reveal card. */
  record?: boolean;
}

// Modul: TWO BUFFERS, BECAUSE ONE LET MATERIALS EVICT EVERY PIECE OF GEAR.
//
// Reported as "in all that time nothing better than Rare dropped from the Ice
// Bat, and I have 23,804 kills". The database disagreed - that account holds
// 144 Legendary, 53 Mythic, 13 Relic and 9 Ancient, and had taken a Relic
// recently. The drops were real; the LOG had thrown them away.
//
// One shared 100-entry ring held both kinds. Two characters gathering plus
// combat's own material rolls produce a drop every few seconds, so the whole
// buffer turned over in about four minutes - and every equipment entry older
// than that was evicted regardless of rarity. A player checking what they had
// found saw the last four minutes of ore.
//
// Split, so material volume cannot reach the gear.
//
// Modul: AND 100 WAS STILL A CAP THE PLAYER COULD SEE, 2026-09-06.
//
// Reported as "the table is still capped at 100 pieces, I don't want that" -
// the panel's own "100 pieces" label was the ceiling showing through, because
// equipmentCount sums the raw entries. At 15% of kills and 45 kills a minute
// that ceiling is reached in about fifteen minutes, and every drop before it
// was gone.
//
// The rendering cost does NOT scale with this number. SessionLoot aggregates
// by (kind, itemId, qualityTier) before it renders, and the catalogue has 75
// equipment pieces across 14 rarity tiers - so the number of ROWS is bounded by
// the content whatever the entry count is, and only the tallies grow. Each
// entry is a seven-field object, so 25,000 of them is a couple of megabytes.
//
// A bound still exists because this is a browser tab that people leave open for
// days, and an unbounded array in one is a leak whatever it holds. These are
// sized as "a very long session", not as a limit anybody should reach: a full
// day of continuous combat is about 10,000 equipment drops.
const MAX_LOOT_ENTRIES_EQUIPMENT = 25_000;

// Materials are coalesced server-side now (CombatLootEngine's gathering drain
// writes one grant per material per cycle rather than one per roll), so this
// fills far more slowly than it used to.
const MAX_LOOT_ENTRIES_MATERIALS = 5_000;
let lootSequence = 0;

/** Equipment only. Never evicted by material volume - see above. */
export const lootLogEquipment = writable<LootEntry[]>([]);

/** Task 50: the loot row that should burst right now (Rare+, one per 5 s). */
export const lootFlash = writable<{ id: number; itemId: number; qualityTier: number } | null>(null);
/** Task 50: the Legendary+ drop on the reveal card, or null. */
export const lootReveal = writable<LootEntry | null>(null);
const lootFeel = new LootFeelGate();
const lootSound = new LootSoundGate();

/** One loot sound per burst of drops, at the burst's best band (lootFeel.ts). */
function offerLootSound(tier: number): void {
  if (!lootSound.offer(tier)) return;
  setTimeout(() => {
    const clip = lootSound.flush(Date.now());
    if (clip) play(clip);
  }, LOOT_SOUND_WINDOW_MS);
}

export function dismissLootReveal(): void {
  lootReveal.set(null);
}

// A kept equipment drop refreshes what the player owns (stores/dropRefresh.ts).
const dropRefresh = createDropRefresh(() => invalidateOwnedItems(queryClient));

/**
 * One loot drop, from the wire or from the dev demo hook - the same path, so
 * the demo proves the real handler rather than a copy of it.
 */
export function acceptLootDrop(packet: ResponseLootDrop): void {
  const tier = Number(packet.QualityTier);
  const kind = Number(packet.DropKind);
  dropRefresh.noteDrop(kind, Number(packet.InstanceId ?? 0));

  // Modul: TASK 54 - a cosmetic chest. Its QualityTier is the CHEST's rarity
  // (1-4), not an item tier, and it has no item id - so it must not reach the
  // loot logs, the record watch or the loot feel below, all of which would
  // read tier 4 as "Rare equipment" and item 0 as a nameless material.
  if (kind === DROP_KIND_COSMETIC_CHEST) {
    acceptCosmeticChest(tier, Number(packet.MonsterId));
    return;
  }

  // Modul: TASK 50. Rare+ rings the rare clip, a semitone higher per tier.
  // EVERYTHING BELOW IS SILENT (owner, 2026-09-28: "why do I keep hearing the
  // loot drop sound - I only want rare loot"). A gatherer lands a material
  // every few seconds, so the plain drop clip was a metronome, and a sound on
  // every drop is a sound on none. Haptics stay on the top tiers.
  if (kind === 1 && tier >= FLASH_MIN_TIER) offerLootSound(tier);
  if (tier >= 10) tap('success');

  // Task 51: a best-drop record (Rare+, against the durable baseline).
  // Observed here, in arrival order; announced below once it is known whether
  // the reveal card is showing this drop.
  const isRecord = recordWatch.observeDrop(tier, kind);

  const entry: LootEntry = {
    id: ++lootSequence,
    itemId: packet.ItemId,
    quantity: packet.Quantity,
    monsterId: packet.MonsterId,
    qualityTier: tier,
    dropKind: packet.DropKind,
    atMs: connection.serverNowMs(),
    instanceId: Number(packet.InstanceId ?? 0),
  };

  // DropKind 1 is equipment; 0 material and 2 salvage scrap.
  const isEquipment = kind === 1;
  const target = isEquipment ? lootLogEquipment : lootLogMaterials;
  const cap = isEquipment ? MAX_LOOT_ENTRIES_EQUIPMENT : MAX_LOOT_ENTRIES_MATERIALS;
  target.update((entries) => {
    const next = [entry, ...entries];
    return next.length > cap ? next.slice(0, cap) : next;
  });

  const feel = lootFeel.accept(tier, kind, Date.now());
  if (feel.flash) lootFlash.set({ id: entry.id, itemId: entry.itemId, qualityTier: tier });
  const revealed = feel.reveal && shouldReplaceReveal(get(lootReveal)?.qualityTier ?? null, tier);
  if (revealed) lootReveal.set(isRecord ? { ...entry, record: true } : entry);

  // Modul: task 109 - a Legendary record was announced TWICE, by the reveal
  // card and by a "New record" toast on top of it. When the card shows the
  // drop, the record is a badge on the card; the toast is only for a record
  // the card does not show (a Rare or Epic best, below the reveal tier).
  if (isRecord && !revealed) {
    void loadContent()
      .then((registry) => pushLocalNotice(dropRecordMessage(tier, itemName(registry, packet.ItemId)), 'info'))
      .catch(() => pushLocalNotice(dropRecordMessage(tier, 'item'), 'info'));
  }
}


/** ResponseLootDropPacket.DropKindCosmeticChest - pinned by tests/cosmetics.test.ts. */
export const DROP_KIND_COSMETIC_CHEST = 3;
const CHEST_NAMES = ['', 'Common', 'Rare', 'Epic', 'Legendary'];

function acceptCosmeticChest(rarity: number, monsterId: number): void {
  const name = CHEST_NAMES[rarity] ?? 'Cosmetic';
  // A cosmetic chest (rarity 1-4) rings like a Legendary drop, a Legendary
  // chest like a Relic - through the same burst gate as the loot.
  offerLootSound(rarity >= 4 ? 9 : 7);
  if (rarity >= 3) tap('success');
  // MonsterId 0 is a level reward (every fifth level), anything else a kill.
  pushLocalNotice(
    monsterId === 0
      ? `Level reward: a ${name} chest. Open it in the Wardrobe.`
      : `A ${name} chest dropped! Open it in the Wardrobe.`,
    'info',
  );
  refreshUnopenedChests();
  // A chest can be a boss challenge's reward (task 55): the Combat screen's
  // ticks and the Wardrobe both read it, so both are asked again.
  void queryClient.invalidateQueries({ queryKey: ['bossChallenges'] });
  void queryClient.invalidateQueries({ queryKey: ['cosmetics', 'mine'] });
}

/** Materials and salvage scrap. High volume, low individual interest. */
export const lootLogMaterials = writable<LootEntry[]>([]);

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

export type { ChatEntry } from './chatHistory';

const MAX_CHAT_ENTRIES = 200;
let chatSequence = 0;

export const chatLog = writable<ChatEntry[]>([]);

/**
 * Task 110e: fill the log with what was said before this connection - world,
 * News and the player's own guild. Called each time the socket goes live, so a
 * reconnect also recovers what the gap missed; the merge drops anything the
 * log already holds. A failure leaves the live log as it was.
 */
async function loadChatHistory(): Promise<void> {
  try {
    const rows = await fetchChatHistory();
    chatLog.update((entries) => mergeChatHistory(entries, rows, MAX_CHAT_ENTRIES));
  } catch {
    /* History is a courtesy; live chat works without it. */
  }
}

// ---------------------------------------------------------------------------
// Command results
// ---------------------------------------------------------------------------

const commandResultFeed = new CommandResultFeed();
export const commandResults = writable<CommandResultEntry[]>([]);

/** Long enough to read a sentence, short enough not to stack up. */
const COMMAND_RESULT_LIFETIME_MS = 6000;

export function dismissCommandResult(id: number): void {
  commandResults.update((entries) => entries.filter((e) => e.id !== id));
}

/**
 * The synchronous half of the command-acknowledgment cache bust. Pulled out
 * of startSession's onStateUpdate closure into its own function so it can be
 * exercised directly by a test (tests/commandAckInvalidation.test.ts) without
 * standing up a whole WebSocket session. Behaviour is unchanged - this is a
 * pure extraction, not a rewrite.
 *
 * Modul: A COMMAND RESULT IS THE SERVER SAYING "THAT IS DONE", so it is the
 * moment every screen's data is stale. Nine screens each guessed at this with
 * a setTimeout - 400ms here, 700 there, 900 in Breeding - which is a guess
 * about how long a Serializable transaction plus a state reload takes. Too
 * short and the refetch reads the OLD rows; too long and it feels broken.
 * Invalidated globally rather than per screen because the results ring does
 * not say WHICH command it is answering, and a command a player just issued
 * can change gold, inventory, equipment and the village at once.
 */
export function processCommandResults(
  packet: Record<string, unknown>,
  arrivedAtMs: number,
  feed: CommandResultFeed,
  client: Pick<QueryClient, 'invalidateQueries'>,
): CommandResultEntry[] {
  const results = feed.accept(packet, arrivedAtMs);
  if (results.length > 0) {
    commandResults.update((entries) => [...entries, ...results]);
    // One cue per batch, not per result: the ring buffer can deliver four
    // at once and four overlapping error tones is a noise, not a signal.
    // Modul: and only for a real refusal. This tested `!== SUCCESS`, so the
    // auto-reroll's "stop condition met" and a child's birth - both styled
    // as good news - beeped as failures; the Forge is silent by request.
    if (shouldPlayErrorTone(results.map((r) => r.code))) play('error');
    // An event shop purchase (63) rings the event's own till, if it has one.
    if (results.some((r) => r.code === 63)) playEventCue('buy');
    noteSeasonalResults(results.map((r) => r.code), (code) => shouldPlayErrorTone([code]));
    // A cleared Ascension step pays a title.
    if (results.some((r) => r.code === 48)) checkTitles();
    client.invalidateQueries();
  }
  return results;
}

let localNoticeSequence = -1;

/**
 * Shows a message through the same toast channel the server's command results
 * use, for refusals this CLIENT made - see net/commands.ts, which declines to
 * send values the server would answer with a disconnect.
 *
 * Deliberately shares the channel: from the player's side "the server said no"
 * and "we did not ask because it would have been no" are the same event, and
 * splitting them across two notification styles would only make the UI harder
 * to read. Negative ids so they can never collide with a server result.
 *
 * Modul: `tone` is REQUIRED, on purpose. It defaulted to 'error', so every
 * caller that forgot it - "Member kicked.", "Friend request sent.", a Book of
 * Deeds seal - showed a red border and played the error sound on a success.
 * A default here is a guess about a message the function cannot read; making
 * the caller say it turns a forgotten argument into a type error.
 */
export function pushLocalNotice(message: string, tone: 'info' | 'error'): void {
  const entry: CommandResultEntry = {
    id: localNoticeSequence--,
    // Reuses the server's success code for an informational notice so the
    // toast is not styled as a failure - "Guild created" in red reads as
    // something having gone wrong.
    code: tone === 'info' ? COMMAND_RESULT_SUCCESS : -1,
    tick: 0,
    message,
    atMs: performance.timeOrigin + performance.now(),
  };
  commandResults.update((entries) => [...entries, entry]);
  // The loop expires toasts; it may be asleep if nothing was moving.
  startPump();

  // A refusal makes a noise; an informational notice does not. The refusals
  // are the ones a player might otherwise miss - they usually follow a click
  // that visibly did nothing, which is exactly when a toast in the corner is
  // easiest to look past.
  if (tone === 'error') play('error');
}

// ---------------------------------------------------------------------------
// Offline summary
// ---------------------------------------------------------------------------

export interface OfflineCharacterEarnings {
  slot: number;
  raceId: number;
  gold: number;
  xp: number;
  drops: number;
}

export interface OfflineSummary {
  elapsedSeconds: number;
  goldEarned: number;
  xpEarned: number;
  materialDropsGranted: number;
  /** Modul: what a full warehouse silently discarded from THIS catch-up's
   *  village passive production - see OfflineSimulationEngine.
   *  GrantSingleCommodityProductionAsync. Zero when nothing was clamped. */
  materialsLostToFullWarehouse: number;
  /** True when the catch-up granted nothing at all - see the note below. */
  earnedNothing: boolean;
  /** One row per character that exists, so an idle worker is visible as a
   *  row of zeroes rather than by its absence. */
  perCharacter: OfflineCharacterEarnings[];
}

/**
 * Below this, a zero-earning catch-up is not worth interrupting for - it is a
 * page refresh or a dropped connection, not "time away".
 */
export const IDLE_WARNING_THRESHOLD_SECONDS = 300;

// Modul: the visual half of a hit. One value rather than a list - a spark
// lives for a few hundred milliseconds and the next one replaces it, so
// keeping a collection would only be a queue nobody drains.
export interface HitSpark {
  id: number;
  weaponKind: number;
  isCrit: boolean;
  isDoubleCrit: boolean;
}

export const hitSparks = writable<HitSpark | null>(null);

/** Bumped on every level gained, so a component can key a flourish on it. */
export const levelUpPulse = writable(0);

export const offlineSummary = writable<OfflineSummary | null>(null);

// Modul: OfflineSummaryTick is an EDGE, not a value. The server increments it
// only when a real, non-zero catch-up ran, and then never resets it - so every
// subsequent broadcast for the rest of the session repeats the same number.
// The client is responsible for showing the summary exactly once per login by
// comparing against the last value it saw, which is the same idiom
// LastSkillCastResultTick uses. Binding the panel to "tick != 0" instead would
// reopen it on all ~10 packets a second forever.
let lastOfflineSummaryTick = -1;

export function dismissOfflineSummary(): void {
  offlineSummary.set(null);
  play('windowClose');
}

// Modul: THE TWO MOMENTS THE GAME NEVER MARKED.
//
// A first boss clear carries five times the boss's health and twice its
// attack - the hardest fight in the game - and produced no acknowledgement at
// all: the player learned they had unlocked a race by noticing a new option on
// another screen. A death showed up as a small badge in the corner and never
// said what killed them.
//
// Both are EDGE-TRIGGERED off a tick byte, the contract OfflineSummaryTick
// established: the server increments only when the thing really happened and
// never resets, so the card shows exactly once rather than on every broadcast
// of the same state.
let lastVictoryTick = -1;

// Task 51: "New record" toasts - see stores/records.ts.
const recordWatch = new RecordWatch();

export interface DeathSummary {
  monsterId: number;
}

export const deathSummary = writable<DeathSummary | null>(null);
let lastDeathTick = -1;

export function dismissDeath(): void {
  deathSummary.set(null);
  play('windowClose');
}

// ---------------------------------------------------------------------------
// Achievement toasts
// ---------------------------------------------------------------------------

// Modul: the moment of earning IS most of the reward.
//
// Achievements are auto-awarded in StateCheckpointManager and reach the client
// only over REST, so until now a tier could be crossed and absolutely nothing
// on screen said so - the diamonds simply appeared. A player who never opens
// the achievements screen never learned the system existed.
//
// AchievementTierTotal on the packet is the push signal (see
// StateUpdatePacket). It says a tier moved, not which; naming the deed needs
// the snapshot, which the card needs anyway for a title and a reward.
export const achievementToasts = writable<AchievementToast[]>([]);

const toastWatermark = createWatermark();
// Modul: null means "no snapshot yet this session", and that is NOT the same
// as an empty one. It used to start as [], so the first crossing of a session
// diffed against nothing and carded EVERY deed the player already held - and
// had no before-row to price the new tier from (see crossedTierReward). The
// baseline packet now primes it (primeTierSnapshot), and a crossing that still
// finds it null takes its fetch as the baseline instead of guessing.
let lastTierSnapshot: AchievementEntry[] | null = null;
let toastSequence = 0;

// Modul: TIERS EARNED WHILE AWAY (achievements PR 3, 2026-10-31). The first
// packet of a session is a baseline, so a tier crossed by the offline catch-up
// was paid and never announced. The last snapshot a session saw is kept per
// player in this browser; the next session's first snapshot is diffed against
// it, and the difference is announced - after the offline summary, never on
// top of it. A browser that never saw a snapshot announces nothing (a first
// sign-in on a new device must not card every deed ever earned).
const TIER_ROWS_KEY = 'folkidle.achievementRows.';

function readStoredTierRows(playerId: number): AchievementEntry[] | null {
  if (playerId <= 0) return null;
  try {
    const raw = localStorage.getItem(TIER_ROWS_KEY + playerId);
    return raw ? (JSON.parse(raw) as AchievementEntry[]) : null;
  } catch {
    return null;
  }
}

function storeTierRows(playerId: number, rows: AchievementEntry[]): void {
  if (playerId <= 0) return;
  try {
    localStorage.setItem(TIER_ROWS_KEY + playerId, JSON.stringify(rows));
  } catch {
    // Private mode or a full quota: the offline queue simply stays quiet.
  }
}

/** Fetches the session's first snapshot, the "before" every later card is diffed and priced against. */
async function primeTierSnapshot(): Promise<void> {
  try {
    const rows = await fetchAchievements();
    if (lastTierSnapshot !== null) return;
    lastTierSnapshot = rows;
    const playerId = connection.currentPlayerId;
    const stored = readStoredTierRows(playerId);
    storeTierRows(playerId, rows);
    if (stored) showAchievementCards(cardsFor(stored, rows));
  } catch {
    // A crossing will take its own fetch as the baseline instead.
  }
}

/** One card per deed that moved between two snapshots, priced from the earlier one. */
function cardsFor(before: AchievementEntry[], rows: AchievementEntry[]): AchievementToast[] {
  return diffTiers(before, rows).map(({ achievementId, tier }) => {
    const reward = crossedTierReward(
      before.find((entry) => entry.AchievementId === achievementId),
      tier,
    );
    return {
      id: ++toastSequence,
      achievementId,
      title: achievementName(achievementId),
      tier,
      tierLabel: tierLabel(tier),
      reward: reward > 0 ? `+${reward} diamonds` : '',
      legendary: isLegendaryReward(reward),
    };
  });
}

/**
 * Shows cards, one sound for the lot, and retires each on its own clock -
 * a clock that starts only once the offline summary is closed, because the
 * cards wait behind it (AchievementToast.svelte).
 */
function showAchievementCards(earned: AchievementToast[]): void {
  // A Legendary tier is a moment (stores/moments.ts); the rest are corner cards.
  for (const deed of earned.filter((card) => card.legendary)) {
    pushMoment({ kind: 'deed', title: deed.title, tierLabel: deed.tierLabel, reward: deed.reward });
  }
  const cards = mergeDeeds(earned.filter((card) => !card.legendary));
  if (cards.length === 0) return;
  // Four seconds reads a title and a tier without becoming furniture.
  showCards(cards, 4000);
}

function showCards(cards: AchievementToast[], lifeMs: number): void {
  achievementToasts.update((list) => [...list, ...cards]);
  const start = () => {
    play('achievementUnlock');
    for (const card of cards) setTimeout(() => dismissAchievementToast(card.id), lifeMs);
  };
  if (get(offlineSummary) === null) {
    start();
    return;
  }
  const unsubscribe = offlineSummary.subscribe((summary) => {
    if (summary !== null) return;
    queueMicrotask(() => unsubscribe());
    start();
  });
}

// A new title wears the deed card, for longer: it comes once, and it is the way
// to the Wardrobe. Everything that earns one is covered by the slow check in
// Game.svelte; a screen that has just been paid one asks at once.
const TITLE_CARD_MS = 12_000;

export const checkTitles = createTitleWatch({
  fetch: () => fetchTitles(),
  show: (fresh) => {
    const { eyebrow, title, detail } = titleCardText(fresh);
    newTitles.update((n) => n + fresh.length);
    showCards([{ id: ++toastSequence, achievementId: 0, title, tier: 0, tierLabel: '', reward: detail, news: { eyebrow } }], TITLE_CARD_MS);
  },
  account: () => connection.currentPlayerId,
  settledFor: seenSettledFor,
  seen: seenExplanations,
  remember: replaceSeen,
  looking: derived(
    [pageActive, offlineSummary, deathSummary, topOverlay],
    ([$active, $away, $death, $overlay]) => $active && $away === null && $death === null && $overlay === null,
  ),
});

export function dismissAchievementToast(id: number): void {
  achievementToasts.update((list) => list.filter((toast) => toast.id !== id));
}

// Modul: a way to SEE the card without earning a tier.
//
// A toast only fires on a threshold crossing, which cannot be staged on demand
// - so without this the only proof the component renders is that it compiles,
// and this codebase has been bitten more than once by a perfect hierarchy that
// draws nothing. Dev builds only; `import.meta.env.DEV` is statically false in
// a production bundle, so the whole block is dropped at build time.
if (import.meta.env.DEV) {
  (globalThis as Record<string, unknown>).__folkidleDemoAchievement = (tier = 3, diamonds = 15) => {
    showAchievementCards([
      {
        id: ++toastSequence,
        achievementId: 2,
        title: achievementName(2),
        tier,
        tierLabel: tierLabel(tier),
        reward: `+${diamonds} diamonds`,
        legendary: isLegendaryReward(diamonds),
      },
    ]);
  };

  // Any moment, for exercise.mjs and for looking at one: a first boss win
  // cannot be staged on demand.
  (globalThis as Record<string, unknown>).__folkidleDemoMoment = pushMoment;

  // Modul: a way to FILL the loot panel without fighting for an hour.
  //
  // The session loot log lives only in this tab's memory and fills only from
  // live drop packets, so every geometry checker saw "Nothing yet." - and the
  // squashed-top-row defect (task 27) needs MORE rows than 16rem holds, with
  // rare (tier >= 10) ones on top. Dev builds only, like the achievement demo.
  // Modul: exercise.mjs's loot-row Wear check swaps the fixture's worn piece
  // for a fresh drop, then puts the original back with this - a check that
  // spends fixture state passes once and fails forever (CLAUDE.md).
  (globalThis as Record<string, unknown>).__folkidleEquip = (instanceId: number) => {
    connection.send({ Command: CommandType.EquipItem, TargetId: instanceId });
  };
  // Modul: the other half of that round-trip. When the slot was EMPTY before the
  // check, "putting the original back" means taking the drop off again -
  // UnequipItem's TargetId is a slot index, no TargetGuid = the main character.
  (globalThis as Record<string, unknown>).__folkidleUnequip = (slotIndex: number) => {
    connection.send({ Command: CommandType.UnequipItem, TargetId: slotIndex });
  };
  // Modul: undoing the Hall's fielding check. The swap puts an unarmed
  // ancestor in slot 1, the tutorial's guided fence appears at once and covers
  // the Hall, so the undo cannot be a click - the same command the Field
  // buttons send (assignCharacterSlot), sent past the cover.
  // The seasonal event shop's owned-entry check: an owned avatar has no Buy
  // button, so the stale-page purchase the server must refund is sent past it.
  (globalThis as Record<string, unknown>).__folkidleBuyEventItem = (index: number, eventId: number) => {
    connection.send({ Command: CommandType.BuyEventShopItem, TargetId: index, SecondaryId: eventId });
  };
  (globalThis as Record<string, unknown>).__folkidleAssignSlot = (characterId: string, slotIndex: number) => {
    connection.send({ Command: CommandType.AssignCharacterSlot, TargetGuid: characterId, RequestedSlotIndex: slotIndex });
  };

  // Task 50: a forced drop through the REAL handler - the reveal card, the
  // row burst and the pitched clip. Tier 7+ shows the card. Uses the first
  // catalogued item with a slot, so the card shows a real name and icon. The
  // instance id is fake, so its Wear is refused; it exists to be seen.
  (globalThis as Record<string, unknown>).__folkidleDemoDrop = async (tier = 7) => {
    const registry = await loadContent();
    let itemId = 1;
    for (const [id, item] of registry.items) {
      if (resolveSlotIndex(item.BaseId) >= 0) {
        itemId = id;
        break;
      }
    }
    acceptLootDrop({
      type: 'ResponseLootDrop',
      PlayerId: 0,
      ItemId: itemId,
      Quantity: 1,
      MonsterId: 91,
      QualityTier: tier,
      DropKind: 1,
      InstanceId: 900_000_999,
    } as ResponseLootDrop);
  };

  (globalThis as Record<string, unknown>).__folkidleDemoLoot = (rows = 40) => {
    const now = Date.now();
    lootLogEquipment.set(
      Array.from({ length: rows }, (_, i) => ({
        id: ++lootSequence,
        itemId: 1 + i, // distinct -> one row each
        quantity: 1,
        monsterId: 91,
        qualityTier: i < 4 ? 13 - i : i % 10, // four glowing rows on top
        dropKind: 1,
        atMs: now - i * 1000,
        // Non-zero so each row renders its Wear button for the geometry
        // checkers (check:touch measures it). They only measure - pressing one
        // would be refused, since no such instance exists.
        instanceId: 900_000_000 + i,
      })),
    );
    lootLogMaterials.set(
      Array.from({ length: rows }, (_, i) => ({
        id: ++lootSequence,
        itemId: 1000 + i,
        quantity: 5 + i,
        monsterId: 91,
        qualityTier: 0,
        dropKind: 0,
        atMs: now - i * 1000,
        instanceId: 0,
      })),
    );
  };
}

/**
 * Resolves which deed advanced and queues the cards.
 *
 * Deliberately tolerant: if the snapshot fetch fails, the player loses a
 * celebration, not their achievement. Nothing here is the source of truth for
 * anything - the reward was already granted server-side.
 */
async function raiseAchievementToasts(): Promise<void> {
  // AchievementEntry, not TierRow: the card wants NextTierReward too, and
  // AchievementEntry already satisfies TierRow structurally for diffTiers.
  let rows: AchievementEntry[];
  try {
    rows = await fetchAchievements();
  } catch {
    return;
  }

  const before = lastTierSnapshot;
  lastTierSnapshot = rows;
  storeTierRows(connection.currentPlayerId, rows);
  // No baseline to diff against: this fetch becomes it, and no card is shown
  // rather than one for every deed the player has ever earned.
  if (before === null) return;
  showAchievementCards(cardsFor(before, rows));
}

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

// Modul: WHOSE session the loot log and the offline summary belong to.
//
// A new session is not always a new player. The server's security disconnect
// (ForceDisconnect) closes with "... token no longer valid" on purpose, the
// client reads that as signed out, App.svelte spends the refresh token, and the
// new JWT restarts this whole session - a few seconds after login on a phone.
// Clearing unconditionally here threw away the offline summary and the rare
// drops the player had just been shown, and the second login's catch-up
// replaced them with "the few seconds I was away". Reported from the APK.
// The same player keeps both; a different account, or signing out
// (forgetSession), still starts clean - which is what the clear was for.
let sessionAccountId: string | null = null;

/** Signing out: the next session starts clean even for the same account. */
export function forgetSession(): void {
  sessionAccountId = null;
  chatLog.set([]);
  lootLogEquipment.set([]);
  lootLogMaterials.set([]);
  offlineSummary.set(null);
  lastOfflineSummaryTick = -1;
}

/** Whether a new session continues the previous one's player. */
export function continuesSession(previousAccountId: string | null, nextAccountId: string | null): boolean {
  return nextAccountId !== null && nextAccountId === previousAccountId;
}

export function startSession(token: string): void {
  interpolator.reset();
  damageFeed.reset();
  damageEvents.set([]);
  const accountId = accountIdOf(token);
  const samePlayer = continuesSession(sessionAccountId, accountId);
  sessionAccountId = accountId;
  if (!samePlayer) {
    // Modul: the loot log was never cleared by either of these, so signing
    // out and back in - or into a DIFFERENT account - showed the previous
    // session's drops as if they were this one's.
    lootLogEquipment.set([]);
    lootLogMaterials.set([]);
    // Another account must not inherit this one's guild and world lines; its
    // own history loads when the socket goes live.
    chatLog.set([]);
    offlineSummary.set(null);
    // Kept for the same player, so the restarted session's catch-up (a few
    // seconds) is not "the first packet" and cannot replace an open summary.
    lastOfflineSummaryTick = -1;
    newTitles.set(0);
  }
  clearMoments();
  lastVictoryTick = -1;
  // The next packet is a baseline, and the drop baseline is the durable one -
  // a drop before it arrives says nothing rather than something false.
  recordWatch.reset();
  void fetchRecords()
    .then((records) => {
      if (records) recordWatch.seedDrop(Number(records.BestDropTier ?? 0));
    })
    .catch(() => {});
  deathSummary.set(null);
  lastDeathTick = -1;
  // A different account has different deeds. Resetting the watermark makes the
  // next packet a baseline again, so switching accounts cannot toast the new
  // player for the old one's tiers.
  achievementToasts.set([]);
  toastWatermark.highWater = -1;
  lastTierSnapshot = null;
  // A new session numbers its events from scratch, so a carried-over sequence
  // high-water mark would swallow every line until the server caught up to it.
  resetCombatLog();
  resetSeasonalFightSession(samePlayer);
  lastCraftedCount = -1;
  levelCheer.reset();
  lastUnlockedRaceMask = -1;
  lastEventCurrency = -1;
  lastHaltReason = 0;
  commandResultFeed.reset();
  commandResults.set([]);
  visualState.set(null);
  lastPublishedVisual = null;
  playerState.set(null);

  // Modul: started here rather than at module load, because it needs a session
  // to be worth anything - resumeFromBackground returns immediately without a
  // token. Idempotent by the debounce in lifecycle.ts, so a re-login that runs
  // this a second time costs nothing.
  watchAppLifecycle();

  // Modul: silent, and only when permission was already granted. Push tokens
  // ROTATE - a reinstall, a restore from backup, or the platform deciding to -
  // and a player who enabled notifications months ago has no way to know they
  // stopped arriving and no reason to go and press the button again. This never
  // prompts; see push.ts.
  void refreshDeviceTokenIfPermitted();

  // Modul: separate from the refresh above, and NOT conditional on permission.
  // A tap is how the app was launched, and the event that carries it fired
  // before this line ran - Capacitor retains it until a listener consumes it,
  // so attaching here is what makes the tap arrive at all. Idempotent.
  watchNotificationTaps();

  // Modul: the store adapter, and only on a device that has one. A browser
  // finds no plugin and registers nothing, which is exactly the state
  // `purchaseUnavailableReason()` already reports - so the Buy buttons stay
  // disabled with a reason rather than becoming a purchase that cannot work.
  void registerPlatformStore();

  connection.connect(token, {
    onStatus: (status) => {
      const wasLive = get(connectionStatus)?.phase === 'live';
      connectionStatus.set(status);
      if (status.phase === 'live') startPump();
      if (status.phase === 'live' && !wasLive) void loadChatHistory();
      // The interpolator is reset (not just paused) on a drop: resuming with a
      // stale "previous" snapshot would animate every bar from wherever it was
      // minutes ago, across the whole gap.
      if (status.phase === 'reconnecting' || status.phase === 'failed' || status.phase === 'superseded') {
        stopPump();
        interpolator.reset();
        // Damage numbers describe a moment that is now over; replaying them
        // after a gap would attribute old hits to the reconnect.
        damageFeed.reset();
        damageEvents.set([]);
        // The ring buffer survives a reconnect, so the watermark must reprime
        // or every old rejection pops again on reconnect - and again on the
        // next one.
        commandResultFeed.reset();
      }
      if (status.phase === 'idle') stopPump();
    },

    onStateUpdate: (packet: StateUpdate) => {
      noteOfflineCap(packet.OfflineCapSeconds);
      const arrivedAtMs = performance.timeOrigin + performance.now();
      playerState.set(packet);
      for (const message of recordWatch.observe(packet, arrivedAtMs)) pushLocalNotice(message, 'info');

      interpolator.push(
        extractInterpolated(packet as unknown as Record<string, unknown>),
        packet.CurrentMonsterId,
        arrivedAtMs,
        packet.CurrentLevel,
      );


      // Turns every silently-rejected command into an explanation. Without
      // this the player presses a button, nothing happens, and nothing
      // anywhere says why - which is the exact state the server's result ring
      // buffer was added to end.
      processCommandResults(
        packet as unknown as Record<string, unknown>,
        arrivedAtMs,
        commandResultFeed,
        queryClient,
      );

      // Modul: the tutorial arms from IsFreshAccount - the server's own signal
      // that this account's first character has never aged - which is the same
      // thing UiTutorialController keys off. Armed once, on the first packet.
      // Modul: the tutorial no longer needs arming. It reads the same packet
      // this handler already has and works out what is outstanding, so there
      // is no moment to catch and nothing to arm from - see stores/tutorial.ts
      // on why IsFreshAccount was the wrong signal to hang it on.

      // Modul: TotalItemsCraftedCount RISING is how a finished craft is
      // detected - there is no craft-completed event on this wire, and the
      // Unity tutorial controller reads the same counter for the same reason.
      // It sat at a hardcoded zero until 2026-08-01, which made that tutorial
      // step impossible to complete.
      if (lastCraftedCount >= 0 && packet.TotalItemsCraftedCount > lastCraftedCount) {
        play('craftingCompleted');
      }
      lastCraftedCount = packet.TotalItemsCraftedCount;

      // Modul: A LEVEL HAD A SOUND AND NO PICTURE, so a player with the tab
      // muted could not notice it. It has a flare beside the number, and every
      // tenth level a line of its own. LevelCheer keeps both from repeating.
      const levelNews = levelCheer.observe(packet.PlayerId, packet.CurrentLevel, Date.now());
      if (levelNews.cheer) {
        play('levelUp');
        levelUpPulse.update((n) => n + 1);
      }
      if (levelNews.milestone !== null) pushMoment({ kind: 'level', level: levelNews.milestone });

      // Modul: the last two unused clips, wired to the events they were
      // recorded for rather than to a button somewhere.
      //
      // Sound lives HERE, on the packet, not scattered through seventeen
      // screens. A cue tied to a click fires when the player asks for
      // something; a cue tied to the state fires when it actually happened,
      // which is the difference between "I pressed craft" and "the craft
      // finished". It also means a screen cannot forget to make a noise.
      if (lastUnlockedRaceMask >= 0 && packet.UnlockedRaceBitmask !== lastUnlockedRaceMask) {
        // Only a NEW bit is a celebration; the mask can also arrive for the
        // first time on a reconnect, which is not.
        const gained = packet.UnlockedRaceBitmask & ~lastUnlockedRaceMask;
        // A first boss win brings the race with it and has its own fanfare;
        // the two share one slot (audio.ts STINGERS), and this one won it.
        const withVictory = lastVictoryTick !== -1 && packet.LastVictoryTick !== lastVictoryTick;
        if (gained !== 0 && !withVictory) play('raceUnlocked');
      }
      lastUnlockedRaceMask = packet.UnlockedRaceBitmask;

      // The event currency's small drops tick (eventSounds.ts throttles them);
      // the first packet only sets the baseline.
      if (lastEventCurrency >= 0) noteEventCurrencyGain(packet.EventCurrency - lastEventCurrency, Date.now());
      lastEventCurrency = packet.EventCurrency;

      // A halt is the one state change a player most needs to notice, because
      // it is silent by nature - the character simply stops earning. Only on
      // the EDGE, or a stopped character would buzz every 1.6 seconds forever.
      // Task 85: a rule acting (6, 7) is news, not an alarm.
      if (lastHaltReason === 0 && packet.ActivityHaltReason !== 0 && !isAutomationNote(packet.ActivityHaltReason)) play('error');
      lastHaltReason = packet.ActivityHaltReason;

      // Modul: an earned deed, announced the second it lands. observeTierTotal
      // owns both edge rules - the first packet is a baseline, and only a rise
      // above the session high-water mark counts (the server computes the
      // total live from gold, so spending back down and re-earning would
      // otherwise toast a deed twice). See stores/achievementToasts.
      const hadTierBaseline = toastWatermark.highWater >= 0;
      if (observeTierTotal(toastWatermark, packet.AchievementTierTotal)) {
        void raiseAchievementToasts();
      } else if (!hadTierBaseline && toastWatermark.highWater >= 0) {
        // The packet baseline just landed: take the matching REST baseline, so
        // the first crossing has a before-row to diff and price against.
        void primeTierSnapshot();
      }

      // Modul: the first packet of a session is a BASELINE, never a trigger.
      // Both ticks persist on the server, so a player signing back in after
      // beating a boss last night would otherwise be congratulated again for
      // a fight they have already been told about - the same trap the offline
      // summary handles below.
      if (packet.LastVictoryTick !== lastVictoryTick) {
        const isFirstPacket = lastVictoryTick === -1;
        lastVictoryTick = packet.LastVictoryTick;

        if (!isFirstPacket && Number(packet.LastVictoryMonsterId) > 0) {
          pushMoment({
            kind: 'boss',
            monsterId: Number(packet.LastVictoryMonsterId),
            durationSeconds: Number(packet.LastVictoryDurationSeconds),
            gold: Number(packet.LastVictoryGold),
            xp: Number(packet.LastVictoryXp),
          });
          tap('heavy');
        }
      }

      if (packet.LastDeathTick !== lastDeathTick) {
        const isFirstPacket = lastDeathTick === -1;
        lastDeathTick = packet.LastDeathTick;

        // The Cailleach's window reports its own fight's death; the card
        // would only stack a second "you died" over it.
        //
        // Monster 0 killed nobody: it is the byte going back to zero when the
        // server builds the session's payload afresh (a reconnect), not a
        // death. The victory card above has always asked the same question.
        if (!isFirstPacket && Number(packet.LastDeathMonsterId) > 0) {
          if (!claimSeasonalDeath(Number(packet.LastDeathMonsterId))) {
            deathSummary.set({ monsterId: Number(packet.LastDeathMonsterId) });
          }
          // The fighting character's own voice - a man's or a woman's clip,
          // looked up by who is in slot 1 (see deathSound.ts). Falls back to
          // the error tone: dying is the one moment that must not be silent.
          playDeathFor(String(packet.Slot1_CharacterId));
        }
      }

      if (packet.OfflineSummaryTick !== lastOfflineSummaryTick) {
        const isFirstPacketOfSession = lastOfflineSummaryTick === -1;
        lastOfflineSummaryTick = packet.OfflineSummaryTick;

        // Modul: the server bumps OfflineSummaryTick for ANY elapsed window,
        // earnings or not (see OfflineSimulationEngine - it increments
        // unconditionally once rawDeltaSeconds > 0). So "a catch-up ran" is
        // all the wire actually promises, and deciding whether that deserves
        // the player's attention is this client's job.
        //
        // Measured against the dev fixture: away 39 minutes, "+0 +0 +0",
        // because the character had no activity set. Presenting that as a
        // rewards panel is a dialog whose only purpose is to be dismissed.
        //
        // But silently swallowing it is also wrong, and this is the part
        // worth getting right for an idle game: earning nothing over 39
        // minutes is exactly what the player most needs to be told, because
        // the cause is a character they never deployed. So a zero-earning
        // catch-up still surfaces - phrased as the problem it is rather than
        // as a reward - once the window is long enough that it cannot just be
        // a page refresh.
        const earnedNothing =
          packet.OfflineGoldEarned <= 0 &&
          packet.OfflineXpEarned <= 0 &&
          packet.OfflineMaterialDropsGranted <= 0;

        const worthShowing =
          packet.OfflineSummaryTick !== 0 &&
          packet.OfflineElapsedSeconds > 0 &&
          (!earnedNothing || packet.OfflineElapsedSeconds >= IDLE_WARNING_THRESHOLD_SECONDS);

        if (worthShowing && isFirstPacketOfSession) {
          const EMPTY = '00000000-0000-0000-0000-000000000000';
          const perCharacter: OfflineCharacterEarnings[] = [];
          if (packet.Slot1_CharacterId !== EMPTY) {
            perCharacter.push({
              slot: 1,
              raceId: packet.Slot1_RaceId,
              gold: packet.OfflineSlot1Gold,
              xp: packet.OfflineSlot1Xp,
              drops: packet.OfflineSlot1Drops,
            });
          }
          if (packet.Slot2_CharacterId !== EMPTY) {
            perCharacter.push({
              slot: 2,
              raceId: packet.Slot2_RaceId,
              gold: packet.OfflineSlot2Gold,
              xp: packet.OfflineSlot2Xp,
              drops: packet.OfflineSlot2Drops,
            });
          }
          if (packet.Slot3_CharacterId !== EMPTY) {
            perCharacter.push({
              slot: 3,
              raceId: packet.Slot3_RaceId,
              gold: packet.OfflineSlot3Gold,
              xp: packet.OfflineSlot3Xp,
              drops: packet.OfflineSlot3Drops,
            });
          }

          offlineSummary.set({
            elapsedSeconds: packet.OfflineElapsedSeconds,
            goldEarned: packet.OfflineGoldEarned,
            xpEarned: packet.OfflineXpEarned,
            materialDropsGranted: packet.OfflineMaterialDropsGranted,
            materialsLostToFullWarehouse: packet.OfflineMaterialsLostToFullWarehouse,
            earnedNothing,
            perCharacter,
          });
        }
      }

      startPump();
    },

    // Modul: the fight log's only source, and the floating numbers' too.
    //
    // Both used to be inferred from the difference between two CurrentMonsterHp
    // snapshots, because the wire carried no combat event. It does now, and
    // keeping the inference alongside it would be two sources for one truth -
    // this codebase's dominant bug class.
    //
    // The inference was also WRONG about the case that mattered. It refuses to
    // report when the monster changed, which is exactly what a one-hit kill
    // looks like, so the player whose character killed something instantly saw
    // no number at all. See stores/damage.ts.
    onCombatEvent: (packet: ResponseCombatEvent) => {
      pushCombatEvent(packet);
      noteSeasonalCombatEvent(
        Number(packet.Sequence),
        Number(packet.EventKind) === CombatEventKind.Kill,
        Number(packet.MonsterId),
        Number(packet.Amount),
      );

      // Modul: BOTH SIDES OF THE EXCHANGE HAVE A NUMBER (2026-12-23). Only the
      // player's blows floated, because a number for every event would have
      // been unreadable at this cadence. Each kind now has one place that the
      // next one replaces (DamageFeed.place), so a miss and the monster's reply
      // can be read without adding to a pile.
      // Modul: task 45 haptics used to tap on every kill and every crit off
      // this feed. Both were dropped on the owner's playtest: in an idle fight
      // they fire every second or two, which is noise rather than a moment.
      // Combat vibrates once now, on a boss's first clear (see LastVictoryTick).
      const kind = Number(packet.EventKind);

      // A swing that found nothing is a whoosh. Quieter than a hit on purpose:
      // it is the less interesting outcome and must not drown the next blow.
      if (kind === CombatEventKind.PlayerMiss) play('playerMiss');
      if (kind === CombatEventKind.Lifesteal || kind === CombatEventKind.Kill) return;

      // Modul: WHERE THE DAMAGE CAME FROM decides how it looks. A bleed tick
      // and a thorns reflection are PlayerHit events too, but no weapon moved,
      // so they float in their own colour and make no swing sound or spark -
      // a bleed ticks every second, and a whoosh on each would be noise.
      const flags = Number(packet.Flags);
      const source: DamageSource =
        kind === CombatEventKind.PlayerMiss ? 'miss'
        : kind === CombatEventKind.MonsterHit ? 'taken'
        : kind === CombatEventKind.MonsterMiss ? 'evaded'
        : (flags & CombatEventFlag.Bleed) !== 0 ? 'bleed'
        : (flags & CombatEventFlag.Thorns) !== 0 ? 'thorns'
        : 'hit';

      const hit = damageFeed.push(
        Number(packet.Amount),
        (flags & CombatEventFlag.Crit) !== 0,
        Number(get(playerState)?.EquippedWeaponKind ?? 0),
        // Modul: THE CLOCK pump() PRUNES WITH, not serverNowMs(). The two
        // disagree by the server offset AND by every second the phone slept,
        // because performance.now() pauses in sleep on Android. Stamped by one
        // and expired by the other, a number lived for minutes instead of a
        // second: invisible on Combat (its animation had ended) but still in
        // the DOM, so they piled up, and every return to Combat remounted the
        // pile and replayed it as one stack of overlapping text and a stutter.
        performance.timeOrigin + performance.now(),
        {
          isDoubleCrit: (flags & CombatEventFlag.DoubleStrike) !== 0,
          proc: Number(packet.Proc ?? 0),
          source,
          isBurn: (flags & CombatEventFlag.Burn) !== 0,
          isBlocked: (flags & CombatEventFlag.Blocked) !== 0,
        },
      );
      if (hit === null) return;

      damageEvents.set(damageFeed.current);
      typicalHit.set(damageFeed.typicalHit);
      startPump();
      if (hit.source !== 'hit') return;

      // Modul: A HIT MADE A SOUND AND A MARK.
      //
      // Combat was silent apart from the monster dying - the one thing that
      // happens every 1.5 seconds for hours had no feedback at all. The clip
      // is chosen by weapon family, so a wand does not sound like a sword.
      playHit(hit.weaponKind, hit.isCrit, hit.isDoubleCrit);
      // A skill that fired has its own voice on top of the hit (skillProcs.ts).
      const callout = calloutFor(hit.proc);
      if (callout) playSkill(callout.clip);
      hitSparks.set({ id: hit.id, weaponKind: hit.weaponKind, isCrit: hit.isCrit, isDoubleCrit: hit.isDoubleCrit });
    },

    onLootDrop: (packet: ResponseLootDrop) => acceptLootDrop(packet),
    onChatMessage: (packet: ResponseChatMessage) => {
      chatLog.update((entries) => {
        // History fetched a moment ago may already hold this very message.
        if (alreadyLogged(entries, {
          channelType: packet.ChannelType,
          senderPlayerId: packet.SenderPlayerId,
          atMs: packet.TimestampEpochMs,
        })) return entries;
        const next: ChatEntry[] = [
          {
            id: ++chatSequence,
            senderPlayerId: packet.SenderPlayerId,
            channelType: packet.ChannelType,
            text: fromBase64(packet.MessageText, packet.MessageLength),
            atMs: packet.TimestampEpochMs,
          },
          ...entries,
        ];
        return next.length > MAX_CHAT_ENTRIES ? next.slice(0, MAX_CHAT_ENTRIES) : next;
      });
    },
  });
}

export function endSession(): void {
  connection.disconnect();
  stopPump();
  interpolator.reset();
  damageFeed.reset();
  damageEvents.set([]);
  // The loot log and the offline summary are NOT cleared here: this also runs
  // when a refreshed token restarts the session, and startSession decides by
  // account (see sessionAccountId). Signing out clears them via forgetSession.
  commandResultFeed.reset();
  commandResults.set([]);
  playerState.set(null);
  visualState.set(null);
  lastPublishedVisual = null;
}

/** Current authoritative snapshot without subscribing. */
export function snapshot(): StateUpdate | null {
  return get(playerState);
}
