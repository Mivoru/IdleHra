// Modul: sound effects. The descendant of GameAudioDirector, SfxPoolEngine and
// AmbientAudioEngine - three Unity classes that collapse to this file, because
// the browser already owns decoding, mixing and pooling.
//
// Plain Web Audio rather than Howler: ten one-shot WAVs need decode, gain and
// play, all of which are three lines each here, and a dependency whose whole
// value is cross-browser fallbacks for formats we do not use is not worth
// 30 kB. The port plan named Howler as the default answer; this is the same
// answer arrived at more cheaply, and swapping later changes only this file.
//
// The clips are the SAME BYTES the Unity client plays - the server links them
// out of client/Assets/Resources/Audio rather than keeping a second copy, so
// the two clients cannot drift apart on what a level-up sounds like.

import { HTTP_BASE } from '../net/config';
import { writable, get } from 'svelte/store';
import { currentScreen } from '../stores/navigation';

export const CLIPS = {
  buttonClick: 'ui_button_click.wav',
  windowOpen: 'ui_window_open.wav',
  windowClose: 'ui_window_close.wav',
  notification: 'notification.wav',
  itemSold: 'item_sold.wav',
  itemEquipped: 'item_equipped.wav',
  delveDoor: 'delve_door_open.wav',
  playerMiss: 'combat_miss.wav',

  // Modul: one hit sound for every weapon in the game is the same swing
  // whether you are holding a claymore or a wand. The three weapon clips
  // exist since 2026-09-27; the crit clip still does not, and playHit falls
  // back to the weapon's own clip for it, so dropping the WAV in later needs
  // no code change and its absence is silence-free. The generic
  // combat_player_hit clip was removed 2026-09-28 at the owner's request.
  hitMelee: 'combat_hit_melee.wav',
  hitRanged: 'combat_hit_ranged.wav',
  hitMagic: 'combat_hit_magic.wav',
  hitCrit: 'combat_hit_crit.wav',
  playerDied: 'combat_player_died.wav',
  playerDiedFemale: 'combat_player_died_female.wav',
  bossFirstClear: 'combat_boss_first_clear.wav',
  // Modul: NO PLAIN LOOT SOUND (owner, 2026-09-28): "I want the loot drop
  // sound deleted and not played at all, only the rare loot."
  //
  // Modul: THREE CLIPS, NOT ONE CLIP PITCHED UP (owner, 2026-10-31: the rare
  // drop sound was "nic moc", and after a long absence the sounds stacked and
  // were painfully high). One 0.25 s clip raised a semitone per tier played at
  // 1.8x speed for a Relic, so the best drops were the shrillest; and an
  // offline catch-up started one copy per drop at once. Now a band clip per
  // rarity range at its own pitch (ElevenLabs, 2026-10-31, prompts in
  // tools/assets/manifest.json), chosen and coalesced by lootSound.ts.
  lootRare: 'loot_rare.wav',
  lootLegendary: 'loot_legendary.wav',
  lootRelic: 'loot_relic.wav',
  // Loot chest openings by the chest's rarity, and the moments that had no
  // sound of their own (pets borrowed item_equipped; births, finished
  // buildings and Forge results were silent).
  chestOpenRare: 'chest_open_rare.wav',
  chestOpenEpic: 'chest_open_epic.wav',
  chestOpenLegendary: 'chest_open_legendary.wav',
  petFound: 'pet_found.wav',
  forgeReroll: 'forge_reroll.wav',
  // Modul: THE FORGE HAD ONE SOUND FOR FOUR ACTS (owner, 2026-11-20: "focus on
  // the forge's graphics and sounds"). A fusion, a refine and a reroll all
  // played the same hammer, and nothing said how a roll came out. Fuse is the
  // heavy double strike and quench, refine the light tap and whetstone, and the
  // two outcome clips answer the server's result when an affix's RARITY moves
  // (ElevenLabs, 2026-11-20, prompts in tools/assets/manifest.json). A value
  // nudge within the same rarity stays silent: the press already sounded.
  forgeFuse: 'forge_fuse.wav',
  forgeRefine: 'forge_refine.wav',
  forgeBetter: 'forge_better.wav',
  forgeWorse: 'forge_worse.wav',
  childBorn: 'child_born.wav',
  buildingDone: 'building_done.wav',
  craftingCompleted: 'crafting_completed.wav',
  levelUp: 'level_up.wav',
  raceUnlocked: 'race_unlocked.wav',
  achievementUnlock: 'achievement_unlock.wav',
  error: 'error.wav',
  // The burst of light when a cosmetic chest opens (owner, 2026-10-08). The
  // shake's crunch is the clip's own track; this plays with the light.
  chestShine: 'chest_open_shine.wav',

  // Modul: the skill tree's sounds, generated with ElevenLabs Sound Effects
  // (2026-10-29; prompts in docs/design/SKILL_TREE_ART.md). The skill* clips
  // are the combat callouts' voices. Only skillDouble has a mechanic to fire
  // it today (FlagDoubleStrike); the rest wait for rework phase 2's flags,
  // and a clip nothing plays costs nothing.
  skillCrush: 'skill_crush.wav',
  skillRuin: 'skill_ruin.wav',
  skillThunder: 'skill_thunder.wav',
  skillEcho: 'skill_echo.wav',
  skillDouble: 'skill_double.wav',
  skillPerfect: 'skill_perfect.wav',
  skillRiposte: 'skill_riposte.wav',
  skillLastStand: 'skill_last_stand.wav',
  skillFleece: 'skill_fleece.wav',
  runeSelect: 'ui_rune_select.wav',
  runeAdd: 'ui_rune_add.wav',
  runeConfirm: 'ui_rune_confirm.wav',
  runeLocked: 'ui_rune_locked.wav',

  // Modul: THE DUNGEON'S OWN SOUNDS (ElevenLabs, 2026-11-01; prompts in
  // tools/assets/manifest.json, sfx_dungeon_* / sfx_boss_* / sfx_wave_horn /
  // sfx_victory / sfx_defeat). A run borrowed the boss first-clear fanfare for
  // every boss, "notification" for every warning and the death cry for a
  // missed dodge - so a dodge, the moment the run is built around, sounded
  // like mail arriving. Played by DungeonRun.svelte only; none is a combat
  // clip, because the Dungeon screen is not the Combat screen.
  dungeonGate: 'dungeon_gate.wav',
  dungeonWave: 'dungeon_wave.wav',
  dungeonBossKoschei: 'dungeon_boss_koschei.wav',
  dungeonBossZmey: 'dungeon_boss_zmey.wav',
  dungeonBossBabaYaga: 'dungeon_boss_babayaga.wav',
  dungeonAbility: 'dungeon_ability.wav',
  dungeonTelegraph: 'dungeon_telegraph.wav',
  dungeonSwipe: 'dungeon_swipe.wav',
  dungeonDodged: 'dungeon_dodged.wav',
  dungeonMissed: 'dungeon_missed.wav',
  dungeonPerk: 'dungeon_perk.wav',
  dungeonVictory: 'dungeon_victory.wav',
  dungeonDefeat: 'dungeon_defeat.wav',

  // Modul: THE WORLD BOSS DUEL (2026-11-14). Its blows reuse the combat hit
  // files under their own names ON PURPOSE: hitMelee and hitCrit are in
  // COMBAT_CLIPS, which are silent off the Combat screen, and the duel plays
  // on the World Boss screen - the first build's blows made no sound at all.
  duelHit: 'combat_hit_melee.wav',
  duelHeavy: 'combat_hit_crit.wav',
  worldBossRoar: 'worldboss_roar.wav',
  worldBossHammer: 'worldboss_hammer.wav',
  worldBossHiss: 'worldboss_serpent_hiss.wav',

  // The Descent into Nav (2026-11-19): ElevenLabs SFX, loudness matched to the
  // world boss clips. Played by Nav.svelte only.
  navDescend: 'nav_descend.wav',
  navRecord: 'nav_record.wav',
  // The descent's stage (2026-11-19, second sound pass): a guardian falling,
  // the run stopped, Veles at a 25th depth, the rewards, a Souls purchase and
  // a research begun. Loudness matched to the two above (-21 LUFS; the
  // frequent ones, fall and buy, a little quieter).
  navFall: 'nav_fall.wav',
  navStopped: 'nav_stopped.wav',
  navVeles: 'nav_veles.wav',
  navReward: 'nav_reward.wav',
  navBuy: 'nav_buy.wav',
  navResearch: 'nav_research.wav',

  // Yule (2026-12-08, ElevenLabs; prompts in tools/assets/manifest.json).
  // Played through eventSounds.ts, only while the device wears Yule's look.
  yuleGiftShake: 'yule_gift_shake.wav',
  yuleGiftReveal: 'yule_gift_reveal.wav',
  yuleEmber: 'yule_ember.wav',
  yuleBuy: 'yule_buy.wav',
  yuleBossStart: 'yule_boss_start.wav',
  yuleBossWin: 'yule_boss_win.wav',
} as const;

export type ClipName = keyof typeof CLIPS;

// Modul: A NEW KEY, ON PURPOSE (2026-09-28). readNumber read a MISSING value as
// 0 - Number(null) is 0, a valid volume - so every player who never touched the
// slider started with sound effects at zero, and the subscription below then
// saved that 0 back. Those saved zeros cannot be told apart from a real choice,
// so the old 'folkidle.volume' key is simply no longer read: everyone gets the
// default once, and Mute remains the way to silence the game.
const VOLUME_KEY = 'folkidle.sfxVolume';
const MUTED_KEY = 'folkidle.muted';

// Declared before the subscriptions below, which fire SYNCHRONOUSLY at module
// load - referencing a `let` declared further down is a temporal dead zone
// error, and because this module is imported by the root store it took the
// entire app down with a blank page.
let context: AudioContext | null = null;
let masterGain: GainNode | null = null;
const buffers = new Map<string, AudioBuffer>();
const pending = new Map<string, Promise<AudioBuffer | null>>();

// Clips that are not on the server. Optional per-weapon hit sounds are
// expected to be in here until somebody authors the files; see playHit.
const missing = new Set<string>();

// Modul: 0.35, not 0.6, for a player who has never set it (owner, 2026-09-28:
// "both not too loud by default, so they don't disturb"). A stored choice wins.
export const volume = writable(readNumber(VOLUME_KEY, 0.35));
export const muted = writable(localStorage.getItem(MUTED_KEY) === '1');

function readNumber(key: string, fallback: number): number {
  const stored = localStorage.getItem(key);
  if (stored === null || stored.trim() === '') return fallback;
  const raw = Number(stored);
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : fallback;
}

volume.subscribe((value) => {
  localStorage.setItem(VOLUME_KEY, String(value));
  if (masterGain) masterGain.gain.value = value;
});

muted.subscribe((value) => localStorage.setItem(MUTED_KEY, value ? '1' : '0'));

/**
 * Whether the game's window is the one the player is in (owner, 2026-09-29:
 * "when I alt-tab the music stops but the sound effects don't - I want those to
 * stop too when I'm not in the game's window").
 *
 * Hidden OR unfocused counts as away: alt-tabbing to another window blurs the
 * page without always hiding it, and a phone going to the background does both.
 * music.ts pauses on the same store, so the two can never disagree about
 * whether the player is here.
 */
export const pageActive = writable(true);

function readPageActive(): boolean {
  if (typeof document === 'undefined') return true;
  return !document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus());
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const update = () => pageActive.set(readPageActive());
  document.addEventListener('visibilitychange', update);
  window.addEventListener('blur', update);
  window.addEventListener('focus', update);
}

// Effects are silenced by suspending the whole context, and play() refuses to
// START one while away - a suspended context queues what is started on it, so
// a fight left running in the background would otherwise come back as a burst
// of every hit that landed meanwhile.
pageActive.subscribe((active) => {
  if (!context) return;
  if (active) void context.resume();
  else void context.suspend();
});

// Modul: COMBAT SFX BELONG TO THE COMBAT SCREEN (owner, 2026-10-02: the blows
// kept sounding while he was in the Chest or Character screen). The fight runs
// on the server whatever is on show, so the event feed keeps arriving; the
// gate is here, where every clip passes, rather than at each call site, so a
// new combat sound cannot forget it. Events that arrive while away are DROPPED,
// never queued - play() starts a clip immediately or not at all - so returning
// to Combat hears new blows only, not a replayed backlog. Music, UI sounds and
// the death / boss-clear stingers are deliberately not in the set.
const COMBAT_CLIPS: ReadonlySet<ClipName> = new Set<ClipName>([
  'playerMiss', 'hitMelee', 'hitRanged', 'hitMagic', 'hitCrit',
  'skillCrush', 'skillRuin', 'skillThunder', 'skillEcho', 'skillDouble', 'skillPerfect', 'skillRiposte',
]);

function blockedByScreen(name: ClipName): boolean {
  return COMBAT_CLIPS.has(name) && get(currentScreen) !== 'combat';
}

/**
 * Browsers refuse to start an AudioContext before a user gesture, so this is
 * called from the first click rather than at load. Calling it early does not
 * fail loudly - it produces a context stuck in "suspended" that silently plays
 * nothing, which is the kind of quiet failure worth avoiding by construction.
 */
export function unlockAudio(): void {
  if (context) {
    if (context.state === 'suspended' && get(pageActive)) void context.resume();
    return;
  }

  context = new AudioContext();
  masterGain = context.createGain();
  masterGain.gain.value = get(volume);
  masterGain.connect(context.destination);
}

async function loadClip(file: string): Promise<AudioBuffer | null> {
  if (buffers.has(file)) return buffers.get(file)!;
  // Modul: A MISS IS REMEMBERED, and it was not.
  //
  // `pending` is cleared in the finally below, so a clip that 404s was
  // refetched by the NEXT caller - and once optional per-weapon hit clips
  // existed, that meant one failed request per swing, for as long as the
  // player fought. Sound is decoration; a request every 1.5 seconds forever
  // is not.
  if (missing.has(file)) return null;
  if (pending.has(file)) return pending.get(file)!;
  if (!context) return null;

  const task = (async () => {
    try {
      const response = await fetch(`${HTTP_BASE}/audio/${file}`);
      if (!response.ok) {
        missing.add(file);
        return null;
      }
      const decoded = await context!.decodeAudioData(await response.arrayBuffer());
      buffers.set(file, decoded);
      return decoded;
    } catch {
      // A missing or undecodable clip must never break the screen that asked
      // for it - sound is decoration here, not information.
      missing.add(file);
      return null;
    } finally {
      pending.delete(file);
    }
  })();

  pending.set(file, task);
  return task;
}

/**
 * The hit sound for a weapon family.
 *
 * A FALLBACK RATHER THAN A GAP. combat_hit_crit.wav exists since 2026-10-29
 * (ElevenLabs); before that it did not, and a missing clip resolves to
 * silence in loadClip. A silent crit would be a worse combat
 * feel than an ordinary hit, so a crit plays the weapon's own clip until the
 * crit file exists.
 */
export function playHit(weaponKind: number, isCrit: boolean, isDoubleCrit = false): void {
  const weapon: ClipName = weaponKind === 1 ? 'hitRanged' : weaponKind === 2 ? 'hitMagic' : 'hitMelee';
  if (isCrit) playWithFallback('hitCrit', weapon);
  else play(weapon);
  if (isDoubleCrit) playSkill('skillDouble');
}

let lastSkillAt = 0;

/**
 * A skill's callout sound, at most one per 250 ms: a fast weapon procs often,
 * and the callout is a beat on top of the hit, not a second rhythm.
 */
export function playSkill(name: ClipName): void {
  const now = performance.now();
  if (now - lastSkillAt < 250) return;
  lastSkillAt = now;
  play(name);
}

/**
 * Plays `name`, or `fallback` when that clip is not present.
 *
 * Resolves the buffer BEFORE deciding, so the fallback is chosen on what the
 * server actually has rather than on a hardcoded list this file would have to
 * keep in step with a directory.
 */
export function playWithFallback(name: ClipName, fallback: ClipName): void {
  if (blockedByScreen(name)) return;
  if (get(muted) || !get(pageActive) || !context || !masterGain) return;

  void loadClip(CLIPS[name]).then((buffer) => {
    if (buffer) {
      if (!context || !masterGain || get(muted) || !get(pageActive)) return;
      startSource(name, buffer, 1);
      return;
    }
    play(fallback);
  });
}

// Modul: NOTHING STACKS (owner, 2026-10-31: "when I sign in after a long time
// the sounds pile up and it tears at the ears"). A reconnect delivers the
// whole absence at once - the offline catch-up's drops, level-ups, a letter -
// and every one started its own copy in the same instant. Two limits, both
// here where every clip passes:
//  - per clip, a minimum gap between starts and a cap on copies sounding at
//    once (a fast weapon still gets its rhythm: 60 ms, three voices);
//  - STINGERS (the big one-off cues) share ONE slot: while one is sounding,
//    another is dropped, never queued. The loot clips arrive already reduced
//    to the best of the burst (lootSound.ts), so the one that wins is the one
//    worth hearing.
const STINGERS: ReadonlySet<ClipName> = new Set<ClipName>([
  'lootRare', 'lootLegendary', 'lootRelic', 'levelUp', 'achievementUnlock', 'raceUnlocked',
  'bossFirstClear', 'notification', 'petFound', 'childBorn', 'buildingDone',
]);
export const MIN_GAP_MS = 60;
export const MAX_VOICES_PER_CLIP = 3;
export const STINGER_GAP_MS = 900;

const lastStartAt = new Map<ClipName, number>();
const voices = new Map<ClipName, number>();
let stingerUntil = 0;

/** Whether `name` may start now - pure, so the limits are testable without Web Audio. */
export function admitClip(
  name: ClipName,
  nowMs: number,
  state: { lastStartAt: Map<ClipName, number>; voices: Map<ClipName, number>; stingerUntil: number },
): boolean {
  if (STINGERS.has(name)) return nowMs >= state.stingerUntil;
  const last = state.lastStartAt.get(name);
  if (last !== undefined && nowMs - last < MIN_GAP_MS) return false;
  return (state.voices.get(name) ?? 0) < MAX_VOICES_PER_CLIP;
}

function startSource(name: ClipName, buffer: AudioBuffer, rate: number): void {
  if (!context || !masterGain) return;
  const nowMs = performance.now();
  if (!admitClip(name, nowMs, { lastStartAt, voices, stingerUntil })) return;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  source.connect(masterGain);
  lastStartAt.set(name, nowMs);
  voices.set(name, (voices.get(name) ?? 0) + 1);
  if (STINGERS.has(name)) stingerUntil = nowMs + Math.max(STINGER_GAP_MS, (buffer.duration * 1000) / rate);
  source.onended = () => voices.set(name, Math.max(0, (voices.get(name) ?? 1) - 1));
  source.start();
  // No pooling: an AudioBufferSourceNode is single-use by design and the
  // browser collects it after it ends. This is exactly what SfxPoolEngine
  // existed to hand-roll around Unity's allocation behaviour.
}

/** `rate` is playbackRate - it moves pitch and length together. */
export function play(name: ClipName, rate = 1): void {
  if (blockedByScreen(name)) return;
  if (get(muted) || !get(pageActive) || !context || !masterGain) return;

  void loadClip(CLIPS[name]).then((buffer) => {
    if (!buffer || !context || !masterGain || get(muted) || !get(pageActive)) return;
    startSource(name, buffer, rate);
  });
}

/** Warms the cache so the first real cue is not silent while it downloads. */
export async function preloadAll(): Promise<void> {
  if (!context) return;
  await Promise.all(Object.values(CLIPS).map(loadClip));
}
