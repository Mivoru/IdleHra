# FolkIdle web client

Loaded when working under `client_web/`. Cross-cutting rules, and the ones that
must always be in view, stay in the root `CLAUDE.md`.

## Running the exercise

`npm run exercise:all` is the full run. It shares the sections of
`exercise.mjs` over the dev stacks named in `client_web/exercise-stacks.local`
(format in the header of `scripts/exercise-run.mjs`; without the file, one
stack from the usual variables), repeats the sections with a failure once, and
prints one result with failures first. "Passed on repeat" is a list to look
at, not a pass: something in that check depends on timing or leftovers.
`npm run exercise:all -- market,chest` runs those sections, and
`EXERCISE_ONLY=market npm run exercise` still runs the plain script.

Every run puts the fixture back first (`--seed-dev`, then
`scripts/exercise-reset.mjs`), and tidies up between sections. The log lines
`reset ...` and `tidy ...` say what was left behind: a section named there
should clean up after itself. A section that needs another one's result goes
in `TOGETHER` in `scripts/exercise-plan.mjs`.

## Rules that are load-bearing

**A list of owned items must be windowed.** `EquipmentInstances` grows with
playtime and had reached **17,836 rows on one live account**. `VirtualList`
renders only what is visible; its `rowHeight` is a **contract**, not a hint —
it positions by arithmetic, so a row that renders taller than the number passed
in overlaps its neighbour instead of pushing it down. `/api/v1/player/materials`
exists so the screens that only want stacks (63 rows) stop pulling the 3.2 MB
equipment blob; `invalidateOwnedItems` invalidates both keys, and a call site
that remembers one is a stale screen.

**A touch target is measured, not eyeballed — and 221 of them failed.** A
redesign brief claimed the client was unusable with a thumb; `npm run check:touch`
was written to find out rather than to agree, and the brief was right. Every
screen's shared chrome sat at 37px against a 44px floor, invisible to the other
two checkers because nothing was clipped and nothing was covered. The floor now
lives in one `@media (max-width: 40rem)` block in `app.css`, and three things
defeat it if you are not careful: a bare `button` selector is specificity
`(0,0,1)` and loses to `.grid > * { min-width: 0 }`; `.panel * { min-width: 0
!important }` (which exists so a grid column cannot run a phone off the side)
flattens it entirely unless controls are exempted; and padding cannot enlarge a
checkbox, because the browser hit-tests the border box. A control inside a flex
row also needs `flex-shrink: 0`, or `min-width: 0` lets it shrink below its own
width.

**`<Snippet />` is not how you render a Svelte 5 snippet, and the compiler will
not tell you.** A snippet is rendered with `{@render Snippet()}`; component-tag
syntax type-checks clean and throws at RUNTIME, taking the whole screen with it.
The Delve rendered nothing at all and `exercise.mjs` timed out hunting for a
door it could see in the API response. Exactly the shape of the `derived`
shadowing trap above — legal-looking, `svelte-check`-clean, and only the browser
knows. Load the page.

**Do not trust `<details>` to hide its own content.** An author `display` rule
on a direct child defeats the UA rule that hides a closed panel, and engines
differ on whether that rule even exists (newer ones use a `::details-content`
pseudo). The chest's collapsed sweep panel kept live, clickable buttons sitting
on top of the item list; `npm run check:overlap` found it and measuring
confirmed a 93x35 box on a panel reporting `open === false`. Use `{#if}` so the
controls are genuinely absent.

**A native `<select>` whose options change while it is open is broken on
Android.** The WebView draws it as a system dialog, and re-rendering the
options underneath - a countdown in a label, a `disabled` flag off a ticking
clock - closes that dialog or drops the choice. Reported from the APK as "the
breeding pickers glitch and sometimes do not work"; desktop Chromium never shows
it. The Breeding and Ancestors pickers are buttons now (`PersonPicker.svelte`,
logic in `breedingPicker.ts`), and time on them is rounded to minutes. Anything
that ticks does not belong inside a control, and a list of people is not a
`<select>` - that dialog also cuts every option to one line.

**Never name a local binding `derived` in a Svelte file.** It shadows the
`$derived` rune, so the compiler reads `$derived(...)` in the same file as a
store auto-subscription and the component throws `store_invalid_shape` at
RUNTIME. `svelte-check` passes it - it is legal TypeScript - so the only thing
that catches it is loading the page. It took out the whole Character screen
once, and the symptom was three unrelated exercise checks failing downstream.

**A Capacitor plugin read off the global still has to be INSTALLED.**
`push.ts`, `lifecycle.ts` and `backButton.ts` read `Capacitor.Plugins.X` instead
of importing it, each with a correct paragraph about keeping a native-only
module out of the browser bundle — and `@capacitor/app` and
`@capacitor/push-notifications` were in nobody's `package.json`, so `cap sync`
linked neither and the shell injected neither. Every access is guarded, so both
degraded in silence: **the hardware back button exited the game from any
screen** (the exact bug `backButton.ts` exists to fix, inert) and push was dead
regardless of Firebase. "Not imported" and "not installed" are identical in a
browser and opposite on a phone. `tests/nativeProjects.test.ts` pins each read
to a dependency and to both native projects. Related: the push plugin *requests*
`POST_NOTIFICATIONS` and does not *declare* it, and Android 13+ refuses an
undeclared runtime request silently — no dialog, an instant "denied" — while
the OS remembers a refusal for ever.

**`readdirSync` order is not an order, and it had CI red for four commits.**
`generate-sprites.mjs` walked the art tree unsorted, so it emitted different
bytes on NTFS (case-insensitive alphabetical) than on ext4 (hash order) from
identical art — and `--check` byte-compares. `Client Checks` failed on every
push and `build-and-push` was skipped on all of them, silently. The second half
is worse: where two files reduce to one lookup key the LAST one walked wins, so
which picture an item got was decided by directory order. Sort any directory
walk whose output is committed, and prove it by generating under a reversed
walk. The wider rule: **a ratchet nobody watches fails open.**

**`cap sync` on Windows writes a Package.swift Swift cannot parse.** The CLI
interpolates `path.relative` into a Swift string literal, so Windows yields
`..\..\..\node_modules\@capacitor\app` — where `\.` and `\@` are invalid escapes
and `\n` is a newline. The iOS project could not be built on a Mac, and CI's
`git diff --exit-code -- android ios` can never be clean, because the Linux
runner regenerates forward slashes. `npm run sync`/`sync:web` run
`scripts/normalize-native.mjs` afterwards; a guard alone would leave every
Windows sync needing hand-repair, which is how it got that way.

**The phone draws under the status bar, and the app cannot decline.**
`viewport-fit=cover` is consent, Capacitor's `SystemBars` honours it from
WebView 140, and Android 15 removed the opt-out for targetSdk 35+ (this app
targets 36). Read insets as `var(--safe-area-inset-*, env(safe-area-inset-*,
0px))` — Android's WebView does not implement `env()` reliably and Capacitor
injects those four custom properties itself, which is also what lets
`npm run check:safearea` simulate a notch without a device. A `position: fixed`
overlay needs its own inset; body's padding never reaches it. And judge the
bands differently: the top at rest, the bottom only where scrolling cannot cure
it, and **pinned by scrolling and looking, never by `position: sticky`** — the
Wiki's sidebar is declared sticky and at 390px never sticks. `check:touch`
recorded that lesson first and it still had to be learned twice.

**`export let` in a Svelte 5 project is a different reactivity system, not old
syntax.** A component is in runes mode only if it uses a rune, so `export let`
compiles cleanly and puts that one file back on the compiler's invalidation -
which then silently disagrees with any rune-based library it touches.
`PlayerProfileModal` did both: legacy props plus `createQuery`, so the template
read `isPending` once at mount and never heard the request finish. It showed
"Fetching profile data..." for ever, and worked on the *second* open only
because the query cache was warm by then and the first render already had data.
`svelte-check` is silent on all of it. `tests/runesMode.test.ts` greps for it.

**Scroll anchoring hides whatever you insert at the top of a list.** The browser
keeps a node near the top of the view fixed by adjusting scrollTop, so rows
prepended above it push the newest content out of sight - and the loot list is
sorted by rarity descending, meaning the thing hidden is always the *best* drop.
It also nudges the page on every insert. `overflow-anchor: none` on a list whose
new rows arrive at the top.

**A `{@const}` must be an immediate child of `{#each}`/`{#if}`/etc**, not of an
element inside them - it is a compile error, not a runtime surprise, but it
means a per-row derived value is declared beside the loop rather than beside the
control that uses it.

**A control squeezed to ZERO width is invisible to every geometry checker.**
The Chest's equipment row at 360px: five 44px buttons that may not shrink (the
touch floor is deliberate) left nothing for the item name, so flex took it —
the name measured **0 wide with a scrollWidth of 99**, and the rarity label
0 wide and **121 tall**, wrapped to six lines inside a row pinned to 34px.
Nothing was clipped (the box has no width), nothing overlapped, nothing was
undersized, nothing left the viewport. Five scripts, all green, on a row with no
name. `clipping-check.mjs` looks for this now, using `getBoundingClientRect`
rather than `clientWidth` — the old `if (el.clientWidth === 0) continue` was
added because *inline* elements legitimately report 0, and it hid the case
where a flex child had been crushed.

**`check:clipping` used to skip SVG entirely, and a real defect lived there.**
The exclusion was right that `clientWidth` is meaningless on an SVG child and
wrong that SVG therefore cannot be clipped: the Skill Tree's "Fortune" label ran
off the **left edge of the phone**, measured at `left = -6px`, reported by a
player. `getBoundingClientRect` is viewport pixels for every element, SVG
included, so SVG is now measured against the *viewport* rather than its own box.
Widen a `viewBox` rather than special-casing one label — `PAD_TOP`/`PAD_X` in
`SkillsPanel.svelte` are that pattern.
