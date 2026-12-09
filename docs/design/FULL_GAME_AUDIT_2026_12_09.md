# Full game audit - developer, designer, retention (2026-12-09)

The owner asked for a full pass over the game in two roles: a senior game
developer (logic, loop, holes, optimisation) and a senior game designer and
graphic lead (every screen, colour, button, animation, and what would make the
game stickier).

**Method.** `main` at `0e36c63b` (#534). Local stack, dev fixture and fresh
guests. `visual-sweep.mjs` captured all 33 destinations at 390x844 and
1366x768 (dark). Two extra Playwright scripts recorded a brand-new guest's
first two minutes and the fixture mid-fight. Server and client code were read
where a screen looked suspicious. Earlier reviews were read first, so this
does not repeat what is decided: `GAME_REVIEW_2026_11_13.md`,
`UI_AUDIT_RESCORE_2026_11_30.md`, `GOLD_ECONOMY_2026_11_13.md`.

Screenshots and scripts (not in git, 75 MB):
`C:\Users\promi\skola2025\FolkIdle-audit-2026-12-09\` (`screens/`,
`newplayer/`, `*.mjs`).

**Labels.** *Measured* = I ran it and watched. *Code* = read in source, file
named. *Judgement* = a design opinion, open to disagreement.

---

## 0. The five things that matter most

1. **A new player who skips the tutorial dies to the first monster in 18
   seconds** (measured). The brightest button on the Combat screen, a filled
   red "Fight", sits on a row tagged "you would die". The 2026-11-13 review
   already proposed the fix (pre-stock the larder, start the first fight for
   them). It is still open. This is the top loss point of the game.
2. **The first minutes are slow even when you survive.** A level-1 hero needs
   44-48 s per Field Mouse and about 4-5 minutes to level 2 (measured, the
   Combat row's own estimate). Comparable idle games give a kill in 1-3 s and a
   level-up inside the first minute.
3. **Too many systems, too little hierarchy.** 33 destinations, 20 of them in
   the "More" sheet, with a "49" badge on it. Most screens open with a
   paragraph of rules. The art is excellent; the UI around it is uniform brown
   cards with long text, and nothing tells the eye where to go.
4. **Death stops an idle game.** A death sets the character idle, offline
   included, unless the player has found and enabled the opt-in "step down"
   order. For an idle game, "your character stood still for 8 hours" is the
   worst return experience.
5. **There is no return hook outside the game.** Push is not configured (no
   FCM in production, no `google-services.json`; TASK_BOARD C5). E-mail
   reaches 7 of 22 players. Every retention mechanic the game has (daily
   missions, chronicle pass, world boss week, expeditions coming home) depends
   on the player remembering to open it.

---

## Part 1 - Game developer review

### 1.1 Defects and holes found

| # | Finding | Evidence | Severity | Proposal |
|---|---|---|---|---|
| D1 | **First fight is lethal after "Skip tutorial".** Lv 1, 106 HP, takes 12 a hit, deals 16 to a 465 HP mouse. Dead at 18 s with the mouse at about 300 HP. The 40 starter fish sit in the chest, not the larder. | Measured: `firstfight.mjs`, `newplayer/14_firstfight_end.png`. | High (first-session loss) | Seed the starter fish into larder slot 1 at registration. While the larder is empty and the row reads "you would die", draw Fight as a secondary button and send the primary action to "Stock the larder". Owner decision: it changes the onboarding the owner designed. |
| D2 | **Death halts idle progress by default.** `ApplyCombatDeath` sets `ActiveActivityId = 0`. `AutomationRules.TryStepDownAfterDeath` only acts if the player enabled rule 2. | Code: `SimulationEngine.CombatTick.cs:26-76`, `AutomationRules.cs:198`. | High (retention) | Make "step down on death" the default for new accounts (opt-out). It is already built, parity-tested live/offline, and the first order slot opens at level 1. |
| D3 | **Income-scaled rewards overstate income by up to ~14%.** `HourlyIncomeAsync` sums `Day >= today-7`, which is 8 calendar days (7 whole days plus today), then divides by 168 hours. | Code: `Engine/GoldRewardScale.cs:60-71`. | Low | Either use `AddDays(-WindowDays + 1)` and divide by elapsed hours, or keep 8 days and divide by `7*24 + hours elapsed today`. Every "X hours of your income" reward (world boss, expedition slot price, Delve price) reads this. |
| D4 | **Two different numbers for the same quest line.** Home says "12 of 17 done - 12 to claim". Book of Deeds, Getting started, says "0 / 17". Book shows `Claimed`, Home shows done. | Code: `BookOfDeeds.svelte:195`. Screens: Home vs Progress. | Low (trust) | Show both everywhere: "12 done · 0 claimed". |
| D5 | **The quest-line card is dead weight for a new player.** Its first step is "Clear out the chest - Opens when: Reach level 5". A level-1 player sees a locked card in the middle of Home. | Measured: `newplayer/15_guest_untouched.png`. Code: `QuestLineRegistry.cs:169`. | Medium | Hide the card below level 5, or show the onboarding step in its place. |
| D6 | **REST types are hand-mirrored.** The WebSocket wire is generated, but `rest.ts` hand-writes 196 response interfaces for 149 endpoints. The server already has 136 `*Response`/`*Dto`/`*View` record types. 50 of 95 `WriteJsonAsync` calls send anonymous objects. | Code count. | Medium (this codebase's dominant bug class) | Extend `--dump-protocol` to the REST records and generate `rest.generated.ts`. Convert anonymous responses to records as their endpoints are touched. Add a `--check` to the CI client job, like the packet check. |
| D7 | **The slot register swap is a fragile core.** Three characters share one active register, swapped field by field on every sub-tick (`SimulationEngine.Slots.cs:191-344`). The docs record several bugs of this shape (lost second swap, fall-through into combat). | Code and docs. | Medium (long term) | Not now. When the tick is next restructured, move to `CharacterSimState[3]` inside the payload and pass `ref slots[i]`. Then there is nothing to swap back. Not urgent at 22 players. |
| D8 | **Inventory bloat.** The fixture's village chest holds 19,355 items (18,138 armour and tools). Auto-sell is off by default. The 2026-09-03 lag was 17,836 rows. | Screen: Chest. | Medium (check production) | Query production row counts per account. If real accounts trend that way, turn a conservative auto-salvage rule on by default (up to Rare), with a visible undo window. |
| D9 | **Bloodline vocabulary collides with attributes.** Attributes are Might / Finesse / Vigour / Fortune. Aptitudes are Strength / Skill / Endurance / Fortune, shown as STR / SKL / END / FOR. "Fortune" means two different things. "STR/DEX/CON/LCK" still appears 31 times in the client. | Code count, screens Character / Village / Bloodline / Rebirth. | Medium (clarity) | Rename the aptitude "Fortune" (for example "Luck" or "Kin") and drop the leftover STR/DEX/CON/LCK strings. Copy only, no data change. |
| D10 | **14 rarity tiers plus T1-T5 region tiers.** Normal, Common, Uncommon, Rare, Ultra Rare, Epic, Legendary, Mythic, Relic, Ancient, Divine, Demonic, Godly, Transcendent. "Ancient" is also a chest name. The order (Demonic above Divine, Ultra Rare below Epic) is not guessable. | Code: `CombatLootEngine.cs:44-49`. | Low (clarity), hard to reverse | Do not renumber; that would be a data migration. Present them in 5 colour bands (common / rare / epic / legendary / mythic+) with the exact name second. The rarity palette work from 2026-11-29 already separates them by colour. |
| D11 | **World boss and Delve copy reads as a contradiction for low earners.** "2 hours of your income = 20,000 gold" while Combat promises 44-98k gold/h. The cause is the 20k floor plus the 7-day ledger, not live rate. | Screens World Boss, Delve. | Low | Say "at least 20,000 gold" when the floor applies. |

### 1.2 Game loop analysis

**Intended loop** (Judgement, reconstructed from screens and the Wiki):

```
gather -> larder/food -> fight -> XP + gold + drops
   ^                                 |
   |       forge / affixes / fusion  v
 village upgrades <- materials <- chest
   |
 breeding -> Hall -> rebirth (permanent +) -> faster loop
 side loops: Delve, Dungeon, Expeditions, Nav, World Boss, Ascension, event
```

**What works**

- Each layer has a permanent carry-over (village, Great Works, bloodline,
  Boons, Seals). That is the right spine for a long idle game.
- The Combat list ranks monsters by XP/h and gold/h, and `bestPick()` names
  one. That is the best decision support in the game.
- Weekly structures (world boss week, Delve cap, Nav descents) give returning
  players a calendar.

**What does not**

- **The entry is a chore, not a fight.** Food gates the first kill (D1), and
  the first kill is slow (pacing above). An idle game's first 60 seconds must
  show numbers going up.
- **Side loops compete instead of feeding the core.** Delve, Dungeon,
  Expeditions, Nav, Ascension, World Boss and the event all pay chests, gold
  or diamonds. Few of them pay something only they can give. The Nav screen
  alone has spirits, banes, frames, a workshop, research and a ladder. Each
  new loop adds a currency or upgrade track the player must learn.
  Recommendation: before adding a loop, give each existing one a unique
  output and a one-line "why go here" on its card.
- **Social features need a crowd that does not exist.** With 22 players the
  Market is empty, the guild is 1/10, and Friends is empty. These screens read
  as broken. The 2026-11-13 review already said this. The fix is to hide them
  until a population threshold, or to make them asynchronous (seeded NPC
  market orders, guild of NPC villagers until real members join).
- **Gold has lost meaning at the top** (`GOLD_ECONOMY_2026_11_13.md`: weekly
  minted gold 2.3B -> 14.8B in five weeks). Expedition slots were a good sink.
  The Town Hall step to 20M is another. Watch tonight's village bot run before
  touching costs (economy decision, owner's call).

### 1.3 Things that are solid - leave them alone

Checked and found healthy, so they are not on the list:

- Auth: PBKDF2, `AuthThrottle` on every credential route, no e-mail
  enumeration.
- Randomness: `Random.Shared` everywhere (80 uses), no shared thread-unsafe
  `Random`, no `async void`.
- Background workers: `CronWorkerGuardTests`, bounded drains, bounded Npgsql
  pool.
- Asynchronous checkpoint with per-player FIFO, and flush-before-login.
- Power ledger (`PowerCeilingTests`) and monster ladder shape tests.
- The payload slot swap exchanges fields by `ref`. It does not copy the
  335-field struct, so it is not a hot-path cost.

### 1.4 Optimisation

| Item | Finding | Proposal |
|---|---|---|
| Startup bundle | `version.ts` imports `releaseNotes.ts` (122 KB of source) statically, so the What's-new text likely ships in the startup chunk. | Load it with `import()` when the dialog opens. Verify with `vite build --report` first. |
| Game chunk | `Game` 312 KB, `pixi` 354 KB (Village only), `Wiki` 138 KB. Pixi and Wiki are already split. | Fine. Keep Pixi off any first-screen path. |
| Styling debt | 566 literal `font-size` values, 497 hex colour literals in components. The type scale exists (`--fs-*`) but no component is migrated. | Migrate per screen when touched. A ratchet like `typecheck-ratchet.mjs` on both counts would stop growth. |
| Server tick | One thread at 10 Hz, every account each tick. Comfortable at 22 players. | No action. If the population grows 50x, measure tick time per account first (the heartbeat already reports queue depths). |

---

## Part 2 - Game design and visual review

### 2.1 Overall verdict

*Judgement.*

- **Art: 9/10.** The painted banners (Forge, Village, Bloodline, Guild,
  Market, Delve, Dungeon gates, Expeditions), the monster portraits and the
  Chernobog duel are excellent. They are consistent in palette and give the
  game a real identity (Slavic folklore, warm candle light).
- **UI chrome: 6/10.** Almost every screen is the same stack of brown cards
  with dashed borders, a serif heading, a grey paragraph and a row of brass
  buttons. Colour coding per section exists (Play red, Hero purple, Make blue,
  Community teal), but inside a screen nothing has hierarchy.
- **Text: 4/10.** Most screens open with 3-8 lines of rules. Rebirth is 4,100
  px tall on a phone. Nav is 4,800 px. Players do not read; they look for the
  one button.
- **Motion: 6/10.** There are cross-fades, count-up, hit sparks, floating
  damage and a portrait shake. The hero is absent from the fight, and big
  moments (level-up, rare drop, region unlock) are not staged.

**The direction**: the World Boss duel screen is the best screen in the game.
It is one big picture, one question, three big choices and one bar. Pull every
core screen towards that shape.

### 2.2 Global UI proposals

1. **One primary action per screen, drawn big, above the fold.** Combat:
   "Fight X" (or "Stock the larder" when you would die). Village: "Upgrade
   Forge". Chest: "Open 49". Everything else is secondary.
2. **Fold all rule text behind an "i" button, closed by default after the
   first visit.** Several screens already fold on later visits ("Less"); make
   it the rule and keep one sentence visible.
3. **Hero in the fight.** Draw the active character's portrait (the one
   already used in the character picker) facing the monster, with a lunge on
   attack and a red flash when hit. The fight card is the screen players look
   at most.
4. **Stage the big moments.** Level-up: full-width banner, sound, points
   badge pulse. Rare+ drop: the item flies from the monster to the Loot chip,
   with a rarity-coloured burst. Region unlock: a one-time banner with the
   region art. The parts exist (`ChestOpening`, `HitSpark`, `FloatingDamage`);
   they are not wired to these moments.
5. **Notification hygiene.** "More 49" teaches the player to ignore badges.
   Badge only what is claimable now and worth a tap (chests, mail rewards,
   finished expeditions). Count by destination, not as one sum.
6. **Progress bars: label outside the fill.** "all four aptitudes at 15+ of 50"
   white on gold is hard to read, and every bar is the same gold. Use the
   section colour for the fill and put the label above.
7. **Desktop: use the width.** Home, Delve, Guild and Dungeon sit in a
   ~900 px column with empty sides. Combat's left column is empty under the
   character card when idle. Put the fight scene or the map there.
8. **Locked rows take one line.** Gathering shows 12 locked nodes at full row
   height. Collapse "T3-T5 locked - beat Shadow Lynx" into one row per skill.

### 2.3 Screen by screen

| Screen | What is good | What hurts | Proposal |
|---|---|---|---|
| Login | Clear, one primary. Painted map. | "Cannot be turned into an account later" scares guests. | Allow guest -> account upgrade (server change), or reword: "Make an account to play on two devices". |
| Home | "Right now", "Closest goal" and "Your road" are the right ideas. | Three narrow cards. The map, the prettiest element, is last. On a new account the quest card is locked (D5). On desktop the coach panel covers "Your road". | Lead with the map as a living scene (characters at their jobs). Then one "Next" card. Then the road. |
| Combat | XP/h and gold/h per monster, best pick, monster art. | Idle: no scene, only a list. "You would die" rows keep a bright red Fight (D1). Loot panel "Nothing yet" takes prime space. | Scene always visible (monster plus hero, idle pose when idle). Fight button colour follows the risk tag. Loot as a slim chip. |
| Gathering | Mastery bars, per-node time and XP. | 20 rows, 12 locked. No feedback while gathering. | Collapse locked rows. Show an active-node animation (axe swing, bobber). |
| Character - Gear | Clear 11-slot grid, set bonus shown. | DPS/Accuracy/Armour/Block without meaning ("Accuracy 103" of what?). | Show each as "% vs your current monster". |
| Character - Attributes | Milestones per attribute are good. | Long. "+1 / +10" buttons only. | Add "Auto-place by build". Milestone dots larger. |
| Skill tree | Beautiful tree art, clear lanes. | Six lines of rules up top. Low node contrast on the art. Locked tiers read as a wall. | Dim the art under the nodes (scrim). Rules in "i". Show only the next reachable row lit. |
| Rebirth | All information is there. | 4,100 px on a phone, a wall of text. | Three blocks: "What you keep", "What you get now", "Rebirth" button. The road and the Vault go to tabs. |
| Wardrobe | Nice frames. | Fine. | Show a preview of your chat line and leaderboard row with the frame applied. |
| Chest | Chest art, Open / x5 / all. | 19k-item list (D8). Detail panel empty until a pick. | "Open all" as one celebratory reveal. Default sort by "upgrade for you". |
| Auto-Eat | Clear. | Rules text first. | Put "Fill to max" as one button per slot. |
| Village | The painted isometric map is a highlight. | On desktop the map is a 400 px tile between two text columns. "Plot" reads as Czech "fence". "Newcomers 13/11 over the cap" looks like an error. | Map full width on desktop, panels as drawers. Rename "Plot" to "Empty lot". Show "Inn full" as a calm state. |
| Crafting | Ready count, material bars. | Two parallel actions per recipe (Craft / Put to work) with equal weight. | Make "Put to work" the default for idle characters. |
| Forge | Clear Reroll vs Refine. | Empty right panel until a pick. | Pre-select the weakest worn piece. |
| Bloodline | Strong banner, three-step explainer. | Two stat vocabularies (D9). | Rename, and show the child preview as a card with portraits. |
| Codex | Clear levels and kills. | Unencountered rows take full height. | Silhouettes in a grid; tap for detail. |
| World Boss | Rich, the duel is excellent. | Long page below the button. | Keep the duel. Fold milestones and rules. |
| World Boss duel | **The best screen in the game.** | None of note. | Use it as the template. |
| Dungeon | Three gate paintings. | Locked state is a big empty panel with one line of text. | Show what each gate pays and the unlock as a progress bar to Shadow Lynx. |
| The Delve | Gate, cap and records. | Centred column, empty sides on desktop. | Show the 8 floors as a vertical shaft with your best floor marked. |
| Expeditions | "Claim all and send again" is a great one-tap. | Fine. | Show a small map with the party walking and a countdown. |
| Nav | Deep content. | 4,800 px. Spirits, banes, frames, workshop and research on one page. | Tabs: Descend / Workshop / Research / Records. |
| Market | Clean. | Empty with 22 players. | Hide until N listings, or seed NPC orders. |
| Guild | Banner. | 1/10 members, nothing to do alone. | Show the "guild of one" goals (solo donations, buffs) or hide until 2 members. |
| Community / Friends | Simple. | Empty. | Suggest players from leaderboards ("Add Tomda"). |
| Progress (Book of Deeds) | "Closest to done" is good. | Count mismatch (D4). Locked quest steps shown first. | Fix the count. Put claimable items first. |
| Settings | Grouped, clear. | Fine. | - |
| More sheet | Grouped by colour. | 20 tiles plus badge 49. | Show only unlocked tiles. Group "This week" (Boss, Delve, Nav) apart from "Always" (Village, Forge). |

### 2.4 Retention and "hook" proposals

Ordered by value per effort. They respect the player: no paid timers, no
fake scarcity, no loss-aversion tricks on real money.

**First session (the biggest lever, all low effort)**

1. Pre-stocked larder and an auto-started first fight (D1). The first screen
   shows a fight and damage numbers.
2. **First level in under 60 s, first drop in under 2 min.** Make the
   tutorial monster (Field Mouse) die in about 3 s at level 1, or give level 1-5
   a hidden XP multiplier. Balance decision: it needs a measurement (bot run
   of the first 30 minutes) before and after.
3. A visible "first 10 steps" checklist with a reward at the end (an Epic
   weapon or a pet). The funnel telemetry exists (`FunnelRecorder`); read
   where real players stop before choosing which step to fix.

**Every session**

4. **Session-end summary as a reward screen**, not a log: big numbers, one
   highlight item, "next goal: 3 kills to level 23".
5. **Variable rewards on a schedule players can see**: a "lucky hour" each
   day when drops are x2 (announced on Home), a daily "bounty monster" worth
   a chest.
6. **Near-miss visibility**: "Next: 87% to Mastery 10", "2 more kills for the
   codex level". Show the nearest three bars on Home.

**Returning (needs push)**

7. **Configure push (FCM).** Notify only on real events the player asked for:
   expedition back, world boss revealed, larder empty, chest full. Without it
   nothing brings a player back.
8. **Offline cap as a reason to return**: "Your characters stopped after 12 h"
   is already true. Say it in the push: "Your village is full - collect".

**Long term**

9. **Personal records per life** (fastest to 50/100, proposed 2026-11-13).
   It turns every rebirth into a race against yourself.
10. **Collection pages with silhouettes**: pets, frames, titles, codex. Each
    shows the "?" slots left. Collectors return for the last slots.
11. **Asynchronous social**: a weekly "best ancestor" showcase, gifting a
    chest to a friend, guild goals that count solo play.

---

## Part 3 - Proposed order of work

Owner decisions are marked. Per the working rules, balance and economy items
need a measurement and the owner's yes before code.

| Order | Item | Size | Needs owner |
|---|---|---|---|
| 1 | D1 starter larder + risk-aware Fight button | S | Yes (onboarding design) |
| 2 | D2 "step down on death" on by default | S | Yes (default behaviour) |
| 3 | D4, D5, D11 copy and display fixes | XS | No |
| 4 | D3 income window | XS | No (but it lowers rewards by up to 14%: tell players?) |
| 5 | Push notifications (FCM + client register) | M | Yes (Firebase project) |
| 6 | First-session pacing measurement, then tuning | M | Yes (balance) |
| 7 | Hero in the fight card + staged level-up / rare drop | M | No |
| 8 | D9 aptitude rename | S | Yes (naming) |
| 9 | Rebirth and Nav split into tabs; rules behind "i" | M | No |
| 10 | D6 generated REST types | M | No |
| 11 | Hide or seed the empty social screens | S | Yes |
| 12 | D8 production chest-size query, then auto-salvage default | S | Yes |

## Addendum - verification and fixes (2026-12-09, later the same evening)

The owner approved items 3 and 4 for work, with item 4 to be **verified
before any code changed**, and deferred items 1 and 2 until tonight's bot
measurement. Branch `claude/audit-fixes-2026-12-09`, not pushed.

### D3 - income window: confirmed, and wider than reported

- **The challenge to the finding.** Eight calendar dates can be exactly 168
  hours if the window ends at today's midnight. So the question was where the
  window really ends.
- **What the code does.** `GoldLedger.RecordIncomeAsync` and the checkpoint's
  tally write each row under the **current** UTC date
  (`DateOnly.FromDateTime(GameClock.UtcNow)`), so today's row grows all day.
  `Day >= today - 7` is inclusive. The rows therefore cover
  `[00:00 UTC seven days ago, now)`, which is `168 + h` hours, where `h` is
  the hours elapsed today. They were divided by a flat 168.
- **Result.** Income was overstated by `h/168`: 0% at 00:00 UTC, 7.1% at
  noon, 14.3% just before midnight. It is not "192 hours always": it is
  `168 + h`.
- **A second copy.** `LootChestEngine.GoldPerMinuteAsync` (chest gold,
  expedition slot and provision prices) had the same window and the same
  flat divisor. The audit missed it.
- **Fix** (`95129fe3`). `GoldRewardScale.WindowStart` and `WindowHours`
  (`168 + h`) are the one definition, and both measures use them.
- **Impact.** New value = old x `168/(168+h)`. Future rewards and those
  prices drop by 0% at 00:00 UTC, 6.7% at noon and up to 12.5% before
  midnight. The average over a day is 6.5%. Nothing already paid is touched.
  Affected: world boss milestones and the Sunday payout, Gold dungeon,
  daily login gold, Chronicle pass gold, Nav payouts, loot chest gold,
  expedition slot and provision prices. The prices fall, which is in the
  player's favour.
- **Not changed, on purpose.** An account younger than seven days still has
  its sum divided by the full window, so it reads low. That is the existing
  design: the 20,000 floor covers it.

### D4 - quest count: confirmed, display-only

The server's definitions were already one and correct: `Done` counts a done
step, claimed or not; `Claimed` counts only rewards taken. Home showed `Done`
and the Book showed `Claimed`. Both now show `Done`, plus "N to claim"
(`785596ca`).

### D9 - Fortune: confirmed for the aptitude; partly overstated

- The attribute (internal LCK) and the aptitude (internal Fortune) are
  **intentionally different numbers** from different systems. Both add loot
  luck as separate terms in `CombatLootEngine`. So only the aptitude's
  **display** name moved, to **Dolya** (DOL). Fields, columns, wire and
  calculations are unchanged (`98a96622`). The name is one constant in
  `aptitudes.ts` plus `BreedingAptitudes.NameOf`, pinned together by a
  mirror test. Changing it again is a one-line edit on each side.
- **Overstated:** "STR/DEX/CON/LCK still appears 31 times in the client" is
  true for the source, but 30 of those are internal keys a player never
  sees. Only the Wiki search title was visible. It is fixed.
- **New finding, fixed after the owner chose the recommendation:** the
  milestones were renamed, not the tree nodes (a node has an icon, a card and
  saved loadouts; a milestone is a row on the attribute panel). Display names
  only. `PermanentBonusNameTests` compares milestones, both trees and traits
  loosely (case, apostrophes, trailing plural); it found an eleventh pair,
  Heavy Hands / Heavy Hand, and two traits named like Hearth nodes (Quick
  Hands, Green Thumb, now Nimble Fingers and Forager's Eye). Dungeon perks
  still share names (Keen Eye, Second Wind, Evasion, Bastion) and are left
  out on purpose: they last one run and their card says what they do.
- **Original finding:** ten attribute milestones share
  their name with a skill tree node that does something else. They are
  Sunder, Executioner, Titan's Grip (Might); Keen Eye, Flurry (Finesse);
  Ironhide (Vigour); Scavenger, Golden Touch, Fortune's Favour (Fortune), all
  shared with War tree nodes; and Prospector, shared with a Hearth node. For
  example, "Golden Touch" is +8% gold at Fortune 200 and +20% gold as a War
  node.

### D10 - rarity: no defect

The order and names match the server everywhere (`RARITY_TIER_NAMES` equals
`CombatLootEngine._tierNames`, displays index by tier, the Vault lists rarest
first). The client also copied the drop shares by hand. Both lists matched
but nothing guarded them; `serverMirrors.test.ts` now does. Presenting the
14 tiers in colour bands is still a proposal, not built.

### Not done, by decision

D1 (starter larder, risk-aware Fight) and D2 (step down on death by default)
wait for the overnight bot measurement and a separate decision.

## Limits of this audit

- Only the dark scheme, two widths. The light scheme and tablet were covered
  by the 2026-11-30 re-score.
- Character's Stats and Work tabs, Forge Fusion, Market with listings, a guild
  with members, the event shop (the sweep did not open it) and Android
  WebViews were not captured.
- No production data was read. Every production claim is from earlier
  documents and is dated there.
- The code was read selectively, where a screen looked wrong, plus targeted
  greps for classic defects. It is not a line-by-line review of 9 MB.
