# Art audit: every cut-out sprite, its state and what was done

The durable record of the sprite review. Each asset gets one row with its
state; once a fix is verified, the row is closed and the asset is not
reviewed again without a new reason.

Rounds so far:
- **2026-12-20**: 296 cut-outs reviewed on the dark tile. 17 repaired
  (dehalo, rim, 3 Gemini redraws), PR #542, live in 1.155.0.
- **2026-12-21**: the same 296 on **both** game tiles (dark `#100d0a`,
  light-theme `#e8dcc0`) at game sizes (items 32/48/72 px, monsters and pets
  52/64/160 px). Added a usage map (is the file referenced by the client, the
  server or the content?) and a near-duplicate search. 8 more repaired.
- **2026-12-22**: 222 sprites cut again from their white-background originals
  with `tools/recut_sprites.py` (settings per file in
  `tools/recut_sprites.json`). See "Re-cut 2026-12-22" below; it replaces every
  older repair of those files.

## Re-cut 2026-12-22

**Why the earlier rounds missed it.** They judged the outline. The owner found
white left *inside* the art (between vines, inside a smoke curl, behind a horn),
opaque white where a glow should be, and stair-stepped edges. The first cut
decided per pixel "paper or not", so none of the three could be repaired from
the served file; the originals were clean all along.

**What the tool does.** Removes paper joined to the border and enclosed flat
white, solves the edge's transparency from the colour inside, turns pale glows
into transparent colour, and scales down with premultiplied alpha.
`lift_gamma` lightens art too dark for the game's tile. It replaces the pale
rim, which read as a wire around the item.

**Settings a file may need:** `glow_ink` / `neck` when transparency leaks into a
pale object (silver bar, steel boots), `hole_min` / `hole_mean` when painted
white is taken for paper (frost band).

**Left as served, on purpose:** Malakor, Forest Dryad, Alpha Wolf, Ember
Elemental, Gray Direwolf, Rock Giant and Mountain Bear were redrawn later, so
their originals here are other paintings. Potions, Yule art and world boss
avatars have no white original and no defect was seen on black or magenta.

**Where originals live:** most in `WithWhiteBackground/`. The pet, Halloween,
Chernobog and Black Serpent originals are only on the owner's PC; point
`FOLKIDLE_ORIGINALS` at that `client/Assets/Images`. Without them the tool says
so and leaves those files alone.

**Do not run `tools/fix_sprites.py` or `clean_sprites.py` on these files**: both
start from the old cut.

The item tile changed too (`ItemIcon.svelte`): it is lit from the middle, and
the small one no longer has a tier badge over the picture.

## Method (rerun)

Scripts are in the session scratchpad; the steps are what matters.
1. **Usage.** Every `SpritesWeb/**/*.webp` is looked up in
   `sprites.generated.ts`, in `client_web/src`, in `server/GameData` and in
   the server code.
2. **Metrics** for each cut-out:
   - fill and centring;
   - share of pale and of dark edge pixels;
   - opaque rectangle (an uncut background);
   - the luminance gap between the subject's outline and each tile at 48 px.
3. **Near-duplicates:** the mean difference of 24 px thumbnails, mirrored
   too.
4. **Contact sheets** per category on both tiles. Every flag was judged by
   eye. The luminance metric misses hue: the green viper scores low and reads
   fine.
5. **Fixes** use `tools/fix_sprites.py` on single files, recorded in its
   RECORD. Never a full `clean_sprites.py` run.
6. **Since 1.155.0 (#544)**, a changed web copy gets a new URL through
   `SPRITE_VERSIONS`. Run `npm run generate:sprites` after a fix, or
   `check:sprites` fails in CI.

## Findings 2026-12-21

**Fixed (rim):**
- Wild Boar (radius 3): a region-1 monster that every new player meets; it
  was the darkest sprite in the game on the dark tile.
- The five dark-brown Shadow Hunter pieces: breeches, cowl, treads, vest,
  bracers.
- Acatia fishing rod.
- Ironbark brew (the normal one; the strong one already has a gold glow).

**Checked and left alone:**
- Strong potions are not copies of the normal ones: each has a gold glow,
  visible from 48 px.
- Fishing rods, pickaxes and bows of neighbouring tiers are close in shape.
  That is how the tier ladders were drawn, and the name and tier say which
  is which. Not a defect.
- The black pets (Hugin, Cu Sidhe, Cait Sidhe, the Samhain cat and wolf pup)
  are dark by design. They read at pet sizes.
- The Region-5 monsters share a dark violet palette. They differ in
  silhouette and none falls below the readability floor.
- Avatar portraits (Rebirth, Chronicle, World Boss, event masks) are framed
  squares on purpose.
- Skill icons (102) are framed art. They are consistent and none is a
  duplicate.

**Unused: 12 files** (cooked dishes, merged ores, duplicate potion pictures in
`Materials&rest`). No code or content refers to them. They are not shown, so
no work is needed; deleting them is housekeeping, not a fix.

**Missing art: 24 items** (`sprites.missing.txt`, all `mat_*` monster drops).
They render as two initials in every loot list. This is the largest visible
gap that is left. Drawing them needs Gemini, which needs the owner's approval
of the spend. `docs/art_backlog.md` tiers A-C rank them.

**Theme (owner, 2026-12-21): not a defect.** FolkIdle draws on the folklore
of the peoples and communities of Europe, not on Slavic myth alone. Celtic
and Norse names (cait_sidhe, cu_sidhe, hugin, nisse, the Samhain masks) are
there on purpose. Do not flag folklore-origin names in later audits.

**Backgrounds (37) and frames (24)** were checked on contact sheets, not by
metric. They are painted scenes and rings, not cut-outs.
- Backgrounds: no defects. `login_valley.webp` is the uncompressed twin of
  `login_valley_q55.webp`. Only q55 is referenced (Login.svelte,
  index.html preload), so the twin is unused, like the 12 files above.
- Frames: `frame_ember_rune`, `frame_iron_band` and `frame_knotwork` are
  dim on the bare dark tile. In the game a frame always rings a portrait,
  which gives its inner edge the contrast. They are recorded as minor and
  are not fixed. Look again only if a player reports a frame that does not
  show.

## Every cut-out

Contrast is the mean luminance gap between the outline and the tile at 48 px
(higher = clearer).

| Category | Asset | Status | Fix / note | Contrast dark | Contrast light |
|---|---|---|---|---|---|
| Characters | Bes_Female | ok |  | 49.0 | 122.7 |
| Characters | Bes_Male | ok |  | 44.7 | 129.2 |
| Characters | Draugr_Female | ok |  | 60.2 | 115.2 |
| Characters | Draugr_Male | ok |  | 57.8 | 117.4 |
| Characters | Human_Female | ok |  | 36.2 | 142.0 |
| Characters | Human_Male | ok |  | 39.4 | 133.5 |
| Characters | Leshy_Female | ok |  | 46.6 | 118.2 |
| Characters | Leshy_Male | ok |  | 40.7 | 131.2 |
| Characters | Vila_Female | ok |  | 37.9 | 135.3 |
| Characters | Vila_Male | ok |  | 58.6 | 104.8 |
| Characters | Vodnik_Female | ok |  | 68.0 | 100.3 |
| Characters | Vodnik_Male | ok |  | 56.4 | 114.8 |
| Chronicle | morana_avatar | ok |  | 86.8 | 120.1 |
| Chronicle | morana_pet | ok |  | 105.1 | 65.8 |
| Chronicle | veles_avatar | ok |  | 34.0 | 173.3 |
| Chronicle | veles_pet | ok |  | 51.3 | 121.7 |
| Events/samhain | banshee | ok |  | 62.4 | 114.3 |
| Events/samhain | black_cat | ok | dark by design (black animal); readable at pet sizes | 26.2 | 147.5 |
| Events/samhain | cailleach | ok |  | 59.0 | 104.6 |
| Events/samhain | dullahan | ok |  | 48.8 | 131.9 |
| Events/samhain | ghostie | ok |  | 77.5 | 89.4 |
| Events/samhain | jack_o_lantern | ok |  | 53.6 | 122.2 |
| Events/samhain | mini_vampire | ok |  | 34.0 | 137.7 |
| Events/samhain | pixie | ok |  | 62.1 | 106.4 |
| Events/samhain | pooka | ok |  | 37.7 | 142.0 |
| Events/samhain | pumpkin | ok |  | 36.3 | 139.4 |
| Events/samhain | pumpkin | ok |  | 38.2 | 150.4 |
| Events/samhain | skeleton | ok |  | 33.2 | 156.4 |
| Events/samhain | skeleton_dog | ok |  | 44.9 | 126.1 |
| Events/samhain | vampire | ok |  | 39.7 | 147.2 |
| Events/samhain | werewolf | ok |  | 23.0 | 158.7 |
| Events/samhain | witch | ok |  | 32.2 | 135.9 |
| Events/samhain | wolf_pup | ok | dark by design (black animal); readable at pet sizes | 31.7 | 138.2 |
| Events/yule | badnjak_bearer | ok |  | 77.8 | 115.0 |
| Events/yule | badnjak_sprite | ok |  | 75.2 | 99.3 |
| Events/yule | druid | ok |  | 69.8 | 115.3 |
| Events/yule | ember | ok |  | 62.1 | 104.9 |
| Events/yule | fiend | ok |  | 21.4 | 161.1 |
| Events/yule | frost_seer | ok |  | 89.4 | 106.0 |
| Events/yule | hearth | ok |  | 35.7 | 171.1 |
| Events/yule | holly_hound | ok |  | 109.7 | 65.1 |
| Events/yule | holly_king | ok |  | 39.4 | 151.4 |
| Events/yule | karachun | ok |  | 77.9 | 95.9 |
| Events/yule | koleda_goat | ok |  | 109.8 | 66.9 |
| Events/yule | lucia | ok |  | 114.9 | 71.8 |
| Events/yule | mari_lwyd | ok |  | 109.9 | 65.7 |
| Events/yule | mari_lwyd_mummer | ok |  | 87.5 | 92.1 |
| Events/yule | oak_king | ok |  | 102.0 | 85.9 |
| Events/yule | perchta | ok |  | 129.1 | 61.0 |
| Events/yule | rimeclaw | ok |  | 119.4 | 51.8 |
| Events/yule | snow_maiden | ok |  | 115.1 | 68.0 |
| Events/yule | star_singer | ok |  | 97.7 | 81.4 |
| Events/yule | turon_calf | ok |  | 68.3 | 109.3 |
| Events/yule | turon_mask | ok |  | 33.7 | 145.9 |
| Events/yule | wren_king | ok |  | 111.2 | 66.3 |
| Locations/01 | Alpha Wolf | ok |  | 30.3 | 144.2 |
| Locations/01 | Birch Log | ok |  | 79.7 | 84.1 |
| Locations/01 | Birch Tree | ok |  | 77.8 | 87.5 |
| Locations/01 | Birch Twig | ok |  | 79.3 | 92.4 |
| Locations/01 | Copper | ok |  | 36.8 | 140.3 |
| Locations/01 | CopperMalachiteOre | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 29.3 | 138.2 |
| Locations/01 | Field Mouse | ok |  | 26.5 | 146.8 |
| Locations/01 | Golden Birch Log | ok |  | 47.0 | 129.6 |
| Locations/01 | Golden Birch Twig | ok |  | 125.7 | 51.2 |
| Locations/01 | Golden Chamomile | ok |  | 65.2 | 110.9 |
| Locations/01 | Horned Rabbit | ok |  | 21.3 | 154.6 |
| Locations/01 | Malachite | ok |  | 40.8 | 133.6 |
| Locations/01 | Meadow Viper | ok |  | 18.4 | 160.6 |
| Locations/01 | Roasted Perch | ok |  | 46.1 | 130.7 |
| Locations/01 | Shimmering Trout | ok |  | 36.5 | 136.4 |
| Locations/01 | Sunlit Perch | ok |  | 62.5 | 111.2 |
| Locations/01 | Viper Venom Elixir | ok |  | 58.1 | 114.7 |
| Locations/01 | Wild Boar | fixed 2026-12-21 | rim r3 | 15.1 | 157.9 |
| Locations/01 | Yarrow | ok |  | 62.6 | 99.9 |
| Locations/02 | Ancient Eel | ok |  | 33.4 | 135.5 |
| Locations/02 | Defensive Shield Potion | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 47.8 | 122.1 |
| Locations/02 | Forest Dryad | ok |  | 44.3 | 119.2 |
| Locations/02 | Golden Willow log | ok |  | 70.5 | 100.6 |
| Locations/02 | Golden Willow twig | ok |  | 73.3 | 101.3 |
| Locations/02 | Gray Direwolf | ok |  | 33.0 | 143.2 |
| Locations/02 | Hematite | ok |  | 33.2 | 138.6 |
| Locations/02 | Iron bar | ok |  | 46.5 | 126.9 |
| Locations/02 | IronHematitOre | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 38.6 | 134.7 |
| Locations/02 | Marsh Mallow | ok |  | 119.1 | 49.1 |
| Locations/02 | Moss Bass | ok |  | 33.7 | 140.6 |
| Locations/02 | Mountain Bear | ok |  | 26.4 | 149.5 |
| Locations/02 | Shadow Lynx | ok |  | 26.2 | 146.1 |
| Locations/02 | Thorny Vine | ok |  | 30.4 | 139.4 |
| Locations/02 | Viper Stew | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 41.2 | 134.7 |
| Locations/02 | Willow log | ok |  | 18.3 | 154.4 |
| Locations/02 | Willow tree | ok |  | 32.9 | 132.1 |
| Locations/02 | Willow twig | ok |  | 33.5 | 141.5 |
| Locations/02 | Wisp Moss | ok |  | 66.4 | 98.9 |
| Locations/03 | Absidian | fixed 2026-12-20 | rim | 39.5 | 132.7 |
| Locations/03 | Acacia | ok |  | 39.4 | 127.8 |
| Locations/03 | Acatia log | ok |  | 37.0 | 130.6 |
| Locations/03 | Acatia twig | ok |  | 45.0 | 125.3 |
| Locations/03 | Ashen Basilisk | ok |  | 34.6 | 143.1 |
| Locations/03 | Bear stew | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 42.2 | 133.8 |
| Locations/03 | Desert Crab | ok |  | 42.7 | 130.8 |
| Locations/03 | Dragons Blood Sage | ok |  | 48.5 | 126.9 |
| Locations/03 | Ember Elemental | fixed 2026-12-20 | redrawn (Gemini) | 41.0 | 130.5 |
| Locations/03 | Golden Acatia log | ok |  | 79.2 | 86.3 |
| Locations/03 | Golden Acatia twig | ok |  | 68.2 | 100.6 |
| Locations/03 | Hellfire Salmon | ok |  | 26.7 | 142.9 |
| Locations/03 | Lava Carp | ok |  | 29.2 | 147.0 |
| Locations/03 | Magma Wyrm | ok |  | 53.9 | 114.5 |
| Locations/03 | Sandstone Golem | ok |  | 59.5 | 107.6 |
| Locations/03 | Sulfur | ok |  | 89.6 | 77.6 |
| Locations/03 | Thyme | ok |  | 49.4 | 120.1 |
| Locations/03 | vampiric lifesteal potion | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 49.6 | 122.2 |
| Locations/03 | volcanic sulfur | ok |  | 51.1 | 119.1 |
| Locations/04 | Cobalt bar | ok |  | 65.4 | 103.6 |
| Locations/04 | Cobalt&Silver ore | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 83.8 | 84.8 |
| Locations/04 | Frost Cod | ok |  | 81.2 | 85.9 |
| Locations/04 | Frost Lichen | ok |  | 113.6 | 57.0 |
| Locations/04 | Frost Titan | ok |  | 84.1 | 85.1 |
| Locations/04 | Frostpine | ok |  | 99.8 | 61.4 |
| Locations/04 | Frostpine log | ok |  | 140.8 | 30.8 |
| Locations/04 | Frostpine twig | ok |  | 105.5 | 59.0 |
| Locations/04 | Glacial Wraith | ok |  | 98.0 | 67.0 |
| Locations/04 | Glacier Halibut | ok |  | 76.7 | 88.7 |
| Locations/04 | Golden Frostpine log | ok |  | 118.7 | 48.9 |
| Locations/04 | Golden Frostpine twig | ok |  | 113.7 | 49.7 |
| Locations/04 | Ice Bat | ok |  | 103.4 | 69.4 |
| Locations/04 | Rock Giant | fixed 2026-12-20 | redrawn (Gemini) | 61.4 | 112.1 |
| Locations/04 | Sea Kale | ok |  | 71.1 | 99.9 |
| Locations/04 | Silver bar | ok |  | 110.7 | 59.4 |
| Locations/04 | Snowy Yeti | ok |  | 85.7 | 84.5 |
| Locations/04 | resistance potion | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 76.0 | 89.7 |
| Locations/04 | yeti meat platter | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 69.3 | 100.1 |
| Locations/05 | Astralite crystals | ok |  | 65.4 | 107.3 |
| Locations/05 | Dark Necromancer | ok |  | 37.4 | 128.2 |
| Locations/05 | Darksteel bar | ok |  | 34.7 | 136.1 |
| Locations/05 | DarksteelAstralite | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 91.8 | 75.5 |
| Locations/05 | Death Knight | ok |  | 36.8 | 128.3 |
| Locations/05 | Ebon log | ok |  | 73.5 | 96.7 |
| Locations/05 | Ebon tree | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 46.5 | 122.4 |
| Locations/05 | Ebon twig | ok |  | 57.1 | 114.0 |
| Locations/05 | Emergency Revive | unused | no reference in client, server or content (legacy art, e.g. cooked dishes from before raw-fish food) | 92.7 | 77.6 |
| Locations/05 | Fern Flower | ok |  | 29.8 | 134.7 |
| Locations/05 | Fortress Gargoyle | ok |  | 38.1 | 133.8 |
| Locations/05 | Golden Ebon log | ok |  | 89.2 | 78.1 |
| Locations/05 | Golden Ebon twig | ok |  | 69.9 | 100.0 |
| Locations/05 | Grave Ghoul | ok |  | 37.1 | 130.7 |
| Locations/05 | Malakor | ok |  | 34.2 | 137.0 |
| Locations/05 | Mugwort | ok |  | 104.7 | 69.3 |
| Locations/05 | Spectral Lanternfish | ok |  | 82.6 | 86.8 |
| Locations/05 | Void Ray | ok |  | 79.8 | 88.3 |
| Others | Gem | ok |  | 27.5 | 147.3 |
| Others | Gold | ok |  | 39.8 | 136.3 |
| Pets | backahast | ok | folklore name (Celtic/Norse) - intentional | 58.4 | 102.7 |
| Pets | black_serpent | ok |  | 54.0 | 111.9 |
| Pets | cait_sidhe | ok | dark by design (black animal); readable at pet sizes; folklore name (Celtic/Norse) - intentional | 33.4 | 135.9 |
| Pets | cu_sidhe | ok | dark by design (black animal); readable at pet sizes; folklore name (Celtic/Norse) - intentional | 29.3 | 136.6 |
| Pets | dagdas_cauldron | ok | folklore name (Celtic/Norse) - intentional | 58.5 | 111.4 |
| Pets | hugin | ok | dark by design (black animal); readable at pet sizes; folklore name (Celtic/Norse) - intentional | 27.9 | 143.4 |
| Pets | ignis_fatuus | ok | folklore name (Celtic/Norse) - intentional | 75.1 | 92.3 |
| Pets | kikimora | ok |  | 32.1 | 131.8 |
| Pets | llamhigyn_y_dwr | ok | folklore name (Celtic/Norse) - intentional | 40.1 | 127.4 |
| Pets | nisse | ok | folklore name (Celtic/Norse) - intentional | 45.2 | 123.9 |
| Pets | ogham_monolith | ok | folklore name (Celtic/Norse) - intentional | 42.7 | 124.9 |
| Pets | phoenix | ok | folklore name (Celtic/Norse) - intentional | 53.1 | 110.6 |
| Potions | bossbane_philtre_defensive_potion_consumable | ok |  | 89.3 | 85.1 |
| Potions | fortune_draught_offensive_potion_consumable | ok |  | 101.9 | 75.6 |
| Potions | gatherers_draught_gathering_potion_consumable | ok |  | 69.1 | 103.6 |
| Potions | goldmoss_tonic_offensive_potion_consumable | ok |  | 60.7 | 111.3 |
| Potions | hunt_elixir_offensive_potion_consumable | ok |  | 59.2 | 119.4 |
| Potions | ironbark_brew_defensive_potion_consumable | fixed 2026-12-21 | rim | 44.7 | 124.1 |
| Potions | kupala_night_gathering_potion_consumable | ok |  | 36.4 | 132.9 |
| Potions | strong_bossbane_philtre_defensive_potion_consumable | ok |  | 103.5 | 45.6 |
| Potions | strong_fortune_draught_offensive_potion_consumable | ok |  | 105.2 | 45.7 |
| Potions | strong_gatherers_draught_gathering_potion_consumable | ok |  | 90.1 | 54.0 |
| Potions | strong_goldmoss_tonic_offensive_potion_consumable | ok |  | 82.8 | 67.7 |
| Potions | strong_hunt_elixir_offensive_potion_consumable | ok |  | 82.5 | 67.4 |
| Potions | strong_ironbark_brew_defensive_potion_consumable | ok |  | 78.7 | 70.9 |
| Potions | strong_kupala_night_gathering_potion_consumable | ok |  | 72.6 | 76.4 |
| Potions | strong_swiftroot_tea_defensive_potion_consumable | ok |  | 97.0 | 49.7 |
| Potions | swiftroot_tea_defensive_potion_consumable | ok |  | 81.3 | 97.7 |
| Rebirth | etain | ok |  | 61.8 | 145.1 |
| Rebirth | jarilo | ok |  | 175.0 | 49.9 |
| Rebirth | morana | ok |  | 106.2 | 100.8 |
| Rebirth | vesna | ok |  | 154.7 | 59.1 |
| Tools&Equipment/Magic Weapons | abyssal dark scepter | ok |  | 37.7 | 140.5 |
| Tools&Equipment/Magic Weapons | birch wand | ok |  | 107.7 | 58.3 |
| Tools&Equipment/Magic Weapons | frost staff | ok |  | 86.0 | 84.8 |
| Tools&Equipment/Magic Weapons | magus scepter | ok |  | 73.0 | 97.0 |
| Tools&Equipment/Magic Weapons | moss staff | ok |  | 40.5 | 132.3 |
| Tools&Equipment/Melee weapons | Doom Edge | ok |  | 39.3 | 140.8 |
| Tools&Equipment/Melee weapons | brawler battleaxe | ok |  | 40.8 | 133.7 |
| Tools&Equipment/Melee weapons | broadsword claymore | ok |  | 37.1 | 139.5 |
| Tools&Equipment/Melee weapons | hunter dagger | ok |  | 60.3 | 116.9 |
| Tools&Equipment/Melee weapons | obsidian cleaver | fixed 2026-12-20 | rim | 41.5 | 135.1 |
| Tools&Equipment/Ranged Weapons | Void Shadow longbow | fixed 2026-12-20 | redrawn (Gemini) + rim r5 | 88.7 | 77.9 |
| Tools&Equipment/Ranged Weapons | ashwood shortbow | ok |  | 77.7 | 84.6 |
| Tools&Equipment/Ranged Weapons | glacial crossbow | ok |  | 62.4 | 107.4 |
| Tools&Equipment/Ranged Weapons | recurve bow | ok |  | 51.0 | 116.4 |
| Tools&Equipment/Ranged Weapons | willow longbow | ok |  | 46.6 | 115.1 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | copper_band | ok |  | 45.9 | 126.3 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | linen_boots | ok |  | 53.9 | 121.8 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | linen_hood | ok |  | 76.5 | 99.4 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | linen_pendant | ok |  | 39.6 | 131.9 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | linen_shroud | ok |  | 58.1 | 114.4 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | linen_trousers | ok |  | 62.1 | 110.2 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | linen_wraps | ok |  | 57.9 | 119.0 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | steel_cuirass | ok |  | 31.6 | 145.5 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | steel_gauntlets | ok |  | 38.0 | 135.0 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | steel_greaves | ok |  | 33.9 | 135.6 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | steel_helm | ok |  | 36.1 | 136.3 |
| Tools&Equipment/TIER 1 Chiming Steel Set & Linen Bound Set | steel_sabatons | ok |  | 36.4 | 137.9 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | hunter_amulet | ok |  | 42.1 | 129.7 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | hunter_bracers | fixed 2026-12-21 | rim | 28.9 | 147.7 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | hunter_breeches | fixed 2026-12-21 | rim | 22.1 | 149.3 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | hunter_cowl | fixed 2026-12-21 | rim | 22.5 | 155.3 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | hunter_treads | fixed 2026-12-21 | rim | 24.1 | 147.9 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | hunter_vest | fixed 2026-12-21 | rim | 24.4 | 153.7 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | iron_signet | ok |  | 32.6 | 143.7 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | sentry_boots | ok |  | 35.4 | 142.8 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | sentry_gloves | ok |  | 26.9 | 147.1 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | sentry_hauberk | ok |  | 30.8 | 145.3 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | sentry_helm | ok |  | 36.3 | 137.3 |
| Tools&Equipment/TIER 2 Shadow Hunter & Grizzled Sentry Set | sentry_leggings | ok |  | 31.5 | 144.3 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | magus_circlet | ok |  | 83.7 | 94.9 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | magus_robe | ok |  | 33.8 | 145.7 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | magus_slippers | fixed 2026-12-20 | dehalo | 44.5 | 126.0 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | magus_trousers | fixed 2026-12-20 | dehalo | 46.5 | 131.2 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | magus_wraps | fixed 2026-12-20 | dehalo | 54.0 | 124.3 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | obsidian_claws | ok |  | 65.8 | 117.0 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | obsidian_greathelm | ok |  | 41.0 | 134.4 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | obsidian_greaves | fixed 2026-12-20 | dehalo | 38.4 | 138.4 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | obsidian_loop | ok |  | 35.9 | 142.5 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | obsidian_plate | ok |  | 37.2 | 139.7 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | obsidian_stompers | ok |  | 38.2 | 137.0 |
| Tools&Equipment/TIER 3 Searing Magus & Obsidian Bastion Set | runic_talisman | fixed 2026-12-20 | dehalo | 96.3 | 71.7 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | brawler_grips | ok |  | 57.0 | 118.7 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | brawler_harness | ok |  | 70.0 | 104.9 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | brawler_pants | ok |  | 74.1 | 97.0 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | brawler_pelt | ok |  | 73.9 | 95.1 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | brawler_striders | ok |  | 61.1 | 111.5 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | frost_band | ok |  | 93.8 | 85.2 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | glacial_pendant | ok |  | 132.4 | 45.0 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | monolith_carapace | ok |  | 80.8 | 93.4 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | monolith_fists | ok |  | 101.2 | 73.3 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | monolith_glacier_treads | ok |  | 83.6 | 87.7 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | monolith_guards | ok |  | 77.3 | 96.7 |
| Tools&Equipment/TIER 4 Frost Brawler & Glacial Monolith Set | monolith_visor | ok |  | 76.5 | 90.9 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | doom_chausses | fixed 2026-12-20 | dehalo | 44.3 | 133.0 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | doom_claws | ok |  | 39.3 | 135.8 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | doom_crown | ok |  | 44.5 | 130.4 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | doom_cuirass | ok |  | 59.8 | 116.6 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | doom_gorget | ok |  | 60.7 | 112.9 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | doom_walkers | ok |  | 31.5 | 142.1 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | dread_bulwark_chest | ok |  | 53.4 | 119.2 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | dread_gauntlets | ok |  | 96.1 | 84.1 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | dread_helm | ok |  | 45.7 | 120.8 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | dread_sabatons | ok |  | 103.8 | 75.7 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | dread_signet | ok |  | 42.6 | 133.3 |
| Tools&Equipment/TIER 5 Doom Herald & Eternal Dreadnought Set | dread_tassets | ok |  | 32.3 | 141.9 |
| Tools&Equipment/axes | Acatia axe | ok |  | 32.8 | 137.7 |
| Tools&Equipment/axes | Birch axe | ok |  | 45.7 | 130.3 |
| Tools&Equipment/axes | Ebon axe | fixed 2026-12-20 | rim | 42.9 | 120.6 |
| Tools&Equipment/axes | Frostpine axe | ok |  | 86.7 | 90.2 |
| Tools&Equipment/axes | Glacier pine axe | ok |  | 45.5 | 125.6 |
| Tools&Equipment/axes | Golden Birch axe | ok |  | 61.1 | 113.5 |
| Tools&Equipment/axes | Ironwood axe | fixed 2026-12-20 | rim | 36.9 | 136.1 |
| Tools&Equipment/axes | Normal axe | ok |  | 44.2 | 128.3 |
| Tools&Equipment/axes | Voidbark axe | ok |  | 36.9 | 135.3 |
| Tools&Equipment/axes | Whisper Willow axe | ok |  | 122.0 | 51.5 |
| Tools&Equipment/axes | Willow axe | ok |  | 47.5 | 125.4 |
| Tools&Equipment/fishing rods | Acatia fishing rod | fixed 2026-12-21 | rim | 21.7 | 143.4 |
| Tools&Equipment/fishing rods | Birch fishing rod | ok |  | 100.2 | 65.7 |
| Tools&Equipment/fishing rods | Ebon fishing rod | fixed 2026-12-20 | rim | 37.7 | 125.0 |
| Tools&Equipment/fishing rods | Frostpine fishing rod | ok |  | 72.5 | 92.2 |
| Tools&Equipment/fishing rods | Glacier pine fishing rod | ok |  | 54.7 | 111.1 |
| Tools&Equipment/fishing rods | Golden Birch fishing rod | ok |  | 88.5 | 81.1 |
| Tools&Equipment/fishing rods | Ironwood fishing rod | fixed 2026-12-20 | rim | 30.4 | 139.0 |
| Tools&Equipment/fishing rods | Normal fishing rod | ok |  | 42.5 | 121.3 |
| Tools&Equipment/fishing rods | Voidbark fishing rod | fixed 2026-12-20 | rim | 36.4 | 126.8 |
| Tools&Equipment/fishing rods | Whisper Willow fishing rod | ok |  | 90.1 | 73.7 |
| Tools&Equipment/fishing rods | Willow fishing rod | ok |  | 50.5 | 107.6 |
| Tools&Equipment/pickaxes | Acatia pickaxe | ok |  | 29.5 | 144.4 |
| Tools&Equipment/pickaxes | Birch pickaxe | ok |  | 52.3 | 122.6 |
| Tools&Equipment/pickaxes | Ebon pickaxe | fixed 2026-12-20 | rim | 39.1 | 130.6 |
| Tools&Equipment/pickaxes | Frostpine pickaxe | ok |  | 90.3 | 75.9 |
| Tools&Equipment/pickaxes | Glacier pine pickaxe | ok |  | 69.5 | 100.2 |
| Tools&Equipment/pickaxes | Golden Birch pickaxe | ok |  | 76.9 | 100.2 |
| Tools&Equipment/pickaxes | Ironwood pickaxe | ok |  | 71.1 | 106.7 |
| Tools&Equipment/pickaxes | Normal pickaxe | ok |  | 36.8 | 138.8 |
| Tools&Equipment/pickaxes | Voidbark pickaxe | ok |  | 72.6 | 103.7 |
| Tools&Equipment/pickaxes | Whisper Willow pickaxe | ok |  | 151.8 | 25.9 |
| Tools&Equipment/pickaxes | Willow pickaxe | ok |  | 43.1 | 129.6 |
| WorldBoss | black_serpent | ok |  | 54.0 | 111.9 |
| WorldBoss | black_serpent | ok |  | 75.6 | 131.5 |
| WorldBoss | chernobog | ok |  | 51.8 | 114.7 |
| WorldBoss | chernobog | ok |  | 52.0 | 155.2 |
| WorldBoss | svarog | ok |  | 95.3 | 111.7 |

## Banners painted 2026-12-22

`banner_codex`, `banner_family`, `banner_friends`, `banner_history`,
`banner_household`, `banner_inheritance`, `banner_larder`,
`banner_leaderboards`, `banner_mail` and `banner_wardrobe` were painted in Google Flow (Nano
Banana 3, 4:1, 4096x1024) and scaled to 1440x360 WebP at quality 80. Shared
style: ink outlines, lantern light against teal night, left third calm because
the line of text sits there, no lettering. Home and Gathering have none on purpose:
both open with what the player came to do (tasks 73 and 101).
