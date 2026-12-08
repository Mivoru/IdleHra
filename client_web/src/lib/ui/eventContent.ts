// Modul: ONE EVENT'S WORDS, IN ONE PLACE (Yule, 2026-12-08). Samhain wrote its
// story, its boss's name and its currency into seven components; a second
// event would have been a second copy of each. The SERVER owns every name,
// number and picture that the game acts on - the boss's name and art, the
// currency's name and art, dates, rates, prices, rewards (GET /api/v1/event and
// /api/v1/seasonal-boss). What lives here is only the prose around them, which
// no rule reads: the story, the intro's lead, what a tier is called.
//
// Keys are SeasonalEventRegistry's `Key`. An event with no entry falls back to
// GENERIC, so a new event shows sensible words before anyone writes its lore.
import { activeEventKey } from './eventTheme';

export interface EventLore {
  /** What one tier of the seasonal boss is called: "winter", "night". */
  tierWord: string;
  /** The boss's possessive pronoun, for "her first fall". */
  bossPossessive: string;
  /** The intro window's first sentence, before "Until <date>:". */
  introLead: string;
  /** What an avatar is, in the intro: "a Samhain face". */
  avatarFlavour: string;
  /** One line teasing the rare pet; {pet} and {unit} are filled in. */
  rareTeaser: string;
  /** The story tab: paragraphs, then a closing line in the dim style. */
  story: string[];
  storyClosing: string;
  /** Toast for result code 70 (a fight started). */
  fightStarted: string;
  /** Toast for result code 69 (a first clear was paid). */
  firstFallPaid: string;
  /** What a loss says in the fight window. */
  lossLine: string;
  /** How the boss's pet is won, for the pet panel. */
  bossPetLine: string;
  /** A painted banner over the event screen (sprite path), or none. */
  banner?: string;
}

const GENERIC: EventLore = {
  tierWord: 'tier',
  bossPossessive: 'its',
  introLead: 'A festival has come to the valley.',
  avatarFlavour: 'a festival face',
  rareTeaser: 'Any {unit} you find may bring {pet} with it. You will know when it comes.',
  story: [],
  storyClosing: '',
  fightStarted: 'The seasonal boss comes. Fight!',
  firstFallPaid: 'The seasonal boss falls back - your reward is in the mail.',
  lossLine: 'Too strong this time.',
  bossPetLine: 'Follows whoever first clears the seasonal boss’s top tier.',
};

export const EVENT_LORE: Record<string, EventLore> = {
  samhain: {
    tierWord: 'winter',
    bossPossessive: 'her',
    introLead:
      'The old festival of the turning year - and The Cailleach, the Queen of Winter, is angry that the valley now calls it Halloween.',
    avatarFlavour: 'a Samhain face',
    rareTeaser: 'Any {unit} you find may bring the {pet} with it. You will know when she comes.',
    story: [
      'The Old Wife. Goddess of the cold and the winds, the Veiled One, Queen of Winter. At Samhain she comes down from the mountains, and from then until Beltaine the land is hers to govern - how long the winter lasts, and how hard it bites.',
      'This year she is angry. The people call her festival Halloween now, and they have forgotten whose night it is. So she means to stay: to hold the valley in a winter that never breaks.',
    ],
    storyClosing: 'Gather pumpkins while the fires still burn. She is coming.',
    fightStarted: 'The Cailleach comes down from the mountain. Fight!',
    firstFallPaid: 'The Cailleach falls back - your reward is in the mail.',
    lossLine: 'Her winter was too cold this time.',
    bossPetLine: 'Follows whoever first breaks The Cailleach’s sixth winter.',
  },
  yule: {
    tierWord: 'night',
    bossPossessive: 'his',
    introLead:
      "The Long Night has fallen. Karachun's frost creeps across the realm, and only the Hearth Embers keep the dark at bay.",
    avatarFlavour: 'a Yule face',
    rareTeaser: 'Any {unit} you find may bring the {pet} with it - you will hear its bells.',
    story: [
      'Karachun, Lord of the Long Night. When the days grow shortest he walks out of the north in a cloak of white bear fur, a crown of icicles on his brow, and every step he takes steals a little more of the light.',
      'The old folk knew how to answer him. They dragged the Badnjak, the great oak log, into the hall, and kept it burning through the longest night, so the sun would remember the way back. This year the fires have burned low, and Karachun means to keep the night for good.',
    ],
    storyClosing: 'Gather your embers and keep the hearth alive. The solstice is coming.',
    fightStarted: 'Karachun walks out of the long night. Fight!',
    firstFallPaid: 'Karachun falls back into the dark - your reward is in the mail.',
    lossLine: 'His night was too long this time.',
    bossPetLine: 'Follows whoever first breaks Karachun’s sixth night.',
    banner: 'Events/yule/hearth.webp',
  },
};

export function loreFor(key: string | null | undefined): EventLore {
  return (key && EVENT_LORE[key]) || GENERIC;
}

/** The lore of the event the wire last reported (whatever the look setting). */
export function activeLore(): EventLore {
  return loreFor(activeEventKey());
}

/** "Winter", "Night" - the tier word, capitalised. */
export function tierWordCap(lore: EventLore): string {
  return lore.tierWord.charAt(0).toUpperCase() + lore.tierWord.slice(1);
}

/** "pumpkins" from "Pumpkins", "hearth embers" from "Hearth Embers". */
export function currencyWord(currencyName: string | null | undefined): string {
  return (currencyName ?? '').toLowerCase();
}

/** One unit of the currency: "pumpkin", "hearth ember". */
export function currencyUnit(currencyName: string | null | undefined): string {
  return currencyWord(currencyName).replace(/s$/, '');
}
