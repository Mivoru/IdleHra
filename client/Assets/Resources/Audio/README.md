# Audio clips

**These files are served to the WEB client.** The server links this folder out
at `/audio/<file>` (see `FolkIdle.Server.csproj`) and `client_web`'s
`lib/ui/audio.ts` fetches, decodes and plays them through plain Web Audio.
Keeping one folder rather than a second copy is why the two clients could never
disagree about what a level-up sounds like — and now that the Unity client is
retired, this is simply where the game's sound lives.

**These files are ORDINARY GIT BLOBS, and must stay that way.** They were
tracked in Git LFS until 2026-09-02; git-lfs is not installed on the Oracle
deploy box, so its checkout held 130-byte pointer stubs, the server served
those as `audio/wav`, `decodeAudioData` rejected them and the fallback below
swallowed it. **The game was silent in production for its entire life and
nothing logged a word.** The last rule in `.gitattributes` un-sets the LFS
filter for this directory; `ops/validate_audio.py` (run by CI) and a check in
`server/Dockerfile` both fail if a clip ever comes back as a pointer stub. See
`ops/oracle/README.md`.

The extension **is** part of the name for the web client, unlike Unity's
`Resources.Load`. Everything below is `.wav`.

**A missing clip is survivable by design.** `loadClip` returns null, the caller
plays nothing (or a fallback, see below), and nothing is logged beyond the
browser's own 404. Dropping a file in starts playing it with no code change.
The miss is remembered per session, so an absent clip is fetched once rather
than on every swing.

The **2026-12-08** Yule clips (`yule_*.wav`) and the two Yule loops
(`Music/screen_yule_*.mp3`) are ElevenLabs too. They play only while the
device wears the Yule look: `client_web/src/lib/ui/eventSounds.ts` picks the
clip and `music.ts` swaps the cycle. The `screen_` prefix keeps the loops out
of `/audio/music` and the Settings list.

The **2026-10-31** loot, chest, pet, Forge, birth and building clips were generated
with ElevenLabs too (prompts in `tools/assets/manifest.json`), replacing the
0.25 s `loot_rare_dropped.wav` that was pitched up a semitone per tier.

The **2026-10-29** clips were generated with the ElevenLabs Sound Effects API
and converted the same way; the prompts are in `docs/design/SKILL_TREE_ART.md`.

**What is still MISSING, and how to make it:** see
`docs/AUDIO_REQUIREMENTS.md` - every clip the code already calls and does not
get, the ones worth adding, the music the game has none of, and a sound-design
brief for each so they can be generated and dropped straight in here.

## What exists, and when it plays

The clips marked **2026-09-27** came from the owner's own set
(`D:\FolkIdleSounds`, MP3). They were converted to this folder's format
(44.1 kHz mono 16-bit WAV, which the server route, `ops/validate_audio.py` and
the Dockerfile check all assume), trimmed of leading and trailing silence
(`combat_hit_magic` was 8 s of which 0.9 s was sound), and peak-matched to the
existing mix: quiet for what repeats (a click at -15 dBFS, a miss at -14),
loud for what is rare (the first-clear fanfare at -4).

| File | Raised when |
|---|---|
| `ui_button_click.wav` | Every button press, app-wide (`App.svelte`; opt out with `data-no-click-sound`) - **2026-09-28** |
| `ui_window_open.wav` | A chrono boost starts; Settings' sound check - **2026-09-27** |
| `ui_window_close.wav` | The offline, victory or death card is closed - **2026-09-27** |
| `notification.wav` | The unclaimed-mail count ROSE between two polls - **2026-09-27** |
| `combat_hit_melee.wav` | A landed hit, melee weapon; the world boss strike - **2026-09-27** |
| `combat_hit_ranged.wav` | A landed hit, ranged weapon - **2026-09-27** |
| `combat_hit_magic.wav` | A landed hit, magic weapon - **2026-09-27** |
| `combat_miss.wav` | The player's swing missed - **2026-09-27** |
| `combat_player_died.wav` | The fighting character (slot 1) died, a man - **2026-09-27** |
| `combat_player_died_female.wav` | The same, a woman; sex read from the Hall (`deathSound.ts`) - **2026-09-27** |
| `combat_boss_first_clear.wav` | A boss beaten for the first time - **2026-09-27** |
| `loot_dropped.wav` | A drop below quality tier 10; a mail claim |
| `loot_rare.wav` | A Rare to Epic drop (tiers 4-6), once per burst of drops (`lootFeel.ts`, LootSoundGate) |
| `loot_legendary.wav` | A Legendary or Mythic drop (tiers 7-8), or a cosmetic chest |
| `loot_relic.wav` | A Relic or better drop (tier 9+), or a Legendary cosmetic chest |
| `chest_open_rare.wav` / `chest_open_epic.wav` / `chest_open_legendary.wav` | A loot chest opening, by the chest's tier (Common and Rare share the first) |
| `pet_found.wav` | A new pet's window |
| `forge_reroll.wav` | A Forge fusion, reroll or refine going through |
| `child_born.wav` | A child born on the Breeding screen |
| `building_done.wav` | A village building finishing its upgrade while the Village is open |
| `item_sold.wav` | A chest sale to the vendor - **2026-09-27** |
| `item_equipped.wav` | An equip sent from the Chest or the Character screen - **2026-09-27** |
| `combat_hit_crit.wav` | A critical hit, on top of the weapon's own hit - **2026-10-29** |
| `skill_double.wav` | A Double Strike crit (`FlagDoubleStrike`), at most one skill sound per 250 ms - **2026-10-29** |
| `skill_crush.wav`, `skill_ruin.wav`, `skill_thunder.wav`, `skill_echo.wav`, `skill_perfect.wav`, `skill_riposte.wav`, `skill_last_stand.wav`, `skill_fleece.wav` | Nothing yet: the skill tree rework's phase 2 callouts (`docs/design/SKILL_TREE_ART.md`) - **2026-10-29** |
| `ui_rune_select.wav`, `ui_rune_locked.wav` | A rune tapped on the Skill Tree; a locked or closed one knocks - **2026-10-29** |
| `ui_rune_add.wav`, `ui_rune_confirm.wav` | A level drafted; the draft confirmed - **2026-10-29** |
| `delve_door_open.wav` | A Delve door chosen - **2026-09-27** |
| `crafting_completed.wav` | A craft finished |
| `level_up.wav` | The account level rose - **2026-09-27** |
| `race_unlocked.wav` | A region boss first-kill granted a playable race |
| `achievement_unlock.wav` | An achievement tier crossed |
| `error.wav` | Any rejection surfaced as a toast; the last fallback for a death - **2026-09-27** |
| `dungeon_gate.wav` | A dungeon run starts: the gate opens (DungeonRun.svelte) - **2026-11-01**, ElevenLabs, as are all dungeon_* |
| `dungeon_wave.wav` | Waves 2 to 5 of a run begin (a trembita horn) |
| `dungeon_boss_koschei.wav` / `dungeon_boss_zmey.wav` / `dungeon_boss_babayaga.wav` | The boss of the run appears, one voice each |
| `dungeon_ability.wav` | A boss ability fires (its banner shows) |
| `dungeon_telegraph.wav` | A telegraph opens: swipe now |
| `dungeon_swipe.wav` | One correct swipe or arrow key inside a telegraph; quiet, it repeats |
| `dungeon_dodged.wav` / `dungeon_missed.wav` | A telegraph dodged / the heavy blow of a missed one |
| `dungeon_perk.wav` | A blessing card taken after a dodge |
| `dungeon_victory.wav` / `dungeon_defeat.wav` | The run's end |

`combat_player_hit.wav` and `combat_monster_defeated.wav` were removed
2026-09-28 at the owner's request; a kill is now silent and nothing falls back
to a generic hit.

## What does NOT exist yet, and what plays instead

| File | Plays instead today | Wanted because |
|---|---|---|
| `combat_hit_crit.wav` | The weapon's own hit clip | A crit is a stat players buy and could not hear |

Adding it needs no code change, and `ops/validate_audio.py` deliberately does
not require it. Every other clip above IS required there, and `exercise.mjs`
fails on any audio 404 other than this one.

## Volume and mute

Owned by `client_web/src/lib/ui/audio.ts` and persisted to `localStorage` under
`folkidle.volume` and `folkidle.muted`, driven by the Settings screen. Volume is
a single master `GainNode`; there is no separate music bus, because there is no
music.

## Music

There is none, and no machinery for it either. The Unity `AmbientAudioEngine`
that used to crossfade four tracks went with that client. If music is ever
wanted, it is a new thing rather than a folder to fill.
