// Modul: command result feedback. The descendant of UiCommandResultToast.
//
// Every rejectable command - equip, forge fusion, market listing, guild
// contribution, reroll - used to be a silent no-op from the player's side: the
// reason existed only as a server-side Console.WriteLine. StateUpdatePacket
// carries a four-slot ring buffer specifically to fix that, and a client that
// ignores it puts the player right back where they started, pressing a button
// that does nothing and says nothing.
//
// A RING BUFFER, NOT A SCALAR, and the reason matters. A single slot could
// only ever carry the most recent rejection, so a client that missed exactly
// one broadcast - across a reconnect, say - while two commands were rejected
// back to back would see only the last one and lose the earlier one silently
// and permanently.
//
// ResultTick is a per-player monotonically increasing counter that is never
// reset, so the client can tell which slots are newer than what it has already
// shown, and in what order. A tick of 0 means the slot has never been
// populated this session.

/** Mirrors CommandResultCode. */
import { activeLore } from '../ui/eventContent';

export const COMMAND_RESULT_MESSAGES: Record<number, string> = {
  0: 'Done.',
  1: 'Invalid price.',
  2: 'That item is equipped.',
  3: 'Not enough materials.',
  4: 'That activity is not available.',
  5: 'Not enough gold.',
  6: 'Target not found.',
  7: 'Guild not found.',
  8: 'The server rejected that.',
  9: 'Something else was being saved at that moment - try again.',
  10: 'That piece is already at the highest rarity there is.',
  // The server no longer returns this - storage is unlimited. Mapped so a
  // stale code cannot render as a bare number.
  11: 'That could not be stored.',
  12: 'Trading requires an active guild membership.',
  // Equipping and buying stopped asking about levels when the region gate
  // replaced the level gate (18 below). Kept mapped so an in-flight or
  // replayed result cannot render as a bare number, the same reason 11 is.
  13: 'Your level is too low for that item.',
  14: 'Another character is already on that node.',
  15: 'That relationship already exists.',
  // 16 and 17 existed server-side with nothing here to render them, so the
  // player saw a number. Added with 18 rather than left for later: an
  // unexplained refusal is the failure this whole gate was meant to stop.
  16: 'Fusion needs three items of the same rarity.',
  17: 'You have not reached that location yet.',
  18: 'That region is still locked - defeat the previous region’s boss first.',

  // Modul: the two fusion refusals a player can act on. Several of the forge's
  // failure paths used to write a line to the SERVER'S console and return
  // nothing, so a refusal for a fixable reason was indistinguishable from a
  // broken button - which is how it was reported.
  19: 'Your Forge is too low a level to produce that rarity. Upgrade it in your village.',
  20: 'Fusion needs three copies of the SAME item - same piece, same rarity.',
  21: 'Raise the Town Hall first - it caps how far every other building can go.',

  // Modul: gear asks for attributes now (EquipmentAttributeGate). Its own code
  // rather than reusing the region one, because the two refusals need different
  // sentences - "beat a boss" and "spend points" are not the same instruction,
  // and the item card names the exact attribute and number beside this.
  22: 'That piece needs more of one attribute - check its requirement on the item.',

  // Modul: an auto-reroll run is ONE event. It used to report Success once per
  // attempt, so a fifty-attempt run stacked fifty toasts - reported from a
  // phone as "every reroll it's popping next notification". These three are the
  // run's endings, and the first two are not failures.
  23: 'Auto-reroll stopped - your stop condition was met.',
  24: 'Auto-reroll used every attempt without matching your stop condition.',
  25: 'That stat can never appear on this item, so nothing was rolled or charged.',

  // Modul: BREEDING, which used to answer nothing at all. The engine had twenty
  // rollbacks and not one command result between them, so every refusal left
  // the button enabled and the screen blank.
  26: 'Build the Breeding Grounds in your village first.',
  27: 'A parent has to be a grown adult. A child grows up within an hour of birth.',
  28: 'That character is still resting after its last child.',
  29: 'That character is locked in a trade.',
  30: 'A pair needs one of each - two men or two women cannot breed.',
  31: 'Swap them over - the paternal side has to be the man.',
  32: 'Those two are of different races.',
  33: 'They have already married into your line. Everybody marries once.',
  34: 'Not enough gold for this pairing.',
  35: 'A child was born - find it in the Hall of Ancestors.',
  36: 'The pairing could not be completed - nothing was spent. Try again.',

  // Modul: Guild Wars are locked behind a population floor. The server's byte
  // cannot carry the count, so this is the fallback sentence; messageFor below
  // adds "now M/50" from the Guild screen's own progress query when it has it.
  37: 'Guild Wars are locked until the game has enough players - see the Guild screen for progress.',

  // Modul: THE WORLD BOSS, which used to answer a refused strike with a silent
  // rollback or a disconnect (task 25). The pip stayed unspent and nothing said
  // why, which is how "no attack has ever landed" was reported.
  38: 'The world boss is not here right now - your strike was not sent to it.',
  39: 'The world boss has already been defeated this encounter.',
  40: "You have used today's strike. It comes back at the next daily reset - the World Boss screen says when.",
  // 41 was the 300-second battle session, dropped 2026-09-24. The server never
  // sends it now; the sentence stays so an old build's code still reads.
  41: 'Your battle session has closed.',
  42: 'Your strike could not be recorded - nothing was spent. Try again.',
  // Modul: the shield wheel replaced opcode 32 (task 36). Only an old bundle
  // still sends it, and restarting the app is how the OTA update lands.
  43: 'This version of the app cannot strike the boss any more. Restart the app to update it.',
  // Modul: the checkpoint that must precede a trade, fusion, reroll or
  // donation failed, so the server did not do it (task 43).
  44: 'The server could not save your progress just then - nothing was spent. Try again.',
  45: 'Your screen was a moment out of date, so that was not done - it has caught up now. Try again.',
  // Modul: the Boss Ascension ladder (task 87). 46 and 47 answer a start that
  // was refused; 48 (sent once the reward is saved, so the ladder refetched on it
  // is already right), 49 (a kill after the time limit: the boss comes back and
  // the attempt is still on) and 50 (the reward could not be saved yet).
  46: 'Beat this boss once before you climb its Ascension.',
  47: 'That step is locked - clear the one below it first.',
  48: 'Ascension step cleared! Its reward is on the ladder - wear the title or frame from the Wardrobe.',
  49: "Too slow - that kill missed the step's time limit. The boss is back; the attempt is still on.",
  50: 'Step cleared, but saving its reward failed. It is paid with your next cleared step.',
  // Modul: the Great Works (task 84). 60 and 61 are good news; a short stock
  // answers 3 and a failed save 44, which already have sentences.
  60: 'Deposited into the Great Work.',
  61: 'A stage of the Great Work is built! Its bonus is yours for good - it survives a rebirth.',
  62: 'That Great Work is already complete.',

  // Modul: the seasonal event shop. 63 is good news, sent once the purchase is
  // saved; 66 hands the price back.
  // One answer for every kind: the command result does not say what was bought,
  // and pets and village decorations are not in the Wardrobe.
  63: 'Bought! Avatars wait in the Wardrobe, pets on the Character screen, decorations in village storage.',
  64: 'The event shop is closed.',
  65: 'Not enough of the event currency yet.',
  66: 'You already own that - nothing was spent.',
  67: 'A pet has found you! Give it to a character from the pet tile on the Character screen.',
  68: 'Your pet has moved.',
  // 69/70 name the event's boss: see messageFor.
  69: 'The seasonal boss falls back - your reward is in the mail.',
  70: 'The seasonal boss comes. Fight!',
  71: 'A pet you already have found you again - its diamonds are in your mail.',
  72: 'That piece is still in the Vault lock - kill something in its region in this life first.',

  // The Ancestral Boons (2026-11-13): 73 is good news, the other two say why not.
  73: 'Boon raised - it lasts through every rebirth.',
  74: 'Not enough Legacy Shards for that boon yet.',
  75: 'That boon is already complete.',

  // Never shown as a toast (COMMAND_RESULT_QUIET_CODES); mapped for the debug log.
  76: 'Rerolled.',
  77: 'That piece is no longer in your chest.',
};

export const COMMAND_RESULT_GUILD_WARS_LOCKED = 37;
/** CommandResultCode.PieceNoLongerOwned: an equip of a piece sold, fused or salvaged since. */
export const COMMAND_RESULT_PIECE_GONE = 77;

type GuildWarLockProgress = { players: number; required: number; guilds: number; requiredGuilds: number };

let guildWarLockProgress: GuildWarLockProgress | null = null;

/**
 * The Guild screen reports the population it last fetched, so a refused war
 * command can say how far away the unlock is rather than only that it exists.
 */
export function setGuildWarLockProgress(progress: GuildWarLockProgress | null): void {
  guildWarLockProgress = progress;
}

export function messageFor(code: number): string {
  // The seasonal boss's two lines are the event's (eventContent.ts).
  if (code === 70) return activeLore().fightStarted;
  if (code === 69) return activeLore().firstFallPaid;
  if (code === COMMAND_RESULT_GUILD_WARS_LOCKED && guildWarLockProgress) {
    // Modul: the floor has TWO conditions. Naming only players read "now
    // 57/50" - apparently met - while the server kept refusing for want of
    // guilds, so once the players are there the sentence names the guilds.
    const { players, required, guilds, requiredGuilds } = guildWarLockProgress;
    if (players >= required) {
      return `Guild Wars unlock once ${requiredGuilds} guilds qualify (now ${guilds}/${requiredGuilds}).`;
    }
    return `Guild Wars unlock at ${required} players (now ${players}/${required}).`;
  }
  return COMMAND_RESULT_MESSAGES[code] ?? `Rejected (code ${code}).`;
}

export const COMMAND_RESULT_SUCCESS = 0;

/**
 * Codes that are news rather than refusals, so the toast is not painted red.
 *
 * "Your stop condition was met" in the failure colour reads as something having
 * gone wrong, and so does "the run used every attempt" - which is the ordinary
 * outcome of chasing a Legendary, not an error.
 */
export const COMMAND_RESULT_OK_CODES: ReadonlySet<number> = new Set([
  COMMAND_RESULT_SUCCESS,
  23,
  24,
  // A birth is the best news this screen has; it must not arrive in the
  // failure colour.
  35,
  // A cleared Ascension step is good news.
  48,
  // A Great Work deposit, a finished stage, and "already complete" (task 84).
  60,
  61,
  62,
  // An event shop purchase landed, or was already owned and cost nothing.
  63,
  66,
  // A rare pet, a placed pet, a seasonal boss tier cleared or started.
  67,
  68,
  69,
  70,
  // A duplicate pet paid in diamonds.
  71,
  76,
]);

/**
 * Results that refresh the screens but never pop a toast (owner, 2026-11-21:
 * "the popups while rerolling annoy me - only tell me when the auto-reroll
 * stops because the affix I wanted dropped").
 *
 * 76 is a single reroll or refine; 24 is an auto-reroll run that spent every
 * attempt. The Forge's affix row already shows how each roll came out, so a
 * toast only repeated it. 23 - the stop condition met - still pops, and so
 * does every refusal (not enough gold, the item is locked).
 */
export const COMMAND_RESULT_QUIET_CODES: ReadonlySet<number> = new Set([24, 76]);

/** The entries that deserve a toast. */
export function toastable<T extends { code: number }>(entries: readonly T[]): T[] {
  return entries.filter((entry) => !COMMAND_RESULT_QUIET_CODES.has(entry.code));
}

/**
 * Results that make no sound at all (owner, 2026-09-28): "the auto-reroll
 * notice plays the error sound whether it found the affix or not, and it is
 * off-putting - I would leave the Forge's messages without sound".
 *
 * Every Forge answer: the auto-reroll run's three endings, and the refusals a
 * Forge button can meet (top rarity, fusion's three-of-a-kind rule, the Forge
 * level). The toast still says what happened; only the tone goes.
 */
export const COMMAND_RESULT_SILENT_CODES: ReadonlySet<number> = new Set([10, 16, 19, 20, 23, 24, 25, 49, 50, 76]);

/** Whether a batch of results deserves the error tone: a real refusal, not good news and not the Forge. */
export function shouldPlayErrorTone(codes: readonly number[]): boolean {
  return codes.some((code) => !COMMAND_RESULT_OK_CODES.has(code) && !COMMAND_RESULT_SILENT_CODES.has(code));
}

export interface CommandResultEntry {
  id: number;
  code: number;
  tick: number;
  message: string;
  atMs: number;
}

export interface CommandResultSlot {
  code: number;
  tick: number;
}

/** Reads the four flattened slot pairs off a StateUpdate. */
export function readResultSlots(packet: Record<string, unknown>): CommandResultSlot[] {
  const slots: CommandResultSlot[] = [];
  for (let i = 0; i < 4; i++) {
    const code = packet[`CommandResult${i}_Code`];
    const tick = packet[`CommandResult${i}_Tick`];
    if (typeof code === 'number' && typeof tick === 'number') slots.push({ code, tick });
  }
  return slots;
}

let sequence = 0;

export class CommandResultFeed {
  /**
   * The highest tick already shown. Everything at or below it has been seen;
   * everything above is new, whichever slot it happens to occupy.
   */
  private highestSeenTick = 0;
  private primed = false;

  /**
   * Returns entries not yet shown, oldest first.
   *
   * The FIRST packet of a session only primes the watermark and emits nothing.
   * The ring buffer persists across a reconnect, so replaying it on connect
   * would pop toasts for commands the player issued minutes ago - and would do
   * it again on every subsequent reconnect.
   */
  accept(packet: Record<string, unknown>, nowMs: number): CommandResultEntry[] {
    const slots = readResultSlots(packet);
    const highest = slots.reduce((max, slot) => Math.max(max, slot.tick), 0);

    if (!this.primed) {
      this.primed = true;
      this.highestSeenTick = highest;
      return [];
    }

    const fresh = slots
      .filter((slot) => slot.tick > this.highestSeenTick)
      .sort((a, b) => a.tick - b.tick)
      .map((slot) => ({
        id: ++sequence,
        code: slot.code,
        tick: slot.tick,
        message: messageFor(slot.code),
        atMs: nowMs,
      }));

    if (highest > this.highestSeenTick) this.highestSeenTick = highest;
    return fresh;
  }

  reset(): void {
    this.highestSeenTick = 0;
    this.primed = false;
  }
}
