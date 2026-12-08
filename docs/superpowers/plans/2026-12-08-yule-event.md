# Yule: The Long Night — seasonal event 2 (plan)

Status: DRAFT, awaiting owner approval (2026-12-08).
Branch: `claude/yule-event`, worktree `../IdleHra-yule`, cut from `origin/main` 93def158.
Predecessor: `2026-10-09-samhain-event.md` (event 1). Content proposal: the owner's
Yule/Karachun draft, 2026-12-08.

## 1. Goal

Ship the second seasonal event, Yule (Celtic Yule + Slavic Kračun, the longest
night), on the machinery Samhain built, and on the way turn that machinery from
"Samhain with an id" into "any event". The second half is the real work: every
Samhain-specific name, text, picture and reward is still written straight into
the code, and a Yule built as a copy beside it would be the codebase's dominant
bug class (two copies of one truth) twice over.

Not in scope: village event decorations (Christmas tree etc.). The village
package orders them last (cards -> decorations -> paths -> events), and the
decoration inventory does not exist yet. The refactor below is what they will
stand on.

## 2. What exists and is reused unchanged

- Calendar and phases (`SeasonalEventRegistry.Current`): Live / Grace / None, `ForceLive` for dev.
- Currency on the payload, stamped `Id*100 + CurrencyGeneration` (Yule = 201), zeroed by `Normalise` when the stamp differs. No daily cap. Offline pays only for time inside the event.
- Shop: price taken on the tick, row saved off the tick, refund on any failure (`EventShopTickCoordinator`, `EventShopEngine`). Avatars become `CosmeticItems` with `Source=Event`; `CosmeticRegistry` already loops over every event's shop.
- Pets: permanent, one of each per account, `RareDropOf(eventId)` / `BossPetOf(eventId)` already take the event.
- Boss clears: `seasonal_boss_clears` keyed by (PlayerId, EventId, Tier), so Yule starts with no clears.

**No migration and no wire-struct change are needed.** That is deliberate: the
unmerged village branches carry two migrations (`AddVillageBuildQueue`,
`AddVillageLayout`), and a third on this branch would conflict in
`FolkIdleDbContextModelSnapshot.cs`. If something below turns out to need a
migration, stop and re-plan.

## 3. Owner decisions

D1-D7 APPROVED as proposed (owner, 2026-12-08). D6 resolved: the avatar is
renamed "Mari Lwyd Mummer" (`avatar_yule_mari_lwyd_mummer`); the pet keeps "Mari Lwyd".
D8-D11 APPROVED (owner, 2026-12-08): D8 tree in the header beside the wallet / phone event strip; D9 gift table as proposed; D10 Old Man Frost REPLACED by Oak King (`avatar_yule_gift_oak_king`, the Holly King's counterpart, oak crown and the golden light of the solstice) because it duplicated the shop's Frost Seer; D11 window 24.12 00:00 to 26.12 23:59 UTC.

| # | Decision | Proposal |
|---|---|---|
| D1 | Dates | Live 2026-12-14 00:00 UTC to 2027-01-04 00:00 UTC (21 days), grace 3 days to 2027-01-07. Deploy on 2026-12-13 (Samhain lesson: a Start after the deploy left `/api/v1/event` null). |
| D2 | Earning | Samhain's final rates: kill 0.5%, harvest 0.1%, offline factor 1.0, no cap. |
| D3 | Prices | Avatar 1,000, pet 3,000. Shop 8 + 5 = 23,000. |
| D4 | Boss | Samhain's ladder unchanged: tier N = region N boss at its first-clear wall, tier 6 = region 5 with **+35% attack** and +50% HP (the current measured value, raised from the draft's +20% on 2026-10-29), unlimited attempts, first clear pays. Diamonds 10/15/20/20/25/30 (120), gold 25k/75k/200k/500k/1M/2M, embers 250-1,500 (5,250). |
| D5 | Rare pet | Mari Lwyd at 1 in 20,000 per ember (the Witch's odds). |
| D6 | Name clash | "Mari Lwyd" is both the rare pet and an avatar in the draft. Keep both, or rename the avatar (e.g. "Mari Lwyd Mummer")? |
| D7 | Samhain lore reuse | Samhain's pets stay buyable only in Samhain. Yule's shop sells only Yule items. |

## 4. Content (from the owner's draft)

- Event: id 2, key `yule`, name "Yule: The Long Night", currency "Hearth Embers".
- Boss: **Karachun, Lord of the Long Night**; mail sender "Karachun". Titles: tier 3 `yule_hearth_keeper` "Hearth-Keeper", tier 6 `yule_winters_end` "Winter's End". Tier 6 pet: Rimeclaw.

Pets:

| Id | Name | Source | Bonus |
|---|---|---|---|
| `pet_badnjak_sprite` | Badnjak Sprite | Shop | +5% GatherSpeed |
| `pet_turon_calf` | Turoň Calf | Shop | +5% MaxHp |
| `pet_wren_king` | Wren King | Shop | +5% DropChance |
| `pet_koleda_goat` | Koleda Goat | Shop | +5% Gold |
| `pet_holly_hound` | Holly Hound | Shop | +5% Damage |
| `pet_mari_lwyd` | Mari Lwyd | Rare drop | +8% Xp, +8% GatherYield |
| `pet_rimeclaw` | Rimeclaw | Boss tier 6 | +10% WorldBossDamage, +10% CritDamage |

Avatars (`avatar_yule_*`): holly_king, perchta, turon_mask, mari_lwyd_mummer, frost_seer,
druid, snow_maiden, fiend.

Theme: midnight blue `#0b1320`, ice `#7dd3fc`, amber `#f59e0b` for buttons and
currency. Loading screen: snowy oak forest under a full moon, burning Badnjak in
front, Karachun's silhouette far off. Chest stage: snowy clearing at night,
faint aurora, frosted rune stones. Intro text as in the draft.

`PowerCeilingTests` must still pass: a character carries one pet's bonuses (two
after five rebirths), and none of these exceeds the existing +10% boss pet.

## 5. Step 1 — server refactor (no behaviour change for Samhain)

1. `SeasonalEventDefinition` gains `AvatarPrice`, `PetPrice`, `ArtFolder`
   (`Events/samhain`), `CurrencyArt`, and a `Boss` record: `Name`,
   `SenderName`, `Art`, `Tiers`, and the mail texts (`FirstClearText(tier)`).
   Samhain's values move into its definition exactly as they are.
2. `SeasonalBossRegistry` becomes a set of helpers over `SeasonalEventDefinition.Boss`
   (`Find(event, tier)`, `BossMonsterIdFor(event, tier)`, `Validate`).
   `SimulationEngine.TryGetSeasonalBoss` and the other callers (about six) read
   the CURRENT event's boss. The payload stores only the tier, so a fight that
   is still armed when an event ends must disarm cleanly - write a test for it
   before changing the callers.
3. `SeasonalBossEngine`: sender and texts come from the definition.
4. `PetRegistry.Shop()` and the shop/avatar helpers take the event (id and
   art folder) instead of the Samhain constants.
5. `GET /api/v1/event` and `GET /api/v1/seasonal-boss` add `BossName`,
   `BossArt`, `CurrencyArt` (REST JSON, not a packet, so no
   `generate:protocol`).
6. Guard: a test asserts that no two events overlap (Start..ShopClose) and
   that shop ids are unique across all events. Samhain's existing tests must
   pass untouched.

## 6. Step 2 — server content

Yule definition, 7 pets, 2 titles, boss tiers and texts, as in section 4.
`CurrencyGeneration: 1`. Tests: Yule rolls currency only inside its window,
its rare pet is Mari Lwyd, its boss pays its own titles and Rimeclaw, and a
Samhain clear does not unlock a Yule tier.

## 7. Step 3 — client refactor and content

Files that name Samhain today: `seasonalEvent.ts`, `eventTheme.ts`,
`chestOpening.ts`, `EventChip.svelte`, `EventIntro.svelte`,
`SeasonalBossPanel.svelte`, `SeasonalFightWindow.svelte`, `Combat.svelte`,
`EventShop.svelte`, `wikiData.ts`, `pets.ts`, `commandResults.ts` (69/70),
`public/boot.js`, `app.css`.

1. Boss name and art, and currency art, come from the server's JSON.
2. `eventThemeKey(id)`: the wire carries only `SeasonalEventId`, so a
   number-to-key map is unavoidable. Keep it in one place and guard it
   mechanically against the server's list (check how `serverMirrors.test.ts`
   reads the server side and follow it).
3. Lore (story, intro paragraphs) lives in one per-key content module that
   `EventIntro` and `EventShop` read. It is prose, not game data, so the client
   owning it is fine.
4. `boot.js`: an allowlist `['samhain', 'yule']` in place of the single
   comparison, still honouring `folkidle.seasonalLook = off`.
5. `app.css`: `:root[data-event='yule']` tokens, light and dark scheme.
6. `chestOpening.ts`: Yule backgrounds.
7. Result codes 69/70 and the pet source text name the current boss.
8. Wiki: the seasonal page describes "the event that is on", plus Yule's
   rewards. Release notes and the client version bump come LAST (the village
   branch changes the same two files).

## 8. Step 4 — art (Gemini)

Generated with `tools/assets/gemini.mjs` (paid key from
`%USERPROFILE%/skola2025/geminiAPI/apiGEM.txt`, `gemini-3-pro-image`), entries in
`tools/assets/gemini.json`, output to `tools/assets/staging/`, never straight
into the game. Samhain's art is the style reference so the two events match.
Object art is painted on a flat key colour and cut out with `keyout.py`.

| Asset | Count | Target |
|---|---|---|
| Avatars | 8 | 512x512 RGBA webp, `Events/yule/avatars/` |
| Pets | 7 | ~512 high RGBA webp, `Events/yule/pets/` |
| Boss (Karachun) | 1 | ~512 high RGBA webp, `Events/yule/boss/` |
| Currency (ember) | 1 | 512 wide RGBA webp, `Events/yule/currency/` |
| Chest stage | 2 | 1920x1072 and 1080x1935 jpg, `public/chest/bg-*-yule.jpg` |
| Loading screen | 2 | landscape and portrait, avif at the sizes in `public/loading/` |

21 images. At ~$0.134 each, with two variants each and some retries, the budget
is about $6-8. The owner reviews a contact sheet (dark and light floor) before
anything moves into `client/Assets/Images/SpritesWeb/` and `client_web/public/`.
Sprites are served immutable, so a replaced picture needs a new path.

Order: boss + one pet + one avatar first, for a style check; then the rest.

## 9. Verification

- Server suite (Docker), with special attention to `SeasonalEventTests`,
  `SeasonalBossTests`, `PetTests`, `CosmeticTests`, `PowerCeilingTests`,
  `StateUpdatePacketFieldCoverageTests`.
- `npm run build` (ratcheted check), `npm run test`.
- `npm run exercise` with the event forced live (`ForceLive` = 2 through the dev
  endpoint): buy an avatar and a pet, arm tier 1, see the currency move.
  Round-trip what it spends.
- Geometry checks on the event screen (`check:clipping`, `check:touch`).
- Full suite and exercise run overnight (standing rule), on ports 8091+ so
  they do not collide with the village measurement servers.

## 10. Working beside the village work

- Only this worktree. Not the main checkout (owner's uncommitted files), not
  the village worktrees.
- `dotnet build` works here while a village server runs (the hook blocks only
  the checkout that holds the running exe).
- Expected merge conflicts with `claude/village-map`: `releaseNotes.ts`,
  `client_web/package.json` (version), probably `TitleRegistry.cs` and
  `SeasonalFightWindow.svelte`. Whichever reaches `main` second rebases. Yule
  has a date, so it should go first.

## 11. Timeline (two deploys)

The owner widened the scope (sections 12-13). Everything does not fit before
12-14, and it does not need to: the gift matters on 12-24, and atmosphere can
grow while the event runs. So there are two PRs and two deploys.

**PR A, deploy 12-13 (event core + the look):**

| Day | Work |
|---|---|
| 12-08/09 | Art style check (3 images); server refactor (step 1) |
| 12-10 | Server content + tests; rest of the event art |
| 12-11 | Client refactor + content; Yule palette, snowfall, lights, tree |
| 12-12 | Art import; night: full suite + exercise + check:perf |
| 12-13 | Fixes, PR, deploy |
| 12-14 | Event goes live 00:00 UTC |

**PR B, deploy by 12-20 (the gift + sound):** Christmas Eve gift (server +
present-opening stage), the 4 gift avatars, Yule SFX and music track. Deployed
early but locked by date, opening at 12-24 00:00 UTC.

## 12. The Yule look (owner, 2026-12-08: "not just a colour change - cozy, good mood")

Everything here hangs off `data-event='yule'` on `<html>`, so the game's markup
stays event-agnostic, and everything switches off with the existing
"seasonal look" setting (`folkidle.seasonalLook = off`, honoured by `boot.js`).
Decorations are `pointer-events: none` and must pass `check:overlap`,
`check:safearea` and `check:touch`; animation honours `prefers-reduced-motion`.

1. **Full palette**, not just accents: surfaces, panels, borders, buttons
   (primary, secondary, disabled), header, tabs, inputs, focus ring, chips,
   in both the dark and the light scheme. Midnight blue base, ice highlights,
   warm amber for primary actions and the currency, so the screen is warm
   rather than cold-blue. Contrast checked against the readable floor set in
   design wave 2.
2. **Snowfall**: one lightweight layer (canvas, a few dozen flakes, paused when
   the tab is hidden), fewer flakes on a phone. Budget: `check:perf` at 4x CPU
   throttle must not regress measurably.
3. **String lights** along the header's lower edge: small bulbs in warm colours,
   slow staggered twinkle (CSS only).
4. **Yule tree** in the header beside the wallet (phone: in the event strip),
   with its own blinking lights; tapping it opens the event screen.
5. **Ember glow**: the currency chip flickers softly like a coal; a short
   spark burst when embers arrive.
6. **Frost**: faint frosted corners on panels and modals; the event screen gets
   a hearth background (painted, from the art batch).
7. **Loading screen and chest stage**: the Yule paintings (art batch).
8. **Sound** (PR B): ElevenLabs SFX (works on the Creator plan) - sleigh bells
   when a present opens, a soft chime on embers, paper rustle on unwrap - added
   to `CLIPS` in `audio.ts` and played only while the event look is on. One
   Yule music track in the playlist (`music.ts`), generated with ElevenLabs if
   its music API answers on Creator, otherwise skipped.

D8 approved. Owner note: if snowfall costs frames at 4x throttle, fall back to a
static/CSS layer on weak devices rather than spend pre-deadline time tuning canvas.

## 13. Christmas Eve gift (owner, 2026-12-08)

A present every account can open once on Christmas Eve, opened like unwrapping
a gift.

**Contents (proposal, D9):**

| Item | Amount | Reference point |
|---|---|---|
| Diamonds | 100 | = the login week's day 7, the largest single login prize |
| Gift avatar | 1 of 4, random | exclusive: obtainable only from this present |
| Ancient loot chest | 1 | = login day 7 |
| Epic wardrobe chest | 1 | = login day 6 |
| Hearth Embers | 1,000 | = one avatar; ~10% of an ordinary player's event target |
| Dungeon tickets | 1 per gate | = login day 2's mechanism |

The four gift avatars (D10, names proposed, art via Gemini): **Badnjak Bearer**
(`avatar_yule_gift_badnjak`), **Star Singer** (koledník with the star,
`avatar_yule_gift_star`), **Lucia of the Candles** (`avatar_yule_gift_lucia`),
**Oak King** (the Holly King's counterpart: oak crown, the golden light of the returning sun, `avatar_yule_gift_oak_king`).
Rarity Legendary, bound to the account like the shop avatars.

**Claim window (D11):** the owner said "only on the 24th". In an idle game
many players will not open the game on that exact day, so the proposal is
24.12 00:00 UTC to 26.12 23:59 UTC (the three Christmas days), with the avatars
still labelled as Christmas Eve gifts. Strict 24th-only is one constant.

**How it is built (no migration):**

- Owner condition: gift avatars can never be deleted, sold, listed, salvaged or
  turned into threads, and EVERY grant is written in the same transaction as the
  avatar row - otherwise a half-failed claim pays part and leaves the present
  openable again. Grep every cosmetic removal path and exclude them, with a test.
- The claim is proven by the avatar itself: an account that owns any of the
  four gift avatars has opened its present. The claim locks the
  `PlayerRecords` row `FOR UPDATE` (as `DailyLoginRewardEngine.ClaimAsync`
  does), so a double tap opens one present.
- Off the tick, one transaction, following `DailyLoginRewardEngine.ClaimAsync`
  line for line: diamonds with a `DiamondLedger` label, the avatar row, the
  loot chest (`LootChestEngine.GrantAsync`), the wardrobe chest
  (`CosmeticEngine.InsertChestsAsync`), tickets (`DungeonEngine.AddBonusTicket`).
- Embers are payload-owned, so they cannot be written there: the claim
  enqueues a grant that the tick applies with `SeasonalEventEarning.Grant`
  (the mirror image of the shop's refund queue).
- REST: `GET /api/v1/event/gift` (open? claimed? what is inside, without the
  avatar roll) and `POST /api/v1/event/gift/open` (rolls the avatar, answers
  the contents). The POST holds the account stripe lock like every mutating
  handler.
- Dev: a dev endpoint opens the window out of season, for exercise.

**The opening:** a present on `ChestStage` (which already draws its own light):
a wrapped box with a ribbon under the Yule tree, three taps shake it (bells),
the third pulls the ribbon, the lid flies off, a burst of warm light and
snow, then the contents come out one by one, the avatar last and largest.
The present appears as a glowing box with a badge in the header on the 24th
and stays until it is opened or the window closes.

Tests: claim once (double claim refused), outside the window refused, the
avatar is one of four with a fair roll, every grant lands, embers arrive on
the tick, the claim survives a relogin.

## 14. Art total

21 event images (section 8) + 4 gift avatars + present box (closed and open,
made from one reference so they match) + hearth background for the event
screen = 28 images, about $8-10 with variants.

## Progress, 2026-12-08 afternoon

- PR A (event, theme, art) committed on `claude/yule-event`. All Yule shop art is in except **Rimeclaw** (the boss pet).
- PR B started on the same branch:
  - **Server**: `SeasonalGiftDefinition` on the event, `SeasonalGiftEngine.OpenAsync`, `POST /api/v1/event/gift`, `Gift` in `/api/v1/event`.
    - The gift avatar row, diamonds (ledger label `seasonal_gift`), Ancient loot chest, Epic wardrobe chest and dungeon tickets all go in ONE transaction under the PlayerRecords lock.
    - Embers are the exception: the payload owns the balance. They go through `SeasonalGiftEngine.Currency` and the tick credits them. The endpoint refuses an opening without a live session (409 NoSession).
    - The four gift avatars are Legendary and `Bound`, the one flag every removal path reads.
    - Tests: `SeasonalGiftRulesTests` and `SeasonalGiftPostgresTests` (pays once, four parallel opens pay once, nothing outside the window).
  - **Client**: `EventGift.svelte`, a card on the event screen. Opening it shows a drawn SVG box that shakes, lifts its lid, then reveals the avatar and lists the rewards. The reveal waits for the server's answer.
  - Open: the four gift avatars' art, `yule_gift_avatar_*` in gemini.json (Gemini hit its monthly spend cap twice). Also open: SFX/music, and a badge on the event chip.

## Owner, 2026-12-08 evening

- **Start moved to 2026-12-10 00:00 UTC**, end kept at 2027-01-04 (grace to 01-07): 25 live days. Rates unchanged. Deploy 2026-12-09.
- ElevenLabs SFX and music move to PR B, after the deploy. The present itself ships now, locked to Dec 24-26.
- New: developer theme override `folkidle.devThemeOverride` (yule / samhain / off). Read by boot.js and eventTheme.ts, set from a Settings fold shown in dev builds, to admins, or after `?devTheme=`.
- Browser checks run on our own ports. Never run run-dev.ps1 while the village session runs.
