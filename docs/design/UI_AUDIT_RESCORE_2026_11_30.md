# UI/UX audit - re-score after the redesign (2026-11-30)

The second pass the owner asked for: the same method as the baseline
[`UI_AUDIT_2026_11_29.md`](UI_AUDIT_2026_11_29.md), on `main` after PRs
#501-#505 plus the PR 5 branch (login wordmark, Wardrobe title). The progress
log [`UI_REDESIGN_PROGRESS.md`](UI_REDESIGN_PROGRESS.md) has what shipped in
each PR and what the brief got wrong.

## Method

The same capture script as the baseline (Playwright over `screens.mjs`,
per-screen WCAG contrast from resolved colours, font-size histogram,
horizontal overflow), at 390x844 and 1366x768 in both schemes, plus the
repo's own `check:contrast` ratchet. One change was needed: the baseline's
"light" pass relied on a missing scheme choice meaning "follow the phone";
since PR 0 it means dark, so both passes now set `folkidle.scheme`
explicitly.

## Scores

| Area | 2026-11-29 | 2026-11-30 | What moved it |
|---|---|---|---|
| Overall visual quality | 6.5 | **7.5** | One brass action colour, a rarity ramp that separates by colour and by frame, readable light-scheme bars, the Chest and Combat layouts fixed. |
| Desktop | 6 | **7** | Chest list 280-416px -> 896px with the detail beside it; Combat rows ~130px -> 67px; page widths in three classes. Home is still three narrow cards with the map last (owner decision). |
| Phone | 6.5 | **7.5** | Chat in the header (one tap, covers nothing), the coach folded after first sight and lower, the slot picker in a sheet, long intros folded on later visits, toasts off the purse. The coach pill still floats above the tab bar. |
| Consistency | 5 | **6.5** | Colour roles with a test that keeps rarity on items; one primary look; one selected-tab look on every row; one bar track per scheme. The 612 literal font sizes and the hand-rolled tab markup are still there (styled alike, not yet one component). |
| UX and clarity | 6 | **7** | Candidates in the slot picker say what wearing them changes; chest odds are a table; disabled actions look disabled; saturated prices are a dash. |

## Measurements

| Measure | Before | After |
|---|---|---|
| Low-contrast text, light scheme, 390px (audit script, 32-33 screens) | 229 | **165** |
| Low-contrast text, dark scheme, 390px (audit script) | 64 | 98 raw / **61 adjusted** (see note) |
| `check:contrast` 390px, dark / light | 27 / 127 | **21 / 89** |
| Rarity: smallest CIEDE2000 gap between neighbouring tiers (dark) | 6.9 | **22.5** |
| Rarity neighbours under 10 apart for deuteranopia | 7 of 13 | **0** |
| Rarity colours colliding with danger / gold / good / warn / diamond | 4 | **0** |
| Primary-button label contrast (brass) | 3.63:1 | **7.97:1** |
| Light-scheme bar labels | 1.58:1 | **13:1** on the track |
| Chest list width at 1366 / 1920 | 416 / ~280px | **896px** |
| Combat monster row height, desktop | ~130px | **67px** |
| Text elements under 12px, light 390px | 40.3% | 38.3% |
| Horizontal overflow, any screen | 0 | 0 |
| `check:clipping` / `overlap` / `touch` / `safearea` | 0 | 0 |
| `check:perf` | in budget | in budget (after the band-ring fix) |

**Note on the dark count.** The raw number rose because the audit script
cannot see a gradient background: it measures the Chronicle badge's dark ink
against the dark header behind the badge, not against the gold disc it sits
on, and since PR 4 the badge is two text nodes ("31" and "/50"), so the
same artefact is counted twice on all 33 screens. Removing those 33 and the
4 findings on Nav (a screen the baseline did not capture) leaves 61 against
64. `check:contrast`, which skips image backgrounds, agrees: 27 -> 21.

## Still open (the honest list)

- **Type scale.** 612 literal font sizes remain; the scale exists (PR 0) and
  no component has been migrated. 38% of text is still under 12px on a phone.
  1.133.0 sets the floor: `--fs-xs` is 12px and no literal 0.7/0.72rem is left
  outside ItemRow and the skill tree; the per-component scale migration is
  still open.
- **Tab markup.** Every selected tab now looks the same, but the rows are
  still hand-rolled in Character, Forge, Crafting, Market and the screen
  sub-tabs; Market's Buy/Sell/My orders wants a segmented control.
- **One Bar component.** Progress and Codex still draw their own bars.
- **Home composition (C-20)**: kept as task 73 left it (owner, 2026-11-30:
  "do what you recommend").
- ~~**Tablet header (C-21)** is still three rows at 768px.~~ - two rows since
  1.133.0.
- ~~**More-sheet icons** need a new icon set (20 destinations, 4 icons exist).~~
  `NavIcon` since 1.133.0, guarded by `navIcons.test.ts`.
- ~~Rarity wording for affixes and cosmetics (D3)~~ - resolved in 1.131.0:
  the words already were item-tier words, so cosmetics and chests now take
  those tiers' colours.
- ~~Relic (tier 9) reads duller than its rank~~ - resolved in 1.131.0:
  `#bda27b` with `--warn` moved to `#fdaa39`.
- **States still not seen by any audit** (1.133.0 looked at the chest opening and
  loot reveal, the cosmetic chest, death/victory cards and the offline summary):
  the shield wheel, pet found, daily
  login, the event shop, Store, a market with listings, a guild with members,
  and real Android/iOS WebViews.
