/**
 * What changed, in the words a player would use.
 *
 * THIS FILE IS THE CHANGELOG. There is deliberately no CHANGELOG.md beside it:
 * two copies of one truth is this repo's dominant bug class, and a changelog
 * that has drifted from what players are actually shown is exactly that shape.
 * Anything that wants release notes reads this.
 *
 * WRITE FOR THE PLAYER, NOT FOR THE REPOSITORY. This project's commit subjects
 * are written for whoever debugs the code next - "the gate read a column
 * nothing ever wrote" - and mean nothing to somebody who just wants to know
 * whether their game got better. `releaseNotes.test.ts` fails on internal
 * jargon for that reason.
 *
 * The newest entry's version MUST equal package.json's, and the test enforces
 * it in both directions - so a release without notes fails CI, and notes for a
 * version nobody shipped fail it too. That pinning is the only thing that keeps
 * a changelog alive past its first month.
 */

export interface ReleaseSection {
  title: string;
  items: string[];
}

export interface Release {
  version: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** A line shown under the heading. Optional - most releases do not need one. */
  headline?: string;
  sections: ReleaseSection[];
}

/** Newest first. */
export const RELEASE_NOTES: readonly Release[] = [
  {
    version: '1.179.0',
    date: '2026-12-25',
    headline: 'A better start for new characters.',
    sections: [
      {
        title: 'First days',
        items: [
          'A new character, and one that is reborn, starts with sixty fish instead of forty, so the food lasts until level 2 even if you take your time putting on your first weapon.',
          'Once you start a Lumberjack or a Mine, the Village tells you why the Warehouse should come next: without it, nothing they make while you are away is kept.',
        ],
      },
    ],
  },
  {
    version: '1.178.0',
    date: '2026-12-24',
    headline: 'Your weapons remember what they have slain.',
    sections: [
      {
        title: 'Weapon Mastery',
        items: [
          'Enemies you kill on the Combat screen now count for the kind of weapon you hold: melee, ranged or magic. With each kind you earn a title at 1,000, 10,000 and 50,000 kills, nine in all. Everybody starts from zero, and the Wardrobe shows how far you are.',
          'When you earn a title, a card tells you its name and takes you to the Wardrobe to wear it. This includes titles earned while you were away.',
        ],
      },
      {
        title: 'Family',
        items: [
          'Breeding asks what your next child is for and suggests the best pair in your family.',
          'The Hall of Ancestors shows your best fighter and gatherer, and tells you when someone would do the work of slot 1 better.',
        ],
      },
      {
        title: 'Codex',
        items: [
          'The Codex shows how much your kills raise your damage and harvests, which monster raises your damage fastest and what that costs in XP, and how much fighting each region still needs.',
        ],
      },
      {
        title: 'First days',
        items: [
          'New to the Village? It now tells you which building to start with, what you still need and how long gathering it takes.',
          'When your character goes fishing because the food ran out, a card says why, when there is enough, and takes you back to the fight.',
        ],
      },
    ],
  },
  {
    version: '1.177.0',
    date: '2026-12-24',
    sections: [
      {
        title: 'Village',
        items: [
          'The Inn shows what its level gives and what the next one adds: how often newcomers arrive, how many fit, and how good they can be.',
        ],
      },
    ],
  },
  {
    version: '1.176.0',
    date: '2026-12-24',
    headline: 'Lifesteal, dodge and rare fish are worth having again.',
    sections: [
      {
        title: 'Your gear',
        items: [
          'Lifesteal is stronger on gear from region 3 on, and dodge from region 4. Pieces you already own improve too.',
          'The Forge tells you when it is cheaper to reroll a piece before you fuse it, with both prices.',
        ],
      },
      {
        title: 'Food',
        items: ['A rare fish now counts as three in regular meals. It heals the same as before.'],
      },
      {
        title: 'Combat',
        items: [
          'Open a monster to see what its gold per hour counts: coins from kills, without the loot you sell.',
          'Loot you no longer have stops offering Wear.',
        ],
      },
    ],
  },
  {
    version: '1.175.0',
    date: '2026-12-24',
    sections: [
      {
        title: 'Better',
        items: [
          'The Chest scrolls more smoothly, above all on phones.',
          'The gear list shows your strongest pieces first.',
          'If one of your saved builds has more gear ready for a boss, the boss card shows it.',
          'Logs and ores show which guild buff needs them.',
          'On a phone, celebration cards open away from your finger and no longer swallow a tap.',
        ],
      },
    ],
  },
  {
    version: '1.174.0',
    date: '2026-12-24',
    sections: [
      {
        title: 'New',
        items: [
          'Gold and diamonds from rewards appear at once, with the amount shown beside your balance.',
          'Tap a gear slot to see where a better piece comes from: the Forge, the Market, the Workshop or the monsters that drop it. The boss card does the same for each piece you still need.',
          'The Market opens on the slot you came for and says who a piece is better for. A bought or commissioned piece can be worn right there.',
          'Missing a set piece? Order it from the Workshop straight from the set planner.',
          'A first boss win, a finished set, your best piece so far, a legendary deed and every tenth level each get a painted card. They come one at a time and never stop your game.',
        ],
      },
      {
        title: 'Better',
        items: ['Home and Character are calmer: what matters right now stands out.'],
      },
      {
        title: 'Fixed',
        items: [
          'Gold from fights can be spent right away.',
          'A set finished right after loading the game is now celebrated too.',
        ],
      },
    ],
  },
  {
    version: '1.173.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'New',
        items: [
          'Tap a material in the Chest or on the Gathering screen to see what it is for: buildings, recipes, commissions and Great Works, how much each asks, and how much you are short.',
          'A saved build now keeps your gear and pets too. Use shows what goes on and what stays off before anything changes. Save a build again to add its gear.',
          'Every region has its own painting behind the fight, from the Sunlit Plains to the Shadow Citadel.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'Names of locked gathering places no longer break into single letters.',
          'Nav rewards and event shop purchases can no longer get lost when the server restarts.',
        ],
      },
    ],
  },
  {
    version: '1.172.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'New',
        items: [
          'Using a saved build first shows what will change: attributes, skill tree and keystone. It also names worn gear you could not put back on.',
          'On a phone, tap the bottom tab you are already on to go back to the top.',
        ],
      },
      {
        title: 'Better',
        items: [
          'More room on a phone: during a fight, one slim line with your people and health stays in view while you scroll.',
          'In the Chest, your items start higher up on a phone.',
        ],
      },
      {
        title: 'Fixed',
        items: ['A build is reported as switched only once the change has really happened.'],
      },
    ],
  },
  {
    version: '1.171.1',
    date: '2026-12-23',
    sections: [
      {
        title: 'Better',
        items: [
          'A beaten monster turns to dust and blows away, instead of breaking into squares.',
          'The "Boss defeated" sign is gone. The first win over a boss keeps its card.',
        ],
      },
    ],
  },
  {
    version: '1.171.0',
    date: '2026-12-23',
    headline: 'Nights are for fighting again.',
    sections: [
      {
        title: 'Fish when the larder runs dry',
        items: [
          'The order now brings your character back. It fishes for half an hour, puts the catch into the larder and returns to the monster it left, as often as it takes, watched or away.',
          'It checks the fight first. If your monster would kill the character now, it takes an easier one and tries yours again after the next trip. If nothing is safe, it stays at the water and says so.',
          'Fishing you chose yourself is left alone, and that catch still goes to your chest.',
        ],
      },
      {
        title: 'Fights you can read',
        items: [
          'Your character closes in, the monster reels, and every hit, miss and block has its own number.',
          'A beaten monster falls apart before the next one steps in, and a boss gets a proper ending.',
        ],
      },
      {
        title: 'What to do next',
        items: [
          'A boss that is too strong says what is missing - survival, damage, time or food - and leads you to what helps.',
          'Combat marks the best gold beside the best XP, and says when a region pays only half XP.',
          'The Lumberjack and the Mine say what they make now and what comes after the next upgrade.',
        ],
      },
      {
        title: 'Family, pets and expeditions',
        items: [
          'Your first child can take a place in play: anyone standing in a slot can now swap with another.',
          'Breeding lights the step to take, and expeditions say why nobody can go.',
          'The pet window opens in full on a phone, and an empty place tells you when a pet is resting.',
        ],
      },
    ],
  },
  {
    version: '1.170.0',
    date: '2026-12-23',
    headline: 'The first morning.',
    sections: [
      {
        title: 'Better',
        items: [
          'If the larder ran dry while you were away, the welcome card says how much food waits in your chest, instead of telling a fishing character to go fishing.',
          'Once the larder is stocked again, Auto-Eat offers the way back to the fight.',
        ],
      },
    ],
  },
  {
    version: '1.169.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'The Market knows what you need',
        items: [
          'The set planner can look for your missing pieces on the Market, and your goal set is offered there as a filter.',
          'Open a listing to see what the piece would do to the fight you are in, before you pay for it.',
          'Putting on the last piece of a set is celebrated, and a tap opens the set.',
        ],
      },
      {
        title: 'Where do I get that?',
        items: ['Missing an ingredient or a building material? Tap it to see where it is gathered, and go straight there.'],
      },
      {
        title: 'Promises kept',
        items: [
          'The Logistics achievement now really speeds up gathering, online and away, by up to 15%.',
          'The Alchemist achievement remembers the potions you drank before. Its count used to start again at every sign-in.',
          'The village and the Forge say that a level 1 Forge cannot fuse yet.',
          'Guild gifts to the Depot and the Chain were always refused, so they are hidden for now. The Treasury works as before.',
          'The Wiki lists the diamonds each achievement really pays.',
        ],
      },
    ],
  },
  {
    version: '1.168.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'Getting around',
        items: [
          'A piece in your Chest names the monsters that drop it. Tap a name to open that fight. The Wiki item list does the same.',
          'The Chest and the rare drop card also say what a piece would do to your current fight.',
          'Expeditions wear a dot when somebody is back with a chest, and the welcome back window opens them.',
          'The Codex leads to each monster you can fight, and the Forge leads to your Village when it needs an upgrade.',
        ],
      },
    ],
  },
  {
    version: '1.167.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'Gear',
        items: [
          'Choosing a piece on Character shows what it would do to your fight: how long a kill takes, how much food it eats, and whether you still survive. Affixes and set bonuses count.',
          'Green now means better in that fight, not just more base attack or defence.',
        ],
      },
    ],
  },
  {
    version: '1.166.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'Combat',
        items: [
          'The card of a region boss you have not beaten shows how many of your 8 pieces are ready, and what to do about the others: wear one from your chest, fuse, find or reroll. Each has a button to the right place.',
          'Home and the death card lead straight to that list.',
          'Fixed: the way from the set planner to a monster could close its region again before you saw the card.',
        ],
      },
    ],
  },
  {
    version: '1.165.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'Look',
        items: [
          'Quieter screens on a phone: panels lost their corner brackets and stitched edge, so the titles and what is in them stand out.',
          'Names and "More" links no longer sit in a faint box, and the folded lists in the Chest have one frame instead of two.',
        ],
      },
    ],
  },
  {
    version: '1.164.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'Combat',
        items: [
          'Your character stands in the fight as a whole figure, larger than before, instead of a small round picture.',
          'The monster fights back in the picture too: it lunges when it strikes, and a critical hit pushes it further than a normal one.',
        ],
      },
    ],
  },
  {
    version: '1.163.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'New',
        items: [
          'The test characters that play by themselves are visible now. They stand on the leaderboard beside the players and their finds appear in News, always named "Bot". They hold no rank and win no prize.',
          'Only a player can be the first in the world to beat a boss.',
        ],
      },
    ],
  },
  {
    version: '1.162.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'More room on a phone',
        items: [
          'The event shop button stands on Home and in the More menu instead of on every screen. A waiting present puts a dot on More.',
          'A hint you have seen stays on Home and no longer covers the bottom of every other screen.',
          'With nobody fighting, the top of Combat scrolls away with the list, so more monsters fit on the screen.',
        ],
      },
    ],
  },
  {
    version: '1.161.0',
    date: '2026-12-23',
    sections: [
      {
        title: 'Clearer',
        items: [
          'A boss you have never beaten now says whether you are ready for that first win: enough food, not enough food, or too strong for you yet. Before, it only said whether your food lasts a whole hour of fighting.',
          'When a boss is too strong and the best XP is in an older region, Combat also marks the fight that drops the gear that boss asks for.',
        ],
      },
    ],
  },
  {
    version: '1.160.0',
    date: '2026-12-22',
    sections: [
      {
        title: 'Clearer',
        items: [
          'The game has its own lettering, the same on every phone and computer: an old-chronicle face for headings and a clear one for text and numbers.',
          'The smallest labels are larger, among them dungeon prizes, villager traits and bloodline cards.',
          'Red warnings and buttons are easier to read on dark panels.',
        ],
      },
    ],
  },
  {
    version: '1.159.0',
    date: '2026-12-22',
    sections: [
      {
        title: 'New',
        items: [
          'The Wiki item list says where each piece comes from: which monsters drop it, that it is crafted, or that you start with it.',
          'The set planner says what the next step of a set bonus gives you.',
        ],
      },
    ],
  },
  {
    version: '1.158.0',
    date: '2026-12-22',
    sections: [
      {
        title: 'New',
        items: [
          'Masterwork in the Hearth tree works: a crafted piece offers three affixes and you choose the one it keeps, on the Crafting screen.',
          'Fine Work in the Hearth tree works: a craft or a commission can come out one rarity higher.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'The weekly Nav prize is paid even when many players collect at once.',
          'A few test characters now play on the live server to find faults. They are not counted as online and take no place on the boards.',
        ],
      },
    ],
  },
  {
    version: '1.157.0',
    date: '2026-12-22',
    sections: [
      {
        title: 'Fixed',
        items: [
          'A standing buy order on the market now delivers the piece it bought, and new listings fill waiting orders at once.',
          'Hours played just before a server restart are counted once, and no points earned in them are lost.',
          'Skill points earned while you spend others no longer go missing.',
        ],
      },
      {
        title: 'Clearer',
        items: [
          'The chest and the market compare a piece with the one you wear, and say why a piece cannot be worn. The chest and the gear picker also warn when a swap would weaken or end a set bonus.',
          'Expeditions offer "claim and send again" also when every ancestor is out.',
          'Market listings show the affixes of the piece. Tap the line to see them all before you buy.',
          'Combat tells you how long your food lasts and what your character does when it runs out.',
          'Boss and victory cards name the prize for the first win.',
          'Several Wiki pages were wrong and are corrected, and dates follow the language you chose.',
          'A new character meets the winter event at level 2, after the first fight instead of on top of it.',
        ],
      },
      {
        title: 'Art',
        items: ['Ten more screens open with a painting: Codex, Mail, Friends, Leaderboards, Auto-Eat, Wardrobe, Family, Household, History and Inheritance.'],
      },
    ],
  },
  {
    version: '1.156.0',
    date: '2026-12-22',
    sections: [
      {
        title: 'Art',
        items: [
          'More than two hundred pictures - monsters, gear, tools, materials, pets and characters - are cut out again from their original paintings. The white patches in smoke, vines and horns are gone, edges are smooth, and auras glow instead of standing in a white cloud.',
          'Dark tools and weapons are lighter, and every item tile is now lit from the middle, so ebon, ironwood and obsidian gear can be seen.',
        ],
      },
      {
        title: 'Titles',
        items: [
          'Titles moved from the Delve to the Wardrobe. The one you wear is a single row; the rest open in a sheet, with lower ranks of the same ladder folded away.',
          'A title is never cut off with dots any more: beside a long name it goes on its own line. To make that possible no title is longer than 20 characters, so some were shortened: Winterbreaker, Underworld Lord, Malakorbane, and the three dungeon legends, now Eternal Witch-bane, Eternal Deathless and Eternal Dragonbane.',
          'Item and material names in the Chest, the Forge and Crafting wrap instead of ending in dots.',
        ],
      },
      {
        title: 'Next step',
        items: [
          'When your food runs out, the game says why the fight stopped and leads you to the larder and back to Combat.',
          'It tells you when your weapon slot is empty while a weapon waits in your chest, and its danger warning is more exact than "you would die".',
        ],
      },
    ],
  },
  {
    version: '1.155.0',
    date: '2026-12-21',
    sections: [
      {
        title: 'Bloodline',
        items: [
          'Family has a new Blood view: every heritable trait and the epic form, lit up when someone in your family tree has carried it, and as a silhouette when nobody has yet.',
          'Each missing trait says how it can arrive: from a parent who carries it, a mutation, an epic child, or a newcomer at the Inn, and the Inn level a legendary newcomer needs.',
          'Pick one trait as your blood goal. Breeding then marks everyone who carries it, and highlights it in the child preview of the pair you choose. Flaws cannot be a goal.',
          'The Blood view shows the six races too: which ones your family tree has had, and how many members of each.',
          'A race your family lacks says how it joins: the region boss whose first defeat unlocks it, then a newcomer of that race at the Inn, and a child you choose to be born as that race.',
          'Nothing about breeding itself has changed: the odds, mutations and newcomers are exactly as before.',
        ],
      },
      {
        title: 'Art',
        items: [
          'The Rock Giant and the Ember Elemental are redrawn, and so is the Void Shadow longbow.',
          'Six older equipment pictures lost their pale fringes, and eight dark ones - tools, the obsidian cleaver and obsidian itself - now stand out on a dark background.',
        ],
      },
    ],
  },
  {
    version: '1.153.0',
    date: '2026-12-19',
    sections: [
      {
        title: 'Sets',
        items: [
          'Combat now marks the monsters that can drop a piece of your goal set that you do not own yet. The card names the pieces, up to two, with a count for the rest. A folded region says "goal set" when it holds one of them.',
          'The marks follow the person you have picked, and a piece that lands in your bag drops off them. With no goal set, Combat looks as it did.',
          'Fixed: a set you picked in the set planner could jump back to another set a moment later, while the game updated.',
        ],
      },
    ],
  },
  {
    version: '1.152.0',
    date: '2026-12-19',
    sections: [
      {
        title: 'Sets',
        items: [
          'A set goal now says where to go next. Under the goal on the Character screen, "Hunt next" names one monster that can drop the pieces you are still missing, and how many of them it can drop. Tap it to open that monster in Combat. Nothing starts fighting until you press Fight.',
          'When several monsters can drop as many of your missing pieces, the one listed first on the Combat map is shown, and the line says so. The set planner still lists every monster for every piece.',
        ],
      },
    ],
  },
  {
    version: '1.151.0',
    date: '2026-12-18',
    sections: [
      {
        title: 'Sets',
        items: [
          'In the Set planner, the monsters that drop a missing piece are now links. Tap one to open Combat on that monster, with its drops shown. Nothing starts until you press Fight.',
          'A "Back to the set" button on that monster takes you straight back to the planner.',
        ],
      },
    ],
  },
  {
    version: '1.150.0',
    date: '2026-12-17',
    sections: [
      {
        title: 'Sets',
        items: [
          'A set you pick as a person\'s goal now shows at the top of the Character screen, above the tabs, on every tab: how many pieces they wear, how many they own but do not wear, and how many are still to find.',
          'Tap it to open the Set planner on that set.',
        ],
      },
    ],
  },
  {
    version: '1.149.0',
    date: '2026-12-16',
    sections: [
      {
        title: 'Sets and the Forge',
        items: [
          'Character → Gear has a Set planner. It lists all ten sets and, for the set you pick, every piece: worn, in your bag, worn by someone else in your family, or still to find, with the monsters that drop it.',
          'Pick a set as a person\'s goal and the planner header keeps its progress in view. Wear puts on a piece from your bag, Wear all from bag puts on every one at once, and Move here takes a piece from another family member.',
          'The set line under your gear shows how far each worn set\'s rarity is from its cap, which pieces you already own, and where the missing ones drop.',
          'The Forge says how many more copies an item needs to reach the next rarity.',
          'Before a rebirth, the Vault names the Legendary and better gear you would lose, and one tap keeps all of it at the usual Vault price, with a warning when your gold would not cover it.',
        ],
      },
      {
        title: 'Your family',
        items: [
          'Bloodline has three new tabs. Family draws your family tree, parents and children, across every life.',
          'Household lets you name the Head of your household and an heir from your living adults. The tree marks both.',
          'History tells your family\'s story as one timeline: births, departures, new Heads and heirs, the Great Works stages you built and the new bloods that joined the family.',
        ],
      },
      {
        title: 'A faster start',
        items: [
          'A new account starts in its first fight, with forty fish in the larder, instead of on an empty screen.',
          'The tutorial says "Keep fighting" once the first kill pays, and ends at level 2. On a phone it now points at Wear inside the item picker.',
          'A guest can keep their game by adding an email in Settings, without starting over.',
        ],
      },
      {
        title: 'Coming back',
        items: [
          'The Welcome back card now also says what happened while you were away: the best find, who came of age, which expedition came home, and time past the away limit that earned nothing.',
          'The chest marks the best upgrade for each character and slot with an Upgrade label. Inspect the item to see who it is for.',
          'Attribute presets offer three measured builds to start from. Applying one follows the usual respec rules.',
        ],
      },
      {
        title: 'Combat',
        items: [
          'Your character now stands in the fight scene, lunges at each swing and flinches when hit.',
          'Fight is drawn in the action colour, and in red when the fight is risky.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'The XP bar no longer slides backwards for a moment at a level-up.',
          'Axes, pickaxes and rods are compared by their tool tier, so a better tool is no longer ranked below a rarer but weaker one.',
          'The header fits a 320 px phone and stays on one row on a laptop with a full purse.',
          'Empty chat, market and guild lists now say why they are empty.',
          'Error messages no longer show technical request details.',
          'Deleting your account now removes all of its game data.',
          'The DPS, set and Locked labels are plain text, with what they mean written next to them or in the item detail.',
          'Gear from a region you have not opened yet no longer offers Wear. It says which boss opens it instead.',
          'Move here no longer leaves the other person without their piece when it cannot be worn. A refused move now changes nothing.',
        ],
      },
    ],
  },
  {
    version: '1.148.0',
    date: '2026-12-10',
    sections: [
      {
        title: 'Rewards sized by your income',
        items: [
          'Rewards and prices worked out as "hours of your income" - world boss milestones, the Gold dungeon, the daily login gift, the Chronicle pass, Nav, loot chest gold, expedition slots and provisions - measured your income a little too high. The game counted the gold you had earned so far today, but not the hours of today that it took to earn it, so the later in the day (UTC), the higher the estimate: up to about 14% just before midnight.',
          'They now use your real hourly income. Depending on the time of day, these rewards are up to 12.5% lower than before (about 6.5% on average), and the expedition slot and provision prices are lower by the same share.',
          'Nothing you have already received changes. No gold or reward is taken back.',
        ],
      },
      {
        title: 'Clearer names',
        items: [
          'The fourth bred aptitude is now called Dolya (DOL), after the Slavic spirit of the luck you are born with. It used to be called Fortune, the same name as the Fortune attribute you place points in, and the two are different numbers. Nothing about how it works has changed.',
          'Eleven attribute milestones shared a name with a skill tree node that does something else, so the stat sheet could show two different bonuses under one name. The milestones are renamed; what they give is unchanged. Might: Strong Arm (25), Armour Biter (60), Bogatyr\'s Arm (120), Mailrender (200). Finesse: True Aim (60), Swift Hands (200). Vigour: Oak Heart (200). Fortune: Lucky Find (25), Bountiful Hands (60), Gilded Purse (200), Smith\'s Favour (300).',
          'Two inherited traits had the same problem with Hearth tree nodes: Quick Hands is now Nimble Fingers and Green Thumb is now Forager\'s Eye. Characters keep the traits they have.',
          'Book of Deeds: the Getting started chapter now counts finished steps, the same number the quest card on Home shows, and says how many rewards are still waiting to be claimed.',
        ],
      },
      {
        title: 'A safer first day',
        items: [
          'A new account\'s first character starts with one order already set: go fishing when the larder runs dry. Before, a new player\'s larder ran out during the first night away and the character stood idle until they came back. You can change or clear the order under Orders, like any other.',
          'When the larder is empty and a fight would kill your character, Fight is no longer the highlighted button on that monster - Stock the larder is. Fight still works if you choose it.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Signing in again while an older connection of the same account was still closing could leave the new one without game state, and the game kept reconnecting. The older connection can no longer close the newer one.',
          'With the game open in two tabs or on two devices, the two used to take the game from each other over and over. Now the one you opened last plays, and the other says "Playing somewhere else" with a Play here button to bring the game back to it.',
        ],
      },
    ],
  },
  {
    version: '1.147.1',
    date: '2026-12-14',
    sections: [
      {
        title: 'Chronicle',
        items: [
          "Season 2, Morana's Chronicle, brings its own keepsakes: the Morana portrait at level 25, the frame Morana's Straw Crown at level 40, and the Snow Owl at level 50, a companion that gives +12% combat XP.",
          'On a phone the Chronicle now opens with the season name in view, and a reward\'s name is no longer hidden behind its Claim button.',
        ],
      },
    ],
  },
  {
    version: '1.147.0',
    date: '2026-12-09',
    sections: [
      {
        title: 'Nav',
        items: [
          'With two or more descents ready, "Use all" sends your character down with every one of them and shows one summary. It pays exactly what clicking each descent would.',
        ],
      },
    ],
  },
  {
    version: '1.146.0',
    date: '2026-12-09',
    sections: [
      {
        title: 'Village',
        items: [
          'Your village now follows your own clock: evenings fall blue and quiet, and forges, hearths and braziers glow in the dark.',
          'For Yule every roof is strung with twinkling coloured lights.',
        ],
      },
    ],
  },
  {
    version: '1.145.0',
    date: '2026-12-09',
    sections: [
      {
        title: 'Village',
        items: [
          'The build queue now says why each upgrade waits: what you still need to fetch, a higher Town Hall, or a free builder.',
        ],
      },
    ],
  },
  {
    version: '1.144.0',
    date: '2026-12-09',
    sections: [
      {
        title: 'Village',
        items: [
          'Yule brings a winter set for your village: a snow lantern and a winter feast table in the event shop, and a decorated village spruce for outlasting Karachun\'s third night. Yours to keep.',
          'Your builders now show up at work, hammering away beside every building being upgraded.',
          'You can queue an upgrade even when you are short of materials - it starts by itself once you can pay for it.',
          'While Yule lasts your village lies under snow, with a frozen stream and snow falling over the roofs.',
          'Zooming the village map is smoother.',
        ],
      },
    ],
  },
  {
    version: '1.143.0',
    date: '2026-12-09',
    sections: [
      {
        title: 'Village',
        items: [
          'Bonfires crackle and throw sparks, and the fountain splashes and ripples.',
          'Dirt and cobblestone paths are freshly painted, and cobbles look like stones from far away too.',
          'The Edit village button no longer crowds the first building in the list.',
        ],
      },
    ],
  },
  {
    version: '1.142.0',
    date: '2026-12-09',
    sections: [
      {
        title: 'Village map',
        items: [
          'One Edit button for everything: move buildings and decorations in the same mode, then press Done.',
          'Decorations can be dragged to a new spot, and tapping one shows Turn and Remove right beside it.',
          'Hold a building or decoration for a moment to pick it up straight away.',
          'Paths in the shop are drawn with a swipe across the map instead of placed tile by tile.',
        ],
      },
    ],
  },
  {
    version: '1.141.0',
    date: '2026-12-08',
    sections: [
      {
        title: 'Village map',
        items: ['Dirt paths now look like trodden earth and stone paths like cobbles, instead of flat colour.'],
      },
    ],
  },
  {
    version: '1.140.0',
    date: '2026-12-08',
    sections: [
      {
        title: 'Village map',
        items: [
          'The only paths in your village are the ones you lay - the ready-made paths are gone.',
          'Your paths blend softly into the grass instead of ending in a hard line.',
          'The forest now surrounds the whole map, and the view stays over your village when you pan or zoom out.',
        ],
      },
    ],
  },
  {
    version: '1.139.0',
    date: '2026-12-08',
    sections: [
      {
        title: 'Village map',
        items: [
          'The map now appears only once it is fully painted - no more coloured boxes for a moment when you open the Village.',
          'A path you are drawing no longer blinks under your finger, and it stays on screen until it is laid.',
        ],
      },
    ],
  },
  {
    version: '1.138.0',
    date: '2026-12-10',
    headline: 'Your village comes alive: a painted map you can arrange and decorate.',
    sections: [
      {
        title: 'Village',
        items: [
          'The Village screen opens on a painted map of your village. Every building changes its look as you upgrade it.',
          'Tap a building to see its level, what the next upgrade costs and how long it takes, and open its screen from there.',
          'Arrange lets you move your buildings: drag one to a free spot and it stays there.',
          'Decorate opens a shop of trees, fences, wells, ponds, statues and more, bought with gold. Bigger pieces unlock as your Town Hall grows. Place, turn, move or store any piece; decorations are purely for looks and stay through a rebirth.',
          'Draw your own paths: pick a path and drag across the map, and the tiles join up by themselves. The eraser puts tiles back in storage.',
        ],
      },
      {
        title: 'Event decorations',
        items: [
          'Seasonal events now have village decorations. Samhain has three: a carved lantern and a straw guardian in its event shop, and a harvest bonfire for beating its boss on tier III.',
          'If you beat that tier last Samhain, the bonfire is already waiting for you to claim under Decorate.',
          'Event decorations are yours for good, even after the event ends.',
        ],
      },
    ],
  },
  {
    version: '1.137.0',
    date: '2026-12-09',
    headline: 'Yule gets its own music and sounds.',
    sections: [
      {
        title: 'Yule event',
        items: [
          'Two new winter songs play while the Yule look is on: The Longest Night and Starlight on the Snow. Nav, the Dungeons and the World Boss keep their own music. A song you chose to play on repeat in Settings keeps playing.',
          'New sounds for the present, for buying in the Yule shop, for Hearth Ember drops and for the fight with Karachun.',
          'From December 24 to 26 a small present badge sits on the event button until you open your present.',
        ],
      },
    ],
  },
  {
    version: '1.136.0',
    date: '2026-12-09',
    headline: 'Yule: The Long Night begins on December 10.',
    sections: [
      {
        title: 'Yule event',
        items: [
          'From December 10 to January 4 every kill and harvest can drop Hearth Embers. Spend them in the Yule shop on eight new avatars and five new pets.',
          'Karachun, the lord of the longest night, waits in six tiers on the Event screen. The first clear of each tier pays diamonds, gold and embers, and tier VI brings the Rimeclaw pet.',
          'Mari Lwyd, a rare pet, can follow any player who earns embers.',
          "Two new titles: Hearth-Keeper and Winter's End.",
          'The whole game dresses for the season: midnight blue and amber colours, string lights under the menu, falling snow, a small tree beside your wallet and a crackling hearth on the Event screen. The seasonal look switch in Settings turns it off.',
          'On December 24-26 a present waits on the Event screen: one of four Legendary avatars, 100 diamonds, 1,000 Hearth Embers, an Ancient loot chest, an Epic wardrobe chest and a dungeon ticket for every gate.',
        ],
      },
    ],
  },
  {
    version: '1.135.0',
    date: '2026-12-01',
    sections: [
      {
        title: 'Polish',
        items: [
          'The Wiki on a phone has its Contents button back, so every page is one tap away again.',
          'Market listings on a wide screen sit two to a row, each on one line, instead of three squeezed ones.',
          'The Bloodline goal on Home says it plainly: how high all four aptitudes are, and how far breeding can reach until your next rebirth.',
          'The pet-found window centres its buttons, the daily reward says "1 dungeon ticket", and flame titles are easier to read.',
        ],
      },
    ],
  },
  {
    version: '1.134.0',
    date: '2026-12-01',
    sections: [
      {
        title: 'Polish',
        items: [
          "Svarog's Hammer and the Zmey's legend burn with a row of small flickering flames along the bottom instead of a few big blobs.",
          'The lightning on the boss titles looks like real lightning: a jagged bolt with branches and a blue glow.',
          'On a phone the onboarding hint sits as a thin strip on top of the bottom menu, so it no longer covers buttons while you scroll.',
          'A village building that cannot be built yet says Locked and when it opens, instead of Lv 0 / 0.',
        ],
      },
    ],
  },
  {
    version: '1.133.0',
    date: '2026-12-01',
    sections: [
      {
        title: 'Titles come alive',
        items: [
          "Rare titles are no longer just a coloured frame. Svarog's Hammer and the Zmey's legend burn with real flames, the top of every boss ladder crackles with lightning, Simargl's Wing has wind and blowing leaves, Serpent Bane has a small adder that crawls along it now and then, the Witch's legend is circled by will-o'-wisps, the frost titles have falling snow, the dark ones rising smoke, and the opal ones a turning rainbow ring.",
          "The title picker in the Delve now shows the rare titles you can still earn, one of each look, and how to earn them.",
        ],
      },
      {
        title: 'Look and feel',
        items: [
          'Small text is easier to read: only badges are smaller than 12 pixels now.',
          'The quest line has a Claim all button when more than one reward is waiting.',
          'Every entry in the menu has its own icon.',
          'The top three on the leaderboards, the World Boss and Nav boards wear gold, silver and bronze medals.',
          'Opening a chest lists the haul neatly: the gold first, then the gear in its rarity colour, then the rest, one line after another.',
          'Empty build slots on the Character screen take one line each instead of a whole card.',
          'On a tablet the top bar takes two rows instead of three.',
          'The empty market offers a link to sell the first item.',
          'The death and first-clear cards show the monster you fought.',
          'The welcome-back window and the chest odds use the full width on a phone, and the welcome-back window counts characters from 1.',
        ],
      },
    ],
  },
  {
    version: '1.132.0',
    date: '2026-11-30',
    sections: [
      {
        title: 'Look and feel',
        items: [
          "The rarest titles now shine: Chernobog's weekly top three, the top of every boss ladder, the deepest of the Deep and Nav, the last rebirth milestones and more wear animated lettering - gold leaf, forge fire, frost, a violet dark or opal.",
          "The title picker shows each title the way other players will see it.",
          "On a phone, the fade at the bottom of the menu now reaches the bottom edge instead of stopping short above it.",
        ],
      },
    ],
  },
  {
    version: '1.131.0',
    date: '2026-11-30',
    sections: [
      {
        title: 'Look and feel',
        items: [
          "Transcendent gear finally looks like the rarest thing in the game: an opal frame with a glint that sweeps across it, and a name in shifting colours.",
          "Relic is a brighter bronze, so it no longer looks duller than the tiers below it. Warnings moved to a clearer amber to make room.",
          "Cosmetics and their chests now use the same colour for a rarity as gear does - Legendary is the same colour everywhere.",
        ],
      },
    ],
  },
  {
    version: '1.130.0',
    date: '2026-11-30',
    sections: [
      {
        title: 'Look and feel',
        items: [
          "The sign-in screen has a proper title and says what the game is.",
          "The Wardrobe's title is now the same size as every other screen's.",
        ],
      },
    ],
  },
  {
    version: '1.129.0',
    date: '2026-11-30',
    headline: 'Tidier screens.',
    sections: [
      {
        title: 'Look and feel',
        items: [
          "The Chronicle button in the top bar now shows your Chronicle progress as a fraction (for example 31/50), so it no longer looks like your character's level.",
          "On a computer, each monster in the Combat list takes one compact row, so you see many more of them at once.",
          "Monsters you have not met yet show as a grey silhouette in the Codex instead of an empty square.",
          "Settings is a clean list: a section only gets its full frame when you open it.",
          "In the light theme, guild ranks such as Chieftain are readable again.",
          "In the Hall of Ancestors, marking more ancestors to keep than can carry through now says how many will not carry.",
        ],
      },
    ],
  },
  {
    version: '1.128.0',
    date: '2026-11-30',
    headline: 'Clearer tabs and bars.',
    sections: [
      {
        title: 'Look and feel',
        items: [
          "The tab you are on is now marked the same way everywhere - a coloured underline and a tinted background - and its label is no longer faded, so it never looks switched off.",
          "The tabs on the Character screen share one colour instead of four.",
          "In the light theme, the numbers inside progress bars are readable again: the bars now have a dark channel, as in the dark theme.",
          "Home, Character and the Dungeons use a little more of a wide screen, and Expeditions keeps a comfortable reading width.",
        ],
      },
    ],
  },
  {
    version: '1.127.0',
    date: '2026-11-30',
    headline: 'Gear you can read at a glance.',
    sections: [
      {
        title: 'Items and gear',
        items: [
          'When you pick gear for a slot, each piece now says what wearing it would change - attack, defence and how its rarity compares with what you have on - plus its first affixes, so pieces with the same name no longer look identical.',
          "An item's frame now grows with its rarity: a thin line for the common tiers, a heavier one higher up, a double frame for Legendary to Relic, and a lit frame for the top tiers. You can tell a rarity by its frame as well as its colour.",
          'Item pictures are bigger in lists and in the gear grid.',
          'Top-tier item names are no longer blurred by a glow; the frame carries the shine instead.',
        ],
      },
      {
        title: 'Chest',
        items: [
          'On a computer, the item list in the Chest gets the wide column again, with the selected piece beside it.',
          "A chest's odds are now a small table.",
        ],
      },
    ],
  },
  {
    version: '1.126.0',
    date: '2026-11-30',
    headline: 'Less in the way on a phone.',
    sections: [
      {
        title: 'On a phone',
        items: [
          'The chat button now sits in the top bar next to the menu, instead of floating over the bottom of every screen.',
          'The hint at the bottom of the screen stays folded after you have seen it once, and no longer cuts its title short on small phones.',
          'Choosing a piece of gear for a slot now opens in a panel from the bottom of the screen, right where you can see it.',
          'Messages that pop up after an action now appear under the top bar, so they no longer cover your gold and diamonds.',
          'The More menu fades at the bottom while there is more to scroll to.',
        ],
      },
      {
        title: 'Everywhere',
        items: [
          'Long explanations at the top of the Skill Tree, Auto-Eat, Rebirth, Expeditions, Forge and Codex show in full on your first visit and fold to one sentence after that. Tap More to read them again.',
          'On a computer, a hint opens by itself only the first time you see it.',
          'A price that can never be reached is shown as a dash instead of an enormous number.',
        ],
      },
    ],
  },
  {
    version: '1.125.0',
    date: '2026-11-30',
    headline: 'A clearer look: one colour for every button, rarities you can tell apart.',
    sections: [
      {
        title: 'Look and feel',
        items: [
          'The game now opens in the dark theme. If you prefer the light one, or want it to follow your phone, choose it under Settings > Appearance - your choice is kept.',
          'Every main button is now the same brass colour on every screen, so a button never looks like an item of the same colour next to it.',
          'A button you cannot press yet now looks it: no fill and a dashed edge, instead of looking ready to press.',
          'All fourteen item rarities have new colours that are much easier to tell apart - Epic, Legendary and Mythic especially. Ancient no longer looks like a warning, and Demonic no longer looks like gold.',
          'Affix rarities now use the same colour as the item rarity with the same name, so an Epic affix looks like an Epic item.',
        ],
      },
    ],
  },
  {
    version: '1.124.0',
    date: '2026-11-27',
    sections: [
      {
        title: 'Bosses',
        items: [
          'A full defence set no longer caps how hard a region boss hits you the first time you fight it. Once the boss is beaten, the set protects you against it as before, and everywhere else.',
        ],
      },
    ],
  },
  {
    version: '1.123.0',
    date: '2026-11-27',
    sections: [
      {
        title: 'Hunting',
        items: [
          'A fight where one critical hit from the monster takes more health than one bite of your best food heals is now marked "you would die" instead of "needs food". Better food or more health turns it back.',
        ],
      },
    ],
  },
  {
    version: '1.122.0',
    date: '2026-11-27',
    sections: [
      {
        title: 'Larder',
        items: [
          'If "When to eat" was still at the old 30% default, it is now at the new 50%. Any other setting you chose stays. You can set it back in the Larder.',
        ],
      },
    ],
  },
  {
    version: '1.121.0',
    date: '2026-11-26',
    sections: [
      {
        title: 'Larder',
        items: [
          'New players now eat at half health instead of at 30%, so one heavy hit no longer kills before the food lands. Your own setting stays as it is; you can move "When to eat" in the Larder any time.',
          'Turning auto-eat off now stays off after you log in again.',
        ],
      },
      {
        title: 'Bosses',
        items: [
          'The first fight against the region 4 and region 5 bosses hits harder. Eating at half health made them beatable in gear from two regions earlier.',
        ],
      },
    ],
  },
  {
    version: '1.120.0',
    date: '2026-11-25',
    sections: [
      {
        title: 'Hunting',
        items: [
          'A fight where one critical hit from the monster can empty your health before you eat is now marked "you would die" instead of "needs food". Raise "When to eat" in the Larder, or your armour and health, to hold it.',
        ],
      },
    ],
  },
  {
    version: '1.119.0',
    date: '2026-11-25',
    sections: [
      {
        title: 'Boss Ascension',
        items: [
          'Giving another character a job no longer cancels the Ascension step your main character is fighting.',
        ],
      },
      {
        title: 'Village',
        items: [
          'Fusing, rerolling, crafting or upgrading no longer throws away the logs and ores the village was about to deliver. If you play actively, you now get the full amount.',
        ],
      },
      {
        title: 'Combat',
        items: [
          'The death window no longer appears when nothing killed you, and it no longer goes missing after a real death.',
          'Cooldowns and counters of the current fight, such as Last Stand, now survive fusing, rerolling and crafting instead of starting over.',
        ],
      },
    ],
  },
  {
    version: '1.118.0',
    date: '2026-11-24',
    sections: [
      {
        title: 'Boss Ascension',
        items: [
          'Fusing, rerolling, crafting, the market or the village no longer cancels a started Ascension step. Before, the boss went back to its normal strength and killing it cleared nothing.',
        ],
      },
    ],
  },
  {
    version: '1.117.0',
    date: '2026-11-22',
    sections: [
      {
        title: 'Potions',
        items: [
          'A shelf that already holds a potion now offers every other potion of that slot as "Swap to". One tap puts the shelved ones back in the chest and shelves the new kind.',
        ],
      },
      {
        title: 'Hunting',
        items: [
          'Monsters two or more regions below the furthest region you have opened give half experience. Farming the first boss at level 60 no longer beats fighting where you belong, and the region you have reached now pays best.',
          'Seasonal and codex rewards are unchanged.',
        ],
      },
    ],
  },
  {
    version: '1.116.0',
    date: '2026-11-21',
    sections: [
      {
        title: 'Dungeons',
        items: [
          'A sweep can spend several tickets at once - pick how many, or All. Each ticket is paid as its own run, so the Equipment gate rolls a separate piece and chest for every one; XP and gold add up.',
        ],
      },
    ],
  },
  {
    version: '1.115.0',
    date: '2026-11-21',
    sections: [
      {
        title: 'Forge',
        items: [
          'Rerolling and refining no longer pop a notice after every roll - the affix row already shows how it came out. An auto-reroll speaks up only when it stops on the affix you asked for.',
        ],
      },
    ],
  },
  {
    version: '1.114.0',
    date: '2026-11-21',
    sections: [
      {
        title: 'Forge',
        items: [
          'The top of the ladder is harder to forge: four Demonic make a Godly and five Godly a Transcendent, and both fusions cost double (1.2 and 3 billion gold). Everything below Demonic is still three to one.',
          'Those two fusions run through the item\'s Fuse button or the stack fusion, which pick the pieces for you.',
        ],
      },
      {
        title: 'Village',
        items: [
          'The new village levels cost more: 20 million gold for the first, doubling each level (it was 5 million).',
        ],
      },
    ],
  },
  {
    version: '1.113.0',
    date: '2026-11-21',
    headline: 'A Shrine for the village.',
    sections: [
      {
        title: 'Village',
        items: [
          'A new building, the Shrine, opens at Town Hall 10. Each level adds 2% damage and 2% max health to every character, online and away, and it has no level cap.',
          'It is priced for the end of the game: 1 billion gold for the first level, x1.5 for each level after, plus region 5 logs and ore. Each level takes six hours.',
        ],
      },
    ],
  },
  {
    version: '1.112.0',
    date: '2026-11-21',
    headline: 'The village grows past its old walls.',
    sections: [
      {
        title: 'Village',
        items: [
          'The Town Hall and the Crafting Workshop go to level 10, every other building to 20 (a Town Hall of 9 opens the full 20). The Forge stops at 14, the highest rarity.',
          'The new levels cost region 3-5 logs and ore and gold: 5 million for the first, doubling each level. Each one takes hours to build.',
          'Forge 13 and 14 fuse rarity 13 and 14, which no Forge could reach before.',
          'Lumberjack and Mine keep producing more, region 4 materials from level 15 and region 5 at 20. The Warehouse keeps adding 5% a level.',
          'Inn past 12: every level raises the lowest aptitude a newcomer rolls by one, to 10 at Inn 20.',
          'Crafting Workshop past 5: each level cuts commission time by 10%, to half at 10. The Town Hall keeps raising its gold, to 30,000 an hour.',
        ],
      },
    ],
  },
  {
    version: '1.111.0',
    date: '2026-11-21',
    sections: [
      {
        title: 'Skill tree',
        items: [
          'The Hearth tree no longer ends in three locked rows (34, 44 and 56 points) with nothing behind them. The Hearth has five rows; its keystone at 26 points is the top of each column.',
        ],
      },
    ],
  },
  {
    version: '1.110.0',
    date: '2026-11-21',
    sections: [
      {
        title: 'Orders',
        items: [
          'The first standing order is open from the start. Set "Fish when the larder runs dry" on the Character screen and a new character goes fishing instead of starving through the night.',
        ],
      },
      {
        title: 'World boss',
        items: [
          'The damage milestones are lower: 7,500 / 20,000 / 45,000 / 110,000 / 300,000, and the Black Serpent at 750,000. The top milestone was out of reach in a week of strikes; now a strong week reaches it.',
        ],
      },
    ],
  },
  {
    version: '1.108.0',
    date: '2026-11-21',
    headline: 'The quest line catches up with the game.',
    sections: [
      {
        title: 'Quest line',
        items: [
          'Four new steps: finish a daily mission, fight in a dungeon, bind a build to an activity, and descend into Nav.',
          'Each new step pays the usual quest reward, and a step you have already done ticks itself off.',
          'The "Show me" ring now finds the Chronicle bubble, the dungeon Enter button, the Builds panel and the Nav descent button.',
        ],
      },
      {
        title: 'The Delve',
        items: [
          'The Delve opens at level 5 as well as with the first entry fee in hand, because the first run of every day is free.',
        ],
      },
    ],
  },
  {
    version: '1.107.0',
    date: '2026-11-20',
    headline: 'The Forge rings true.',
    sections: [
      {
        title: 'The Forge',
        items: [
          'Every press strikes where you pressed: sparks and a glow at the button, heavier for a fusion, lighter for a refine.',
          "After a reroll or refine the affix row tells you how it came out: the value change, a rarity step up or down, or that it stayed the same.",
          'New sounds: a fusion, a refine, and a rarity step up or down each have their own.',
          'The piece you are working on is marked with its rarity colour, and on a wide screen it stays in view while you scroll.',
        ],
      },
      {
        title: 'Smoother',
        items: [
          'The band of light that crosses a card (loot, a level, a birth) no longer stutters on phones.',
        ],
      },
    ],
  },
  {
    version: '1.106.0',
    date: '2026-11-20',
    headline: 'The Delve pays more and asks for less clicking.',
    sections: [
      {
        title: 'The Delve',
        items: [
          'Your first run each day is free.',
          'Reaching the bottom (floor 8) for the first time each day pays a Gold loot chest and a ticket for each dungeon.',
          "A new deepest floor of the week in the Deep (from floor 10) now also pays Souls for Nav: about one descent's worth.",
          'Auto run: the game takes the best door you can see on each floor and walks out at the bottom, or sooner before it would risk your last lantern on a bad door. It never goes into the Deep for you.',
        ],
      },
      {
        title: 'Fixes',
        items: ['If Nav fails to load, the screen now says so and offers Try again, instead of saying Nav is closed.'],
      },
    ],
  },
  {
    version: '1.105.0',
    date: '2026-11-20',
    sections: [
      {
        title: 'Daily missions',
        items: [
          'Once Malakor is beaten, every day has a Nav mission: five descents.',
          'Two new missions can turn up: buy an upgrade in the Nav Workshop, and start a run in the Delve.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Diamonds from the Delve, the Deep, loot chests, guild wars and lifetime deeds could vanish if you were online when they were paid. They stay now.',
        ],
      },
    ],
  },
  {
    version: '1.104.1',
    date: '2026-11-20',
    sections: [
      {
        title: 'Looks and sound',
        items: [
          "The Dungeon, the World Boss, the Delve and the top of Malakor's Ascension open with a painted scene, like Nav.",
          'The Dungeon and the World Boss have their own music.',
        ],
      },
    ],
  },
  {
    version: '1.104.0',
    date: '2026-11-19',
    headline: "Malakor's Ascension is endgame from step 6.",
    sections: [
      {
        title: 'Ascension',
        items: [
          "Steps 1 to 5 of Malakor's Ascension are exactly as before. Steps 6 to 10 grow much faster now: step 10 is meant for a fully built account, about as hard as stage 20 of the dungeons.",
          'Every title, frame and reward you have already earned stays yours.',
          "The other bosses' Ascensions, the regions and the dungeons are unchanged.",
        ],
      },
    ],
  },
  {
    version: '1.103.1',
    date: '2026-11-19',
    sections: [
      {
        title: 'Dungeons',
        items: [
          'The Legend stages pay more diamonds the first time you clear them, rising with each stage: 40 for stage 16, then 60, 80, 100 and 120 for stage 20. That is 400 diamonds for each gate.',
        ],
      },
    ],
  },
  {
    version: '1.103.0',
    date: '2026-11-19',
    headline: 'The dungeons go five stages deeper.',
    sections: [
      {
        title: 'Dungeons',
        items: [
          'Every gate now has 20 stages. Stages 16 to 20 are the Legend band: the boss keeps the abilities it has at stage 15 and only grows stronger and tougher, about a third more each stage.',
          'Stage 20 is meant for a fully built account: three characters in top gear, the best pets and potions. Clearing it without a single dodge takes a very long time of building; clean dodges bring it much closer.',
          "Legend stages pay 40 diamonds the first time you clear them, the XP and gold gates pay up to 180 minutes of income, and Baba Yaga's Hut pays a Mythic piece or better with an Ancient chest.",
          'Stage 20 pays a second title for each gate: "Deathless of the Deep", "Dragonbane of the Deep" and "Witch-bane of the Deep". The stage 15 titles stay where they are.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Loot chest names no longer stack one letter per line on a phone when the "Open all" button is shown.',
          'A gate holding more tickets than its daily limit shows at most four dots, and the count stays on one line.',
        ],
      },
    ],
  },
  {
    version: '1.102.0',
    date: '2026-11-19',
    headline: 'Nav has its own music, and the chests open in cleaner light.',
    sections: [
      {
        title: 'Music',
        items: [
          'Nav has its own theme, "Below the Roots": a slow dark loop of drones, gusli and distant voices. It plays while Nav is open and hands back to your music where it left off when you leave.',
        ],
      },
      {
        title: 'Chests',
        items: [
          'The shaft of light above a Wardrobe chest no longer stops on a hard line - it fades in from the dark.',
          'The light of an opening chest is centred on the chest again and fades out before it reaches any edge; the Legendary burst no longer draws a grey box over the room; loot chests no longer wash out to white.',
          'Opening five Wardrobe chests ends on "See all 5": every piece of the haul at once, tap one to show it.',
          'Loot chests: "Open all" opens the whole stack in one go, and a big haul lists its best pieces first.',
          'No more grey video boxes with a play button: a light or dust clip that has not started stays invisible instead.',
        ],
      },
    ],
  },
  {
    version: '1.101.0',
    date: '2026-11-19',
    headline: 'The descent into Nav is a scene now.',
    sections: [
      {
        title: 'Nav',
        items: [
          'A descent opens over the screen: the shaft of your Circle scrolls past as you go down (the Roots, the Bone Halls, the Black River of Veles), each guardian arrives and is cut down, its Souls float up, and a rail on the side fills towards your record.',
          'Beating your record mid-run raises a "New record" ribbon; Veles arrives with a gong and a golden glow; the guardian that stops you shakes the screen red.',
          'The run ends on what it paid - Souls, the chests themselves, gold, diamonds and dungeon tickets - with Skip and Continue.',
          'New sounds for a guardian falling, the run stopping, Veles, the rewards, buying in the Workshop and starting research; a bought level flashes on its row.',
        ],
      },
    ],
  },
  {
    version: '1.100.0',
    date: '2026-11-19',
    headline: 'Every depth of Nav pays.',
    sections: [
      {
        title: 'Nav',
        items: [
          'The first time you clear a depth it pays gold and a Bronze chest; every 5th depth a Gold chest; every 10th an Ancient chest, diamonds and a ticket for each dungeon. Opening the next Circle adds 50 diamonds, and deeper Circles pay more.',
          'Depths you reached before today are paid on your next visit to Nav (less the chests the old depth 10, 25 and 50 rewards already gave).',
          'Below your record, each of the next four depths says what its first clear pays.',
        ],
      },
    ],
  },
  {
    version: '1.99.0',
    date: '2026-11-19',
    headline: 'Nav goes deeper: spirits, banes, a weekly omen and rewards that reach the rest of the game.',
    sections: [
      {
        title: 'Nav',
        items: [
          'Spirits of Nav: your best adults outside the three slots walk beside every descent. Each aptitude point above 20 adds damage (Strength), health (Endurance), speed (Skill) or Souls (Fortune) - breeding past 50 has a reason again.',
          'Banes: when a guardian first stops you, its bane opens in the Workshop - Garlic wreath against the Vampire, Wormwood against the Pale Maiden and eight more. Each level takes 4% off that guardian’s rule, and the "why it stopped" box sells it.',
          'Each week one guardian is restless: its rule is half again as strong, and its depths pay double Souls.',
          'The Volkhv knows six new lines: more descents waiting, descents coming back sooner, more spirits - and from Circle 2 and 3 three that count everywhere: combat gold, combat XP and loot luck.',
          '"Deepest this week" starts over every Monday; the top three win an Ancient, Gold or Silver chest, and the first win a title.',
          'Four frames of Nav to buy with Souls - Roots of Nav, Bone Lantern, Veles’ Horns and the Crown of the Underworld - each behind a place in Nav.',
        ],
      },
    ],
  },
  {
    version: '1.98.1',
    date: '2026-11-19',
    sections: [
      {
        title: 'Nav',
        items: ["The guardians of Nav go by English names: the Vampire, the Two-Hearted Hag, the Nightmare, the Pale Maiden, the Dog-Headed Giant and the Spindle Hag."],
      },
    ],
  },
  {
    version: '1.98.0',
    date: '2026-11-19',
    headline: 'The Descent into Nav: an endless ladder below the World Tree, open once you have beaten Malakor.',
    sections: [
      {
        title: 'New: the Descent into Nav',
        items: [
          'One guardian a depth, thirty seconds each - how deep can you go? Guardians grow stronger every depth, so there is no bottom.',
          "Ten servants of Nav stand in turn, each with its own ability: the Vampire drinks your blood back, the Dog-Headed Giant shrugs off plain hits, the Spindle Hag's hex stops crits. One build will not beat them all.",
          'Veles, the Lord of Nav, guards every 25th depth - and pays triple Souls.',
          'Souls buy Workshop upgrades with no top level. They only count in Nav, so the rest of the game stays as it is.',
          "The Volkhv's research turns gold and time into lasting knowledge of the deep.",
          'Each character shows how deep it should get before you spend a descent, and every run is played back depth by depth.',
          'When a guardian stops you, the screen says which one and what would beat it.',
          "A board of the deepest players, four new titles - from Veles' Guest to Lord of the Underworld - and News when someone beats a Veles or opens a Circle.",
          'One descent comes back every 20 minutes, offline too, up to twelve - the menu shows a dot when they are all waiting. Depth 50 opens the next Circle.',
        ],
      },
      {
        title: 'Interface',
        items: ['On a phone the Chronicle level and its rewards sit in the header instead of floating over the screen.'],
      },
    ],
  },
  {
    version: '1.97.1',
    date: '2026-11-19',
    sections: [
      {
        title: 'Fixes',
        items: [
          'The daily reward window: amounts no longer spill out of their tiles on a phone.',
          'Very strong characters: a hit bigger than about two million no longer stops counting - every point lands, and the Combat estimates show again for the strongest heroes.',
          'Saved builds read clearly in the light theme.',
          'The "Do this next" hint no longer hides under the Chronicle badge on a computer.',
          "The World Boss's Sunday titles are readable in the light theme.",
          'A locked gathering spot names the boss that opens it.',
          'Monster and item pictures show initials instead of a broken image while the game reconnects.',
        ],
      },
      {
        title: 'Chat',
        items: ['News now announces drops from Ancient up. Relic drops no longer fill the channel.'],
      },
    ],
  },
  {
    version: '1.97.0',
    date: '2026-11-15',
    headline: 'A new Wardrobe: painted frames and threads.',
    sections: [
      {
        title: 'Wardrobe',
        items: [
          'All sixteen chest frames are now painted, each one different: oak, iron, rope, birch, bronze, silver, amber, river stone, knotwork, wyrm, frost, ember, sun, moon, storm and the world tree.',
          'A piece you already own no longer gives a copy. It unravels into threads instead (Common 1, Rare 3, Epic 10, Legendary 30).',
          'Unravel the spare copies you already have with one button.',
          "Threads buy any piece you are missing, or one of four frames sold only for threads: Mokosh's frames.",
          'Wardrobe chests drop from monsters a quarter as often, so a chest is worth opening again.',
        ],
      },
    ],
  },
  {
    version: '1.96.1',
    date: '2026-11-15',
    sections: [
      {
        title: 'Daily missions',
        items: [
          'Two free swaps a day for the changing missions.',
          'A daily mission that cannot be done - the world boss is gone for the week - can be replaced without using a swap.',
          'The missions window always shows the latest progress when you open it.',
          'On a phone, the Chronicle button now sits above the chat button instead of on top of it.',
        ],
      },
    ],
  },
  {
    version: '1.96.0',
    date: '2026-11-15',
    headline: "The Chronicle: Veles' season begins.",
    sections: [
      {
        title: 'The Chronicle',
        items: [
          "A free season pass with 50 levels. The first season, Veles' Chronicle, runs for 30 days.",
          'Daily missions fill it: finish all of them on 25 of the 30 days and you reach the end.',
          'Every level pays something: gold, dungeon tickets, diamonds or a chest. There are 300 diamonds in a season.',
          "Level 25 gives the Veles avatar, level 40 the Veles' Horns frame, and level 50 the Golden Aurochs pet (+12% gold).",
          'Past level 50, every 100 XP earns a bonus Gold loot chest.',
          'The round button in the bottom-left corner opens the Chronicle and your missions. The red number shows how much is ready to claim.',
        ],
      },
    ],
  },
  {
    version: '1.95.0',
    date: '2026-11-15',
    headline: 'Daily missions.',
    sections: [
      {
        title: 'Daily missions',
        items: [
          'Six missions every day: the dungeons, an expedition and the world boss, plus three that change daily - forge, breed, feast, trade, chat and more.',
          'You only get missions for things you have already unlocked, so every one of them can be done.',
          'The round button in the bottom-left corner opens them. The red number shows how many are ready to claim.',
          'Each finished mission pays 30 Chronicle XP, and finishing all of them adds 20 more. The XP is saved for the Chronicle pass, which is coming next.',
          "Don't like a mission? Swap one for free once a day.",
        ],
      },
    ],
  },
  {
    version: '1.94.0',
    date: '2026-11-15',
    headline: 'A daily reward worth coming back for.',
    sections: [
      {
        title: 'Daily reward',
        items: [
          'The daily reward now opens in its own window the first time you play each day, and you claim it with a button.',
          "Gold is paid in hours of your own income, so it is worth the same whether you are level 10 or level 100.",
          'The week has much more in it: dungeon tickets, a Gold loot chest, an Epic wardrobe chest, and on day 7 an Ancient chest with 100 diamonds.',
          'Missing a day no longer resets the week. You carry on from where you were.',
        ],
      },
    ],
  },
  {
    version: '1.93.0',
    date: '2026-11-15',
    headline: 'Bleed, burn and thorns show up in the fight.',
    sections: [
      {
        title: 'Combat',
        items: [
          "Lacerate's bleed is finally visible: each second of bleeding shows a small crimson number with a drop that sinks below the monster, and the fight log says how much it bled.",
          'A burning hit flickers with fire and turns orange, with a BURN label.',
          'Damage your thorns reflect back is shown in green with a THORNS label.',
        ],
      },
    ],
  },
  {
    version: '1.92.0',
    date: '2026-11-15',
    headline: 'World boss rewards rebalanced.',
    sections: [
      {
        title: 'World boss',
        items: [
          "The weekly damage milestones pay 45 diamonds instead of 60 - Svarog's forge pays the rest, so a week of duels still adds up to about the same.",
          'Gold, avatars, titles and the Black Serpent pet are unchanged.',
        ],
      },
    ],
  },
  {
    version: '1.91.0',
    date: '2026-11-15',
    headline: "Svarog's forge.",
    sections: [
      {
        title: 'World boss',
        items: [
          "Every right call in a duel - yours or anyone's - adds an ember to Svarog's forge. When it is full, his hammer falls on Chernobog and everyone who fed it gets 5 diamonds.",
          'The forge is on the World Boss screen, with your share; it starts cold every Monday.',
          'Below a quarter of his health, the first visit shows the Black Serpent rising.',
        ],
      },
    ],
  },
  {
    version: '1.90.0',
    date: '2026-11-15',
    headline: 'Chernobog, face to face: the world boss duel.',
    sections: [
      {
        title: 'World boss',
        items: [
          'The shield wheel is gone. Your strike is now a duel: your character fights Chernobog, and three times he winds up a named move - you call Guard, Strike or Evade. Three right calls land Svarog\'s Hammer, up to 2x.',
          'Your build changes the right answers (Might, Precision or Guard), and an omen of the day changes one more. The result card says which answer was right.',
          'Below a quarter of his health the Black Serpent brings moves of its own. Quick strike and free practice stay.',
        ],
      },
      {
        title: 'Gathering',
        items: [
          'Beating a region\'s boss now opens the next region\'s gathering too - no more fighting there on the wrong food first.',
        ],
      },
    ],
  },
  {
    version: '1.89.0',
    date: '2026-11-14',
    headline: 'Rare pets.',
    sections: [
      {
        title: 'Pets',
        items: [
          'Every monster pet now has a rare variant: twice the bonus (+16% instead of +8%), found on any kill at 1 in 200,000 - half as often as the ordinary pet, in a roll of its own.',
          'A rare pet glows blue and wears its name in the rare colour, on the Character screen, in the pet picker and when it finds you. A rare one you already own pays diamonds like any duplicate.',
        ],
      },
    ],
  },
  {
    version: '1.88.0',
    date: '2026-11-14',
    headline: 'The skill tree grows: a lane for every kind of fight.',
    sections: [
      {
        title: 'Skill tree',
        items: [
          'Every column has three new rows - its lane. Fortune farms gold and experience, Might breaks region bosses, Precision wins long fights and the world boss, Guard holds the dungeon.',
          'New mechanics: Momentum (you swing faster with every kill in a row), Sunder (each hit strips the monster\'s armour), Lacerate (a crit bleeds) and Giant\'s Bane (more damage to region bosses).',
          'Eight new keystones, two at the top of each column. Most are trades - Midas pays more gold for a little damage, Colossus hits harder with less health - and you still hold only one keystone at a time.',
          'The whole tree costs far more points than anyone has, so a build is a choice. Everyone has a free respec to try it.',
          'Might hits a little harder: Edge and Heavy Hand were raised.',
        ],
      },
    ],
  },
  {
    version: '1.87.0',
    date: '2026-11-14',
    sections: [
      {
        title: 'World boss',
        items: [
          'From the encounter that starts on Monday 16 November, your skill tree counts against the world boss: a strike is your attack times what your tree adds to your damage against a boss - crit, attack speed and your keystone included. Until now every build struck almost the same.',
          'The boss\'s health is still set by Monday and Tuesday\'s strikes, so he stays sized to the people fighting him.',
        ],
      },
    ],
  },
  {
    version: '1.86.0',
    date: '2026-11-14',
    headline: 'A build for every fight.',
    sections: [
      {
        title: 'Builds',
        items: [
          'Switching between your saved builds is now free - no respec, no gold.',
          'Bind a build to the world boss or the dungeon: that fight uses the build\'s skill tree, while your current tree keeps farming. Find it under Builds on the Character screen.',
          'Each saved build shows its keystone, and warns you when it costs more skill points than you have now.',
        ],
      },
    ],
  },
  {
    version: '1.85.0',
    date: '2026-11-14',
    headline: 'One keystone at a time - pick what your build is about.',
    sections: [
      {
        title: 'Skill tree',
        items: [
          'You can now hold only one keystone at a time. It is the heart of your build: Ruin, Perfect Sequence, Golden Fleece or Living Fortress. A respec changes it.',
          'If you held more than one, all of them have been refunded, and your free respec is back - choose the one you want.',
          'This is the first step of a bigger skill tree, with builds made for farming, bosses, the world boss and dungeons.',
        ],
      },
    ],
  },
  {
    version: '1.84.0',
    date: '2026-11-14',
    sections: [
      {
        title: 'Gold',
        items: [
          'Loot chests and expedition provisions are now priced by the gold you earn yourself - fighting, salvage and the Town Hall - over the last week. Gold from chests, the Gold dungeon, mail and the market no longer makes the next chest bigger, so chests stop snowballing. Provisions get a little cheaper.',
        ],
      },
    ],
  },
  {
    version: '1.83.0',
    date: '2026-11-14',
    sections: [
      {
        title: 'Expeditions',
        items: [
          'The Expeditions screen remembers the trip length you picked and whether provisions were on, so the next visit starts where you left it.',
        ],
      },
    ],
  },
  {
    version: '1.82.0',
    date: '2026-11-14',
    headline: 'One tap to claim and send your expeditions again.',
    sections: [
      {
        title: 'Expeditions',
        items: [
          'When a party is back, one button claims every chest and sends your strongest free ancestors out again for the length you picked - provisioned too, if you turned provisions on.',
          'A party away now shows the time it comes back, not only how long is left.',
        ],
      },
    ],
  },
  {
    version: '1.81.0',
    date: '2026-11-13',
    headline: 'Sparks over the battlefield and the forge.',
    sections: [
      {
        title: 'Look',
        items: [
          'A few embers drift up behind the windows in Combat and the Make screens. They switch off with your system setting for reduced motion, and on the light scheme.',
          'The gold ledger on Progress names every kind of spending and income - respecs, refines, expeditions, loot chests and the Gold dungeon showed raw names before.',
        ],
      },
    ],
  },
  {
    version: '1.80.0',
    date: '2026-11-13',
    headline: 'The Delve goes underground for real.',
    sections: [
      {
        title: 'Look',
        items: [
          'The Delve is a torch-lit cavern now, not a brick wall, and section headings carry their section colour.',
        ],
      },
    ],
  },
  {
    version: '1.79.0',
    date: '2026-11-13',
    headline: 'Provision your expeditions for a better haul.',
    sections: [
      {
        title: 'Expeditions',
        items: [
          'Before sending a party you can provision it with gold. It costs half the trip in hours of your own income and adds 25 points to the chance of the better chest - a 4-hour trip can now bring back Silver.',
        ],
      },
    ],
  },
  {
    version: '1.78.0',
    date: '2026-11-13',
    headline: 'Six more screens get a painting, and the windows take colour.',
    sections: [
      {
        title: 'Look',
        items: [
          'Crafting, the Forge, the Market, the Guild, Progress and the Wiki open with a painted banner of their own.',
          'Windows are dyed a little with the colour of their part of the game - green in Gathering, blue in the Forge, violet for the hero - instead of all being brown.',
        ],
      },
    ],
  },
  {
    version: '1.77.0',
    date: '2026-11-13',
    headline: 'Every part of the game has its own place now.',
    sections: [
      {
        title: 'Look',
        items: [
          'The brick wall behind every screen is gone. Each part of the game paints its own scene behind the windows: a blood-moon field for Combat, a misty river wood for Gathering, the hero chamber, the village forge, the longhouse and a valley at dusk for Home.',
          'Windows are slightly see-through so the scene shows behind them, and each one has an embroidered hem in its section colour along the top.',
          'A woven band of folk diamonds under the top bar takes the colour of the part of the game you are in.',
        ],
      },
    ],
  },
  {
    version: '1.76.0',
    date: '2026-11-13',
    headline: 'Buy more expedition slots with gold.',
    sections: [
      {
        title: 'Expeditions',
        items: [
          'Two more expedition slots can be bought with gold on the Expeditions tab. The price follows what you earn: the first costs about a day of your own income, the second about three days.',
        ],
      },
    ],
  },
  {
    version: '1.75.0',
    date: '2026-11-13',
    headline: 'New painted banners for Bloodline, Rebirth and the Village.',
    sections: [
      {
        title: 'Look',
        items: [
          'New painted banners open Breeding (a cradle by the hearth), the Hall of Ancestors, Expeditions (the high roads), Rebirth (the phoenix at the world tree) and the Village.',
          'The Wiki explains the Rebirth Trials, the Ancestral Boons, expeditions, the leaderboards and the marks that keep your best blood.',
        ],
      },
    ],
  },
  {
    version: '1.74.0',
    date: '2026-11-13',
    headline: 'Every slot now plays with its own bloodline.',
    sections: [
      {
        title: 'Bloodline',
        items: [
          'A character in your second or third slot used to fight and gather with the aptitudes, traits and epic mark of the character in slot 1. Each one now uses its own - so a bred gatherer in slot 2 gathers with its own Skill, and the Stats tab shows its real numbers.',
          'In the breeding lab, an ancestor away on an expedition now says so instead of "resting".',
        ],
      },
    ],
  },
  {
    version: '1.73.0',
    date: '2026-11-13',
    headline: 'The Dungeon tells you how your next stage would go.',
    sections: [
      {
        title: 'Dungeon',
        items: [
          'Each gate now shows a forecast for your next stage: whether your party would win it, how much health the boss would keep, or which wave you would fall in - worked out as if you never dodged, so a run with clean dodges and blessings does better.',
        ],
      },
    ],
  },
  {
    version: '1.72.0',
    date: '2026-11-13',
    headline: 'Expedition titles, and Your road points at waiting chests.',
    sections: [
      {
        title: 'Expeditions',
        items: [
          'Titles for expeditions claimed: Pathfinder at 10, Far-Strider at 50, Lord of Long Roads at 100. The Expeditions tab counts yours.',
          'Your road on the Home screen now starts with your expeditions - how many are away, and when one is back with a chest to claim.',
        ],
      },
      {
        title: 'Fixes',
        items: ['On a wide screen the Chest list no longer cuts long affix lines off without a "...".'],
      },
    ],
  },
  {
    version: '1.71.0',
    date: '2026-11-13',
    headline: 'Expeditions: your benched ancestors bring back loot chests.',
    sections: [
      {
        title: 'Bloodline',
        items: [
          'New tab, Expeditions. Send a grown ancestor from the bench away for 4, 8 or 12 hours; they come back with a loot chest of your highest region. Longer trips and better aptitudes roll better chests - a 12-hour trip brings a Silver chest, or a Gold one.',
          'Two expedition slots, three from Breeding Grounds level 8. An ancestor who is away cannot be fielded or bred until they return.',
        ],
      },
      {
        title: 'Boss Ascension',
        items: [
          'The Ascension panel and the Wiki now say what it really pays: a loot chest for every new step, and +2% damage against that region for good at step 10. It used to say cosmetics only.',
        ],
      },
    ],
  },
  {
    version: '1.70.0',
    date: '2026-11-13',
    headline: 'Aptitude milestones: 30, 40 and 50 points each unlock a second bonus.',
    sections: [
      {
        title: 'Bloodline',
        items: [
          'Strength - Keen Edge: +0.10x / +0.20x / +0.30x crit damage at 30 / 40 / 50.',
          'Skill - Deft Hands: +5% / +10% / +15% gathering yield.',
          'Endurance - Stout Frame: +3% / +6% / +10% block.',
          'Fortune - Lucky Purse: +5% / +10% / +15% gold from kills.',
          'The Bloodline panel shows each step and lights the ones your playing character has reached. The climb past 35 is worth it now.',
        ],
      },
    ],
  },
  {
    version: '1.69.0',
    date: '2026-11-13',
    headline: 'Keep a better child the moment it is born.',
    sections: [
      {
        title: 'Bloodline',
        items: [
          'When a child is born better than an ancestor you marked to keep, the birth banner offers to keep the child in their place - one tap.',
          'The Hall of Ancestors warning about better blood being lost has a Swap the marks button that fixes it in one tap.',
        ],
      },
    ],
  },
  {
    version: '1.68.0',
    date: '2026-11-13',
    headline: 'Buy Ancestral Boons several ranks at once, and a warning before better blood is lost.',
    sections: [
      {
        title: 'Bloodline and Rebirth',
        items: [
          'The Hall of Ancestors warns you when an ancestor better than one you marked to keep would be lost at your next rebirth, and names who to unmark and who to mark.',
          'Ancestral Boons can be bought several ranks at once: a second button buys as many ranks as your shards cover, in one go.',
        ],
      },
    ],
  },
  {
    version: '1.67.0',
    date: '2026-11-13',
    headline: 'A quicker breeding lab and a shorter Rebirth screen.',
    sections: [
      {
        title: 'Bloodline and Rebirth',
        items: [
          'The breeding lab opens with your strongest free adult already chosen as the hero, so Best matches is there straight away.',
          'The road on the Rebirth screen shows your next four steps and the last one instead of every card. A button opens the whole road.',
          'The Rebirth screen now warns you when your strongest ancestor would be lost because weaker ones are marked to keep, and says so again before you confirm.',
        ],
      },
    ],
  },
  {
    version: '1.66.0',
    date: '2026-11-13',
    headline: 'The Stats tab lists your lifetime bonuses.',
    sections: [
      {
        title: 'Character',
        items: [
          'The Stats tab has a new part, Lifetime bonuses: each Ancestral Boon with its rank, the Rebirth Trials you have finished and what each one pays, and the rule of the trial you are under this life.',
        ],
      },
    ],
  },
  {
    version: '1.65.0',
    date: '2026-11-13',
    headline: 'Best blood this week: a weekly race for breeders.',
    sections: [
      {
        title: 'Leaderboards',
        items: [
          'New tab, Best blood this week: the best child of each bloodline, born since Monday, ranked by its four aptitudes added up, then by its weakest one. It starts again every Monday and pays nothing - it is for bragging rights.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'A child you put into a slot now grows up an hour after birth even while it stands idle, and its stats change the moment it does, without signing in again.',
          'Your road on the Home screen now shows your real Dungeon stages for each gate and your waiting tickets. It used to show 0.',
        ],
      },
    ],
  },
  {
    version: '1.64.0',
    date: '2026-11-13',
    headline: 'Your road: every long goal on one card.',
    sections: [
      {
        title: 'Home',
        items: [
          'From level 40 (or after your first rebirth) the Home screen shows Your road: the Dungeon, the Delve, the Book of Deeds, your bloodline, the Rebirth Trials and the Ancestral Boons, each with how far you are and a button that takes you there.',
        ],
      },
    ],
  },
  {
    version: '1.63.0',
    date: '2026-11-13',
    headline: 'The Hall of Ancestors tells you when your best blood is sitting on the bench.',
    sections: [
      {
        title: 'Hall of Ancestors',
        items: [
          'Aptitudes only count on the character who plays. When a grown ancestor clearly out-bloods whoever stands in slot 1, the Hall now says so and takes you to them in one tap.',
          'The aptitude columns read St, Sk, En and Fo, so Strength and Skill no longer share a letter.',
          'A child on the roster now says "Growing up" - children grow up on their own.',
        ],
      },
    ],
  },
  {
    version: '1.62.0',
    date: '2026-11-13',
    headline: 'A new leaderboard: Fastest lives.',
    sections: [
      {
        title: 'Leaderboards',
        items: [
          'New tab, Fastest lives: who got from one rebirth to the next at level 50 the fastest, and the fastest to level 100 beside it. Glory only.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'The Bloodline steps and the Rebirth page no longer tell you to field children to raise them, or that rebirth stops at twenty.',
        ],
      },
    ],
  },
  {
    version: '1.61.0',
    date: '2026-11-13',
    headline: 'Rebirth Trials: take on a harder life for a reward that lasts.',
    sections: [
      {
        title: 'Rebirth Trials',
        items: [
          'When you are reborn you can take a trial for the next life: Want (kills pay half the gold), the Slow Hand (40% less combat XP), Frailty (25% less health) or Iron (no gear kept in the Vault).',
          'Reach the rebirth level under the trial and be reborn to finish it. Each pays once, for good: +5% gold, +5% XP, +5% health or +2% damage, and its own title.',
          'The Rebirth screen shows every trial, the one your life is under, and the ones you have finished.',
        ],
      },
      {
        title: 'Life records',
        items: [
          'The Rebirth screen now times each life and keeps your fastest life to a rebirth at level 50 and at level 100. The clock starts at your next rebirth.',
        ],
      },
    ],
  },
  {
    version: '1.60.0',
    date: '2026-11-13',
    headline: 'Breeding and rebirth, rebuilt: any two races can marry, a chosen aptitude always grows, and rebirth never ends.',
    sections: [
      {
        title: 'Breeding',
        items: [
          'Any two races can now have a child together. You pick which of the two races the child is born as; its aptitudes and traits carry over either way.',
          'An aptitude you breed for always grows: +1 a generation, or +2 while it is far below your bloodline ceiling, and it never drops. Reaching 50 in all four is now a real goal instead of a lottery.',
          'You can breed for one aptitude from Breeding Grounds level 1, two from level 4 and three from level 7.',
          'Children grow up on their own within an hour of birth, online or away. No more giving up a working slot to raise them.',
          'New: Best matches. Pick a hero and the game lists the five partners who would give the best child, and which aptitudes to breed for. One tap picks both.',
        ],
      },
      {
        title: 'Rebirth',
        items: [
          'There is no last rebirth any more. The bloodline ceiling still tops out at 50 after twenty rebirths.',
          'Every rebirth pays Legacy Shards by the level your life reached: half its square, so a life ended at level 90 pays 4,050.',
          'New: the Ancestral Boons on the Rebirth screen. Spend shards on +XP, +gold and +damage that last through every rebirth.',
          'Titles at 20, 30 and 50 rebirths: Keeper of the Blood, The Undying and Wheel of Ages.',
        ],
      },
      {
        title: 'Book of Deeds',
        items: [
          'A sixth chapter, The Long Blood, opens after the Ledger of Legends: aptitudes at 30, 40 and 50 in all four, every race at 30, a tenth generation and twenty rebirths. It pays a Seal.',
        ],
      },
    ],
  },
  {
    version: '1.59.0',
    date: '2026-11-09',
    headline: 'Rebirth now opens at level 50.',
    sections: [
      {
        title: 'Rebirth',
        items: [
          'A rebirth can now be taken only at level 50 or above. Below that you can still read the terms, but the confirm button stays shut.',
          'The Vault can also show only the gear from one region, and every piece in it says which region it comes from.',
        ],
      },
    ],
  },
  {
    version: '1.58.0',
    date: '2026-11-09',
    headline: 'Saved builds, full health for big characters, and a Vault you can sort.',
    sections: [
      {
        title: 'Builds',
        items: [
          'Save up to three builds of your attributes and War skill tree in the new Builds panel on the Character screen, and switch between them with one tap.',
          'Switching uses your free respec when you have one, and gold otherwise. A build that no longer fits your points is refused before anything is spent.',
        ],
      },
      {
        title: 'Rebirth',
        items: [
          'The Vault can now show only one kind of gear - weapons, helmets, chests, boots and so on - and only one rarity, so you no longer scroll through everything to find what to keep.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Health above 2,147,483 now counts in full. Characters with more health than that were fighting, eating and respawning with a bar stopped at 2.15 million.',
        ],
      },
    ],
  },
  {
    version: '1.57.0',
    date: '2026-11-07',
    headline: 'Loot chests worth opening, and a Warehouse that keeps what your village makes.',
    sections: [
      {
        title: 'Loot chests',
        items: [
          'Every Silver, Gold and Ancient chest now holds a piece of equipment, and a Bronze chest holds one half the time.',
          'Chest equipment is much rarer than before: Bronze starts at Epic, Silver at Legendary, Gold at Mythic and Ancient at Relic, and every chest can hold a Godly or Transcendent piece.',
          'The piece comes from the highest region you have reached, and the chest screen lists the exact chance of every rarity.',
        ],
      },
      {
        title: 'Village',
        items: [
          'The Warehouse is now a store for what the Lumberjack and the Mine make while you are away: 1,000 of each material per level, moved into your chest when you return. What your chest already holds no longer counts against it.',
          'While you play, the Lumberjack and the Mine send everything straight to your chest.',
          'Each Warehouse level also makes the Lumberjack and the Mine produce 5% more.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Gathered materials, loot and purchases are no longer lost or doubled when many things happen at once, and a busy server now says so instead of failing.',
          'Loot and materials earned in the last seconds before a server update are no longer lost.',
        ],
      },
    ],
  },
  {
    version: '1.56.2',
    date: '2026-11-03',
    headline: 'A tidier guild list on phones.',
    sections: [
      {
        title: 'Fixes',
        items: [
          'Guild members show their rank as a coloured tag, and the buttons sit on their own line under the name instead of squeezing it.',
          'The tab rows in the app no longer show a scrollbar, and the Community tabs fit on a phone.',
        ],
      },
    ],
  },
  {
    version: '1.56.1',
    date: '2026-11-03',
    headline: 'Cleaner artwork.',
    sections: [
      {
        title: 'Art',
        items: [
          'Monster and item pictures are cropped properly: they fill their icons and sit in the middle instead of floating small to one side.',
          'The faint sparkle in the corner of many pictures and the stray specks around them are gone.',
        ],
      },
    ],
  },
  {
    version: '1.56.0',
    date: '2026-11-03',
    headline: 'Affinities: the skill tree now strengthens the affixes on your gear.',
    sections: [
      {
        title: 'Skill tree',
        items: [
          "Every War column has a new Affinity rune: Tempered Steel (Might), Honed Edge (Precision), Warded Plate (Guard) and Fortune's Favour (Fortune). The Hearth Workshop has Toolwright for your tools. Each makes the affixes of its family on your gear 3%, 6% or 10% stronger.",
          "Only the affixes grow, never an item's own attack or armour.",
          'Rune names no longer get cut off.',
        ],
      },
      {
        title: 'Gear',
        items: [
          'Every affix shows its family (Power, Precision, Guard, Fortune or Craft) in its tree colour. When your tree boosts it, you see the value it really fights with.',
          'The Forge lists each affix once, says the Forge level limit once instead of on every item, and fits your worn gear on one phone screen.',
        ],
      },
      {
        title: 'Interface',
        items: [
          'The "Do this next" hint folds into a small pill in the corner instead of sitting over the middle of the screen.',
        ],
      },
    ],
  },
  {
    version: '1.55.0',
    date: '2026-11-03',
    headline: 'A clearer Forge, guild ranks, and fairer reroll prices.',
    sections: [
      {
        title: 'Forge',
        items: [
          'The Forge has two tabs, Affixes and Fusion, instead of two long columns side by side.',
          'Your worn gear is listed by character, so rerolling a second or third character no longer means searching your whole chest.',
          'Every affix has its own Reroll and Refine buttons, apart from each other and each with its price.',
          'A reroll now costs more on rarer items: the region price is multiplied by the item rarity, from x1 for Normal up to x50 for Relic and above. Refine still costs a quarter of a reroll.',
        ],
      },
      {
        title: 'Guilds',
        items: [
          'Guilds have four ranks: Chieftain, Elder (up to two), Warden (up to five) and Member. The Wiki explains who can do what.',
          'The Chieftain can hand the guild to another member. If the Chieftain does not log in for 14 days, the guild passes to the highest rank still playing.',
          'A guild that had nobody leading it gets a Chieftain.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'With three potions running, the countdowns no longer run off a phone screen.',
        ],
      },
    ],
  },
  {
    version: '1.54.1',
    date: '2026-11-03',
    headline: 'The welcome-back summary counts XP correctly again.',
    sections: [
      {
        title: 'Fixes',
        items: [
          'If your characters gained a level while you were away, the welcome-back summary could show +0 XP, or even say you earned nothing. It now shows all the XP you earned, including the levels it paid for.',
        ],
      },
    ],
  },
  {
    version: '1.54.0',
    date: '2026-11-02',
    headline: "Malakor's ascension climbs more steeply, and a few rare stuck states are gone.",
    sections: [
      {
        title: 'Ascension',
        items: [
          "Malakor's ascension steps were re-measured against today's characters, who had outgrown the old ladder. Each step now hits harder than before, so the top of the ladder is a real goal again.",
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Claiming mail at a busy moment could leave it stuck as pending forever. It now retries and never stays stuck.',
          'The chest says why an action was refused instead of failing silently, and busy moments ask you to try again instead of reporting an item missing.',
        ],
      },
    ],
  },
  {
    version: '1.53.0',
    date: '2026-11-02',
    headline: 'The chest can now clear Legendary and Mythic gear in bulk.',
    sections: [
      {
        title: 'Chest',
        items: [
          'Bulk sell and the auto-sell rules now reach up to Mythic, not just Epic. Once your gear outgrows a region, its Legendary and Mythic pieces no longer have to be sold one by one.',
          'Relic and above are still never sold in bulk. Worn pieces are always skipped, and so is anything you lock - lock a piece to keep it out of every sweep.',
        ],
      },
    ],
  },
  {
    version: '1.52.1',
    date: '2026-11-01',
    headline: 'A new character starts with forty fish instead of ten.',
    sections: [
      {
        title: 'Getting started',
        items: [
          'The starter fish in the chest went from ten to forty. Ten won a new character one or two fights; forty carry it through its first level before it has to go fishing.',
        ],
      },
    ],
  },
  {
    version: '1.52.0',
    date: '2026-11-01',
    headline: 'The dungeons have their own sounds, and stage 15 of each gate pays a title.',
    sections: [
      {
        title: 'Dungeons',
        items: [
          "Every run now sounds like a dungeon: the gate grinding open, a horn for each wave, a voice for each boss - Koschei's laugh, Zmey's three roars, Baba Yaga's cackle - a warning when a big blow winds up, a whoosh for each swipe, and its own sound for a dodge, a blow that lands, a blessing, a win and a loss.",
          `Win stage 15 of a gate for the first time and you earn its title: "Deathless" from Koschei's Tower, "Dragonbane" from Zmey's Hoard, "Witch-bane" from Baba Yaga's Hut. Wear it from the title picker in The Delve.`,
        ],
      },
    ],
  },
  {
    version: '1.51.2',
    date: '2026-11-01',
    sections: [
      {
        title: 'Dungeons',
        items: [
          "A red dot on Dungeon in the menu tells you when a gate is full of tickets. A full gate cannot hold the next day's tickets, so spend one before midnight UTC.",
          'A menu group now shows the dot of anything inside it, so you see it without opening the menu.',
          'A champion without full gear now stays home from the dungeon unless you send them. Bosses hit them through no armour, so they made the party weaker than going alone. One tap still sends them.',
        ],
      },
    ],
  },
  {
    version: '1.51.1',
    date: '2026-11-01',
    sections: [
      {
        title: 'Dungeons',
        items: [
          "Every gate's tickets have their own picture: Koschei's sealed scroll, Zmey's bronze token and Baba Yaga's smith key. They show on the gate, on the Enter and Sweep buttons, and when a chest gives you a ticket.",
        ],
      },
    ],
  },
  {
    version: '1.51.0',
    date: '2026-11-01',
    headline: 'Inheritance milestones: levels 5 and 10 of every bonus now add an extra effect.',
    sections: [
      {
        title: 'Inheritance milestones',
        items: [
          'Damage: +5% critical chance at level 5, +25% critical damage at level 10.',
          'Max health: food heals 15% more at level 5, +10% armour at level 10.',
          "Experience: +5% XP while away at level 5, +25% XP from Koschei's gate at level 10.",
          "Gold: +25% gold from Zmey's gate at level 5, +20 Delve diamonds a week at level 10.",
          'Gathering yield: +10% gathering speed at level 5, rare finds twice as likely at level 10.',
          'Loot luck: +5% chance a drop is one rarity higher at level 5, a 10% chance a loot chest opens one tier higher at level 10.',
          'If you already own those levels, the effects are active now. The Inheritance screen shows which ones you have.',
        ],
      },
      {
        title: 'Thorns',
        items: [
          'Thorns can roll on chest armour again, at 1-4% (it reflects part of every hit you take). Thorns you already have are unchanged.',
          'The region 2 and 3 bosses hit about half a percent softer on their first clear, to make room for it.',
        ],
      },
    ],
  },
  {
    version: '1.50.0',
    date: '2026-10-31',
    headline: 'The Dungeons open: three gates, a fight you can see, and dodges that build your run.',
    sections: [
      {
        title: 'Three gates',
        items: [
          "Koschei's Tower pays experience, Zmey's Hoard pays gold, and Baba Yaga's Hut pays a piece of gear and a loot chest. Fifteen stages each, and every stage pays diamonds the first time you clear it.",
          'Each boss fights in his own way - Koschei rises again, Zmey has three heads, Baba Yaga hexes your blows - and every stage shows his abilities with their numbers.',
          'Two tickets a day for each gate, up to four. Loot chests can hold an extra ticket (up to eight). A stage you have beaten can be swept for its reward without the fight.',
          'The gates open once you have beaten the region 2 boss.',
        ],
      },
      {
        title: 'Dodge and build',
        items: [
          'The enemy winds up a few times a run: swipe (or press WASD or the arrow keys) in the direction shown, one after another, before the time runs out.',
          'A clean dodge lets you pick one of two blessings for the rest of the run; a miss lands a heavy blow and a curse.',
          'Blessings belong to four schools - Berserk, Guardian, Blood and Storm. Two of one school unlock its set bonus, three a stronger one. Risky cards are strong, with a price.',
          'Beat stage 6 of a gate and a second hero from your roster can fight beside you; stage 11 opens the third. Their own gear counts, so dress them.',
        ],
      },
    ],
  },
  {
    version: '1.49.1',
    date: '2026-10-31',
    sections: [
      {
        title: 'Dungeon',
        items: [
          'The Equipment Dungeon is closed again while it is rebuilt to look the way it should. Tickets, first-clear rewards and everything you won stay yours.',
        ],
      },
    ],
  },
  {
    version: '1.49.0',
    date: '2026-10-31',
    headline: 'The Equipment Dungeon opens.',
    sections: [
      {
        title: 'Dungeon',
        items: [
          'A new screen under Play: the Equipment Dungeon. Five waves and Baba Yaga, with your health carried from fight to fight and at most five meals from the larder.',
          "Fifteen stages in three bands - the regions, the Ascension, and beyond anything else in the game. Each stage shows Baba Yaga's abilities with their numbers, so you can see what beat you.",
          'Win and she drops a piece of gear (Rare, Epic or Legendary or better by band) and a loot chest; every stage also pays diamonds the first time you clear it.',
          'Two tickets a day, up to four. It opens once you have beaten the region 2 boss.',
        ],
      },
    ],
  },
  {
    version: '1.48.0',
    date: '2026-10-31',
    headline: 'One Book of goals, and diamonds that go further.',
    sections: [
      {
        title: 'Book of Deeds',
        items: [
          'The quest line is now the first chapter of the Book of Deeds, "Getting started" - claim its rewards there or on Home.',
          'The Book opens with "Closest to done": the goals you are nearest to finishing, across every chapter and achievement.',
          'A new achievement, Alchemist, counts the potions you drink.',
        ],
      },
      {
        title: 'Diamonds',
        items: [
          'Achievements pay 5, 15, 40 or 100 diamonds a tier. The big ones are split into more steps, so you are paid along the way. Tiers you already reached stay paid.',
          'The Delve pays up to 80 diamonds a week, up from 60.',
          "Inheritance has ten levels of +4% instead of twenty of +2%, and costs far less: a whole bonus is about 3,300 diamonds instead of 19,800. Your levels were converted, rounded up - nobody's bonus went down.",
        ],
      },
    ],
  },
  {
    version: '1.47.0',
    date: '2026-10-31',
    headline: 'Herbs and potions.',
    sections: [
      {
        title: 'Herbalism',
        items: [
          'Herbalism is back on the Gathering screen: every region has a common herb and a rare one. Herbs are picked by hand, with no tool - your Herbalism mastery is what makes you faster.',
          'Green Thumb on the Hearth tree works again.',
          'Loot chests now carry herbs of their region too.',
        ],
      },
      {
        title: 'Potions',
        items: [
          "Brew sixteen potions at Alchemy on the Crafting screen: Elixir of the Hunt, Draught of Fortune, Goldmoss Tonic, Ironbark Brew, Swiftroot Tea, Boss-bane Philtre, Gatherer's Draught and Kupala Night, each in a normal and a strong version. Every recipe says what the potion does and for how long.",
          'Put potions on a shelf on the Auto-Eat screen and drink them there. One potion runs in each of three slots - rewards, combat and gathering - and it works offline exactly as online.',
          'Turn on auto-drink and the next potion on the shelf is drunk the moment the last one runs out, also while you are away.',
          'Running potions and their time left show under the header. Tap them to open the shelves.',
          'A new quest line step teaches the whole thing: pick, brew, shelve, drink.',
        ],
      },
    ],
  },
  {
    version: '1.46.0',
    date: '2026-10-31',
    headline: 'Quieter, clearer sounds.',
    sections: [
      {
        title: 'Sound',
        items: [
          "Coming back after a long time no longer plays every sound at once. A burst of drops makes one sound, for the best thing in it, and the big sounds wait their turn.",
          'Rare drops have new sounds in three steps: Rare to Epic, Legendary to Mythic, and Relic and better. The old sound got higher and shriller with every tier.',
          'New sounds for opening a loot chest, finding a pet, the Forge, a child being born and a building being finished.',
        ],
      },
      {
        title: 'Chests',
        items: [
          'The cosmetic chest fits the screen on phones and stands in the middle.',
          'What a loot chest gives you is in colour: gold, diamonds, rare materials and the piece in its rarity.',
        ],
      },
      {
        title: 'Chat',
        items: ['News announces drops from Relic up. Mythic drops no longer fill the channel.'],
      },
    ],
  },
  {
    version: '1.45.0',
    date: '2026-10-30',
    headline: 'Ascension rebuilt.',
    sections: [
      {
        title: 'Ascension',
        items: [
          'Ascension starts over with a new ladder. From step 4 a monster hits a third harder once it drops below 30% health. From step 7 it also raises a short ward each time it loses a quarter of its health.',
          'Clearing step 10 of a region gives you 2% more strength against that region for good.',
          'Every step you clear drops a loot chest, and the chests get better from step 4, from step 7 and at step 10.',
          'Every step you had already cleared has been paid out as a loot chest. A letter in your mail explains it. Your titles and frames stay.',
        ],
      },
      {
        title: 'Gear and crafting',
        items: [
          'New gloves can roll Crushing Blow.',
          'A recipe made with a rare material now crafts a piece one quality higher, with one extra affix.',
          "Swift boss challenges in regions 3, 4 and 5 now allow 210, 232 and 301 seconds.",
        ],
      },
      {
        title: 'Chests',
        items: [
          'Cosmetic chests now open the same way as loot chests.',
          'The light behind an opening chest is centred on it and glows in the colour of its rarity.',
          'A chest from a boss or from Ascension holds loot from its own region. A chest from the Deep holds loot from the highest region.',
        ],
      },
      {
        title: 'Hearth',
        items: [
          'Every Hearth skill has its own icon.',
          'Green Thumb is locked until herbs arrive in the game, so no points are spent on it for nothing.',
          'Bloodline Memory now describes what it actually does.',
        ],
      },
    ],
  },
  {
    version: '1.44.0',
    date: '2026-10-30',
    sections: [
      {
        title: 'Forge',
        items: [
          "New: Refine. It keeps an affix and its rarity and rerolls only the number, up to 20% up or down, for a quarter of a reroll's price.",
          'Loot chests open in front of a shaft of light with dust drifting through it.',
        ],
      },
    ],
  },
  {
    version: '1.43.0',
    date: '2026-10-30',
    headline: 'Loot chests.',
    sections: [
      {
        title: 'Loot chests',
        items: [
          'Bronze, Silver, Gold and Ancient chests hold materials, gold, sometimes equipment and, in the better ones, diamonds.',
          'Earn them by reaching a new deepest floor of the Deep each week from floor 10, and by beating a region boss for the first time.',
          'Open them from the Chest screen, one at a time or five at once. Every chest shows its odds.',
          'Gold from a chest grows with your own income, so a chest stays worth opening at any level.',
        ],
      },
    ],
  },
  {
    version: '1.42.0',
    date: '2026-10-30',
    sections: [
      {
        title: 'Gear',
        items: [
          'New rings can roll World Boss Damage, Loot Luck and Gold Find. New amulets can roll Loot Luck and Gold Find.',
          "New weapons roll Damage once instead of under three names that all did the same thing. Your old weapons keep what they have.",
          'Swift boss challenges in regions 3 and 4 now allow 205 and 225 seconds.',
        ],
      },
    ],
  },
  {
    version: '1.41.0',
    date: '2026-10-30',
    headline: 'The skill tree has a second half: the Hearth.',
    sections: [
      {
        title: 'The Hearth',
        items: [
          'Switch the Skill Tree between War and Hearth with the tabs at the top.',
          'Hearth is paid with craft points. You get one for every 10 levels of Woodcutting, Mining, Fishing and Herbalism added together.',
          'Its four columns make gathering faster and richer, crafting quicker and thriftier, Workshop commissions cheaper, and breeding and Great Works go further.',
          'Your Hearth stays when you are reborn. Resetting it costs gold and never touches your War skills.',
        ],
      },
    ],
  },
  {
    version: '1.40.0',
    date: '2026-10-30',
    sections: [
      {
        title: 'The Deep',
        items: [
          'Each floor of the Deep now costs less than the last one did: the toll grows by 25% a floor instead of 35%.',
          'The Deep pays its own diamonds: 2 for every floor from 10 to 19 you reach for the first time each week, up to 20 a week.',
          "These diamonds are extra. They do not count against the Delve's weekly 60.",
        ],
      },
    ],
  },
  {
    version: '1.39.1',
    date: '2026-10-30',
    sections: [
      {
        title: 'Skill Tree',
        items: [
          'Ruin hits harder (every 8th hit lands for x1.7) and costs less speed (attack speed counts 85%). Fast builds no longer lose kills by taking it.',
          'Riposte, Counterstroke, Piercing Crit and Know Your Prey are a little smaller, which keeps the whole tree as strong as before.',
          'On a phone, the runes in each row sit in the middle of their branch.',
        ],
      },
    ],
  },
  {
    version: '1.39.0',
    date: '2026-10-30',
    headline: 'A new skill tree. Every point you spent has been given back.',
    sections: [
      {
        title: 'Skill Tree',
        items: [
          'The skill tree is new: four columns (Fortune, Might, Precision and Guard) of five rows each. A row opens once its column holds enough points.',
          'Some rows are a fork, where you take one side. Three bridges join neighbouring columns and count for both.',
          'New effects to build around: Crushing Blow, Echo, Riposte, Ruin, Perfect Sequence, Living Fortress, Know Your Prey and more. Watch for their callouts in a fight.',
          'Every point you had spent on the old tree is back to spend, and your free respec is ready again.',
          'Once your free respec and any paid respecs are used, you can respec for gold. The price grows with the points spent and your level.',
          'Crafting speed, gathering speed and the offline bonus have left the tree. They will return in a crafting and gathering tree of their own.',
        ],
      },
    ],
  },
  {
    version: '1.38.2',
    date: '2026-10-29',
    sections: [
      {
        title: 'Screens',
        items: [
          'Screens open faster: once you are signed in, the game quietly fetches every screen in the background, so moving between them rarely waits.',
          'A screen that is slow to arrive now tells you so after a few seconds and offers a Reload, instead of sitting on "Loading..." forever.',
        ],
      },
    ],
  },
  {
    version: '1.38.1',
    date: '2026-10-29',
    sections: [
      {
        title: 'Skill Tree',
        items: [
          'The tree in the background no longer shifts when you tap a rune.',
          'The buttons under a rune (+1, Max, Confirm and the rest) are readable in the dark look as well.',
          'Tapping a rune near the bottom scrolls it into view, so its details never cover the branch you tapped.',
        ],
      },
    ],
  },
  {
    version: '1.38.0',
    date: '2026-10-29',
    headline: 'A new Skill Tree screen: plan your build first, then confirm it.',
    sections: [
      {
        title: 'Skill Tree',
        items: [
          'Skills are now runes. Tap one to see what it does now and at its next level, and why it is locked if it is. Hold it, or point at it with a mouse, for a quick look.',
          'Nothing is spent when you tap. Add levels to as many runes as you like, see exactly how your stats change, then press Confirm. Discard throws the plan away, so a misclick never costs a point.',
          'On a wide screen the five limbs stand side by side like a tree, roots at the bottom and crowns on top.',
          'The runes have their own sounds now.',
        ],
      },
      {
        title: 'Combat',
        items: [
          'Critical hits have their own heavier sound, and a Double Strike has one too.',
        ],
      },
    ],
  },
  {
    version: '1.37.0',
    date: '2026-10-29',
    headline: 'Gathering bonuses count in full, and the Fairy gets the dodge she was missing.',
    sections: [
      {
        title: 'Gathering',
        items: [
          'Gathering speed bonuses from tools, the Harvest branch, the Skill aptitude, traits and pets now multiply your speed instead of being added to it. A +5% bonus is a real 5% at every stage - before, it shrank to almost nothing once your tool and mastery were high.',
          'The speed bonus on tools now shows its real size: a tool that says +55% gives +55%. It always did; the number on the tool used to read ten times too small.',
          'Each tool now speeds up only its own work: an axe for woodcutting, a pickaxe for mining, a rod for fishing.',
          'The Clumsy Hands flaw now really slows gathering by 6%, as its card says.',
          'The Gathering screen shows the real harvest time for the character you picked, with every bonus included.',
        ],
      },
      {
        title: 'Races',
        items: [
          'The Fairy now has +15 dodge. Her "+20% ranged damage" did nothing - there is no separate ranged damage in this game - so it became +5 dodge.',
        ],
      },
    ],
  },
  {
    version: '1.36.0',
    date: '2026-10-29',
    headline: 'Every point of dodge counts now.',
    sections: [
      {
        title: 'Combat',
        items: [
          'Dodge works from the first point. Before, the first five points of dodge did nothing at all - small dodge bonuses on gear, the Nimble trait and the defensive potion were wasted.',
          'The defensive potion now gives 1 dodge per tier (it gave a hundredth of that).',
          'To keep the boss walls fair with the stronger dodge, the region 2 and region 3 bosses hit a little harder on their first clear, and the sixth tier of the seasonal boss hits harder.',
        ],
      },
    ],
  },
  {
    version: '1.35.0',
    date: '2026-10-29',
    headline: 'Tool bonuses for gathering now work.',
    sections: [
      {
        title: 'Gathering',
        items: [
          'The gathering yield bonus on tools now gives what it says: more harvest rolls, online and while you are away. It used to do nothing.',
          'The rare find bonus on tools now makes rare materials more likely. It used to do nothing.',
          'Each tool helps only its own work: an axe for woodcutting, a pickaxe for mining, a rod for fishing.',
        ],
      },
    ],
  },
  {
    version: '1.34.0',
    date: '2026-10-29',
    headline: 'Races now say what they do - and two of them finally do it.',
    sections: [
      {
        title: 'Races',
        items: [
          'The Wiki has a card for every race: its own bonuses and what each race mastery level adds. The race mastery panel in Progression lists the milestones and ticks the ones you have reached.',
          'Draugr mastery lifesteal now heals what it says: 10% at level 10 and 12% at level 50 (at most 1% of your health per hit). It used to heal a hundredth of that.',
          'Fairy mastery 10 now gives +15% attack speed, as intended - it was worth almost nothing before.',
          'Draugr now have -15% attack speed, as the race was designed - the price of their extra health and armour. It never makes them slower than the base swing.',
        ],
      },
    ],
  },
  {
    version: '1.33.0',
    date: '2026-10-29',
    headline: 'Two bonuses that did nothing now work.',
    sections: [
      {
        title: 'Fixes',
        items: [
          'Gathering yield from the Inheritance store now pays: +2% more harvest rolls per level, online and while you are away. If you bought it, the levels you already own start paying today.',
          'The Fortitude branch of the skill tree now gives the armour its card promised: +2% armour per level, on top of the health it already gave.',
          'Weapon damage bonuses are all called "Damage" now. Melee, ranged and magic damage were always the same bonus to your attack, and the old names suggested otherwise.',
        ],
      },
    ],
  },
  {
    version: '1.32.1',
    date: '2026-10-28',
    sections: [
      {
        title: 'Polish',
        items: [
          'Opening five chests: Next now switches the glowing chest behind the card instantly, with no flicker.',
          'The chest buttons sit side by side in one row, so the card is smaller.',
          'In the Wardrobe, Open and Open ×5 sit side by side.',
          'The rare drop card is easier to read - no more glow behind the item name; the card itself wears the rarity colour.',
        ],
      },
    ],
  },
  {
    version: '1.32.0',
    date: '2026-10-28',
    headline: 'Open five chests at once.',
    sections: [
      {
        title: 'Wardrobe',
        items: [
          'New Open ×5 button: shake the first chest open, then press Next to see each of the five pieces. The chest behind glows in the colour of the piece on show.',
          'When the five are done, Open another 5 starts the next batch.',
        ],
      },
      {
        title: 'Combat',
        items: [
          'The monster picture sits above its Fight button, bigger, and the text has the full width.',
          'A struck monster recoils more gently.',
          'Damage numbers are a little smaller and always stay fully on screen.',
        ],
      },
    ],
  },
  {
    version: '1.31.1',
    date: '2026-10-28',
    sections: [
      {
        title: 'Polish',
        items: [
          'Each monster is one card with its Fight button inside it. XP an hour is shown in blue, gold an hour in gold.',
          'The village explains what STR, SKL, END and FOR pass on to a child.',
          'Chest items no longer have a double frame around their picture.',
          'The Character screen no longer shifts when you open Work & orders.',
          'The Event shop button sits under the game title on a phone, and is slimmer.',
        ],
      },
    ],
  },
  {
    version: '1.31.0',
    date: '2026-10-28',
    headline: 'Tidier combat list, more colour everywhere.',
    sections: [
      {
        title: 'Combat',
        items: [
          'Each region in the monster list folds open and shut. Open as many as you like - the game remembers which.',
          'Every Fight button is the same size now, and the XP bar and your level are easier to read.',
          'Best XP/h now counts fights that need food, as long as your larder has some.',
        ],
      },
      {
        title: 'Look',
        items: [
          'The More menu, the Character tabs and each gathering trade have their own colours.',
          'Items in the chest show their rarity colour along the edge and around the picture.',
          'Every person in the village gets the same size card; tap a name to see what their traits do.',
          'The chat button is quieter until a message arrives.',
        ],
      },
    ],
  },
  {
    version: '1.30.0',
    date: '2026-10-28',
    headline: 'Every part of the game has its own colour.',
    sections: [
      {
        title: 'Look',
        items: [
          'Combat is red, Gathering green, your heroes purple, the village and workshops blue, and the community teal - on the panels, the main buttons and the bar at the bottom of a phone.',
          'Main buttons have a richer, coloured gradient, so the action you came for stands out.',
        ],
      },
      {
        title: 'Chat',
        items: [
          'On a phone, chat is one tap away again: a round chat button in the bottom-left corner, with a count of unread messages.',
        ],
      },
    ],
  },
  {
    version: '1.29.0',
    date: '2026-10-28',
    headline: 'Fights fill the screen, and you choose your colours.',
    sections: [
      {
        title: 'Combat',
        items: [
          'The monster you fight now stands large in front of its own region’s landscape, and only the monster flinches when you hit it.',
          'Damage numbers stay up longer and have a dark outline, so they read over the scenery. Critical hits say CRIT!, and a Double Strike says DOUBLE CRIT!!',
          'Sword blows leave a red slash, and a critical hit crosses it with a second one. Arrows fly in and strike, and the magic burst is smaller.',
        ],
      },
      {
        title: 'Settings',
        items: [
          'New Appearance section: pick dark or light colours, or follow your device.',
          'You can turn off an event’s colours (like Samhain’s pumpkin orange) and keep the ordinary look. The event shop stays.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Skill tree names on a phone no longer break in the middle of a word.',
          'The Event shop button on a phone is no longer stretched across the whole screen.',
        ],
      },
    ],
  },
  {
    version: '1.28.1',
    date: '2026-10-21',
    headline: 'Children grow up while they work, even when you are away.',
    sections: [
      {
        title: 'Families',
        items: [
          'A character ages only while their own slot is working - fighting, gathering or crafting. Someone standing idle in a slot no longer grows older because another slot is busy.',
          'Characters in slots 2 and 3 now age while you are offline too, not only the first slot. A child given a job grows up in an hour, online or offline.',
        ],
      },
    ],
  },
  {
    version: '1.28.0',
    date: '2026-10-20',
    headline: 'Gear stays with its slot, and a fairer rebirth.',
    sections: [
      {
        title: 'Gear and tools',
        items: [
          'Gear belongs to the slot now. When you put a new person into a slot, they take over the armour and tools that were worn there.',
          'Someone sent to rest in the village wears nothing - their gear goes back to the chest. Axes, pickaxes and rods that were stuck on a resting character are back in your chest.',
          'Every character gathers with their own tools. A woodcutter in slot 2 uses the axe they wear, not the first character’s.',
          'Putting gear on and taking it off is much quicker while you fight.',
          'Gear from region 2 onwards asks for 25 points of its attribute per region (it was 20) - 100 for region 5.',
        ],
      },
      {
        title: 'Rebirth',
        items: [
          'The larder empties with a rebirth, like the chest. A new life starts with the starter fish only.',
          'The +50% XP bonus now lasts up to the level your last life reached, not your best ever.',
          'Gear kept in the Vault waits until the new life has killed a monster in the region it comes from.',
        ],
      },
      {
        title: 'Chest',
        items: [
          'A very full chest offers to clear itself: choose regions and a rarity - for example regions 1 to 3, Epic or lower - and see how many pieces that sells and how much faster the game loads. You can make it sell those automatically from then on.',
          'The Chest sweep never takes locked or Vault pieces.',
        ],
      },
    ],
  },
  {
    version: '1.27.0',
    date: '2026-10-14',
    headline: 'Easier to read at a glance.',
    sections: [
      {
        title: 'Combat',
        items: [
          'The monster list marks its best pick: the most XP an hour among the monsters you can farm without food. Its Fight button is the filled one.',
          'When you are not fighting, the top of the screen offers that fight in one tap.',
          'Each monster now leads with what it pays - XP and gold an hour - and keeps its health and kill time quieter beside it.',
        ],
      },
      {
        title: 'Everywhere',
        items: [
          'The small grey explanations across the game are a little larger and more readable.',
          'The Attributes tab starts with its heading instead of a footnote.',
        ],
      },
    ],
  },
  {
    version: '1.26.0',
    date: '2026-10-14',
    headline: 'The game moves a little more like it is alive.',
    sections: [
      {
        title: 'Feel',
        items: [
          'Screens now fade into each other instead of snapping.',
          'Your gold and diamonds count up to their new value, so you can see what a kill or a sale was worth.',
          'A newborn child is announced with the same light as a rare drop.',
          'If your device is set to reduce motion, all of this stays off.',
        ],
      },
    ],
  },
  {
    version: '1.25.0',
    date: '2026-10-14',
    headline: 'Your bloodline is now the long road - twenty rebirths of it.',
    sections: [
      {
        title: 'Rebirth',
        items: [
          'You can now be reborn twenty times. The first ten still pay skill points, Renown, the avatars and the Phoenix.',
          'Every rebirth raises your bloodline ceiling - the highest an aptitude can be bred: 20 before your first rebirth, 35 at the tenth, 50 at the twentieth.',
          'The Rebirth screen shows who of your line will carry into the next run.',
          'There are no more seasons. A run ends only when you choose to be reborn.',
        ],
      },
      {
        title: 'Breeding',
        items: [
          'The Breeding screen is redrawn: pick a hero and a partner and the child is drawn on one bar per aptitude, with one line saying where it beats your hero.',
          'Marry, Raise, Carry: the three steps from a wedding to an heir are shown at the top, with what is waiting at each.',
          'A newborn is announced with its aptitudes and a button to the Hall of Ancestors, where children still to be fielded are marked.',
          'Breeding now appears in your quests just before your first rebirth, at level 40.',
        ],
      },
    ],
  },
  {
    version: '1.24.0',
    date: '2026-10-13',
    headline: 'Chernobog breaks out of his chest every Monday.',
    sections: [
      {
        title: 'World Boss',
        items: [
          'The world boss is Chernobog, the black god Svarog sealed in a forged chest. Below a quarter of his health he becomes the Black Serpent.',
          'Monday and Tuesday are registration: his health is hidden, and striking him (level 10 or higher) signs you up for the week.',
          'On Wednesday his health is revealed, sized to how hard the registered players hit him - so he can really be brought down. Fight on until Sunday either way.',
          'Weekly damage milestones pay the moment you reach them: gold measured in hours of your own income, up to 60 diamonds a week, the Svarog, Black Serpent and Chernobog avatars, two titles - and at a million damage the Black Serpent pet, +12% damage and +12% critical damage.',
          'If he falls, everyone registered gets two hours of their income and a Legendary chest on Sunday. The week’s top three wear Svarog’s Hammer, Dazhbog’s Light and Simargl’s Wing until the next Sunday.',
          'Holding back on Monday to keep him weak is noticed - and Chernobog will say so in World chat.',
        ],
      },
      {
        title: 'Daily bonus',
        items: [
          'The daily login gold now doubles in your second week and triples from your third, and stays there.',
        ],
      },
    ],
  },
  {
    version: '1.23.0',
    date: '2026-10-12',
    headline: 'A pet that finds you now says so.',
    sections: [
      {
        title: 'Pets',
        items: [
          'New: when a pet finds you - from a kill, the Witch, The Cailleach or the last rebirth - a window shows it, what it gives and how it is found, with a button to put it on a character straight away.',
          'A pet found while you were away is shown the next time you come back, once, on whichever device you use.',
          'A monster pet you already have says so too, and how many diamonds it left in your mail.',
          'Player profiles now show each character’s pets next to their gear.',
        ],
      },
    ],
  },
  {
    version: '1.22.0',
    date: '2026-10-11',
    headline: 'The Wiki, checked against the game.',
    sections: [
      {
        title: 'Wiki',
        items: [
          'New: a Pets section - every pet, its bonus and where it comes from, the second pet slot after five rebirths, and the diamonds a duplicate pays.',
          'Attributes now carry their real names (Might, Finesse, Vigour, Fortune), how each one grows, and every milestone.',
          'Fixed: diamonds cannot upgrade an affix - a gold reroll is the only way to a rarer affix.',
          'Fixed: boss strength before the first kill, the gear rarity each boss asks for, the cosmetic chest odds, crafting, Inheritance prices and the Logistics bonus (+15% in all).',
          'Rebirth: what a rebirth takes now mentions the Vault, and your pumpkins and event-shop buys are listed as kept.',
        ],
      },
      {
        title: 'Fixed',
        items: [
          'The attribute panel counted placed points from the wrong starting values.',
          'The boss hint and the reroll quest step no longer mention a diamond upgrade that does not exist.',
        ],
      },
    ],
  },
  {
    version: '1.21.0',
    date: '2026-10-11',
    sections: [
      {
        title: 'Fixed',
        items: [
          'Wear in the Chest now dresses the character you have picked, and says which one - it used to always dress your first character.',
          'Take off in the Chest now takes the piece off whoever actually wears it.',
          'A gear slot now also lists pieces your other characters wear, marked with who wears them, with Move here to hand it over.',
        ],
      },
    ],
  },
  {
    version: '1.20.0',
    date: '2026-10-11',
    headline: 'Rebirth has its own screen.',
    sections: [
      {
        title: 'Rebirth',
        items: [
          'Rebirth is now its own screen in the Hero menu, no longer hidden at the bottom of the Hall of Ancestors.',
          'The road to ten shows what every rebirth brings, with the avatars and the Phoenix pictured, and marks your next one.',
          'The Vault: choose the gear you keep through a rebirth before you confirm, with the price for every rarity listed.',
          'The terms now show what you lose, keep and gain side by side.',
          'The Wiki explains every rule: the rewards, the road to ten and the Vault prices.',
        ],
      },
    ],
  },
  {
    version: '1.19.0',
    date: '2026-10-11',
    sections: [
      {
        title: 'New',
        items: [
          'Your rebirth count now shows as a badge beside your name, in chat and on the boards. Take all ten rebirths and the badge turns gold and your name glows.',
          'Rebirths 3, 5, 7 and 10 each bring a new avatar: Jarilo, Vesna, Étaín and Morana.',
          'The tenth and last rebirth also brings the Phoenix, a pet with +8% damage, +8% health and +8% XP.',
        ],
      },
      {
        title: 'Clearer',
        items: [
          'A boss you have not beaten now names the gear rarity it asks for in words, and explains that affixes have their own rarity (Common up to Legendary).',
          'The region wall on Combat now also counts how many of your affixes are rare enough for the next boss.',
          'The "Reroll an affix" quest step now explains affix rarity, and that bosses 4 and 5 want Epic and Legendary affixes.',
        ],
      },
    ],
  },
  {
    version: '1.18.0',
    date: '2026-10-11',
    headline: 'A rebirth is now worth taking.',
    sections: [
      {
        title: 'Rebirth',
        items: [
          'Each rebirth gives +2 skill points for good, up to 20 in total.',
          'After a rebirth, every level below your best ever earns 50% more combat XP, so you climb back faster.',
          'Keep your best gear through a rebirth: tick it on the Rebirth panel and pay gold by rarity, from 5 million for the commonest piece to 100 million for the rarest.',
          'Five rebirths open a second pet slot on every character.',
          'You can be reborn ten times. The tenth gives the title The Ever-Returning.',
          'Your pets always stay with you.',
        ],
      },
    ],
  },
  {
    version: '1.17.0',
    date: '2026-10-11',
    sections: [
      {
        title: 'Fixed',
        items: [
          'The Logistics achievement now counts every harvest - from all your characters, and while you are away. It used to restart from zero each session, so nobody could reach its first tier. Harvests count from today.',
          'Forge upgrades for the Forging achievement are now remembered between sessions.',
          'Progress -> Insights now shows your real harvests per hour.',
        ],
      },
    ],
  },
  {
    version: '1.16.0',
    date: '2026-10-10',
    sections: [
      {
        title: 'Pets from monsters',
        items: [
          'Ten new pets can be found on any kill of any monster, any time of year - while you play and while you are away. The chance is small: 1 in 100,000 kills.',
          'Each gives one character +8% to one thing: combat XP, gold, damage, crit damage, loot luck, gathering speed, world boss damage, health, armour or gathering yield.',
          'If a pet you already have finds you again, you get 50 diamonds in your mail instead.',
          'The Wiki lists them all under Events & rewards, with which ones you already have.',
        ],
      },
    ],
  },
  {
    version: '1.15.0',
    date: '2026-10-10',
    sections: [
      {
        title: 'Your stats',
        items: [
          'The Character screen has a new Stats tab. It shows every stat of the character you picked - attack, crit, attack speed, lifesteal, block, dodge, health, armour, loot luck, gold and XP bonuses, and gathering speed and yield - with gear, pet, skills and bloodline included.',
          'Where a stat has a limit, the tab shows it, and turns red when you have reached it. Attack speed stops at 60%, for example, so you know when to improve something else.',
        ],
      },
      {
        title: 'Samhain',
        items: [
          'Pumpkins drop five times as often as before. Pumpkins you already have are kept.',
          'The event shop now lists the two pets you cannot buy: the Witch, who can come with any pumpkin you earn (1 in 10,000 per pumpkin), and the Mini Vampire, the reward for beating the sixth winter.',
          'The bonus that said "drop chance" was always loot luck: it makes rarer drops likelier, not drops more frequent. It now says so.',
        ],
      },
      {
        title: 'Wiki',
        items: [
          'New pages on seasonal events, The Cailleach, pets, Boss Ascension, orders, Workshop commissions and the Great Works.',
        ],
      },
    ],
  },
  {
    version: '1.14.0',
    date: '2026-10-10',
    sections: [
      {
        title: 'The Cailleach',
        items: [
          'You now fight The Cailleach in her own window on the World Boss screen. Before, Fight sent you to the Combat screen, where you saw the region boss she borrows her strength from.',
          'When you win, the window tells you what you got and offers the next winter. When you lose, you can try again.',
          'Each fight is one attempt. When it ends, your character goes back to what it was doing before.',
        ],
      },
    ],
  },
  {
    version: '1.13.0',
    date: '2026-10-10',
    sections: [
      {
        title: 'Samhain',
        items: [
          'Pets have their own slot on the Character screen: the twelfth tile in the Gear grid, beside the tools. Tap it to choose who follows your character.',
          'Pumpkins are much rarer now - 0.1% a kill and 0.02% a harvest - so a busy house can afford a few pets and avatars over the whole event, not the whole shop.',
          'Everyone starts again from zero pumpkins, so nobody keeps what the old rate paid.',
          'The Witch now comes with about one pumpkin in 2,000.',
        ],
      },
    ],
  },
  {
    version: '1.12.0',
    date: '2026-10-10',
    sections: [
      {
        title: 'Samhain',
        items: [
          'Samhain runs until the night of 1 November; the shop stays open three days after.',
          'Pumpkins drop at half the rate of the first evening, and time away counts only from the start of the event. To keep it fair, everyone starts again from zero.',
          'A Samhain window now explains the event once: what pumpkins buy, where the shop and pets are, and where to find The Cailleach.',
          'The event shop is split into Avatars and Pets, and the avatars are framed on their faces.',
          'On a phone, the pumpkins and the Event shop button have their own row under the header.',
          "The Cailleach's six winters are numbered; the region boss each one matches is in its description.",
        ],
      },
    ],
  },
  {
    version: '1.11.0',
    date: '2026-10-10',
    sections: [
      {
        title: 'Samhain: pets and The Cailleach',
        items: [
          'Pets have arrived in the event shop. Each one gives the character it follows a bonus - give one to every character on the Character screen. Pets stay yours after the event.',
          'Keep an eye out for a Witch: any kill or harvest during Samhain might bring her.',
          'The Cailleach has come down from the mountains. Six winters await on the World Boss screen, each as hard as a region boss the first time you met it. Her first fall at each winter pays diamonds, gold and pumpkins - and the sixth, the Mini Vampire.',
        ],
      },
      {
        title: 'Fixes',
        items: ['Equipping gear no longer resets your tools until you sign in again.'],
      },
    ],
  },
  {
    version: '1.10.0',
    date: '2026-10-09',
    sections: [
      {
        title: 'Samhain',
        items: [
          'Samhain has begun. Every kill and every harvest can drop a pumpkin, while you play and while you are away.',
          'Tap the pumpkin beside your gold to open the event shop. Eight Samhain avatars are on sale, and pets are coming later in the event.',
          'The Cailleach stirs. Read her story on the event screen.',
        ],
      },
    ],
  },
  {
    version: '1.9.0',
    date: '2026-10-09',
    sections: [
      {
        title: 'Fixes',
        items: [
          'The Book of Deeds checks the weapon and the armour set on the characters you actually play, not on someone resting in the village.',
          'The closest goal on Home no longer points back into a chapter you have already sealed.',
        ],
      },
    ],
  },
  {
    version: '1.8.0',
    date: '2026-10-09',
    headline: 'Titles you can see.',
    sections: [
      {
        title: 'Titles',
        items: [
          'The title you wear now shows next to your name in chat, on the leaderboards, in your guild and on your profile, each in its own colour.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'The chest cellar on a phone shows the tall painting instead of a squashed wide one.',
          'Your profile shows the three characters in your roster, not a character you swapped out.',
        ],
      },
    ],
  },
  {
    version: '1.7.0',
    date: '2026-10-08',
    headline: 'Opening a chest is an event now.',
    sections: [
      {
        title: 'Chests',
        items: [
          'Opening a cosmetic chest takes you down to the cellar: tap (or click) the chest three times to shake it open, and the light that bursts out shows what you got.',
          'A chest’s rarity is now its odds, not a promise. A Common chest is mostly Common but can surprise you; a Legendary chest gives a Legendary 60% of the time and never anything below Rare. Each chest shows its odds before you open it.',
          'After opening you can wear the prize at once or open the next chest straight away.',
        ],
      },
    ],
  },
  {
    version: '1.6.0',
    date: '2026-10-08',
    headline: 'Your characters each have one job, and the one you pick is the one that goes.',
    sections: [
      {
        title: 'Characters at work',
        items: [
          'One character per kind of work: only one of your characters can fight at a time, one can chop wood, one can mine, one can fish and one can craft. Pick a different job for the others.',
          'The character you choose on the Character screen is now the one that fights, gathers or crafts. Fight used to send your first character whoever you had picked.',
          'Combat has a "Who fights" choice at the top and shows that character’s own health and monster.',
          'A character put to work on crafting shows a progress bar, and the gathering bar finally moves.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'Your maximum health no longer drops and creeps back up. Each character keeps its own, and a character coming back from work or from being away starts the next fight at full health.',
          'A new drop is compared with what your fighting character wears, and Wear puts it on that character. It used to say a slot was empty when it was not.',
        ],
      },
      {
        title: 'Rebirth',
        items: [
          'Rebirth now warns that it cannot be undone and asks you to type REBIRTH before it goes through, so a double tap can no longer reset your run by accident.',
        ],
      },
    ],
  },
  {
    version: '1.5.0',
    date: '2026-10-07',
    headline: 'A harder road to the top, and a guide for everything on it.',
    sections: [
      {
        title: 'Challenge',
        items: [
          'Regions 3, 4 and 5 are tougher: their monsters and bosses have more health and hit harder (a quarter more in region 3, half again in region 4, double in region 5), and pay more XP and gold to match. A boss’s first clear is exactly as hard as before; farming it again is not.',
          'Malakor’s Ascension ladder is far steeper. Steps 1-3 are a real fight for a level-100 hero, step 5 and up needs a fully built endgame character, and step 10 is meant to be all but out of reach.',
          'Levels come more slowly, and every boss hits harder than it did a week ago.',
          'Fusing costs real money now: from about a million gold for a middling piece to hundreds of millions at the top.',
        ],
      },
      {
        title: 'Food',
        items: [
          'From region 2 on, a fighting hero eats a ration now and then whether hurt or not - one fish every 6 to 10 seconds. A ration heals nothing; it is upkeep.',
          'A ration wants a fish from the region you fight in or a later one. Older fish still work, at two for every region they are behind.',
          'With nothing to eat your hero goes hungry: it keeps fighting, but kills pay half XP and gold until the larder is stocked again. Region 1 eats no rations.',
        ],
      },
      {
        title: 'Learning the game',
        items: [
          'A quest line on Home walks you through every system, one hands-on step at a time - the chest, auto-sell, fusing, rerolling, the village, the market, breeding, inheritance, the Delve, the world boss, Ascension and Rebirth. Each step pays a reward scaled to your region.',
          'What’s New (this window) now opens after the Welcome Back summary instead of on top of it.',
        ],
      },
      {
        title: 'Fixes and comfort',
        items: [
          'Chat on phones keeps its layout when the keyboard opens, the newest message is no longer cut off at the bottom, and names sit apart from the text.',
          'The Home cards line up in one column instead of overlapping.',
          'The game uses far less mobile data: updates from the server are compressed, about thirty times smaller.',
          'The unobtainable boost items are gone from the store.',
        ],
      },
    ],
  },
  {
    version: '1.4.0',
    date: '2026-09-13',
    headline: 'Breeding works. It never has before.',
    sections: [
      {
        title: 'Breeding',
        items: [
          'Breeding is possible at last. It asked for a hero level that no character in the game could ever reach, so every attempt was refused in silence - for everyone, since the day the game opened.',
          'Any grown adult can now be a parent. Build the Breeding Grounds and that is the whole requirement.',
          'The Breeding Grounds finally does something as it grows: at level 4 you may choose one aptitude to breed FOR, and a chosen one always keeps the better parent’s value instead of leaving it to chance. Level 7 buys a second choice, level 10 a third.',
          'A better Inn now brings better people. A well-built Inn can attract newcomers of real quality, where before it quietly stopped short.',
          'The screen tells you what it is doing. One hero, one partner, and a plain answer whenever a pairing is refused.',
        ],
      },
      {
        title: 'Your characters',
        items: [
          'Everyone has a name. Your heroes were shown to you as strings of letters and numbers, which made your own roster impossible to read.',
          'Heroes last about a week of play instead of three hours before age slows them down, and old age costs far less than it used to.',
          'Every character you already own has been given back the strength that age had taken.',
        ],
      },
      {
        title: 'Fixes',
        items: [
          'A newly granted hero is a grown adult straight away rather than a child for its first hour.',
          'The end-of-season reward now counts how far you actually got, instead of how many characters you happened to own.',
          'The village build timer is a stopwatch again rather than a spinning coin.',
        ],
      },
    ],
  },
];

/**
 * Every release strictly newer than `seen`, newest first.
 *
 * All of them, not only the latest: somebody returning after three updates
 * should see what they missed rather than the tail of it.
 */
export function notesNewerThan(seen: string): readonly Release[] {
  return RELEASE_NOTES.filter((release) => compareVersions(release.version, seen) > 0);
}

/**
 * Whether to open the window at all.
 *
 * A MISSING STORED VERSION MEANS A NEW PLAYER, and a new player has missed
 * nothing - showing them a changelog for a game they have never played is noise
 * in the first thirty seconds, which is the worst place this game can spend a
 * player's attention. The caller records the current version silently instead.
 */
export function shouldShowNotes(seen: string | null | undefined, current: string): boolean {
  if (!seen) return false;
  return compareVersions(current, seen) > 0;
}

/**
 * Numeric semver compare. Numeric rather than lexicographic so that 1.10.0
 * sorts above 1.9.0 - the comparison every hand-rolled version check gets
 * wrong, usually about eight months in.
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}
