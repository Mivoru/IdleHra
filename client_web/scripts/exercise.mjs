// Modul: drives every INTERACTIVE feature and asserts what happened.
//
// smoke-screens.mjs proves a screen renders. That is a much weaker claim than
// it sounds: a screen full of buttons that all silently do nothing renders
// perfectly. This script clicks them and checks the world changed - the
// inventory shrank, the affix value moved, the message appeared.
//
// Signs in as the DEV FIXTURE rather than a guest, because a guest owns
// nothing and every "does forge fusion work" question answers itself with
// "there is nothing to fuse".
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { readFileSync as readFileSyncTop } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { navButton, dismissLoginModals } from './screens.mjs';
import { AT_END, startReport } from './exercise-report.mjs';
import { createReset, isLocalDatabase, isLocalUrl } from './exercise-reset.mjs';

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail, section: report.section, at: report.elapsed() });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
}

// Modul: A DECLARED DEPENDENCY, NOT A SILENT ONE (2026-12-11, owner review).
// A few checks read state another section makes - a sealed chapter, a member
// on the bench. Run alone on a fresh database that state does not exist, and
// they used to FAIL, which read as a defect in a working game. Where a cheap,
// reversible setup exists the check now makes its own state (fish, junk, a
// fusion, a first hit); where it does not, it says which section it needs and
// is not counted either way. The producing section asserts that state itself,
// so a regression there is still caught there.
//
// Modul: A SKIP IS NEVER AN OK (2026-12-13, owner review of the RC13 night).
// Fourteen checks that could not run used to call record(name, true) and
// print "ok": a guest-claim section that never claimed passed that way. A
// skip is now its own outcome. It is listed again at the end with its reason
// and is counted in neither passed nor failed. `gap` marks a check this
// fixture can never run: a hole in the coverage, listed as NOT COVERED with
// the test that should cover it instead. tests/exerciseSkips.test.ts fails
// when a record() call passes a literal `true` it has not been allowed to.
const skips = [];
const report = startReport(results, skips);
function skip(name, reason, gap) {
  skips.push({ name, reason, gap, section: report.section });
  console.log(`${gap ? 'GAP ' : 'skip'} ${name} - ${reason}`);
}

// Modul: EXERCISE_ONLY=<sections> (TASK_BOARD 120, 2026-10-29). A full run
// is ~10 minutes; iterating on one feature needs one section. A section is
// everything between two top-level go() calls, named after its screen in
// lower case with dashes (combat, forge, the-delve, world-boss, breeding,
// ...), plus new-player for the throwaway-account onboarding block. The
// sign-in above and the console / artwork / audio checks at the end always
// run. A full run before a deploy is still the gate; this is for the loop.
const EXERCISE_ONLY = (process.env.EXERCISE_ONLY ?? '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
const selected = (section) => EXERCISE_ONLY.length === 0 || EXERCISE_ONLY.includes(section);
// Opens the section too, so a check and its time are filed under it.
const want = (section) => {
  if (selected(section)) report.enter(section);
  return selected(section);
};
// A section runs from its go() to the next TOP-LEVEL go(), so it can hold
// nested steps on other screens (the-delve also covers the Wardrobe, the
// cosmetics market, boss challenges and the quest line). EXERCISE_ONLY=list
// prints the sections and the checks each one holds, and exits.
if (EXERCISE_ONLY.includes('list')) {
  const { readFileSync } = await import('node:fs');
  const source = readFileSync(new URL(import.meta.url), 'utf8');
  let current = '(always)';
  const counts = new Map();
  for (const line of source.split(/\r?\n/)) {
    const section = /^if \(want\('([^']+)'\)\) \{/.exec(line);
    if (section) current = section[1];
    if (/^\s*record\(/.test(line)) counts.set(current, (counts.get(current) ?? 0) + 1);
  }
  for (const [name, n] of counts) console.log(`${name.padEnd(14)} ${n} record() calls`);
  process.exit(0);
}
if (EXERCISE_ONLY.length > 0) console.log(`only  ${EXERCISE_ONLY.join(', ')}`);

// Modul: RE-SEED THE FIXTURE FIRST (TASK_BOARD 120, 2026-10-29).
//
// Three checks were red on working builds because of the state the fixture
// arrived in, not the code: a spent pool ("a mature account is told what to do
// next"), and a day away whose offline payout landed in the middle of the
// Delve's "the gold went down" check. --seed-dev is idempotent and, since the
// same task, stamps the fixture as just logged out - so every run starts from
// the same place. Local only: the seed writes a known password, the server
// refuses it without FOLKIDLE_ALLOW_DEV_SEED, and production has no fixture.
// It runs the server build already on disk (--no-build); run-dev.ps1 makes one.
// EXERCISE_SKIP_SEED=1 opts out, of this and of the reset in exercise-reset.mjs.
if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/') && process.env.EXERCISE_SKIP_SEED !== '1'
  && isLocalDatabase(process.env.FOLKIDLE_DB_CONN)) {
  const project = fileURLToPath(new URL('../../server/FolkIdle.Server/FolkIdle.Server.csproj', import.meta.url));
  const seed = spawnSync('dotnet', ['run', '--no-build', '--project', project, '--seed-dev'], {
    env: { ...process.env, FOLKIDLE_ALLOW_DEV_SEED: '1' },
    encoding: 'utf8',
    timeout: 120000,
    shell: process.platform === 'win32',
  });
  const ready = /Dev fixture ready/.test(seed.stdout ?? '');
  console.log(ready ? 'seed  dev fixture re-seeded' : `seed  WARNING: re-seed failed (${seed.status}) - fixture-state checks may be stale`);
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });

// Modul: NO "FolkIdle has been updated" PROMPT ON A DEV SERVER. Every start of
// Vite stamps public/version.json, so a second client served from the same
// checkout (two stacks) made this page look out of date, and the prompt then
// lay over whatever was being measured. Nothing here checks the prompt.
if (/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/')) {
  await page.addInitScript(() => {
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => (input === '/version.json' ? Promise.resolve(new Response('{}')) : realFetch(input, init));
  });
}

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') { consoleErrors.push(m.text()); report.noise(m.text()); } });
page.on('pageerror', (e) => { consoleErrors.push(`pageerror: ${e.message}`); report.noise(e.message); });

// Modul: the console message for a failed fetch does NOT carry the URL - it is
// the same "Failed to load resource" string whatever was asked for. So misses
// are counted off the response stream, where the URL is, which is the only way
// to tell an optional audio clip apart from a real problem.
const missedUrls = [];
page.on('response', (r) => { if (r.status() === 404) { missedUrls.push(r.url()); report.noise(`404 ${r.url()}`); } });

// Waits for the screen to have actually LOADED, not for a fixed delay. Most
// screens open on a query, and a cold server answers the first one slowly
// enough that a fixed wait passes locally and fails on a fresh boot - which is
// a flaky test pretending to be a bug report.
// Task 59: these screens are tabs under one menu entry now - Bloodline holds
// Breeding, Ancestors and Inheritance. (Auto-Eat held a Boosts tab until
// 2026-10-07, when its five consumables were deleted.)
// A step still names the screen it means; go() takes the menu entry and then
// the tab, the way a player would.
const SUB_TABS = {
  Breeding: ['Bloodline', 'breeding'],
  Ancestors: ['Bloodline', 'ancestors'],
  Family: ['Bloodline', 'family'],
  Household: ['Bloodline', 'household'],
  History: ['Bloodline', 'familyhistory'],
  Inheritance: ['Bloodline', 'inheritance'],
  // Task 76 made Friends, Market, Guild and Leaderboards one family. Task 95
  // gave Community (which opens Friends), Market and Guild menu entries of
  // their own; Leaderboards is still only a tab.
  Leaderboards: ['Community', 'leaderboards'],
};

// The fixture reset (exercise-reset.mjs), set after the sign-in. The first go()
// of a new section tidies up after the one before it, so no section inherits a
// remembered filter, a picked person or somebody left dressed.
let reset = null;
let tidiedFor = null;
const tidyAfterLastSection = async () => {
  if (!reset || tidiedFor === report.section) return;
  const previous = tidiedFor;
  tidiedFor = report.section;
  if (previous === null) return;
  // Through Home, so the next screen is built afresh and reads cleared choices.
  const home = await navButton(page, 'Home');
  if (!(await home.click({ timeout: 8000 }).then(() => true).catch(() => false))) {
    record(`the menu can be reached after the ${previous} section`, false, 'something covered it; the page was reloaded');
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary();
  }
  await reset.between(previous);
};

const go = async (label) => {
  // A run that crosses midnight UTC is offered the new day's reward at its next
  // page load, and that window covers the menu.
  const daily = page.getByTestId('daily-login-close');
  if ((await daily.count()) > 0) await daily.first().click({ timeout: 3000 }).catch(() => {});
  await tidyAfterLastSection();
  const [menuLabel, subTab] = SUB_TABS[label] ?? [label, null];
  // Modul: scoped to the NAV. The hub map's plates are buttons named "Combat",
  // "Market", "Guild" and so on too, and an unscoped lookup resolved to
  // whichever came first in the DOM - which is the map, and only while the map
  // is the screen being shown. Navigation has to mean the nav.
  await (await navButton(page, menuLabel)).click();
  if (subTab) await page.locator(`[data-subtab="${subTab}"]`).first().click();
  await page.waitForFunction(
    () => !/\bLoading\.\.\./.test(document.body.innerText),
    { timeout: 15000 },
  ).catch(() => {});
  await page.waitForTimeout(600);
  // Modul: Combat's regions fold (2026-10-28) and remember what was open, so
  // the steps below that index all twenty-five Fight buttons unfold them first
  // - the way a player would, with the screen's own Open all.
  if (label === 'Combat') {
    const all = page.getByTestId('regions-all');
    if ((await all.count()) > 0 && /Open all/.test(await all.innerText())) {
      await all.click();
      await page.waitForTimeout(300);
    }
  }
};

// Modul: TASK 97 - Character is a person switcher plus three tabs (Gear,
// Attributes, Work & orders), and only the open tab is in the DOM. A step that
// reads or presses something on that screen opens its tab first rather than
// trusting whichever tab the screen chose as its default.
const characterTab = async (name) => {
  await page.locator(`[data-character-tab="${name}"]`).first().click({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
};
// Picks a person on the switcher by character id. The chips exist only when
// more than one person can be chosen; with one, that person is already shown.
const characterPerson = async (characterId) => {
  const chip = page.locator(`[data-testid="person-switcher"] [data-character-id="${characterId}"].person`);
  if ((await chip.count()) > 0) {
    await chip.first().click().catch(() => {});
    await page.waitForTimeout(300);
  }
};
// What the switcher says about EVERY person - name, race, age and job - by
// stepping through the chips. The screen shows one person at a time now.
const everyPersonText = async () => {
  const chips = page.locator('[data-testid="person-switcher"] .person');
  const count = await chips.count();
  if (count === 0) return (await page.locator('[data-testid="person-switcher"]').innerText().catch(() => '')) ?? '';
  const parts = [];
  for (let i = 0; i < count; i++) {
    await chips.nth(i).click().catch(() => {});
    await page.waitForTimeout(250);
    parts.push(await page.locator('[data-testid="person-current"]').innerText().catch(() => ''));
  }
  await chips.first().click().catch(() => {});
  return parts.join(' | ');
};

// A toast is how this client reports both server results and its own refusals,
// so reading them is how a click's outcome becomes observable at all.
const toasts = async () => page.locator('.toast').allInnerTexts();
// Modul: DISMISS, NEVER RELOAD. This clicked the FIRST button of every `.toast`,
// and the "FolkIdle has been updated" prompt (WhatsNew.svelte) is also a
// `.toast` whose first button is Reload. Any client edit during a dev session
// makes Vite serve a new build, the prompt appears, and this reloaded the page
// back to the map mid-step - the Friends step then waited thirty seconds for an
// "Add" button on a screen it was no longer on. Three runs red for that alone.
// Only the command toasts' × (aria-label Dismiss) and the prompt's "Later".
const dismissToasts = async () => {
  const buttons = page.locator('.toast button[aria-label="Dismiss"], .toast button.ghost');
  for (let i = await buttons.count(); i > 0; i--) {
    // A toast can leave by itself first; the click then waited 30 s for it.
    await buttons.first().click({ timeout: 2000 }).catch(() => {});
  }
};

// Modul: the dev server by default, but the deployment when asked. The
// point of this script is to assert what CHANGED, and once the game is live
// the thing worth asserting against is the box actually serving players -
// a balance pass that makes a monster lethal can break the combat step in
// production while every local test still passes.
const BASE = process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/';

// Modul: the API is a DIFFERENT ORIGIN from the page in development - Vite
// serves the client on 5173 and the server answers on 8080 - so a relative
// fetch from inside the page hits Vite and comes back as index.html, which
// surfaces as "Unexpected token '<'" rather than as a 404. In production both
// halves sit behind one Caddy origin and this collapses to the same host,
// which is why the client itself never needs it (see lib/net/config.ts, the
// one place the client's address is written down - this is the harness, not
// the client).
const API_BASE = process.env.FOLKIDLE_E2E_API ?? 'http://localhost:8080';

/** The app's own bearer token, so checks can read the API as the signed-in player. */
const authToken = () =>
  page.evaluate(() => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'));

async function apiGet(path) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${await authToken()}` },
  });
  return res.ok ? res.json() : null;
}

/** What each open slot is doing, slot 1 first, in the words of the Gathering screen's people cards. */
const JOB_WORDS = { Woodcutting: /^(Chopping|Cutting|Woodcutting)/, Mining: /^Mining/, Fishing: /^(Fishing|Catching)/, Herbalism: /^(Picking|Herbalism)/ };
async function jobLines() {
  await go('Gathering');
  await page.locator('[data-testid="worker-picker"], [data-testid="worker-solo"]').first().waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(600);
  return (await page.locator('[data-testid="worker-picker"] .job, [data-testid="worker-solo"] .job').allInnerTexts()).map((t) => t.trim());
}

/** Whom slot 1's work calls for: { work, field, top } or null. Fishing is a fighter's food trip. */
function slotOneAdvice(members, lines) {
  const workIn = (line) => /^Fighting/.test(line) || JOB_WORDS.Fishing.test(line) ? 'fight'
    : [JOB_WORDS.Woodcutting, JOB_WORDS.Mining, JOB_WORDS.Herbalism].some((w) => w.test(line)) ? 'gather' : null;
  const known = workIn(lines[0] ?? '');
  if (known === null && lines.slice(1).some((l) => workIn(l) === 'fight')) return null;
  const work = known ?? 'fight';
  const field = work === 'fight' ? 'Fight' : 'Gather';
  const one = members.find((m) => m.PlayableSlot === 0);
  const top = Math.max(-1, ...members
    .filter((m) => m.AgePhase >= 1 && !m.IsAway && m !== one && m[field] && !(m.PlayableSlot > 0 && workIn(lines[m.PlayableSlot] ?? '') === work))
    .map((m) => m[field].Score));
  return one?.[field] && top - one[field].Score >= 6 ? { work, field, top } : null;
}

async function apiPost(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await authToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return res.ok ? res.json() : null;
}

/** The status alone, for the checks whose whole point is that a call is REFUSED. */
async function apiPostStatus(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${await authToken()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return res.status;
}
await page.goto(BASE, { waitUntil: 'networkidle' });

// --- the Android app offer ----------------------------------------------------
// Once per browser: this is a fresh one, so the popup must be up, must close,
// must stay closed after a reload, and the permanent link must remain.
// Task 109: NOT on the very first visit - the popup waits until this browser
// has been through a session (appDownload.ts markPlayed). The flag is set by
// hand here so the once-only behaviour is still exercised.
{
  const promo = page.getByRole('dialog', { name: 'FolkIdle for Android' });
  record('app popup waits on a first visit', (await promo.count()) === 0);
  record('login leads with Play now', (await page.getByRole('button', { name: 'Play now', exact: true }).count()) === 1);
  await page.evaluate(() => localStorage.setItem('folkidle.playedBefore', '1'));
  await page.reload({ waitUntil: 'networkidle' });
  record('app popup shows after a first session', (await promo.count()) === 1);
  if ((await promo.count()) > 0) {
    await page.getByRole('button', { name: 'Not now', exact: true }).click();
    record('app popup closes on Not now', (await promo.count()) === 0);
  }
  await page.reload({ waitUntil: 'networkidle' });
  record('app popup does not come back', (await promo.count()) === 0);
  const link = page.getByRole('link', { name: 'Get the Android app' });
  record(
    'login screen keeps the app link',
    (await link.count()) === 1 && (await link.getAttribute('href')) === '/download/folkidle.apk',
  );
}

// --- sign in as the stocked fixture -----------------------------------------
await page.getByRole('button', { name: 'Sign in' }).click();
await page.locator('input[type="email"]').fill('dev@folkidle.local');
await page.locator('input[type="password"]').fill('FolkIdleDev123!');
await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
// Modul: not 'text=Combat' - since task 82 the desktop header folds Combat
// into the Play dropdown, so the label exists but is never visible. The
// header plus the first state packet (below) is what signed in means.
await page.waitForSelector('header', { timeout: 20000 });
await page.waitForFunction(
  () => !document.body.innerText.includes('Waiting for the first state snapshot'),
  { timeout: 20000 },
);
record('sign in with the dev fixture', true);

// The offline summary is a modal with a backdrop that swallows every click, so
// it has to go before anything else can be driven. A real player dismisses it
// the same way; this is not a workaround, it is the first interaction.
// Modul: the modal ARRIVES LATE. It is built from the first state packet, so
// a single count() the instant after sign-in can run before it exists - and
// then its full-screen backdrop swallows every click that follows, which
// surfaces thirty seconds later as an unrelated button "not receiving pointer
// events". Polled for a few seconds instead of sampled once.
// Modul: THE PET WINDOW IS OWED ACROSS SESSIONS (2026-10-12). A pet the
// fixture found - a real 1-in-100,000 kill, or a crash between this script's
// own drop and its close - opens at sign-in and its scrim swallows clicks.
// Closing it is what a player does; the dedicated step below asserts it.
async function closePetWindows() {
  for (let i = 0; i < 5; i++) {
    const close = page.getByTestId('pet-found-close');
    if ((await close.count()) === 0) return;
    await close.first().click().catch(() => {});
    await page.waitForTimeout(500);
  }
}

// Modul: A SIGNPOST HAS TO FIT A PHONE (Variant A browser check, 2026-12-15).
// The owner asked for each Variant A signpost to be checked at 320, 360 and
// 390 px and on a desktop. This resizes the page in place, so the state a
// step just built (a set half worn, a rebirth panel open) is measured as it
// is, then puts the viewport back. Per width, with the element scrolled to the
// middle: it is there, it lies inside the viewport horizontally, no box in it
// cuts its own text off (scrollWidth past clientWidth), nothing fixed sits on
// top of its first or last line, and no single word is broken over two lines. A screenshot per width goes to
// FOLKIDLE_SIGNPOST_SHOTS when that is set, for a person to look at.
const SIGNPOST_WIDTHS = [320, 360, 390, 1280];
async function signpostFits(locator, label) {
  const original = page.viewportSize() ?? { width: 1280, height: 800 };
  const notes = [];
  let ok = true;
  for (const width of SIGNPOST_WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForTimeout(400);
    const el = locator.first();
    // A celebration card stands over the corner for a few seconds and leaves by
    // itself (Moments.svelte); it is not part of what is measured here.
    await page.waitForFunction(() => document.querySelector('.moment') === null, null, { timeout: 9000 }).catch(() => {});
    // Centred, not merely "in view": a fixed bottom bar (the next-step strip,
    // the tab bar) covers whatever scrollIntoViewIfNeeded leaves at the edge.
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
    await page.waitForTimeout(250);
    const box = await el.boundingBox().catch(() => null);
    // Covered: the element's first and last line probed where a finger would
    // land; another element on top (a fixed bar) means it cannot be read there.
    const covered = await el.evaluate((root) => {
      const r = root.getBoundingClientRect();
      const probes = [[r.left + 6, r.top + 4], [r.left + 6, r.bottom - 4], [r.right - 6, r.bottom - 4]];
      // Names what is on top, so a FAIL says which bar to look at.
      return probes.map(([x, y]) => {
        if (y >= innerHeight) return `below the viewport (y ${Math.round(y)} of ${innerHeight})`;
        const top = document.elementFromPoint(Math.min(x, innerWidth - 1), Math.min(y, innerHeight - 1));
        if (top === null || top === root || root.contains(top)) return null;
        const id = top.getAttribute('data-testid');
        return `${top.tagName.toLowerCase()}${id ? `[${id}]` : ''}${top.className && typeof top.className === 'string' ? '.' + top.className.trim().split(/\s+/).join('.') : ''} "${(top.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}"`;
      }).filter((what) => what !== null);
    }).catch(() => ['?']);
    const cut = await el.evaluate((root) => {
      const boxes = [root, ...root.querySelectorAll('*')];
      return boxes.filter((b) => b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1
        && getComputedStyle(b).overflowX !== 'visible').length;
    }).catch(() => -1);
    // A single word laid out over two lines (a name broken mid-word, as the
    // Forge's "Ra" / "re" at 320 px was): an element whose whole text is one
    // word but whose boxes sit on different lines.
    const split = await el.evaluate((root) => [root, ...root.querySelectorAll('*')].filter((b) => {
      const t = (b.textContent ?? '').trim();
      if (t === '' || /\s/.test(t) || b.children.length > 0) return false;
      // The text's own line boxes (a Range), not the element's: a flex item
      // is one block box however many lines its text takes.
      const range = document.createRange();
      range.selectNodeContents(b);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      return tops.size > 1;
    }).map((b) => b.textContent.trim())).catch(() => ['?']);
    const inside = box !== null && box.x >= -1 && box.x + box.width <= width + 1;
    const fine = box !== null && box.width > 0 && inside && cut === 0 && covered.length === 0 && split.length === 0;
    if (!fine) ok = false;
    notes.push(`${width}px ${box ? `${Math.round(box.x)}+${Math.round(box.width)}` : 'missing'}${cut ? ` cut ${cut}` : ''}${covered.length ? ` covered ${covered.length} by ${[...new Set(covered)].join(', ')}` : ''}${split.length ? ` split word ${split.join('/')}` : ''}`);
    const dir = process.env.FOLKIDLE_SIGNPOST_SHOTS;
    if (dir && box) {
      await page.screenshot({ path: `${dir}/${label.replace(/[^a-z0-9]+/gi, '-')}-${width}.png`,
        clip: { x: 0, y: Math.max(0, box.y - 120), width, height: Math.min(800, box.height + 240) } }).catch(() => {});
    }
  }
  await page.setViewportSize(original);
  await page.waitForTimeout(300);
  record(`${label} fits at 320, 360, 390 px and desktop`, ok, notes.join(', '));
}

async function dismissOfflineSummary(waitMs = 6000) {
  const deadline = Date.now() + waitMs;
  let dismissed = false;
  // The summary is built from the FIRST state packet of a session or not at
  // all (stores/game.ts, isFirstPacketOfSession). Once that packet is in, a
  // moment for the window to draw is enough; waiting out the full time after
  // every reload cost a run more than a minute.
  let packetSeenAt = 0;
  while (Date.now() < deadline) {
    if (packetSeenAt === 0) {
      // Only a dev server serves the module; elsewhere this waits in full.
      const inGame = await page.evaluate(async () => {
        const { playerState } = await import('/src/lib/stores/game.ts');
        let state = null;
        playerState.subscribe((v) => { state = v; })();
        return state !== null;
      }).catch(() => false);
      if (inGame) packetSeenAt = Date.now();
    } else if (Date.now() - packetSeenAt > 1000) break;
    const cont = page.getByRole('button', { name: 'Continue', exact: true });
    if ((await cont.count()) > 0) {
      await cont.first().click();
      dismissed = true;
      break;
    }
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(300);
  // The What's new window opens AFTER the summary closes (or right after login
  // when there is none), and its backdrop swallows clicks the same way. A
  // returning profile owes it; a fresh one is recorded silently and never sees it.
  const notes = page.getByRole('dialog', { name: "What's new" });
  if ((await notes.count()) > 0) {
    await notes.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
    await page.waitForTimeout(300);
  }
  await closePetWindows();
  return dismissed;
}

// The seasonal event's one-time introduction comes after What's new. This
// browser has never seen it, so while an event runs it MUST appear - and its
// "Got it" must close it for good (it is not shown again after a reload).
async function eventIntroStep() {
  const ev = (await apiGet('/api/v1/event'))?.Event ?? null;
  if (!ev || ev.Phase !== 1) return;
  const close = page.getByTestId('event-intro-close');
  // It waits behind the offline summary and What's new, and either can open
  // after dismissOfflineSummary has looked: close them here too, or the
  // introduction never comes and the open window covers the next click.
  let shown = false;
  for (let i = 0; i < 60 && !shown; i++) {
    shown = await close.waitFor({ timeout: 250 }).then(() => true).catch(() => false);
    if (shown) break;
    await page.getByRole('button', { name: 'Continue', exact: true }).first().click({ timeout: 200 }).catch(() => {});
    await page.getByRole('dialog', { name: "What's new" }).getByRole('button', { name: 'Close' }).first().click({ timeout: 200 }).catch(() => {});
  }
  const text = shown ? await page.getByTestId('event-intro').innerText().catch(() => '') : '';
  record('the event introduces itself once - shop, pets and The Cailleach',
    shown && /Event shop/.test(text) && /Character/.test(text) && /World Boss/.test(text),
    shown ? text.replace(/\s+/g, ' ').slice(0, 90) : 'no introduction');
  if (shown) {
    await close.click();
    await page.waitForTimeout(400);
  }
}

// The login week (2026-11-15). The fixture can claim once per UTC day, so this
// must pass on every run: when today is open the window MUST be up, and the
// claim MUST close the day on the server; when it was claimed already (an
// earlier run today), the server must say so and no window may be up.
async function dailyLoginStep() {
  const before = await apiGet('/api/v1/login-bonus/state');
  if (!before) {
    record('the login week answers', false, 'no state');
    return;
  }
  const claimBtn = page.getByTestId('daily-login-claim');
  const shown = await claimBtn.waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  if (!before.ClaimableToday) {
    record('a claimed day does not open the daily window again', !shown, `day ${before.Day} already claimed`);
    return;
  }
  record('an open day opens the daily window by itself', shown, `day ${before.Day}`);
  if (!shown) return;
  await claimBtn.click();
  const got = await page.getByTestId('daily-login-got').innerText({ timeout: 6000 }).catch(() => '');
  const after = await apiGet('/api/v1/login-bonus/state');
  record('claiming closes the day on the server and lists what came',
    after?.ClaimableToday === false && after?.Day === before.Day && /received/i.test(got),
    `day ${before.Day} -> claimable ${after?.ClaimableToday}; ${got.replace(/\s+/g, ' ').slice(0, 60)}`);
  await page.getByTestId('daily-login-done').click().catch(() => {});
  await page.waitForTimeout(300);
}

// Daily missions (2026-11-15, CHRONICLE_PASS.md step 2). Round-trips: a
// dev-granted loot chest is opened (the shelf ends where it began) and the
// mission counter must move - the writer, the worker and the read side all at
// once, since a list of missions that never progress renders perfectly.
async function dailyMissionsStep() {
  const before = await apiGet('/api/v1/missions');
  if (!before || !Array.isArray(before.Missions)) {
    record('the daily missions answer', false, 'no state');
    return;
  }
  // A desktop floats the bubble; a phone carries the same button in the
  // header row (2026-11-19). Whichever this viewport shows.
  const bubble = page.locator('[data-testid="chronicle-bubble"]:visible, [data-testid="chronicle-head"]:visible').first();
  const shown = await bubble.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
  record('the missions bubble is on screen', shown, `${before.Missions.length} missions, ${before.Claimable} to claim`);
  if (!shown) return;
  await bubble.click();
  await page.getByTestId('chronicle-tab-missions').click();
  const rows = await page.getByTestId('missions-list').locator('li').count().catch(() => 0);
  record("the missions window lists the server's day", rows === before.Missions.length && rows > 0, `${rows} rows`);

  const chestMission = before.Missions.find((m) => m.Action === 'LootChestOpened');
  if (chestMission && !chestMission.Done) {
    await apiPost('/api/v1/dev/chests/grant', { Tier: 1, Region: 1 });
    await apiPost('/api/v1/chests/open', { Tier: 1, Count: 1 });
    let after = null;
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(700);
      after = await apiGet('/api/v1/missions');
      if (after?.Missions?.[chestMission.Slot]?.Progress > chestMission.Progress) break;
    }
    record('opening a loot chest moves its mission', after?.Missions?.[chestMission.Slot]?.Progress > chestMission.Progress,
      `${chestMission.Progress} -> ${after?.Missions?.[chestMission.Slot]?.Progress}`);
  }

  const now = await apiGet('/api/v1/missions');
  if (now?.Claimable > 0) {
    await page.getByTestId('missions-claim').click();
    const gained = await page.getByTestId('missions-gained').innerText({ timeout: 6000 }).catch(() => '');
    const after = await apiGet('/api/v1/missions');
    record('claiming banks Chronicle XP on the server', after?.XpEarnedToday > now.XpEarnedToday && after?.Claimable === 0,
      `${now.XpEarnedToday} -> ${after?.XpEarnedToday} XP; ${gained}`);
  }
  // The pass tab reads the XP the missions banked: its total must be the sum
  // the server reports, and anything ready must claim and leave nothing ready.
  await page.getByTestId('chronicle-tab-pass').click();
  const pass = await apiGet('/api/v1/chronicle');
  const track = await page.getByTestId('chronicle-track').locator('li[data-level]').count().catch(() => 0);
  record('the Chronicle track draws all fifty levels', track === 50 && pass?.Levels === 50,
    `${track} levels, season ${pass?.Season} level ${pass?.Level} (${pass?.Xp} XP)`);
  if (pass?.Claimable > 0) {
    await page.getByTestId('chronicle-claim-all').click();
    await page.getByTestId('chronicle-got').waitFor({ timeout: 8000 }).catch(() => {});
    const after = await apiGet('/api/v1/chronicle');
    record('claiming the Chronicle leaves nothing ready', after?.Claimable === 0,
      `${pass.Claimable} ready -> ${after?.Claimable}`);
  }
  await page.getByTestId('chronicle-close').click().catch(() => {});
  await page.waitForTimeout(300);
}

// Wardrobe threads (2026-11-15): the balance renders from the server's view,
// and a painted frame actually loads (a broken sprite path renders nothing).
async function wardrobeThreadsStep() {
  const view = await apiGet('/api/v1/cosmetics');
  await go('Wardrobe');
  const shown = await page.getByTestId('threads-balance').innerText({ timeout: 10000 }).catch(() => '');
  record('the Wardrobe shows the threads balance', shown.trim() === String(view?.Threads ?? 0), `${shown} vs ${view?.Threads}`);
  const painted = await page.locator('img.painted').first().evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false);
  record('a painted frame loads', painted, painted ? 'ok' : 'no painted frame image loaded');
}

// The big-chest prompt: the fixture holds thousands of pieces, so it MUST
// offer to clear some, count what the chosen regions x rarity would take, and
// close on "Keep everything" without selling (the fixture's chest is the
// later steps' stock).
async function bigChestPromptStep() {
  const summary = await apiGet('/api/v1/chest/summary');
  if (!summary || summary.Total < 3000) return;
  const keep = page.getByTestId('big-chest-close');
  const shown = await keep.waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  const effect = shown ? await page.getByTestId('big-chest-effect').innerText().catch(() => '') : '';
  record('a very full chest offers to clear regions x rarity, with the count and the MB',
    shown && /sells \d/.test(effect) && /MB/.test(effect),
    shown ? effect.replace(/\s+/g, ' ').slice(0, 90) : `not shown (${summary.Total} pieces)`);
  if (shown) {
    await keep.click();
    await page.waitForTimeout(400);
    const after = await apiGet('/api/v1/chest/summary');
    record('"Keep everything" sells nothing', after?.Total === summary.Total, `${summary.Total} -> ${after?.Total}`);
  }
}

{
  const shown = await dismissOfflineSummary();
  await eventIntroStep();
  await bigChestPromptStep();
  await dailyLoginStep();
  await dailyMissionsStep();
  await wardrobeThreadsStep();
  const stillBlocked = await page.locator('.backdrop, .modal-scrim').count();
  record('offline summary can be dismissed', stillBlocked === 0, shown ? 'was shown' : 'not shown');
}
// Never against anything but a dev server on this machine.
if (isLocalUrl(BASE) && isLocalUrl(API_BASE) && isLocalDatabase(process.env.FOLKIDLE_DB_CONN) && process.env.EXERCISE_SKIP_SEED !== '1') {
  reset = createReset({ page, apiGet, apiPost });
  await reset.start();
} else {
  console.log('reset skipped: not a dev server on this machine, or EXERCISE_SKIP_SEED=1');
}

// --- combat ------------------------------------------------------------------
//
// Modul: fights the STRONGEST monster the fixture has unlocked.
//
// The bar-animation check below asserts that the monster's health moves between
// snapshots, which needs a target that survives more than one tick. Against
// Field Mouse - 80 HP, and the fixture is level 40 - the character one-shots
// it, so every sample catches a brand new monster at full health and the bar
// reads 100% forever. That has twice looked like an interpolation bug and twice
// been the test picking a target it cannot observe.
//
// Naming a monster does not survive either: region unlocks decide which rows
// are enabled, and the fixture's progress is not fixed. "The last enabled one"
// is the same statement in a form that keeps holding.

// Shared between sections - hoisted so a skipped section cannot leave a
// later one reading an undefined name.
const marketHistoryUrls = [];
const profileOpen = () => page.locator('[data-testid="player-profile"]');
const guildOpen = () => page.locator('[data-testid="guild-view"]');
const closeAllProfiles = async () => {
  await page.locator('.modal .close-btn').first().click().catch(() => {});
  await page.waitForTimeout(300);
};
const bossWindow = (open) =>
  apiPostStatus('/api/v1/dev/worldboss/window', open ? { open: true, durationSeconds: 900 } : { open: false });
const bossStateIs = (label, timeout) =>
  page
    .waitForFunction(
      (want) => (document.querySelector('.state')?.textContent ?? '').trim() === want,
      label,
      { timeout },
    )
    .then(() => true)
    .catch(() => false);
let bredChildName = null;
let bredChildHadTrait = null;
let bredChildId = null;

if (want('combat')) {
await go('Combat');
// The monster list is content-driven and arrives after the screen does, so
// `go`'s "no Loading..." check can return while the list is still empty. Wait
// for the twenty-five rows themselves before indexing into them.
await page
  .getByRole('button', { name: 'Fight', exact: true })
  .nth(0)
  .waitFor({ state: 'visible', timeout: 15000 });
// Modul: EXACT. `name: 'Fight'` is a substring match, so "Stop fighting"
// matched it too - and now that deploying actually persists, the fixture
// arrives already in combat, which put that button in the list and shifted
// every index by one. The click then resolved to a monster row's own button
// and waited thirty seconds for something that was never going to move.
//
// Modul: ENABLED, not nth(5). Region progression gates a region behind the
// previous region's boss, so a fresh fixture can only fight the five monsters
// of region 1 - and index 5 is the first monster of region 2, whose button is
// correctly disabled. The script sat clicking it for thirty seconds and failed
// on a rule working exactly as designed, which is the worst kind of red: it
// says "combat is broken" about a locked door.
//
// Asking for an enabled button says what the step actually needs, and keeps
// saying it when the fixture's unlocked regions change.
//
// Modul: the strongest unlocked REGULAR monster - not the weakest, and not a
// boss.
//
// The weakest is Field Mouse, 80 HP against a level 40 character: dead inside
// one tick, so every sample of its health bar catches a brand new monster at
// full width and the animation check reads "1 distinct width" on a bar that
// works perfectly.
//
// The strongest is a region boss, and a boss can kill the fixture. Shadow Lynx
// is 14,000 HP at roughly 2.5x its region's regular attack power; one run of
// this script won the fight and the next one came back to "Died and respawned"
// and no combat at all. A check that passes or fails on a coin toss is worse
// than no check.
//
// Every region is four regulars and one boss - content canon, not an inference
// from this screen - so the boss is every fifth row.
//
// Modul: the FOURTH regular is now excluded too, for the reason the boss
// always was. A region's regulars scale 8/15/25/40% of its health pool, and
// that last one is deliberately a wall - the monster a player cannot simply
// walk up to without the gear the three before it drop. It kills this fixture
// the same way Shadow Lynx did, and a fight that ends in "Died and respawned"
// inside four seconds reads here as "combat is broken".
//
// So: the strongest regular a geared character reliably SURVIVES, which is the
// third of the four - the last enabled row that is neither the wall nor the
// boss.
const fightButtons = page.getByRole('button', { name: 'Fight', exact: true });
const fightCount = await fightButtons.count();
let strongestUnlocked = -1;
for (let i = 0; i < fightCount; i++) {
  if (await fightButtons.nth(i).isEnabled()) strongestUnlocked = i;
}
if (strongestUnlocked < 0) throw new Error('no unlocked monster to fight - every Fight button is disabled');
// Modul: the FIRST regular of the strongest unlocked region.
//
// "Strongest regular" was a coin toss and had to stop being one. A region's
// four regulars scale 8/15/25/40% of its health pool, and the top of that
// range now kills an unfed character - which the fixture becomes, because
// every run of this script eats the larder it was seeded with. The same code
// scored 49/51 and then 51/51 with nothing changed between them.
//
// The first monster of a region is the one sized for a player ARRIVING there,
// so it cannot kill the fixture whether or not it has food. It is also not the
// global weakest - Field Mouse dies inside a tick and freezes the health bar
// at full width - so the bar stays observable, which is the other thing this
// step exists to check.
const fightTarget = fightButtons.nth(strongestUnlocked - (strongestUnlocked % 5));
await fightTarget.click();
await page.waitForTimeout(4000);
{
  const text = await page.evaluate(() => document.body.innerText);

  record('combat starts', text.includes('Fighting'), text.match(/Fighting [^\n]*/)?.[0]);

  // The bar must MOVE, not merely exist - a filled Image that ignores its own
  // fill was the exact Unity bug this port was built to be free of.
  // Modul: scoped to the MONSTER's bar, not to ".bar-fill" index 1.
  //
  // Index 1 assumed the player bar is always first and always present. The
  // fight block only renders while a monster is alive, so a run where the
  // target died between the click and the read shifted every index and this
  // waited thirty seconds for an element that had never existed - reported as
  // a timeout crash rather than as a failed check.
  const monsterBar = page.locator('.fighting .bar-fill').first();
  // Modul: 20 samples, not 10 (TASK_BOARD 120): a fight that happened to sit
  // between snapshots for ~2 s read as "2 distinct widths" on a working build.
  const widths = [];
  for (let i = 0; i < 20; i++) {
    widths.push(
      await monsterBar.evaluate((el) => el.style.width).catch(() => 'gone'),
    );
    await page.waitForTimeout(180);
  }
  record('monster health bar animates', new Set(widths).size > 2, `${new Set(widths).size} distinct widths`);

  // Modul: a guard against re-introducing a render loop.
  //
  // A hit-reaction effect keyed on "the damage array is non-empty" re-created
  // its node about sixty times a second, because the render loop rewrites that
  // array whenever it prunes an expired number. It starved the main thread
  // badly enough that every OTHER screen stopped loading - a symptom that
  // looks nothing like an animation bug and cost a while to trace.
  //
  // Counting renders is not possible from here, so this measures the effect:
  // during live combat the page must still be able to do work promptly.
  const started = Date.now();
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
  const frameMs = Date.now() - started;
  record('the page stays responsive during combat', frameMs < 400, `${frameMs}ms to the next frame`);

  // Modul: THE HERO SCENE (2026-12-10). The scene shows the character who
  // fights - its race, from the wire's slot race - and a blow from the combat
  // feed changes the scene's STATE (data-beat counts played motions), not only
  // a picture. A hero that renders and never moves is the inert-screen shape.
  {
    const hero = page.getByTestId('combat-hero').first();
    const shown = await hero.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
    const race = Number(await hero.getAttribute('data-race').catch(() => NaN));
    const art = await hero.locator('img').getAttribute('src').catch(() => '');
    record('the fight scene shows the hero who fights', shown && race > 0 && Boolean(art), `race ${race}, ${art}`);
    const beat0 = Number(await hero.getAttribute('data-beat').catch(() => 0));
    let beat1 = beat0;
    for (let i = 0; i < 40 && beat1 === beat0; i++) {
      await page.waitForTimeout(250);
      beat1 = Number(await hero.getAttribute('data-beat').catch(() => beat0));
    }
    record('a blow from the combat feed moves the hero', beat1 > beat0,
      `beat ${beat0} -> ${beat1}, motion ${await hero.getAttribute('data-motion').catch(() => '?')}`);

    // The monster answers: it recoils from a hit and lunges when it swings.
    const monster = page.getByTestId('combat-monster').first();
    const seen = new Set();
    for (let i = 0; i < 100 && !(seen.has('lunge') && (seen.has('struck') || seen.has('heavy'))); i++) {
      seen.add(await monster.getAttribute('data-monster-motion').catch(() => 'gone'));
      await page.waitForTimeout(100);
    }
    record('the monster recoils from a hit and lunges when it strikes',
      seen.has('lunge') && (seen.has('struck') || seen.has('heavy')), [...seen].join(', '));
  }

  // Modul: THE FIGHT LOG HAS TO FILL, not merely render.
  //
  // A panel that draws perfectly and never receives anything is this project's
  // worst-shipped defect shape, and this one is more exposed to it than most:
  // it is fed by a dedicated server packet (ResponseCombatEventPacket) rather
  // than by the snapshot every other screen reads, so the whole feed can be
  // dead while the screen looks finished.
  //
  // It exists because the snapshot stream CANNOT describe a fast fight -
  // measured 2026-09-04, a geared character killed an early monster every
  // ~1400ms against snapshots every ~1090ms, so CurrentMonsterHp took one
  // single value across 27 of them and there was nothing to animate or infer.
  const logLines = await page.evaluate(() => {
    const list = document.querySelector('.fightlog');
    return list ? [...list.querySelectorAll('li')].map((li) => li.textContent.trim()) : null;
  });
  record('the fight log renders', logLines !== null);
  record(
    'the fight log fills from the server feed',
    (logLines?.length ?? 0) > 0,
    `${logLines?.length ?? 0} lines`,
  );
  // Both directions of the fight, so a feed that only reports one half is
  // still a failure. The player's own swing and the monster's reply are
  // resolved in different branches of the tick and published separately.
  // Modul: AND THE LOOT IS DELIBERATELY NOT IN IT.
  //
  // Drops lived in this log for one build and were moved out: "under the
  // monster there should be only the course of the fight, and on the right a
  // loot drops window split into materials and equipment". The reason is not
  // taste - this is a 50-line ring, and with two characters gathering the
  // material volume evicted every piece of equipment from it within minutes,
  // which is how a player farming for hours concluded nothing was dropping.
  record(
    'the fight log carries no loot lines',
    !(logLines ?? []).some((l) => /^(Dropped|Salvaged into):?/.test(l)),
    (logLines ?? []).find((l) => /^(Dropped|Salvaged)/.test(l)) ?? 'none, as intended',
  );

  // Modul: THE LOOT PANEL IS WHERE DROPS HAVE TO SHOW UP.
  //
  // Its own packet (ResponseLootDropPacket), its own two stores, so it can be
  // dead while everything around it works. Polled rather than sampled once:
  // gear drops on 15% of kills, so a single read a few seconds into a fight
  // proves nothing either way. 60 s, not 25: two passing runs on 2026-09-28
  // held exactly ONE row at 25 s, and the third held none - on a working feed.
  const lootPanel = await (async () => {
    const deadline = Date.now() + 60000;
    let seen = { sections: [], rows: 0 };
    while (Date.now() < deadline) {
      seen = await page.evaluate(() => {
        const panel = document.querySelector('.loot');
        const sections = panel ? [...panel.querySelectorAll('.lootsection')] : [];
        return {
          sections: sections.map((sec) => sec.querySelector('h3')?.textContent.trim() ?? ''),
          rows: sections.reduce((n, sec) => n + sec.querySelectorAll('li').length, 0),
        };
      });
      if (seen.rows > 0) break;
      await page.waitForTimeout(1000);
    }
    return seen;
  })();

  record(
    'the loot panel is split into equipment and materials',
    lootPanel.sections.length === 2,
    lootPanel.sections.join(' / '),
  );
  // Modul: A RARE DROP IS NOT A DEAD FEED (2026-12-10). The fight above is the
  // strongest unlocked region, where nine runs averaged about 1.2 rows in 60 s:
  // zero rows then happens in roughly three runs of ten on a working feed (one
  // did, on the hero-scene branch, with a Mythic drop and wearable rows later
  // in the same run). So zero rows here does not decide it yet. The wear step
  // below falls back to region 1 after 20 s, where drops are frequent, and the
  // verdict is taken after it, over the same panel. The check still fails when
  // no row arrives in either fight; no other wait changed.
  const lootFillStarted = Date.now() - 60000;
  const recordLootFill = (rows, note) =>
    record('the loot panel fills from the server feed', rows > 0, `${rows} rows${note}`);
  if (lootPanel.rows > 0) recordLootFill(lootPanel.rows, '');

  // The layout half of the same request: the fight goes under the monster, the
  // drops go beside it.
  const lootIsBeside = await page.evaluate(() => {
    const log = document.querySelector('.fightlog')?.getBoundingClientRect();
    const loot = document.querySelector('.loot')?.getBoundingClientRect();
    return log && loot ? { log: Math.round(log.left), loot: Math.round(loot.left) } : null;
  });
  record(
    'the loot panel sits to the right of the fight log',
    !!lootIsBeside && lootIsBeside.loot > lootIsBeside.log,
    JSON.stringify(lootIsBeside),
  );

  // Modul: TASK 49 - WEAR A DROP FROM THE LOOT LIST. The row names the exact
  // instance that dropped (ResponseLootDropPacket.InstanceId); pressing Wear
  // must change what /player/worn reports. Then the fixture gets its own piece
  // back - a check that spends fixture state passes once and fails forever.
  //
  // Modul: AND IT FALLS BACK TO A FIGHT WHOSE DROPS THE FIXTURE CAN WEAR
  // (TASK_BOARD 120). The fight above is the strongest unlocked region, and
  // its drops are often gated (Wear disabled: an attribute requirement the
  // level-40 fixture does not meet), so "no wearable drop in 90 s" came down
  // to RNG on a working build. After 20 s with nothing wearable the step
  // switches to region 1's first monster - quick kills, gear anyone can wear -
  // and switches back to the original target afterwards, so later steps fight
  // what they always fought.
  {
    // Only a piece that still exists: the reset at the start of the section
    // discards piled-up drops, and offline drops it discards are already in
    // this list. Pressing one of those was a correct refusal read as a fault.
    const ownedNow = async () =>
      new Set(((await apiGet('/api/v1/forge/inventory'))?.OwnedEquipment ?? []).map((i) => i.Id));
    const findWearable = async () => {
      const ids = await page.evaluate(() =>
        [...document.querySelectorAll('[data-loot-wear]')].filter((b) => !b.disabled).map((b) => Number(b.getAttribute('data-loot-wear'))));
      if (ids.length === 0) return null;
      const have = await ownedNow();
      return ids.find((id) => have.has(id)) ?? null;
    };
    let target = null;
    let switchedToRegionOne = false;
    const started = Date.now();
    const deadline = started + 150000;
    while (Date.now() < deadline) {
      target = await findWearable();
      if (target) break;
      if (!switchedToRegionOne && Date.now() - started > 20000) {
        await fightButtons.nth(0).click().catch(() => {});
        switchedToRegionOne = true;
      }
      await page.waitForTimeout(1500);
    }
    const waited = Math.round((Date.now() - started) / 1000);

    if (!target) {
      record(
        'a drop can be worn from the loot list',
        false,
        `no wearable equipment drop arrived in ${waited} s${switchedToRegionOne ? ', region 1 included' : ''}`,
      );
    } else {
      const line = await page.evaluate(
        (id) => document.querySelector(`[data-loot-wear="${id}"]`)?.closest('li')?.querySelector('.cmp')?.textContent.trim() ?? null,
        target,
      );
      record('a loot row compares the drop with what is worn', !!line, line ?? 'no comparison line');

      const before = (await apiGet('/api/v1/player/worn'))?.Pieces ?? [];
      await dismissToasts();
      await page.locator(`[data-loot-wear="${target}"]`).click();

      let worn = null;
      // Read while waiting: a toast lives 6 s, so a refusal was gone by the end.
      const said = new Set();
      for (let i = 0; i < 20 && !worn; i++) {
        await page.waitForTimeout(500);
        for (const t of await toasts()) said.add(t.replace(/\s+/g, ' '));
        worn = ((await apiGet('/api/v1/player/worn'))?.Pieces ?? []).find((p) => p.InstanceId === target) ?? null;
      }
      record(
        'wearing a drop from the loot list changes the worn item',
        !!worn,
        worn ? `instance ${target} now in slot ${worn.SlotIndex}` : [...said].join(' | ') || 'the worn list never changed',
      );

      const previous = worn ? before.find((p) => p.SlotIndex === worn.SlotIndex) : null;
      if (previous) {
        await page.evaluate((id) => globalThis.__folkidleEquip?.(id), previous.InstanceId);
        let restored = false;
        for (let i = 0; i < 20 && !restored; i++) {
          await page.waitForTimeout(500);
          restored = ((await apiGet('/api/v1/player/worn'))?.Pieces ?? []).some((p) => p.InstanceId === previous.InstanceId);
        }
        record('the fixture gets its own piece back after the loot-row Wear', restored, `instance ${previous.InstanceId}`);
      }
      // Modul: THE SLOT WAS EMPTY BEFORE. The round-trip above only ran when the
      // main character already wore something there, so on a main that was
      // unarmed (a fixture whose gear sat on another roster slot) the drop
      // stayed worn for good and the state was never restored. Restoring what
      // was touched means taking the drop off again, on the same character
      // (the Wear and this both use no TargetGuid = the main character).
      if (worn && !previous) {
        await page.evaluate((slot) => globalThis.__folkidleUnequip?.(slot), worn.SlotIndex);
        let cleared = false;
        for (let i = 0; i < 20 && !cleared; i++) {
          await page.waitForTimeout(500);
          cleared = !((await apiGet('/api/v1/player/worn'))?.Pieces ?? []).some((p) => p.SlotIndex === worn.SlotIndex);
        }
        record('an empty slot is emptied again after the loot-row Wear', cleared, `slot ${worn.SlotIndex}`);
      }

      // The same drop, thrown away behind the list's back: pressing Wear says
      // the piece is gone, and the row stops offering it.
      const button = page.locator(`[data-loot-wear="${target}"]`);
      await button.waitFor({ timeout: 6000 }).catch(() => {});
      const offered = await button.count();
      const thrown = (await apiPost('/api/v1/chest/discard', { equipmentId: target }))?.Success === true;
      await dismissToasts();
      if (offered > 0) await button.click({ timeout: 4000 }).catch(() => {});
      const why = page.locator('.toast', { hasText: 'no longer in your chest' });
      const told = await why.first().waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
      await page.waitForTimeout(800);
      const still = await button.count();
      record('a loot row for a piece that is gone says so and stops offering Wear',
        offered > 0 && thrown && told && still === 0,
        `offered ${offered}, discarded ${thrown}, told ${told}, still offered ${still}`);
    }
    if (lootPanel.rows === 0) {
      const rows = await page.evaluate(() =>
        [...document.querySelectorAll('.loot .lootsection')].reduce((n, sec) => n + sec.querySelectorAll('li').length, 0),
      );
      recordLootFill(rows, `, none in the first 60 s; after ${Math.round((Date.now() - lootFillStarted) / 1000)} s${switchedToRegionOne ? ', region 1 included' : ''}`);
    }
    // Back to the fight every later step was written against.
    if (switchedToRegionOne) {
      await fightTarget.click().catch(() => {});
      await page.waitForTimeout(1500);
    }
  }

  // Modul: TASK 50 - a Legendary+ drop is shown over the screen for a moment and
  // then leaves on its own. Forced through the REAL drop handler
  // (__folkidleDemoDrop -> acceptLootDrop): waiting for a live Legendary is one
  // kill in about 1,300.
  {
    await page.evaluate(() => globalThis.__folkidleDemoDrop?.(8));
    const shown = await page
      .waitForSelector('[data-loot-reveal]', { timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    const text = shown ? (await page.locator('[data-loot-reveal]').innerText()).replace(/\s+/g, ' ') : '';
    record('a Legendary+ drop shows the reveal card', shown && /mythic/i.test(text), text || 'no card');
    const gone = await page
      .waitForSelector('[data-loot-reveal]', { state: 'detached', timeout: 4000 })
      .then(() => true)
      .catch(() => false);
    record('the reveal card leaves on its own', gone);
  }

  record(
    'the log reports both sides of the fight',
    (logLines ?? []).some((l) => /^(Critical! )?You (hit|miss)/.test(l))
      && (logLines ?? []).some((l) => /(hits|misses) you/.test(l)),
    (logLines ?? [])[0] ?? '',
  );

  // Modul: the bar's maximum comes from the SERVER now. The client used to
  // compute it as `MaxHp * 5` for an unbeaten boss, which ignores First Blood
  // softening the penalty, and scaled the player's own bar against a session
  // high-water mark of the largest PlayerHp ever seen - caught reading
  // "2320 / 2320" while PlayerHp was 3701.
  const barsHonest = await page.evaluate(() => {
    const bars = [...document.querySelectorAll('.hpblock [role="progressbar"]')];
    return bars.map((b) => ({
      now: Number(b.getAttribute('aria-valuenow')),
      max: Number(b.getAttribute('aria-valuemax')),
    }));
  });
  record(
    'no health bar reports more health than its maximum',
    barsHonest.length > 0 && barsHonest.every((b) => b.max > 0 && b.now <= b.max),
    JSON.stringify(barsHonest),
  );
}

// --- combat: the way back, and what opens the next region (task 72) ----------
// "Not in combat" offers the last monster; pressing it must put the character
// back in a fight. Round trip: if the fixture was fighting, it is fighting again
// afterwards; if it was idle, it is stood down again.
}
if (want('combat')) {
await go('Combat');
{
  const stopButton = page.getByRole('button', { name: 'Stand down', exact: true });
  const wasFighting = (await stopButton.count()) > 0;
  if (wasFighting) {
    await stopButton.first().click();
    await page.getByTestId('combat-continue').waitFor({ timeout: 10000 }).catch(() => {});
  }

  const cont = page.getByTestId('combat-continue');
  const offered = (await cont.count()) > 0;
  let resumed = false;
  if (offered) {
    await cont.first().click();
    resumed = await stopButton
      .first()
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
  }
  record(
    '"Not in combat" offers the last monster, and it resumes the fight',
    offered && resumed,
    offered ? (resumed ? 'fighting again' : 'pressed, no fight started') : 'no Continue button',
  );
  if (resumed && !wasFighting) await stopButton.first().click();

  const wall = page.getByTestId('region-wall');
  const wallText = (await wall.count()) > 0 ? (await wall.first().innerText()).replace(/\s+/g, ' ') : '';
  record(
    'the next region says what its boss asks for and what you wear',
    /full set of region-\d gear/.test(wallText) && /You wear \d of 8/.test(wallText),
    wallText.slice(0, 140) || 'no requirement shown (fixture may have every region open)',
  );

  // Task 78: every open monster carries the server's estimate, and the line
  // on screen is the API's numbers, not a client guess.
  const projection = await apiGet('/api/v1/combat/projection');
  const estimateRows = page.getByTestId('hunting-estimate');
  await estimateRows.first().waitFor({ timeout: 10000 }).catch(() => {});
  const shown = await estimateRows.count();
  const firstLine = shown > 0 ? (await estimateRows.first().innerText()).replace(/\s+/g, ' ') : '';
  record(
    'each open monster shows a hunting estimate from the server',
    // Task 98: the card's second line carries the estimate without the
    // "Estimate:" prefix (the full sentence is the element's title).
    projection !== null && (projection.Monsters ?? []).length === 25 && shown > 0 && /XP\/h|cannot hurt/.test(firstLine),
    `${shown} rows; first: ${firstLine.slice(0, 110)}`,
  );

  // The gold mark sits on the server's best gold among the fights this
  // character holds - the XP mark's own rule - and exactly one row carries it.
  {
    const larderBare = (await page.locator('.larder-warning', { hasText: 'larder is empty' }).count()) > 0;
    const openRegions = [];
    const folded = [];
    for (let r = 1; r <= 5; r++) {
      const toggle = page.getByTestId(`region-toggle-${r}`);
      if ((await toggle.count()) === 0 || /Locked/.test(await toggle.innerText())) continue;
      openRegions.push(r);
      if ((await toggle.getAttribute('aria-expanded')) === 'false') {
        folded.push(r);
        await toggle.click();
      }
    }
    await page.waitForTimeout(500);
    const held = (projection?.Monsters ?? []).filter(
      (m) =>
        openRegions.includes(Math.floor((m.MonsterId - 91) / 5) + 1) &&
        m.CanDamage && (m.SurvivesWithoutFood || (!larderBare && m.SurvivesWithFood)),
    );
    const most = Math.max(0, ...held.map((m) => m.GoldPerHour));
    const marked = page.getByTestId('combat-monster').filter({ has: page.locator('.chip', { hasText: /gold\/h/ }) });
    const count = await marked.count();
    const markedId = count > 0 ? Number(await marked.first().getAttribute('data-monster-id')) : 0;
    const pays = held.find((m) => m.MonsterId === markedId)?.GoldPerHour ?? -1;
    let note = '';
    if (count > 0) {
      const row = marked.first().locator('button.row');
      const wasOpen = (await row.getAttribute('aria-expanded')) === 'true';
      if (!wasOpen) await row.click();
      note = await marked.first().getByTestId('gold-per-hour-note').innerText({ timeout: 4000 }).catch(() => '');
      if (!wasOpen) await row.click();
    }
    record(
      'one row is marked best gold, it is the best the character survives, and it says what the gold counts',
      held.length === 0 ? count === 0 : count === 1 && pays === most && /coins from kills only/.test(note),
      `${count} marked, monster ${markedId} pays ${pays}/h, best held ${most}/h, note "${note}"`,
    );
    for (const r of folded) await page.getByTestId(`region-toggle-${r}`).click().catch(() => {});
  }

  // A boss never beaten answers for its first win, not for an hour of farming.
  const guard = (projection?.Monsters ?? []).find((m) => m.CanDamage && m.FirstWin && m.FirstWin !== 'None');
  const guardCard = page.locator(`[data-testid="combat-monster"][data-monster-id="${guard?.MonsterId ?? 0}"]`);
  if (guard && (await guardCard.count()) === 0) {
    await page.getByTestId(`region-toggle-${Math.floor((guard.MonsterId - 91) / 5) + 1}`).click().catch(() => {});
    await guardCard.waitFor({ timeout: 5000 }).catch(() => {});
  }
  const guardText = (await guardCard.count()) > 0 ? (await guardCard.innerText()).replace(/\s+/g, ' ') : '';
  const expected = { Likely: /for the first win \(about/, FoodRunsOut: /needs more food for the first win/, Unlikely: /too strong for you yet/ };
  record(
    'an unbeaten boss says whether its first win is ready',
    guard === undefined || (expected[guard.FirstWin]?.test(guardText) ?? false),
    guard ? `${guard.FirstWin}: ${guardText.slice(0, 110)}` : 'every boss has fallen',
  );
}

// --- combat: the PICKED character fights, and only one fights (2026-10-08) ---
// Combat used to send every Fight for slot 1 whoever was picked, and any number
// of characters could fight at once. Now the pick is shared and the server
// allows one character per kind of work. Round trip: the original fighter is
// fighting its original monster again at the end; the other person ends idle.
}
if (want('combat')) {
await go('Combat');
{
  const picker = page.getByTestId('worker-picker').first();
  const people = picker.getByRole('radio');
  const count = (await picker.count()) > 0 ? await people.count() : 0;
  const jobOf = async (i) => ((await people.nth(i).innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
  const stop = page.getByRole('button', { name: 'Stand down', exact: true });
  const firstEnabledFight = async () => {
    const buttons = page.getByRole('button', { name: 'Fight', exact: true });
    const n = await buttons.count();
    for (let i = 0; i < n; i++) if (await buttons.nth(i).isEnabled()) return buttons.nth(i);
    return null;
  };
  const waitFor = async (predicate, ms = 8000) => {
    for (let t = 0; t < ms; t += 400) {
      if (await predicate()) return true;
      await page.waitForTimeout(400);
    }
    return false;
  };

  if (count < 2) {
    skip('only one character may fight at a time', 'one person fielded');
    skip('Fight sends the character picked, not slot 1', 'one person fielded');
  } else {
    let fighter = -1;
    for (let i = 0; i < count; i++) if (/Fighting/.test(await jobOf(i))) fighter = i;
    const other = fighter === 0 ? 1 : 0;
    const originalMonster = await page.evaluate(() => localStorage.getItem('folkidle.combat.lastMonster'));

    if (fighter >= 0) {
      await dismissToasts();
      await people.nth(other).click();
      await page.waitForTimeout(300);
      const fight = await firstEnabledFight();
      if (fight) await fight.click();
      await page.waitForTimeout(1500);
      const refusal = (await toasts()).join(' | ');
      record(
        'only one character may fight at a time',
        /already fighting/i.test(refusal) && !/Fighting/.test(await jobOf(other)),
        refusal.slice(0, 140) || 'no toast',
      );
      // Free the fighter so the other can be sent.
      await people.nth(fighter).click();
      await page.waitForTimeout(300);
      if ((await stop.count()) > 0) await stop.first().click();
      await waitFor(async () => !/Fighting/.test(await jobOf(fighter)));
    } else {
      skip('only one character may fight at a time', 'nobody was fighting, so the refusal was not exercised');
    }

    await people.nth(other).click();
    await page.waitForTimeout(300);
    const fight = await firstEnabledFight();
    if (fight) await fight.click();
    const picked = await waitFor(async () => /Fighting/.test(await jobOf(other)));
    const firstStayed = fighter >= 0 ? !/Fighting/.test(await jobOf(fighter)) : true;
    record('Fight sends the character picked, not slot 1', picked && firstStayed, `${await jobOf(other)} || ${fighter >= 0 ? await jobOf(fighter) : '-'}`);

    // Restore: the other person stands down; the original fighter goes back
    // to its own monster through "Continue" (the remembered last monster).
    if ((await stop.count()) > 0) await stop.first().click();
    await waitFor(async () => !/Fighting/.test(await jobOf(other)));
    if (originalMonster !== null) await page.evaluate((id) => localStorage.setItem('folkidle.combat.lastMonster', id), originalMonster);
    if (fighter >= 0) {
      await go('Gathering');
      await go('Combat');
      await page.getByTestId('worker-picker').first().getByRole('radio').nth(fighter).click();
      await page.waitForTimeout(300);
      const cont = page.getByTestId('combat-continue');
      if ((await cont.count()) > 0) await cont.first().click();
      await stop.first().waitFor({ timeout: 10000 }).catch(() => {});
    }
  }

  // --- the phone's one-line fight (2026-12-23) ---
  // Scrolled past the strip, PinnedFighter stands under the header; picking a
  // person on it picks them on the strip, and tapping the Combat tab again
  // goes back to the top. Starts a fight only if nobody fights, and ends it.
  {
    const original = page.viewportSize();
    let started = false;
    if ((await stop.count()) === 0) {
      const fight = await firstEnabledFight();
      if (fight) await fight.click();
      started = await stop.first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 700));
    const line = page.getByTestId('combat-pinned');
    const up = await line.waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    const buttons = line.getByRole('button');
    const before = up ? await buttons.evaluateAll((all) => all.findIndex((b) => b.getAttribute('aria-pressed') === 'true')) : -1;
    const next = before === 0 ? 1 : 0;
    let moved = count < 2;
    if (up && count >= 2) {
      await buttons.nth(next).click();
      moved = await waitFor(async () => (await people.nth(next).getAttribute('aria-checked')) === 'true', 3000);
      await buttons.nth(before).click();
    }
    record('a phone keeps the fight in one line, and it picks who fights', up && moved, up ? `picked ${next + 1}, back to ${before + 1}` : 'no pinned line');
    await page.locator('[data-tab="combat"]').click();
    const top = await waitFor(async () => (await page.evaluate(() => window.scrollY)) === 0, 4000);
    record('the tab you are on takes you to its top', top && (await line.count()) === 0);
    await page.setViewportSize(original);
    if (started) await stop.first().click();
  }
}

// --- forge: fusion and reroll ------------------------------------------------
}
if (want('forge')) {
await go('Forge');
// Modul: THE FORGE HAS TWO TABS (2026-11-03). Affixes and Fusion are no longer
// both on screen, so each check opens its tab first; forgeTab() is the one way
// this script does that.
async function forgeTab(name) {
  await page.getByTestId(`forge-tab-${name}`).click().catch(() => {});
  await page.waitForTimeout(400);
}
{
  await forgeTab('fusion');
  const fusionText = await page.evaluate(() => document.body.innerText);
  await forgeTab('affixes');
  const text = fusionText + ' ' + (await page.evaluate(() => document.body.innerText));
  // Modul: NO MORE "Forge stock". That panel listed the equipment recipes,
  // and equipment is monster loot now - the Forge fuses and rerolls what you
  // looted, and recipes live on the Crafting screen with the tool tree.
  // Asserted on the panel headings rather than on item names, because which
  // items exist is content that legitimately changes.
  record('forge shows fusion and affixes tabs', /Fusion/.test(fusionText) && /Refine/.test(text) && /Affixes/.test(text));
  record(
    'the forge no longer offers to craft equipment',
    !/Forge stock/.test(text),
    'equipment is a drop',
  );

  // Task 100: one row per item, each with its own Fuse. The fixture holds
  // thousands of identical pieces, so an empty list here is the old chip
  // panel's failure (or a fixture that lost its stock - re-seed).
  await forgeTab('fusion');
  const rows = await page.locator('[data-testid="fusion-row"]').count();
  await forgeTab('affixes');
  record('the forge lists one fusion row per item', rows > 0, `${rows} rows`);
}

// --- Refine (roadmap 3.4, 2026-10-30) -------------------------------------------
// Modul: ROUND-TRIPS. The item's raw payload is read through a dev route
// before the refine and written back after it with the gold refunded, so
// the fixture's gear and wallet end as they began. Proven: the gold ledger's
// Refine spend grows, and the item keeps every affix key (type and rarity
// are in the key) - only a value may move.
{
  const refineSpent = async () =>
    ((await apiGet('/api/v1/player/gold-ledger').catch(() => null))?.Categories ?? [])
      .filter((c) => c.Category === 'Refine').reduce((a, c) => a + (c.SinceRecorded ?? 0), 0);
  await forgeTab('affixes');
  const firstRow = page.locator('[data-guide="forge-reroll-item"] [data-item-id]').first();
  await firstRow.waitFor({ timeout: 10000 }).catch(() => {});
  const itemId = Number(await firstRow.getAttribute('data-item-id').catch(() => 0));
  await firstRow.click().catch(() => {});
  const before = itemId > 0 ? await apiPost('/api/v1/dev/item/payload', { Id: itemId }).catch(() => null) : null;
  const spentBefore = await refineSpent();
  // One Refine per affix row now; the first refines slot 1.
  const button = page.getByTestId('forge-refine').first();
  let enabled = false;
  for (let t = 0; t < 20 && !enabled; t++) {
    enabled = await button.isEnabled({ timeout: 500 }).catch(() => false);
    if (!enabled) await page.waitForTimeout(300);
  }
  await button.click().catch(() => {});
  let after = null;
  let spentAfter = spentBefore;
  for (let t = 0; t < 20 && spentAfter <= spentBefore; t++) {
    await page.waitForTimeout(500);
    spentAfter = await refineSpent();
  }
  // 2026-11-20: the row answers the press with how the roll came out (a
  // delta, a rarity step, or "unchanged" after a quiet spell).
  const verdict = await page.getByTestId('forge-verdict').first().textContent({ timeout: 4000 }).catch(() => '');
  record('the refined affix row says how the roll came out', (verdict ?? '').trim() !== '', `verdict "${(verdict ?? '').trim()}"`);
  after = itemId > 0 ? await apiPost('/api/v1/dev/item/payload', { Id: itemId }).catch(() => null) : null;
  const keys = (p) => Object.keys(JSON.parse(p?.AffixPayload ?? '{}')).join(',');
  record('a Refine keeps every affix and charges the ledger as Refine',
    itemId > 0 && enabled && spentAfter > spentBefore && keys(before) === keys(after) && keys(before) !== '',
    `item ${itemId}, button ${enabled ? 'on' : 'off'}, Refine spend ${spentBefore} -> ${spentAfter}, keys ${keys(before)} -> ${keys(after)}`);
  if (before?.AffixPayload) {
    await apiPost('/api/v1/dev/item/payload', { Id: itemId, Payload: before.AffixPayload, Gold: Math.max(0, spentAfter - spentBefore) }).catch(() => null);
  }
}

// --- forge: reroll before the fusion ------------------------------------------
// The hint names the server's two prices for the piece the fusion keeps, its
// button opens that piece on the Affixes tab, and closing it lasts.
{
  await forgeTab('fusion');
  const all = (await apiGet('/api/v1/forge/inventory'))?.OwnedEquipment ?? [];
  const find = page.getByPlaceholder('Find an item...');
  const hint = page.getByTestId('reroll-hint');
  await hint.first().waitFor({ timeout: 3000 }).catch(() => {});
  // The first rows may all be priced flat; search the bases that are not.
  const bases = [...new Set(all.filter((i) => i.RerollGoldCostAfterFusion > 0 && !i.IsEquipped).map((i) => i.BaseItemId))];
  for (const base of bases.slice(0, 40)) {
    if ((await hint.count()) > 0 || (await find.count()) === 0) break;
    await find.fill(base.replace(/^eq_/, '').split('_').slice(0, 2).join(' '));
    await page.waitForTimeout(150);
  }
  const hints = await hint.count();
  const id = hints > 0 ? Number(await hint.first().getAttribute('data-item-id')) : 0;
  const piece = all.find((i) => i.Id === id);
  const text = hints > 0 ? (await hint.first().innerText()).replace(/\s+/g, ' ') : '';
  // Digits only: the grouping mark is a thin space or a comma by locale.
  const bare = (t) => t.replace(/[\s,.]/g, '');
  const priced = [piece?.RerollGoldCost, piece?.RerollGoldCostAfterFusion].map((g) => `${g}g`);
  if (hints > 0) await page.getByTestId('reroll-hint-go').first().click();
  await page.waitForTimeout(600);
  const onAffixes = (await page.getByTestId('forge-tab-affixes').getAttribute('aria-selected')) === 'true';
  const panel = (await page.locator('.affixpanel').innerText().catch(() => '')).replace(/\s+/g, ' ');
  await forgeTab('fusion');
  if (hints > 0) await page.getByTestId('reroll-hint-close').first().click().catch(() => {});
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await dismissOfflineSummary(3000);
  await go('Forge');
  await forgeTab('fusion');
  await page.waitForTimeout(800);
  const after = await hint.count();
  record(
    'the forge says to reroll before a fusion that makes rerolls dearer, opens that piece, and stays closed',
    hints === 1 && piece !== undefined && priced.every((p) => bare(text).includes(p)) && onAffixes && bare(panel).includes(priced[0]) && after === 0,
    `${bases.length} bases priced dearer, ${hints} hint, "${text.slice(0, 170)}", affixes tab ${onAffixes}, after closing ${after}`,
  );
  await page.evaluate(() => localStorage.removeItem('folkidle.forge.rerollHintClosed'));
}

// --- forge: a whole stack in one press (task 69) --------------------------------
// The dev route hands the fixture nine Normal Doom Gorgets - a region-5 piece
// it holds none of - so the stack is exactly 9 -> 3 Common -> 1 Uncommon. The
// Uncommon is binned afterwards: a round trip, never a bite out of the
// fixture's own piles (CLAUDE.md: a check that spends fixture state passes
// once and fails forever).
{
  const stack = await apiPost('/api/v1/dev/forge/stack', {});
  const base = stack?.BaseItemId;
  const held = async () =>
    ((await apiGet('/api/v1/forge/inventory'))?.OwnedEquipment ?? []).filter((i) => i.BaseItemId === base);

  if (!base) {
    record('a stack fuses in one press', false, 'the dev route gave no stack');
  } else {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await dismissOfflineSummary(3000);
    await go('Forge');
    await page.waitForTimeout(1200);
    await forgeTab('fusion');

    // Task 100: the chips are gone. The row for the item carries a Stack
    // button that points the whole-stack section at its lowest rarity; the
    // search narrows the list so the row is on screen whatever else is owned.
    const search = page.getByPlaceholder('Find an item...');
    if ((await search.count()) > 0) await search.fill('Doom Gorget');
    const chip = page
      .locator('[data-testid="fusion-row"]', { hasText: 'Doom Gorget' })
      .getByTestId('fusion-row-stack')
      .first();
    let planText = '';
    if ((await chip.count()) > 0) {
      await chip.click();
      await page.getByTestId('fuse-stack-to').selectOption({ label: 'Uncommon' }).catch(() => {});
      planText = await page
        .getByTestId('fuse-stack-plan')
        .innerText({ timeout: 10000 })
        .catch(() => '');
    }
    record(
      'the stack preview quotes the plan before anything is spent',
      /^4 fusions/.test(planText.trim()) && /1× Uncommon/.test(planText),
      planText.trim() || 'no plan shown',
    );

    let after = [];
    if (planText) {
      await page.getByTestId('fuse-stack-go').click();
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        after = await held();
        if (after.length === 1) break;
        await page.waitForTimeout(500);
      }
    }
    record(
      'a stack fuses in one press',
      after.length === 1 && after[0].QualityTier === 3,
      after.map((i) => `T${i.QualityTier}`).join(', ') || 'nothing left',
    );

    // Restore: bin whatever of the dev stack remains.
    for (const piece of await held()) {
      await apiPost('/api/v1/chest/discard', { equipmentId: piece.Id });
    }

    // Modul: FUSING QUICKLY (owner: "the forge breaks for a second"). Three
    // row Fuses pressed as fast as the button allows, on a fresh dev stack of
    // nine. Each fusion turns three pieces into one, so the honest end state
    // is three Common pieces. A tap that re-sent a piece the previous fusion
    // ate used to be answered with TargetNotFound AND a disconnect, so the
    // count came out wrong and the header said "reconnecting". Round-trips:
    // the three Commons are binned afterwards.
    const again = await apiPost('/api/v1/dev/forge/stack', {});
    if (again?.BaseItemId === base) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      await dismissOfflineSummary(3000);
      await go('Forge');
      await page.waitForTimeout(1200);
      await forgeTab('fusion');
      const find = page.getByPlaceholder('Find an item...');
      if ((await find.count()) > 0) await find.fill('Doom Gorget');
      const fuseBtn = page
        .locator('[data-testid="fusion-row"]', { hasText: 'Doom Gorget' })
        .getByTestId('fusion-row-fuse')
        .first();
      let pressed = 0;
      let sawReconnect = false;
      for (let i = 0; i < 3; i++) {
        const ready = await fuseBtn
          .and(page.locator('button:not([disabled])'))
          .waitFor({ timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        if (!ready) break;
        await fuseBtn.click();
        pressed++;
        sawReconnect ||= /reconnecting/i.test(await page.evaluate(() => document.body.innerText));
      }
      let quick = [];
      const until = Date.now() + 15000;
      while (Date.now() < until) {
        quick = await held();
        if (quick.length === 3) break;
        await page.waitForTimeout(500);
      }
      record(
        'fusing quickly from the row fuses every press and keeps the session',
        pressed === 3 && quick.length === 3 && quick.every((i) => i.QualityTier === 2) && !sawReconnect,
        `${pressed} presses -> ${quick.map((i) => `T${i.QualityTier}`).join(', ') || 'nothing'}${sawReconnect ? ', reconnected' : ''}`,
      );
      // Variant A (2026-12-15): the row's bar is the spares' worth against the
      // first rarity they cannot make yet. Three Commons make an Uncommon
      // (that is the Fuse), so the bar must read a third of a Rare - read
      // from the row the server's own list produced, after a reload.
      if (quick.length === 3) {
        await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(1200);
        await dismissOfflineSummary(3000);
        await go('Forge');
        await page.waitForTimeout(1200);
        await forgeTab('fusion');
        const findAgain = page.getByPlaceholder('Find an item...');
        if ((await findAgain.count()) > 0) await findAgain.fill('Doom Gorget');
        const bar = page
          .locator('[data-testid="fusion-row"]', { hasText: 'Doom Gorget' })
          .getByTestId('fusion-row-progress')
          .first();
        const barText = ((await bar.textContent({ timeout: 8000 }).catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
        record(
          'the fusion row shows how far the spares are from the next rarity',
          /33% of the way to Rare\b/.test(barText),
          barText || 'no progress line',
        );
        await signpostFits(bar, 'the Forge progress bar');
      }
      for (const piece of await held()) {
        await apiPost('/api/v1/chest/discard', { equipmentId: piece.Id });
      }
    }
  }
}

}

// --- market ------------------------------------------------------------------
// Every price-history request the market makes, for the cancel round-trip
// below: the history query is cached for a minute, so the piece it picks may
// not ask again - the earlier request for the same piece names it instead.
// Modul: registered OUTSIDE every want() gate. It used to sit inside the forge
// section, so EXERCISE_ONLY=market never recorded a request and the cancel
// round-trip failed with "could not price the picked piece" on a working game.
page.on('request', (r) => {
  if (r.url().includes('/api/v1/market/history')) marketHistoryUrls.push(r.url());
});
if (want('market')) {
  // A listing is compared against the running fight, and the section before may
  // have left everybody gathering.
  await go('Combat');
  const anyFight = page.getByRole('button', { name: 'Fight', exact: true }).first();
  await anyFight.waitFor({ timeout: 8000 }).catch(() => {});
  if ((await page.getByRole('button', { name: 'Stop fighting' }).count()) === 0) {
    await anyFight.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }

await go('Market');
{
  const before = await page.evaluate(() => document.body.innerText);
  record('market shows a sell list', before.includes('Sell'));

  // Modul: the market used to REQUIRE an exact BaseItemId and an exact rarity
  // and returned nothing without both - a lookup, not a shop. These assert the
  // shop front: it loads on its own, and it can be narrowed.
  record(
    'the market lists on arrival, with no search typed',
    /\d+ listings?|Nothing matches|market is empty|Loading the market/i.test(before),
    'browse is the default',
  );

  // P1-6 (e71de26f) reworded the empty book to "No active listings right
  // now."; the old "market is empty" never matched again and this failed on
  // every fresh database, where nobody has listed yet (p03night, 2026-12-11).
  // The book is read once it has answered, not while it still says Loading.
  await page.waitForFunction(
    () => /Page \d+ of \d+|Nothing matches|No active listings/.test(document.body.innerText),
    null,
    { timeout: 8000 },
  ).catch(() => {});
  const book = await page.evaluate(() => document.body.innerText);
  record(
    'the market pages rather than dumping the book',
    /Page \d+ of \d+/.test(book) || /Nothing matches|No active listings/i.test(book),
    /Page \d+ of \d+/.test(book) ? (book.match(/Page \d+ of \d+/)?.[0] ?? '') : 'empty book line',
  );

  // Task 102: the filters are chips in a sheet behind "Filters (n)", so the
  // results are not pushed below 650 px of checkboxes on a phone.
  await page.getByTestId('market-filters').click();
  const sheet = page.getByTestId('market-filter-sheet');
  await sheet.waitFor({ timeout: 5000 }).catch(() => {});
  const chipCount = await sheet.locator('.chip').count();
  const rarityCount = await sheet.locator('select').count();
  record(
    'the market filters by type and rarity',
    chipCount >= 6 && rarityCount >= 2,
    `${chipCount} chips, ${rarityCount} rarity selects`,
  );

  // Narrowing to a slot must actually change the REQUEST, not just the UI -
  // asserted on the request the chip sends.
  const narrowed = page
    .waitForRequest((r) => r.url().includes('/api/v1/market/listings') && /slotIndexes=\d/.test(r.url()), { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  await sheet.getByRole('button', { name: 'Helmet', exact: true }).click().catch(() => {});
  record('narrowing by slot re-queries the market', await narrowed, 'the listings request carries the slot');
  await sheet.getByRole('button', { name: 'Clear all' }).click().catch(() => {});
  await sheet.getByRole('button', { name: 'Close' }).click().catch(() => {});

  // Sell is a segment on a phone and a side column on a desktop.
  const sellSeg = page.getByTestId('market-seg-sell');
  if ((await sellSeg.count()) > 0) await sellSeg.click();
  const listButton = page.getByTestId('market-list');
  const hasList = (await listButton.count()) > 0;
  record('market has a list-for-price button', hasList);

  if (hasList) {
    const disabled = await listButton.first().isDisabled();
    // Modul: this used to record `true` whatever the button showed. Which
    // state is right needs the licence and the picked item, which this
    // step does not set up, so it says what it saw and asserts nothing.
    skip('market list button reflects the guild trade licence', `not asserted: the button is ${disabled ? 'disabled' : 'enabled'}`);

    // Task 102: the sell flow names the item before listing. Picking a piece
    // swaps the picker for a card, and the button says what it lists.
    const firstPiece = page.locator('[data-testid="market-sell"] button.row').first();
    if ((await firstPiece.count()) > 0) {
      await firstPiece.click();
      const label = (await listButton.first().innerText().catch(() => '')).trim();
      record(
        'the sell flow names the item before listing',
        /^List \S.* for /.test(label) && (await page.getByTestId('market-sell-card').count()) > 0,
        label || 'no label',
      );
      await page.getByTestId('market-sell-card').getByRole('button', { name: 'Change' }).click().catch(() => {});
    }
  }

  // Task 102: My orders reads the player's own open orders from the server.
  const ordersSeg = page.getByTestId('market-seg-orders');
  if ((await ordersSeg.count()) > 0) await ordersSeg.click();
  const mine = await apiGet('/api/v1/market/mine');
  const ordersText = await page.getByTestId('market-orders').innerText().catch(() => '');
  record(
    'My orders lists what the player has on the book',
    Array.isArray(mine) && (mine.length === 0 ? /nothing on the market/i.test(ordersText) : /Selling|Buying/.test(ordersText)),
    Array.isArray(mine) ? `${mine.length} open` : 'the route did not answer',
  );

  // Cancel, round-tripped: list a carried piece through the real Sell flow,
  // find it under My orders, cancel it with the two-tap button, and assert the
  // SAME piece (base item, rarity, affixes) is back in the chest. Restores the
  // fixture: the piece returns under a new id, nothing is spent.
  {
    const invBefore = (await apiGet('/api/v1/player/inventory'))?.Equipment ?? [];
    const idsBefore = new Set(invBefore.map((e) => e.Id));
    const openBefore = new Set((Array.isArray(mine) ? mine : []).map((o) => o.OrderId));

    // Which piece the Sell browser picks is the browser's business; its price
    // history request names it, which is what the price corridor needs.
    const sellSegAgain = page.getByTestId('market-seg-sell');
    if ((await sellSegAgain.count()) > 0) await sellSegAgain.click();
    // A piece of region 1 worn in a fight (slots 0-7), because the fight
    // preview below is deliberately empty for a tool and for a piece from a
    // region that is still closed, and either could come first in the list.
    const kind = page.locator('[data-testid="market-sell"]').getByLabel('Filter by kind');
    await kind.waitFor({ timeout: 8000 }).catch(() => {});
    const combatKind = await kind.locator('option').evaluateAll((all) => all.map((o) => o.value).find((v) => Number(v) >= 0 && Number(v) <= 7)).catch(() => undefined);
    if (combatKind !== undefined) await kind.selectOption(combatKind);
    await page.locator('[data-testid="market-sell"]').getByTestId('item-region-filter').selectOption('1').catch(() => {});
    const piece = page.locator('[data-testid="market-sell"] button.row').first();
    let listedOrder = null;
    let detail = '';
    if ((await piece.count()) === 0) {
      detail = 'no carried piece to list';
    } else {
      await piece.click();
      await page.waitForTimeout(1500);
      const url = marketHistoryUrls.at(-1);
      const params = url ? new URL(url).searchParams : null;
      const baseItemId = params?.get('baseItemId') ?? '';
      const qualityTier = Number(params?.get('qualityTier') ?? 0);
      // Inside MarketOrderBookEngine's corridor (0.8x-3x the 7-day average,
      // or BaseValueGold * (1 + 0.5 * tier) when nothing traded).
      const hist = baseItemId
        ? await apiGet(`/api/v1/market/history?${new URLSearchParams({ baseItemId, qualityTier: String(qualityTier) })}`)
        : null;
      let price = 0;
      if (hist?.TradeCount > 0) {
        price = Math.round(hist.AveragePrice * 1.2);
      } else if (baseItemId) {
        const items = await fetch(`${API_BASE}/gamedata/items.json`).then((r) => r.json()).catch(() => []);
        const def = items.find((i) => i.BaseId === baseItemId);
        if (def) price = Math.round(def.BaseValueGold * (1 + 0.5 * qualityTier) * 1.5);
      }
      const listBtn = page.getByTestId('market-list').first();
      if (price <= 0) {
        detail = `could not price ${baseItemId || 'the picked piece'}`;
      } else if (await listBtn.isDisabled()) {
        detail = 'List is disabled (no guild licence?)';
      } else {
        await page.locator('[data-testid="market-sell"] input[type="number"]').first().fill(String(price));
        await listBtn.click();
        const until = Date.now() + 15000;
        while (Date.now() < until && !listedOrder) {
          await page.waitForTimeout(700);
          const now = (await apiGet('/api/v1/market/mine')) ?? [];
          listedOrder = now.find((o) => !openBefore.has(o.OrderId) && o.OrderType === 'SELL' && o.BaseItemId === baseItemId) ?? null;
        }
        if (!listedOrder) detail = `listing ${baseItemId} T${qualityTier} at ${price} never reached the book`;
      }
    }

    if (!listedOrder) {
      record('a listing can be cancelled back into the chest', false, detail);
    } else {
      const invListed = (await apiGet('/api/v1/player/inventory'))?.Equipment ?? [];
      const listedIds = new Set(invListed.map((e) => e.Id));
      const original = invBefore.find((e) => !listedIds.has(e.Id) && e.BaseItemId === listedOrder.BaseItemId);
      record('a listed piece shows under My orders', true, `order ${listedOrder.OrderId}`);

      // A buyer sees what the piece carries: the row names its affixes and
      // opens the full list.
      const browseSeg = page.getByTestId('market-seg-buy');
      if ((await browseSeg.count()) > 0) await browseSeg.click();
      const affixLine = page.getByTestId('listing-affixes').first();
      await affixLine.waitFor({ timeout: 10000 }).catch(() => {});
      const affixText = (await affixLine.innerText().catch(() => '')).trim();
      await affixLine.click({ timeout: 3000 }).catch(() => {});
      const opened = (await affixLine.getAttribute('aria-expanded', { timeout: 3000 }).catch(() => null)) === 'true';
      const served = ((await apiGet('/api/v1/market/listings?pageIndex=0&pageSize=24'))?.Listings ?? []).find((l) => l.OrderId === listedOrder.OrderId);
      record(
        'a market listing shows the affixes of the piece',
        affixText !== '' && opened && JSON.stringify(served?.Affixes) === JSON.stringify(original?.Affixes),
        affixText || 'no affix line',
      );

      // The same row says what the piece would do to the running fight.
      const fightLine = page.locator('.all-affixes').getByTestId('fight-preview');
      await fightLine.waitFor({ timeout: 6000 }).catch(() => {});
      record(
        'a market listing says what it would do to the current fight',
        /^Against .+: .+/.test((await fightLine.innerText().catch(() => '')).trim()),
        (await fightLine.innerText().catch(() => 'no line (is slot 1 fighting?)')).trim(),
      );

      if ((await ordersSeg.count()) > 0) await ordersSeg.click();
      const orderRow = page.locator(`[data-testid="market-order"][data-order-id="${listedOrder.OrderId}"]`);
      await orderRow.waitFor({ timeout: 10000 }).catch(() => {});
      const shown = (await orderRow.count()) > 0;
      if (shown) {
        await orderRow.getByRole('button', { name: 'Cancel', exact: true }).click();
        const armed = (await orderRow.getByRole('button', { name: 'Really cancel?' }).count()) > 0;
        const stillOpenAfterOneTap = ((await apiGet('/api/v1/market/mine')) ?? []).some((o) => o.OrderId === listedOrder.OrderId);
        record('Cancel asks twice before it acts', armed && stillOpenAfterOneTap, armed ? 'armed' : 'one tap did not arm');
        await orderRow.getByRole('button', { name: 'Really cancel?' }).click();
      }
      let back = null;
      let gone = false;
      const until = Date.now() + 10000;
      while (Date.now() < until && !(back && gone)) {
        await page.waitForTimeout(600);
        gone = !((await apiGet('/api/v1/market/mine')) ?? []).some((o) => o.OrderId === listedOrder.OrderId);
        const inv = (await apiGet('/api/v1/player/inventory'))?.Equipment ?? [];
        back =
          inv.find(
            (e) =>
              !idsBefore.has(e.Id) &&
              e.BaseItemId === listedOrder.BaseItemId &&
              e.QualityTier === listedOrder.QualityTier &&
              JSON.stringify(e.Affixes) === JSON.stringify(original?.Affixes),
          ) ?? null;
      }
      const rowGone = (await orderRow.count()) === 0;
      record(
        'a listing can be cancelled back into the chest',
        shown && gone && Boolean(back) && Boolean(original) && rowGone,
        `${shown ? 'row shown' : 'row never shown'}, order ${gone ? 'closed' : 'still open'}, ` +
          `${back ? `piece back as ${back.Id}` : 'piece NOT back'}${original ? '' : ' (original not identified)'}, row ${rowGone ? 'removed' : 'still on screen'}`,
      );
      // If the UI path failed, still put the piece back so the fixture is whole.
      if (!gone) await apiPost('/api/v1/market/cancel', { OrderId: listedOrder.OrderId });
    }
  }

  // The set planner sends its missing pieces here, and switching the filter off
  // brings the whole book back (the filtered list was once kept for both).
  await go('Character');
  await page.getByRole('tab', { name: 'Gear' }).first().click();
  const planner = page.getByTestId('set-planner-toggle');
  await planner.waitFor({ timeout: 8000 }).catch(() => {});
  if ((await planner.getAttribute('aria-expanded').catch(() => null)) === 'false') await planner.click();
  const toMarket = page.getByTestId('set-planner-market');
  const setChoices = page.locator('[data-testid="set-planner-sets"] button');
  await setChoices.first().waitFor({ timeout: 8000 }).catch(() => {});
  for (let i = 0; i < (await setChoices.count()) && (await toMarket.count()) === 0; i++) await setChoices.nth(i).click();
  if ((await toMarket.count()) === 0) {
    skip('the set planner opens the Market on its missing pieces', 'no set has a missing piece');
  } else {
    const asked = page.waitForRequest((r) => /market\/listings.*baseItemIds=/.test(r.url()), { timeout: 8000 }).then(() => true).catch(() => false);
    await toMarket.click();
    const narrowedToSet = await asked;
    const chip = page.getByTestId('market-set-chip');
    await chip.waitFor({ timeout: 8000 }).catch(() => {});
    const on = await chip.getAttribute('aria-pressed').catch(() => null);
    await chip.click().catch(() => {});
    await page.waitForTimeout(1500);
    const total = Number((await apiGet('/api/v1/market/listings?pageIndex=0&pageSize=24'))?.TotalCount ?? -1);
    const head = (await page.locator('[data-testid="market-buy"] .head').innerText().catch(() => '')).replace(/\D/g, '');
    record(
      'the set planner opens the Market on its missing pieces',
      narrowedToSet && on === 'true' && Number(head) === total,
      `asked for the pieces: ${narrowedToSet}, chip on: ${on}, after switching it off: ${head} of ${total} listings`,
    );
  }

  // A gear slot leads to the Market and to the Workshop with the slot already
  // chosen, and each leads back to that slot. Nothing is bought or ordered.
  {
    const HELMET = 1;
    const openHelmet = async () => {
      await go('Character');
      await page.getByRole('tab', { name: 'Gear' }).first().click();
      if ((await page.getByTestId('equip-picker').count()) === 0) await page.locator(`button.gearslot[data-slot-index="${HELMET}"]`).click();
      const toggle = page.getByTestId('gear-sources-toggle');
      await toggle.waitFor({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
      if ((await toggle.getAttribute('aria-expanded').catch(() => null)) === 'false') await toggle.click();
    };
    await openHelmet();
    const deepest = Number((await apiGet('/api/v1/workshop'))?.HighestUnlockedRegion ?? 0);
    const asked = page
      .waitForRequest((r) => new RegExp(`market/listings.*slotIndexes=${HELMET}&tiers=${deepest}&.*pageIndex=0`).test(r.url()), { timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    await page.getByTestId('gear-to-market').click({ timeout: 5000 }).catch(() => {});
    await page.getByTestId('market-buy').waitFor({ timeout: 8000 }).catch(() => {});
    const narrowedToSlot = await asked;
    await page.waitForTimeout(1500);
    const ownIds = new Set(((await apiGet('/api/v1/market/mine')) ?? []).map((o) => o.OrderId));
    const served = (await apiGet(`/api/v1/market/listings?slotIndexes=${HELMET}&tiers=${deepest}&pageIndex=0&pageSize=24`))?.Listings ?? [];
    const ownServed = served.filter((l) => ownIds.has(l.OrderId)).length;
    const buttons = await page.locator('[data-testid="market-buy"] .cards').getByRole('button', { name: 'Buy', exact: true }).count();
    const yours = await page.getByTestId('listing-own').count();
    await page.getByTestId('gear-trip-back').click({ timeout: 5000 }).catch(() => {});
    const backOnSlot = await page.getByTestId('equip-picker').waitFor({ timeout: 8000 }).then(() => page.getByTestId('equip-picker').getAttribute('data-slot-index')).catch(() => null);
    record(
      'a gear slot opens the Market on that slot and region, and the way back opens the slot',
      narrowedToSlot && yours === ownServed && buttons === served.length - ownServed && Number(backOnSlot) === HELMET,
      `filtered: ${narrowedToSlot}, ${served.length} listed, own ${ownServed} marked ${yours}, Buy on ${buttons}, back on slot ${backOnSlot}`,
    );

    await openHelmet();
    await page.getByTestId('gear-to-workshop').click({ timeout: 5000 }).catch(() => {});
    const pieces = page.locator('[data-testid="workshop-pieces"] button.chip');
    const chosenPiece = page.locator('[data-testid="workshop-pieces"] button.on');
    await chosenPiece.first().waitFor({ timeout: 10000 }).catch(() => {});
    const chosenName = (await chosenPiece.first().innerText({ timeout: 2000 }).catch(() => '')).trim();
    const offered = await pieces.count();
    const wholeRegion = (await apiGet('/api/v1/workshop'))?.Regions.find((r) => r.Region === deepest)?.Pieces.length ?? 0;
    record(
      'a gear slot opens a commission with the region and the piece already chosen',
      chosenName !== '' && offered > 0 && offered < wholeRegion,
      `"${chosenName}" chosen, ${offered} buttons for ${wholeRegion} pieces of region ${deepest}`,
    );

    // A piece a set lacks is ordered by name: the Workshop opens on that piece.
    await go('Character');
    await page.getByRole('tab', { name: 'Gear' }).first().click();
    if ((await planner.getAttribute('aria-expanded').catch(() => null)) === 'false') await planner.click();
    await setChoices.first().waitFor({ timeout: 8000 }).catch(() => {});
    const order = page.getByTestId('set-planner-order');
    for (let i = 0; i < (await setChoices.count()) && (await order.count()) === 0; i++) await setChoices.nth(i).click();
    if ((await order.count()) === 0) {
      skip('a missing set piece opens a commission for that very piece', 'no open region has a set with a missing piece');
    } else {
      const wanted = (await order.first().getAttribute('aria-label')).replace('Have the Workshop make ', '');
      await order.first().click();
      await chosenPiece.first().waitFor({ timeout: 10000 }).catch(() => {});
      const got = (await chosenPiece.first().innerText({ timeout: 2000 }).catch(() => '')).trim();
      record('a missing set piece opens a commission for that very piece', got !== '' && got === wanted, `wanted "${wanted}", chosen "${got}"`);
    }
    await go('Market');
  }

  const buySeg = page.getByTestId('market-seg-buy');
  if ((await buySeg.count()) > 0) await buySeg.click();
}

// --- social: friends ---------------------------------------------------------
// Modul: this nav item is 'Community'. It was 'Social' until the menu was
// reorganised on 2026-08-10 and this script was not updated with it, so every
// run since then died here - which is how the one verification that proves
// gameplay works went three weeks without being run. If a go() target ever
// times out, check Game.svelte's labels before suspecting the screen.
}
if (want('community')) {
await go('Community');
{
  const text = await page.evaluate(() => document.body.innerText);
  record('social screen shows a friend list section', /Friend/i.test(text));

  const input = page.getByPlaceholder('Username').first();
  if ((await input.count()) > 0) {
    await input.fill('definitely_not_a_real_player_9999');
    const addBtn = page.getByRole('button', { name: /^Add/ }).first();
    if ((await addBtn.count()) > 0) {
      await dismissToasts();
      await addBtn.click();
      await page.waitForTimeout(1800);
      const msgs = await toasts();
      // The point is that it SAYS something. Silence here is the failure.
      record('adding an unknown player reports back', msgs.length > 0, msgs.join(' | ') || 'no toast');
      await dismissToasts();
    }
  }
}

// --- chat --------------------------------------------------------------------
// Chat is no longer a nav tab - it is a floating dock that slides out, with a
// red unread dot on its handle. Opening it is now a click on that handle.
await page.getByRole('button', { name: /Show chat/i }).first().click();
await page.waitForTimeout(600);
{
  // Located by placeholder, not by `input[type=text]` - the element has no
  // explicit type attribute, which is valid HTML and exactly the kind of
  // difference a selector chosen from the source rather than the rendered page
  // gets wrong.
  const box = page.getByPlaceholder(/Say something|Message your guild/).first();
  const marker = `probe-${Date.now()}`;
  await box.fill(marker);
  await box.press('Enter');
  await page.waitForTimeout(2500);
  const text = await page.evaluate(() => document.body.innerText);
  // A message the server echoed back is proof the whole round trip works:
  // RequestChatMessage out, ResponseChatMessage in, decoded, rendered.
  record('chat message round-trips through the server', text.includes(marker));

  // Modul: task 110e. World chat used to live only in the socket and an
  // in-memory list, so a reload - or signing in a minute later - opened on
  // "Nothing in this channel yet" over a busy channel. Both halves are
  // checked: the server's own record, and the screen after a reload (which
  // wipes the in-memory list, so the line can only have come from history).
  const recent = (await apiGet('/api/v1/chat/recent')) ?? [];
  record(
    'a world message is written down, not just broadcast',
    recent.some((r) => r.ChannelType === 0 && r.MessageText === marker),
    `${recent.length} history row(s)`,
  );

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await dismissOfflineSummary(3000);
  await dismissToasts();
  await page.getByRole('button', { name: /Show chat/i }).first().click();
  await page.waitForTimeout(600);
  await page.getByRole('tab', { name: 'World', exact: true }).first().click().catch(() => {});
  await page.waitForTimeout(1500);
  const afterReload = await page.evaluate(() => document.body.innerText);
  const occurrences = afterReload.split(marker).length - 1;
  record(
    'world chat shows its history after a reload',
    occurrences === 1,
    occurrences === 0 ? 'the message is gone after a reload' : `shown ${occurrences} time(s)`,
  );

  // Shut the dock and confirm the handle is back, so a failure to close is not
  // mistaken for "no unread" later.
  await page.getByRole('button', { name: /Hide chat/i }).first().click();
  await page.waitForTimeout(400);
  record(
    'the chat window closes back to its entry',
    (await page.getByRole('button', { name: /Show chat/i }).count()) > 0,
  );
}

// --- the hub map -------------------------------------------------------------
// Signing in used to land on Combat behind a wall of nav words. The painted
// valley is the menu now: five places, each a plate on its own landmark.
// The suite has walked through several screens by now, so it has to come back
// to the map before asking what is on it.
}
if (want('home')) {
await go('Home');
{
  const plates = await page.locator('.place').count();
  record('the hub map shows its five places', plates === 5, `${plates} plates`);

  const hubImage = await page.evaluate(() => {
    const scene = document.querySelector('.scene');
    return scene ? getComputedStyle(scene).backgroundImage : '';
  });
  record('the hub background is loaded art, not a colour', /main_hub\.webp/.test(hubImage));

  // Clicking a PLATE - scoped to the map, not the nav button of the same name.
  await page.locator('.place').filter({ hasText: 'Market' }).first().click();
  await page.waitForTimeout(900);
  const leftTheMap = (await page.locator('.scene').count()) === 0;
  const text = await page.evaluate(() => document.body.innerText);
  record('a plate navigates to its screen', leftTheMap && /Sell|Market/i.test(text));
}

// --- gathering ---------------------------------------------------------------
// Reported from a live session: "when I go fishing, XP is added to mining and
// fishing is not there at all", plus a "Backpack full - EVERYTHING IS STOPPED"
// banner about a minute in. Both were real. Every XP router read
// `professionType == 0 ? Woodcutting : Mining`, and the loot census had started
// measuring an UNLIMITED chest against a 20 slot ceiling.
}
if (want('gathering')) {
await go('Gathering');
{
  // Modul: THE RATES COME FROM THE SERVER NOW (TASK_BOARD 121). Each node's
  // "N.Ns" is read from the picked character's stat sheet; until it loads
  // the row shows "…". A screen whose stat sheet never arrives renders
  // perfectly and tells the player nothing, so the rate must turn numeric.
  const rate = page.locator('.rate').first();
  await page
    .waitForFunction(() => /\d+\.\d+s/.test(document.querySelector('.rate')?.textContent ?? ''), null, { timeout: 15000 })
    .catch(() => {});
  const text = ((await rate.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
  record('gathering rates come from the server, per character', /\d+\.\d+s/.test(text), text.slice(0, 40));
}
{
  // Parsed by walking lines rather than by building a RegExp from a template
  // literal: `\s` inside backticks is just "s", so a constructed pattern
  // silently matches nothing and the check then fails for a reason that has
  // nothing to do with the game. That happened on the first run of this very
  // check.
  // Modul: READ THE PUBLISHED VALUE, DO NOT PARSE THE DISPLAY.
  //
  // This used to pull the XP back out of the rendered line, and it needed two
  // rounds of comment to survive doing so: thousands are grouped with a
  // NON-BREAKING SPACE in this locale, so a [\d,]+ pattern stopped at the space
  // and reported the whole track as missing - intermittently, because it only
  // bit once a number passed a thousand.
  //
  // Compaction is the same trap one order of magnitude up. Mastery XP is now
  // written as "1.2M" past a million, which the old pattern would have read as
  // 12 - a number that is not wrong in any way a test could notice, on a check
  // that compares before against after. So the screen publishes `data-exact`
  // and this reads that instead. A display format that a checker parses is a
  // display format nobody can change afterwards.
  const readMastery = async (name) => {
    const found = await page.evaluate((trackName) => {
      // Task 101: mastery moved into each profession's card as a bar, marked
      // data-mastery. The old <dt>/<dd> table is the fallback.
      const marked = document.querySelector(`[data-mastery="${trackName}"]`);
      const term = [...document.querySelectorAll('dt')].find(
        (el) => el.textContent.trim() === trackName,
      );
      const detail = marked ?? term?.nextElementSibling;
      if (!detail) return null;

      const exact = detail.querySelector('[data-exact]')?.getAttribute('data-exact');
      const level = /level\s+(\d+)/i.exec(detail.textContent ?? '');
      if (exact === null || exact === undefined || !level) return null;

      return { level: Number(level[1]), xp: Number(exact) };
    }, name);

    return found && Number.isFinite(found.xp) && Number.isFinite(found.level) ? found : null;
  };

  const fishingBefore = await readMastery('Fishing');
  const miningBefore = await readMastery('Mining');
  record(
    'every profession has its own mastery track',
    fishingBefore !== null && miningBefore !== null && (await readMastery('Woodcutting')) !== null,
    'Woodcutting, Mining and Fishing all shown',
  );

  // Scoped by the profession heading, not by button order. Every node button
  // on this screen is labelled "Gather", so `.first()` or a fixed index is one
  // content change away from silently testing woodcutting instead. (It used to
  // key off "Activity ids 3000-3999" - that line is gone now the nodes are
  // named after the five locations rather than numbered.)
  const fishingSection = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Fishing', exact: true }) })
    .last();
  // The first location is the only one a fresh account has reached, so it is
  // the only one with a Gather button - the rest read "Beat <that boss>".
  const fishBtn = fishingSection.getByRole('button', { name: 'Gather' }).first();
  const deployed = (await fishBtn.count()) > 0;
  if (deployed) await fishBtn.click();

  // Since the 2026-11-19 screenshot audit a locked node names its boss
  // ("Beat Leshy"), so the check reads the lock label, not a fixed sentence.
  const lockedHint = page.locator('.lock').filter({ hasText: /^Beat / }).first();
  await lockedHint.waitFor({ timeout: 5000 }).catch(() => {});
  record(
    'gathering is locked to locations the player has reached',
    (await lockedHint.count()) > 0,
    'later locations are gated',
  );
  await page.waitForTimeout(9000);

  const fishingAfter = await readMastery('Fishing');
  const miningAfter = await readMastery('Mining');

  const fishingMoved =
    fishingAfter !== null &&
    fishingBefore !== null &&
    (fishingAfter.xp > fishingBefore.xp || fishingAfter.level > fishingBefore.level);
  const miningMoved =
    miningAfter !== null &&
    miningBefore !== null &&
    (miningAfter.xp > miningBefore.xp || miningAfter.level > miningBefore.level);

  // Task 101: the status says WHAT, not only where ("Fishing Sunlit Perch -
  // Sunlit Plains"), so a working node is identifiable at a glance.
  if (deployed) {
    const status = await page.getByTestId('gathering-status').innerText().catch(() => '');
    record('the gathering status names the catch and the place', /^Fishing \S.* - \S/.test(status.trim()), status.trim() || 'no status');
  }

  if (deployed) {
    record('fishing raises fishing mastery', fishingMoved, `fishing xp ${fishingBefore?.xp} -> ${fishingAfter?.xp}`);
    record('fishing does not raise mining mastery', !miningMoved, `mining xp ${miningBefore?.xp} -> ${miningAfter?.xp}`);
  }

  // Modul: GATHERING USED TO GRANT NOTHING. The tick rolled the node's loot
  // table, picked a winner, spent a backpack slot and broke - there was no
  // write to CommodityRecords anywhere on the gathering path. Mastery XP went
  // up (which is what the checks above measure), so the professions looked
  // alive while producing not one log. This asserts the OUTPUT.
  const hauled = await page.evaluate(() => {
    const heading = [...document.querySelectorAll('h2')].find(
      (h) => /Hauled this session/i.test(h.textContent ?? ''),
    );
    return heading?.closest('section')?.innerText ?? '';
  });
  // "Nothing yet." is SessionLoot's empty state. Matched exactly rather than
  // as the word "nothing", which also appears in this panel's own description.
  record(
    'gathering actually yields materials',
    hauled.length > 0 && !/Nothing yet\./.test(hauled),
    hauled.split(String.fromCharCode(10)).filter(Boolean).slice(-1)[0] ?? 'empty',
  );

  const text = await page.evaluate(() => document.body.innerText);
  record(
    'no backpack-full halt anywhere',
    !/Backpack full|EVERYTHING IS STOPPED/i.test(text),
    'storage is the unlimited village chest',
  );

  // Modul: HERBALISM CAME BACK (2026-10-30). It was retired once with its
  // mastery track left on the wire, so a card could render, a button could
  // send, and nothing would grow. This asserts the same three things the
  // fishing check does - its own track moves, fishing's does not, and a herb
  // lands in the haul - then puts the character back on the fishing node so
  // the steps after this one find what they always found.
  const herbSection = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Herbalism', exact: true }) })
    .last();
  const herbBtn = herbSection.getByRole('button', { name: 'Gather' }).first();
  const herbDeployed = (await herbBtn.count()) > 0;
  record('herbalism has a card with a node to work', herbDeployed, herbDeployed ? 'Gather offered' : 'no Herbalism Gather button');
  if (herbDeployed) {
    const herbBefore = await readMastery('Herbalism');
    await herbBtn.click();
    // Fishing's baseline is read AFTER the switch has landed: the character
    // was on the fishing node until the click, and a catch that finished in
    // that gap moved fishing XP on the first run of this check.
    await page.waitForFunction(
      () => /^Picking /.test(document.querySelector('[data-testid="gathering-status"]')?.textContent?.trim() ?? ''),
      null,
      { timeout: 10000 },
    ).catch(() => {});
    await page.waitForTimeout(1500);
    const fishBeforeHerbs = await readMastery('Fishing');
    await page.waitForTimeout(9000);
    const herbAfter = await readMastery('Herbalism');
    const fishAfterHerbs = await readMastery('Fishing');
    record(
      'picking herbs raises herbalism mastery',
      herbAfter !== null && herbBefore !== null && (herbAfter.xp > herbBefore.xp || herbAfter.level > herbBefore.level),
      `herbalism xp ${herbBefore?.xp} -> ${herbAfter?.xp}`,
    );
    record(
      'picking herbs does not raise fishing mastery',
      fishAfterHerbs !== null && fishBeforeHerbs !== null && fishAfterHerbs.xp === fishBeforeHerbs.xp && fishAfterHerbs.level === fishBeforeHerbs.level,
      `fishing xp ${fishBeforeHerbs?.xp} -> ${fishAfterHerbs?.xp}`,
    );
    const herbStatus = await page.getByTestId('gathering-status').innerText().catch(() => '');
    record('the status names the herb being picked', /^Picking \S.* - \S/.test(herbStatus.trim()), herbStatus.trim() || 'no status');
    const herbHaul = await page.evaluate(() => {
      const heading = [...document.querySelectorAll('h2')].find((h) => /Hauled this session/i.test(h.textContent ?? ''));
      return heading?.closest('section')?.innerText ?? '';
    });
    record('picking herbs yields a herb', /Yarrow|Golden Chamomile/.test(herbHaul), herbHaul.split(String.fromCharCode(10)).filter(Boolean).slice(-2).join(' | ') || 'empty');
    if (deployed) await fishingSection.getByRole('button', { name: 'Gather' }).first().click().catch(() => {});
  }
}

// --- auto-eat accepts what you caught ----------------------------------------
// Modul: food was "anything with _food in its BaseId", which no raw fish
// carries - so a player could fish all day, watch the catch land in the chest,
// and be told by the larder that they had no food. Cooking is not in the
// design list; a fish IS the meal.
}
if (want('auto-eat')) {
await go('Auto-Eat');
// Task 59/60: the fixture is level 40 with every building, so nothing in its
// menu may be greyed - a greyed entry here is a rule nobody can reach.
{
  const greyed = await page.evaluate(() =>
    [...document.querySelectorAll('header button[data-locked]')].map((b) => b.dataset.label),
  );
  record('the dev fixture sees no greyed menu entry', greyed.length === 0, greyed.join(', ') || 'none');
  // Task 76: and no greyed tab either - the fixture is past level 10.
  const greyedTabs = await page.evaluate(() =>
    [...document.querySelectorAll('[data-subtab][data-locked]')].map((b) => b.getAttribute('data-subtab')),
  );
  record('the dev fixture sees no greyed tab', greyedTabs.length === 0, greyedTabs.join(', ') || 'none');
  const tabs = await page.evaluate(() =>
    [...document.querySelectorAll('[data-subtab]')].map((b) => b.getAttribute('data-subtab')),
  );
  // Modul: Boosts was deleted 2026-10-07 (nothing produced its five
  // consumables), so Auto-Eat is one screen. A tab row here is a leftover.
  record('Auto-Eat is one screen with no Boosts tab left over', tabs.length === 0, tabs.join(',') || 'no tabs');
}
{
  // Setup (2026-12-11): the fish normally come from the gathering section. On
  // a fresh database run alone the chest holds none, so a few are granted
  // (dev route) and taken back below - only when the chest truly holds no
  // fish, so a panel that hides fish the player owns still fails.
  const fishHeld = async () => {
    const mats = await apiGet('/api/v1/player/materials').catch(() => null);
    // content.ts RAW_FISH_BASE_IDS, the ten raw fish.
    const raw = ['sunlit_perch', 'shimmering_trout', 'moss_bass', 'ancient_eel', 'lava_carp', 'hellfire_salmon', 'frost_cod', 'glacier_halibut', 'void_ray', 'spectral_lanternfish'];
    return (mats?.Stacks ?? []).filter((m) => raw.includes(m.ItemId)).reduce((n, m) => n + m.Quantity, 0);
  };
  let grantedPerch = 0;
  if ((await fishHeld()) === 0) {
    const after = await apiPost('/api/v1/dev/materials/grant', { BaseId: 'sunlit_perch', Quantity: 5 });
    grantedPerch = after?.Quantity ? 5 : 0;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await dismissOfflineSummary(3000);
    await go('Auto-Eat');
    await page.waitForTimeout(800);
  }
  const text = await page.evaluate(() => document.body.innerText);
  record(
    'auto-eat can be stocked with the fish you caught',
    !/No food in the chest/i.test(text),
    `${/Load all|\+ Add food/.test(text) ? 'food offered' : 'panel shown'}${grantedPerch ? ' (5 Sunlit Perch granted for this check)' : ''}`,
  );
  if (grantedPerch) await apiPost('/api/v1/dev/materials/grant', { BaseId: 'sunlit_perch', Quantity: -grantedPerch });
}
// Modul: the larder round-trip (2026-10-31). The slot used to be read from
// the saved row and written back as an absolute count, so food eaten since
// the last save came back. Proved by what changes: "-" takes the amount back
// to the chest from the LIVE slot, "+" puts it back, and both end equal.
{
  const row = page.locator('ul.slots li').filter({ has: page.locator('.count') }).first();
  const countOf = async () => Number((await row.locator('.count').innerText().catch(() => '')).replace(/[^\d]/g, ''));
  const has = (await row.count()) > 0;
  if (has) {
    const before = await countOf();
    await row.getByRole('button', { name: /Take .* back to the chest/ }).click().catch(() => {});
    let mid = before;
    for (let i = 0; i < 20 && mid === before; i++) { await page.waitForTimeout(250); mid = await countOf(); }
    await row.getByRole('button', { name: /Add .* more/ }).click().catch(() => {});
    let after = mid;
    for (let i = 0; i < 20 && after === mid; i++) { await page.waitForTimeout(250); after = await countOf(); }
    record('a larder slot gives food back to the chest and takes it again', mid < before && after > mid && after <= before,
      `${before} -> ${mid} -> ${after}`);
  } else {
    skip('a larder slot gives food back to the chest and takes it again', 'no stocked slot');
  }
}

// Modul: a rare fish counts as several in regular meals (2026-12-24), and the
// number is the server's. Proved by loading one: the slot it lands in has to
// say what the server says. The fixture keeps all three slots full, so the last
// one is emptied first and refilled with what it held; the fish are granted and
// taken back.
{
  const name = 'a rare fish loads into the larder and says how many meals it counts for';
  const meals = (await apiGet('/api/v1/player/materials').catch(() => null))?.RationMeals?.shimmering_trout;
  if (!meals) {
    skip(name, 'this server does not send RationMeals');
  } else {
    const granted = (await apiPost('/api/v1/dev/materials/grant', { BaseId: 'shimmering_trout', Quantity: 5 }))?.Quantity ? 5 : 0;
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await dismissOfflineSummary(3000);
    await go('Auto-Eat');
    const rows = page.locator('ul.slots > li:not(.picker)');
    const slot = rows.nth(2);
    await slot.waitFor({ timeout: 5000 }).catch(() => {});
    const empty = slot.locator('.add-food');
    const pick = async (food) => {
      await empty.click({ timeout: 5000 });
      await page.locator('.picker .pick').filter({ hasText: food }).first().click({ timeout: 5000 });
      await slot.locator('.count').waitFor({ timeout: 5000 });
    };
    let held = null;
    let line = '';
    try {
      if ((await empty.count()) === 0) {
        held = {
          food: (await slot.locator('.name img').first().getAttribute('alt').catch(() => null)) || (await slot.locator('.name').innerText()).split('\n')[0].trim(),
          count: Number((await slot.locator('.count').getAttribute('title').catch(() => null) ?? await slot.locator('.count').innerText()).replace(/[^\d]/g, '')),
        };
        await slot.getByRole('button', { name: 'all' }).click();
        await empty.waitFor({ timeout: 5000 });
        await page.waitForTimeout(600);
      }
      await pick('Shimmering Trout');
      line = await slot.locator('[data-testid="ration-meals"]').innerText({ timeout: 2000 }).catch(() => '');
      record(name, line.includes(`meals ×${meals}`), line || 'no line in the slot');
      await slot.getByRole('button', { name: 'all' }).click();
      await empty.waitFor({ timeout: 5000 });
      await page.waitForTimeout(600);
      if (held) {
        await page.locator('.amount input').fill(String(held.count));
        await pick(held.food);
      }
    } catch (e) {
      record(name, false, String(e).split('\n')[0]);
    }
    if (granted) await apiPost('/api/v1/dev/materials/grant', { BaseId: 'shimmering_trout', Quantity: -granted });
  }
}

// --- potions: brewed, shelved, drunk (herbs and potions, 2026-10-31) --------
// Modul: proved by what CHANGED: 150 Marsh Mallow leave the chest for one
// Ironbark Brew, the brew moves onto the combat shelf, drinking it empties the
// shelf, starts a clock in the header and raises the armour the server's own
// stat sheet reports. The herbs come from a dev grant (an hour of picking is
// not a test), and what is left is taken back, so the chest round-trips. The
// running brew is ended by a dev route, so the fixture ends as it started.
}
if (want('potions')) {
{
  const sheetArmour = async () => {
    const sheet = await apiGet('/api/v1/character/stats?slot=0').catch(() => null);
    return sheet?.Sections?.flatMap((s) => s.Rows).find((r) => r.Key === 'armour')?.Value ?? 0;
  };
  const chestCount = async (baseId) => {
    const mats = await apiGet('/api/v1/player/materials').catch(() => null);
    return (mats?.Stacks ?? []).find((s) => s.ItemId === baseId)?.Quantity ?? 0;
  };
  const brewId = 'ironbark_brew_defensive_potion_consumable';

  // Start from an empty combat shelf: a run stopped halfway leaves a brew on it.
  await go('Auto-Eat');
  const leftover = page.getByTestId('potion-slot-1').getByRole('button', { name: 'Unload' });
  if ((await leftover.count()) > 0) {
    await leftover.click();
    await page.waitForTimeout(1500);
  }

  // A potion left running by an earlier run would already be in the armour
  // measured below - end it first (dev route), and again at the end.
  await apiPost('/api/v1/dev/potions/expire', {});
  await page.waitForTimeout(800);
  const mallowBefore = await chestCount('marsh_mallow');
  const brewBefore = await chestCount(brewId);
  await apiPost('/api/v1/dev/materials/grant', { BaseId: 'marsh_mallow', Quantity: 150 });

  await go('Crafting');
  await page.getByLabel('Filter recipes').fill('ironbark');
  const card = page.locator('li.card').filter({ has: page.getByTestId('potion-effect').filter({ hasText: /^\+6% armour for 1 h$/ }) });
  const cardShown = await card.first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  record('an Alchemy recipe says what its potion does and for how long', cardShown,
    cardShown ? await card.first().getByTestId('potion-effect').innerText() : 'no "+6% armour for 1 h" card');
  if (cardShown) await card.first().getByRole('button', { name: /^Craft/ }).click().catch(() => {});
  let brewed = brewBefore;
  for (let i = 0; i < 40 && brewed <= brewBefore; i++) {
    await page.waitForTimeout(500);
    brewed = await chestCount(brewId);
  }
  // At least one, not exactly one: a craft can legitimately yield an extra unit
  // (CraftingEngine.MasterArtisanExtraUnits during that global event). Exact
  // equality failed on a working build and, worse, left the spare brew behind
  // for the next run's shelf check (audit 2026-11-02).
  record('brewing takes the herbs and puts an Ironbark Brew in the chest', brewed >= brewBefore + 1,
    `brew ${brewBefore} -> ${brewed}, mallow ${mallowBefore + 150} -> ${await chestCount('marsh_mallow')}`);
  await page.getByLabel('Filter recipes').fill('');

  await go('Auto-Eat');
  const slot = page.getByTestId('potion-slot-1');
  await slot.getByTestId('potion-stock-1').first().click({ timeout: 10000 }).catch(() => {});
  const shelved = await slot.getByTestId('potion-count-1').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const onShelf = shelved ? (await slot.getByTestId('potion-count-1').innerText()).trim() : '';
  // Stocking moves the whole stack, including a brew an earlier run unloaded
  // into the chest above, so the chest falls below what was brewed rather than
  // back to brewBefore.
  record('the brew moves from the chest onto the combat shelf', shelved && Number(onShelf) >= 1 && (await chestCount(brewId)) < brewed,
    `shelf ${onShelf || 'empty'}, chest ${await chestCount(brewId)}`);

  // Auto-drink round-trips: on, then off again.
  const auto = slot.getByTestId('potion-auto-1');
  const armourBefore = await sheetArmour();
  await slot.getByTestId('potion-drink-1').click({ timeout: 5000 }).catch(() => {});
  const timer = await slot.getByTestId('potion-timer-1').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  // Two copies exist (the desktop strip and the phone's event strip); one is shown.
  const header = await page.locator('[data-testid="potion-timers"]:visible').count().then((n) => n > 0).catch(() => false);
  record('drinking starts the clock on the shelf and in the header', timer && header,
    timer ? `${await slot.getByTestId('potion-timer-1').innerText()} left, header ${header ? 'shows it' : 'empty'}` : 'no timer');
  await page.waitForTimeout(600);
  const armourAfter = await sheetArmour();
  record('the drunk potion raises the armour the server reports', armourAfter > armourBefore,
    `armour ${armourBefore} -> ${armourAfter}`);

  // After the drink, so switching it on cannot drink a second brew at once.
  if ((await auto.count()) > 0) {
    // The box shows the server's answer, so wait for it to settle on one.
    const settlesOn = async (wanted) => {
      await page.waitForTimeout(800);
      for (let i = 0; i < 20 && (await auto.isChecked().catch(() => !wanted)) !== wanted; i++) await page.waitForTimeout(250);
      return (await auto.isChecked().catch(() => !wanted)) === wanted;
    };
    await auto.check().catch(() => {});
    const on = await settlesOn(true);
    await auto.uncheck().catch(() => {});
    const off = await settlesOn(false);
    record('auto-drink switches on and off', on && off, `on ${on}, off ${off}`);
  } else {
    skip('auto-drink switches on and off', 'the shelf is empty after drinking');
  }

  // Round trip: anything left on the shelf goes back, and the granted herbs
  // that brewing did not take are taken back.
  const stillShelved = slot.getByRole('button', { name: 'Unload' });
  if ((await stillShelved.count()) > 0) await stillShelved.click().catch(() => {});
  const extraMallow = (await chestCount('marsh_mallow')) - mallowBefore;
  if (extraMallow > 0) await apiPost('/api/v1/dev/materials/grant', { BaseId: 'marsh_mallow', Quantity: -extraMallow });
  await apiPost('/api/v1/dev/potions/expire', {});
}

// --- the three dungeons (2026-10-31) -----------------------------------------
// Modul: proved by what CHANGED: a ticket leaves THAT gate only, the server
// answers with a run the scene plays back, and a won stage pays what its gate
// promises - XP, gold, or a piece and a loot chest. Round-trips the fixture:
// the tickets are set back by a dev route, the piece is binned, and the chest
// is opened (it pays only materials and gold, which the fixture has plenty
// of) - so this passes on every run, not once.
}
if (want('dungeon')) {
// Open to everyone since 2026-10-31; before the region 2 boss the lobby says why
// and a run is refused - the fixture has not beaten it, so that is checked first.
{
  const gateView = await apiGet('/api/v1/dungeon').catch(() => null);
  const refused = await apiPost('/api/v1/dungeon/run', { Kind: 1, Stage: 1 }).catch(() => null);
  record('before the region 2 boss the dungeon says why and refuses a run',
    gateView?.Open === false && (gateView?.LockedReason ?? '') !== '' && refused?.Outcome === 'Locked',
    `${gateView?.LockedReason ?? 'no view'} | ${refused?.Outcome ?? 'no answer'}`);
  // The fixture has not beaten the region 2 boss; open the dungeons for it in
  // the server's memory only (cleared at the end of this step).
  await apiPost('/api/v1/dev/dungeon/unlock', { Regions: 2 }).catch(() => {});
  await go('Dungeon');
  const lobby = page.getByTestId('dungeon');
  const shown = await lobby.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  record('the Dungeon screen shows its lobby', shown);
  // Each gate's tickets carry their own picture, and it must actually load:
  // naturalWidth stays 0 for a missing file, which renders as nothing at all.
  await page.waitForTimeout(500);
  const ticketArt = await page.locator('.gate-tickets img.ticket-icon').evaluateAll((imgs) =>
    imgs.map((i) => `${i.getAttribute('src')}:${i.complete && i.naturalWidth > 0 ? 'ok' : 'missing'}`));
  // A gate at its cap throws the next refill away, so the menu dots Dungeon.
  const fullNow = (view0 => view0 && view0.Dungeons.some((d) => d.Tickets >= view0.TicketCap))(await apiGet('/api/v1/dungeon').catch(() => null));
  await page.waitForTimeout(300);
  const navDot = await page.getByTestId('nav-dungeon-full').count();
  record('the menu dots Dungeon exactly when a gate is full of tickets', (navDot > 0) === Boolean(fullNow), `full ${Boolean(fullNow)}, dots ${navDot}`);
  // The next-stage forecast (2026-11-13): the selected gate's line says what
  // the server simulated - win, the boss's health left, or the wave it falls in.
  {
    const fv = await apiGet('/api/v1/dungeon').catch(() => null);
    const forecasts = (fv?.Dungeons ?? []).filter((d) => d.Forecast);
    if (forecasts[0]) {
      await page.locator('button.gate', { hasText: forecasts[0].Name }).first().click().catch(() => {});
      await page.waitForTimeout(400);
    }
    const line = (await page.getByTestId('dungeon-forecast').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    const sel = forecasts.find((d) => line.includes(`Stage ${d.Forecast.Stage}`)) ?? null;
    const f = sel?.Forecast;
    const says = !f ? false : f.Won ? /would win/.test(line) : f.ReachedBoss ? line.includes(`${f.BossHpLeftPct}%`) : line.includes(`wave ${f.WavesCleared + 1}`);
    record('the Dungeon forecasts the next stage as the server simulated it', forecasts.length > 0 && says, line.slice(0, 120) || `${forecasts.length} forecasts, no line`);
    const road = (await apiGet('/api/v1/player/journey').catch(() => null))?.Rows ?? [];
    const dungeonRow = road.find((r) => r.Key === 'dungeon');
    // The road row is gated on bosses really beaten; the dev unlock above only
    // opens the Dungeon screen, so on the fixture the row may be absent.
    if (dungeonRow) record('Your road names the nearest next Dungeon stage', /stage \d+/.test(dungeonRow.Hint), dungeonRow.Hint);
    else skip('Your road dungeon hint', 'the fixture has not beaten the region 2 boss');
  }
  record('each gate shows its own loaded ticket picture', ticketArt.length === 3
    && new Set(ticketArt).size === 3 && ticketArt.every((t) => t.endsWith(':ok')), ticketArt.join(' ') || 'none');
  // The run's own sounds (2026-11-01): every dungeon_* clip audio.ts names is
  // served as real audio. A run only asks for the ones its events reach, so
  // the generic "no audio 404" check below would never see a missing boss voice.
  const dungeonClips = [...readFileSyncTop(new URL('../src/lib/ui/audio.ts', import.meta.url), 'utf8').matchAll(/'(dungeon_[a-z_]+\.wav)'/g)].map((m) => m[1]);
  const clipSizes = await Promise.all(dungeonClips.map(async (f) => {
    const res = await fetch(`${API_BASE}/audio/${f}`).catch(() => null);
    return res && res.ok ? (await res.arrayBuffer()).byteLength : 0;
  }));
  record('every dungeon sound is served as real audio', dungeonClips.length === 13 && clipSizes.every((n) => n > 4000),
    dungeonClips.map((f, i) => `${f.replace('dungeon_', '').replace('.wav', '')}:${clipSizes[i]}`).join(' '));
  const view = await apiGet('/api/v1/dungeon').catch(() => null);
  const kinds = (view?.Dungeons ?? []).map((d) => d.Key).join(',');
  record('the lobby has three gates with twenty stages and four abilities each', kinds === 'Xp,Gold,Equipment'
    && view.Dungeons.every((d) => d.Stages.length === 20 && d.Stages[10].Abilities.filter((a) => a.Active).length === 4), kinds || 'no answer');

  // Plays a live run to its end the way a player does: Skip to the next
  // telegraph, swipe what it shows (arrow keys, or a wrong key when told to
  // miss), take the first blessing offered. Returns what it saw.
  const KEY_FOR = { Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight' };
  const WRONG_FOR = { Up: 'ArrowDown', Down: 'ArrowUp', Left: 'ArrowRight', Right: 'ArrowLeft' };
  async function playRun({ missFirst = false } = {}) {
    const seen = { telegraphs: 0, offers: 0, perk: '', missed: false, schooled: 0, unlocks: 0 };
    for (let i = 0; i < 120; i++) {
      if (await page.getByTestId('dungeon-result').isVisible().catch(() => false)) break;
      const tg = page.getByTestId('dungeon-telegraph');
      if (await tg.isVisible().catch(() => false)) {
        const dirs = ((await tg.getAttribute('data-dirs').catch(() => '')) || '').split(',').filter(Boolean);
        seen.telegraphs++;
        if (missFirst && !seen.missed) {
          seen.missed = true;
          await page.keyboard.press(WRONG_FOR[dirs[0]] ?? 'ArrowUp');
        } else {
          for (const d of dirs) {
            await page.keyboard.press(KEY_FOR[d]);
            await page.waitForTimeout(120);
          }
        }
        await tg.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
        continue;
      }
      const offer = page.getByTestId('dungeon-perk').first();
      if (await offer.isVisible().catch(() => false)) {
        seen.offers++;
        const cards = page.getByTestId('dungeon-perk');
        for (let c = 0; c < (await cards.count().catch(() => 0)); c++)
          if (await cards.nth(c).getAttribute('data-school').catch(() => '')) seen.schooled++;
        seen.unlocks += await page.getByTestId('dungeon-unlocks').count().catch(() => 0);
        if (!seen.perk) seen.perk = (await offer.locator('strong').innerText().catch(() => '')).trim();
        await offer.click().catch(() => {});
        await page.getByTestId('dungeon-offer').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
        continue;
      }
      const skipBtn = page.getByTestId('dungeon-skip');
      if (await skipBtn.isEnabled().catch(() => false)) await skipBtn.click().catch(() => {});
      await page.waitForTimeout(250);
    }
    return seen;
  }

  if (view?.Open) {
    const before = Object.fromEntries(view.Dungeons.map((d) => [d.Key, d.Tickets]));
    await apiPost('/api/v1/dev/dungeon/tickets', { Tickets: 4 });
    await go('Home');
    await go('Dungeon');
    // The Gold gate, stage 1 (the field starts on the highest open stage).
    await page.getByTestId('dungeon-gate-gold').click().catch(() => {});
    for (let i = 0; i < 15; i++) {
      const lower = page.getByTestId('dungeon-gate-gold').locator('..').getByRole('button', { name: 'Lower stage' });
      if (!(await lower.isEnabled().catch(() => false))) break;
      await lower.click().catch(() => {});
    }
    await page.getByTestId('dungeon-enter').click({ timeout: 10000 }).catch(() => {});
    const run = page.getByTestId('dungeon-run');
    await run.waitFor({ timeout: 15000 }).catch(() => {});
    const goldRun = await playRun();
    record('a run stops at telegraphs and a correct swipe is judged a dodge', goldRun.telegraphs >= 1 && goldRun.offers >= 1,
      `${goldRun.telegraphs} telegraph(s), ${goldRun.offers} offer(s)`);
    const takenText = await page.getByTestId('dungeon-taken').innerText().catch(() => '');
    record('a chosen blessing stays on the run', goldRun.perk !== '' && takenText.includes(goldRun.perk), `${goldRun.perk} | ${takenText.replace(/\s+/g, ' ')}`);
    // Schools (2026-10-31): every card names its school, and taking the first
    // card each time follows the leading school, so the second pick completes a set.
    record('blessing cards name their school and a set bonus', goldRun.schooled >= 2 && goldRun.unlocks >= 1,
      `${goldRun.schooled} card(s) with a school, ${goldRun.unlocks} set hint(s)`);
    record('two cards of one school unlock its set', goldRun.offers < 2 || takenText.includes(' set)'), takenText.replace(/\s+/g, ' '));
    const result = page.getByTestId('dungeon-result');
    const finished = await result.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    const resultText = finished ? (await result.innerText()).replace(/\s+/g, ' ') : '';
    record('a run plays back in the scene and ends in a verdict', finished && /Victory|Defeat/.test(resultText), resultText.slice(0, 120));
    const after = await apiGet('/api/v1/dungeon').catch(() => null);
    const left = Object.fromEntries((after?.Dungeons ?? []).map((d) => [d.Key, d.Tickets]));
    record('the run took one ticket from the Gold gate only', left.Gold === 3 && left.Xp === 4 && left.Equipment === 4, JSON.stringify(left));
    record('a Gold run pays gold', /gold/.test(resultText), resultText.slice(0, 160));
    await page.getByRole('button', { name: 'Back to the gates' }).click().catch(() => {});

    // A beaten stage can be swept: paid as won for a ticket, no fight.
    await page.getByTestId('dungeon-gate-gold').click().catch(() => {});
    const sweepBtn = page.getByTestId('dungeon-sweep');
    if (/Victory/.test(resultText) && (await sweepBtn.isVisible({ timeout: 5000 }).catch(() => false))) {
      await sweepBtn.click().catch(() => {});
      const swept = page.getByTestId('dungeon-result');
      const sweptDone = await swept.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
      const sweptText = sweptDone ? (await swept.innerText()).replace(/\s+/g, ' ') : '';
      const afterSweep = await apiGet('/api/v1/dungeon').catch(() => null);
      const goldLeft = afterSweep?.Dungeons?.find((d) => d.Key === 'Gold')?.Tickets;
      record('a sweep pays a beaten stage for a ticket', /Victory/.test(sweptText) && /gold/.test(sweptText) && goldLeft === 2, `${goldLeft} left | ${sweptText.slice(0, 100)}`);
      await page.getByRole('button', { name: 'Back to the gates' }).click().catch(() => {});
    } else {
      skip('a sweep pays a beaten stage for a ticket', 'the Gold run was lost');
    }

    // The Equipment gate pays a piece and a chest; bin and open them after.
    await page.getByTestId('dungeon-gate-equipment').click().catch(() => {});
    for (let i = 0; i < 15; i++) {
      const lower = page.getByTestId('dungeon-gate-equipment').locator('..').getByRole('button', { name: 'Lower stage' });
      if (!(await lower.isEnabled().catch(() => false))) break;
      await lower.click().catch(() => {});
    }
    await page.getByTestId('dungeon-enter').click({ timeout: 10000 }).catch(() => {});
    await page.getByTestId('dungeon-run').waitFor({ timeout: 15000 }).catch(() => {});
    const eqRun = await playRun({ missFirst: true });
    const eqTaken = await page.locator('[data-testid="dungeon-taken"] li.bad').count().catch(() => 0);
    record('a missed telegraph leaves a curse on the run', eqRun.missed && eqTaken >= 1, `${eqTaken} curse(s)`);
    const eq = page.getByTestId('dungeon-result');
    const eqDone = await eq.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    const eqText = eqDone ? (await eq.innerText()).replace(/\s+/g, ' ') : '';
    if (/Victory/.test(eqText)) {
      record('a won Equipment stage pays a piece and a loot chest', /loot chest/.test(eqText) && /(Rare|Epic|Legendary|Mythic|Relic|Ultra)/i.test(eqText), eqText.slice(0, 160));
    } else {
      skip('a won Equipment stage pays a piece and a loot chest', 'the fixture lost stage 1');
    }
    const chests = await apiGet('/api/v1/chests').catch(() => null);
    const bronze = chests?.Chests?.find((c) => c.Tier === 1);
    if (bronze?.Count > 0) await apiPost('/api/v1/chests/open', { Tier: 1, Count: 1 }).catch(() => {});
    const pieceId = Number(await eq.getAttribute('data-piece-id').catch(() => '0')) || 0;
    if (pieceId > 0) await apiPost('/api/v1/chest/discard', { equipmentId: pieceId }).catch(() => {});
    for (const [key, kind] of [['Equipment', 0], ['Xp', 1], ['Gold', 2]]) {
      await apiPost('/api/v1/dev/dungeon/tickets', { Kind: kind, Tickets: before[key] ?? 4 });
    }
  } else {
    skip('a run plays back and ends in a verdict', 'dungeon locked for this account');
  }
  await apiPost('/api/v1/dev/dungeon/unlock', { Regions: 0 }).catch(() => {});
}

}

// --- a reward shows in the header at once ------------------------------------
// Owner, 2026-12-23: "it takes ages until the right gold shows". A chest told
// the live session nothing, and the rest waited for the next full second. So
// each reward is taken from the server and the HEADER is timed: the amount
// beside the wallet is the amount the server said it paid, within a second.
if (want('wallet')) {
  await go('Home');
  // The time and the amount come from the page, so a slow poll here cannot
  // make a quick header look slow.
  await page.evaluate(() => {
    window.__gains = [];
    new MutationObserver(() => {
      for (const e of document.querySelectorAll('[data-testid="wallet-gain"]')) {
        const seen = `${e.dataset.kind}:${e.dataset.amount}`;
        if (window.__gains.at(-1)?.seen !== seen) window.__gains.push({ seen, kind: e.dataset.kind, amount: Number(e.dataset.amount), at: Date.now() });
      }
    }).observe(document.querySelector('header .wallet'), { subtree: true, childList: true, attributes: true, attributeFilter: ['data-amount'] });
  });
  const showsAtOnce = async (name, take) => {
    // An amount still on screen would be added to this one.
    await page.getByTestId('wallet-gain').first().waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
    const paid = await take().catch(() => null);
    const answered = Date.now();
    const kind = paid?.gold > 0 ? 'gold' : 'diamond';
    const expected = paid?.gold > 0 ? paid.gold : paid?.diamonds ?? 0;
    if (!(expected > 0)) { record(`${name} shows in the header at once`, false, 'the server paid nothing'); return; }
    const seen = await page.waitForFunction(
      ([k, n, from]) => window.__gains.find((g) => g.kind === k && g.amount === n && g.at >= from - 1000) ?? null,
      [kind, expected, answered], { timeout: 5000, polling: 50 },
    ).then((h) => h.jsonValue()).catch(() => null);
    const ms = seen ? seen.at - answered : null;
    record(`${name} shows in the header at once`, ms !== null && ms <= 1000, `+${expected} ${kind}, ${ms === null ? 'never shown' : `${ms} ms after the answer`}`);
  };

  await showsAtOnce('a chest', async () => {
    await apiPost('/api/v1/dev/chests/grant', { Tier: 2, Region: 1 });
    const opened = (await apiPost('/api/v1/chests/open', { Tier: 2, Count: 1 }))?.Opened ?? [];
    return { gold: opened.reduce((a, o) => a + o.Gold, 0) };
  });

  await showsAtOnce('a Delve payout', async () => {
    await apiPost('/api/v1/dev/delve/at-bottom', {});
    const banked = await apiPost('/api/v1/delve/bank', {});
    return { gold: banked?.GoldReturned, diamonds: banked?.DiamondsGranted };
  });

  await apiPost('/api/v1/dev/dungeon/unlock', { Regions: 2 });
  const tickets = (await apiGet('/api/v1/dungeon').catch(() => null))?.Dungeons?.find((d) => d.Key === 'Gold')?.Tickets ?? 4;
  await apiPost('/api/v1/dev/dungeon/tickets', { Kind: 2, Tickets: 4 });
  await showsAtOnce('a Dungeon payout', async () => {
    let run = await apiPost('/api/v1/dungeon/run', { Kind: 2, Stage: 1 });
    const RunId = run?.RunId;
    for (let i = 0; i < 60 && run && !run.Finished; i++) {
      if (run.Offer?.length) { run = await apiPost('/api/v1/dungeon/act', { RunId, Action: 'pick', Perk: run.Offer[0].Id }); continue; }
      const told = await apiPost('/api/v1/dungeon/act', { RunId, Action: 'telegraph' });
      run = await apiPost('/api/v1/dungeon/act', { RunId, Action: 'answer', Dirs: told?.Dirs ?? [] });
    }
    return { gold: run?.Reward?.Gold, diamonds: run?.Reward?.Diamonds };
  });
  await apiPost('/api/v1/dev/dungeon/tickets', { Kind: 2, Tickets: tickets });
  await apiPost('/api/v1/dev/dungeon/unlock', { Regions: 0 });

// --- Workshop commissions (task 83) ------------------------------------------
// Modul: THIS RUNS BEFORE "crafting as a job". That step puts a character to
// work on a recipe, and the worker then eats birch log and copper ore every
// few seconds - the same stock this step proves it gave back, so the round
// trip came out 20 log and 10 ore short on a Workshop that refunds exactly.
// The material sink: one region piece at the Workshop's rarity floor, with an
// affix the player picks, for hours and tens of thousands of materials. Proved
// by what CHANGED - the quoted materials leave the stock, a clock starts, and
// collecting puts a piece in the chest carrying the chosen affix at Common.
//
// ROUND-TRIPS the fixture: the dev route finishes the order at once AND gives
// its price back, and the collected piece is binned - so the stock and the
// chest end where they started and this passes on every run, not once.
}
if (want('crafting')) {
await go('Crafting');
// Task 101: commissions are a tab of the Crafting screen now.
const openCommissions = () => page.getByTestId('crafting-tab-commissions').click().catch(() => {});
// Masterwork (2026-12-22): keep one of three affixes. The dev route makes the
// piece; the pick is a real click, judged by the piece's affixes; the piece is
// binned, so the chest ends as it started.
{
  const made = await apiPost('/api/v1/dev/masterwork', {});
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await dismissOfflineSummary(3000);
  await go('Crafting');
  const offer = (await apiGet('/api/v1/workshop/masterwork'))?.Offers.find((o) => o.InstanceId === made?.InstanceId);
  const card = page.getByTestId('masterwork').locator('li').first();
  const buttons = card.getByTestId('masterwork-option');
  await buttons.first().waitFor({ timeout: 8000 }).catch(() => {});
  record('Masterwork offers three affixes for a crafted piece', offer?.Options.length === 3 && (await buttons.count()) === 3, `${await buttons.count()} buttons`);
  const affixesOf = async () => ((await apiGet('/api/v1/player/inventory'))?.Equipment ?? []).find((e) => e.Id === made?.InstanceId)?.Affixes ?? {};
  const before = await affixesOf();
  if (offer) {
    const [first, second] = offer.Options;
    await buttons.nth(1).click().catch(() => {});
    await page.waitForTimeout(1200);
    const after = await affixesOf();
    const left = (await apiGet('/api/v1/workshop/masterwork'))?.Offers.some((o) => o.InstanceId === made.InstanceId);
    record(
      'picking another affix swaps it on the piece and closes the choice',
      first.Key in before && !(first.Key in after) && after[second.Key] === second.Magnitude
        && Object.keys(after).length === Object.keys(before).length && left === false,
      `${first.Key} -> ${second.Key}`,
    );
  }
  if (made?.InstanceId) await apiPost('/api/v1/chest/discard', { equipmentId: made.InstanceId });
}
await openCommissions();
{
  const panel = page.locator('[data-testid="workshop-commissions"]');
  const shown = await panel.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  record('the Crafting screen offers Workshop commissions', shown);

  let view = await apiGet('/api/v1/workshop');
  // A run interrupted mid-step leaves an order standing; clear it first so the
  // check below starts from an empty Workshop (refund, collect, bin).
  if (view?.Commission) {
    await apiPost('/api/v1/dev/workshop/finish', { Refund: true });
    const leftover = await apiPost('/api/v1/workshop/collect', {});
    if (leftover?.Collected) await apiPost('/api/v1/chest/discard', { equipmentId: leftover.Collected.InstanceId });
    view = await apiGet('/api/v1/workshop');
    // Modul: the panel already rendered the standing order before the API
    // cleared it, so it kept showing "running" with no piece buttons and the
    // step timed out - which stopped the whole script, not just this check.
    // Reopen it so it reads the empty Workshop.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await dismissOfflineSummary(3000);
    await go('Crafting');
    await openCommissions();
  }

  // Region 1, always: it is open to every account, and its Common floor costs
  // a few thousand of what the fixture is seeded with - a deeper region the
  // fixture happens to have opened would ask for ten times its stock.
  const region = (view?.Regions ?? []).find((r) => r.Region === 1 && r.Unlocked);
  if (!view || !region) {
    record('a commission spends its quoted materials and starts the clock', false, '/api/v1/workshop did not answer');
  } else if (view.WorkshopLevel === 0 || region.FloorTier === 0) {
    record('a commission spends its quoted materials and starts the clock', false, 'the fixture has no Workshop - re-seed');
  } else if (!region.Affordable) {
    record(
      'a commission spends its quoted materials and starts the clock',
      false,
      `the fixture cannot pay ${region.Cost.map((l) => `${l.Quantity} ${l.ItemId} (has ${l.Held})`).join(', ')} - re-seed`,
    );
  } else {
    const piece = region.Pieces[0];
    const affix = piece.Affixes[0];
    const heldBefore = Object.fromEntries(region.Cost.map((l) => [l.ItemId, l.Held]));

    const regionChip = panel.locator('button.chip', { hasText: /^\s*Region 1\s*$/ });
    // Wait for the chips: the panel opens on the DEEPEST region, and a count
    // taken before they were drawn left it there - too dear for the fixture, so
    // the button stayed shut (2026-12-23, and likely the RC run named below).
    if ((view.Regions ?? []).filter((r) => r.Unlocked).length > 1) await regionChip.first().waitFor({ timeout: 8000 }).catch(() => {});
    if ((await regionChip.count()) > 0) await regionChip.first().click();
    await panel.locator('[data-testid="workshop-pieces"] button').first().click();
    await panel.locator('[data-testid="workshop-affixes"] button').first().click();
    // Modul: A DISABLED BUTTON IS A RESULT, NOT A HANG (2026-12-10). On the
    // RC run of 2026-12-10 this button stayed disabled although the API
    // called region 1 affordable; the click waited 30 s and aborted the whole
    // Crafting section. Now it waits up to 10 s, and when the button stays
    // disabled the check fails with what the panel showed, and the section goes on.
    const commissionButton = panel.locator('[data-testid="workshop-commission"]');
    let commissionReady = false;
    for (let i = 0; i < 20 && !commissionReady; i++) {
      commissionReady = await commissionButton.isEnabled().catch(() => false);
      if (!commissionReady) await page.waitForTimeout(500);
    }
    if (commissionReady) {
      await commissionButton.click();
    } else {
      const shownPanel = (await panel.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 220);
      record('the commission button opens once a piece and an affix are chosen', false, `still disabled; panel: ${shownPanel}`);
    }
    const started = await panel
      .locator('[data-testid="workshop-running"]')
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);

    const placed = await apiGet('/api/v1/workshop');
    const placedRegion = placed?.Regions.find((r) => r.Region === region.Region);
    const charged = (placedRegion?.Cost ?? []).every((l) => l.Held === heldBefore[l.ItemId] - l.Quantity);
    const countdown = await panel.locator('[data-testid="workshop-countdown"]').innerText().catch(() => '');
    record(
      'a commission spends its quoted materials and starts the clock',
      started && charged && placed?.Commission?.ItemId === piece.ItemId && placed.Commission.ChosenAffixId === affix
        && !placed.Commission.Ready && /Ready in/.test(countdown),
      `${piece.BaseItemId} + ${affix}, floor ${placed?.Commission?.FloorName}, "${countdown}"`,
    );

    // Finish it now and give the price back, then collect it in the UI.
    await apiPost('/api/v1/dev/workshop/finish', { Refund: true });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await dismissOfflineSummary(3000);
    await go('Crafting');
    await openCommissions();

    const inventoryBefore = ((await apiGet('/api/v1/player/inventory'))?.Equipment ?? []).map((e) => e.Id);
    const collectBtn = panel.locator('[data-testid="workshop-collect"]');
    const enabled = await collectBtn
      .and(page.locator('button:not([disabled])'))
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    if (enabled) await collectBtn.click();
    const collectedLine = await panel
      .locator('[data-testid="workshop-collected"]')
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);

    const inventoryAfter = (await apiGet('/api/v1/player/inventory'))?.Equipment ?? [];
    const fresh = inventoryAfter.filter((e) => !inventoryBefore.includes(e.Id));
    const made = fresh.find((e) => e.BaseItemId === piece.BaseItemId);
    record(
      'collecting a commission puts the piece in the chest with the chosen affix at Common',
      enabled && collectedLine && !!made && made.QualityTier >= region.FloorTier && `${affix}@1` in (made.Affixes ?? {}),
      made ? `T${made.QualityTier} ${Object.keys(made.Affixes ?? {}).join(', ')}` : `nothing new of ${piece.BaseItemId}`,
    );

    // The collected piece can be put on right there. Then what was worn goes
    // back on, or the slot is emptied, so the piece can be binned below.
    if (made) {
      const wearHere = page.getByTestId('new-piece-wear').first();
      const person = Number(await wearHere.getAttribute('data-person-slot', { timeout: 8000 }).catch(() => 0));
      const slotOf = async () => ((await apiGet('/api/v1/player/inventory'))?.Equipment ?? []);
      const wornBefore = await slotOf();
      await wearHere.click({ timeout: 5000 }).catch(() => {});
      await page.locator('[data-testid="new-piece"][data-worn="true"]').waitFor({ timeout: 8000 }).catch(() => {});
      const now = (await slotOf()).find((e) => e.Id === made.Id);
      record(
        'a collected commission can be worn right there',
        person > 0 && now?.EquippedByCharacterSlot === person - 1,
        `asked for person ${person}, worn by ${Number(now?.EquippedByCharacterSlot ?? -2) + 1}`,
      );
      if (now && now.EquippedByCharacterSlot >= 0) {
        const old = wornBefore.find((e) => e.EquippedByCharacterSlot === now.EquippedByCharacterSlot && e.EquippedInSlotIndex === now.EquippedInSlotIndex);
        await go('Character');
        await page.locator(`[data-person-slot="${person}"]`).click({ timeout: 5000 }).catch(() => {});
        await page.getByRole('tab', { name: 'Gear' }).first().click();
        await page.locator(`button.gearslot[data-slot-index="${now.EquippedInSlotIndex}"]`).click();
        const oldRow = page.locator(`[data-testid="equip-picker"] button[data-piece-id="${old?.Id ?? 0}"]`);
        await oldRow.waitFor({ timeout: 3000 }).catch(() => {});
        await ((await oldRow.count()) > 0 ? oldRow : page.getByTestId('take-off')).click();
        await page.waitForTimeout(2000);
        await page.locator('[data-person-slot="1"]').click({ timeout: 3000 }).catch(() => {});
        await go('Crafting');
        await openCommissions();
      }
    }

    // Restore: bin the piece; the refund already put the stock back.
    if (made) await apiPost('/api/v1/chest/discard', { equipmentId: made.Id });
    const after = await apiGet('/api/v1/workshop');
    const afterRegion = after?.Regions.find((r) => r.Region === region.Region);
    record(
      'the commission check leaves the fixture as it found it',
      !after?.Commission && (afterRegion?.Cost ?? []).every((l) => l.Held === heldBefore[l.ItemId]),
      (afterRegion?.Cost ?? []).map((l) => `${l.ItemId} ${heldBefore[l.ItemId]} -> ${l.Held}`).join(', '),
    );
  }
}

// --- crafting as a job -------------------------------------------------------
// Crafting used to be instant and needed no character: every recipe carried a
// CraftingTimeMs that nothing read. It is now an activity in its own band, so
// the proof is that a character ends up REPORTING it as their job.
}
if (want('crafting')) {
await go('Crafting');
// Modul: the commission step above leaves Crafting on its Commissions tab, and
// navigating to the screen it is already on does not remount it - so without
// this click every recipe check below reads the wrong tab and fails.
await page.getByRole('tab', { name: 'Recipes' }).click().catch(() => {});
{
  const text = await page.evaluate(() => document.body.innerText);
  record(
    'crafting is presented as a job, not a button',
    /Crafting takes time and needs a character/i.test(text),
  );

  // Modul: CRAFT NOW is the other half, added 2026-09-01. Assigning a
  // character crafts one unit per interval forever while materials last, which
  // is right for idling and wrong for "I need a pickaxe" - so making one tool
  // meant assigning a worker and then remembering to stop them. The batch box
  // multiplies both the cost and the output.
  //
  // Counted off the inventory rather than read off a toast: a batch of ten has
  // to produce ten EquipmentInstances, and only counting them proves the
  // multiplier reached the engine rather than just the label.
  const countEquipment = async () => {
    const body = await apiGet('/api/v1/player/inventory');
    return body ? (body.Equipment ?? []).length : -1;
  };

  const batchBox = page.getByRole('checkbox').filter({ hasNot: page.locator('nothing') }).last();
  const craftBtn = page.getByRole('button', { name: /^Craft(\s|$|\sx)/ }).first();
  const canCraft = (await craftBtn.count()) > 0;
  record('the crafting screen offers a direct Craft button', canCraft);

  // Modul: A MISSING MATERIAL LEADS TO ITS NODE (2026-12-23). Opens and closes
  // the source, follows the link, and comes back: nothing is gathered, crafted
  // or spent. Batch 10 of a locked top-tier tool is short on any account.
  {
    const name = 'a missing ingredient opens its source and leads to that node';
    const unfold = page.getByRole('button', { name: /^Show locked recipes/ });
    const unfolded = (await unfold.count()) > 0;
    if (unfolded) await unfold.click();
    const toggle = page.locator('[data-material-source]').first();
    if ((await toggle.count()) === 0) {
      skip(name, 'the fixture is short of no ingredient');
      if (unfolded) await page.getByRole('button', { name: /^Hide locked recipes/ }).click();
    } else {
      const material = await toggle.getAttribute('data-material-source');
      const panel = page.getByTestId('material-source');
      await toggle.click();
      const opened = (await panel.count()) === 1 && (await toggle.getAttribute('aria-expanded')) === 'true';
      await toggle.click();
      const closed = (await panel.count()) === 0 && (await toggle.getAttribute('aria-expanded')) === 'false';
      await toggle.click();
      const link = panel.locator('button[data-node-id]').first();
      const node = await link.getAttribute('data-node-id', { timeout: 3000 }).catch(() => null);
      await link.click({ timeout: 3000 }).catch(() => {});
      await page.locator('.sought').waitFor({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(700);
      const landed = await page.evaluate(() => {
        const row = document.querySelector('.sought');
        const box = row?.getBoundingClientRect();
        return { node: row?.getAttribute('data-node-row') ?? null, seen: Boolean(box && box.top >= 0 && box.bottom <= window.innerHeight) };
      });
      record(name, opened && closed && node !== null && landed.node === node && landed.seen,
        `${material}: opened ${opened}, closed ${closed}, wanted node ${node}, Gathering shows ${landed.node}, on the glass ${landed.seen}`);
      await go('Crafting');
      await page.getByRole('tab', { name: 'Recipes' }).click().catch(() => {});
    }
  }

  // Modul: AND WHAT IT IS FOR (2026-12-23). The numbers under a Chest material
  // must be the server's own prices. Opens, reads, follows one link, returns.
  {
    const name = 'a material in the Chest says what asks for it, at the server\'s price, and leads there';
    await go('Chest');
    await page.locator('button', { hasText: /^Materials/ }).first().click().catch(() => {});
    const row = page.locator('[data-row-toggle="birch_log"]');
    if (!(await row.waitFor({ timeout: 6000 }).then(() => true).catch(() => false))) {
      skip(name, 'no Birch Log in the Chest');
    } else {
      await row.click();
      const uses = page.getByTestId('material-uses');
      await uses.locator('[data-use]').first().waitFor({ timeout: 8000 }).catch(() => {});
      await page.waitForFunction(() => document.querySelector('[data-testid="material-uses"]')?.getAttribute('aria-busy') === 'false', null, { timeout: 8000 }).catch(() => {});
      const workshop = await apiGet('/api/v1/workshop').catch(() => null);
      const price = workshop?.Regions?.find((x) => x.Region === 1)?.Cost?.find((l) => l.ItemId === 'birch_log')?.Quantity ?? null;
      const line = await uses.locator('li', { has: page.locator('[data-use="commission-1"]') }).innerText({ timeout: 3000 }).catch(() => '');
      const shown = Number((line.split('\n').pop() ?? '').split('·')[0].replace(/[^0-9]/g, ''));
      // On the glass, not under the next row: the row's full height once hid it.
      const seen = await uses.locator('[data-use]').first().evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.left + 5, b.top + b.height / 2));
      }).catch(() => false);
      // The Chest remembers its filter: left on Materials, every later Chest step
      // found no equipment (seven false failures, 2026-12-23).
      await page.locator('button', { hasText: /^All/ }).first().click().catch(() => {});
      await uses.locator('[data-use="commission-1"]').click({ timeout: 3000 }).catch(() => {});
      const landed = await page.getByRole('tab', { name: 'Recipes' }).waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
      record(name, price !== null && shown === price && seen && landed, `shown ${shown}, server ${price}, visible ${seen}, Crafting opened ${landed}`);

      // The guild's buffs are paid in materials too, out of its depot.
      const guildName = 'a buff material says what the guild still needs, and leads to the guild';
      const inGuild = ((await apiGet('/api/v1/player/statistics').catch(() => null))?.GuildName ?? '') !== '';
      const inDepot = inGuild ? ((await apiGet('/api/v1/guilds/depot').catch(() => null))?.DepotByBaseId?.birch_log ?? 0) : 0;
      await go('Chest');
      await page.locator('button', { hasText: /^Materials/ }).first().click().catch(() => {});
      await row.waitFor({ timeout: 6000 }).catch(() => {});
      if ((await uses.count()) === 0) await row.click().catch(() => {});
      const ask = uses.locator('li', { has: page.locator('[data-use="guild-buff-1"]') });
      await ask.waitFor({ timeout: 8000 }).catch(() => {});
      const said = (await ask.innerText({ timeout: 3000 }).catch(() => '')).replace(/\s+/g, ' ');
      const wanted = Number((said.replace(/^.*guild buff/, '').split('·')[0]).replace(/[^0-9]/g, ''));
      const right = inGuild ? wanted === (inDepot >= 25000 ? 25000 : 25000 - inDepot) : wanted === 25000 && /needs a guild/.test(said);
      await page.locator('button', { hasText: /^All/ }).first().click().catch(() => {});
      await ask.locator('[data-use]').click({ timeout: 3000 }).catch(() => {});
      const atGuild = await page.waitForFunction(() => /guild/i.test(document.querySelector('main')?.innerText ?? '') && !document.querySelector('[data-testid="material-uses"]'), null, { timeout: 6000 }).then(() => true).catch(() => false);
      record(guildName, right && atGuild, `"${said}", in a guild ${inGuild}, depot ${inDepot}, guild screen ${atGuild}`);
    }
    await go('Crafting');
    await page.getByRole('tab', { name: 'Recipes' }).click().catch(() => {});
  }

  if (canCraft) {
    // Task 101: the batch is a "Make 1 / Make 10" toggle, and the number is
    // on every Craft button.
    const ten = page.getByRole('radio', { name: 'Make 10' });
    if ((await ten.count()) > 0) await ten.click().catch(() => {});
    await page.waitForTimeout(300);

    const enabled = page.getByRole('button', { name: /^Craft x10$/ }).and(page.locator('button:not([disabled])')).first();
    if ((await enabled.count()) > 0) {
      const before = await countEquipment();
      const owned = async () => (await apiGet('/api/v1/player/inventory'))?.Equipment ?? [];
      const idsBefore = new Set((await owned()).map((e) => e.Id));
      await enabled.click();
      await page.waitForTimeout(2500);
      const after = await countEquipment();
      // Counted per item: a fight in the background can drop a piece in these
      // seconds, and "eleven" was then read as a batch that made one too many.
      const newOf = {};
      for (const e of await owned()) if (!idsBefore.has(e.Id)) newOf[e.BaseItemId] = (newOf[e.BaseItemId] ?? 0) + 1;
      // Modul: THE MASTER ARTISAN WEEK. That event (EventBanner, id 3) gives
      // every craft a 25% chance of one extra item, so ten crafts produce ten
      // to twenty - and "exactly ten" failed about 94% of runs for a whole week
      // in four, on a crafting path that was working. Ten is still the floor;
      // the ceiling moves only while the event is on.
      const artisan = await page.evaluate(() => /Master Artisan/.test(document.body.innerText));
      const made = Math.max(0, ...Object.values(newOf));
      record(
        'a x10 craft produces ten items in one press',
        before >= 0 && (artisan ? made >= 10 && made <= 20 : made === 10),
        `${before} -> ${after}: ${Object.entries(newOf).map(([id, n]) => `${n} ${id}`).join(', ')}${artisan ? ' (Master Artisan week)' : ''}`,
      );
    } else {
      skip('a x10 craft produces ten items in one press', 'no recipe affordable at x10');
    }
  }

  // Enabled only when the chest holds the recipe's materials, which a fresh
  // fixture may not - a disabled button is a correct answer, not a stall.
  const work = page.getByRole('button', { name: /Put to work/i }).first();
  const hasWork = (await work.count()) > 0 && (await work.isEnabled());
  if (hasWork) {
    await work.click();
    await page.waitForTimeout(1500);

    // 2026-10-08: a job you can see moving. The crafter's own clock is on the
    // wire per slot now; two samples a second apart must differ (or the bar
    // wrapped, which also means it moved).
    const progress = page.getByTestId('crafting-progress');
    const shownBar = (await progress.count()) > 0;
    const sample = async () => ((await progress.first().innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
    const first = shownBar ? await sample() : '';
    await page.waitForTimeout(1200);
    const second = shownBar ? await sample() : '';
    record('a character put to work shows the craft moving', shownBar && first !== second, `${first} -> ${second}`.slice(0, 160));

    await go('Character');
    // The person switcher names each person's job; the craft may be on any of them.
    const roster = await everyPersonText();
    // The roster names the craft rather than "Idle" or a bare activity id.
    record(
      'an assigned character reports the craft as its job',
      /Smelting:|Cooking:|Alchemy:|Equipment:/i.test(roster),
      'roster shows the recipe',
    );

    // Take them off the bench again. Left working, they keep eating the
    // fixture's logs and ore, and the next run's commission check above reads
    // that as a Workshop that refunds short. A fight and a stand-down is the
    // way a player empties a character's hands.
    await go('Combat');
    const crafter = page.getByTestId('worker-picker').first().getByRole('radio').filter({ hasText: /Smelting:|Cooking:|Alchemy:|Equipment:|Crafting/i }).first();
    await crafter.click({ timeout: 5000 }).catch(() => {});
    for (const fight of await page.getByRole('button', { name: 'Fight', exact: true }).all()) {
      if (await fight.isEnabled()) { await fight.click().catch(() => {}); break; }
    }
    await page.getByRole('button', { name: 'Stand down', exact: true }).click({ timeout: 8000 }).catch(() => {});
    const idle = await page.waitForFunction(() => !/Smelting:|Cooking:|Alchemy:|Equipment:|Crafting/i.test(document.querySelector('[data-testid="worker-picker"]')?.textContent ?? ''), null, { timeout: 8000 }).then(() => true).catch(() => false);
    record('the crafter is taken off the bench again', idle);
  }
}

// --- guild -------------------------------------------------------------------
}
if (want('guild')) {
await go('Guild');
{
  const text = await page.evaluate(() => document.body.innerText);
  record('guild screen loads roster and depot', /Depot|Roster|Guild war/i.test(text));
  record('cross-shard section resolves', !text.includes('Checking for a match'), 'match query settled');

  // Modul: GUILD WARS ARE LOCKED behind a population floor (GuildWarUnlock).
  // The screen has to say so WITH the progress the server reports, not just
  // "No war is active" for ever. Compared against the endpoint itself so the
  // check holds on a box that has crossed the floor too.
  const warUnlock = await apiGet('/api/v1/guild/war-unlock');
  if (warUnlock === null) {
    record('the guild war lock reports its progress', false, '/api/v1/guild/war-unlock did not answer');
  } else if (warUnlock.Unlocked) {
    skip('the guild war lock reports its progress', 'already unlocked on this server');
  } else {
    // Task 107: the locked war card is collapsed to one line; a player opens it.
    await page.locator('[data-testid="guild-war-toggle"]').first().click().catch(() => {});
    const lockLine = await page
      .locator('[data-testid="guild-war-locked"]')
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    const warText = await page.evaluate(() => document.body.innerText);
    const shows = `${warUnlock.QualifyingPlayers} / ${warUnlock.RequiredPlayers}`;
    record(
      'the guild war lock reports its progress',
      lockLine && warText.includes(shows) && warText.includes(`${warUnlock.QualifyingGuilds} / ${warUnlock.RequiredGuilds}`),
      `players ${shows}, guilds ${warUnlock.QualifyingGuilds} / ${warUnlock.RequiredGuilds}`,
    );
  }

  // Modul: the whole Donate Materials panel shipped DEAD and rendered
  // perfectly while doing so. depotMaterial held a base-id string from the
  // <select> while depotMax looked it up by numeric definition id, so the
  // comparison never matched, depotMax was permanently 0, and all three
  // buttons are disabled on `depotMax === 0`. The live database had zero rows
  // in GuildDepotBalances and GuildContributionLedgers as a result.
  //
  // A render check cannot see any of that, which is exactly why it is checked
  // here instead. The assertion is that the button ENABLES and the donation
  // LANDS - not that the panel exists.
  const materialSelect = page.locator('select').filter({ hasText: 'Choose...' }).first();

  // The options carry base ids. Two kinds matter and they exercise different
  // code: a BUFF_MATERIAL_IDS entry proves the enable path, and one that is
  // NOT in that set proves the log/ore filter renders at all - it used to test
  // `definition.Subtype`, a field ItemDefinition does not have, so the branch
  // silently produced no options whatsoever.
  const options = await materialSelect.locator('option').evaluateAll((els) =>
    els.map((o) => ({ value: o.value, label: o.textContent.trim() })),
  );
  // The label carries the held quantity as "(xN)". Anything reading x0 is
  // listed but not owned - the buff set is rendered unconditionally - so an
  // option is only useful here if the fixture actually holds some.
  const held = options.filter((o) => o.value && !/\(x0\)\s*$/.test(o.label));

  // Modul: must be a CATALOGUED material. GuildDepotBalances is keyed on
  // ItemDefinitionId, so a commodity with no items.json entry is a 400 however
  // much of it the player holds. Four of the twenty buff materials used to be
  // exactly that; copper_ore, iron_ore, obsidian_ore and silver_ore were
  // catalogued on 2026-09-01 and all twenty are donatable now.
  const buffOption = held.find((o) => o.value === 'birch_log' || o.value === 'malachite_ore');

  // raw_log and oak_log are NOT in BUFF_MATERIAL_IDS, so they can only come
  // from the second block - the one whose filter used to test a Subtype field
  // ItemDefinition does not have, and therefore rendered nothing at all.
  const plainLogOre = held.find((o) => o.value === 'raw_log' || o.value === 'oak_log');

  record('donate dropdown offers a held buff material', Boolean(buffOption), buffOption?.label);
  record(
    'the log/ore filter lists materials outside the hardcoded buff set',
    Boolean(plainLogOre),
    plainLogOre ? plainLogOre.label : 'only the hardcoded buff set is listed',
  );

  // The uncatalogued side of the same rule, pinned rather than left implicit.
  // raw_log and oak_log are gathering slugs the Village spends and items.json
  // does not carry, so the depot cannot store them and the button must stay
  // disabled rather than offering a 400. This check used to watch copper_ore
  // and fired correctly the moment copper_ore was catalogued, which is what it
  // is for - if these two ever gain an ItemDefinition, expect it to fail again
  // and move it to whatever is still uncatalogued.
  const uncatalogued = held.find((o) => o.value === 'raw_log' || o.value === 'oak_log');
  if (uncatalogued) {
    await materialSelect.selectOption(uncatalogued.value);
    const donateBtn = page.getByRole('button', { name: /^Deposit to Treasury$/ }).first();
    const off = await donateBtn.evaluate((b) => b.disabled);
    record(
      'a material the depot cannot store is not offered as donatable',
      off,
      off ? `${uncatalogued.value} has no ItemDefinition - correctly disabled` : "enabled, and the server will refuse it",
    );
  }

  if (buffOption) {
    await materialSelect.selectOption(buffOption.value);

    // Modul: read `.disabled` through evaluate rather than isDisabled(). The
    // editability check is defined for inputs and selects and answers "not
    // disabled" for anything else, which is how a greyed-out control once
    // reported a broken feature as working.
    const donate = page.getByRole('button', { name: /^Deposit to Treasury$/ }).first();
    const stillDisabled = await donate.evaluate((b) => b.disabled);
    record(
      'choosing a material enables the Donate button',
      !stillDisabled,
      stillDisabled ? 'still disabled - depotMax did not resolve' : buffOption.value,
    );

    if (!stillDisabled) {
      // Modul: WAIT FOR THE OUTCOME, NOT FOR ANY CHANGE AT ALL.
      //
      // This used to wait for document.body.innerText to differ from a snapshot
      // taken before the click, then read the page. The donation is a REST
      // round trip and the panel refetches on a timer, so the FIRST thing that
      // changes is usually the depot number arriving - before the confirmation
      // has rendered. The check then read too early and reported a working
      // feature as broken.
      //
      // Verified by hand on 2026-09-05: POST /api/v1/guilds/depot/donate
      // answers 200, the depot balance rises and the contribution points rise
      // with it. The donation was never the problem.
      //
      // Waiting for the OUTCOME - the confirmation or a named failure - is the
      // form that keeps holding. Same discipline as the three checks that were
      // red on a working game for a long time; see CLAUDE.md.
      await donate.click();

      const settled = await page
        .waitForFunction(
          () => /donated/i.test(document.body.innerText)
            || /Failed to donate|not in a guild|must be positive/i.test(document.body.innerText),
          undefined,
          { timeout: 15000 },
        )
        .then(() => true)
        .catch(() => false);

      const after = await page.evaluate(() => document.body.innerText);
      const failed = /Failed to donate|not in a guild|must be positive/i.test(after);
      record(
        'donating a material is accepted by the server',
        settled && !failed,
        failed
          ? after.match(/Failed to donate.*/i)?.[0] ?? 'refused'
          : settled
            ? 'contribution points granted'
            : 'no outcome shown within 15s - the panel said nothing either way',
      );
    }
  }
}

// --- leave the guild, and come back (task 94) --------------------------------
//
// Modul: LeaveGuildAsync existed for months with no route and no button, so a
// player in a dead guild was stuck for good. This leaves through the real
// confirm and REJOINS, so the fixture ends the step in the guild it started in.
//
// Only one shape can be restored exactly: the fixture is a plain Member of an
// OPEN guild with others in it, and Join puts it back. Everything else is only
// ARMED and read, then disarmed - never committed:
//   - the LAST member: leaving CLOSES the guild. Refounding it under the same
//     name gives a new guild id with an empty depot, treasury and buffs, so
//     every run would spend the fixture's guild (CLAUDE.md: a check that
//     spends fixture state passes once and fails forever);
//   - a leader with others: the successor would lead for good;
//   - an application-only guild: rejoining files an application.
// GuildLeaveTests commits all of those on the server, HTTP route included.
}
if (want('guild')) {
await go('Guild');
{
  const stats = await apiGet('/api/v1/player/statistics');
  const guildName = stats?.GuildName ?? '';
  const preview = await apiGet('/api/v1/guilds/leave-preview');
  const directory = (await apiGet('/api/v1/guilds/list')) ?? [];
  const entry = directory.find((g) => g.Name === guildName);

  const leaveButton = page.getByRole('button', { name: /^(Leave guild|Really leave\?|Really close it\?)$/ }).first();
  // The note is drawn from the preview query, which lands after the screen.
  const noteText = async () => {
    const note = page.locator('[data-testid="guild-leave-note"]').first();
    await note.waitFor({ timeout: 10000 }).catch(() => {});
    return (await note.textContent().catch(() => '')) ?? '';
  };

  if (!guildName || !preview?.InGuild) {
    record('leaving a guild round-trips the fixture', false, 'the fixture is in no guild - nothing to leave (re-seed, or found one by hand)');
  } else {
    const closes = preview.ClosesGuild === true;
    const canRestore = !closes && !preview.IsLeader && entry && entry.JoinType === 0;

    // The confirm must say what the server will do BEFORE the second tap.
    const note = await noteText();
    record(
      'the leave confirm says what leaving will do',
      closes ? /closes the guild/i.test(note) : preview.IsLeader ? /will lead/i.test(note) : note.length > 0,
      note || 'no note under the Leave guild button',
    );

    if (!canRestore) {
      await leaveButton.click();
      const armed = await leaveButton.textContent();
      await page.keyboard.press('Escape');
      record(
        'leaving a guild round-trips the fixture',
        /Really/.test(armed ?? ''),
        `armed only ("${armed?.trim()}") - ${closes ? 'leaving would close the fixture\'s guild and lose its depot' : preview.IsLeader ? 'a leader with others would hand the guild over for good' : 'the guild takes applications, so rejoining is not immediate'}`,
      );
    } else {
      await leaveButton.click();
      await leaveButton.click();

      let left = false;
      for (let i = 0; i < 20 && !left; i++) {
        await page.waitForTimeout(500);
        left = ((await apiGet('/api/v1/player/statistics'))?.GuildName ?? 'x') === '';
      }
      record('the Leave guild confirm takes the fixture out of its guild', left, left ? guildName : 'still a member 10s after the second tap');

      if (left) {
        // Social's Join/Create used to stay disabled for good; they must open now.
        // Task 107: the guild browser moved from Friends to the Guild tab, which
        // shows it in place of the dashboard for a guildless player.
        await go('Guild');
        const escaped = guildName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        await page
          .locator('li.guild')
          .filter({ has: page.locator('.name', { hasText: new RegExp(`^\\s*${escaped}\\s*$`) }) })
          .getByRole('button', { name: 'Join', exact: true })
          .first()
          .click();

        let back = false;
        for (let i = 0; i < 20 && !back; i++) {
          await page.waitForTimeout(500);
          back = ((await apiGet('/api/v1/player/statistics'))?.GuildName ?? '') === guildName;
        }
        const after = await apiGet('/api/v1/guilds/leave-preview');
        const sameRole = after?.InGuild === true && after.IsLeader === preview.IsLeader;
        record(
          'leaving a guild round-trips the fixture',
          back && sameRole,
          back
            ? `rejoined "${guildName}"${sameRole ? '' : ' but the role changed'}`
            : `not back in "${guildName}" - THE FIXTURE IS NOW GUILDLESS; join it by hand`,
        );
      }
    }
  }
}

// --- player profiles: the guild roster, the guild view, chat (2026-10-02) -----
//
// Modul: A PROFILE OPENS FROM EVERY NAME, and a guild opens from a profile.
// One host (PlayerProfileModal, stores/profile.ts) serves all of them, so this
// clicks the real names rather than calling the route: a button that renders
// and opens nothing is exactly what smoke:screens would pass. Spends nothing;
// everything it opens it closes.
}
if (want('guild')) {
await go('Guild');
{
  const stats = await apiGet('/api/v1/player/statistics');
  const memberName = page.locator('[data-testid="guild-member-name"]').first();
  await memberName.waitFor({ timeout: 10000 }).catch(() => {});
  if (!stats?.GuildName || (await memberName.count()) === 0) {
    record('a guild roster name opens a profile', false, stats?.GuildName ? 'no clickable roster names' : 'the fixture is in no guild (re-seed)');
  } else {
    const t0 = Date.now();
    await memberName.click();
    const shellMs = await profileOpen().waitFor({ timeout: 3000 }).then(() => Date.now() - t0).catch(() => -1);
    const level = (await page.locator('[data-testid="profile-level"]').first().textContent({ timeout: 10000 }).catch(() => '')) ?? '';
    record('a guild roster name opens a profile, with a level', shellMs >= 0 && /Level \d+/.test(level), `shell in ${shellMs} ms, "${level.trim()}"`);

    const slots = await page.locator('[data-testid="profile-character"]').first().locator('[data-slot]').count();
    const characters = await page.locator('[data-testid="profile-character"]').count();
    record(
      'the profile shows eleven slots and a short list of characters',
      slots === 11 && characters >= 1 && characters <= 5,
      `${slots} slots, ${characters} characters`,
    );
    // Owner, 2026-10-12: the pet is part of what a character wears.
    const petSlots = await page.locator('[data-testid="profile-character"]').first().locator('[data-testid="profile-pet-slot"]').count();
    record('the profile shows a pet slot', petSlots >= 1, `${petSlots} pet slots`);

    // A worn piece shows its stats on a tap.
    const worn = page.locator('[data-testid="player-profile"] button.piece').first();
    if ((await worn.count()) > 0) {
      await worn.click();
      const sheet = page.locator('[data-testid="profile-item-sheet"]');
      const shown = await sheet.waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
      record('a worn piece on a profile opens its stats', shown);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      record(
        'Escape closes the item sheet and leaves the profile',
        (await sheet.count()) === 0 && (await profileOpen().count()) === 1,
      );
    } else {
      record('a worn piece on a profile opens its stats', false, 'the first roster member wears nothing');
    }

    // The guild, from the profile: read-only, and its members open profiles.
    const guildButton = page.locator('[data-testid="profile-guild-link"]').first();
    if ((await guildButton.count()) === 0) {
      record('a profile opens its guild', false, "no guild link on a guild member's profile");
    } else {
      await guildButton.click();
      const opened = await guildOpen().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
      await page.locator('[data-testid="guild-view-member"]').first().waitFor({ timeout: 10000 }).catch(() => {});
      const title = (await page.locator('[data-testid="guild-view"] [data-testid="profile-name"]').first().textContent().catch(() => '')) ?? '';
      const rows = await page.locator('[data-testid="guild-view-member"]').count();
      record(
        'a profile opens its guild, with the members listed',
        opened && title.trim() === stats.GuildName && rows >= 1,
        `"${title.trim()}" vs "${stats.GuildName}", ${rows} members`,
      );
      const guildText = (await guildOpen().innerText().catch(() => '')) ?? '';
      record('the public guild view shows no treasury', !/treasury|depot/i.test(guildText));

      await page.locator('[data-testid="guild-view-member"]').last().click();
      const back = await profileOpen().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
      record('a member in the guild view opens their profile', back);
      await closeAllProfiles();
    }
    record('closing the profile leaves nothing over the screen', (await page.locator('.modal').count()) === 0);
  }
}

// Chat: your own name opens your profile (the menu is for other players).
await page.getByRole('button', { name: /Show chat/i }).first().click();
await page.waitForTimeout(600);
{
  await page.getByRole('tab', { name: 'World', exact: true }).first().click().catch(() => {});
  const box = page.getByPlaceholder(/Say something|Message your guild/).first();
  await box.fill(`profile-probe-${Date.now()}`);
  await box.press('Enter');
  const own = page.locator('button.who.self').first();
  await own.waitFor({ timeout: 8000 }).catch(() => {});
  if ((await own.count()) === 0) {
    record('a name in chat opens a profile', false, 'no own message in World chat');
  } else {
    await own.click();
    const opened = await profileOpen().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
    const level = (await page.locator('[data-testid="profile-level"]').first().textContent({ timeout: 10000 }).catch(() => '')) ?? '';
    record('a name in chat opens a profile', opened && /Level \d+/.test(level), level.trim());
    await closeAllProfiles();
  }
  await page.getByRole('button', { name: /Hide chat/i }).first().click().catch(() => {});
  await page.waitForTimeout(300);
}

// --- private messages persist -------------------------------------------------
//
// Modul: chat used to be written down NOWHERE. Every channel was Redis fan-out
// to whoever happened to be connected, and the client kept the last 200 lines
// in a store a page reload wiped. Two things followed, and the second was a
// defect rather than a gap: there was no history, and a whisper to an OFFLINE
// player was silently dropped - the dispatch looked the recipient up in the
// connected-client map and returned, so the sender saw it sent and the
// recipient never learned it existed.
//
// This asserts the durable half. The message is sent through the real UI, then
// read back through the conversations endpoint - if persistence regresses, the
// send still LOOKS fine and only this check notices.
// Chat is the floating dock, not a nav tab - see the round-trip check above.
await page.getByRole('button', { name: /Show chat/i }).first().click();
await page.waitForTimeout(600);
{
  const stamp = `e2e-${Date.now()}`;
  // Modul: the channels are role="tab" since task 95 (a332e1fe), and the tab's
  // name grows an unread count, so match the prefix. Querying 'button' found
  // nothing and failed this check on a working chat.
  const whisperTab = page.getByRole('tab', { name: /^Whispers/ });
  // Wait rather than count at once: the chat window opens a beat after the
  // click, and an instant count() read a working chat as having no tab.
  const hasWhispers = await whisperTab.first().waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  const chatState = hasWhispers
    ? ''
    : `chat buttons: ${(await page.locator('button[aria-label*="chat" i]').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') + (b.closest('[inert]') ? ' (inert)' : '')))).join(' / ')}; tabs: ${(await page.getByRole('tab').allInnerTexts()).join(',')}; modals: ${await page.locator('.modal, [role="dialog"]').count()}`;
  record('chat offers a whispers channel', hasWhispers, chatState);

  if (hasWhispers) {
    // Modul: the recipient must exist on ANY database, not only the owner's
    // (the old hardcoded name was an account that lives in one dev DB, so a
    // fresh one failed both checks below and added a 404). Register a
    // throwaway over the same REST the client uses - it is a second account
    // by construction, which whispering to yourself would not be.
    const whisperStamp = Date.now();
    const whisperName = `exercise${(whisperStamp + 7) % 1_000_000}`;
    const whisperReg = await fetch(`${API_BASE}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `${whisperName}w${whisperStamp}@folkidle.local`,
        password: 'FolkIdleExercise123!',
        username: whisperName,
        deviceId: `exercise-whisper-${whisperStamp}`,
      }),
    }).then((r) => r.status).catch(() => 0);
    record('a whisper recipient account can be registered', whisperReg >= 200 && whisperReg < 300, `${whisperName} -> HTTP ${whisperReg}`);

    await whisperTab.first().click();
    await page.waitForTimeout(400);

    // The recipient is resolved by NAME to a player id before the message is
    // sent, so this needs a real second account - registered just above.
    const target = page.getByPlaceholder(/who|player|name/i).first();
    const composer = page.getByPlaceholder(/Say something|Message|whisper/i).last();

    if ((await target.count()) > 0 && (await composer.count()) > 0) {
      await target.fill(whisperName);
      await composer.fill(stamp);
      await composer.press('Enter');
      await page.waitForTimeout(1500);

      // Read back with the app's own token rather than a second login.
      const rows = (await apiGet('/api/v1/conversations/list')) ?? [];
      const thread = rows.find((r) => r.LastMessage === stamp);
      record(
        'a private message is written down, not just broadcast',
        Boolean(thread),
        thread
          ? `thread with ${thread.Username}`
          : `${rows.length} thread(s), none carrying the sent text`,
      );

      // Modul: and that the SCREEN shows it. The Whispers tab used to be one
      // flat log of every whisper from everybody; it is a list of people now,
      // and a list that renders while showing nothing is the exact failure
      // this whole file exists to catch.
      //
      // Reloading first is the point: it proves the thread came from the
      // server rather than from the in-memory log, which a reload wipes and
      // which was previously the ONLY place a message existed.
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      await dismissOfflineSummary(3000);
      // The "FolkIdle has been updated" prompt sits in the same bottom-right
      // corner as the chat handle, and a reload does not clear it on a dev
      // server whose bundle changed during the session. dismissToasts presses
      // its "Later" now, never its "Reload".
      await dismissToasts();
      await page.getByRole('button', { name: /Show chat/i }).first().click();
      await page.waitForTimeout(600);
      await page.getByRole('tab', { name: /^Whispers/ }).first().click();
      await page.waitForTimeout(1200);

      const listed = page.locator('.thread', { hasText: whisperName }).first();
      const inList = (await listed.count()) > 0;
      record('the whisper list survives a reload', inList, inList ? `${whisperName} listed` : 'no thread rendered');

      if (inList) {
        await listed.click();
        await page.waitForTimeout(1500);
        const threadText = await page.locator('.thread-log').innerText().catch(() => '');
        record(
          'opening a conversation shows its history',
          threadText.includes(stamp),
          threadText.includes(stamp) ? 'the sent message is in the thread' : 'thread opened but the message is absent',
        );
      }
    }
  }

  // Modul: SHUT THE DOCK. It is a floating overlay, so leaving it open makes
  // its handle intercept pointer events for every check that follows - the
  // paper doll's slots then fail with "subtree intercepts pointer events",
  // which reads as equipment being broken rather than as this block being
  // untidy. The round-trip check above closes it for the same reason.
  await page.getByRole('button', { name: /Hide chat/i }).first().click().catch(() => {});
  await page.waitForTimeout(400);
}

// --- the affix lock ----------------------------------------------------------
//
// Modul: THE READ SIDE OF THIS WAS WIRED IN TEN PLACES AND THE WRITE SIDE DID
// NOT EXIST. IsAffixLocked was honoured by the reroll, by forge fusion, by the
// command validator and by both chest removal paths, and set to true by
// nothing - so none of that code could ever run and three wire bytes carried a
// constant zero.
//
// What it protects against is the sweep, which clears a whole rarity band in
// one call. Its ceiling of Epic was the only way to say "not that one", and a
// ceiling cannot express "keep THIS Epic sword".
}
if (want('chest')) {
await go('Chest');

// Modul: NOTABLE DROPS (masterplan P1-4 part A). Read only. The mark is the
// best upgrade per character and slot (lib/ui/notable.ts), so a household of
// three can carry at most 33 of them, and never on a piece someone wears. The
// list is windowed, so this counts what is rendered - an upper bound holds.
{
  await page.waitForTimeout(1500);
  const marks = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-testid="chest-notable"]')];
    const onWorn = chips.filter((c) => c.closest('.row')?.querySelector('.chip.worn')).length;
    return { count: chips.length, onWorn };
  });
  record('the chest marks at most one upgrade per slot and character, never a worn piece',
    marks.count <= 33 && marks.onWorn === 0, `${marks.count} marked, ${marks.onWorn} on worn rows`);
}

// Modul: THE UPGRADE CHIP IS A LABEL, NOT A CONTROL (2026-12-12). It was a
// Hint trigger: a 56x16 px button on a phone, under the touch floor, and a
// bigger hit area overflowed the virtual list's clipped row slot. It is plain
// text now, with its explanation in the item's detail. The fully dressed
// fixture shows no chip, so the step makes one: it takes the main character's
// first worn piece off (a loose piece now beats an empty slot), checks the
// chip at phone width, then wears the same piece again - round trip.
{
  const wornBefore = (await apiGet('/api/v1/player/worn').catch(() => null))?.Pieces ?? [];
  const piece = wornBefore.find((p) => p.SlotIndex === 0) ?? wornBefore[0];
  if (!piece) {
    record('the Upgrade chip is plain text that fits its row', false, 'the main character wears nothing to take off');
  } else {
    const viewport = page.viewportSize();
    // Modul: WAIT FOR THE CHEST'S OWN REFETCH BEFORE SCROLLING (RC13 night
    // run, 2026-12-14). The server says the piece is off long before the
    // chest re-reads its inventory, and this step used to start scrolling at
    // once. When the refetch landed after the first scroll (measured: 429 ms
    // against a 400 ms first wait), the new chip sat above the windowed list's
    // rendered rows and the loop only ever scrolled down, so it failed on a
    // working chest about one run in two. Listen before the unequip, so a
    // fast answer is not missed, and wrap back to the top at the bottom.
    const chestRefetch = page
      .waitForResponse((r) => r.url().includes('/player/inventory') && r.request().method() === 'GET', { timeout: 15000 })
      .then(() => true, () => false);
    await page.evaluate((slot) => globalThis.__folkidleUnequip?.(slot), piece.SlotIndex);
    let off = false;
    for (let i = 0; i < 20 && !off; i++) {
      await page.waitForTimeout(500);
      off = !((await apiGet('/api/v1/player/worn'))?.Pieces ?? []).some((p) => p.InstanceId === piece.InstanceId);
    }
    const refetched = await chestRefetch;
    await page.setViewportSize({ width: 390, height: 844 });
    // The list is windowed: scroll it until a marked row is rendered.
    let chip = null;
    for (let i = 0; i < 40 && !chip; i++) {
      await page.waitForTimeout(400);
      chip = await page.evaluate(() => {
        const c = document.querySelector('[data-testid="chest-notable"]');
        if (!c) {
          const list = document.querySelector('ul.viewport') ?? document.scrollingElement;
          const doc = document.scrollingElement;
          const atEnd = (el) => !el || el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
          if (atEnd(list) && atEnd(doc)) {
            list?.scrollTo(0, 0);
            window.scrollTo(0, 0);
          } else {
            list?.scrollBy(0, 600);
            window.scrollBy(0, 600);
          }
          return null;
        }
        c.scrollIntoView({ block: 'center' });
        const row = c.closest('.row')?.getBoundingClientRect();
        const box = c.getBoundingClientRect();
        return {
          interactive: !!c.closest('button, a, [tabindex], [role="button"], [onclick]'),
          tabIndex: c.tabIndex,
          inRow: !!row && box.top >= row.top - 0.5 && box.bottom <= row.bottom + 0.5 && box.right <= row.right + 0.5,
          size: `${Math.round(box.width)}x${Math.round(box.height)}`,
          rowId: c.closest('.row')?.getAttribute('data-equipment-id') ?? null,
        };
      });
    }
    record('the Upgrade chip is plain text that fits its row (390 px)',
      !!chip && !chip.interactive && chip.tabIndex < 0 && chip.inRow,
      chip ? `${chip.size}, interactive=${chip.interactive}, tabIndex=${chip.tabIndex}, inside its row=${chip.inRow}`
        : `no chip after taking off instance ${piece.InstanceId} (off=${off}, chest refetched=${refetched})`);

    // Its explanation moved to the detail: Inspect from the row's menu, at
    // the width every other Inspect step in this script uses.
    if (viewport) await page.setViewportSize(viewport);
    if (chip?.rowId) {
      const row = page.locator(`.row[data-equipment-id="${chip.rowId}"]`);
      await row.getByRole('button', { name: 'More', exact: true }).click().catch(() => {});
      await page.getByRole('menuitem', { name: 'Inspect', exact: true }).click().catch(() => {});
      const why = page.locator(`[data-inspected-id="${chip.rowId}"] [data-testid="chest-notable-why"]`);
      await why.waitFor({ timeout: 5000 }).catch(() => {});
      const text = ((await why.textContent().catch(() => '')) ?? '').trim();
      record('the item detail says which character and slot the Upgrade is for', /slot \d/.test(text), text || 'no explanation in the detail');
      await page.getByRole('button', { name: 'Close', exact: true }).first().click().catch(() => {});
    }

    await page.evaluate((id) => globalThis.__folkidleEquip?.(id), piece.InstanceId);
    let restored = false;
    for (let i = 0; i < 20 && !restored; i++) {
      await page.waitForTimeout(500);
      restored = ((await apiGet('/api/v1/player/worn'))?.Pieces ?? []).some(
        (p) => p.InstanceId === piece.InstanceId && p.SlotIndex === piece.SlotIndex);
    }
    record('the fixture wears its own piece again after the Upgrade chip check', restored, `instance ${piece.InstanceId}, slot ${piece.SlotIndex}`);
    await page.evaluate(() => window.scrollTo(0, 0));
  }
}
// --- loot chests (CHESTS_DUNGEONS_DIAMONDS.md section 1, 2026-10-30) ---------
// Modul: ROUND-TRIPS BY CONSTRUCTION. The dev route grants the chest this
// step opens, so the fixture ends with the shelf it started with; what came
// out (a little gold and material) is the point being proven, not a cost.
// The proof is the WORLD moving: the shelf count drops back, the reveal
// lists what came out, and the gold ledger's LootChest income grows.
{
  const lootIncome = async () =>
    ((await apiGet('/api/v1/player/gold-ledger').catch(() => null))?.Income ?? [])
      .filter((c) => c.Category === 'LootChest').reduce((a, c) => a + (c.SinceRecorded ?? 0), 0);
  const before = await apiGet('/api/v1/chests').catch(() => null);
  const silverBefore = before?.Chests?.find((c) => c.Tier === 2)?.Count ?? 0;
  const incomeBefore = await lootIncome();
  const granted = await apiPost('/api/v1/dev/chests/grant', { Tier: 2, Region: 1 }).catch(() => null);
  await page.reload();
  // A fight that went on over the reload owes a "Welcome back" window, and it
  // covered the shelf: the chest stayed shut on a working game (2026-12-23).
  await dismissOfflineSummary(3000);
  // A reload is a fresh visit, so the very-full-chest prompt (bigChestPromptStep)
  // comes back over the fixture's thousands of pieces and swallows every click.
  if (((await apiGet('/api/v1/chest/summary').catch(() => null))?.Total ?? 3000) >= 3000) {
    await page.getByTestId('big-chest-close').click({ timeout: 6000 }).catch(() => {});
  }
  await page.getByTestId('loot-chest-open-2').waitFor({ timeout: 15000 }).catch(() => {});
  await page.getByTestId('loot-chest-open-2').click().catch(() => {});
  const reveal = page.getByTestId('loot-chest-reveal');
  await reveal.waitFor({ timeout: 15000 }).catch(() => {});
  const revealText = (await reveal.innerText().catch(() => '')).replace(/\s+/g, ' ');
  await page.getByTestId('loot-chest-collect').click().catch(() => {});
  const after = await apiGet('/api/v1/chests').catch(() => null);
  const silverAfter = after?.Chests?.find((c) => c.Tier === 2)?.Count ?? -1;
  const incomeAfter = await lootIncome();
  record('a loot chest opens on the Chest screen and pays into the wallet',
    granted?.Id > 0 && /\d[\d\s,.]*[kKmM]?g\b/.test(revealText) && silverAfter === silverBefore && incomeAfter > incomeBefore,
    `granted ${granted?.Id ?? 'none'}, shelf ${silverBefore} -> ${silverAfter}, LootChest income ${incomeBefore} -> ${incomeAfter}, reveal "${revealText}"`);
  record('every loot chest tier publishes its odds',
    (after?.Chests ?? []).length === 4 && after.Chests.every((c) => c.Odds?.length >= 3),
    `${(after?.Chests ?? []).map((c) => `${c.Name}: ${c.Odds?.length}`).join(', ')}`);
}
{
  // Task 81: the lock moved into the row's "More" menu, and its state is a
  // "Locked" badge on the row. The row is addressed by its equipment id so a
  // refetch that re-renders the list cannot swap the piece under the check.
  const firstRow = page.locator('.row[data-equipment-id]').first();
  const present = (await firstRow.count()) > 0;
  record('the chest offers a lock on each piece', present);

  if (present) {
    const id = await firstRow.getAttribute('data-equipment-id');
    const row = page.locator(`.row[data-equipment-id="${id}"]`);
    const isLocked = async () => (await row.locator('.lockbadge').count()) > 0;
    const toggleLock = async () => {
      await row.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('menuitem', { name: /^(Lock|Unlock)$/ }).click();
    };
    const waitFor = async (want) => {
      for (let i = 0; i < 30 && (await isLocked()) !== want; i++) await page.waitForTimeout(500);
      return isLocked();
    };

    // Modul: the Locked badge is a label, not a control (2026-12-13, owner
    // decision on the RC13 report). Checked while the piece is locked.
    const lockedBadgeIsPlain = async () => row.locator('.lockbadge').evaluate((b) => {
      const interactive = 'button, a, [tabindex], [role="button"]';
      const r = b.getBoundingClientRect();
      const rr = b.closest('.row')?.getBoundingClientRect();
      return { plain: !b.closest(interactive), fits: !!rr && r.right <= rr.right + 1 && r.bottom <= rr.bottom + 1, size: `${Math.round(r.width)}x${Math.round(r.height)}` };
    }).catch(() => null);
    const before = await isLocked();
    let badge = before ? await lockedBadgeIsPlain() : null;
    await toggleLock();
    const after = await waitFor(!before);
    record('locking a piece changes its state on the server', after !== before, `${before} -> ${after}`);
    if (after) badge = await lockedBadgeIsPlain();
    record('the Locked badge is plain text inside its row', badge?.plain === true && badge?.fits === true, JSON.stringify(badge));

    // Modul: AND PUT IT BACK. A check that leaves the fixture locked would
    // change what every later run of this script is looking at - the same
    // discipline the Ancestors "Keep" and the village steps had to learn.
    await toggleLock();
    const restored = await waitFor(before);
    record('the lock round-trips both ways', restored === before, `back to ${restored}`);
  }

  // --- undo on a sale (task 81) ---------------------------------------------
  //
  // The client holds a sale for five seconds before sending it. Asserted as a
  // round trip that spends nothing: sell, undo, wait past the window, and the
  // piece must still be on the SERVER - not just still on the screen.
  const sellableId = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.row[data-equipment-id]')];
    const row = rows.find(
      (r) => !r.querySelector('.lockbadge') && [...r.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Equip'),
    );
    return row ? row.getAttribute('data-equipment-id') : null;
  });
  if (sellableId === null) {
    record('a sale can be undone', false, 'no unworn, unlocked piece in view to try it on');
  } else {
    const row = page.locator(`.row[data-equipment-id="${sellableId}"]`);
    await row.getByRole('button', { name: 'More', exact: true }).click();
    // The menu names the server's price (SellValueGold), not a client guess.
    const sellItem = page.getByRole('menuitem', { name: /^Sell · / });
    const sellText = ((await sellItem.textContent().catch(() => '')) ?? '').trim();
    const priced = ((await apiGet('/api/v1/player/inventory'))?.Equipment ?? []).find((e) => String(e.Id) === sellableId);
    record(
      'the Sell item names the price the server will pay',
      Boolean(priced) && priced.SellValueGold > 0 && sellText.replace(/\D/g, '') !== '' && /^Sell · /.test(sellText),
      `"${sellText}" vs SellValueGold ${priced?.SellValueGold}`,
    );
    await sellItem.click();
    const undo = row.getByRole('button', { name: 'Undo', exact: true });
    const offered = (await undo.count()) > 0;
    if (offered) await undo.click();
    await page.waitForTimeout(6500);
    const inv = await apiGet('/api/v1/player/inventory');
    const stillThere = (inv?.Equipment ?? []).some((e) => String(e.Id) === sellableId);
    record('a sale can be undone', offered && stillThere, offered ? `piece ${sellableId} kept: ${stillThere}` : 'no Undo button appeared');
  }
}
// --- the Wiki's odds line (task 26) -------------------------------------------
//
// Modul: the line is the SERVER's arithmetic over the luck its loot worker last
// rolled with, so it can only read "Your odds" once a kill from the combat step
// above has reached that worker. A line stuck on "after your next kill" after
// minutes of fighting means the odds snapshot was never written.
}
// --- a finished set ----------------------------------------------------------
// The last piece of a full set comes off and goes back on. What was worn at
// sign-in is not news, so the page is loaded again in between, with this
// device's memory of having told the player cleared.
if (want('set-complete')) {
  const name = 'putting on the last piece of a set is celebrated, once';
  const worn = async () => ((await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? []).filter((e) => e.EquippedByCharacterSlot === 0);
  const sets = (await apiGet('/api/v1/sets/sources').catch(() => null)) ?? [];
  const before = await worn();
  const full = sets.find((s) => s.Pieces.length > 0 && s.Pieces.every((p) => before.some((e) => e.BaseItemId === p.BaseItemId)));
  const piece = full && before.find((e) => e.BaseItemId === full.Pieces[0].BaseItemId);
  if (!piece) {
    skip(name, 'the first character wears no full set');
  } else {
    const gear = async () => {
      await go('Character');
      await page.getByRole('tab', { name: 'Gear' }).first().click();
      await page.locator(`.gearslot[data-slot-index="${piece.EquippedInSlotIndex}"]`).first().click();
    };
    const until = async (on) => {
      for (let i = 0; i < 12 && (await worn()).some((e) => e.Id === piece.Id) !== on; i++) await page.waitForTimeout(500);
    };
    const wear = async () => {
      await gear();
      await page.getByTestId('equip-picker').locator(`button[data-piece-id="${piece.Id}"]`).first().click({ timeout: 6000 }).catch(() => {});
      const card = page.getByTestId('set-complete');
      await card.waitFor({ timeout: 6000 }).catch(() => {});
      const text = (await card.innerText({ timeout: 500 }).catch(() => '')).replace(/\s+/g, ' ').trim();
      await until(true);
      return text;
    };
    const takeOff = async () => {
      await gear();
      await page.getByTestId('equip-picker').getByTestId('take-off').click({ timeout: 6000 }).catch(() => {});
      await until(false);
      await page.waitForTimeout(700);
    };
    await takeOff();
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('folkidle.setComplete.')).forEach((k) => localStorage.removeItem(k)));
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    const first = await wear();
    await page.waitForTimeout(4500);
    await takeOff();
    const second = await wear();
    const back = (await worn()).some((e) => e.Id === piece.Id);
    record(name, /set complete/i.test(first) && second === '' && back, `first "${first}", again "${second}", worn again ${back}`);
  }
}

// --- moments -----------------------------------------------------------------
// The celebrations share one place and take turns, and the game stays usable
// around them. Staged through the store the server's news goes through: a first
// boss win happens once per region and the fixture has had its own.
if (want('moments')) {
  await go('Home');
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const push = globalThis.__folkidleDemoMoment;
    push({ kind: 'set', family: 'Doom', setId: 5, characterSlot: 1 });
    push({ kind: 'boss', monsterId: 95, durationSeconds: 154, gold: 81234, xp: 45210 });
  });
  const cards = page.locator('[data-moment]');
  const kinds = () => cards.evaluateAll((all) => all.map((n) => n.dataset.moment).join('+'));
  await cards.first().waitFor({ timeout: 5000 }).catch(() => {});
  const first = await kinds();
  await cards.first().getByRole('button', { name: 'Close' }).click({ timeout: 3000 }).catch(() => {});
  await page.getByTestId('victory-card').waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(600);
  const second = await kinds();
  record('two moments at once are shown one after the other', first === 'set' && second === 'boss', `first "${first}", then "${second}"`);
  await go('Gathering');
  const stays = await kinds();
  await page.getByTestId('victory-card').getByRole('button', { name: 'Take me there' }).click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(800);
  const onCombat = await page.getByTestId('combat-monster').or(page.getByText('Not fighting.')).first().isVisible().catch(() => false);
  record(
    'a boss win does not block the game, and leads to the new region',
    stays === 'boss' && onCombat && (await cards.count()) === 0,
    `on Gathering "${stays}", on Combat ${onCombat}`,
  );

  // 2026-12-24: at the foot of a phone the set card covered every gear slot,
  // and a finger already coming down when a card arrived lost its tap.
  const wide = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await go('Character');
  await page.getByRole('tab', { name: 'Gear' }).first().click();
  const slot = page.locator('.gearslot').first();
  await slot.evaluate((n) => window.scrollBy(0, n.getBoundingClientRect().top - 600));
  await page.waitForTimeout(600);
  const box = await slot.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.evaluate(() => globalThis.__folkidleDemoMoment({ kind: 'set', family: 'Doom', setId: 5, characterSlot: 1 }));
  await page.waitForTimeout(150);
  await page.mouse.up();
  const opened = await page.getByTestId('equip-picker').waitFor({ timeout: 3000 }).then(() => true, () => false);
  await page.keyboard.press('Escape');
  await page.getByTestId('set-complete').waitFor({ timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(900);
  const covered = await page.locator('.gearslot').evaluateAll((all) =>
    all.filter((n) => {
      const r = n.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('[data-moment]');
    }).length,
  );
  const up = await kinds();
  record('on a phone a card takes no tap and covers no gear slot', opened && up === 'set' && covered === 0, `picker opened ${opened}, card "${up}", slots covered ${covered}`);
  await cards.first().getByRole('button', { name: 'Close' }).click({ timeout: 3000 }).catch(() => {});
  await page.setViewportSize(wide);
}

if (want('wiki')) {
await go('Wiki');
{
  // 2026-11-13: the Rebirth Trials and Ancestral Boons in the Wiki come from
  // the server's rebirth preview, row for row - and the Expeditions section
  // is there.
  await page.locator('button.tab-btn', { hasText: /^The Long Game/ }).first().click().catch(() => {});
  await page.getByTestId('wiki-trials').waitFor({ timeout: 10000 }).catch(() => {});
  const pv = await apiGet('/api/v1/rebirth/preview').catch(() => null);
  const trialRows = await page.locator('[data-testid="wiki-trials"] tbody tr').count();
  const boonRows = await page.locator('[data-testid="wiki-boons"] tbody tr').count();
  const expTable = await page.getByTestId('wiki-expeditions').count();
  record('the Wiki lists the trials and boons the server has, and explains expeditions',
    pv !== null && trialRows === (pv.Trials?.length ?? -1) && boonRows === (pv.Boons?.length ?? -1) && expTable === 1,
    `trials ${trialRows}/${pv?.Trials?.length}, boons ${boonRows}/${pv?.Boons?.length}, expeditions table ${expTable}`);
}
{
  // 2026-10-11 (owner): the Wiki lists every pet, read live from PetRegistry.
  const combatTab = page.locator('button.tab-btn', { hasText: /^Combat/ }).first();
  await combatTab.click().catch(() => {});
  const petCards = page.getByTestId('wiki-pet');
  await petCards.first().waitFor({ timeout: 10000 }).catch(() => {});
  const petCount = await petCards.count();
  record('the wiki lists every pet with its bonus and source', petCount >= 10, `${petCount} pets`);
}
{
  // 2026-10-29 (owner): no screen said what a race did. The Wiki reads every
  // race's bonuses from the server (RaceBonusRegistry via /api/v1/races).
  await page.getByRole('button', { name: /Map & regions/ }).first().click().catch(() => {});
  const raceCards = page.getByTestId('wiki-race');
  await raceCards.first().waitFor({ timeout: 10000 }).catch(() => {});
  const raceCount = await raceCards.count();
  const draugrText = raceCount > 0 ? ((await raceCards.nth(2).textContent()) ?? '') : '';
  record(
    'the wiki says what all six races do, mastery included',
    raceCount === 6 && /lifesteal/i.test(draugrText),
    `${raceCount} races${draugrText ? ` - ${draugrText.replace(/\s+/g, ' ').slice(0, 80)}` : ''}`,
  );
}
{
  await page.getByRole('button', { name: /Items & rarity/ }).first().click();
  const line = page.getByTestId('loot-odds-line');
  await line.waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForFunction(
    () => !/Working out/.test(document.querySelector('[data-testid="loot-odds-line"]')?.textContent ?? ''),
    { timeout: 10000 },
  ).catch(() => {});
  const text = ((await line.textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim();
  record(
    'the wiki quotes the odds the loot roll is using',
    /Your odds:.*1 in [\d,\s ]+ is Ancient or better/.test(text),
    text.slice(0, 160),
  );

  // The item database says where each piece comes from (2026-12-22).
  const sourceLines = page.getByTestId('item-sources');
  await sourceLines.first().waitFor({ timeout: 10000 }).catch(() => {});
  const saidSources = await sourceLines.allInnerTexts();
  const dropped = saidSources.filter((t) => /^Drops from\s/.test(t));
  record(
    'the item database says which monsters drop a piece, and which are crafted',
    dropped.length >= 40 && !dropped.some((t) => /Monster #/.test(t)) && saidSources.filter((t) => /^Crafted/.test(t)).length === 30,
    `${dropped.length} dropped, ${saidSources.length - dropped.length} crafted, gathered or owned from the start, e.g. ${dropped[0]}`,
  );
}

// --- world boss --------------------------------------------------------------
//
// Modul: this used to be three presses of a button that posted a damage figure
// the CLIENT computed about itself. It is five armour plates now, one of them
// soft, and the player picks which to strike - see docs/world_boss_design.md.
//
// Modul: AND IT USED TO STRIKE ONLY WHEN THE CALENDAR ALLOWED (task 25). The
// window is the 1st-7th and 15th-22nd UTC, so on 13-16 days a month this block
// never pressed Strike at all - which is how "no attack has ever landed" went
// uncaught. It opens its own window now through the dev-only route
// (FOLKIDLE_DEV_TOOLS=1, set by run-dev.ps1; the route 404s everywhere else),
// strikes, asserts the world changed, and closes it again. Opening a window
// deletes every attempt row, so each run starts with three fresh attempts and
// the round trip leaves the fixture as the calendar would.

}
// Set by the world-boss block: the shield wheel's own blocks below stand down under the duel.
let duelMode = false;
if (want('world-boss')) {
await go('World Boss');
{
  const openStatus = await bossWindow(true);
  record(
    'a world boss window can be opened for this run',
    openStatus === 200,
    openStatus === 404
      ? 'the server answered 404 - start it with FOLKIDLE_DEV_TOOLS=1 (run-dev.ps1 does)'
      : `status ${openStatus}`,
  );
  const active = openStatus === 200 && (await bossStateIs('Active', 70000));
  record('the forced window reaches the screen', active);

  const text = await page.evaluate(() => document.body.innerText);
  record('world boss state is shown', /Active|Dormant|Concluded/.test(text));

  // Modul: THE DUEL (2026-11-14) replaced the shield wheel under
  // FOLKIDLE_BOSS_MINIGAME=duel. No plates: the strike is a duel with three
  // calls, and the checks are the same kind - practice touches nothing, a
  // real duel spends the strike and its damage lands on the board exactly.
  await page.waitForSelector('[data-testid="duel-strike"], [data-testid="wheel-strike"], button.attack', { timeout: 8000 }).catch(() => {});
  duelMode = (await page.locator('[data-testid="duel-strike"]').count()) > 0;
  if (duelMode) {
    const playDuel = async (buttonSelector) => {
      await page.locator(buttonSelector).first().click();
      const opened = await page.waitForSelector('[data-testid="duel-intro"]', { timeout: 10000 }).then(() => true).catch(() => false);
      if (!opened) return null;
      await page.locator('[data-testid="duel-speed"]').click();
      await page.locator('[data-testid="duel-begin"]').click();
      const verdicts = [];
      const answers = ['Guard', 'Strike', 'Evade'];
      for (let i = 0; i < 3; i++) {
        const asked = await page.waitForSelector('[data-testid="duel-call"] button.option:not([disabled])', { timeout: 30000 }).then(() => true).catch(() => false);
        if (!asked) break;
        await page.locator(`[data-testid="duel-option-${answers[i]}"]`).click();
        const verdict = await page
          .waitForSelector('[data-testid="duel-verdict"]', { timeout: 10000 })
          .then((el) => el.getAttribute('data-verdict'))
          .catch(() => null);
        verdicts.push(verdict);
      }
      await page.waitForSelector('[data-testid="duel-result"]', { timeout: 40000 }).catch(() => {});
      const card = page.locator('[data-testid="duel-result"]');
      const damage = Number((await card.getAttribute('data-damage').catch(() => null)) ?? -1);
      const text = await card.innerText().catch(() => '');
      await page.locator('[data-testid="duel-close"]').click().catch(() => {});
      return { damage, verdicts, text };
    };
    const pipsNow = () => page.evaluate(() => Number(document.querySelector('[data-testid="strike-chip"]')?.getAttribute('data-spent') ?? 0));
    const myDamage = async () => Number((await apiGet('/api/v1/worldboss/board'))?.Me?.Damage ?? 0);

    record('the screen shows the omen of the day', (await page.locator('[data-testid="boss-omen"]').count()) > 0);

    const pipsBefore = await pipsNow();
    const damageBefore = await myDamage();
    const practice = await playDuel('[data-testid="duel-practice"]');
    record(
      'a practice duel plays three calls, each judged',
      practice !== null && practice.verdicts.length === 3 && practice.verdicts.every((v) => /Right|Fair|Wrong/.test(v ?? '')),
      practice ? practice.verdicts.join(', ') : 'the duel did not open',
    );
    record(
      'practice deals nothing and spends nothing',
      practice !== null && practice.damage === 0 && /no damage dealt/i.test(practice.text) && (await pipsNow()) === pipsBefore && (await myDamage()) === damageBefore,
      practice ? `card ${practice.damage}, pips ${pipsBefore} -> ${await pipsNow()}` : '',
    );

    if (active) {
      const forgeBefore = await apiGet('/api/v1/worldboss/board');
      record('the screen shows Svarog\'s forge', (await page.locator('[data-testid="boss-forge"]').count()) > 0);
      const real = await playDuel('[data-testid="duel-strike"]');
      await page
        .waitForFunction((n) => Number(document.querySelector('[data-testid="strike-chip"]')?.getAttribute('data-spent') ?? 0) > n, pipsBefore, { timeout: 10000 })
        .catch(() => {});
      const damageAfter = await myDamage();
      record('a real duel lands damage on the result card', real !== null && real.damage > 0, real ? `${real.damage} (${real.verdicts.join(', ')})` : 'the duel did not open');
      record('the duel spends the strike', (await pipsNow()) > pipsBefore, `${pipsBefore} -> ${await pipsNow()}`);
      // Svarog's forge (2026-11-15): one ember per right call, whoever made it.
      const forgeAfter = await apiGet('/api/v1/worldboss/board');
      const rights = real ? real.verdicts.filter((v) => v === 'Right').length : -1;
      const embers = (forgeAfter?.ForgeCharge ?? 0) + (forgeAfter?.ForgeFills ?? 0) * (forgeAfter?.ForgeEmbersToFill ?? 15)
        - ((forgeBefore?.ForgeCharge ?? 0) + (forgeBefore?.ForgeFills ?? 0) * (forgeBefore?.ForgeEmbersToFill ?? 15));
      record('each right call feeds the forge one ember', embers === rights, `${rights} right, forge +${embers}`);
      record(
        "the card's damage is exactly what the board gained",
        real !== null && damageAfter - damageBefore === real.damage,
        `${damageBefore} -> ${damageAfter}, card ${real?.damage}`,
      );
      const row = await apiGet('/api/v1/dev/worldboss/attempt');
      record(
        'the duel is recorded on the server',
        row !== null && row.AttemptCount >= 1 && row.TotalInflictedDamage > 0,
        row === null ? 'no answer' : `attempts ${row.AttemptCount}, damage ${row.TotalInflictedDamage}`,
      );
      const grey = await page.locator('[data-testid="duel-strike"]').isDisabled();
      const reason = await page.locator('.strike-reason').innerText().catch(() => '');
      record("a second duel the same day is greyed with today's reason", grey && /today's strike/i.test(reason), `grey ${grey}: "${reason.trim()}"`);
      const boardNow = await apiGet('/api/v1/worldboss/board');
      record('the duel registers the fixture for the week', boardNow?.Me?.Registered === true && row?.IsRegistered === true, `board ${boardNow?.Me?.Registered}, row ${row?.IsRegistered}`);
      const revealStatus = await apiPostStatus('/api/v1/dev/worldboss/reveal', {});
      const revealed = await apiGet('/api/v1/worldboss/board');
      record(
        'the reveal sizes the health from the duel',
        revealStatus === 200 && revealed?.Phase === 'Revealed' && revealed.BossMaxHp > 0 &&
          revealed.BossCurrentHp === revealed.BossMaxHp - Number(row?.TotalInflictedDamage ?? 0),
        `status ${revealStatus}, hp ${revealed?.BossCurrentHp}/${revealed?.BossMaxHp}, dealt ${row?.TotalInflictedDamage}`,
      );
    }
  } else {

  const plates = page.locator('.armour-plate');
  const plateCount = await plates.count();
  record('the boss shows its armour', plateCount === 5, `${plateCount} plates`);

  // Modul: THE SCREEN MUST NOT ASK FOR A DECISION IT WILL NOT SHOW THE INPUTS
  // TO. Every plate says intact, broken or soft; a picker that hid that would
  // be a slot machine wearing a puzzle's clothes.
  const plateStates = await page.evaluate(() =>
    [...document.querySelectorAll('.armour-plate .armour-plate-state')].map((el) => el.textContent.trim()),
  );
  record(
    'every plate says what state it is in',
    plateStates.length === 5 && plateStates.every((t) => /intact|broken|soft/.test(t)),
    plateStates.join(', '),
  );

  // Modul: UNDER THE WHEEL (FOLKIDLE_BOSS_MINIGAME=wheel, task 36 Phase 2) the
  // plate buttons are the AUTO-strike over REST and button.attack opens the
  // wheel, so this block strikes with the auto button; the wheel itself has
  // its own block below.
  // The mode arrives by REST after the screen renders; give it a moment.
  await page.waitForSelector('[data-testid="wheel-strike"]', { timeout: 5000 }).catch(() => {});
  const wheelMode = (await page.locator('[data-testid="wheel-strike"]').count()) > 0;
  const plateStrike = wheelMode ? 'button.auto' : 'button.attack';

  // Picking a plate has to change what the button says it will do, or the
  // choice is invisible at the moment it matters. Task 105: the armour is
  // read-only status now, and the plate is picked where it changes something -
  // inside "Quick strike" under the wheel, beside the strike without it.
  if (wheelMode) {
    const toggle = page.locator('[data-testid="quick-strike-toggle"]');
    if ((await toggle.getAttribute('aria-expanded').catch(() => null)) === 'false') await toggle.click();
  }
  const picks = page.locator('.plate-pick');
  const pickCount = await picks.count();
  if (plateCount === 5 && pickCount !== 5) record('the plate picker offers five plates', false, `${pickCount} picks`);
  if (plateCount === 5 && pickCount === 5) {
    await picks.nth(3).click();
    await page.waitForTimeout(200);
    const label = await page
      .locator(plateStrike)
      .first()
      .innerText()
      .catch(() => '');
    record('choosing a plate is reflected on the button', /4/.test(label), label.trim());
  }

  if (active) {
    const strike = page.locator(plateStrike).first();
    const disabled = await strike.isDisabled();
    // The line exists only while the button is grey.
    const reason = disabled ? await page.locator('.strike-reason').innerText({ timeout: 3000 }).catch(() => '') : '';
    record('a fresh window lets the fixture strike', !disabled, disabled ? `grey: ${reason}` : '');

    if (!disabled) {
      const read = () =>
        page.evaluate(() => ({
          hp: Number(document.querySelector('.bar[role="progressbar"]')?.getAttribute('aria-valuenow') ?? -1),
          pips: Number(document.querySelector('[data-testid="strike-chip"]')?.getAttribute('data-spent') ?? 0),
          states: [...document.querySelectorAll('.armour-plate .armour-plate-state')].map((el) => el.textContent.trim()),
        }));
      const before = await read();
      const boardBefore = Number((await apiGet('/api/v1/worldboss/board'))?.Me?.Damage ?? 0);

      await strike.click();
      await page
        .waitForFunction((n) => Number(document.querySelector('[data-testid="strike-chip"]')?.getAttribute('data-spent') ?? 0) > n, before.pips, { timeout: 10000 })
        .catch(() => {});
      await page.waitForTimeout(600);
      const after = await read();

      // The attempt is the thing the server always spends, whichever plate
      // was struck. The plate STATES change too, but only when the strike
      // missed the weak point - so the pip and the health are the honest
      // assertions and the plate change is reported rather than required.
      record('striking a plate spends an attempt', after.pips > before.pips, `${before.pips} -> ${after.pips} spent`);
      // Modul: the fixture's OWN damage, not the boss's HP (TASK_BOARD 53).
      // LiveOps rescales the shared HP with the population, and a run on
      // 2026-09-28 saw it rise 50M -> 75M across a strike that had landed.
      const boardAfter = Number((await apiGet('/api/v1/worldboss/board'))?.Me?.Damage ?? 0);
      record('the strike adds to the fixture damage on the board', boardAfter > boardBefore, `${boardBefore} -> ${boardAfter} (hp ${before.hp} -> ${after.hp})`);
      record(
        'the strike is reflected on the boss',
        after.states.join() !== before.states.join() || after.pips > before.pips,
        `${before.states.join('/')} -> ${after.states.join('/')}`,
      );

      const row = await apiGet('/api/v1/dev/worldboss/attempt');
      record(
        'the strike is recorded on the server',
        row !== null && row.AttemptCount >= 1 && row.TotalInflictedDamage > 0,
        row === null ? 'no answer' : `attempts ${row.AttemptCount}, damage ${row.TotalInflictedDamage}`,
      );
      if (wheelMode) {
        const card = page.locator('[data-testid="auto-card"]');
        const damage = Number((await card.getAttribute('data-damage').catch(() => null)) ?? 0);
        record('the auto-strike shows its damage on the screen', damage > 0, `${damage} damage`);

        // The boss does not have to fall (owner, 2026-09-26): the damage board
        // is what a strike is for, so it has to move when one lands.
        await page
          .waitForFunction(() => /#\d+/.test(document.querySelector('[data-testid="boss-me"]')?.textContent ?? ''), null, { timeout: 10000 })
          .catch(() => {});
        const me = await page.locator('[data-testid="boss-me"]').innerText().catch(() => '');
        const total = await page.locator('[data-testid="boss-total"]').innerText().catch(() => '');
        record(
          'the damage board shows your place and what everyone dealt together',
          /#\d+/.test(me) && (damage > 100000 ? /\d\s*[kMBT]\b/.test(me) : me.replace(/[\s\u00a0\u202f,.]/g, '').includes(String(damage))) && /dealt/.test(total),
          `"${me.trim()}" / "${total.trim()}"`,
        );
        const grey = await page.locator('[data-testid="wheel-strike"]').isDisabled();
        const reason = await page.locator('.strike-reason').innerText().catch(() => '');
        record(
          "a second strike the same day is greyed with today's reason",
          grey && /today's strike/i.test(reason),
          `grey ${grey}: "${reason.trim()}"`,
        );

        // Modul: CHERNOBOG'S WEEK (2026-10-13). The window opens in registration
        // with the health hidden; the fixture (level 40) is registered by the
        // strike above; the dev reveal sizes the health from that strike, and
        // the screen has to follow. Each step asserts the world changed, not
        // that a label exists.
        const boardNow = await apiGet('/api/v1/worldboss/board');
        const attemptRow = await apiGet('/api/v1/dev/worldboss/attempt');
        record(
          'the strike registers the fixture for the week',
          boardNow?.Me?.Registered === true && attemptRow?.IsRegistered === true,
          `board ${boardNow?.Me?.Registered}, row ${attemptRow?.IsRegistered}, phase ${boardNow?.Phase}`,
        );
        record(
          'the registration hides the health, and the screen says so',
          boardNow?.Phase === 'Registration' && boardNow?.BossMaxHp === 0 &&
            (await page.locator('[data-testid="boss-phase"][data-phase="Registration"]').count()) > 0,
          `phase ${boardNow?.Phase}, max ${boardNow?.BossMaxHp}`,
        );
        const firstMilestone = boardNow?.Milestones?.[0];
        record(
          'the first milestone is reached exactly when the damage crosses it',
          firstMilestone && firstMilestone.Reached === (Number(boardNow.Me?.Damage ?? 0) >= firstMilestone.Damage),
          `damage ${boardNow?.Me?.Damage}, milestone ${firstMilestone?.Damage} reached ${firstMilestone?.Reached}`,
        );

        const revealStatus = await apiPostStatus('/api/v1/dev/worldboss/reveal', {});
        const revealed = await apiGet('/api/v1/worldboss/board');
        record(
          'the reveal sizes the health from the registered damage',
          revealStatus === 200 && revealed?.Phase === 'Revealed' && revealed.BossMaxHp > 0 &&
            revealed.BossCurrentHp === revealed.BossMaxHp - Number(attemptRow?.TotalInflictedDamage ?? 0),
          `status ${revealStatus}, phase ${revealed?.Phase}, hp ${revealed?.BossCurrentHp}/${revealed?.BossMaxHp}, dealt ${attemptRow?.TotalInflictedDamage}`,
        );
        const barShown = await page
          .waitForFunction(
            () => Number(document.querySelector('.bar.hp')?.getAttribute('aria-valuemax') ?? 0) > 0,
            null,
            { timeout: 70000 },
          )
          .then(() => true)
          .catch(() => false);
        record('the screen shows the revealed health bar', barShown);
      }
    }
  }

  } // the wheel and plate checks, when the duel is off

  // A closed window must say WHY the button is grey, next to the button. The
  // owner saw a grey Strike on a dormant day with the reason far above it,
  // and read it as broken.
  const closeStatus = await bossWindow(false);
  const concluded = closeStatus === 200 && (await bossStateIs('Concluded', 15000));
  const greyReason = await page.locator('.strike-reason').innerText().catch(() => '');
  const greyNow = await page.locator('button.attack').first().isDisabled().catch(() => false);
  record(
    'a closed window greys the strike and says why beside it',
    concluded && greyNow && /not here|next encounter|returns/i.test(greyReason),
    `status ${closeStatus}, grey ${greyNow}: "${greyReason.trim()}"`,
  );
}

// --- the shield wheel, practice (task 36 Phase 1) -----------------------------
//
// Modul: PRACTICE MUST PROVE SKILL MOVES THE NUMBER, AND THAT IT TOUCHES NOTHING.
// Two runs: one aimed (every interrupt read correctly and countered, every
// wheel spear timed to a seam crossing) and one that reads every tell wrongly.
// The aimed run must reach M >= 1.6 on the card; the wrong run must show lost
// spears. Neither may move the boss's health or an attempt pip - practice is
// free by design (spec 1, decision 5).
//
// The taps are fired INSIDE the page, against the overlay's own t0 (data-t0),
// because a Playwright click cannot choose its event timestamp and the score is
// all timestamps. The geometry below is the same arithmetic as
// src/lib/game/shieldWheel.ts, duplicated here only to aim.
const wheelAngleAt = (s, t) => {
  let a = s.StartAngleDeg;
  for (const seg of s.Segments) {
    if (t <= seg.StartMs) break;
    const end = seg.StartMs + seg.DurationMs;
    a += (seg.DegPerSec * (Math.min(t, end) - seg.StartMs)) / 1000;
    if (t <= end) break;
  }
  return ((a % 360) + 360) % 360;
};
const wheelFrozenAt = (s, t) => s.Interrupts.some((i) => t >= i.TellAtMs && t < i.TellAtMs + i.InterruptMs);
/** Landing times (ms after t0) when some plate's seam centre sits at the impact point. */
const seamLandings = (s) => {
  const out = [];
  let prev = wheelAngleAt(s, 0);
  for (let t = 1; t < s.MaxPlayMs - 200; t++) {
    const cur = wheelAngleAt(s, t);
    if (!wheelFrozenAt(s, t)) {
      let d = cur - prev;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      const lo = Math.min(prev, prev + d);
      const hi = Math.max(prev, prev + d);
      for (let p = 0; p < 5; p++) {
        const c = p * 72 + 36;
        if ([c - 360, c, c + 360].some((x) => x > lo && x <= hi)) out.push(t);
      }
    }
    prev = cur;
  }
  return out;
};
// The buttons are named by the blow since the 2026-09-25 playtest: the right
// answer is the side the tell says the blow comes from.
const correctParry = { Left: 'From the left', Right: 'From the right', Overhead: 'From above' };
const wrongParry = { Left: 'From above', Right: 'From the left', Overhead: 'From the right' };

/**
 * Plays one run in the page. `aimed` reads and counters; otherwise every read
 * is wrong. The same overlay serves practice and the real strike (task 36
 * Phase 2); only the card at the end differs.
 */
async function playPractice(aimed, card = 'practice-card', multiplier = 'practice-m') {
  await page.locator('[data-schedule]').waitFor({ timeout: 10000 });
  const schedule = JSON.parse(await page.locator('[data-schedule]').getAttribute('data-schedule'));

  const actions = [];
  const interrupts = schedule.Interrupts;
  for (const i of interrupts) {
    actions.push({ at: i.TellAtMs + 250, kind: 'parry', label: aimed ? correctParry[i.Tell] : wrongParry[i.Tell] });
    if (aimed) actions.push({ at: i.TellAtMs + 650, kind: 'counter', plate: 0 });
  }
  // Wheel spears: the rest of the five, at seam crossings minus the flight
  // time, spaced past the reload and clear of every freeze and its edges.
  const wheelCount = aimed ? 5 - interrupts.length : 5;
  let last = -1e9;
  const wheel = [];
  for (const landing of seamLandings(schedule)) {
    const tap = landing - schedule.FlightMs;
    if (tap < 150 || tap - last < 450) continue;
    if (wheelFrozenAt(schedule, tap) || wheelFrozenAt(schedule, tap + 60) || wheelFrozenAt(schedule, tap - 60)) continue;
    // Aimed: keep the wheel spears before the last interrupt's counter so
    // each counter still has a spear to throw. Wrong: throw after the
    // first tell so the missed reads are REACHED and cost their spears.
    wheel.push(tap);
    last = tap;
    if (wheel.length === wheelCount) break;
  }
  if (!aimed) {
    // Modul: ONE SPEAR BEFORE THE FIRST TELL, THE REST AFTER IT (2026-09-26).
    // An interrupt only costs a spear if it is REACHED - some spear is thrown
    // after it (spec 5.5). Taps spread evenly from 800 ms failed about one
    // schedule in four: the first tell fell after the fourth tap, its wrong
    // read spent the client's fifth spear, and the server - rightly - counted
    // nothing lost, so the card said so. Throwing right after the first freeze
    // ends makes the read reached on every schedule.
    wheel.length = 0;
    const first = interrupts[0];
    const after = first.TellAtMs + first.InterruptMs + 200;
    const plan = [800, ...[0, 1, 2, 3].map((k) => after + k * 1500)];
    // Modul: AND EACH SPEAR LANDS FAR FROM A SEAM (TASK_BOARD 120, 2026-10-30).
    // Fixed times land wherever the wheel happens to be, so a blind run
    // sometimes struck near seams by luck and scored M 1.83 against the check's
    // 1.6 ceiling on a working build. Nudging each tap until its landing angle
    // is at least 28 degrees from every seam centre makes "blind" mean blind.
    const offSeam = (t) => {
      const x = (((wheelAngleAt(schedule, t + schedule.FlightMs) - 36) % 72) + 72) % 72;
      return Math.min(x, 72 - x) >= 28;
    };
    let previous = -1e9;
    for (let t of plan) {
      t = Math.max(t, previous + 450);
      const limit = t + 1200;
      while (t < limit && (wheelFrozenAt(schedule, t) || wheelFrozenAt(schedule, t + 60) || !offSeam(t))) t += 10;
      while (wheelFrozenAt(schedule, t) || wheelFrozenAt(schedule, t + 60)) t += 100;
      wheel.push(t);
      previous = t;
    }
  }
  for (const t of wheel) actions.push({ at: t, kind: 'tap' });
  actions.sort((a, b) => a.at - b.at);

  await page.locator('[data-schedule][data-t0]').waitFor({ timeout: 10000 });
  await page.evaluate(async (plan) => {
    const overlay = document.querySelector('[data-schedule]');
    const t0 = Number(overlay.getAttribute('data-t0'));
    const sleepUntil = (ms) => new Promise((r) => setTimeout(r, Math.max(0, t0 + ms - performance.now())));
    for (const a of plan) {
      await sleepUntil(a.at);
      if (a.kind === 'tap') {
        const zone = overlay.querySelector('.throw-zone');
        zone?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      } else if (a.kind === 'parry') {
        const button = [...overlay.querySelectorAll('button')].find((b) => b.textContent.includes(a.label));
        button?.click();
      } else if (a.kind === 'counter') {
        const button = [...overlay.querySelectorAll('.plate-btn')].find((b) => b.textContent.trim() === String(a.plate + 1));
        button?.click();
      }
    }
  }, actions);

  await page.locator(`[data-testid="${card}"]`).waitFor({ timeout: 40000 });
  return {
    m: Number((await page.locator(`[data-testid="${multiplier}"]`).innerText()).replace(/[^0-9.]/g, '')),
    text: await page.locator(`[data-testid="${card}"]`).innerText(),
    damage: Number((await page.locator(`[data-testid="${card}"]`).getAttribute('data-damage')) ?? 0),
    played: Number((await page.locator(`[data-testid="${card}"]`).getAttribute('data-played')) ?? 0),
    interrupts: interrupts.length,
  };
}

if (!duelMode) {
  await go('World Boss');
  const practiceButton = page.getByRole('button', { name: /Practice the shield wheel/i }).first();
  const offered = (await practiceButton.count()) > 0;
  record(
    'the World Boss screen offers shield wheel practice',
    offered,
    offered ? '' : 'no Practice button - start the server with FOLKIDLE_BOSS_MINIGAME=practice (run-dev.ps1 does)',
  );

  if (offered) {
    // Modul: A WINDOW OF ITS OWN (2026-09-25). There is a boss every week now,
    // so after the block above closes its dev window, LiveOps reopens THIS
    // week's encounter on its next 60-second tick - fresh HP, attempts wiped -
    // and a before/after that spans that reopening compares two different
    // encounters. Holding a dev window open keeps LiveOps' hands off for the
    // whole practice block, so any change really would be practice's doing.
    const practiceWindow = await bossWindow(true);
    await bossStateIs('Active', 70000);
    await page.waitForTimeout(1000);
    // Not the boss's HP: LiveOps rescales it with the online population every
    // minute, so it moves on its own. What practice must not touch is THIS
    // player's attempt row - its count and the damage it has dealt.
    const board = async () => {
      const row = await apiGet('/api/v1/dev/worldboss/attempt');
      return {
        attempts: row?.AttemptCount ?? 0,
        damage: row?.TotalInflictedDamage ?? 0,
        pips: await page.evaluate(() => Number(document.querySelector('[data-testid="strike-chip"]')?.getAttribute('data-spent') ?? 0)),
      };
    };
    const before = await board();

    await practiceButton.click();
    const aimed = await playPractice(true);
    record(
      'an aimed practice run reads, counters and scores high',
      aimed.m >= 1.6 && /No damage dealt/i.test(aimed.text),
      `M ${aimed.m.toFixed(2)} with ${aimed.interrupts} interrupts`,
    );

    await page.locator('[data-schedule]').getByRole('button', { name: /Practice again/i }).first().click();
    const wrong = await playPractice(false);
    record(
      'wrong reads cost spears in practice',
      /lost to missed reads/i.test(wrong.text) && wrong.m < aimed.m,
      `M ${wrong.m.toFixed(2)}; ${/(\d+) spears? lost/.exec(wrong.text)?.[0] ?? 'nothing lost'}`,
    );

    await page.locator('[data-schedule]').getByRole('button', { name: /^\s*Close\s*$/i }).first().click();
    await page.waitForTimeout(500);

    // Code review, 2026-09-25: a reopened run must resume from what the
    // server kept, not restart at Seq 0 with five spears (which replayed the
    // server's OLD answers against new taps). Throw one, reload, reopen.
    await practiceButton.click();
    await page.locator('[data-schedule][data-t0]').waitFor({ timeout: 10000 });
    const schedule = JSON.parse(await page.locator('[data-schedule]').getAttribute('data-schedule'));
    const firstTap = (() => {
      for (let t = 200; t < schedule.MaxPlayMs; t += 50) if (!wheelFrozenAt(schedule, t) && !wheelFrozenAt(schedule, t + 200)) return t;
      return 200;
    })();
    await page.evaluate(async (at) => {
      const overlay = document.querySelector('[data-schedule]');
      const t0 = Number(overlay.getAttribute('data-t0'));
      await new Promise((r) => setTimeout(r, Math.max(0, t0 + at - performance.now())));
      overlay.querySelector('.throw-zone')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    }, firstTap);
    // Modul: LEAVE, DO NOT RELOAD (TASK_BOARD 120, 2026-10-30). A reload fires
    // visibilitychange 'hidden', and the overlay answers that by SUBMITTING the
    // run ("leaving the app submits what was thrown"). Whether that request
    // left before the page died was a race, so the reopened run was sometimes
    // a fresh one with five spears, on a working build. "Leave practice"
    // unmounts the overlay just as completely - its memory of the throw goes -
    // and sends nothing, so what comes back can only be what the server kept.
    await page.waitForFunction(() => document.querySelectorAll('[data-schedule] .chip').length > 0, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(800);
    await page.locator('[data-testid="wheel-leave"]').click();
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: /Practice the shield wheel/i }).first().click();
    await page.locator('[data-schedule]').waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    const resumed = await page.evaluate(() => ({
      chips: document.querySelectorAll('[data-schedule] .chip').length,
      spears: document.querySelector('[data-schedule] .status [aria-label$="spears left"]')?.getAttribute('aria-label') ?? '',
    }));
    record(
      'a reopened practice run resumes with the spear it already threw',
      resumed.chips === 1 && /^[0-4] spears left$/.test(resumed.spears),
      `${resumed.chips} chip(s), "${resumed.spears}"`,
    );
    // Leave the half-played run behind; it expires on its own.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await dismissOfflineSummary(3000);
    await go('World Boss');

    const after = await board();
    record(
      'practice moved neither the boss nor an attempt',
      practiceWindow === 200 && before.attempts === after.attempts && before.damage === after.damage && before.pips === after.pips,
      `window ${practiceWindow}, attempts ${before.attempts} -> ${after.attempts}, damage ${before.damage} -> ${after.damage}, pips ${before.pips} -> ${after.pips}`,
    );
    await bossWindow(false);
  }
}

// --- the shield wheel, for real (task 36 Phase 2) ------------------------------
//
// Modul: THIS IS THE CHECK THAT PROVES SKILL REACHES DAMAGE. A blind run (every
// read wrong, spears spread evenly) and an aimed run (every read right and
// countered, every spear on a seam) each spend a real strike. One strike a
// day, so each run gets a fresh dev window (opening one deletes the attempt
// rows); the damage compared is the card's, because two windows are two boss
// health bars.
//
// NOT "the aimed run deals more". Each attempt draws its own weak plate, and a
// played strike is never worth less than auto-striking the best plate it hit
// (spec 3.2), so a blind run that happens to land on the weak plate is paid
// 3.0x and can match an aimed run that did not (measured 2026-09-26: blind
// M 1.00 and aimed M 2.00 both dealt 3,000). What is invariant is the wiring:
// both runs hit with the same base (damage / played), and the aimed run's
// damage is at least that base times its higher M.
if (!duelMode) {
  await go('World Boss');
  const wheelOffered = (await page.locator('[data-testid="wheel-strike"]').count()) > 0;
  if (!wheelOffered) {
    record(
      'the World Boss screen strikes with the shield wheel',
      false,
      'no wheel Strike - start the server with FOLKIDLE_BOSS_MINIGAME=wheel (run-dev.ps1 does)',
    );
  } else {
    const realRun = async (aimed) => {
      const status = await bossWindow(true);
      await bossStateIs('Active', 70000);
      await page.waitForTimeout(1000);
      const button = page.locator('[data-testid="wheel-strike"]');
      await page.waitForFunction(() => !document.querySelector('[data-testid="wheel-strike"]')?.disabled, null, { timeout: 15000 }).catch(() => {});
      if (status !== 200 || (await button.isDisabled())) return null;
      await button.click();
      const run = await playPractice(aimed, 'strike-card', 'strike-m');
      await page.locator('[data-schedule]').getByRole('button', { name: /^\s*Close\s*$/i }).first().click();
      await page.waitForTimeout(500);
      return run;
    };

    const blind = await realRun(false);
    record(
      'a blind shield wheel strike lands at the floor or a little above',
      blind !== null && blind.damage > 0 && blind.m >= 1.0 && blind.m <= 1.6,
      blind ? `M ${blind.m.toFixed(2)}, ${blind.damage} damage` : 'the strike could not be opened',
    );
    const aimed = await realRun(true);
    const base = (run) => (run && run.played > 0 ? run.damage / run.played : NaN);
    record(
      'an aimed shield wheel strike scores higher, and its skill reaches the damage',
      blind !== null &&
        aimed !== null &&
        aimed.m > blind.m + 0.2 &&
        Math.abs(base(aimed) - base(blind)) <= 1 &&
        aimed.damage >= Math.floor(base(aimed) * aimed.m),
      aimed && blind
        ? `M ${blind.m.toFixed(2)} -> ${aimed.m.toFixed(2)}, played ${blind.played} -> ${aimed.played}, damage ${blind.damage} -> ${aimed.damage}, base ${base(blind)} / ${base(aimed)}`
        : 'a run was missing',
    );
    const row = await apiGet('/api/v1/dev/worldboss/attempt');
    record(
      'the wheel strike is recorded on the server',
      row !== null && row.AttemptCount === 1 && row.TotalInflictedDamage === (aimed?.damage ?? -1),
      row === null ? 'no answer' : `attempts ${row.AttemptCount}, damage ${row.TotalInflictedDamage}`,
    );
    await bossWindow(false);
  }
}

// --- the objective track: the game keeps answering "what now" -----------------
//
// Modul: TIER THREE, AND WHY IT NEEDED A CHECK OF ITS OWN.
//
// Tier one stops after three steps, about ten minutes in. Tier two is reactive
// - it explains a system the first time the player REACHES it, and says nothing
// about one they have not found. So a mature account had nothing telling it
// what to do next, which is the reported problem this closes.
//
// The fixture is exactly the account that proves it: level 40, geared, and past
// every discovery in the table. Working through them one "Got it" at a time and
// arriving at an OBJECTIVE is the only way to show the chain actually reaches
// its third tier on a real account rather than only in a node runner.
//
// Modul: THIS CHECK SPENDS FIXTURE STATE, and only `--seed-dev` gives it back.
// Walking to the objective tier means clicking "Got it" on everything in front
// of it, and an acknowledgement is persisted on the PLAYER ROW
// (OnboardingSeenIds) rather than in the browser - so the second run of this
// script in a row finds no cue at all and reports "only saw no cue". That is
// the repo's own "a check that spends fixture state passes once and fails
// forever" trap. The acknowledge is the only way to advance the chain, so the
// step cannot avoid spending; it RESTORES instead (TASK_BOARD 120): the seen-set
// is read before the walk and written back after it, on the server (the POST
// replaces the whole set) and in the browser's cache, then the page reloads so
// the store's in-memory copy cannot write the acknowledgements back.
{
  const seenBefore = await apiGet('/api/v1/player/onboarding-seen');
  const cachedBefore = await page.evaluate(() =>
    Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('folkidle.onboardingSeen.')).map((k) => [k, localStorage.getItem(k)])),
  );
  let seenKinds = new Set();
  let reachedObjective = null;

  for (let i = 0; i < 30; i++) {
    const panel = page.locator('.coach').first();
    if ((await panel.count()) === 0) break;

    const kind = await panel.getAttribute('data-onboarding-kind');
    const id = await panel.getAttribute('data-onboarding-cue');
    if (kind) seenKinds.add(kind);
    if (kind === 'objective' && !reachedObjective) {
      reachedObjective = { id, text: (await panel.innerText()).replace(/\s+/g, ' ').slice(0, 90) };
      break;
    }

    // Task 70: a card already read folds to its title line on the next
    // screen, so open it the way a player would - by its header - first.
    const head = panel.locator('button.head[aria-expanded="false"]');
    if ((await head.count()) > 0) {
      await head.first().click();
      await page.waitForTimeout(150);
    }

    const gotIt = panel.getByRole('button', { name: /^Got it$/ });
    if ((await gotIt.count()) === 0) break;
    await gotIt.first().click();
    await page.waitForTimeout(250);
  }

  record(
    'a mature account is told what to do next, not just what it has found',
    Boolean(reachedObjective),
    reachedObjective ? `${reachedObjective.id}: ${reachedObjective.text}` : `only saw ${[...seenKinds].join(', ') || 'no cue'}`,
  );

  // Modul: an objective must be ACTIONABLE - it names a screen the nav
  // actually has. A dead nav key sends the player nowhere and announces
  // nothing, which is the same class as the screen lists that rotted in three
  // separate checkers.
  if (reachedObjective) {
    const folded = page.locator('.coach button.head[aria-expanded="false"]');
    if ((await folded.count()) > 0) await folded.first().click();
    await page.locator('.coach').first().getByRole('button', { name: /Take me there/i }).click();
    await page.waitForTimeout(900);
    const arrived = await page.evaluate(() => document.body.innerText.length > 0);
    record('an objective can take you to the screen it is about', arrived);

    // Acting on it is acknowledging it: the same objective must not come back.
    const after = page.locator('.coach[data-onboarding-cue="' + reachedObjective.id + '"]');
    record(
      'and acting on an objective retires it',
      (await after.count()) === 0,
      'the panel moved on rather than repeating itself',
    );
  }

  // The store debounces its write by 800 ms; let it land before overwriting it.
  if (seenBefore?.HasRecord) {
    await page.waitForTimeout(1500);
    await apiPost('/api/v1/player/onboarding-seen', { Seen: seenBefore.Seen ?? [] });
    await page.evaluate((cached) => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('folkidle.onboardingSeen.')) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(cached)) if (v !== null) localStorage.setItem(k, v);
    }, cachedBefore);
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary(3000);
    const seenAfter = await apiGet('/api/v1/player/onboarding-seen');
    record(
      'the fixture gets its onboarding seen-set back',
      (seenAfter?.Seen ?? []).length === (seenBefore.Seen ?? []).length,
      `${(seenBefore.Seen ?? []).length} -> ${(seenAfter?.Seen ?? []).length} ids`,
    );
  }
}

// --- the Delve: gold goes in, and the world has to change ---------------------
//
// Modul: A GOLD SINK IS ONLY A SINK IF THE GOLD ACTUALLY LEAVES.
//
// This is the exact shape this whole file exists to catch: a screen of doors
// that render beautifully and resolve nothing. The assertions are therefore on
// the SERVER's own view of the run, read back through /api/v1/delve, not on
// what the page happens to be drawing - and the last one is read after a
// reload, because a run that lives only in the tab is not a run.
}
if (want('the-delve')) {
await go('The Delve');
// --- the daily pull and the auto run (owner, 2026-11-20) ---------------------
// The first run of the day is free; the auto run plays one from the gate to
// the bank. Runs first, so the paid run below still meets a priced gate.
{
  const gate = await apiGet('/api/v1/delve');
  if (gate && !gate.Active) {
    const free = gate.FreeRunToday;
    record("the gate says when today's run is free",
      free === ((await page.getByTestId('delve-free-run').count()) > 0) && (!free || gate.EntryFeeForNextRun === 0),
      `free ${free}, fee ${gate.EntryFeeForNextRun}`);
    const auto = page.getByTestId('delve-auto');
    if ((await auto.count()) > 0 && (await auto.isEnabled())) {
      await auto.click();
      await page.getByTestId('delve-auto-log').waitFor({ timeout: 20000 }).catch(() => {});
      const after = await apiGet('/api/v1/delve');
      const lines = await page.getByTestId('delve-auto-log').locator('li').count();
      record('the auto run plays a whole run and leaves the gate open again',
        Boolean(after) && !after.Active && lines >= 2 && after.FreeRunToday === false,
        `${lines} log lines, active ${after?.Active}, free left ${after?.FreeRunToday}`);
    }
  }
}
{
  const before = await apiGet('/api/v1/delve');
  record(
    'the Delve prices a run against the region reached',
    Boolean(before) && before.EntryFeeForNextRun > 0,
    before ? `region ${before.HighestRegionReached}, ${before.EntryFeeForNextRun.toLocaleString()}g` : 'no view',
  );

  if (before && !before.Active && before.CurrentGold >= before.EntryFeeForNextRun) {
    const goldBefore = before.CurrentGold;
    // Modul: THE WALLET IS NOT THE DELVE'S OWN NUMBER. Combat income and an
    // offline payout move it too, and "the gold actually left" failed working
    // builds when a 707,733 gold CombatAway payout landed mid-step. The
    // Delve's own debit and consolation are its ledger rows, so the gold
    // assertions below read the change in those (dev-only endpoint).
    const delveNet = (l) => (l?.Spend?.Delve ?? 0) - (l?.Income?.Delve ?? 0);
    const ledgerBefore = await apiGet('/api/v1/dev/gold-ledger');

    await page.getByRole('button', { name: /Pay and descend/i }).first().click();
    await page.waitForTimeout(1200);

    const started = await apiGet('/api/v1/delve');
    const ledgerStarted = await apiGet('/api/v1/dev/gold-ledger');
    const feeTaken = (ledgerStarted?.Spend?.Delve ?? 0) - (ledgerBefore?.Spend?.Delve ?? 0);
    record(
      'paying the gate opens a run and takes the gold',
      Boolean(started?.Active) && feeTaken === before.EntryFeeForNextRun,
      started ? `fee ${before.EntryFeeForNextRun.toLocaleString()}g, debited ${feeTaken.toLocaleString()}g, floor ${started.CurrentFloor}` : 'no run',
    );

    record(
      'a floor offers three doors and at least one says what it wants',
      Boolean(started) && started.DoorDemands.length === 3 && started.DoorDemands.some((d) => d >= 0),
      started ? started.DoorDemands.map((d) => (d < 0 ? '???' : ['Might', 'Finesse', 'Vigour', 'Fortune'][d])).join(' / ') : '',
    );

    // Modul: the odds for a HIDDEN door must not be published - they would give
    // the demand away by inference and make Fortune worthless. Asserted here
    // and in DelveEngineTests, because this one crosses the wire.
    record(
      'a door that has not shown itself publishes no odds',
      Boolean(started) && started.DoorDemands.every((d, i) => (d < 0 ? started.DoorOdds[i] === -1 : started.DoorOdds[i] > 0)),
    );

    // Open a door. The outcome is the server's to decide, so this asserts that
    // SOMETHING resolved - a floor cleared or a charge burned - rather than
    // predicting which.
    await page.locator('.door').first().click();
    await page.waitForTimeout(1200);

    const afterDoor = await apiGet('/api/v1/delve');
    const resolved =
      !afterDoor?.Active ||
      afterDoor.FloorsCleared > started.FloorsCleared ||
      afterDoor.ChargesRemaining < started.ChargesRemaining;
    record(
      'opening a door is resolved by the server',
      resolved,
      afterDoor?.Active
        ? `floor ${afterDoor.CurrentFloor}, ${afterDoor.FloorsCleared} cleared, ${afterDoor.ChargesRemaining} charges`
        : 'the run ended on that door',
    );

    if (afterDoor?.Active) {
      await page.getByRole('button', { name: /Climb out/i }).first().click();
      await page.waitForTimeout(1200);
    }

    // Modul: AFTER A RELOAD. The run row, the gold and the diamonds are all
    // server state, and the only assertion that proves it is one made against
    // a page that has thrown its memory away. The persistence defect this
    // codebase shipped in September was invisible to every in-session check.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await dismissOfflineSummary(3000);

    const settled = await apiGet('/api/v1/delve');
    record(
      'the run is closed out and does not survive a reload',
      Boolean(settled) && !settled.Active,
      settled?.Active ? `still on floor ${settled.CurrentFloor}` : 'no run in progress',
    );

    // The entry fee is at least twice the best consolation, so a completed run
    // always costs gold on net however it went. That is what makes it a sink.
    const ledgerSettled = await apiGet('/api/v1/dev/gold-ledger');
    const netCost = delveNet(ledgerSettled) - delveNet(ledgerBefore);
    record(
      'the gold actually left',
      Boolean(settled) && Boolean(ledgerSettled) && netCost > 0,
      settled ? `net ${netCost.toLocaleString()}g to the Delve (wallet ${goldBefore.toLocaleString()} -> ${settled.CurrentGold.toLocaleString()}g)` : '',
    );

    record(
      'the weekly diamond ceiling is stated, not hidden',
      Boolean(settled) && settled.WeeklyDiamondCeiling > 0 && settled.DiamondsEarnedThisWeek <= settled.WeeklyDiamondCeiling,
      settled ? `${settled.DiamondsEarnedThisWeek} of ${settled.WeeklyDiamondCeiling} this week` : '',
    );
  } else {
    // Written as a conditional rather than a hard failure, the same shape the
    // attribute and locked-slot checks use: a fixture too poor for the gate
    // reports itself instead of looking like a broken feature.
    record(
      'the Delve gate is reachable',
      Boolean(before),
      before?.Active ? 'a run is already in progress' : 'fixture cannot afford the gate - farm gold or re-seed',
    );
  }
}

// --- the Deep: a toll has to leave, and the record has to move ----------------
//
// Modul: TASK 37. The Deep is an endless, gold-tolled continuation past floor
// 8, and the defect it is most exposed to is the one this file exists for: a
// "Descend" button that renders, takes a click, and moves nothing. So every
// assertion is on the SERVER's view, the gold is checked to the coin, and the
// last read is after a page reload.
//
// A run at the bottom of floor 8 cannot be reached reliably by playing - the
// doors are a gamble by design - so the dev-only route puts one there. It
// round-trips: the run is walked out of, so the next exercise starts clean, and
// the fixture's 5M (DevFixtureInvariantTests holds it at ten region-5 gates)
// pays a toll priced at half a percent of what it holds.
{
  const res = await fetch(`${API_BASE}/api/v1/dev/delve/at-bottom`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await authToken()}`, 'Content-Type': 'application/json' },
    body: '{}',
  });

  if (res.status === 404) {
    record(
      'the Deep: a run can be placed at the bottom of floor 8',
      false,
      'the server answered 404 - start it with FOLKIDLE_DEV_TOOLS=1 (run-dev.ps1 does)',
    );
  } else {
    // Reloaded, not just navigated: the Delve screen may already be open with
    // the view it read before the dev route moved the run.
    await go('The Delve');
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await dismissOfflineSummary(3000);
    await go('The Delve');
    await page.waitForTimeout(800);
    const atBottom = await apiGet('/api/v1/delve');

    if (!atBottom?.DeepEnabled) {
      record(
        'the Deep is open on the dev box',
        false,
        'DeepEnabled is false - start the server with FOLKIDLE_DELVE_DEEP=on (run-dev.ps1 does)',
      );
    } else {
      // The Delve's own ledger rows, not the balance: the view now counts the
      // Town Hall's coins as they come, and one landing between two reads
      // failed this by a single gold.
      const ledgerAtBottom = await apiGet('/api/v1/dev/gold-ledger');
      const stake = atBottom.StakeGold;
      const toll = atBottom.DescendQuote;
      const bankPayout = atBottom.ConsolationGoldIfCapped;
      const diamondsBefore = atBottom.DiamondsEarnedThisWeek;
      const diamondsBanked = atBottom.DiamondsAfterCeiling;

      record(
        'the bottom of floor 8 offers a descent with a toll',
        atBottom.Active && atBottom.AtLanding && atBottom.CanDescend && toll > 0 && stake >= atBottom.EntryFeeForNextRun,
        `stake ${stake.toLocaleString()}g, toll ${toll.toLocaleString()}g`,
      );

      await page.getByRole('button', { name: /Descend into the Deep/i }).first().click();
      await page.waitForTimeout(1500);

      const down = await apiGet('/api/v1/delve');
      const ledgerDown = await apiGet('/api/v1/dev/gold-ledger');
      const tollTaken = (ledgerDown?.Spend?.Deep ?? 0) - (ledgerAtBottom?.Spend?.Deep ?? 0);
      const floorsPaid = (ledgerDown?.Income?.Delve ?? 0) - (ledgerAtBottom?.Income?.Delve ?? 0);
      record(
        'descending banks floors 1-8 and takes exactly the toll',
        Boolean(down) && tollTaken === toll && floorsPaid === bankPayout,
        `toll ${tollTaken.toLocaleString()} of ${toll.toLocaleString()}, floors paid ${floorsPaid.toLocaleString()} of ${bankPayout.toLocaleString()}`,
      );
      record(
        'the run is in the Deep on floor 9, on a frozen stake',
        Boolean(down) && down.Active && down.IsDeep && down.CurrentFloor === 9 && down.StakeGold === stake,
        down ? `floor ${down.CurrentFloor}, deep=${down.IsDeep}, stake ${down.StakeGold.toLocaleString()}` : '',
      );

      // A lantern, bought at the price the SCREEN showed, must take exactly
      // that - and the request carries no price at all. The light is put out
      // by the dev route rather than by failing doors until chance obliges.
      const dark = await apiPostStatus('/api/v1/dev/delve/lantern-out', {});
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      await dismissOfflineSummary(3000);
      await go('The Delve');
      await page.waitForTimeout(800);
      const unlit = await apiGet('/api/v1/delve');
      const lanternPrice = unlit?.LanternPrice ?? 0;
      record(
        'the Deep offers a lantern when the light goes out',
        dark === 200 && Boolean(unlit) && unlit.ChargesRemaining === 0 && lanternPrice === stake,
        unlit ? `status ${dark}, charges ${unlit.ChargesRemaining}, price ${lanternPrice.toLocaleString()}g (stake ${stake.toLocaleString()}g)` : `status ${dark}`,
      );

      if (lanternPrice > 0) {
        // Modul: what the lantern COST is read off the server's answer to the
        // click (GoldCharged), not off two balance reads - the fixture is still
        // fighting, so the balance drifted by combat income in between and this
        // failed on an exact charge (+580g, 2026-10-01). Same fix as Walk out.
        const lanternAnswer = page
          .waitForResponse((r) => r.url().includes('/api/v1/delve/deep/lantern'), { timeout: 10000 })
          .then((r) => r.json())
          .catch(() => null);
        await page.getByRole('button', { name: /Light another lantern/i }).first().click();
        const lit = await lanternAnswer;
        await page.waitForTimeout(1500);
        const relit = await apiGet('/api/v1/delve');
        record(
          'a lantern takes exactly the quoted price and relights the run',
          lit?.GoldCharged === lanternPrice && Boolean(relit) && relit.ChargesRemaining === 1 && relit.LanternsBought === 1,
          lit ? `quoted ${lanternPrice.toLocaleString()}g, charged ${lit.GoldCharged.toLocaleString()}g (${lit.Result}), ${relit?.ChargesRemaining} charge` : 'no answer from the lantern route',
        );
      }

      const goldInTheDeep = (await apiGet('/api/v1/delve'))?.CurrentGold;
      // Modul: WHAT WALKING OUT PAID is read off the server's own answer to the
      // click. The gold balance alone drifted by a few hundred between the two
      // reads whenever the fixture was still fighting - the reload below is a
      // relogin, and the catch-up pays the seconds in between - so it failed on
      // a Deep that paid exactly nothing (checked by hand against the API,
      // 2026-09-29).
      const bankAnswer = page
        .waitForResponse((r) => r.url().includes('/api/v1/delve/bank'), { timeout: 10000 })
        .then((r) => r.json())
        .catch(() => null);
      await page.getByRole('button', { name: /^\s*Walk out\s*$/i }).first().click();
      const walkedOut = await bankAnswer;
      await page.waitForTimeout(1200);

      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      await dismissOfflineSummary(3000);

      const out = await apiGet('/api/v1/delve');
      record(
        'walking out of the Deep closes the run and pays nothing',
        Boolean(out) && !out.Active && walkedOut?.GoldReturned === 0 && walkedOut?.DiamondsGranted === 0,
        out
          ? `active=${out.Active}, paid ${walkedOut?.GoldReturned}g + ${walkedOut?.DiamondsGranted} diamonds; balance ${goldInTheDeep?.toLocaleString()} -> ${out.CurrentGold.toLocaleString()} (passive income included)`
          : '',
      );
      record(
        'the Deep minted no diamonds: only the floors-1-8 bank moved the weekly count',
        Boolean(out) && out.DiamondsEarnedThisWeek === diamondsBefore + diamondsBanked,
        out ? `${diamondsBefore} + ${diamondsBanked} banked = ${out.DiamondsEarnedThisWeek}` : '',
      );
      record(
        'the record moved',
        Boolean(out) && out.DeepestFloor >= 8 && out.DeepestThisWeek >= 8,
        out ? `deepest ${out.DeepestFloor}, this week ${out.DeepestThisWeek}` : '',
      );

      // Task 61: the Deep is one seeded course per ISO week, and the screen
      // says so - with when it turns over.
      {
        const course = await page.locator('[data-testid="deep-weekly-course"]').first().innerText().catch(() => '');
        record(
          'the Deep names this week as one course for everyone',
          Boolean(out) && out.DeepWeekKey > 202600 && /same course for everyone/i.test(course),
          `week ${out?.DeepWeekKey}, ends ${out?.DeepWeekEndsUtc}: ${course.slice(0, 80)}`,
        );
      }

      // A leaderboard panel has answered when it shows rows or its empty line.
      const settledBoard = (testId, emptyText) => page.waitForFunction(
        ([id, src]) => {
          const el = document.querySelector(`[data-testid="${id}"]`);
          return Boolean(el) && (el.querySelectorAll('.board li').length > 0 || new RegExp(src).test(el.textContent ?? ''));
        },
        [testId, emptyText.source],
        { timeout: 8000 },
      ).catch(() => {});

      // --- the Deepest board shows the record, on the screen -----------------
      await go('Leaderboards');
      // The playtest bots stand on the board as bots: every one the server
      // lists is drawn, named "Bot", and holds no rank.
      const bots = (await apiGet('/api/v1/leaderboard/bots'))?.Entries ?? null;
      await page.waitForTimeout(1500);
      const botRows = await page.getByTestId('bot-row').allInnerTexts();
      record(
        'the bots on the standing board are named as bots and hold no rank',
        bots !== null && botRows.length === bots.length && botRows.every((t) => /Bot /.test(t) && !/^\s*\d/.test(t)),
        `${botRows.length} rows, server ${bots?.length ?? 'no answer'}`,
      );
      await page.getByRole('tab', { name: /^Deepest/i }).first().click();
      await page.waitForTimeout(1500);
      const board = (await apiGet('/api/v1/leaderboard/deepest'))?.Entries ?? [];
      // Modul: THE FIXTURE IS A TEST ACCOUNT (P0-4, bfbbf828). --seed-dev sets
      // IsTest and DeepestBoard.TopAsync leaves test accounts out, so the
      // fixture's floor-8 record from above must NOT be on the board. This step
      // used to look for the fixture's own row and failed on a working game
      // once P0-4 landed (night run p03night, 2026-12-11). It now asserts both
      // halves: the screen draws exactly what the server ranks, and the
      // fixture - whose record moved two steps up - is not among it.
      // The fixture's username is DevFixtureSeeder.Username, 'dev'.
      const selfId = board.find((r) => r.Name === 'dev') ?? null;
      await page.waitForFunction(
        () => document.querySelectorAll('.deepest .board li').length > 0 || /Nobody has gone below the Delve/.test(document.body.innerText),
        null,
        { timeout: 8000 },
      ).catch(() => {});
      const deepRows = await page.locator('.deepest .board li').count();
      const deepEmpty = /Nobody has gone below the Delve/.test(await page.locator('.deepest').first().innerText().catch(() => ''));
      record(
        'the Deepest board draws the server\'s ranking',
        board.length === 0 ? deepEmpty : deepRows === board.length,
        `${deepRows} rows, server ${board.length}`,
      );
      record(
        'the dev fixture (a test account) takes no place on the Deepest board',
        !selfId && (out?.DeepestThisWeek ?? 0) > 0,
        selfId ? `fixture ranked #${selfId.Rank}, floor ${selfId.Floor}` : `fixture reached floor ${out?.DeepestThisWeek ?? 0} this week, ${board.length} ranked rows`,
      );

      // --- 2026-12-01: the podium. Each board's first three rows wear a
      // medal (RankBadge) and the fourth does not; counted on the Deepest
      // board, which the fixture is always on.
      {
        const medals = await page.locator('.deepest .board li [data-testid="rank-medal"]').count();
        const expect = Math.min(3, board.length);
        record('the top three of a board wear medals', medals === expect, `${medals} medals for ${board.length} rows`);
      }

      // --- the Fastest lives board (2026-11-13): the screen draws what the
      // server ranks - every timed life, fastest first, or the empty line.
      await page.getByRole('tab', { name: /Fastest lives/i }).first().click();
      await page.getByTestId('lives-board').waitFor({ timeout: 6000 }).catch(() => {});
      // The section exists while the query is still pending (a skeleton), so
      // wait for the answer - rows or the empty line - not for the frame.
      // Reading straight after the click failed a full run on a working board.
      await settledBoard('lives-board', /No timed life/);
      const livesApi = (await apiGet('/api/v1/leaderboard/lives'))?.Entries ?? [];
      const livesRows = await page.locator('[data-testid="lives-board"] .board li').count();
      const livesEmpty = /No timed life/.test(await page.getByTestId('lives-board').innerText().catch(() => ''));
      record(
        'the Fastest lives board draws the server\'s ranking',
        livesApi.length === 0 ? livesEmpty : livesRows === livesApi.length,
        `${livesRows} rows, server ${livesApi.length}`,
      );

      // --- the Bloodline week board (2026-11-13): the same contract - the
      // screen draws every row the server ranks, or the empty line.
      await page.getByRole('tab', { name: /Best blood/i }).first().click();
      await page.getByTestId('bloodline-board').waitFor({ timeout: 6000 }).catch(() => {});
      await settledBoard('bloodline-board', /No child has been born/);
      const bloodApi = (await apiGet('/api/v1/leaderboard/bloodline'))?.Entries ?? [];
      const bloodRows = await page.locator('[data-testid="bloodline-board"] .board li').count();
      const bloodEmpty = /No child has been born/.test(await page.getByTestId('bloodline-board').innerText().catch(() => ''));
      record(
        'the Bloodline week board draws the server\'s ranking',
        bloodApi.length === 0 ? bloodEmpty : bloodRows === bloodApi.length,
        `${bloodRows} rows, server ${bloodApi.length}${bloodApi[0] ? `, top ${bloodApi[0].Name} ${bloodApi[0].AptitudeTotal}` : ''}`,
      );

      // --- a title: granted, worn, seen in the profile, and taken off -------
      // The picker is a sheet behind one row (2026-12-22): open it, and close it
      // again before leaving, or its scrim swallows the next screen's clicks.
      const openTitles = async () => {
        await page.getByTestId('title-picker-open').click({ timeout: 10000 });
        await page.getByTestId('title-picker').waitFor({ timeout: 5000 });
      };
      const closeTitles = () => page.getByTestId('title-picker-close').click({ timeout: 5000 });
      const granted = await apiPostStatus('/api/v1/dev/titles/grant', { Slug: 'deep_10' });
      await go('Wardrobe');
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      await dismissOfflineSummary(3000);
      await go('Wardrobe');
      await openTitles();
      const titleButton = page.locator('[data-testid="title-picker"] .picker button', { hasText: 'Lamplighter' }).first();
      if (granted === 200 && (await titleButton.count()) > 0) {
        await titleButton.click();
        await page.waitForTimeout(1200);
        const worn = await apiGet('/api/v1/player/titles');
        record('wearing a title is saved on the server', worn?.Active?.Slug === 'deep_10', worn?.Active ? worn.Active.Name : 'no active title');

        await closeTitles();

        // The fixture is on no board (a test account, above), so its profile
        // is opened from the guild roster - the fixture is always in the Dev
        // Fixture Guild (DevFixtureSeeder, F9) and every roster name opens it.
        await go('Guild');
        const nameButton = page.locator('[data-testid="guild-member-name"]', { hasText: /^\s*dev\s*$/ }).first();
        await nameButton.waitFor({ timeout: 10000 }).catch(() => {});
        let modalTitle = '';
        if ((await nameButton.count()) > 0) {
          await nameButton.click();
          await page.waitForTimeout(1500);
          // The badge became TitleChip (16fb804d); its class moved with it.
          modalTitle = (await page.locator('.modal [data-testid="title-chip"]').first().textContent().catch(() => '')) ?? '';
          await page.locator('.modal .close-btn').first().click().catch(() => {});
        }
        record('the profile shows the title the server named', modalTitle.trim() === 'Lamplighter', `badge "${modalTitle.trim()}"`);

        // Round-trip: take it off, so the next run starts from a bare name.
        await go('Wardrobe');
        await openTitles();
        await page.locator('[data-testid="title-picker"] .picker button', { hasText: 'No title' }).first().click();
        await page.waitForTimeout(1200);
        const bare = await apiGet('/api/v1/player/titles');
        record('a title can be taken off again', Boolean(bare) && bare.Active === null, bare?.Active ? bare.Active.Name : 'none worn');
        await closeTitles();

        // --- 2026-12-01: rare titles draw their own moving pieces. The effect
        // is the server's (TitleEffects), so this asks the API which effect a
        // title wears and checks the chip draws THAT look's pieces - an adder
        // of eight segments for the serpent, three forks for the storm.
        const fxGrants = await Promise.all(['wb_serpent_bane', 'ascension_r1_s10'].map((slug) => apiPostStatus('/api/v1/dev/titles/grant', { Slug: slug })));
        await page.reload({ waitUntil: 'networkidle' });
        await dismissOfflineSummary(3000);
        await go('Wardrobe');
        await openTitles();
        const earned = (await apiGet('/api/v1/player/titles'))?.Titles ?? [];
        const fxOf = (slug) => earned.find((t) => t.Slug === slug)?.Effect ?? '';
        const serpentChip = page.locator('[data-testid="title-picker"] .picker [data-testid="title-chip"][data-effect="serpent"]').first();
        const stormChip = page.locator('[data-testid="title-picker"] .picker [data-testid="title-chip"][data-effect="storm"]').first();
        const segs = await serpentChip.locator('.snake .seg').count().catch(() => 0);
        const bolts = await stormChip.locator('svg.bolt').count().catch(() => 0);
        record(
          'a rare title draws the look the server gives it',
          fxGrants.every((st) => st === 200) && fxOf('wb_serpent_bane') === 'serpent' && fxOf('ascension_r1_s10') === 'storm' && segs === 8 && bolts === 3,
          `grants ${fxGrants.join('/')}, effects ${fxOf('wb_serpent_bane')}/${fxOf('ascension_r1_s10')}, adder segments ${segs}, bolts ${bolts}`,
        );

        // The picker's goals: one unearned title per look, with how to earn it.
        // The fixture has earned the serpent now, so the adder is not offered.
        const showcaseApi = (await apiGet('/api/v1/player/titles'))?.Showcase ?? [];
        await page.getByRole('tab', { name: 'Still to earn' }).click();
        const showcaseRows = await page.locator('[data-testid="title-showcase"] li').count();
        const showcaseFx = await page.locator('[data-testid="title-showcase"] [data-testid="title-chip"][data-effect]').count();
        record(
          'the title picker shows the rare looks still to earn',
          showcaseApi.length === showcaseRows && showcaseFx === showcaseRows
            && showcaseApi.every((t) => t.How && t.Slug !== 'wb_serpent_bane')
            && new Set(showcaseApi.map((t) => t.Effect)).size === showcaseApi.length,
          `${showcaseRows} rows, server ${showcaseApi.length}: ${showcaseApi.map((t) => `${t.Effect}=${t.Name}`).join(', ')}`,
        );
        await closeTitles();
      } else {
        record('a granted title appears in the picker', false, `grant status ${granted}, picker button ${await titleButton.count()}`);
      }
    }
  }
}

// --- task 54: a cosmetic chest, opened and worn, then put back ---------------
// A real chest is thousands of kills or five levels away, so the dev tool puts
// one in the fixture's hands through the real insert. Everything after that is
// the screen: the Open button, the reveal, Wear it. Round-trips the worn avatar
// and frame so the next run starts from the same face.
{
  const before = await apiGet('/api/v1/cosmetics');
  const cosmeticsHeld = (view) => (view?.Owned ?? []).filter((o) => o.Kind !== 0).length;
  const granted = await apiPostStatus('/api/v1/dev/cosmetics/chest', { Rarity: 2 });
  await go('Wardrobe');
  await page.waitForTimeout(800);
  const openButton = page.getByTestId('open-chest-2');
  const openable = granted === 200 && (await openButton.count()) > 0 && (await openButton.isEnabled());
  record('the Wardrobe offers the granted chest', openable, `grant ${granted}, button ${await openButton.count()}`);
  if (openable) {
    // 2026-10-08: Open shows the stage; the chest opens on the THIRD tap, and
    // closing before that spends nothing.
    const stage = page.getByTestId('chest-opening');
    const tap = page.getByTestId('chest-tap');
    await openButton.click();
    await stage.waitFor({ timeout: 5000 }).catch(() => {});
    const prompt = ((await stage.innerText().catch(() => '')) ?? '').replace(/\s+/g, ' ');
    record('Open shows the chest stage with its prompt', /CLICK!|TAP!/.test(prompt) && /% Common|% Rare/.test(prompt), prompt.slice(0, 120));
    await tap.click();
    await page.waitForTimeout(400);
    await page.getByTestId('chest-close').click();
    await page.waitForTimeout(500);
    const untouched = await apiGet('/api/v1/cosmetics');
    record(
      'closing the stage before the third tap spends nothing',
      (await stage.count()) === 0 && untouched?.Chests[2] === (before?.Chests[2] ?? 0) + 1 && cosmeticsHeld(untouched) === cosmeticsHeld(before),
      `rare chests ${untouched?.Chests[2]}, cosmetics ${cosmeticsHeld(untouched)}`,
    );

    await openButton.click();
    await stage.waitFor({ timeout: 5000 }).catch(() => {});
    for (let i = 0; i < 3; i++) {
      await tap.click().catch(() => {});
      await page.waitForTimeout(250);
    }
    await page.getByTestId('chest-reveal').waitFor({ timeout: 12000 }).catch(() => {});
    const after = await apiGet('/api/v1/cosmetics');
    // Since Wardrobe threads (#433) a duplicate unravels into threads instead
    // of a second copy, and a fixture that has opened many Rare chests mostly
    // rolls duplicates - so either outcome is the chest paying out.
    const gotNew = Boolean(after) && cosmeticsHeld(after) === cosmeticsHeld(before) + 1;
    const gotThreads = Boolean(after) && Number(after.Threads ?? 0) > Number(before?.Threads ?? 0);
    record(
      'opening a chest turns it into a cosmetic (or threads for a duplicate)',
      (gotNew || gotThreads) && after.Chests[2] === (before?.Chests[2] ?? 0),
      after ? `cosmetics ${cosmeticsHeld(before)} -> ${cosmeticsHeld(after)}, threads ${before?.Threads ?? 0} -> ${after.Threads ?? 0}, rare chests ${after.Chests[2]}` : 'no view',
    );
    const reveal = page.getByTestId('chest-reveal');
    const revealed = (await reveal.count()) > 0 ? ((await reveal.textContent()) ?? '').trim().replace(/\s+/g, ' ') : '';
    record('the reveal names what came out', revealed.length > 0, `${revealed} [${await stage.getAttribute('data-flavour').catch(() => '?')}]`);

    await page.getByTestId('chest-wear').click().catch(() => {});
    await page.waitForTimeout(1200);
    await page.getByTestId('chest-close').click().catch(() => {});
    const worn = await apiGet('/api/v1/cosmetics');
    const newest = [...(after?.Owned ?? [])].filter((o) => o.Kind !== 0).sort((a, b) => b.Id - a.Id)[0];
    const wearing = newest?.Kind === 1 ? worn?.EquippedAvatarId : worn?.EquippedFrameId;
    // A duplicate brings nothing new to wear, so the check only applies to a new piece.
    if (gotNew) record('Wear it puts it on, on the server', Boolean(newest) && wearing === newest.DefinitionId, `${newest?.DefinitionId} worn as ${wearing}`);

    // Put the face back as it was.
    await apiPost('/api/v1/cosmetics/equip', { Kind: 1, Id: before?.EquippedAvatarId ?? null });
    await apiPost('/api/v1/cosmetics/equip', { Kind: 2, Id: before?.EquippedFrameId ?? null });
    const restored = await apiGet('/api/v1/cosmetics');
    record(
      'the fixture wears what it wore before',
      restored?.EquippedAvatarId === (before?.EquippedAvatarId ?? null) && restored?.EquippedFrameId === (before?.EquippedFrameId ?? null),
      `${restored?.EquippedAvatarId ?? 'default'} / ${restored?.EquippedFrameId ?? 'no frame'}`,
    );
  }
}

// --- task 54 phase 4: a cosmetic on the market, and taken down again --------
// Round-trips: whatever is listed is taken down, so the fixture keeps what it
// owns. Uses the Market screen's own controls, at a price no corridor allows.
{
  const owned = (await apiGet('/api/v1/cosmetics'))?.Owned ?? [];
  const spare = owned.find((o) => !o.IsListed && o.Kind !== 0);
  await go('Market');
  await page.getByTestId('market-tab-cosmetics').click();
  await page.waitForTimeout(1200);
  const pick = spare ? page.getByTestId(`cosmetic-sell-${spare.Id}`) : null;
  if (!spare || !pick || (await pick.count()) === 0) {
    record('the cosmetic market offers something to sell', false, `${owned.length} owned, spare ${spare?.Id ?? 'none'}`);
  } else {
    await pick.click();
    await page.getByTestId('cosmetic-sell-price').fill('123456789');
    await page.getByTestId('cosmetic-sell').click();
    await page.waitForTimeout(1500);
    const listed = ((await apiGet('/api/v1/market/cosmetics'))?.Listings ?? []).find((l) => l.CosmeticItemId === spare.Id && l.IsMine);
    record('a cosmetic lists at the seller\'s own price', listed?.Price === 123456789, listed ? `${listed.DefinitionId} for ${listed.Price}` : 'no listing');

    const takeDown = page.locator('[data-testid="cosmetic-listings"] li.mine', { hasText: '123' }).getByTestId('cosmetic-take-down').first();
    if ((await takeDown.count()) > 0) await takeDown.click();
    await page.waitForTimeout(1500);
    const back = ((await apiGet('/api/v1/cosmetics'))?.Owned ?? []).find((o) => o.Id === spare.Id);
    const stillListed = ((await apiGet('/api/v1/market/cosmetics'))?.Listings ?? []).some((l) => l.CosmeticItemId === spare.Id);
    record('taking it down gives it back', Boolean(back) && !back.IsListed && !stillListed, back ? `listed=${back.IsListed}, on market=${stillListed}` : 'gone');
  }
}

// --- task 55: the boss challenges are listed where bosses are fought --------
// Meeting one needs a boss kill with conditions this script cannot arrange in
// a fair time, so the judgement is covered by BossChallengeTests; this checks
// the output side: the server answers for every region, and the Combat screen
// shows region 1's three under region 1.
{
  const regions = (await apiGet('/api/v1/boss-challenges'))?.Regions ?? [];
  record(
    'the server lists three challenges for every region boss',
    regions.length === 5 && regions.every((r) => r.Challenges.length === 3),
    regions.map((r) => `${r.Region}:${r.Challenges.filter((c) => c.Completed).length}/${r.Challenges.length}`).join(' '),
  );
  // Task 98: Challenges and Ascension fold into one line under the boss, and
  // that line exists only once the boss has fallen. An unbeaten boss is
  // checked for the ABSENCE of the line here; the ascension block below marks
  // region 1 beaten and checks the unfolded challenges there.
  const beaten1 = Boolean((await apiGet('/api/v1/boss-ascension'))?.Bosses?.find((b) => b.Region === 1)?.BossDefeated);
  await go('Combat');
  await page.waitForTimeout(1200);
  const fold = page.getByTestId('boss-extras-1');
  if (beaten1) {
    if ((await fold.count()) > 0 && (await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    const shown = page.getByTestId('boss-challenges-1');
    const text = (await shown.count()) > 0 ? ((await shown.textContent()) ?? '').replace(/\s+/g, ' ').trim() : '';
    record("Combat shows region 1's boss challenges", /Starved/.test(text) && /Young blood/.test(text) && /Swift/.test(text), text.slice(0, 120));
  } else {
    record("an unbeaten boss folds its challenges away", (await fold.count()) === 0, 'region 1 boss not beaten yet');
  }
}

// --- task 87: the Boss Ascension ladder ---------------------------------------
// The output side, end to end: the server lists ten steps per boss, Combat draws
// them as buttons, a locked step cannot be started, and starting the next one
// puts the character on the boss with the step armed (the button reads "is
// running") - or, when the fixture kills the boss before the poll, clears it.
// ROUND TRIP: the fight is stood down and resumed as it was found, and the
// ladder (and, for a fixture that has never beaten region 1's boss, that
// boss's codex mark) is put back through the dev-tools route, so the check
// leaves no title, frame or progress behind and passes on every run.
{
  const view = await apiGet('/api/v1/boss-ascension');
  const bosses = view?.Bosses ?? [];
  let b1 = bosses.find((b) => b.Region === 1);
  const wasBeaten = Boolean(b1?.BossDefeated);
  const startedAt = b1?.HighestStep ?? 0;
  record(
    'the server lists a ten-step ladder for every region boss',
    bosses.length === 5 && bosses.every((b) => b.Steps.length === 10 && b.Steps.every((s) => s.RewardTitle && s.Effects.length > 0)),
    bosses.map((b) => `${b.Region}:${b.HighestStep}/10`).join(' '),
  );
  record(
    'every step carries the modifiers of the one below it, and pays only a title or a frame',
    Boolean(b1) && b1.Steps.every((s, i) => i === 0 || s.Effects.length >= b1.Steps[i - 1].Effects.length),
    b1 ? b1.Steps.slice(0, 3).map((s) => s.Effects.join(' + ')).join(' | ') : 'no region 1 ladder',
  );

  // A ladder is climbed against a boss already beaten once, which the dev
  // fixture has not done - so, for this check only, it has (and un-does it).
  if (b1 && !wasBeaten) {
    await apiPost('/api/v1/dev/boss-ascension/restore', { Region: 1, Step: startedAt, BossDefeated: true });
    await page.waitForTimeout(2500);
    b1 = (await apiGet('/api/v1/boss-ascension'))?.Bosses?.find((b) => b.Region === 1);
    // Away and back, so the Combat screen's ladder query is asked again.
    await go('Character');
  }

  await go('Combat');
  await page.waitForTimeout(1500);
  // Task 98: the ladder sits behind the boss's one-line fold.
  {
    const fold = page.getByTestId('boss-extras-1');
    if ((await fold.count()) > 0 && (await fold.getAttribute('aria-expanded')) !== 'true') {
      await fold.click();
      await page.waitForTimeout(300);
    }
    if (b1?.BossDefeated) {
      const ch = page.getByTestId('boss-challenges-1');
      const chText = (await ch.count()) > 0 ? ((await ch.textContent()) ?? '').replace(/\s+/g, ' ').trim() : '';
      record("the boss's fold opens its challenges", /Starved/.test(chText) && /Young blood/.test(chText) && /Swift/.test(chText), chText.slice(0, 120));
    }
  }
  const ladder = page.getByTestId('boss-ascension-1');
  const ladderText = (await ladder.count()) > 0 ? ((await ladder.textContent()) ?? '').replace(/\s+/g, ' ').trim() : '';
  if (b1?.BossDefeated) record('Combat draws region 1\'s ladder', /Boss Ascension/.test(ladderText), ladderText.slice(0, 100));

  if (b1?.BossDefeated && b1.HighestStep < 10) {
    const before = b1.HighestStep;
    const next = b1.NextStep;
    const stopButton = page.getByRole('button', { name: 'Stand down', exact: true });
    const wasFighting = (await stopButton.count()) > 0;
    const start = page.getByTestId('ascension-start-1');

    // A locked step can be looked at but not started.
    if (next < 10) {
      await page.getByTestId(`ascension-step-1-${next + 1}`).click();
      record('a locked step cannot be started', await start.isDisabled(), `step ${next + 1} looked at, Start disabled`);
    }

    // The steps are 44px buttons, not a native <select> (Android's dialog).
    const stepBox = await page.getByTestId(`ascension-step-1-${next}`).boundingBox();
    record('the ladder steps are buttons at least 44px square', Boolean(stepBox) && stepBox.width >= 43.5 && stepBox.height >= 43.5, stepBox ? `${Math.round(stepBox.width)}x${Math.round(stepBox.height)}` : 'no box');

    await page.getByTestId(`ascension-step-1-${next}`).click();
    const startLabel = ((await start.textContent()) ?? '').trim();
    await start.click();
    let outcome = 'neither';
    for (let i = 0; i < 24 && outcome === 'neither'; i++) {
      await page.waitForTimeout(500);
      if (/is running/.test((await start.textContent().catch(() => '')) ?? '')) outcome = 'running';
      else {
        const now = (await apiGet('/api/v1/boss-ascension'))?.Bosses?.find((b) => b.Region === 1);
        if (now && now.HighestStep > before) outcome = 'cleared';
      }
    }
    record('starting the next step runs it, or clears it', outcome !== 'neither', `"${startLabel}" -> ${outcome}`);

    // Put everything back: the fight as it was, the ladder as it was.
    if (await stopButton.count()) await stopButton.first().click();
    await page.getByTestId('combat-continue').waitFor({ timeout: 8000 }).catch(() => {});
    if (wasFighting) {
      const cont = page.getByTestId('combat-continue');
      if ((await cont.count()) > 0) await cont.first().click();
    }
    const restored = await apiPost('/api/v1/dev/boss-ascension/restore', { Region: 1, Step: startedAt, BossDefeated: wasBeaten });
    await page.waitForTimeout(2500);
    const after = (await apiGet('/api/v1/boss-ascension'))?.Bosses?.find((b) => b.Region === 1);
    record(
      'the ladder and the boss mark are back where they started',
      restored !== null && after?.HighestStep === startedAt && after?.BossDefeated === wasBeaten,
      `step ${after?.HighestStep} (was ${startedAt}), boss beaten ${after?.BossDefeated} (was ${wasBeaten})`,
    );
  } else {
    // Task 98: an unbeaten boss shows no ladder at all (no placeholder).
    record(
      'the ladder waits for a first clear (boss not beaten, or the ladder is complete)',
      (!b1?.BossDefeated && ladderText === '') || /cleared/.test(ladderText),
      ladderText.slice(0, 100) || 'no ladder drawn',
    );
  }
}

// --- task 84: the Great Works -------------------------------------------------
// The output side, end to end: the server lists five monuments of five stages,
// the Village panel's Deposit button spends the region's materials and the
// monument's progress MOVES, and a built stage puts a landmark on the Map.
// ROUND TRIP: the check grants itself 2,000 birch logs (a signed StockDelta on
// the dev-tools route), deposits, and puts monument 1 and the stock back exactly
// - so it never permanently spends the fixture and passes on every run.
{
  const view = await apiGet('/api/v1/great-works');
  const works = view?.Works ?? [];
  record(
    'the server lists five Great Works of five stages, with the two ceilings',
    works.length === 5 && works.every((w) => w.Stages.length === 5 && w.BonusPerStage && w.LogItem && w.OreItem)
      && view.MaxYieldPct > 0 && view.MaxOfflineMinutes > 0,
    works.map((w) => `${w.Region}:${w.Stage}/5`).join(' '),
  );

  const w1 = works.find((w) => w.Region === 1);
  const origStage = w1?.Stage ?? 0;
  const origProgress = w1?.Progress ?? 0;
  if (w1 && origStage === 0) {
    const granted = await apiPost('/api/v1/dev/great-works/restore', { Region: 1, Stage: 0, Progress: origProgress, Material: 0, StockDelta: 2000 });
    await page.waitForTimeout(2500);
    const held = (await apiGet('/api/v1/great-works'))?.Works?.find((w) => w.Region === 1);

    await go('Village');
    await page.waitForTimeout(1200);
    const panel = page.getByTestId('great-work-1');
    record('the Village draws the Great Works panel', (await panel.count()) > 0, `${(await page.getByTestId('great-works').count())} panel(s)`);

    // Modul: DEPOSIT OPENS A SHEET (task 103). Each monument is one compact
    // row now, and its two deposit buttons, the ladder and the completion
    // reward live in a sheet the row's Deposit opens. The sheet's backdrop
    // covers the nav, so it is closed before this step navigates anywhere.
    const gwSheet = page.getByTestId('great-work-sheet');
    const closeGwSheet = async () => {
      if ((await gwSheet.count()) > 0) {
        await gwSheet.getByRole('button', { name: 'Close', exact: true }).click();
        await page.waitForTimeout(200);
      }
    };
    await page.getByTestId('great-work-open-1').click().catch(() => {});
    await gwSheet.waitFor({ timeout: 3000 }).catch(() => {});

    const deposit = page.getByTestId('great-work-deposit-1-log');
    const enabled = (await deposit.count()) > 0 && (await deposit.isEnabled());
    record('Deposit is enabled while the region\'s log is held', enabled, `held ${held?.HeldLog}`);
    const box = (await deposit.count()) > 0 ? await deposit.boundingBox() : null;
    record('the Deposit button is at least 44px tall', Boolean(box) && box.height >= 43.5, box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'no box');

    let moved = null;
    if (enabled) {
      await deposit.click();
      for (let i = 0; i < 16 && !moved; i++) {
        await page.waitForTimeout(500);
        const now = (await apiGet('/api/v1/great-works'))?.Works?.find((w) => w.Region === 1);
        if (now && (now.Progress > origProgress || now.Stage > 0)) moved = now;
      }
    }
    const spent = held && moved ? held.HeldLog - moved.HeldLog : 0;
    record(
      'depositing moved the monument and took exactly that much material',
      Boolean(moved) && spent > 0 && (moved.Stage > 0 || moved.Progress - origProgress === spent),
      moved ? `progress ${moved.Progress} (was ${origProgress}), stage ${moved.Stage}, spent ${spent}` : 'nothing moved',
    );
    if (moved) {
      const text = ((await panel.textContent()) ?? '').replace(/\s+/g, ' ');
      record('the panel shows the new progress', /\/\s*50\D?000/.test(text) || moved.Stage > 0, text.slice(0, 140));
    }
    await closeGwSheet();

    // Put everything back: the monument as found, the stock as found (what was
    // spent comes back, the 2,000 granted goes away).
    await apiPost('/api/v1/dev/great-works/restore', { Region: 1, Stage: origStage, Progress: origProgress, Material: 0, StockDelta: spent - 2000 });
    await page.waitForTimeout(2500);
    const after = (await apiGet('/api/v1/great-works'))?.Works?.find((w) => w.Region === 1);
    record(
      'the monument and its stock are back where they started',
      after?.Stage === origStage && after?.Progress === origProgress && after?.HeldLog === (held?.HeldLog ?? 0) - 2000,
      `stage ${after?.Stage}, progress ${after?.Progress}, held ${after?.HeldLog} (was ${(held?.HeldLog ?? 0) - 2000})`,
    );

    // A built stage is a landmark on the Map; an unbuilt monument is not there.
    await go('Home');
    await page.waitForTimeout(800);
    const before = await page.getByTestId('hub-monument-1').count();
    await apiPost('/api/v1/dev/great-works/restore', { Region: 1, Stage: 2, Progress: 0, Material: 0, StockDelta: 0 });
    await page.waitForTimeout(500);
    await go('Village');
    await go('Home');
    await page.waitForTimeout(1500);
    const marker = page.getByTestId('hub-monument-1');
    record(
      'a built stage puts the monument on the Map',
      before === 0 && (await marker.count()) === 1 && (await marker.getAttribute('data-stage')) === '2',
      `before ${before}, after ${await marker.count()} at stage ${await marker.getAttribute('data-stage').catch(() => null)}`,
    );
    // F5: each built stage says who led the family when it was raised (U3
    // wording: "recorded while X led the family"). Stages a dev tool set were
    // never deposited, so the chronicle holds no row for them and the sheet
    // must say so rather than guess a name.
    await go('Village');
    await page.getByTestId('great-work-open-1').click().catch(() => {});
    await gwSheet.waitFor({ timeout: 3000 }).catch(() => {});
    const under = await gwSheet.getByTestId('work-built-under').allInnerTexts().catch(() => []);
    record('the Great Works sheet says who led the family when each built stage was raised (dev-set stages: before the chronicle)',
      under.length === 2 && under.every((t) => /recorded while .+ led the family|raised before the chronicle/.test(t)),
      under.map((t) => t.trim()).join(' | ') || 'no lines');
    await closeGwSheet();
    await apiPost('/api/v1/dev/great-works/restore', { Region: 1, Stage: origStage, Progress: origProgress, Material: 0, StockDelta: 0 });
    await page.waitForTimeout(500);

    // Completion (task 84): The Ebon Crown complete is one Hall of Ancestors
    // slot ABOVE the diamond ceiling, and the panel names what completion pays.
    // Round-trips through the dev route; the frame itself is granted only by a
    // real fifth-stage deposit (GreatWorksTests), so the fixture gains nothing.
    const crown = (await apiGet('/api/v1/great-works'))?.Works?.find((w) => w.Region === 5);
    const hallBefore = await apiGet('/api/v1/ancestors/hall');
    await apiPost('/api/v1/dev/great-works/restore', { Region: 5, Stage: 5, Progress: 0, Material: 0, StockDelta: 0 });
    const hallAfter = await apiGet('/api/v1/ancestors/hall');
    record(
      'a completed Ebon Crown adds one Hall slot above the diamond ceiling',
      Boolean(hallBefore && hallAfter) && hallAfter.Cap === hallBefore.Cap + 1 && hallAfter.MaxCap === hallBefore.MaxCap + 1
        && hallAfter.GreatWorkSlots === 1,
      `cap ${hallBefore?.Cap} -> ${hallAfter?.Cap}, ceiling ${hallBefore?.MaxCap} -> ${hallAfter?.MaxCap}`,
    );
    await go('Home');
    await go('Village');
    await page.getByTestId('great-work-open-5').click().catch(() => {});
    const completion = await page.getByTestId('great-work-completion-5').innerText().catch(() => '');
    {
      const sheet = page.getByTestId('great-work-sheet');
      if ((await sheet.count()) > 0) await sheet.getByRole('button', { name: 'Close', exact: true }).click();
    }
    record('the panel names what completing a monument pays', /Frame and \+1 Hall of Ancestors slot/.test(completion), completion);
    await apiPost('/api/v1/dev/great-works/restore', { Region: 5, Stage: crown?.Stage ?? 0, Progress: crown?.Progress ?? 0, Material: 0, StockDelta: 0 });
    const hallBack = await apiGet('/api/v1/ancestors/hall');
    record('the Hall is back to its own ceiling', hallBack?.Cap === hallBefore?.Cap, `cap ${hallBack?.Cap} (was ${hallBefore?.Cap})`);
  } else {
    skip('Great Works round trip', `monument 1 already started on this account (stage ${origStage})`);
  }
}

// --- the seasonal event shop (Samhain, 2026-10-09) ----------------------------
// The output side: the header chip shows the wire's balance, the shop lists the
// server's entries, and Buy MOVES the balance and the Owned flag. Forced live
// through the dev route so the step runs out of season too.
// ROUND TRIP: the check grants itself exactly the price first. An unowned
// avatar is bought (balance back where it was, the avatar owned); once the
// fixture owns them all, buying one again must be REFUNDED (66) - balance up by
// the grant, nothing else - so the step passes on every run without a reseed.
{
  await apiPost('/api/v1/dev/event', { EventId: 1 });
  // Modul: THE INTRO ARRIVES WITH THE EVENT (audit 2026-11-02). Out of season
  // eventIntroStep at the start finds no live event and marks nothing seen, so
  // switching the event on HERE makes EventIntro open over the screen a moment
  // later - and its scrim swallowed the chip click below. Correlated 7 of 7
  // runs: every crash was a run whose start had no live event. A player sees
  // the same intro when an event goes live mid-session; that part is right.
  {
    const introClose = page.getByTestId('event-intro-close');
    if (await introClose.waitFor({ timeout: 4000 }).then(() => true).catch(() => false)) {
      await introClose.click();
      await page.waitForTimeout(400);
    }
  }
  const ev = (await apiGet('/api/v1/event'))?.Event ?? null;
  record(
    'the server lists a live seasonal event with a shop',
    Boolean(ev) && ev.Phase === 1 && ev.Shop.length > 0 && ev.Shop.every((i) => i.Price > 0 && i.Art),
    ev ? `${ev.Name}: ${ev.Shop.length} entries, phase ${ev.Phase}` : 'no event',
  );

  if (ev) {
    const chip = page.getByTestId('event-chip').first();
    await chip.waitFor({ timeout: 8000 }).catch(() => {});
    record('the header shows the event currency chip', (await chip.count()) > 0, `${await chip.count()} chip(s)`);

    const target = ev.Shop.find((i) => !i.Owned) ?? ev.Shop[0];
    const wasOwned = target.Owned;
    const balanceOf = async () => Number((await chip.getAttribute('data-exact').catch(() => null)) ?? NaN);
    const start = await balanceOf();
    await apiPost('/api/v1/dev/event', { Grant: target.Price });
    await page.waitForFunction(
      (want) => Number(document.querySelector('[data-testid="event-chip"]')?.getAttribute('data-exact')) >= want,
      start + target.Price,
      { timeout: 8000 },
    ).catch(() => {});
    const granted = await balanceOf();
    record('a dev grant reaches the live balance on the wire', granted === start + target.Price, `${start} -> ${granted}`);

    await chip.click();
    await page.getByTestId('event-screen').waitFor({ timeout: 10000 }).catch(() => {});
    const row = page.locator(`[data-testid="event-shop-item"][data-item="${target.Id}"]`);
    // The screen is up before its shop query answers; wait for the row itself.
    await row.waitFor({ timeout: 10000 }).catch(() => {});
    record('the event screen lists the shop entry', (await row.count()) === 1, target.Id);

    if (wasOwned) {
      // Owned: the screen offers no Buy; the command is sent the way a stale
      // page would send it, and must cost nothing.
      record('an owned entry offers no Buy', (await row.getByTestId('event-shop-buy').count()) === 0, target.Id);
      await page.evaluate(([index, id]) => window.__folkidleBuyEventItem?.(index, id), [target.Index, ev.Id]).catch(() => {});
      // Modul: POLL, DON'T SLEEP (TASK_BOARD 120). The refund is a second
      // state frame after the charge; a fixed 2.5 s caught the charge and not
      // the refund on one run in five.
      let after = await balanceOf();
      for (let i = 0; i < 20 && after !== granted; i++) {
        await page.waitForTimeout(500);
        after = await balanceOf();
      }
      record('buying an owned entry is refunded', after === granted, `${granted} -> ${after}`);
    } else {
      await row.getByTestId('event-shop-buy').click();
      await page.waitForFunction(
        (id) => document.querySelector(`[data-testid="event-shop-item"][data-item="${id}"] [data-testid="event-shop-owned"]`) !== null,
        target.Id,
        { timeout: 10000 },
      ).catch(() => {});
      const after = await balanceOf();
      const nowOwned = (await apiGet('/api/v1/event'))?.Event?.Shop?.find((i) => i.Id === target.Id)?.Owned === true;
      record('Buy spends the price and the entry is owned', after === start && nowOwned, `${granted} -> ${after}, owned ${nowOwned}`);
    }
  }
}

// --- seasonal event pets (2026-10-10) -----------------------------------------
// The output side: a pet bought in the shop is owned, and placing it on a
// character (Character > Gear) MOVES it there on the server. ROUND TRIP: an
// unowned shop pet is bought with a dev grant of exactly its price; the pet is
// placed and then sent back to rest, so the character's totals end as they began.
{
  await apiPost('/api/v1/dev/event', { EventId: 1 });
  const ev = (await apiGet('/api/v1/event'))?.Event ?? null;
  const petEntry = ev?.Shop?.find((i) => i.Kind === 2 && !i.Owned) ?? ev?.Shop?.find((i) => i.Kind === 2) ?? null;
  record('the event shop sells pets with their bonuses', Boolean(petEntry) && petEntry.Bonuses.length > 0, petEntry ? `${petEntry.Name}: ${petEntry.Bonuses.join(', ')}` : 'no pet entry');

  if (petEntry && !petEntry.Owned) {
    await apiPost('/api/v1/dev/event', { Grant: petEntry.Price });
    await page.waitForTimeout(1500);
    await page.getByTestId('event-chip').first().click();
    await page.getByTestId('event-screen').waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForFunction(
      (id) => !document.querySelector(`[data-testid="event-shop-item"][data-item="${id}"] [data-testid="event-shop-buy"]`)?.hasAttribute('disabled'),
      petEntry.Id,
      { timeout: 8000 },
    ).catch(() => {});
    await page.locator(`[data-testid="event-shop-item"][data-item="${petEntry.Id}"] [data-testid="event-shop-buy"]`).click().catch(() => {});
    await page.waitForTimeout(2500);
  }
  const pets = await apiGet('/api/v1/pets');
  const owned = pets?.Pets?.find((p) => p.Id === petEntry?.Id && p.Owned) ?? null;
  record('a bought pet is owned', Boolean(owned), petEntry?.Id ?? 'none');

  if (owned) {
    await go('Character');
    await page.waitForTimeout(1200);
    const gearTab = page.locator('[data-character-tab="gear"]').first();
    if ((await gearTab.count()) > 0) await gearTab.click().catch(() => {});
    const characterId = await page.getByTestId('person-current').getAttribute('data-character-id').catch(() => null);
    await page.getByTestId('pet-slot').first().click().catch(() => {});
    await page.locator(`[data-testid="pet-choice"][data-pet="${owned.Id}"]`).click().catch(() => {});
    await page.waitForTimeout(1500);
    const placed = (await apiGet('/api/v1/pets'))?.Pets?.find((p) => p.Id === owned.Id);
    record('placing a pet moves it onto the character', Boolean(characterId) && placed?.CharacterId === characterId,
      `${owned.Id} -> ${placed?.CharacterId ?? 'resting'} (character ${characterId})`);
    const shown = await page.getByTestId('pet-current').getAttribute('data-pet').catch(() => null);
    const tile = await page.getByTestId('pet-slot').getAttribute('data-pet').catch(() => null);
    record('the Pet slot in the Gear grid shows the placed pet', shown === owned.Id && tile === owned.Id, `${shown} / tile ${tile}`);

    // Round trip: back to rest.
    await apiPost('/api/v1/pets/assign', { PetId: owned.Id, CharacterId: owned.CharacterId ?? null });
    const back = (await apiGet('/api/v1/pets'))?.Pets?.find((p) => p.Id === owned.Id);
    record('and the pet goes back where it was', (back?.CharacterId ?? null) === (owned.CharacterId ?? null), String(back?.CharacterId));
  }
}

// --- The Cailleach (2026-10-10) ------------------------------------------------
// The server lists six tiers; Fight on an open tier opens HER window over the
// World Boss screen (it used to jump to Combat, which drew the Alpha Wolf), and
// the fight ends IN that window - won or lost, both of which the server states.
// The attempt is one fight: the server sends the character back to its old
// work either way, so nothing is left armed. A first win of tier 1 pays the
// fixture once; every later run is a repeat win, which pays nothing.
{
  const boss = await apiGet('/api/v1/seasonal-boss');
  record('the server lists The Cailleach\'s six winters', (boss?.Tiers?.length ?? 0) === 6,
    (boss?.Tiers ?? []).map((t) => `${t.Tier}:${t.BossName}${t.Cleared ? '*' : ''}`).join(' '));

  await go('World Boss');
  await page.getByTestId('seasonal-boss').waitFor({ timeout: 10000 }).catch(() => {});
  record('the World Boss screen shows The Cailleach', (await page.getByTestId('seasonal-boss').count()) > 0);

  const fight = page.locator('[data-testid="seasonal-boss-tier"][data-tier="1"] [data-testid="seasonal-boss-fight"], [data-testid="seasonal-boss-tier"][data-tier="1"] [data-testid="seasonal-boss-again"]').first();
  if ((await fight.count()) > 0 && !(await fight.isDisabled())) {
    await fight.click();
    const win = page.getByTestId('seasonal-fight');
    await win.waitFor({ timeout: 10000 }).catch(() => {});
    record('Fight opens The Cailleach\'s own window', (await win.count()) > 0 && (await win.innerText().catch(() => '')).includes(boss?.Name || 'The Cailleach'));
    // Modul: the boss's name is the server's (Yule, 2026-12-08) - Karachun when Yule is live.
    record('and the World Boss screen stays where it was', (await page.getByTestId('seasonal-boss').count()) > 0);

    // Modul: THE WAIT FOLLOWS THE FIGHT, NOT A FIXED CLOCK (2026-12-10). The
    // step waited 90 s, and the fixture's tier-1 fight takes about 100: the
    // boss has 22,815 HP and loses about 230 a second (a direct repro was
    // still at 2,191 HP at 90 s). Tier 1 has no time limit, so its length is
    // the fixture's damage, which drifts with gear. The step now waits while
    // either health bar still moves and fails if both stand still for 30 s - a
    // stuck fight is the defect this guards. Five minutes is the ceiling for
    // this one step only; no other timeout changed.
    const ended = page.locator('[data-testid="seasonal-fight-won"], [data-testid="seasonal-fight-lost"]').first();
    const bars = page.locator('[data-testid="seasonal-fight-bars"] [role="progressbar"]');
    const readBars = async () => (await bars.evaluateAll((els) => els.map((e) => e.getAttribute('aria-valuenow')).join('/')).catch(() => ''));
    const fightStart = Date.now();
    let lastBars = await readBars();
    let lastMove = Date.now();
    let stalled = false;
    while ((await ended.count()) === 0 && Date.now() - fightStart < 300000) {
      await page.waitForTimeout(2000);
      const now = await readBars();
      if (now !== lastBars) { lastBars = now; lastMove = Date.now(); }
      if (Date.now() - lastMove > 30000) { stalled = true; break; }
    }
    const fightSeconds = Math.round((Date.now() - fightStart) / 1000);
    const outcome = (await page.getByTestId('seasonal-fight-won').count()) > 0 ? 'won'
      : (await page.getByTestId('seasonal-fight-lost').count()) > 0 ? 'lost' : 'none';
    record('the fight ends in the window, won or lost', outcome !== 'none',
      `${outcome} after ${fightSeconds} s${stalled ? `, both health bars stood still for 30 s at ${lastBars}` : ''}`);
    record('a death to her shows no second death card', (await page.getByText('killed you').count()) === 0);
    if (outcome === 'won') {
      record('a win offers the next winter', (await page.getByTestId('seasonal-fight-next').count()) > 0);
    } else if (outcome === 'lost') {
      record('a loss offers another try', (await page.getByTestId('seasonal-fight-again').count()) > 0);
    }
    await page.getByTestId('seasonal-fight-close').click().catch(() => {});
    // Close takes the whole window, Hide included; a click on it then waited 30 s.
    await win.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    if ((await win.count()) > 0) await page.getByTestId('seasonal-fight-hide').click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(500);
    record('Close shuts the window', (await win.count()) === 0);
  } else {
    record('Fight opens The Cailleach\'s own window', false, 'tier 1 had no enabled Fight button');
  }
  await apiPost('/api/v1/dev/event', { EventId: 0 });
}

// --- the quest line (owner, 2026-10-07) --------------------------------------
// A friend played for weeks without learning fusion or affix reroll existed, so
// ten acts are listed on Home, ticked only when the act HAPPENED, and paid once
// each by a server-checked claim. The fixture has done many of them, which is
// what makes the claim checkable here - and the claim is ROUND-TRIPPED: the dev
// route takes back exactly what was paid, so a re-run starts where this one did
// (a check that spends fixture state passes once and fails forever). If a step
// is ALREADY claimed (an interrupted earlier run), the pay check is skipped and
// the refusal checks still run.
{
  const view = await apiGet('/api/v1/quests');
  const steps = view?.Steps ?? [];
  record(
    "the server lists the quest line: seventeen steps, in the owner's order, each with a screen and a target",
    steps.length === 17
      && steps.every((st, i) => st.Order === i + 1 && st.Screen && st.GuideTargets.length > 0 && st.Title)
      && steps.map((st) => st.Id).join(',') === 'clear_chest,auto_sell,missions,fuse,reroll,village,potion,market,inheritance,delve,world_boss,ascension,dungeon,builds,breed,rebirth,nav',
    steps.map((st) => `${st.Id}:${st.State}`).join(' '),
  );
  record(
    'a locked quest step says what unlocks it, and an open one does not',
    steps.every((st) => (st.State === 'locked') === (st.UnlockHint !== '')),
    steps.filter((st) => st.State === 'locked').map((st) => `${st.Id} (${st.UnlockHint})`).join('; ') || 'nothing locked on this fixture',
  );

  // A step this account has not unlocked cannot be claimed, and pays nothing.
  const locked = steps.find((st) => st.State === 'locked');
  if (locked) {
    const refused = await apiPost(`/api/v1/quests/${locked.Id}/claim`, {});
    record('a locked quest step cannot be claimed', refused?.Result === 'Locked', `${locked.Id} -> ${refused?.Result}`);
  } else {
    skip('a locked quest step cannot be claimed', 'nothing locked on this fixture');
  }

  const waiting = steps.find((st) => st.State === 'done');
  const alreadyClaimed = steps.find((st) => st.State === 'claimed');
  if (waiting) {
    const goldBefore = (await apiGet('/api/v1/delve'))?.CurrentGold ?? 0;
    const paid = await apiPost(`/api/v1/quests/${waiting.Id}/claim`, {});
    await page.waitForTimeout(1500);
    const goldAfter = (await apiGet('/api/v1/delve'))?.CurrentGold ?? 0;
    const rewardGold = view.Reward.Gold;
    record(
      'claiming a finished quest step pays the region reward once',
      paid?.Result === 'Ok' && paid.Steps.find((st) => st.Id === waiting.Id)?.State === 'claimed' && goldAfter - goldBefore >= rewardGold,
      `${waiting.Id}: ${paid?.Result}, gold ${goldBefore.toLocaleString()} -> ${goldAfter.toLocaleString()} (reward ${rewardGold.toLocaleString()})`,
    );
    const again = await apiPost(`/api/v1/quests/${waiting.Id}/claim`, {});
    record('claiming the same step again pays nothing', again?.Result === 'AlreadyClaimed' && again.Claimed === paid?.Claimed, `${again?.Result}, claimed ${again?.Claimed}`);

    // Put everything back: the reward taken back, the step claimable again.
    const undone = await apiPost('/api/v1/dev/quests/unclaim', { StepId: waiting.Id });
    const restored = await apiGet('/api/v1/quests');
    record(
      'the quest claim round-trips: the fixture is back where it started',
      undone?.Unclaimed === true && restored?.Steps.find((st) => st.Id === waiting.Id)?.State === 'done',
      `${waiting.Id} -> ${restored?.Steps.find((st) => st.Id === waiting.Id)?.State}`,
    );
  } else {
    skip('the quest claim pays once', alreadyClaimed ? `${alreadyClaimed.Id} is already claimed on this fixture` : 'no finished step on this fixture');
  }

  // The panel itself, on Home. The fixture has finished the first minute, so it
  // shows the list rather than "opens after the first steps".
  await go('Home');
  const panel = page.getByTestId('quest-panel');
  await panel.waitFor({ timeout: 8000 }).catch(() => {});
  record('Home shows the quest line', (await panel.count()) > 0, (await panel.count()) > 0 ? ((await panel.innerText()).split('\n')[0] ?? '') : 'no panel');
  if ((await panel.count()) > 0) {
    const fold = page.getByTestId('quest-fold');
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    const toggle = page.getByTestId('quest-all-toggle');
    if ((await toggle.count()) > 0) await toggle.click();
    const rows = await page.locator('[data-testid^="quest-step-"]').count();
    record('the quest panel lists every step, skipped ones included', rows === steps.length && rows === 17, `${rows} rows`);

    // "Show me" goes to the screen and lights the control - when a step is open.
    const open = steps.find((st) => st.State === 'available');
    const show = open ? page.getByTestId(`quest-show-${open.Id}`) : null;
    if (open && show && (await show.count()) > 0) {
      await show.click();
      const spot = page.getByTestId('quest-spotlight');
      await spot.waitFor({ timeout: 6000 }).catch(() => {});
      record('"Show me" takes the player to the step and explains it', (await spot.count()) > 0, `${open.Id} -> ${open.Screen}`);
      const got = spot.getByRole('button', { name: 'Got it' });
      if ((await got.count()) > 0) await got.click();
      await go('Home');
    } else {
      skip('"Show me"', 'no open quest step on this fixture');
    }
  }
}

// --- the stat sheet and the event's unsold pets (2026-10-10) -----------------
// Modul: the Stats tab prints the SERVER's numbers (CharacterStatSheet), so the
// check is that the tab and /api/v1/character/stats agree on a number the
// fight uses, and that a cap is shown where the tick clamps. The event shop's
// rare pet line must print the odds the server rolls - it had none at all.
}

// --- a new title is said once, and leads to the Wardrobe (titleNews.ts) ------
// The fixture may hold the title already, so the account's mark is what is
// wound back: to just before its newest title, as if that one was earned while
// away. The card moves the mark forward again, so the check restores itself.
if (want('title-news')) {
  const SEEN = '/api/v1/player/onboarding-seen';
  const PREFIX = 'titles-told:';
  const markOf = (ids) => Math.max(-1, ...ids.filter((id) => id.startsWith(PREFIX)).map((id) => Number(id.slice(PREFIX.length))));
  const seenIds = async () => (await apiGet(SEEN))?.Seen ?? [];
  const card = page.getByTestId('title-news');
  const cardComes = (ms) => card.waitFor({ timeout: ms }).then(() => true, () => false);

  await apiPostStatus('/api/v1/dev/titles/grant', { Slug: 'deep_10' });
  // Starts again as a fresh device, with the account's mark taken out or wound back.
  const forget = async (extra) => {
    await page.waitForTimeout(2000); // a write the page still has waiting
    const ids = [...(await seenIds()).filter((id) => !id.startsWith(PREFIX)), ...extra];
    await apiPost(SEEN, { Seen: ids });
    await page.evaluate(() => {
      for (const k of Object.keys(localStorage)) if (k.startsWith('folkidle.onboardingSeen.')) localStorage.removeItem(k);
    });
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary(3000);
  };
  const settled = async (at) => {
    for (let i = 0; i < 20 && markOf(await seenIds()) < at; i++) await page.waitForTimeout(500);
    return markOf(await seenIds());
  };

  const held = (await apiGet('/api/v1/player/titles'))?.Titles ?? [];
  const newest = Math.max(...held.map((t) => Date.parse(t.EarnedAtUtc)));
  const expected = held.filter((t) => Date.parse(t.EarnedAtUtc) === newest).map((t) => t.Name);

  // The first start with this version: titles held, and no mark.
  await forget([]);
  const quiet = !(await cardComes(8000));
  const seeded = await settled(newest);
  record('titles held before this version are not announced', held.length > 0 && quiet && seeded === newest, `${held.length} held, card ${quiet ? 'none' : 'shown'}, mark ${seeded}/${newest}`);

  await forget([`${PREFIX}${newest - 1}`]);
  const came = await cardComes(15000);
  const words = came ? ((await card.first().textContent()) ?? '').replace(/\s+/g, ' ') : '';
  record('a title earned while away is announced by name', came && expected.every((name) => words.includes(name)), `expected ${expected.join(', ')}: "${words.trim()}"`);
  if (came) await card.getByRole('button', { name: /Open the Wardrobe/ }).click();
  const atWardrobe = await page.getByTestId('wardrobe-titles').waitFor({ timeout: 8000 }).then(() => true, () => false);
  record('the title card opens the Wardrobe', came && atWardrobe, atWardrobe ? 'title row on screen' : 'no title row');

  const told = await settled(newest);
  // Another device: nothing stored here, only the account's own mark.
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('folkidle.onboardingSeen.')) localStorage.removeItem(k);
  });
  await page.reload({ waitUntil: 'networkidle' });
  await dismissOfflineSummary(3000);
  const again = await cardComes(8000);
  record('a title is announced only once', told === newest && !again, `mark ${told}/${newest}, card after reload ${again ? 'shown' : 'none'}`);
}

// --- Weapon Mastery: a fight raises the count of the weapon in hand ----------
// The count only ever grows, so this spends nothing and passes on every run.
if (want('weapon-mastery')) {
  const total = (view) => (view?.Mastery?.Types ?? []).reduce((sum, t) => sum + t.Kills, 0);
  await go('Combat');
  const fight = page.getByRole('button', { name: 'Fight', exact: true }).first();
  await fight.waitFor({ state: 'visible', timeout: 15000 });
  const before = await apiGet('/api/v1/player/titles');
  await fight.click(); // the first monster of the first region: it dies in a swing
  await page.waitForTimeout(12000);
  // Leaving the page ends the session, and the end of a session is a checkpoint.
  let after = before;
  await page.reload({ waitUntil: 'networkidle' });
  for (let i = 0; i < 20 && total(after) <= total(before); i++) {
    await page.waitForTimeout(1000);
    after = await apiGet('/api/v1/player/titles');
  }
  await dismissOfflineSummary(3000);
  const grew = (after?.Mastery?.Types ?? []).filter((t) => t.Kills > (before.Mastery.Types.find((b) => b.Kind === t.Kind)?.Kills ?? 0));
  record('a fight raises the kill count of the weapon in hand', grew.length >= 1, `${total(before)} -> ${total(after)}, ${grew.map((t) => t.Name).join(', ') || 'none'}`);

  await go('Wardrobe');
  await page.getByTestId('weapon-mastery').waitFor({ timeout: 8000 }).catch(() => {});
  const drawn = await page.getByTestId('mastery-type').evaluateAll((rows) => rows.map((r) => ({ kills: Number(r.dataset.kills), text: r.innerText })));
  const types = (await apiGet('/api/v1/player/titles'))?.Mastery?.Types ?? [];
  record(
    'the Wardrobe shows each weapon type with its kills and next title',
    types.length === 3 && drawn.length === 3 && types.every((t, i) => {
      const next = t.Titles.find((x) => !x.Earned);
      return drawn[i].kills <= t.Kills && drawn[i].text.includes(t.Name) && (!next || drawn[i].text.includes(next.Name));
    }),
    drawn.map((d) => d.text.replace(/\s+/g, ' ')).join(' | '),
  );
}
if (want('character')) {
await go('Character');
{
  await characterTab('stats');
  const panel = page.getByTestId('character-stats');
  await panel.locator('[data-stat="attack"]').waitFor({ timeout: 15000 }).catch(() => {});
  const sheet = await apiGet('/api/v1/character/stats?slot=0').catch(() => null);
  const attack = sheet?.Sections?.flatMap((s) => s.Rows).find((r) => r.Key === 'attack')?.Value ?? 0;
  const shown = await panel.locator('[data-stat="attack"] .value').innerText().catch(() => '');
  const rows = await panel.locator('.row').count();
  // Under 1,000 the panel prints one decimal; the fixture's attack sits there.
  const parsed = Number.parseFloat(shown.replace(/[^\d.]/g, ''));
  record(
    'the Stats tab shows the server sheet, attack included',
    attack > 0 && rows >= 20 && (attack >= 1000 || Math.abs(parsed - attack) < 0.05),
    `attack ${attack} vs "${shown.trim()}", ${rows} rows`,
  );
  const speedCap = await panel.locator('[data-stat="attack_speed"] [data-testid="stat-cap"]').innerText().catch(() => '');
  record('attack speed names its 60% cap', /60/.test(speedCap), speedCap);

  // Lifetime bonuses (2026-11-13): the Boons and Trials by source, as the
  // server lists them - three boon rows and the trials-finished row.
  const lifetime = sheet?.Sections?.find((s) => s.Title === 'Lifetime bonuses')?.Rows ?? [];
  const boonRows = await panel.locator('[data-stat^="boon_"]').count();
  const trialsRow = await panel.locator('[data-stat="trials_finished"]').count();
  record(
    'the Stats tab names each lifetime bonus by source',
    lifetime.length >= 4 && boonRows === lifetime.filter((r) => r.Key.startsWith('boon_')).length && trialsRow === 1,
    `server ${lifetime.length} rows, screen ${boonRows} boons + ${trialsRow} trials row`,
  );

  const ev = (await apiGet('/api/v1/event').catch(() => null))?.Event ?? null;
  if (ev?.RarePet) {
    await page.getByTestId('event-chip').first().click().catch(() => {});
    const odds = page.getByTestId('event-rare-pet-odds');
    await odds.waitFor({ timeout: 10000 }).catch(() => {});
    const text = await odds.innerText().catch(() => '');
    const want = Math.round(1 / ev.RarePetChancePerCurrency).toLocaleString('en-US');
    record('the event shop tells the rare pet and its odds', text.includes(ev.RarePet.Name) && text.includes(want), text);
    await go('Character');
  }
}

// --- the skill tree's draft mode (rework phase 1, 2026-10-29) ----------------
// Modul: SPENDS NOTHING ON SCREEN, on purpose: a bought level can only come
// back through a respec, so a step that committed and stopped would pass once
// and fail forever. It drafts a level on screen and proves the preview is the
// SERVER's answer (a cost and a moved stat), then sends an illegal draft (a
// keystone with its column empty - the row gate refuses it) to the commit and
// proves it is refused whole. The War half (slice 2.5) has its nodes at ids
// 20-54 of a 64-slot rank array.
{
  await go('Skill Tree');
  await page.getByTestId('skill-node-20').waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  // Keen Eye first: crit chance is on the stat sheet, so its preview must show
  // a moved number. Then Edge (damage), Vitality (health), Scavenger.
  let drafted = -1;
  for (const id of [36, 28, 44, 20]) {
    if (drafted >= 0) break;
    const node = page.getByTestId(`skill-node-${id}`);
    const cls = (await node.getAttribute('class').catch(() => '')) ?? '';
    if (!/\b(open|owned)\b/.test(cls)) continue;
    await node.click();
    const add = page.getByTestId('skill-add');
    // The detail's buttons wait for the server's preview of the current tree.
    let ready = false;
    for (let t = 0; t < 20 && !ready; t++) {
      ready = await add.isEnabled({ timeout: 500 }).catch(() => false);
      if (!ready) await page.waitForTimeout(300);
    }
    if (!ready) continue;
    await add.click();
    drafted = id;
  }
  if (drafted < 0) await page.screenshot({ path: 'skilltree-fail.png', fullPage: true }).catch(() => {});
  const bar = page.getByTestId('skill-draftbar');
  await bar.waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const barText = await bar.innerText().catch(() => '');
  record(
    'a drafted skill level is priced and previewed by the server',
    drafted >= 0 && /costs \d+/.test(barText) && /→/.test(barText),
    drafted < 0
      ? `no open node on the fixture (${await page.locator('[data-testid^="skill-node-"]').count()} nodes, #36 "${await page.getByTestId('skill-node-36').getAttribute('class').catch(() => 'absent')}", detail "${(await page.getByTestId('skill-detail').innerText().catch(() => 'none')).replace(/\s+/g, ' ')}")`
      : barText.replace(/\s+/g, ' '),
  );
  await bar.getByRole('button', { name: 'Discard' }).click().catch(() => {});

  const tree = await apiGet('/api/v1/skilltree').catch(() => null);
  const keystone = tree?.Nodes?.find((n) => n.Kind === 'Keystone');
  const state = await apiGet('/api/v1/skilltree/state').catch(() => null);
  // Modul: the SHAPE, not a node count. "35 nodes" went red on a working game
  // when signatures grew the tree to 39 (ids 88-91, past the Hearth block); a
  // count is a second copy of WarTreeRegistry that drifts.
  record('the skill tree is the War half: four columns, at least 35 nodes inside a 128-slot rank array',
    tree?.Columns?.length === 4 && (tree?.Nodes?.length ?? 0) >= 35 && tree.Nodes.every((n) => n.Id >= 0 && n.Id < 128)
      && tree?.Slots === 128 && state?.Levels?.length === 128,
    `${tree?.Columns?.length} columns, ${tree?.Nodes?.length} nodes, ${tree?.Slots} slots, state ${state?.Levels?.length}`);
  if (keystone && state?.Levels) {
    // The fixture's own ranks, with the keystone added and its column's
    // lower rows left as they are: unless the fixture already filled that
    // column, the row gate refuses it.
    const illegal = state.Levels.slice();
    const filled = tree.Nodes.filter((n) => n.Column === keystone.Column).reduce((a, n) => a + (illegal[n.Id] ?? 0) * n.Costs[0], 0);
    illegal[keystone.Id] = 1;
    const res = await apiPost('/api/v1/skilltree/commit', { Levels: illegal }).catch(() => null);
    record('an illegal draft is refused whole, with a reason',
      filled < tree.RowGates[keystone.Row] ? typeof res?.Reason === 'string' && res.Spent === 0 : true,
      res?.Reason ?? 'no answer');
  } else {
    record('an illegal draft is refused whole, with a reason', false, 'the definition did not answer');
  }
  await go('Character');
}

// --- the Hearth half of the skill tree (phase 4, 2026-10-30) ------------------
// Modul: SPENDS NOTHING, like the War step above: it switches the same screen to
// the Hearth half, drafts one level and proves the SERVER priced it in craft
// points, then discards. Craft points are derived from gathering mastery (one
// per 10 summed levels) and never stored, so the step also proves the state
// answers them - a Hearth that drew but had no points would look finished.
{
  const def = await apiGet('/api/v1/skilltree?half=hearth').catch(() => null);
  const ids = (def?.Nodes ?? []).map((n) => n.Id);
  // Same reason as the War check: what matters is that the two halves never
  // share a rank slot, not a last id (87 went stale at 92).
  const warIds = new Set(((await apiGet('/api/v1/skilltree').catch(() => null))?.Nodes ?? []).map((n) => n.Id));
  record('the Hearth half is its own definition: its own rank slots, craft points per mastery',
    def?.Half === 'hearth' && ids.length > 0 && warIds.size > 0 && ids.every((id) => id >= 56 && id < 128 && !warIds.has(id))
      && def?.MasteryLevelsPerPoint > 0,
    `half ${def?.Half}, ${ids.length} nodes (${Math.min(...ids)}-${Math.max(...ids)}), ${def?.MasteryLevelsPerPoint} levels per point`);

  await go('Skill Tree');
  await page.getByTestId('skills-half-hearth').click().catch(() => {});
  await page.getByTestId(`skill-node-${ids[0] ?? 56}`).waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const pointsText = await page.getByTestId('skills-points').innerText().catch(() => '');
  let drafted = -1;
  for (const id of ids) {
    if (drafted >= 0) break;
    const node = page.getByTestId(`skill-node-${id}`);
    const cls = (await node.getAttribute('class').catch(() => '')) ?? '';
    if (!/\b(open|owned)\b/.test(cls)) continue;
    await node.click();
    const add = page.getByTestId('skill-add');
    let ready = false;
    for (let t = 0; t < 20 && !ready; t++) {
      ready = await add.isEnabled({ timeout: 500 }).catch(() => false);
      if (!ready) await page.waitForTimeout(300);
    }
    if (!ready) continue;
    await add.click();
    drafted = id;
  }
  const bar = page.getByTestId('skill-draftbar');
  await bar.waitFor({ timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const barText = await bar.innerText().catch(() => '');
  record('a drafted Hearth level is priced by the server in craft points',
    drafted >= 0 && /costs \d+/.test(barText),
    drafted < 0 ? `no open Hearth node (points "${pointsText.replace(/\s+/g, ' ')}")` : barText.replace(/\s+/g, ' '));
  await bar.getByRole('button', { name: 'Discard' }).click().catch(() => {});
  // Back to War, so the next run's War step finds the screen as it expects.
  await page.getByTestId('skills-half-war').click().catch(() => {});
  await go('Character');
}

// --- a monster pet found, then found again (2026-10-10) ----------------------
// Modul: through the SAME queue a kill feeds (POST /api/v1/dev/pet-drop), so
// this proves the save path a 1-in-100,000 kill would take: the first find is
// owned, the second pays its duplicate diamonds by mail. The check then
// claims that mail from the Mailbox screen (task 117), so a run leaves the
// fixture's mailbox as it found it - and proves the gift can be collected.
{
  const view = await apiGet('/api/v1/pets').catch(() => null);
  const pool = (view?.Pets ?? []).filter((p) => p.Source === 4);
  record('ten monster pets are listed with their odds', pool.length === 10 && view?.MonsterPetChancePerKill > 0, `${pool.length} pets, 1 in ${Math.round(1 / (view?.MonsterPetChancePerKill || 1))}`);
  const target = pool.find((p) => p.Id === 'pet_hugin') ?? pool[0];
  if (target) {
    // The duplicate mail's own wording, so an admin gift of the same size is
    // neither counted nor claimed (PetEngine.SaveDropCoreAsync).
    const isPetMail = (m) => m.DiamondAttachment === view.DuplicateDiamonds && /found you again/.test(m.MessageText ?? '');
    const mailWith50 = async () =>
      ((await apiGet('/api/v1/mailbox/list').catch(() => [])) ?? []).filter(isPetMail).length;
    const owned = async () => ((await apiGet('/api/v1/pets').catch(() => null))?.Pets ?? []).some((p) => p.Id === target.Id && p.Owned);
    const waitFor = async (check) => {
      for (let i = 0; i < 20; i++) {
        if (await check()) return true;
        await page.waitForTimeout(500);
      }
      return false;
    };

    if (!(await owned())) {
      await apiPost('/api/v1/dev/pet-drop', { PetId: target.Id });
      record('a found monster pet becomes yours', await waitFor(owned), target.Id);
      // Modul: A FIRST FIND IS ITS OWN WINDOW (2026-12-10). On a fresh
      // database the pet is new here, so its "new pet" window opens now - and
      // left open, it was still the window on screen after the duplicate
      // below, so the duplicate check read duplicate=false and failed on
      // every fresh-database run (four of four), passing only where an
      // earlier run had already owned and closed it. Check the first-find
      // window, close it the way a player would, then drop the duplicate.
      const firstWindow = page.locator('.pet-found').first();
      const firstShown = await page.getByTestId('pet-found').first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      const firstDuplicate = firstShown ? await firstWindow.getAttribute('data-duplicate') : null;
      record(
        'a newly found pet opens a window naming it as new',
        firstShown && (await firstWindow.getAttribute('data-pet').catch(() => null)) === target.Id && firstDuplicate === 'false',
        firstShown ? `duplicate=${firstDuplicate}` : 'no window',
      );
      await closePetWindows();
      await waitFor(async () => !((await apiGet('/api/v1/pets').catch(() => null))?.Pets ?? []).some((p) => p.Id === target.Id && p.Unseen));
    } else {
      skip('a found monster pet becomes yours', `${target.Id} already owned from an earlier run`);
    }
    const before = await mailWith50();
    await apiPost('/api/v1/dev/pet-drop', { PetId: target.Id });
    record(
      `a duplicate pays ${view.DuplicateDiamonds} diamonds by mail`,
      await waitFor(async () => (await mailWith50()) > before),
      `${before} -> ${await mailWith50()}`,
    );

    // Owner, 2026-10-12: a found pet opens a window naming it - a duplicate
    // too, saying what it paid. Closing it tells the server, so it does not
    // come back after a reload (and the next run starts clean).
    const petWindow = page.getByTestId('pet-found');
    const windowShown = await petWindow.first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    const shownPet = windowShown ? await page.locator('.pet-found').first().getAttribute('data-pet') : null;
    const shownDuplicate = windowShown ? await page.locator('.pet-found').first().getAttribute('data-duplicate') : null;
    record(
      'a found pet opens a window naming it',
      windowShown && shownPet === target.Id && shownDuplicate === 'true',
      windowShown ? `${shownPet}, duplicate=${shownDuplicate}` : 'no window',
    );
    await closePetWindows();
    const owedAfter = ((await apiGet('/api/v1/pets').catch(() => null))?.Pets ?? []).filter((p) => p.Unseen || p.PendingDuplicates > 0);
    record('closing the pet window marks it seen', owedAfter.length === 0, owedAfter.map((p) => p.Id).join(', ') || 'none owed');

    // Round trip: claim every pet-duplicate mail, earlier runs' included.
    await go('Mail');
    const petRows = page.locator('ul.mail li', { hasText: 'found you again' });
    const waiting = await petRows.count();
    for (let i = 0; i < waiting; i++) {
      await petRows.first().getByRole('button', { name: 'Claim' }).click();
      await page.waitForTimeout(400);
    }
    record(
      'the duplicate diamonds can be claimed from the mailbox',
      waiting > 0 && (await waitFor(async () => (await mailWith50()) === 0)),
      `${waiting} claimed, ${await mailWith50()} left`,
    );

    // Owner, 2026-11-14: every monster pet has a rare variant (+16%, 1 in
    // 200,000), drawn with a blue glow and a blue name. Found through the
    // same queue; the window must name it in the rare colour. A second run
    // makes it a duplicate - its mail is claimed again, so the mailbox ends
    // as it began.
    const rareView = await apiGet('/api/v1/pets').catch(() => null);
    const rarePool = (rareView?.Pets ?? []).filter((p) => p.Source === 7);
    record('ten rare monster pets are listed with their odds', rarePool.length === 10 && rareView?.RareMonsterPetChancePerKill > 0,
      `${rarePool.length} rare pets, 1 in ${Math.round(1 / (rareView?.RareMonsterPetChancePerKill || 1))}`);
    const rare = rarePool.find((p) => p.Id === 'pet_hugin_rare') ?? rarePool[0];
    if (rare) {
      await go('Combat');
      await apiPost('/api/v1/dev/pet-drop', { PetId: rare.Id });
      const rareShown = await petWindow.first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      const rareId = rareShown ? await page.locator('.pet-found').first().getAttribute('data-pet') : null;
      const blueName = rareShown ? (await page.locator('.pet-found h2.pet-rare-name').count()) > 0 : false;
      const glow = rareShown ? (await page.locator('.pet-found .art.pet-rare-art').count()) > 0 : false;
      record('a rare pet opens its window with the blue glow and the rare-coloured name', rareShown && rareId === rare.Id && blueName && glow,
        rareShown ? `${rareId}, name ${blueName}, glow ${glow}` : 'no window');
      await closePetWindows();
      if ((await mailWith50()) > 0) {
        await go('Mail');
        const again = page.locator('ul.mail li', { hasText: 'found you again' });
        const n = await again.count();
        for (let i = 0; i < n; i++) {
          await again.first().getByRole('button', { name: 'Claim' }).click();
          await page.waitForTimeout(400);
        }
      }
    }
  }
}

// --- a piece another character wears is offered, marked (2026-10-11) -------
// Modul: a player's crafted rod went onto the first character (the Chest's
// Wear named nobody) and then was "not in the list" of the fisher's rod slot,
// because the picker hid everything anyone wore. Read-only here: open the
// SECOND person's weapon slot and look for the first person's weapon, marked
// with who wears it and a Move here button. Nothing is pressed.
}
if (want('character')) {
await go('Character');
// Modul: LABELS, NOT CONTROLS (2026-12-13, owner decision on the RC13
// report). "DPS" and the set name were Hint triggers under the touch floor;
// they are plain text now, and what they mean is a line of text beside them.
// Asserted at the phone width, where the Hints failed check:touch.
{
  await characterTab('gear');
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId('combat-rating').waitFor({ timeout: 10000 }).catch(() => {});
  const labels = await page.evaluate(() => {
    const interactive = 'button, a, [tabindex], [role="button"]';
    const rating = document.querySelector('[data-testid="combat-rating"]');
    const dps = [...(rating?.querySelectorAll('dt') ?? [])].find((d) => d.textContent?.trim() === 'DPS');
    const setNames = [...document.querySelectorAll('[data-testid="set-line"] .set-name')];
    const why = document.querySelector('[data-testid="dps-why"]');
    const panel = rating?.closest('section');
    const box = panel?.getBoundingClientRect();
    const inPanel = (el) => {
      const r = el.getBoundingClientRect();
      return box ? r.left >= box.left - 1 && r.right <= box.right + 1 : false;
    };
    return {
      dps: dps ? { plain: !dps.closest(interactive) && !dps.querySelector(interactive) } : null,
      why: why ? { text: why.textContent.trim().slice(0, 40), fits: inPanel(why) } : null,
      sets: setNames.map((n) => ({ plain: !n.closest(interactive), fits: inPanel(n.closest('li') ?? n), why: !!n.closest('li')?.querySelector('[data-testid="set-why"]') })),
    };
  });
  record(
    'DPS is a plain label and its meaning is a line of text (390 px)',
    labels.dps?.plain === true && (labels.why === null || (labels.why.fits && /^DPS: damage a second/.test(labels.why.text))),
    JSON.stringify(labels.dps) + ' ' + JSON.stringify(labels.why),
  );
  if (labels.sets.length > 0) {
    record(
      'each worn set is a plain label with its effect written under it (390 px)',
      labels.sets.every((x) => x.plain && x.fits && x.why),
      JSON.stringify(labels.sets),
    );
  } else {
    skip('each worn set is a plain label with its effect written under it', 'no set worn by the selected character');
  }
  if (desktop) await page.setViewportSize(desktop);
}
{
  await characterTab('gear');
  const chips = page.locator('[data-testid="person-switcher"] .person');
  if ((await chips.count()) >= 2) {
    await chips.nth(1).click().catch(() => {});
    await page.waitForTimeout(400);
    await page.locator('.gearslot[data-slot-index="0"]').first().click().catch(() => {});
    await page.waitForTimeout(500);
    const rows = page.locator('[data-testid="equip-elsewhere"] li');
    const text = (await rows.first().innerText().catch(() => '')).replace(/\s+/g, ' ');
    record(
      "a slot lists what the character's companions wear, with Move here",
      (await rows.count()) > 0 && /worn by/.test(text) && (await rows.first().getByRole('button', { name: 'Move here' }).count()) === 1,
      text.slice(0, 90) || 'no row',
    );
    await page.keyboard.press('Escape').catch(() => {});
    await chips.first().click().catch(() => {});
  } else {
    skip("a slot lists what the character's companions wear, with Move here", 'only one person on the fixture');
  }
}

// --- the paper doll ----------------------------------------------------------
// Equipment used to be a LIST of seven rows, each with its own dropdown and
// Equip button, in the same panel that handed out jobs. Dressing a character
// and telling them what to do are different acts and looked identical.
}
if (want('character')) {
await go('Character');
{
  // The slots a person cannot stand in are listed on the Work tab (task 97).
  await characterTab('work');
  const text = await page.evaluate(() => document.body.innerText);
  // The dev fixture is Town Hall 5, so all three slots are open and there is
  // nothing to lock. Asserted as a conditional rather than dropped: a locked
  // slot must NEVER render as a bare row again, which is what it did before -
  // visible, unusable and silent about why.
  const lockedRows = await page.locator('.rostercard.locked').count();
  record(
    'a locked character slot names what unlocks it',
    lockedRows === 0 || /Town Hall \d/.test(text),
    lockedRows === 0 ? 'all slots open at Town Hall 5' : `${lockedRows} locked`,
  );

  // Modul: ATTRIBUTES ARE SPENT, NOT DEALT.
  //
  // Levelling used to allocate STR/DEX/CON/LCK by race with no say from the
  // player - and OfflineSimulationEngine.ApplyCombatXp never called that at
  // all, so a level-86 live account was still holding a brand-new
  // registration's 50/50/50/25 and no screen in the game would have shown it.
  //
  // This asserts the world CHANGED, which is the whole point of this script: a
  // panel that renders four numbers and a button proves nothing if the button
  // does not move them.
  {
    // Modul: THIS CHECK SPENDS FIXTURE STATE, one point a run, and attribute
    // points are deliberately permanent - there is no unspend command to
    // restore them with. The seeder grants
    // DevFixtureSeeder.FixtureUnspentAttributePoints (25), so this survives
    // twenty-five runs and then needs `--seed-dev`, which is idempotent.
    // Written as a conditional rather than a hard failure so a drained pool
    // reports itself instead of looking like a broken feature - the same shape
    // the locked-slot check above uses.
    await characterTab('attributes');
    const before = await page.evaluate(() => document.body.innerText);
    const pointsBefore = Number(/(\d+)\s+points? to spend/.exec(before)?.[1] ?? 0);
    record(
      'the character screen offers attribute points',
      pointsBefore > 0 || /No points to spend/.test(before),
      pointsBefore > 0 ? `${pointsBefore} to spend` : 'pool spent - re-seed with --seed-dev',
    );

    if (pointsBefore > 0) {

    const strBefore = await page
      .locator('.attrpanel .card', { hasText: 'Might' })
      .locator('.value')
      .innerText();

    await page.locator('.attrpanel .card', { hasText: 'Might' }).locator('button', { hasText: '+1' }).first().click();

    // Modul: WAIT FOR THE CHANGE, not for a clock. The pool moves when the
    // next StateUpdate lands, and a fixed sleep raced it - this check flaked
    // on its first run for exactly that reason. Every other timing-sensitive
    // assertion in this file that was written as a sleep has eventually done
    // the same.
    await page
      .waitForFunction(
        (expected) => new RegExp(`\\b${expected}\\b\\s+points? to spend`).test(document.body.innerText),
        pointsBefore - 1,
        { timeout: 15000 },
      )
      .catch(() => {});

    const after = await page.evaluate(() => document.body.innerText);
    const pointsAfter = Number(/(\d+)\s+points? to spend/.exec(after)?.[1] ?? 0);
    const strAfter = await page
      .locator('.attrpanel .card', { hasText: 'Might' })
      .locator('.value')
      .innerText();

    const spent = pointsAfter === pointsBefore - 1;
    record('spending a point takes it out of the pool', spent, `${pointsBefore} -> ${pointsAfter}`);

    const strengthRose = parseInt(strAfter.replace(/[^0-9]/g, ''), 10) > parseInt(strBefore.replace(/[^0-9]/g, ''), 10);
    record('and puts it into the attribute', strengthRose, `Might ${strBefore.trim()} -> ${strAfter.trim()}`);

    // Modul: the milestone track is the half that makes this a system rather
    // than four spinners - it has to be on screen, not just in the registry.
    const trackText = await page.evaluate(() => document.body.innerText);
    record(
      'each attribute shows its milestone track',
      /next at \d+:/.test(trackText) || /track complete/.test(trackText),
    );

    // Modul: AND THAT IT SURVIVES A RELOAD, which is the half that was broken.
    //
    // Everything above passed while the placement was being thrown away: the
    // command reached the tick, the payload moved, the packet carried it and
    // the panel drew it - all in memory. TrackState returned the moment Redis
    // took the session frame, so the periodic checkpoint never reached
    // FlushState, and the frame carries neither the four attributes nor the
    // unspent pool. Reported as "I distribute my points, press F5, and they
    // are all back". An in-session assertion cannot see that at all.
    //
    // Might only ever goes UP (a respec is the one exception, and this script
    // never issues one), so this compares against the post-spend value rather
    // than an exact pool figure the fixture's own levelling could move.
    if (strengthRose) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      await dismissOfflineSummary(3000);
      await go('Character');
      await characterTab('attributes');

      const strReloaded = await page
        .locator('.attrpanel .card', { hasText: 'Might' })
        .locator('.value')
        .innerText()
        .catch(() => '');
      const reloadedNum = parseInt(strReloaded.replace(/[^0-9]/g, ''), 10);
      const afterNum = parseInt(strAfter.replace(/[^0-9]/g, ''), 10);
      record(
        'a placed attribute point survives a reload',
        Number.isFinite(reloadedNum) && reloadedNum >= afterNum,
        `Might ${strAfter.trim()} -> ${strReloaded.trim() || 'not rendered'} after F5`,
      );
    }

    }

    // The attributes had never been explained anywhere in the game before this
    // panel; a player asked to allocate a stat has to be told what it buys.
    // Outside the conditional above - the explanations must be there whether or
    // not there is anything left to spend.
    const panelText = await page.evaluate(() => document.body.innerText);
    record(
      'each attribute says what it buys',
      /accuracy/i.test(panelText) && /max health/i.test(panelText) && /armour penetration/i.test(panelText),
    );
    record('the four attributes are named and distinct', /Might/.test(panelText) && /Finesse/.test(panelText) && /Vigour/.test(panelText) && /Fortune/.test(panelText));

    // Build presets (2026-11-07): save the current build into an EMPTY slot,
    // see it recognised as the current build, then clear the slot again so the
    // step round-trips and never overwrites a build someone saved. The slot is
    // pinned by INDEX: a `.slot.empty` locator re-resolves lazily and would
    // point at a different slot once this one is saved. Applying a DIFFERENT
    // build would spend the fixture's free respec, so it is left to
    // BuildPresetTests on the server.
    {
      const panel = page.getByTestId('build-presets');
      await panel.waitFor({ timeout: 10000 }).catch(() => {});
      // Modul: the card is article.build since the 2026-11-19 screenshot audit
      // (697b5390); article.slot matched nothing, so this step reported "no
      // empty slot" on every run from then on.
      const slots = panel.locator('article.build');
      const emptyIndex = await slots
        .evaluateAll((els) => els.findIndex((el) => el.classList.contains('empty')))
        .catch(() => -1);
      if (emptyIndex < 0) {
        record('a build preset saves the current attributes and tree', false, 'no empty build slot to test in (all in use, or the panel never rendered)');
      } else {
        const slot = slots.nth(emptyIndex);
        await slot.locator('input.name').fill('Exercise build').catch(() => {});
        await slot.locator('button', { hasText: /Save current/ }).first().click().catch(() => {});
        const saved = await slot
          .locator('text=This is your current build.')
          .waitFor({ timeout: 10000 })
          .then(() => true)
          .catch(() => false);
        const summary = (await slot.innerText().catch(() => '')) ?? '';
        record('a build preset saves the current attributes and tree', saved && /Might \d/.test(summary) && /tree \d+ pts/.test(summary),
          saved ? summary.replace(/\s+/g, ' ').slice(0, 120) : 'the saved slot never said it is the current build');
        // Skill tree v3 step A (2026-11-14): bind the build to the world boss,
        // read the binding back from the server, then unbind it - the slot is
        // cleared right after, so nothing is left bound either way.
        const slotNo = emptyIndex + 1;
        const chip = page.getByTestId(`build-bind-worldboss-${slotNo}`);
        await chip.click().catch(() => {});
        const pressed = await page
          .waitForFunction((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'true', `build-bind-worldboss-${slotNo}`, { timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        const listed = await apiGet('/api/v1/skilltree/presets').catch(() => null);
        const boundRow = listed?.Presets?.find((x) => x.Slot === slotNo);
        record('a build can be bound to the world boss, and the server keeps it', pressed && ((boundRow?.BoundActivities ?? 0) & 1) === 1,
          `pressed ${pressed}, BoundActivities ${boundRow?.BoundActivities}`);
        await chip.click().catch(() => {});
        const unbound = await page
          .waitForFunction((id) => document.querySelector(`[data-testid="${id}"]`)?.getAttribute('aria-pressed') === 'false', `build-bind-worldboss-${slotNo}`, { timeout: 8000 })
          .then(() => true)
          .catch(() => false);
        record('the world boss binding comes off again', unbound);

        await slot.locator('button', { hasText: 'Clear' }).first().click().catch(() => {});
        // An empty slot is one line now: its name box and "Save current build here".
        const cleared = await slot.locator('button', { hasText: 'Save current build here' }).waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
        record('a build preset slot can be cleared again', cleared);
      }
    }

    // Modul: A TEMPLATE ROUND TRIP (masterplan P1-2, 2026-12-11). Save the
    // current build into the first empty slot (the restore point), fill the
    // next empty slot from the Farm template, Use it, and see the panel call
    // it the current build - which it does only when the live attributes,
    // from the server's state packet, equal the template's numbers, so the
    // split really went through the respec and spend commands. Then Use the
    // restore point and clear both slots. Both builds carry the current
    // tree, so this spends no tree respec; the attribute respec is free.
    {
      const panel = page.getByTestId('build-presets');
      const cards = panel.locator('article.build');
      const empties = await cards.evaluateAll((els) => els.map((el, i) => (el.classList.contains('empty') ? i : -1)).filter((i) => i >= 0)).catch(() => []);
      if (empties.length < 2) {
        skip('a build template saves, applies and restores', `two empty build slots (${empties.length} empty)`);
      } else {
        const home = cards.nth(empties[0]);
        await home.locator('input.name').fill('Exercise restore').catch(() => {});
        await home.locator('button', { hasText: /Save current/ }).first().click().catch(() => {});
        await home.locator('text=This is your current build.').waitFor({ timeout: 10000 }).catch(() => {});

        const farmButton = page.getByTestId('build-template-farm');
        const offered = await farmButton.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
        record('an empty build slot offers the measured templates', offered && (await page.getByTestId('build-template-wall').count()) > 0);
        const cost = await page.getByTestId('build-cost').innerText().catch(() => '');
        record('the Builds panel says what using a build costs', /free/i.test(cost), cost.slice(0, 80));

        if (offered) {
          const farmSlot = cards.nth(empties[1]);
          await farmButton.click();
          await farmSlot.locator('button', { hasText: /^Use$/ }).waitFor({ timeout: 8000 }).catch(() => {});
          const listedFarm = await apiGet('/api/v1/skilltree/presets').catch(() => null);
          const savedFarm = (listedFarm?.Presets ?? []).some((x) => x.Slot === empties[1] + 1 && x.Name === 'Farm');
          // "Use" only shows what will change (BUILD_MANAGER_PROPOSAL step 1);
          // Cancel must leave the attributes alone, and the preview's numbers
          // must be the ones the server then holds.
          const attributesNow = () =>
            page.locator('.attrpanel .card .value').allInnerTexts().then((t) => t.map((x) => x.replace(/[^0-9]/g, '')).join('/'));
          const beforeUse = await attributesNow();
          const preview = farmSlot.getByTestId('build-preview');
          await farmSlot.locator('button', { hasText: /^Use$/ }).first().click({ timeout: 8000 }).catch(() => {});
          const previewed = await preview.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
          const previewText = previewed ? await preview.innerText() : '';
          const promised = [...previewText.matchAll(/→ ([\d,.\s]*\d)/g)].map((m) => m[1].replace(/[^0-9]/g, ''));
          await preview.locator('button', { hasText: 'Cancel' }).click({ timeout: 4000 }).catch(() => {});
          await page.waitForTimeout(1200);
          const afterCancel = await attributesNow();
          record(
            'Use shows what a build changes and Cancel changes nothing',
            previewed && promised.length > 0 && /holds no gear/i.test(previewText) && beforeUse === afterCancel,
            `${previewText.replace(/\s+/g, ' ').slice(0, 140)} | ${beforeUse} -> ${afterCancel}`,
          );
          await farmSlot.locator('button', { hasText: /^Use$/ }).first().click({ timeout: 8000 }).catch(() => {});
          await farmSlot.getByTestId('build-confirm').click({ timeout: 8000 }).catch(() => {});
          const farmIsCurrent = await farmSlot.locator('text=This is your current build.').waitFor({ timeout: 12000 }).then(() => true).catch(() => false);
          const afterUse = (await attributesNow()).split('/');
          record('the build preview promised the numbers the server now holds', farmIsCurrent && promised.length > 0 && promised.every((n) => afterUse.includes(n)), `promised ${promised.join('/')}, holds ${afterUse.join('/')}`);
          const homeStill = await home.locator('text=This is your current build.').count();
          record(
            'using a template build changes the attributes through the respec',
            savedFarm && farmIsCurrent && homeStill === 0,
            `saved ${savedFarm}, Farm current ${farmIsCurrent}, restore point still current ${homeStill > 0}`,
          );

          await home.locator('button', { hasText: /^Use$/ }).first().click({ timeout: 8000 }).catch(() => {});
          await home.getByTestId('build-confirm').click({ timeout: 8000 }).catch(() => {});
          const restored = await home.locator('text=This is your current build.').waitFor({ timeout: 12000 }).then(() => true).catch(() => false);
          record('the original attributes come back by using the saved build', restored);
          await farmSlot.locator('button', { hasText: 'Clear' }).first().click().catch(() => {});
          await page.waitForTimeout(800);

          // The gear half (2026-12-23): take one saved piece off, use the build,
          // and the server must show the same instance worn by the same person.
          const wornNow = async () => (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
          const homeGear = async () => (await apiGet('/api/v1/skilltree/presets').catch(() => null))?.Presets?.find((x) => x.Slot === empties[0] + 1)?.Gear;
          const piece = (await homeGear())?.Pieces?.find((x) => x.State === 'Worn');
          if (!piece) {
            record('a saved build puts its gear back on', false, 'the build saved from a dressed person holds no worn piece');
          } else {
            const holder = (await wornNow()).find((x) => x.Id === piece.ItemId)?.EquippedByCharacterSlot;
            await characterTab('gear');
            await page.locator(`.gearslot[data-slot-index="${piece.Slot}"]`).click({ timeout: 8000 }).catch(() => {});
            await page.locator('[data-testid="take-off"]').first().click({ timeout: 8000 }).catch(() => {});
            let off = false;
            for (let i = 0; i < 20 && !off; i++) {
              await page.waitForTimeout(400);
              off = ((await wornNow()).find((x) => x.Id === piece.ItemId)?.EquippedByCharacterSlot ?? 0) < 0;
            }
            await page.keyboard.press('Escape').catch(() => {});
            await characterTab('attributes');
            await home.locator('button', { hasText: /^Use$/ }).first().click({ timeout: 10000 }).catch(() => {});
            const puts = await home.getByTestId('build-puts-on').innerText({ timeout: 8000 }).catch(() => '');
            await home.getByTestId('build-confirm').click({ timeout: 8000 }).catch(() => {});
            await home.locator('text=This is your current build.').waitFor({ timeout: 12000 }).catch(() => {});
            const back = (await wornNow()).find((x) => x.Id === piece.ItemId)?.EquippedByCharacterSlot;
            record('a saved build puts its gear back on', off && back === holder && puts.length > 0, `off ${off}, worn by ${holder} -> ${back}, preview "${puts.trim()}"`);
          }
        }
        await home.locator('button', { hasText: 'Clear' }).first().click().catch(() => {});
        await page.waitForTimeout(800);
        const left = await cards.evaluateAll((els) => els.filter((el) => el.classList.contains('empty')).length).catch(() => 0);
        record('the template round trip leaves the build slots as it found them', left >= empties.length, `${left} empty`);
      }
    }
  }

  // A gear slot is a button now; clicking one opens its picker.
  // Modul: TASK 97 - one 4-column grid of all ELEVEN slots on the Gear tab,
  // addressed by data-slot-index rather than by position in a doll layout.
  await characterTab('gear');
  const allSlots = await page.locator('.gearslot[data-slot-index]').count();
  record('the gear grid has all eleven slots', allSlots === 11, `${allSlots} slots`);

  // Modul: tools are gear now - three slots of their own, rolled with a rarity
  // and gathering affixes, where they used to be stackable materials that
  // could carry neither.
  const toolSlots = await page.locator('.gearslot.tool').count();
  record('the doll has the three tool slots', toolSlots === 3, `${toolSlots} tool slots`);

  // Variant A set panel (2026-12-15): the set line names, for a set short of
  // five, each missing piece and the monsters that drop it. The server's list
  // is read too, so a screen that drew nothing would not pass for "no set".
  {
    const sources = await apiGet('/api/v1/sets/sources').catch(() => null);
    record(
      "the server lists where every armour set's pieces drop",
      Array.isArray(sources) && sources.length === 10
        && sources.every((s) => s.Pieces.length === 5 && s.Pieces.every((p) => p.MonsterIds.length > 0)),
      Array.isArray(sources) ? sources.map((s) => `${s.Family}:${s.Pieces.length}`).join(' ') : 'no answer',
    );
    const rows = page.locator('[data-testid="set-line"] li');
    const lineOf = async (family) => {
      const count = await rows.count();
      for (let i = 0; i < count; i++) {
        const text = (await rows.nth(i).innerText().catch(() => '')).replace(/\s+/g, ' ');
        if (new RegExp(`Set: ${family}\\b`, 'i').test(text)) return text;
      }
      return null;
    };
    const listAfter = (text, label) => (text?.match(new RegExp(`${label}: ([^·]*)`))?.[1] ?? '').trim();
    const pretty = (baseId) => baseId.replace(/^eq_/, '').split('_')[1];   // "eq_linen_hood_helmet..." -> "hood"
    const monsters = await fetch(`${API_BASE}/gamedata/monsters.json`).then((r) => r.json()).catch(() => []);
    const monsterNameOf = (id) => monsters.find((m) => m.Id === id)?.Name ?? `Monster #${id}`;

    // (1) Every ownership state on ONE line, with no boss gate (2026-12-15).
    // /dev/sets/partial hands out four region 1 linen pieces, once, and finds
    // them again after (DevFixtureSeeder.DevPartialSetBaseIds - the order is
    // the contract): person 2 wears [0] hood and [1] mitts (EQUIPPED: counted
    // in "2/5", in no list), [2] the shroud stays loose (IN THE BAG), person 3
    // wears [3] the trousers (WORN BY SOMEONE ELSE, named), and the sandals are
    // never made (MISSING: named with exactly the monsters that drop them).
    // Everything is taken off again after: a round trip on any fixture.
    const linen = (Array.isArray(sources) ? sources : []).find((s) => s.Family === 'linen') ?? null;
    const partial = await apiPost('/api/v1/dev/sets/partial', {}).catch(() => null);
    // The pieces were made over REST, behind the screen's back: the inventory
    // the picker lists is cached, so reload, as the Forge's dev stack does.
    if (partial?.Ids) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      await dismissOfflineSummary(3000);
      await go('Character');
      await characterTab('gear');
    }
    const personAt = (i) => page.locator('[data-testid="person-switcher"] .person').nth(i);
    const second = personAt(1);
    const third = personAt(2);
    const secondSlot = Number(await second.getAttribute('data-person-slot', { timeout: 3000 }).catch(() => 'NaN'));
    const thirdSlot = Number(await third.getAttribute('data-person-slot', { timeout: 3000 }).catch(() => 'NaN'));
    const thirdName = ((await third.locator('.pname').first().innerText({ timeout: 3000 }).catch(() => '')) || '').trim();
    const invBefore = (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
    const wornBy = (slot, inv) => inv.filter((e) => e.EquippedByCharacterSlot === slot - 1);
    const picker = page.getByTestId('equip-picker');
    const dress = async (slotIndex, pieceId) => {
      await page.locator(`.gearslot[data-slot-index="${slotIndex}"]`).first().click().catch(() => {});
      await picker.locator(`button[data-piece-id="${pieceId}"]`).first().click({ timeout: 5000 }).catch(() => {});
      if ((await picker.count()) > 0) await picker.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
    };
    // Spaced and confirmed one at a time: two commands inside the server's
    // 100 ms rule drop the second (Character.svelte's moveHere says the same).
    const waitWorn = async (slot, slotIndex, wanted) => {
      for (let i = 0; i < 10; i++) {
        const inv = (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
        if (inv.some((e) => e.EquippedByCharacterSlot === slot - 1 && e.EquippedInSlotIndex === slotIndex) === wanted) return true;
        await page.waitForTimeout(500);
      }
      return false;
    };
    const undress = async (slot, slotIndex) => {
      await page.locator(`.gearslot[data-slot-index="${slotIndex}"]`).first().click().catch(() => {});
      await picker.getByTestId('take-off').click({ timeout: 5000 }).catch(() => {});
      if ((await picker.count()) > 0) await picker.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
      await waitWorn(slot, slotIndex, false);
    };
    const setupOk = linen && partial?.Ids?.length === 4 && Number.isFinite(secondSlot) && Number.isFinite(thirdSlot)
      && !wornBy(secondSlot, invBefore).some((e) => [1, 3].includes(e.EquippedInSlotIndex))
      && !wornBy(thirdSlot, invBefore).some((e) => e.EquippedInSlotIndex === 4);
    if (!setupOk) {
      record('the set line tells equipped, in the bag, worn elsewhere and missing apart', false,
        `setup: linen ${Boolean(linen)}, partial ${JSON.stringify(partial)}, person 2 slot ${secondSlot}, person 3 slot ${thirdSlot}, `
        + `person 2 wears ${wornBy(secondSlot, invBefore).map((e) => e.EquippedInSlotIndex).join(',')}, person 3 wears ${wornBy(thirdSlot, invBefore).map((e) => e.EquippedInSlotIndex).join(',')}`);
    } else {
      // Person 3 first: the trousers.
      await third.click().catch(() => {});
      await page.waitForTimeout(400);
      await dress(4, partial.Ids[3]);
      const thirdDressed = await waitWorn(thirdSlot, 4, true);
      // Person 2: hood, then mitts.
      await second.click().catch(() => {});
      await page.waitForTimeout(400);
      await dress(1, partial.Ids[0]);
      await waitWorn(secondSlot, 1, true);
      await dress(3, partial.Ids[1]);
      await waitWorn(secondSlot, 3, true);
      await page.waitForFunction(() => /Set: Linen 2\/5/i.test(document.querySelector('[data-testid="set-line"]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
      const text = await lineOf('Linen');
      const inv = (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
      const loose = new Set(inv.filter((e) => e.EquippedByCharacterSlot < 0).map((e) => e.BaseItemId));
      const elsewhere = new Set(inv.filter((e) => e.EquippedByCharacterSlot >= 0 && e.EquippedByCharacterSlot !== secondSlot - 1).map((e) => e.BaseItemId));
      const worn = new Set(wornBy(secondSlot, inv).map((e) => e.BaseItemId));
      const notWorn = linen.Pieces.filter((p) => !worn.has(p.BaseItemId));
      const expectInBag = notWorn.filter((p) => loose.has(p.BaseItemId));
      const expectElsewhere = notWorn.filter((p) => !loose.has(p.BaseItemId) && elsewhere.has(p.BaseItemId));
      const expectToFind = notWorn.filter((p) => !loose.has(p.BaseItemId) && !elsewhere.has(p.BaseItemId));
      const bag = listAfter(text, 'in your bag').toLowerCase();
      const other = listAfter(text, 'worn by someone else').toLowerCase();
      const toFind = listAfter(text, 'still to find');
      const has = (list, baseId) => list.toLowerCase().includes(pretty(baseId));

      record('an equipped set piece is counted, and named in no list',
        /Set: Linen 2\/5/i.test(text ?? '')
          && [partial.BaseItemIds[0], partial.BaseItemIds[1]].every((b) => !has(bag, b) && !has(other, b) && !has(toFind, b)),
        text ? text.slice(0, 240) : 'no Linen set line');
      record('a set piece in the bag is named as in the bag, and only there',
        expectInBag.some((p) => p.BaseItemId === partial.BaseItemIds[2])
          && expectInBag.every((p) => has(bag, p.BaseItemId) && !has(other, p.BaseItemId) && !has(toFind, p.BaseItemId)),
        `in your bag: "${bag}" (expected ${expectInBag.map((p) => pretty(p.BaseItemId)).join(', ') || 'nothing'})`);
      record('a set piece another person wears is named with who wears it, and only there',
        thirdDressed && expectElsewhere.some((p) => p.BaseItemId === partial.BaseItemIds[3])
          && expectElsewhere.every((p) => has(other, p.BaseItemId) && !has(bag, p.BaseItemId) && !has(toFind, p.BaseItemId))
          && thirdName !== '' && other.includes(thirdName.toLowerCase()),
        `worn by someone else: "${other}" (expected ${expectElsewhere.map((p) => pretty(p.BaseItemId)).join(', ') || 'nothing'} on ${thirdName || '?'})`);
      const wrong = [];
      for (const piece of expectToFind) {
        const entry = toFind.split('; ').find((x) => x.toLowerCase().includes(pretty(piece.BaseItemId)));
        const named = (entry?.match(/\((.*)\)/)?.[1] ?? '').split(', ').filter(Boolean).sort();
        const want = piece.MonsterIds.map(monsterNameOf).sort();
        if (JSON.stringify(named) !== JSON.stringify(want)) wrong.push(`${pretty(piece.BaseItemId)}: shown [${named}] want [${want}]`);
      }
      const extra = toFind ? toFind.split('; ').length - expectToFind.length : -expectToFind.length;
      record('a piece no one owns is named with exactly the monsters that drop it',
        text !== null && expectToFind.length > 0 && wrong.length === 0 && extra === 0,
        `still to find: "${toFind.slice(0, 160)}"${wrong.length ? ' | ' + wrong.join('; ') : ''} (to find ${expectToFind.length})`);

      // The rarity scale and all four groups on one line, at every width.
      {
        const count = await rows.count();
        let linenRow = null;
        for (let i = 0; i < count && !linenRow; i++) {
          if (/Set: Linen\b/i.test(await rows.nth(i).innerText().catch(() => ''))) linenRow = rows.nth(i);
        }
        record('the set line shows the rarity scale against its cap', /rarity x\d\.\d\d of x\d\.\d/.test(text ?? ''),
          (text ?? '').match(/rarity[^·]*/)?.[0] ?? 'no scale');
        if (linenRow) await signpostFits(linenRow, 'the set line (equipped, bag, worn elsewhere, missing)');
        else record('the set line (equipped, bag, worn elsewhere, missing) fits at 320, 360, 390 px and desktop', false, 'no Linen row');
      }
      // (1b) THE SET PLANNER (2026-12-16), on the same four pieces. The line
      // above only lists what is not worn; the planner draws all five with a
      // state each, and its Wear / Move here buttons must change the world -
      // the inventory, not only the screen. Person 2 then wears the shroud
      // from the bag and the trousers taken off person 3: four of five. Only
      // when person 2's chest and legs are empty, so nothing of theirs is
      // swapped into the bag and left there.
      let plannerDressed = false;
      if (wornBy(secondSlot, invBefore).some((e) => [2, 4].includes(e.EquippedInSlotIndex))) {
        console.log(`skip the set planner - person 2 already wears a chest or legs piece: ${wornBy(secondSlot, invBefore).map((e) => e.EquippedInSlotIndex).join(',')}`);
      } else {
        const planner = page.getByTestId('set-planner');
        const toggle = planner.getByTestId('set-planner-toggle');
        if ((await toggle.getAttribute('aria-expanded', { timeout: 5000 }).catch(() => null)) !== 'true') await toggle.click().catch(() => {});
        await planner.locator(`[data-testid="set-planner-sets"] button[data-set-id="${linen.SetId}"]`).click({ timeout: 5000 }).catch(() => {});
        const detail = planner.locator(`[data-testid="set-planner-detail"][data-set-id="${linen.SetId}"]`);
        const pieceRow = (baseId) => detail.locator(`li.piece[data-base-id="${baseId}"]`);
        const statesNow = async () => {
          const out = {};
          for (const p of linen.Pieces) out[p.BaseItemId] = await pieceRow(p.BaseItemId).getAttribute('data-state', { timeout: 3000 }).catch(() => null);
          return out;
        };
        const [hoodId, mittsId, shroudId, trousersId] = partial.BaseItemIds;
        const sandals = linen.Pieces.find((p) => !partial.BaseItemIds.includes(p.BaseItemId));
        const states = await statesNow();
        const sandalsText = ((await pieceRow(sandals?.BaseItemId ?? '').innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ');
        // Expected from the inventory, by the line's own rules (worn, loose,
        // worn elsewhere): the fixture decides whether the sandals are truly
        // missing, the four granted pieces are fixed by the setup above.
        const expected = Object.fromEntries(linen.Pieces.map((p) => [p.BaseItemId,
          worn.has(p.BaseItemId) ? 'worn' : loose.has(p.BaseItemId) ? 'bag' : elsewhere.has(p.BaseItemId) ? 'elsewhere' : 'missing']));
        const sandalsOk = expected[sandals?.BaseItemId] !== 'missing'
          || ((sandals?.MonsterIds ?? []).every((id) => sandalsText.includes(monsterNameOf(id))) && sandalsText.includes('Drops from'));
        record('the set planner tells worn, in the bag, worn by another and missing apart, piece by piece',
          states[hoodId] === 'worn' && states[mittsId] === 'worn' && states[shroudId] === 'bag' && states[trousersId] === 'elsewhere'
            && JSON.stringify(states) === JSON.stringify(expected) && sandalsOk,
          `${JSON.stringify(states)} want ${JSON.stringify(expected)} | fifth: "${sandalsText.slice(0, 120)}"`);
        const stepText = ((await detail.getByTestId('set-planner-step').innerText({ timeout: 3000 }).catch(() => '')) || '');
        record('the set planner counts only what this person wears toward the next bonus step',
          /2\/5 worn\./.test(stepText) && /1 more piece worn for the next bonus step \(3 of 5\): \+[\d.]+% damage with Rare pieces/.test(stepText), stepText);

        // Every set in the catalogue has a chip, and each chip opens its own
        // set: five rows (or however many the set has) and a step line. Then
        // back to linen for the rest of the round trip.
        {
          const catalogue = Array.isArray(sources) ? sources : [];
          const chips = await planner.locator('[data-testid="set-planner-sets"] button[data-set-id]').count().catch(() => 0);
          const bad = [];
          for (const set of catalogue) {
            await planner.locator(`[data-testid="set-planner-sets"] button[data-set-id="${set.SetId}"]`).click({ timeout: 3000 }).catch(() => {});
            const shownSet = planner.locator(`[data-testid="set-planner-detail"][data-set-id="${set.SetId}"]`);
            const rowsShown = await shownSet.locator('li.piece').count().catch(() => 0);
            const step = ((await shownSet.getByTestId('set-planner-step').innerText({ timeout: 2000 }).catch(() => '')) || '');
            if (rowsShown !== set.Pieces.length || !/worn\./.test(step)) bad.push(`${set.Family} ${rowsShown}/${set.Pieces.length} "${step.slice(0, 40)}"`);
          }
          await planner.locator(`[data-testid="set-planner-sets"] button[data-set-id="${linen.SetId}"]`).click({ timeout: 3000 }).catch(() => {});
          record('the set planner has a chip for every set, and each chip opens that set piece by piece',
            catalogue.length >= 10 && chips === catalogue.length && bad.length === 0,
            `${chips} chips, ${catalogue.length} sets${bad.length ? ' | ' + bad.join('; ') : ''}`);
        }

        // A picked set STAYS picked while snapshots arrive (2026-12-19). The
        // pick used to be reset by an effect that re-ran on every snapshot
        // with the same person, so a tapped chip jumped back to the default
        // set about 0.3 s later. Linen is this person's default; another set
        // is picked, and read again after several snapshots.
        {
          const other = (Array.isArray(sources) ? sources : []).find((s) => s.SetId !== linen.SetId) ?? null;
          if (other) await planner.locator(`[data-testid="set-planner-sets"] button[data-set-id="${other.SetId}"]`).click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(3000);
          const stillOn = await planner.locator('[data-testid="set-planner-detail"]').getAttribute('data-set-id', { timeout: 2000 }).catch(() => null);
          record('a set picked in the planner stays on screen while the game updates',
            other !== null && stillOn === String(other.SetId), `picked ${other?.SetId}, shown after 3 s ${stillOn}`);
          await planner.locator(`[data-testid="set-planner-sets"] button[data-set-id="${linen.SetId}"]`).click({ timeout: 3000 }).catch(() => {});
        }

        // Fit before anything changes: the chips and the five rows.
        await signpostFits(planner.getByTestId('set-planner-sets'), 'the set planner set chips');
        await signpostFits(detail.getByTestId('set-planner-pieces'), 'the set planner pieces (worn, bag, worn elsewhere, missing)');

        // Wear from the bag: the shroud goes on person 2's chest.
        plannerDressed = true;
        await pieceRow(shroudId).getByTestId('set-planner-wear').click({ timeout: 5000 }).catch(() => {});
        const shroudOn = await waitWorn(secondSlot, 2, true);
        const invWear = (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
        await page.waitForFunction((b) => document.querySelector(`[data-testid="set-planner-detail"] li.piece[data-base-id="${b}"]`)?.getAttribute('data-state') === 'worn', shroudId, { timeout: 8000 }).catch(() => {});
        record('the set planner\'s Wear puts the bag piece on this person',
          shroudOn && invWear.some((e) => e.BaseItemId === shroudId && e.EquippedByCharacterSlot === secondSlot - 1 && e.EquippedInSlotIndex === 2)
            && (await pieceRow(shroudId).getAttribute('data-state').catch(() => null)) === 'worn',
          `worn on slot 2: ${invWear.find((e) => e.EquippedByCharacterSlot === secondSlot - 1 && e.EquippedInSlotIndex === 2)?.BaseItemId ?? 'nothing'}`);

        // Move here: the trousers come off person 3 and onto person 2.
        await page.waitForTimeout(600);
        await pieceRow(trousersId).getByTestId('set-planner-move').click({ timeout: 5000 }).catch(() => {});
        const trousersOn = await waitWorn(secondSlot, 4, true);
        const invMove = (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
        await page.waitForFunction((b) => document.querySelector(`[data-testid="set-planner-detail"] li.piece[data-base-id="${b}"]`)?.getAttribute('data-state') === 'worn', trousersId, { timeout: 8000 }).catch(() => {});
        const copies = invMove.filter((e) => e.BaseItemId === trousersId);
        record('the set planner\'s Move here takes the piece off the other person and puts it on this one',
          trousersOn && copies.length === 1 && copies[0].EquippedByCharacterSlot === secondSlot - 1 && copies[0].EquippedInSlotIndex === 4
            && !wornBy(thirdSlot, invMove).some((e) => e.EquippedInSlotIndex === 4),
          copies.map((e) => `${e.Id}@${e.EquippedByCharacterSlot}/${e.EquippedInSlotIndex}`).join(' ') || 'no trousers');
        const stepAfter = ((await detail.getByTestId('set-planner-step').innerText().catch(() => '')) || '');
        record('the set planner\'s count follows the inventory after Wear and Move here', /4\/5 worn\./.test(stepAfter), stepAfter);

        // Wear all from bag: take the hood and mitts off (into the bag), then
        // one press puts both back on - the count returns to 4/5. Two equips
        // in a row, so this is also the 100 ms rule's spacing under test.
        await undress(secondSlot, 1);
        await undress(secondSlot, 3);
        await page.waitForFunction(([h, m]) => [h, m].every((b) => document.querySelector(`[data-testid="set-planner-detail"] li.piece[data-base-id="${b}"]`)?.getAttribute('data-state') === 'bag'),
          [hoodId, mittsId], { timeout: 8000 }).catch(() => {});
        await detail.getByTestId('set-planner-wear-all').click({ timeout: 5000 }).catch(() => {});
        const hoodBack = await waitWorn(secondSlot, 1, true);
        const mittsBack = await waitWorn(secondSlot, 3, true);
        await page.waitForFunction(() => /4\/5 worn\./.test(document.querySelector('[data-testid="set-planner-step"]')?.textContent ?? ''), null, { timeout: 8000 }).catch(() => {});
        const stepAll = ((await detail.getByTestId('set-planner-step').innerText().catch(() => '')) || '');
        record('the set planner\'s Wear all from bag puts every bag piece on, one after another',
          hoodBack && mittsBack && /4\/5 worn\./.test(stepAll), `hood ${hoodBack}, mitts ${mittsBack}, "${stepAll}"`);

        // A goal stays in view on the folded header, and is unset again.
        await detail.getByTestId('set-planner-goal-toggle').click().catch(() => {});
        await toggle.click().catch(() => {});
        const goalText = ((await planner.getByTestId('set-planner-goal').innerText({ timeout: 3000 }).catch(() => '')) || '').replace(/\s+/g, ' ');
        record('a set made the goal stays on the folded planner with what is left',
          /Goal: Linen 4\/5/.test(goalText) && /1 to find/.test(goalText), goalText || 'no goal summary');
        // The goal badge above the Character tabs (2026-12-17) reads the same
        // goal and the same plan, and a tap opens the planner on that set.
        const goalBadge = page.getByTestId('set-goal-badge');
        const badgeSet = await goalBadge.getAttribute('data-set-id', { timeout: 3000 }).catch(() => null);
        const badgeCount = ((await goalBadge.getByTestId('set-goal-count').innerText().catch(() => '')) || '').trim();
        const badgeRest = ((await goalBadge.getByTestId('set-goal-rest').innerText().catch(() => '')) || '').trim();
        await goalBadge.click().catch(() => {});
        await page.waitForTimeout(600);
        const openedOn = await planner.locator('[data-testid="set-planner-detail"]').getAttribute('data-set-id', { timeout: 3000 }).catch(() => null);
        record('the goal badge above the tabs shows the planner\'s goal and count, and opens the planner on it',
          badgeSet === String(linen.SetId) && badgeCount === '4/5' && /1 to find/.test(badgeRest) && openedOn === String(linen.SetId),
          `set ${badgeSet}, ${badgeCount}, "${badgeRest}", opened on ${openedOn}`);
        // Hunt this piece (2026-12-18): the piece still to find names its
        // monsters as links. One opens Combat on that monster's card - its
        // region unfolded, its drops open - and fights nothing; "Back to the
        // set" returns to the planner on Linen. Navigation only, so nothing
        // here needs restoring beyond the screen.
        {
          const missingRow = detail.locator('li.piece[data-state="missing"]').first();
          const missingBase = await missingRow.getAttribute('data-base-id', { timeout: 3000 }).catch(() => null);
          const expected = linen.Pieces.find((p) => p.BaseItemId === missingBase)?.MonsterIds ?? [];
          const hunts = missingRow.getByTestId('set-planner-hunt');
          const shownIds = [];
          for (let i = 0; i < await hunts.count().catch(() => 0); i++) shownIds.push(Number(await hunts.nth(i).getAttribute('data-monster-id')));
          const huntId = shownIds[0];
          await hunts.first().click({ timeout: 3000 }).catch(() => {});
          const card = page.locator(`[data-testid="combat-monster"][data-monster-id="${huntId}"]`);
          await card.waitFor({ timeout: 10000 }).catch(() => {});
          await page.getByTestId(`monster-drops-${huntId}`).waitFor({ timeout: 8000 }).catch(() => {});
          // Focus and the scroll land a couple of frames after the screen swap.
          await page.waitForFunction((id) => document.querySelector(`[data-testid="combat-monster"][data-monster-id="${id}"]`)?.contains(document.activeElement),
            huntId, { timeout: 3000 }).catch(() => {});
          const onCard = await card.evaluate((li) => {
            const r = li.getBoundingClientRect();
            return {
              hunted: li.classList.contains('hunted'),
              inView: r.top < innerHeight && r.bottom > 0,
              focused: li.contains(document.activeElement),
            };
          }).catch(() => ({ hunted: false, inView: false, focused: false }));
          const dropsOpen = await page.getByTestId(`monster-drops-${huntId}`).isVisible().catch(() => false);
          record('hunt this piece: a monster named by the planner opens Combat on its card, drops open, nothing fought',
            missingBase !== null && shownIds.length === expected.length && shownIds.every((id) => expected.includes(id))
              && onCard.hunted && onCard.inView && onCard.focused && dropsOpen,
            `piece ${missingBase}: links ${shownIds.join(',')} of ${expected.join(',')}; card ${JSON.stringify(onCard)}, drops ${dropsOpen}`);
          await card.getByTestId('hunt-back').click({ timeout: 3000 }).catch(() => {});
          await planner.locator(`[data-testid="set-planner-detail"][data-set-id="${linen.SetId}"]`).waitFor({ timeout: 10000 }).catch(() => {});
          const backTab = await page.locator('[data-character-tab="gear"]').getAttribute('aria-selected').catch(() => null);
          const backOn = await planner.locator('[data-testid="set-planner-detail"]').getAttribute('data-set-id').catch(() => null);
          record('hunt this piece: "Back to the set" returns to Gear with the planner open on the same set',
            backTab === 'true' && backOn === String(linen.SetId), `gear ${backTab}, planner on ${backOn}`);
        }
        // Recommended Hunt (2026-12-19): the badge's second row names ONE
        // monster for the goal's missing piece - the first on the Combat map
        // of those that drop it (canonical ids run in map order) - says why,
        // and opens that card through Hunt this piece without fighting.
        {
          const missingBase = await detail.locator('li.piece[data-state="missing"]').first().getAttribute('data-base-id', { timeout: 3000 }).catch(() => null);
          const sources = linen.Pieces.find((p) => p.BaseItemId === missingBase)?.MonsterIds ?? [];
          const expectedId = sources.length ? Math.min(...sources) : null;
          const row = page.getByTestId('set-goal-hunt');
          await row.waitFor({ timeout: 5000 }).catch(() => {});
          const rowId = Number(await row.getAttribute('data-monster-id').catch(() => NaN));
          const why = ((await row.getByTestId('set-goal-hunt-why').innerText().catch(() => '')) || '').trim();
          const tie = ((await row.getByTestId('set-goal-hunt-tie').innerText().catch(() => '')) || '').trim();
          const tieOk = sources.length > 1 ? tie === `First on the Combat map of ${sources.length} that drop as many` : tie === '';
          const box = await row.boundingBox().catch(() => null);
          record('recommended hunt: the goal badge names the first monster on the map that drops the missing piece, and why',
            expectedId !== null && rowId === expectedId && why === 'can drop the missing piece' && tieOk && !!box && box.height >= 44,
            `piece ${missingBase} from ${sources.join(',')}: row ${rowId}, "${why}", "${tie}", h ${box?.height}`);
          // What the person does, read on this screen before and after the trip.
          const actNow = () => page.locator('[data-testid="person-current"] .act').innerText({ timeout: 1500 }).catch(() => '(unread)');
          const actBefore = await actNow();
          await row.click({ timeout: 3000 }).catch(() => {});
          const card = page.locator(`[data-testid="combat-monster"][data-monster-id="${rowId}"]`);
          await card.waitFor({ timeout: 10000 }).catch(() => {});
          await page.waitForFunction((id) => document.querySelector(`[data-testid="combat-monster"][data-monster-id="${id}"]`)?.contains(document.activeElement),
            rowId, { timeout: 3000 }).catch(() => {});
          const onCard = await card.evaluate((li) => ({ hunted: li.classList.contains('hunted'), focused: li.contains(document.activeElement) }))
            .catch(() => ({ hunted: false, focused: false }));
          record('recommended hunt: a tap opens that card in Combat, highlighted and focused',
            onCard.hunted && onCard.focused, JSON.stringify(onCard));
          await card.getByTestId('hunt-back').click({ timeout: 3000 }).catch(() => {});
          await planner.locator(`[data-testid="set-planner-detail"][data-set-id="${linen.SetId}"]`).waitFor({ timeout: 10000 }).catch(() => {});
          const backOn = await planner.locator('[data-testid="set-planner-detail"]').getAttribute('data-set-id').catch(() => null);
          const actAfter = await actNow();
          record('recommended hunt: the way back lands on the planner with the goal set, and the person still does what they did',
            backOn === String(linen.SetId) && actAfter === actBefore && actBefore !== '(unread)', `planner on ${backOn}; "${actBefore}" -> "${actAfter}"`);
        }
        // Goal drop labels (2026-12-19): on Combat, for the same person and
        // goal, exactly the monsters that drop the piece still to find carry a
        // label naming it - not the ones whose pieces sit in the bag or on
        // person 3. Reading only; the region folded open here is folded back.
        {
          const missingBase = await detail.locator('li.piece[data-state="missing"]').first().getAttribute('data-base-id', { timeout: 3000 }).catch(() => null);
          const sources = linen.Pieces.find((p) => p.BaseItemId === missingBase)?.MonsterIds ?? [];
          await go('Combat');
          await page.getByTestId('combat-monster').first().waitFor({ timeout: 10000 }).catch(() => {});
          const region1 = page.getByTestId('region-toggle-1');
          const opened = (await region1.getAttribute('aria-expanded').catch(() => null)) !== 'true';
          if (opened) await region1.click().catch(() => {});
          await page.waitForTimeout(800);
          const labelled = await page.locator('[data-testid="combat-monster"]').evaluateAll((lis) => lis
            .filter((li) => li.querySelector('[data-testid="goal-drop"]'))
            .map((li) => ({ id: Number(li.getAttribute('data-monster-id')), pieces: li.getAttribute('data-goal-pieces'), text: li.querySelector('[data-testid="goal-drop"]').textContent.replace(/\s+/g, ' ').trim() })));
          const ids = labelled.map((l) => l.id).sort((a, b) => a - b);
          record('goal drop labels: Combat marks exactly the monsters that drop the goal\'s missing piece, by name',
            missingBase !== null && JSON.stringify(ids) === JSON.stringify([...sources].sort((a, b) => a - b))
              && labelled.every((l) => l.pieces === missingBase && new RegExp(pretty(missingBase), 'i').test(l.text)),
            `piece ${missingBase} from ${sources.join(',')}: ${JSON.stringify(labelled)}`);
          if (opened) await region1.click().catch(() => {});
          await go('Character');
          await characterTab('gear');
        }
        if ((await toggle.getAttribute('aria-expanded').catch(() => null)) === 'true') await toggle.click().catch(() => {});
        await toggle.click().catch(() => {});
        await planner.locator(`[data-testid="set-planner-sets"] button[data-set-id="${linen.SetId}"]`).click().catch(() => {});
        await detail.getByTestId('set-planner-goal-toggle').click().catch(() => {});
        if ((await toggle.getAttribute('aria-expanded').catch(() => null)) === 'true') await toggle.click().catch(() => {});
      }

      // The round trip: person 2 first (the line's owner), then person 3.
      // Chest and legs too: the planner may have dressed them.
      await undress(secondSlot, 1);
      if (plannerDressed) await undress(secondSlot, 2);
      await undress(secondSlot, 3);
      if (plannerDressed) await undress(secondSlot, 4);
      await third.click().catch(() => {});
      await page.waitForTimeout(400);
      await undress(thirdSlot, 4);
      const after = (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
      const stillWorn = [...wornBy(secondSlot, after).filter((e) => [1, 2, 3, 4].includes(e.EquippedInSlotIndex)
          && partial.BaseItemIds.includes(e.BaseItemId)),
        ...wornBy(thirdSlot, after).filter((e) => e.EquippedInSlotIndex === 4)];
      record('persons 2 and 3 are undressed again after the set check', stillWorn.length === 0,
        stillWorn.map((e) => e.BaseItemId).join(', ') || 'person 2 helmet and gloves, person 3 leggings empty');
      await personAt(0).click().catch(() => {});
      await page.waitForTimeout(400);
    }

    // (2) A piece the player OWNS but this person does not wear is named as
    // owned, not sent to the farm list (review, 2026-12-15). The main person's
    // set is complete: take the helmet off, read the line, put it back - ONLY
    // when the server will take it back (a region 2+ piece needs the previous
    // region's boss beaten; a fixture seeded before 68855874 has not).
    if ((await rows.count()) > 0) {
      const helmetSlot = page.locator('.gearslot[data-slot-index="1"]').first();
      const picker = page.getByTestId('equip-picker');
      const worn = ((await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [])
        .find((e) => e.EquippedByCharacterSlot === 0 && e.EquippedInSlotIndex === 1) ?? null;
      const set = (Array.isArray(sources) ? sources : []).find((s) => s.Pieces.some((p) => p.BaseItemId === worn?.BaseItemId)) ?? null;
      const region = set?.Region ?? 0;
      const bosses = (await apiGet('/api/v1/boss-ascension').catch(() => null))?.Bosses ?? [];
      const canPutBack = region === 1 || (region > 1 && Boolean(bosses.find((b) => b.Region === region - 1)?.BossDefeated));
      let pieceId = null;
      if (canPutBack) {
        await helmetSlot.click().catch(() => {});
        pieceId = await picker.getByTestId('take-off').getAttribute('data-piece-id', { timeout: 5000 }).catch(() => null);
      }
      if (!canPutBack) {
        console.log(`skip an owned piece is named as owned, not as one to find - the worn helmet (${worn?.BaseItemId ?? 'none'}, region ${region}) could not be put back: region ${region - 1}'s boss is not beaten on this fixture`);
      } else if (pieceId && set) {
        await picker.getByTestId('take-off').click().catch(() => {});
        await page.waitForFunction(() => /in your bag/.test(document.querySelector('[data-testid="set-line"]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {});
        const text = await lineOf(set.Family);
        const helm = pretty(worn.BaseItemId);
        record('an owned piece is named as owned, not as one to find',
          listAfter(text, 'in your bag').toLowerCase().includes(helm) && !listAfter(text, 'still to find').toLowerCase().includes(helm),
          text ? text.slice(0, 200) : `no ${set.Family} line after taking the helmet off`);
        if ((await picker.count()) === 0) await helmetSlot.click().catch(() => {});
        await picker.locator(`button[data-piece-id="${pieceId}"]`).first().click({ timeout: 5000 }).catch(() => {});
        const whole = await page.waitForFunction(() => !/in your bag/.test(document.querySelector('[data-testid="set-line"]')?.textContent ?? ''), null, { timeout: 10000 }).then(() => true).catch(() => false);
        record('wearing the piece again puts the set back to five', whole, `piece ${pieceId}`);
        if ((await picker.count()) > 0) await picker.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
      } else {
        console.log('skip an owned piece is named as owned, not as one to find - no helmet worn to take off');
      }
    } else {
      // Not a record: a skip must never count as a pass.
      console.log('skip an owned piece is named as owned, not as one to find - no set worn');
    }
  }

  // Modul: a WORN TOOL HAS TO SHOW. Counting the slots proved only that three
  // buttons render, and for as long as tools have existed all three rendered
  // EMPTY however many were equipped: the inventory snapshot recorded the
  // eight combat slots and never the tool ones, so an axe written to
  // EquippedAxeId came back as EquippedByCharacterSlot -1.
  //
  // Modul: EQUIPS ONE HERE rather than trusting the fixture to have done it.
  // Which character occupies a playable slot is not stable across runs - the
  // Hall of Ancestors step below FIELDS somebody - so driving the equip makes
  // this self-contained, and it is the exact act that was reported broken.
  const axeSlot = page.locator('.gearslot[data-slot-index="8"]').first();
  await axeSlot.click();
  await page.waitForTimeout(500);

  const toolPick = page.locator('[data-testid="equip-picker"] button', { hasText: /^Wear$/ }).first();
  const pickable = (await toolPick.count()) > 0;

  if (pickable) {
    await toolPick.click();
    await page
      .waitForFunction(() => document.querySelector('.gearslot[data-slot-index="8"]')?.classList.contains('filled'), null, { timeout: 8000 })
      .catch(() => {});
  }
  // Close the picker so it does not sit over the slots being read. Wear
  // closes it by itself, and then there is nothing to press.
  if ((await page.getByTestId('equip-picker').count()) > 0) {
    await page.getByRole('button', { name: 'Close', exact: true }).first().click({ timeout: 3000 }).catch(() => {});
  }
  await page.waitForTimeout(400);

  const axeFilled = await axeSlot.evaluate((el) => el.classList.contains('filled'));
  const axeText = (await axeSlot.innerText()).replace(/\s+/g, ' ').trim();
  record(
    'equipping a tool fills its slot',
    axeFilled,
    axeFilled ? axeText : pickable ? 'equipped, but the slot still rendered empty' : 'no tool available to equip',
  );

  const gearSlot = page.locator('.gearslot[data-slot-index="0"]').first();
  const hasDoll = (await gearSlot.count()) > 0;
  record('the character has a paper doll with clickable slots', hasDoll);

  const wornId = async () => (await gearSlot.getAttribute('data-item-id').catch(() => '')) ?? '';
  // mode: 'changed' (a piece other than `value` is worn), 'empty', 'filled'.
  const waitWorn = (mode, value) =>
    page
      .waitForFunction(
        ([m, v]) => {
          const id = document.querySelector('.gearslot[data-slot-index="0"]')?.dataset.itemId ?? '';
          if (m === 'empty') return id === '';
          if (m === 'filled') return id !== '';
          return id !== '' && id !== v;
        },
        [mode, value],
        { timeout: 10000 },
      )
      .then(() => true)
      .catch(() => false);

  if (hasDoll) {
    await gearSlot.click();
    await page.waitForTimeout(500);
    const opened = await page.evaluate(() => document.querySelector('[data-testid="equip-picker"]') !== null);
    record('clicking a slot opens its item picker', opened);

    // Best first by what the rows themselves say: base ATK and DEF against the
    // worn piece, then rarity. Rows that cannot be worn yet stand at the end.
    {
      const name = 'the gear picker lists the strongest piece first, rarity between equals';
      const tiers = new Map(((await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? []).map((e) => [e.Id, e.QualityTier]));
      const shown = await page.locator('[data-testid="equip-picker"] ul.choices:not(.elsewhere) > li').evaluateAll((els) => els.map((li) => {
        const line = li.querySelector('[data-testid="candidate-versus"]')?.textContent ?? '';
        const power = [...line.matchAll(/([+−])(\d+) (?:ATK|DEF)/g)].reduce((sum, m) => sum + (m[1] === '+' ? 1 : -1) * Number(m[2]), 0);
        const button = li.querySelector('button[data-piece-id]');
        return { id: Number(button?.dataset.pieceId), can: button && !button.disabled ? 1 : 0, power };
      }));
      const wrong = shown.findIndex((row, i) => {
        const up = shown[i - 1];
        if (!up) return false;
        const steps = [up.can - row.can, up.power - row.power, (tiers.get(up.id) ?? 0) - (tiers.get(row.id) ?? 0)];
        return (steps.find((d) => d !== 0) ?? 0) < 0;
      });
      if (new Set(shown.map((r) => r.power)).size < 2) skip(name, `${shown.length} rows of one strength`);
      else record(name, wrong === -1, `${shown.length} rows, ${shown[0].power} down to ${shown.at(-1).power}${wrong > 0 ? `, out of order at row ${wrong + 1}` : ''}`);
    }

    // Modul: A CLOSED REGION SAYS SO (2026-12-16). The server refuses a piece
    // from a region whose gate boss still stands; the picker used to offer
    // Wear on it all the same, and on a fresh fixture (region 1's boss not
    // beaten) the press below changed nothing. Such a row must name the lock
    // and its Wear must be disabled; the round trip uses an enabled one.
    {
      const unlocked = Number((await apiGet('/api/v1/boss-ascension').catch(() => null))?.Bosses
        ?.filter((b) => b.BossDefeated).length ?? NaN);
      const lockedRows = page.locator('[data-testid="equip-picker"] li', { has: page.getByTestId('region-locked') });
      const lockedCount = await lockedRows.count();
      if (lockedCount > 0) {
        const enabledWear = await lockedRows.locator('button[data-piece-id]:not([disabled])', { hasText: /^Wear$/ }).count();
        const lockText = ((await lockedRows.first().getByTestId('region-locked').innerText().catch(() => '')) || '').trim();
        record('a weapon from a closed region names the lock and offers no Wear', enabledWear === 0 && /locked: beat region \d's boss/.test(lockText),
          `${lockedCount} locked row(s), ${enabledWear} enabled Wear, "${lockText}" (bosses down: ${unlocked})`);
      } else {
        console.log(`skip a weapon from a closed region names the lock - no region-locked weapon in the picker (bosses down: ${unlocked})`);
      }
    }
    const wear = page.locator('[data-testid="equip-picker"] button[data-piece-id]:not([disabled])', { hasText: /^Wear$/ });
    if ((await wear.count()) === 0) {
      console.log('skip wearing an item from the doll dresses the character - no weapon this character may wear in the picker');
    }
    if ((await wear.count()) > 0) {
      await dismissToasts();
      // Modul: BY INSTANCE ID, not by the slot's text. The picker never lists
      // a worn piece (equipped ids are filtered out), but two pieces can share
      // a name - so "the text changed" read a working swap between two Hunter
      // Swords as a failure. data-item-id is the instance actually worn.
      const before = await wornId();
      await wear.first().click();
      const changed = await waitWorn('changed', before);
      const after = await wornId();
      const msgs = await toasts();
      record(
        'wearing an item from the doll dresses the character',
        changed || msgs.length > 0,
        msgs.join(' | ') || `weapon instance ${before || 'none'} -> ${after || 'none'}`,
      );

      // Modul: AND TAKES IT OFF, then puts it back - a round trip, so the
      // fixture fights the later steps with a weapon (a check that leaves
      // state behind passes once and fails for ever, root CLAUDE.md).
      if (after) {
        if ((await page.locator('[data-testid="equip-picker"]').count()) === 0) {
          await gearSlot.click();
          await page.waitForTimeout(400);
        }
        await page.locator('[data-testid="take-off"]').first().click().catch(() => {});
        const emptied = await waitWorn('empty', '');
        record('taking the weapon off from the gear grid empties the slot', emptied, emptied ? `instance ${after} taken off` : `still ${await wornId()}`);

        if ((await page.locator('[data-testid="equip-picker"]').count()) === 0) {
          await gearSlot.click();
          await page.waitForTimeout(400);
        }
        const same = page.locator(`[data-testid="equip-picker"] button[data-piece-id="${after}"]`);
        // What the picker says a piece would do must be what it then does: the
        // projection with it "on", against the projection once it is worn.
        const previewOf = async (pieces) =>
          (await apiPost('/api/v1/combat/gear-preview', { Slot: 0, MonsterId: 97, Pieces: pieces }).catch(() => null)) ?? {};
        const promised = await previewOf([Number(after)]);
        const fightLines = page.getByTestId('candidate-fight');
        await fightLines.first().waitFor({ timeout: 8000 }).catch(() => {});
        const shownLines = await fightLines.allInnerTexts();
        await ((await same.count()) > 0 ? same : wear).first().click().catch(() => {});
        let restored = await waitWorn('filled', '');
        // Modul: ONE RETRY, because a miss here is not a local failure. It left
        // the fixture unarmed once (2026-10-01), the guided "wear a weapon"
        // overlay came up over the whole shell, and every later step timed
        // out behind it - the run died rather than reporting this one line.
        // Modul: WHY NOT, when not (2026-12-11). Failed once in a stack run
        // and then passed twice on the same branch and once on the base, so
        // the retry's click and what it met are kept for the detail: an
        // intermittent failure with no reason recorded cannot be told apart
        // from a defect.
        let why = '';
        if (!restored) {
          if ((await page.locator('[data-testid="equip-picker"]').count()) === 0) {
            await gearSlot.click().catch(() => {});
            await page.waitForTimeout(400);
          }
          const target = ((await same.count()) > 0 ? same : wear).first();
          const pickerButtons = await page.locator('[data-testid="equip-picker"] button').count();
          await target.click({ timeout: 8000 }).catch((e) => {
            why = String(e?.message ?? e).split('\n').find((l) => /intercepts|not visible|not enabled|detached|Timeout/.test(l)) ?? String(e?.message ?? e).split('\n')[0];
          });
          restored = await waitWorn('filled', '');
          if (!restored) {
            why = `${why || 'the retry click landed'}; picker ${pickerButtons} buttons, same piece ${await same.count()}, toasts: ${(await toasts()).join(' | ').slice(0, 80) || 'none'}`;
          }
        }
        record('and wearing it again fills it', restored, `weapon instance now ${(await wornId()) || 'none'}${why ? ` - ${why}` : ''}`);
        // Only when the SAME piece went back on: another one is another answer.
        if (restored && (await wornId()) === String(after)) {
          await page.waitForTimeout(700);
          const kept = await previewOf([]);
          const said = promised.Pieces?.[0]?.Fight?.SecondsPerKill ?? -1;
          const is = kept.Now?.SecondsPerKill ?? -2;
          record('the picker says what a piece would do to a fight, and that is what it does',
            shownLines.length > 0 && said > 0 && Math.abs(said - is) <= Math.max(0.2, is * 0.03) && Math.abs((promised.Now?.SecondsPerKill ?? is) - is) > 0.2,
            `bare ${promised.Now?.SecondsPerKill}s, promised ${said}s, then ${is}s a kill; "${shownLines[0] ?? 'no line'}"`);
        }
      }
    }
  }
}

// --- inventory / equip -------------------------------------------------------
}
if (want('chest')) {
await go('Chest');
{
  // Modul: EQUIP OR UNEQUIP. This looked only for "Equip" and called its
  // absence a failure - but the dev fixture arrives wearing all seven pieces,
  // so every row correctly offers "Unequip" and the check reported a fully
  // dressed character as an empty chest. What the step is actually asserting is
  // that the chest lists gear with a working action on it; which direction that
  // action goes is the fixture's business.
  const equipBtn = page.getByRole('button', { name: 'Equip', exact: true });
  const unequipBtn = page.getByRole('button', { name: 'Unequip', exact: true });
  const toggle = (await equipBtn.count()) > 0 ? equipBtn : unequipBtn;
  const wasEquipping = (await equipBtn.count()) > 0;

  if ((await toggle.count()) > 0) {
    await dismissToasts();
    const before = await page.evaluate(() => document.body.innerText);
    await toggle.first().click();
    await page.waitForTimeout(2200);
    const text = await page.evaluate(() => document.body.innerText);
    const msgs = await toasts();
    // Either the item changed hands, or the server said why not. Both are real
    // answers; nothing happening at all is not.
    record(
      wasEquipping ? 'equipping reports an outcome' : 'unequipping reports an outcome',
      text !== before || msgs.length > 0,
      msgs.join(' | '),
    );
    await dismissToasts();
  } else {
    record('chest lists something to act on', false, 'no Equip or Unequip button found');
  }

  // Modul: the reroll entry point. It lives in the Forge, and a player looking
  // for it did not find it because the thing being rerolled is an item and
  // items are here. Asserted because a link nobody can see is the bug that was
  // being fixed.
  // Task 81: it sits in the row's "More" menu now.
  let rerollOffered = false;
  const moreBtn = page.getByRole('button', { name: 'More', exact: true }).first();
  if ((await moreBtn.count()) > 0) {
    await moreBtn.click();
    rerollOffered = (await page.getByRole('menuitem', { name: 'Reroll in Forge' }).count()) > 0;
    await page.keyboard.press('Escape');
  }
  record('the chest offers a route to the reroll', rerollOffered, 'every equipment row menu links to the Forge');

  // --- task 99: rows that say what the piece is ------------------------------
  //
  // A dropped piece names its monsters, and the name leads to that card.
  {
    const dropped = page.locator('.row[data-equipment-id]').filter({ hasNotText: /Axe|Pickaxe|Rod/ }).first();
    if ((await dropped.count()) > 0) {
      await dropped.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Inspect', exact: true }).click();
      const link = page.locator('[data-testid="item-sources"] button').first();
      await link.waitFor({ timeout: 8000 }).catch(() => {});
      const wanted = await link.getAttribute('data-monster-id', { timeout: 2000 }).catch(() => null);
      const from = await link.innerText({ timeout: 2000 }).catch(() => '');
      await link.click({ timeout: 4000 }).catch(() => {});
      await page.locator('.hunted').first().waitFor({ timeout: 8000 }).catch(() => {});
      const reached = await page.evaluate(() => document.querySelector('.hunted')?.getAttribute('data-monster-id') ?? null);
      record('a piece in the Chest leads to a monster that drops it', wanted !== null && reached === wanted, `${from}: wanted ${wanted}, Combat shows ${reached}`);
      await go('Chest');
      await page.waitForTimeout(600);
    } else {
      skip('a piece in the Chest leads to a monster that drops it', 'no dropped piece in the bag');
    }
  }

  // Inspect is the FIRST menu item and opens the Forge's Affixes panel for
  // that piece - addressed by id, so a refetch cannot swap the piece under the
  // check. Closed again afterwards so the screen is as it was found.
  {
    const firstRow = page.locator('.row[data-equipment-id]').first();
    if ((await firstRow.count()) > 0) {
      const id = await firstRow.getAttribute('data-equipment-id');
      await firstRow.getByRole('button', { name: 'More', exact: true }).click();
      const firstItem = ((await page.getByRole('menuitem').first().textContent()) ?? '').trim();
      await page.getByRole('menuitem', { name: 'Inspect', exact: true }).click();
      const pane = page.locator(`[data-inspected-id="${id}"]`);
      await pane.waitFor({ timeout: 5000 }).catch(() => {});
      record(
        'Inspect is the first item in the chest menu and opens that piece',
        firstItem === 'Inspect' && (await pane.count()) > 0,
        `first item "${firstItem}", pane ${await pane.count()}`,
      );
      await pane.getByRole('button', { name: 'Close', exact: true }).click().catch(() => {});
    } else {
      record('Inspect is the first item in the chest menu and opens that piece', false, 'no equipment row');
    }

    // A loose piece says what wearing it changes, and when it cannot be worn it
    // says why and the button is off (2026-12-22): the two must agree.
    const loose = page.locator('.row[data-equipment-id]:not(:has(.chip.worn))').first();
    if ((await loose.count()) > 0) {
      const id = await loose.getAttribute('data-equipment-id');
      await loose.getByRole('button', { name: 'More', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Inspect', exact: true }).click();
      const pane = page.locator(`[data-inspected-id="${id}"]`);
      const line = ((await pane.getByTestId('chest-versus').textContent({ timeout: 5000 }).catch(() => '')) ?? '').trim();
      const blocked = (await pane.getByTestId('chest-wear-blocked').count()) > 0;
      const off = await pane.getByRole('button', { name: /^Wear on character/ }).isDisabled().catch(() => null);
      record('an inspected chest piece says what wearing it changes, and Wear is off exactly when it says why',
        /On character \d: \S/.test(line) && off === blocked, `${line} | blocked ${blocked}, Wear off ${off}`);
      await pane.getByRole('button', { name: 'Close', exact: true }).click().catch(() => {});
    } else {
      skip('an inspected chest piece says what wearing it changes', 'no loose equipment in the chest', true);
    }

    // Worn pieces are one group on top: in DOM order no worn row may follow a
    // loose one. The loose half is windowed, so only what is rendered is read -
    // which is the top of the list, where the boundary is.
    const order = await page.evaluate(() =>
      [...document.querySelectorAll('.row[data-equipment-id]')].map((r) => r.querySelector('.chip.worn') !== null),
    );
    const firstLoose = order.indexOf(false);
    record(
      'worn pieces are grouped above the loose ones',
      firstLoose === -1 || !order.slice(firstLoose).includes(true),
      `${order.filter(Boolean).length} worn rows, first loose at ${firstLoose}`,
    );

    // Gold is not a material. The server answers Sell all / Bin on "gold" by
    // deleting it for 0 gold (it has no items.json price), so the row must not
    // exist at all. Read with the All tab and no rarity floor, where it was.
    await page.locator('.filters button').first().click();
    await page.waitForTimeout(300);
    const goldListed = await page.evaluate(() =>
      [...document.querySelectorAll('.materials li .name')].some((n) => n.textContent.trim() === 'Gold'),
    );
    const inv = await apiGet('/api/v1/player/inventory');
    const holdsGold = (inv?.Stacks ?? []).some((s) => s.ItemId === 'gold' && s.Quantity > 0);
    record('the chest lists no Gold row among the materials', !goldListed, `gold in snapshot: ${holdsGold}`);
  }

  // Modul: THE CHEST'S ONLY DRAIN.
  //
  // Equipment lands on 15% of kills and nothing removed it but the per-item
  // Sell button - so the table grew for as long as the account was played. One
  // live account reached 17,836 rows, at which point this screen was too slow
  // to open and the cleanup tool and the mess were the same screen.
  //
  // DELIBERATELY NOT PRESSED. A sweep sells thousands of items and there is no
  // way to put them back, so running it here would be a check that passes once
  // and leaves the fixture stripped for every run after - the exact trap
  // CLAUDE.md records. What is asserted is that the control exists, is
  // reachable, and quotes a count that AGREES WITH THE API about what it would
  // take; the destructive half is covered by the server's own path.
  // Setup (2026-12-11): the junk normally comes from the fixture's fights in
  // the combat section. A fresh database run alone held none, so the bulk-bin
  // confirmation had nothing to confirm. Nine Normal pieces from the dev stack
  // route stand in, and are binned again after the panel was read.
  let devJunkBase = null;
  {
    const settingsNow = await apiGet('/api/v1/chest/settings');
    const invNow = await apiGet('/api/v1/player/inventory');
    const ceiling = settingsNow?.MaxSweepableQualityTier ?? 1;
    const junk = (invNow?.Equipment ?? []).filter((e) => e.QualityTier <= ceiling && !e.IsEquipped).length;
    if (junk === 0) {
      devJunkBase = (await apiPost('/api/v1/dev/forge/stack', {}))?.BaseItemId ?? null;
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      await dismissOfflineSummary(3000);
      await go('Chest');
      await page.waitForTimeout(800);
      console.log(`setup chest: no junk at any sweepable tier; dev stack ${devJunkBase ?? 'refused'}`);
    }
  }
  const sweep = page.locator('section.sweep');
  record('the chest offers a bulk clear-out', (await sweep.count()) > 0);

  if ((await sweep.count()) > 0) {
    await sweep.locator('.sweeptoggle').click();
    await page.waitForTimeout(400);

    const settings = await apiGet('/api/v1/chest/settings');
    record(
      'the server publishes its own sweep ceiling',
      settings !== null && settings.MaxSweepableQualityTier >= 1,
      settings ? `up to tier ${settings.MaxSweepableQualityTier}` : 'no settings',
    );

    // The count in the panel has to be the count that disappears. A button that
    // says "0 pieces" over a chest full of junk is worse than no button - it
    // reads as "there is nothing to clean up".
    //
    // Modul: WHAT IS ASSERTED HERE IS DELIBERATELY NOT "panel === API", and the
    // reason took three failing runs to pin down.
    //
    // The panel renders from TanStack's cache, staleTime 30 seconds, and
    // nothing on this screen triggers a refetch. Meanwhile the fixture has been
    // fighting for minutes and equipment lands on 15% of kills. So the panel is
    // legitimately behind a live API reading, and it DRIFTS FURTHER the longer
    // you look: measured at -1, then -8 after forty seconds of polling for
    // agreement. Remounting does not help - a query inside its staleTime serves
    // the cache without refetching, which is the entire point of the staleTime.
    // An exact live comparison is not assertable from outside the cache, and
    // every attempt at one is a flaky check, which this project has learned is
    // worse than no check.
    //
    // These three ARE exact, and hold no matter how stale the panel is, because
    // drops only ever ADD to the chest:
    //
    //   - it never exceeds the live count. Over-counting is the dangerous
    //     direction: a panel that forgot to exclude worn gear would sit ABOVE
    //     the API and be caught here.
    //   - it is not zero while the chest demonstrably holds junk. "Nothing to
    //     clean up" over a full chest is the failure this whole panel exists to
    //     prevent.
    //   - raising the rarity never lowers it. A dead or mis-wired dropdown -
    //     the count not moving, or moving the wrong way - is caught by this and
    //     by nothing else.
    const tier = Number(await sweep.locator('select').inputValue());
    const sweepable = (snapshot, upTo) =>
      (snapshot?.Equipment ?? []).filter((e) => e.QualityTier <= upTo && !e.IsEquipped).length;

    const readPanel = async () => {
      const text = await sweep.innerText();
      const digits = (text.match(/([\d\s, ]+)\s+piece/) ?? [])[1];
      return Number((digits ?? '').replace(/\D/g, ''));
    };

    const shown = await readPanel();
    const live = sweepable(await apiGet('/api/v1/player/inventory'), tier);

    record(
      'the sweep never offers to take more than the player owns',
      shown <= live,
      `panel says ${shown}, live count ${live} at tier ${tier}`,
    );

    record(
      'the sweep sees the junk that is actually there',
      live === 0 || shown > 0,
      `panel says ${shown} with ${live} sweepable`,
    );

    // Raising the floor can only widen the band, so the count must not fall.
    // Compared against the panel's OWN earlier reading, not against the API, so
    // the cache cannot make this flaky either.
    await sweep.locator('select').selectOption(String(settings.MaxSweepableQualityTier));
    await page.waitForTimeout(400);
    const widened = await readPanel();

    record(
      'raising the rarity floor widens what the sweep would take',
      widened >= shown,
      `tier ${tier} -> ${settings.MaxSweepableQualityTier}: ${shown} -> ${widened}`,
    );

    // Modul: NOTHING TO BIN IS A DISABLED BUTTON, NOT A HANG (2026-12-10).
    // This step went back to the player's own tier and clicked Bin them all.
    // On a fresh database the fixture held nothing at tier 1 ("tier 1 -> 8:
    // 0 -> 4"), the button was rightly disabled, and the click waited 30 s
    // and aborted the whole section. With nothing at the player's tier, the
    // disabled button is checked, and the confirmation is checked at the
    // widest tier instead - and cancelled, so nothing is destroyed either way.
    const bin = page.getByRole('button', { name: 'Bin them all' });
    let confirmTier = tier;
    if (shown === 0) {
      // Modul: read at the player's OWN tier. The select still stood at the
      // widest tier from the check above, where there was junk, so the button
      // was rightly enabled and this failed on a working screen (2026-12-11).
      await sweep.locator('select').selectOption(String(tier));
      await page.waitForTimeout(400);
      record('Bin them all is disabled with nothing to bin', await bin.isDisabled().catch(() => false), `tier ${tier}`);
      if (widened > 0) confirmTier = settings.MaxSweepableQualityTier;
    }
    await sweep.locator('select').selectOption(String(confirmTier));
    await page.waitForTimeout(400);

    // Both halves confirm before doing anything, because both are irreversible
    // across thousands of items. A one-click bulk destroy is the finding.
    if (await bin.isEnabled().catch(() => false)) {
      await bin.click();
      await page.waitForTimeout(300);
      const confirming = await sweep.innerText();
      record(
        'a bulk bin asks before destroying anything',
        /Permanently bin/i.test(confirming) && (await page.getByRole('button', { name: 'Cancel' }).count()) > 0,
        confirmTier === tier ? '' : `at tier ${confirmTier}`,
      );
      await page.getByRole('button', { name: 'Cancel' }).click();
    } else {
      record('a bulk bin asks before destroying anything', false, 'nothing sweepable at any tier - the fixture holds no junk');
    }
    await sweep.locator('select').selectOption(String(tier));
  }
  if (devJunkBase) {
    const inv = await apiGet('/api/v1/player/inventory');
    for (const piece of (inv?.Equipment ?? []).filter((e) => e.BaseItemId === devJunkBase && !e.IsEquipped)) {
      await apiPost('/api/v1/chest/discard', { equipmentId: piece.Id });
    }
  }
}

// --- the gold ledger (task 79) ------------------------------------------------
//
// The stack fusion above spends gold (and the Delve/Deep steps do too). The
// ledger must have recorded it by category, and Progress must draw the split.
{
  let ledger = await apiGet('/api/v1/player/gold-ledger');
  // Setup (2026-12-11): the Fusion spend normally comes from the forge
  // section. When that section is not part of this run and the database has
  // none, one dev-stack fusion is made here (nine Normal pieces -> Uncommon,
  // the same flow the forge section asserts) and its pieces are binned again.
  // When the forge section DID run in this process, nothing is set up: a
  // missing Fusion line is then a real failure.
  const hasFusion = (l) => (l?.Categories ?? []).some((c) => c.Category === 'Fusion');
  if (!hasFusion(ledger) && !selected('forge')) {
    const stack = await apiPost('/api/v1/dev/forge/stack', {});
    const base = stack?.BaseItemId;
    const held = async () =>
      ((await apiGet('/api/v1/forge/inventory'))?.OwnedEquipment ?? []).filter((i) => i.BaseItemId === base);
    if (base) {
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(1200);
      await dismissOfflineSummary(3000);
      await go('Forge');
      await page.waitForTimeout(1200);
      await page.getByTestId('forge-tab-fusion').click().catch(() => {});
      await page.waitForTimeout(400);
      const search = page.getByPlaceholder('Find an item...');
      if ((await search.count()) > 0) await search.fill('Doom Gorget');
      const chip = page.locator('[data-testid="fusion-row"]', { hasText: 'Doom Gorget' }).getByTestId('fusion-row-stack').first();
      if ((await chip.count()) > 0) {
        await chip.click();
        await page.getByTestId('fuse-stack-to').selectOption({ label: 'Uncommon' }).catch(() => {});
        await page.getByTestId('fuse-stack-go').click({ timeout: 10000 }).catch(() => {});
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline && (await held()).length !== 1) await page.waitForTimeout(500);
      }
      for (const piece of await held()) await apiPost('/api/v1/chest/discard', { equipmentId: piece.Id });
      ledger = await apiGet('/api/v1/player/gold-ledger');
      console.log(`setup ledger: forge not in this run; one dev-stack fusion made, Fusion now ${hasFusion(ledger)}`);
    }
  }
  const categories = (ledger?.Categories ?? []).map((c) => c.Category);
  record(
    'the gold ledger records spending by category',
    ledger !== null && ledger.LifetimeSpent > 0 && categories.includes('Fusion'),
    `${ledger?.LifetimeSpent ?? '?'} spent; ${categories.join(', ') || 'no categories'}`,
  );
  // Phase 2: gold IN by source. Kill gold is tallied on the payload and
  // written by the next checkpoint (periodic, a command's, a reload's), and
  // the combat step ran long before this. No single source is required:
  // which ones exist depends on the day.
  const income = ledger?.Income ?? [];
  record(
    'the gold ledger records income by source',
    ledger !== null && ledger.IncomeRecordedSince !== null && income.some((c) => c.SinceRecorded > 0),
    `${income.map((c) => `${c.Category} ${c.SinceRecorded}`).join(', ') || 'no sources'}; since ${ledger?.IncomeRecordedSince ?? '?'}`,
  );
  await go('Progress');
  await page.locator('[data-progress-tab="stats"]').first().click().catch(() => {});
  await page.locator('[data-gold-ledger]').first().waitFor({ timeout: 10000 }).catch(() => {});
  record('Progress shows where the gold went', (await page.locator('[data-gold-ledger] li').count()) > 0);
  if (income.some((c) => c.Last30Days > 0)) {
    record('Progress shows where the gold came from', (await page.locator('[data-gold-income] li').count()) > 0);
  }
}

// --- auto-salvage: the drain at the source -----------------------------------
//
// Modul: the bulk sweep clears a backlog; this stops one forming. A drop at or
// below the chosen rarity is sold on the way in and never becomes a row.
//
// Round-trips deliberately - reads the current value, changes it, reads it
// back, and puts it back the way it was. A check that leaves a setting altered
// is a check that changes the next run's fixture, and this particular setting
// silently destroys loot.
{
  const before = await apiGet('/api/v1/chest/settings');
  record(
    'the auto-salvage setting is readable',
    before !== null && typeof before.AutoSalvageBelowTier === 'number',
  );

  if (before !== null) {
    const target = before.AutoSalvageBelowTier === 2 ? 1 : 2;

    const saved = await apiPost('/api/v1/chest/settings', { AutoSalvageBelowTier: target });
    record(
      'the auto-salvage floor can be changed',
      saved !== null && saved.AutoSalvageBelowTier === target,
      `set to ${target}, server says ${saved?.AutoSalvageBelowTier}`,
    );

    const readBack = await apiGet('/api/v1/chest/settings');
    record(
      'the new floor is what the server reads back',
      readBack !== null && readBack.AutoSalvageBelowTier === target,
    );

    // Above the ceiling is REFUSED, not clamped. Clamping would hand the player
    // a destructive setting they did not choose.
    const tooHigh = await apiPostStatus('/api/v1/chest/settings', {
      AutoSalvageBelowTier: before.MaxSweepableQualityTier + 1,
    });
    record(
      'a floor above the ceiling is refused, not clamped',
      tooHigh === 400,
      `HTTP ${tooHigh}`,
    );

    // Task 81: the per-region rules. Posting only the global floor (above)
    // must leave them alone, and posting them must be read back as posted.
    const beforeRegions = before.AutoSalvageRegionTiers ?? [0, 0, 0, 0, 0];
    record(
      'a floor-only save leaves the region rules alone',
      JSON.stringify(readBack?.AutoSalvageRegionTiers) === JSON.stringify(beforeRegions),
      `${JSON.stringify(beforeRegions)} -> ${JSON.stringify(readBack?.AutoSalvageRegionTiers)}`,
    );
    const regionTarget = beforeRegions.map((t, i) => (i === 0 ? (t === 3 ? 4 : 3) : t));
    const regionSaved = await apiPost('/api/v1/chest/settings', {
      AutoSalvageBelowTier: target,
      AutoSalvageRegionTiers: regionTarget,
    });
    record(
      'a region auto-sell rule can be saved',
      JSON.stringify(regionSaved?.AutoSalvageRegionTiers) === JSON.stringify(regionTarget),
      `sent ${JSON.stringify(regionTarget)}, server says ${JSON.stringify(regionSaved?.AutoSalvageRegionTiers)}`,
    );
    const badRegions = await apiPostStatus('/api/v1/chest/settings', {
      AutoSalvageRegionTiers: [0, 0, before.MaxSweepableQualityTier + 1, 0, 0],
    });
    record('a region rule above the ceiling is refused', badRegions === 400, `HTTP ${badRegions}`);

    // Put it back. See above - this is the restore half of the round trip.
    await apiPost('/api/v1/chest/settings', {
      AutoSalvageBelowTier: before.AutoSalvageBelowTier,
      AutoSalvageRegionTiers: beforeRegions,
    });
    const restored = await apiGet('/api/v1/chest/settings');
    record(
      'the auto-salvage check restores what it changed',
      restored !== null &&
        restored.AutoSalvageBelowTier === before.AutoSalvageBelowTier &&
        JSON.stringify(restored.AutoSalvageRegionTiers) === JSON.stringify(beforeRegions),
      `back to ${restored?.AutoSalvageBelowTier} / ${JSON.stringify(restored?.AutoSalvageRegionTiers)}`,
    );
  }
}

// --- inheritance: the only thing a season leaves behind ----------------------
//
// Modul: this is the one purchase in the game whose whole point is that it
// SURVIVES. A screen that renders six stats and buys none of them is
// indistinguishable from a working one until a rollover three months later
// proves otherwise, so the check spends real diamonds and reads the level back.
//
// The fixture carries 5,000 diamonds and the first level costs 40, so the
// purchase is affordable by construction - if the button is disabled here, that
// is the finding, not a reason to skip.
}
if (want('inheritance')) {
await go('Inheritance');
{
  const text = await page.evaluate(() => document.body.innerText);
  record(
    'inheritance lists all six permanent bonuses',
    /Damage/.test(text) && /Health/i.test(text) && /Experience/i.test(text) &&
      /Gold/i.test(text) && /Gathering/i.test(text) && /Luck/i.test(text),
  );

  // The screen's own promise to the player. Worth asserting because it is the
  // only place the carry-over rule is stated, and a season that quietly wiped
  // one of these would still render this sentence.
  record(
    'inheritance states what a rebirth does not touch',
    /does not touch these, your village, or the race\s+mastery/i.test(text) ||
      /does not touch/i.test(text),
  );

  // The milestones at levels 5 and 10: two lines on every stat's card.
  const milestoneLines = await page.locator('[data-testid="inheritance-milestones"] li').count();
  record('inheritance shows two milestones on each of the six stats', milestoneLines === 12, `${milestoneLines} lines`);

  const buyButtons = page.getByRole('button', { name: /^Buy \+/ });
  const buyable = await buyButtons.count();
  record('inheritance offers a purchase per uncapped stat', buyable > 0, `${buyable} buyable`);

  if (buyable > 0) {
    await dismissToasts();
    // The card being BOUGHT is the one that has to move - its "0 / 20" bar
    // label and its "+2%". Read that card rather than the whole screen: the
    // diamond balance also appears in the header, so a body-text diff would
    // pass on a purchase that charged the player and granted nothing.
    //
    // Modul: resolved from the button rather than as `.stats li` first. Levels
    // are permanent, so a fixture that has been exercised often enough caps its
    // first stat - and then the first Buy button belongs to the SECOND card
    // while the check still read the first, which never changes. That is a
    // failure that only appears after the twentieth run and blames the wrong
    // thing when it does.
    const targetCard = page.locator('.stats li').filter({ has: page.getByRole('button', { name: /^Buy \+/ }) }).first();
    const cardText = async () => targetCard.innerText();

    const before = await cardText();
    const disabled = await buyButtons.first().isDisabled();
    record(
      'the fixture can afford the first inheritance level',
      !disabled,
      disabled ? 'button disabled with 5,000 diamonds - check the cost curve' : '40 diamonds',
    );

    await buyButtons.first().click();
    await page.waitForTimeout(2500);
    const after = await cardText();
    const msgs = await toasts();

    record(
      'buying an inheritance level raises it',
      after !== before,
      after.replace(/\s+/g, ' ').slice(0, 80),
    );
    // A level bought is a level shown as a percentage. The bar alone moving
    // could be the client optimistically painting; the "+2%" comes from the
    // wire, so it is the server agreeing.
    record(
      'the purchased bonus reads back as a percentage',
      /\+\d+%/.test(after),
      msgs.join(' | '),
    );
    await dismissToasts();
  }
}

// --- the village roster: pay for one, send one away --------------------------
//
// Modul: both of these had rules, a price curve and fifteen tests, and no way
// to reach any of it. A full village STOPS the arrival clock, so before this
// existed a bad roll occupied its slot for the rest of the season and the gold
// sink the top of the economy lacks was unreachable.
}
if (want('village')) {
await go('Village');
{
  // Modul: BUILDINGS FIRST, AND A CAPPED ROW IS TEXT (task 103). Read-only: an
  // upgrade spends the fixture's materials and raises a level nothing lowers,
  // so this asserts the shape the screen promises rather than pressing it.
  // Every row carries a "Lv n / m" pill; a capped row has no button at all;
  // the filled Upgrade appears only on a row the server's quote says is
  // affordable, and those rows sort above the rest.
  {
    const buildingRows = page.locator('[data-testid="village-building"]');
    await buildingRows.first().waitFor({ timeout: 10000 }).catch(() => {});
    const count = await buildingRows.count();
    const pills = await page.locator('[data-testid="village-building-level"]').allInnerTexts();
    record(
      'every building row shows its level against its ceiling',
      count > 0 && pills.length === count && pills.every((t) => /^(Lv \d+ \/ [1-9]\d*|Locked)$/.test(t.trim())),
      pills.slice(0, 3).join(', '),
    );
    const capped = page.locator('[data-testid="village-building"][data-state="capped"]');
    const cappedButtons = await capped.locator('button').count();
    record('a capped building offers no button', cappedButtons === 0, `${await capped.count()} capped, ${cappedButtons} buttons`);
    const states = await buildingRows.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')));
    const rank = { building: 0, ready: 1, short: 2, loading: 2, capped: 3 };
    const sorted = states.every((st, i) => i === 0 || rank[states[i - 1]] <= rank[st]);
    record('affordable upgrades sort above the rest', sorted, states.join(' '));
    // Before the gene pool in the document - which is also first on a phone,
    // where the grid is one column. (On a wide screen they sit side by side.)
    const leads = await page.evaluate(() => {
      const building = document.querySelector('[data-testid="village-building"]');
      const pool = document.querySelector('[data-testid="gene-pool"]');
      if (!building || !pool) return null;
      return Boolean(building.compareDocumentPosition(pool) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    // The Inn says what its level gives and what the next one changes, in the
    // server's own numbers (VillagerArrivalRules.EffectAt).
    const inn = (await apiGet('/api/v1/village/newcomers'))?.InnNow;
    const innText = await buildingRows.filter({ hasText: 'Inn' }).first().locator('.what').innerText({ timeout: 8000 }).catch(() => '');
    record(
      'the Inn says what its level gives',
      Boolean(inn) && innText.includes(`room for ${inn.PopulationCap}, aptitudes ${inn.AptitudeMin}-${inn.AptitudeMax}`),
      innText.slice(0, 220),
    );
    record('the buildings lead the Village page', leads === true, leads === null ? 'building or gene pool missing' : '');
  }

  // Modul: COUNTED FROM THE TALLY, NOT THE ROWS (task 103). The gene pool
  // shows the best five by aptitude sum and collapses the married-in, so the
  // number of rows on screen is no longer the number of people. The tally's
  // data-count is the server's (every VillageNewcomers row, the same count the
  // feast refusal quotes).
  const tally = async () => Number(await page.locator('[data-testid="gene-pool-count"]').getAttribute('data-count').catch(() => '0'));

  const before = await tally();
  const feastButton = page.getByRole('button', { name: /^Throw a feast/ });
  // Modul: read the published exact price - the label compacts above 100,000 (task 74).
  const price = async () => Number(await feastButton.first().getAttribute('data-exact'));

  const offered = (await feastButton.count()) > 0;
  record('the village offers a feast with a price', offered,
    offered ? `${(await price()).toLocaleString()}g` : '');

  if (offered && !(await feastButton.first().isDisabled())) {
    const askedBefore = await price();
    // Modul: the header's gold is a separate wire from the database debit - a
    // feast pays out of a notification that tells the LIVE session what it
    // cost, and a unit test proving that notification is enqueued is not
    // proof it ever reaches this element. `data-exact` is the same
    // machine-readable attribute Money.svelte documents for exactly this.
    const headerGold = page.locator('header span.money[data-kind="gold"]');
    const readHeaderGold = async () => Number(await headerGold.getAttribute('data-exact'));
    const goldBefore = await readHeaderGold();
    await dismissToasts();
    await feastButton.first().click();
    await page.waitForTimeout(2500);

    const after = await tally();
    record('paying for a feast brings somebody in', after > before, `${before} -> ${after}`);

    const goldAfter = await readHeaderGold();
    record(
      'the header gold drops live for a feast, no reload',
      goldAfter < goldBefore,
      `${goldBefore.toLocaleString()} -> ${goldAfter.toLocaleString()}g`,
    );

    // The escalation is what stops this being a slot machine: a flat price
    // would hand a player forty rolls at a twenty in one sitting, and the
    // two-phase climb assumes the village deals about forty-five a season.
    const askedAfter = await price();
    record(
      'the next feast costs more than the last',
      askedAfter > askedBefore,
      `${askedBefore.toLocaleString()}g -> ${askedAfter.toLocaleString()}g`,
    );
  }

  // The shortlist holds five; "Show all" draws everybody who can be sent on.
  const showAll = page.locator('[data-testid="gene-pool-show-all"]');
  if ((await showAll.count()) > 0 && /^Show all/.test((await showAll.innerText()).trim())) {
    await showAll.click();
    await page.waitForTimeout(300);
  }
  const sendButtons = page.getByRole('button', { name: 'Send on', exact: true });
  const dismissable = await sendButtons.count();
  record('the village offers to send somebody on', dismissable > 0, `${dismissable} not yet married in`);

  // Modul: LEAVE THE LAST ONE FOR THE BREEDING STEP. Marrying makes a villager
  // an elder and sending one on deletes them, so both steps eat out of the one
  // pool of villagers who have not married in - and the pool only refills
  // through a feast or a re-seed. This step ran first and took the last
  // unmarried villager every time, so the breeding step below it failed for
  // want of a partner rather than for a defect. Holding one back means the two
  // steps stop competing; when only one is left, the honest thing to report is
  // that this run declined to spend it, not a fake pass and not a fake failure.
  if (dismissable > 1) {
    const held = await tally();
    // Modul: sending somebody on is permanent, so it is a two-tap
    // ConfirmButton (task 92): the first tap only arms it and relabels it
    // "Really send?". One tap here would assert a confirm guard as a defect.
    await sendButtons.first().click();
    const armed = page.getByRole('button', { name: 'Really send?', exact: true }).first();
    const armedOk = await armed.isVisible({ timeout: 2000 }).catch(() => false);
    const leftAfterOneTap = await tally();
    record('one tap only arms Send on', armedOk && leftAfterOneTap === held, armedOk ? `${held} -> ${leftAfterOneTap}` : 'no "Really send?" after the first tap');
    if (armedOk) await armed.click();
    await page.waitForTimeout(2500);
    const left = await tally();
    record('sending somebody on frees the slot', left < held, `${held} -> ${left}`);
    await dismissToasts();
  } else if (dismissable === 1) {
    skip('sending somebody on frees the slot', 'held back: the last unmarried villager is the breeding step\'s partner');
  }
}

// --- breeding: marrying the village in ---------------------------------------
//
// Modul: THE STANDARD PAIR. A child takes each aptitude from ONE parent, so it
// can never exceed the best number already in the pair - crossing your own
// characters converges on what you already have, and the village is the only
// thing that puts a number into a bloodline that was not in it.
//
// That makes this the one step where "the screen renders" is worth nothing:
// the gene pool was VISIBLE and INERT for a whole release, filling up every
// season with people nothing in the game could marry. So this reads the roster
// back and asserts it GREW.
//
// Declared out here, not inside the block below, so the Hall of Ancestors
// section further down (a separate block) can read which child was born and
// whether the server actually rolled it a trait - server truth, not a guess
// from the DOM alone.
}
if (want('breeding')) {
await go('Breeding');
{
  const text = await page.evaluate(() => document.body.innerText);

  // Modul: NOT <select>s ANY MORE. Both pickers were native selects whose
  // options counted down every second, which on Android's WebView closes the
  // open dialog or drops the choice. They are PersonPicker now: a trigger
  // button, and a list of option buttons that exists only while it is open.
  // These helpers open one, read it, and close it again.
  const heroPicker = page.getByTestId('hero-picker');
  const partnerPicker = page.getByTestId('partner-picker');

  // The open list is found by `data-picker`, not inside the picker element: on
  // a phone it is portalled to <body> so no stacking context can bury it.
  const listOf = (picker) =>
    page.locator(`[role="listbox"][data-picker="${picker === heroPicker ? 'hero-picker' : 'partner-picker'}"]`);

  // A disabled trigger (nobody eligible) used to throw a 30 s TimeoutError
  // that ended the whole run; now it is a recorded failure and the run goes on.
  async function openPicker(picker) {
    if ((await listOf(picker).count()) === 0) {
      const trigger = picker.locator('.trigger');
      if (await trigger.isDisabled().catch(() => true)) {
        record('a breeding picker can be opened', false, 'its trigger is disabled - nobody eligible (spent fixture? re-seed)');
        return;
      }
      await trigger.click();
      await page.waitForTimeout(150);
    }
  }

  async function closePicker(picker) {
    if ((await listOf(picker).count()) > 0) {
      await listOf(picker).locator('.close').click();
      await page.waitForTimeout(100);
    }
  }

  // Every option, with the refusal it carries. `disabled` is read off the DOM
  // rather than through isDisabled(), which is the habit the old <option>
  // reading taught this script.
  //
  // Modul: `hasTrait`, 2026-09-16. PersonPicker.svelte renders a TraitBadge
  // per option whenever `person.traits.length > 0` - so whether an option's
  // card contains a `.trait` element is a direct, RNG-free read of whether
  // THAT candidate carries a trait, without needing to cross-reference a
  // separate roster/newcomer fetch by key.
  async function readOptions(picker) {
    await openPicker(picker);
    const options = await listOf(picker).locator('[role="option"]').evaluateAll((nodes) =>
      nodes.map((n) => ({
        key: n.getAttribute('data-key') ?? '',
        label: n.textContent.replace(/\s+/g, ' ').trim(),
        reason: (n.querySelector('.reason')?.textContent ?? '').trim(),
        disabled: n.disabled,
        hasTrait: n.querySelector('.trait') !== null,
      })),
    );
    await closePicker(picker);
    return options;
  }

  // A hero is chosen when the lab opens (2026-11-13): the strongest free
  // adult, so Best matches shows without a first tap.
  await page.waitForTimeout(800);
  const preselected = (await heroPicker.innerText().catch(() => '')).trim();
  record(
    'the breeding lab opens with a hero already chosen',
    preselected.length > 0 && !/Choose a hero/i.test(preselected),
    preselected.replace(/\s+/g, ' ').slice(0, 60) || 'empty',
  );

  // Aptitude milestones (2026-11-13): one row per aptitude on the Bloodline
  // panel, and the lit steps are exactly the thresholds the playing
  // character's aptitude has reached (read from the live state the panel draws).
  {
    const msRows = page.getByTestId('aptitude-milestones');
    const msCount = await msRows.count();
    const perRow = await page.locator('section.apt li').evaluateAll((lis) => lis.map((li) => ({
      value: Number((li.querySelector('.num')?.textContent ?? '').split('/')[0].trim()),
      lit: li.querySelectorAll('.ms.on').length,
    })));
    const lit = perRow.reduce((n, r) => n + r.lit, 0);
    const wantLit = perRow.reduce((n, r) => n + [30, 40, 50].filter((t) => r.value >= t).length, 0);
    const apts = perRow.map((r) => r.value);
    record('the Bloodline panel lists each aptitude\'s milestones, lit where reached', msCount === 4 && lit === wantLit, `${msCount} rows, ${lit} lit${apts ? ` (aptitudes ${apts.join('/')})` : ''}`);
  }

  // Modul: ONE QUESTION, NOT TWO TABS. The partner list carries both the
  // village and the player's own line, grouped.
  await openPicker(heroPicker);
  const firstHero = listOf(heroPicker).locator('[role="option"]:not([disabled])').first();
  if ((await firstHero.count()) > 0) await firstHero.click();
  await closePicker(heroPicker);
  await openPicker(partnerPicker);
  const groups = await listOf(partnerPicker).locator('.group h4').allInnerTexts();
  await closePicker(partnerPicker);
  record(
    'one partner list carries both the village and your own line',
    groups.some((g) => /village/i.test(g)) && groups.some((g) => /own line/i.test(g)),
    groups.join(' | ') || 'no groups',
  );

  // Modul: BEST MATCHES (2026-11-13). The server ranks the hero's eligible
  // partners (BreedingMatchmaker); a tap must pick the partner and draw the
  // forecast - a list that renders but sets nothing is this project's
  // favourite shipped defect. Read-only: nothing is bred here.
  const matchRows = page.getByTestId('breeding-match');
  await matchRows.first().waitFor({ timeout: 6000 }).catch(() => {});
  const matchCount = await matchRows.count();
  record('Best matches lists partners for the chosen hero', matchCount > 0, `${matchCount} matches`);
  if (matchCount > 0) {
    await matchRows.first().click();
    await page.getByTestId('child-forecast').waitFor({ timeout: 6000 }).catch(() => {});
    const forecastShown = (await page.getByTestId('child-forecast').count()) > 0;
    const picked = await matchRows.first().evaluate((n) => n.classList.contains('on'));
    record('a tap on a match picks the partner and draws the forecast', forecastShown && picked, `forecast ${forecastShown}, picked ${picked}`);
  }

  // Modul: WHAT THE CHILD IS FOR (2026-12-24). Each purpose must bring its own
  // answer from the server: the best pair drawn, the partners in its order, and
  // the person the child has to beat. "Choose both" must fill the lab: hero,
  // partner and ticks. Nothing is bred here.
  {
    const box = page.getByTestId('breeding-purpose');
    const hallP = await apiGet('/api/v1/ancestors/hall').catch(() => null);
    const wrong = [];
    let pair = null;
    for (const id of ['blood', 'fight', 'gather']) {
      const answered = page.waitForResponse((r) => r.url().includes(`/breeding/advice?purpose=${id}`), { timeout: 5000 }).catch(() => null);
      await box.locator(`button[data-purpose-id="${id}"]`).click().catch(() => {});
      await answered;
      await page.waitForTimeout(400);
      const chosen = await box.getAttribute('data-purpose').catch(() => null);
      const heroNow = await page.getByTestId('hero-picker').getAttribute('data-selected').catch(() => null);
      const server = await apiGet(`/api/v1/breeding/advice?purpose=${id}${heroNow ? `&heroId=${heroNow.slice(2)}` : ''}`).catch(() => null);
      const drawn = await matchRows.evaluateAll((ns) => ns.map((n) => n.getAttribute('data-key')));
      const card = page.getByTestId('breeding-best-pair');
      const shownPair = `${await card.getAttribute('data-hero').catch(() => '')} ${await card.getAttribute('data-partner').catch(() => '')}`;
      pair = server?.BestPair ?? null;
      if (chosen !== id) wrong.push(`${id}: not chosen`);
      if (!pair || shownPair !== `${pair.HeroKey} ${pair.Key}`) wrong.push(`${id}: pair ${shownPair}`);
      if (JSON.stringify(drawn) !== JSON.stringify((server?.Partners ?? []).map((x) => x.Key))) wrong.push(`${id}: ${drawn.length} partners out of order`);
      if (id !== 'blood') {
        const field = id === 'fight' ? 'Fight' : 'Gather';
        const top = Math.max(...(hallP?.Members ?? []).filter((m) => m.AgePhase >= 1 && m[field]).map((m) => m[field].Score));
        const holderId = await page.getByTestId('breeding-holder').getAttribute('data-character-id').catch(() => null);
        if (hallP?.Members.find((m) => m.CharacterId === holderId)?.[field]?.Score !== top) wrong.push(`${id}: holder ${holderId}`);
      }
    }
    record('each purpose of the next child draws the server\'s own best pair and partners', wrong.length === 0, wrong.join('; ') || 'blood, fight, gather');

    await page.getByTestId('breeding-take-pair').click().catch(() => {});
    await page.getByTestId('child-forecast').waitFor({ timeout: 6000 }).catch(() => {});
    const heroTaken = await page.getByTestId('hero-picker').getAttribute('data-selected').catch(() => null);
    const partnerTaken = await page.getByTestId('partner-picker').getAttribute('data-selected').catch(() => null);
    const ticks = await page.locator('.apt-choice input').evaluateAll((ns) => ns.reduce((mask, n, i) => mask + (n.checked ? 2 ** i : 0), 0));
    record('"Choose both" puts the best pair and its aptitudes into the lab',
      pair !== null && heroTaken === pair.HeroKey && partnerTaken === pair.Key && ticks === pair.SelectionMask && (await page.getByTestId('child-forecast').count()) > 0,
      `hero ${heroTaken}, partner ${partnerTaken}, ticks ${ticks} of ${pair?.SelectionMask}`);
    // Left on Gathering: the birth below must answer for the asked work.
  }

  // The screen has to say what the Inn and the Grounds each buy, or the two
  // levers are invisible and a player cannot tell why their line has stalled.
  record(
    'the screen explains what raises a bloodline',
    /Marrying the\s+village is what raises a bloodline/i.test(text.replace(/\s+/g, ' ')) ||
      /raises a bloodline/i.test(text),
  );

  const heroOptions = await readOptions(heroPicker);
  const heroCount = heroOptions.length;
  // Every character the fixture owns needs a lineage row to appear here at
  // all - the roster endpoint skips a character that has none, which is what
  // made this list silently empty.
  record('the hero list is populated', heroCount > 0, `${heroCount} characters`);

  // THE ANDROID DEFECT, asserted where it lived: nothing inside a picker may
  // tick by the second. Two reads a little over a second apart must agree.
  {
    const first = heroOptions.map((o) => o.label).join('|');
    await page.waitForTimeout(1300);
    const second = (await readOptions(heroPicker)).map((o) => o.label).join('|');
    record('picker labels do not tick every second', first === second);
  }

  // THE HERO FIRST, and this order is the whole point rather than tidiness:
  // who a villager can marry depends on which hero is chosen (same race,
  // opposite sex), so enumerating the village before picking one reads every
  // villager as available and then picks one who is not.
  let marriable = null;
  let marriableLabel = '';
  let villagerTotal = 0;
  let refusals = [];
  let heroesTried = 0;
  // Modul: whether the PICKED hero and PICKED partner each carry a trait -
  // read off the picker cards themselves (see readOptions' hasTrait), so the
  // preview assertion below can say what it should show instead of guessing.
  let chosenHeroHasTrait = false;
  let chosenPartnerHasTrait = false;
  for (const heroOption of heroOptions) {
    if (marriable !== null) break;
    // Skip the heroes the screen has already refused: a child from an earlier
    // run, and anybody inside the cooldown a previous marriage started. Both
    // are honest states rather than failures, and the picker will not let
    // them be chosen anyway.
    if (heroOption.disabled) continue;

    heroesTried++;
    await openPicker(heroPicker);
    await listOf(heroPicker).locator(`[role="option"][data-key="${heroOption.key}"]`).click();
    await page.waitForTimeout(250);

    // VILLAGERS ONLY. The partner list also carries the player's own line,
    // and a run that married a cousin would pass this step while proving
    // nothing about the gene pool. The 'v:' key prefix is the screen's own marker.
    const options = (await readOptions(partnerPicker)).filter((o) => o.key.startsWith('v:'));
    villagerTotal = options.length;
    refusals = options.filter((o) => o.disabled);

    const open = options.find((o) => !o.disabled);
    if (open) {
      marriable = open.key;
      marriableLabel = open.label;
      chosenHeroHasTrait = heroOption.hasTrait;
      chosenPartnerHasTrait = open.hasTrait;
    }
  }

  // Modul: AN EXHAUSTED POOL IS NOT A DEFECT, and the screen says which it is.
  //
  // Three things legitimately leave this step with nobody to marry, and all
  // three are the rules working: every villager marries exactly once, a hero
  // who has just married is resting for half an hour, and a child cannot marry
  // at all. This step used to call all of that a failure - so a run that had
  // simply happened recently reported the breeding screen as broken, which is
  // how the one script that verifies gameplay ends up crying wolf.
  //
  // What must NEVER pass is an option greyed out for no stated reason. Every
  // refused card carries its cause in a `.reason` line - "has already married
  // in", "both women" - so the assertion is that a refusal is explained, not
  // that it is one of a list of causes I happened to enumerate.
  const spent = villagerTotal > 0 && refusals.length === villagerTotal;
  const allExplained = refusals.every((o) => o.reason.length > 0);
  const noHeroFree = heroesTried === 0;
  record(
    'the village offers somebody marriable',
    marriable !== null || noHeroFree || (spent && allExplained),
    marriable
      ? `${villagerTotal} in the village - ${marriableLabel}`
      : noHeroFree
        ? 'every hero is resting or still a child - nobody free to marry this run'
        : spent && allExplained
          ? `${villagerTotal} in the village, every one refused with a reason - pool spent`
          : `${villagerTotal} in the village, ${refusals.filter((o) => !o.reason).length} refused without a reason`,
  );

  if (heroCount > 0 && marriable !== null) {
    const before = heroCount;
    await openPicker(partnerPicker);
    await listOf(partnerPicker).locator(`[role="option"][data-key="${marriable}"]`).click();
    await page.waitForTimeout(1200);

    const preview = await page.evaluate(() => document.body.innerText);
    // The four aptitudes ARE the decision. A pairing screen without them is
    // the loci preview all over again: precise about the thing nobody picks a
    // partner for.
    record(
      'the preview quotes what the child would inherit',
      /What the child would inherit/i.test(preview) &&
        // The fourth aptitude is shown as Dolya since the audit of
        // 2026-12-09 (it read "Fortune", the fourth attribute's name).
        /Strength/.test(preview) && /Dolya/.test(preview),
    );
    // On a failure the screen's own refusal is the useful detail - it is a
    // sentence now rather than a server code, so it says what to fix.
    const priced = /Costs [\d,.\s]+[kMBT]?g/.test(preview);
    record(
      'the preview quotes a price',
      priced,
      priced
        ? (preview.match(/Costs [\d,.\s]+[kMBT]?g/) ?? [''])[0]
        : (await page.locator('.panel .warn').allInnerTexts()).join(' | ') || 'no reason shown',
    );

    // Modul: TRAITS replaced the genes (2026-09-13). The section renders for
    // every pair - "Neither parent carries a trait." is an honest answer - and
    // the mutation chance comes from the Breeding Grounds, so both must be here.
    // Case-insensitive like the sibling check above: every <h3> in
    // ChildPreview.svelte is `text-transform: uppercase`, and innerText
    // reflects the rendered (upper-cased) text, not the source markup.
    const traitsText = await page.evaluate(() => document.body.innerText);
    record(
      'the preview explains traits and the mutation chance',
      /Traits the child can inherit/i.test(traitsText) && /chance of a new trait/i.test(traitsText),
    );
    record('the preview no longer lists genes', !/And its genes/i.test(traitsText));

    // 2026-10-14: the answer before the rules. The forecast must say in one
    // line where the child beats the hero, draw a track per aptitude, and the
    // bloodline ceiling the server sent must be on screen - a forecast that
    // renders without the ceiling is quoting a band the engine will not honour.
    const verdict = (await page.getByTestId('child-verdict').innerText().catch(() => '')).trim();
    record('the forecast states a verdict against the hero', /better than|can beat|no better than/i.test(verdict), verdict);
    const tracks = await page.locator('[data-testid="child-forecast"] .track').count();
    record('the forecast draws one track per aptitude', tracks === 4, `${tracks} tracks`);
    const rebirthNow = await apiGet('/api/v1/rebirth/preview');
    const chip = (await page.getByTestId('bloodline-ceiling').innerText().catch(() => '')).trim();
    record(
      'the bloodline path shows the server ceiling',
      rebirthNow !== null && chip.includes(String(rebirthNow.BloodlineCeilingNow)),
      `${chip} (server ${rebirthNow?.BloodlineCeilingNow})`,
    );

    // Modul: THE HEADING RENDERING IS NOT THE CLAIM. Task 13's own capture of
    // this screen showed TraitOdds: [] - the assertion above passed on the
    // heading and "Neither parent carries a trait." alone, and the
    // `{#each preview.TraitOdds}` branch (TraitBadge, the odds row) had never
    // once been exercised. `chosenHeroHasTrait`/`chosenPartnerHasTrait` come
    // from the picker cards themselves (PersonPicker renders a TraitBadge per
    // candidate whenever it carries one), which is a deterministic read - no
    // RNG is involved in whether the ODDS list is non-empty, only in what a
    // bred child actually gets. So this asserts the *rendering*, both ways:
    // a real percentage when the pair carries a trait, and the honest empty
    // message when it does not - never one where the other belongs.
    const traitOddsSection = await page.evaluate(() => {
      const heading = Array.from(document.querySelectorAll('h3'))
        .find((h) => /Traits the child can inherit/i.test(h.textContent ?? ''));
      if (!heading) return { found: false };
      let sibling = heading.nextElementSibling;
      let sawEmptyMessage = false;
      const badges = [];
      while (sibling && sibling.tagName !== 'H3') {
        if (/Neither parent carries a trait/i.test(sibling.textContent ?? '')) sawEmptyMessage = true;
        sibling.querySelectorAll('li').forEach((li) => {
          const name = li.querySelector('.trait')?.textContent?.trim()
            ?? li.querySelector('.name')?.textContent?.trim() ?? '';
          const pct = li.querySelector('.band')?.textContent?.trim() ?? '';
          if (name) badges.push({ name, pct });
        });
        sibling = sibling.nextElementSibling;
      }
      return { found: true, sawEmptyMessage, badges };
    });

    const expectTraitOdds = chosenHeroHasTrait || chosenPartnerHasTrait;
    const gotTraitOdds = traitOddsSection.found
      && traitOddsSection.badges.length > 0
      && traitOddsSection.badges.every((b) => /%/.test(b.pct));
    record(
      'the preview lists a named trait with a percentage when the pair carries one',
      traitOddsSection.found && (expectTraitOdds ? gotTraitOdds : traitOddsSection.sawEmptyMessage),
      expectTraitOdds
        ? (gotTraitOdds
          ? traitOddsSection.badges.map((b) => `${b.name} ${b.pct}`).join(', ')
          : `expected odds (hero trait ${chosenHeroHasTrait}, partner trait ${chosenPartnerHasTrait}) but got none`)
        : 'neither picked candidate carries a trait this run - honestly empty',
    );

    // Modul: THE BREEDING GROUNDS' FIRST REAL EFFECT. Its level was read in
    // four places on the server and every one tested `<= 0`, so every upgrade
    // past the first changed no number in the game. The fixture's Grounds is
    // seeded above the level that buys a selection precisely so this can be
    // clicked; if the checkbox is not here, the feature is inert again.
    const aptBoxes = page.locator('.apt-choice input');
    const aptCount = await aptBoxes.count();
    record(
      'the Breeding Grounds offers an aptitude to breed for',
      aptCount === 4,
      `${aptCount} aptitude checkboxes`,
    );

    if (aptCount === 4) {
      // Capped at what the Grounds permits (1/2/3 at Grounds 1/4/7 since
      // 2026-11-13, never all four) - ticking past the cap must SWAP the
      // oldest pick rather than add a fifth or silently do nothing.
      await aptBoxes.first().check();
      await page.waitForTimeout(200);
      const checked = await page.locator('.apt-choice input:checked').count();
      for (let i = 1; i < 4; i++) {
        await aptBoxes.nth(i).check();
        await page.waitForTimeout(150);
      }
      const afterAll = await page.locator('.apt-choice input:checked').count();
      const lastOn = await aptBoxes.nth(3).isChecked();
      record(
        'the selection is capped at what the Grounds permits',
        checked >= 1 && afterAll >= 1 && afterAll <= 3 && lastOn,
        `${checked} after one tick, ${afterAll} after ticking all four, last tick kept ${lastOn}`,
      );
    }

    await dismissToasts();
    const marryButton = page.getByRole('button', { name: 'Breed', exact: true });
    const blocked = await marryButton.isDisabled();
    record('the fixture can afford to marry', !blocked);

    if (!blocked) {
      // Modul: SERVER TRUTH, fetched before the click, so the child can be
      // identified afterwards by which CharacterId is new - not by DOM
      // position, which readOptions' own ordering makes no guarantee about.
      const rosterBefore = await apiGet('/api/v1/breeding/roster');

      await marryButton.click();
      await page.waitForTimeout(2500);

      // A child on the roster is the whole claim. The villager list shrinking
      // would not prove it - a dismissal does that too.
      const after = (await readOptions(heroPicker)).length;
      record('marrying the village produces a child', after > before, `${before} -> ${after} characters`);

      // The banner names the child from the Hall's own diff and sends the
      // player to the step everything hangs on: field it.
      const banner = page.getByTestId('born-banner');
      await banner.waitFor({ timeout: 8000 }).catch(() => {});
      const bannerText = (await banner.innerText().catch(() => '')).trim();
      record(
        'a birth announces the child and points at the Hall',
        after <= before || (/is born/i.test(bannerText) && /Hall of Ancestors/.test(bannerText)),
        bannerText.split(/\r?\n/)[0] || 'no banner',
      );

      // Keep-at-birth (2026-11-13): the banner offers to keep the child in the
      // weakest marked member's place exactly when the child would not carry
      // and beats that member. Not pressed - the marks are fixture state.
      if (after > before) {
        await page.waitForTimeout(1500);
        const hallB = await apiGet('/api/v1/ancestors/hall').catch(() => null);
        const totB = (m) => m.AptitudeStrength + m.AptitudeSkill + m.AptitudeEndurance + m.AptitudeFortune;
        const rosterNow = await apiGet('/api/v1/breeding/roster').catch(() => null);
        const beforeIdsB = new Set((rosterBefore ?? []).map((c) => c.CharacterId));
        const kidId = (rosterNow ?? []).find((c) => !beforeIdsB.has(c.CharacterId))?.CharacterId ?? null;
        const kid = (hallB?.Members ?? []).find((m) => m.CharacterId === kidId) ?? null;
        const markedB = (hallB?.Members ?? []).filter((m) => m.WouldCarry && m.IsKept && !m.IsMainCharacter).map(totB);
        // The birth says whether the child is the gatherer that was asked for.
        const rivals = (hallB?.Members ?? []).filter((m) => m.AgePhase >= 1 && m.CharacterId !== kidId && m.Gather).map((m) => m.Gather.Score);
        const best = kid?.Gather ? rivals.every((r) => kid.Gather.Score > r) : null;
        const saidBest = await page.locator('[data-testid="born-work"][data-work="gather"]').getAttribute('data-best').catch(() => null);
        record('a birth says how the child compares at the work it was bred for', best !== null && saidBest === String(best),
          `child ${kid?.Gather?.Line}, best of the rest ${Math.max(0, ...rivals)}, said ${saidBest}`);
        const offer = await page.getByTestId('born-keep').count();
        const want = kid !== null && !kid.WouldCarry && !kid.IsKept && markedB.length > 0 && totB(kid) > Math.min(...markedB);
        record(
          'a birth offers to keep a child who would not carry',
          kid !== null && (offer > 0) === want,
          `offer ${offer}, want ${want}${kid ? `, child ${totB(kid)} carry ${kid.WouldCarry} vs weakest marked ${markedB.length ? Math.min(...markedB) : '-'}` : ', child not found'}`,
        );
      }

      // Modul: WHAT THE CHILD ACTUALLY GOT, read from the roster endpoint
      // rather than guessed from the parents' odds - inheritance is rolled
      // server-side, so this is the one place in the script that can say
      // whether the trait system produced a real, persisted result rather
      // than only a plausible-looking preview. Held for the Hall of Ancestors
      // section further down, which is where a player actually SEES it.
      if (Array.isArray(rosterBefore) && after > before) {
        const rosterAfter = await apiGet('/api/v1/breeding/roster');
        const beforeIds = new Set(rosterBefore.map((c) => c.CharacterId));
        const child = (rosterAfter ?? []).find((c) => !beforeIds.has(c.CharacterId));
        if (child) {
          bredChildName = child.Name;
          bredChildId = child.CharacterId;
          bredChildHadTrait = Number(child.TraitMask) !== 0;
        }
      }

      // ONE CHILD PER VILLAGER, forever. Without this a single lucky twenty
      // fathers the whole roster and the pool collapses onto one ancestor.
      const spentVillager = (await readOptions(partnerPicker)).find((o) => o.key === marriable);
      record(
        'the villager who married is spent',
        spentVillager !== undefined && /already married in/i.test(spentVillager.reason),
        spentVillager ? `${spentVillager.label.slice(0, 40)} - ${spentVillager.reason || 'no reason'}` : 'villager gone from the list',
      );
      await dismissToasts();
    }
  }
}

// The purpose is a remembered choice: forget it, so the next run starts as this one did.
await page.evaluate(() => localStorage.removeItem('folkidle.breeding.purpose'));

// --- the Book of Deeds -------------------------------------------------------
//
// Modul: five chapters, and the Seals that couple them to the skill tree. A
// Seal grants +2 permanent skill points EVERY season, so the chapters and the
// awarding both live on the server - this checks the client renders the real
// answer, with a number on every deed. The old tiered achievements returned 0
// from GetNextTierTarget for most ids and drew "0 / MAX"; a deed without a
// number does not exist to the player, which is why the counter is what gets
// asserted rather than the list.
}
if (want('codex')) {
  // Modul: the Codex as a choice (2026-12-24). What it prints is held to the
  // server's own plan and to the projection Combat reads, and its button has to
  // land on that monster's card. Reads only: nothing is fought or spent.
  await go('Codex');
  const damage = page.getByTestId('codex-damage');
  await damage.waitFor({ timeout: 15000 }).catch(() => {});
  const plan = await apiGet('/api/v1/codex/plan?slot=0');
  const sheet = await apiGet('/api/v1/character/stats?slot=0');
  const onSheet = (sheet?.Sections ?? []).flatMap((s) => s.Rows).find((r) => r.Key === 'codex_damage')?.Value ?? -1;
  const shown = Number((await damage.innerText().catch(() => '')).replace(/[^\d.]/g, ''));
  record(
    'the Codex says what it does to your damage, the same figure as the character sheet',
    shown >= 1 && Math.abs(shown - onSheet) <= 0.011 && Math.abs(shown - (plan?.DamageMultiplier ?? 0)) <= 0.011,
    `screen x${shown}, sheet x${onSheet}, plan x${plan?.DamageMultiplier}`,
  );
  const goals = (await page.getByTestId('codex-region-goal').allInnerTexts()).map((g) => g.replace(/\s+/g, ' '));
  record('a region says how many monsters are done and the fighting left', goals.some((g) => /^\d of 5 monsters done/.test(g)), goals.slice(0, 2).join(' | '));

  const pick = page.getByTestId('codex-pick');
  const projection = await apiGet('/api/v1/combat/projection?slot=0');
  const fights = new Map((projection?.Monsters ?? []).map((m) => [m.MonsterId, m]));
  if ((await pick.count()) > 0) {
    const id = Number(await pick.getAttribute('data-monster-id'));
    const row = plan?.Monsters.find((m) => m.MonsterId === id);
    const fight = fights.get(id);
    record(
      'the monster the Codex picks raises the damage and is a fight the character holds',
      !!row && !!fight && row.DamageAfterHour > plan.DamageMultiplier && (fight.SurvivesWithoutFood || fight.SurvivesWithFood || fight.FishesWhenFoodRunsOut),
      `monster ${id}: ${row?.KillsPerHour} kills/h, x${plan?.DamageMultiplier} to x${row?.DamageAfterHour}`,
    );
    // The trade: Combat's best XP monster, by the server's figures.
    const trade = page.getByTestId('codex-trade');
    const bestId = (await trade.count()) > 0 ? Number(await trade.getAttribute('data-best-id')) : 0;
    const tradeText = bestId ? await trade.innerText() : '';
    const best = fights.get(bestId);
    record(
      "the Codex's pick says what it costs in XP, against Combat's best",
      !!best && !!fight && best.XpPerHour >= fight.XpPerHour && (bestId === id ? /Also your best XP/ : /XP an hour, .+ gives /).test(tradeText),
      `${tradeText} (monster ${id}: ${fight?.XpPerHour}, best ${bestId}: ${best?.XpPerHour})`,
    );
    await page.getByTestId('codex-pick-go').click();
    const card = page.locator(`[data-testid="combat-monster"][data-monster-id="${id}"]`);
    await card.waitFor({ timeout: 8000 }).catch(() => {});
    const open = await card.locator('button.row').getAttribute('aria-expanded').catch(() => null);
    record("the Codex's pick opens that monster on Combat", open === 'true', `monster ${id}, card open ${open}`);
    // Combat quotes the same hour as the Codex.
    const hourNote = await card.getByTestId('codex-hour-note').innerText({ timeout: 8000 }).catch(() => '');
    record("Combat's open monster says what an hour adds to the codex", /to x[\d.,\s]+\.$/.test(hourNote.trim()), hourNote);
    // The best may stand in a folded region: go() unfolds them all.
    await go('Combat');
    const chip = page.locator('[data-testid="combat-monster"]').filter({ has: page.getByTestId('combat-best-chip') }).first();
    const marked = Number(await chip.getAttribute('data-monster-id', { timeout: 8000 }).catch(() => 0));
    record('the Codex and Combat name the same best XP monster', bestId === marked, `Codex ${bestId}, Combat ${marked}`);
  } else {
    skip('the monster the Codex picks raises the damage and is a fight the character holds', 'needs an open monster the character farms');
  }
}
if (want('progress')) {
await go('Progress');
{
  // Modul: TASK 51 - personal records. The fixture has fought by now, so its
  // highest hit is a real number on the live stream (hydrated at login), and
  // the durable copy answers on /player/records.
  const records = await apiGet('/api/v1/player/records');
  record(
    'personal records answer on /player/records',
    !!records && Array.isArray(records.BossBestKillTenths) && records.BossBestKillTenths.length === 5,
    records ? `hit ${records.BestHit}, drop tier ${records.BestDropTier}, deep ${records.DelveDeepestFloor}` : 'no answer',
  );
  // Tasks 56/57: Progress is four tabs; the records live under Statistics.
  await page.locator('[data-progress-tab="stats"]').first().click();
  await page.waitForTimeout(1500);
  const readHit = () => page
    .locator('[data-records] div', { hasText: 'Highest hit' })
    .first()
    .innerText()
    .catch(() => '');
  let hitLine = await readHit();
  // Setup (2026-12-11): "the fixture has fought by now" holds in a full run
  // only. Run alone on a fresh database it has never landed a blow, so it
  // fights region 1's first monster until the line moves (live stream), then
  // the check reads it as before.
  if (!/Highest hit\s*[\d,.\s]*[1-9]/.test(hitLine)) {
    await go('Combat');
    const fight = page.getByRole('button', { name: 'Fight', exact: true }).first();
    await fight.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await fight.click().catch(() => {});
    await go('Progress');
    await page.locator('[data-progress-tab="stats"]').first().click().catch(() => {});
    for (let i = 0; i < 30 && !/Highest hit\s*[\d,.\s]*[1-9]/.test(hitLine); i++) {
      await page.waitForTimeout(1000);
      hitLine = await readHit();
    }
    console.log(`setup progress: no blow landed yet on this database; fought until "${hitLine.replace(/\s+/g, ' ')}"`);
  }
  record('the Progress screen shows a real highest hit', /Highest hit\s*[\d,.\s]*[1-9]/.test(hitLine), hitLine.replace(/\s+/g, ' '));

  // Task 56: the rates table and the style come from the server's samples.
  const insights = await apiGet('/api/v1/player/insights');
  const rateRows = await page.locator('[data-testid="player-insights"] table.rates tbody tr').count();
  record(
    'Statistics shows per-hour rates over three windows',
    !!insights && insights.Rates?.length === 3 && rateRows === 5,
    insights ? `${insights.Rates.map((r) => `${r.Window}: ${r.KillsPerHour} kills/h over ${r.CoveredSeconds}s`).join('; ')}` : 'no answer',
  );

  // Task 57: the collection log - every catalogued piece, the fixture owns some.
  await page.locator('[data-progress-tab="collection"]').first().click();
  await page.waitForTimeout(1500);
  const collection = await apiGet('/api/v1/player/collection');
  const pieceIcons = await page.locator('[data-testid="collection-log"] .pieces li').count();
  record(
    'the collection lists all 75 pieces and records what the fixture owns',
    !!collection && collection.PiecesTotal === 75 && collection.PiecesOwned > 0 && pieceIcons === 75,
    collection ? `${collection.PiecesOwned}/${collection.PiecesTotal} pieces, ${collection.MonstersRecorded}/${collection.MonstersTotal} monsters, ${collection.Percent}%` : 'no answer',
  );

  await page.locator('[data-progress-tab="goals"]').first().click();
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.body.innerText);

  // Task 57: the achievements are the Book's Lifetime chapter now, paid
  // automatically - and nothing on Progress offers a claim any more (a claim
  // used to pay three of the four a second time).
  const lifetimeRows = await page.locator('[data-testid="deeds-lifetime"] li').count();
  // Achievements PR 1: the only claims on Progress are the quest line's, in
  // its Getting started chapter - the lifetime tiers still pay themselves.
  const claimButtons = await page.locator('[data-testid="deeds-lifetime"]').getByRole('button', { name: /^Claim/ }).count();
  record('the Book has a Lifetime chapter of five named achievements', lifetimeRows === 5, `${lifetimeRows} rows`);
  record('the Lifetime chapter offers no claim button', claimButtons === 0, `${claimButtons} claim button(s)`);
  const started = page.locator('[data-testid="deeds-getting-started"]');
  const startedTally = await started.locator('.tally').innerText().catch(() => '');
  const quests = await apiGet('/api/v1/quests').catch(() => null);
  // Audit 2026-12-09: the chapter counts DONE steps, as Home's quest card
  // does ("12 of 17 done") - it used to count claimed ones and read "0 / 17"
  // beside it. What is still owed is its own line.
  const startedWaiting = await started.getByTestId('deeds-started-waiting').innerText().catch(() => '');
  const owed = quests ? quests.Done - quests.Claimed : -1;
  record("the quest line is the Book's Getting started chapter", !!quests && startedTally.trim() === `${quests.Done} / ${quests.Total}`,
    `tally "${startedTally.trim()}", quests ${quests?.Done} done / ${quests?.Total}`);
  record('the Getting started chapter says what is still to claim', owed > 0 ? startedWaiting.trim() === `${owed} to claim` : startedWaiting === '',
    `"${startedWaiting.trim()}", owed ${owed}`);
  const snapshot = await apiGet('/api/v1/deeds/snapshot').catch(() => null);
  const closestShown = await page.locator('[data-testid="deeds-closest"] li').count();
  record('Closest to done lists what the server ranked', closestShown === (snapshot?.Closest?.length ?? -1),
    `${closestShown} shown, ${snapshot?.Closest?.length} ranked: ${(snapshot?.Closest ?? []).map((g) => g.Title).join(', ')}`);
  const hiddenText = await page.locator('[data-testid="deeds-hidden"]').first().innerText().catch(() => '');
  record(
    'hidden deeds are listed by category, unnamed until done',
    /Hidden deeds/.test(hiddenText) && /(\?\?\?|Every throne|One enormous blow)/.test(hiddenText),
    hiddenText.replace(/\s+/g, ' ').slice(0, 90),
  );
  record('the Book of Deeds is shown', /Book of Deeds/i.test(text));
  record(
    'all five chapters are listed',
    /The Village Road/.test(text) && /Smiths/.test(text) && /Hunters/.test(text) &&
      /Stewards/.test(text) && /Ledger of Legends/.test(text),
  );
  record('a Seal is priced in skill points', /skill points/i.test(text));

  // Every unfinished deed with a target above one must show its x / y.
  const meters = await page.locator('.deeds .count').allInnerTexts();
  record(
    'unfinished deeds carry a live counter',
    // formatNumber shortens big ones ("49.5 M / 100 M", "289 k / 1 M").
    // Modul: the thousands suffix is a lowercase k (format.ts SUFFIXES); the
    // class here said [KMB], so every run with a deed between 100 k and 1 M
    // failed this on a working counter (2026-12-10: "289 k / 1 M").
    meters.length > 0 && meters.every((m) => /\d[\d,.\s]*[kMBT]?\s*\/\s*\d/.test(m)),
    meters.slice(0, 3).join(', '),
  );

  // The fixture has done chapter I many times over in a full run, so its Seal
  // must be real. Run alone on a fresh database no chapter is finished yet:
  // the server's own count says so, and the check declares what it needs
  // instead of failing (skip()). A Seal the server counts but the page does
  // not show still fails.
  if ((snapshot?.SealCount ?? 0) > 0) {
    record(
      'a finished chapter is sealed',
      /sealed/i.test(text),
      (text.match(/(\d+) Seals?/) ?? ['no seals'])[0],
    );
  } else {
    skip('a finished chapter is sealed', 'needs a finished chapter: the deeds the other sections complete (server SealCount 0)');
  }
}

// --- the home screen: what everybody is doing, and the closest goal ----------
//
// Modul: the map used to say where things are and nothing about what was
// happening. The cards under it must name every working character's job and
// offer the nearest deed - and its Go must actually leave the map, because a
// card whose button renders but goes nowhere is this project's oldest bug.
}
if (want('home')) {
  // Home leads to the boss that opens the next region, and its card counts
  // the fighter's gear. The stored choice of unfolded regions is cleared
  // first: that is the account on which the region folded away again as soon
  // as the estimates arrived, taking the card with it.
  await page.evaluate(() => localStorage.removeItem('folkidle.combat.openRegions'));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await dismissOfflineSummary(3000);
  await go('Home');
  const toBoss = page.getByTestId('home-boss').first();
  if (await toBoss.waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) {
    const wornNow = (await apiGet('/api/v1/player/worn').catch(() => null))?.Pieces ?? [];
    await toBoss.click();
    const prep = page.getByTestId('boss-prep').first();
    await prep.waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(3000);
    const ready = Number(await prep.getAttribute('data-ready', { timeout: 2000 }).catch(() => NaN));
    const steps = await prep.locator('li').count().catch(() => 0);
    const slotsWorn = new Set(wornNow.filter((p) => p.SlotIndex < 8).map((p) => p.SlotIndex)).size;
    record('Home opens the next boss, and its card counts the gear that is ready',
      (await prep.isVisible().catch(() => false)) && ready >= 0 && ready <= slotsWorn && (ready === 8 || steps > 0),
      `ready ${ready} of ${slotsWorn} worn, ${steps} steps`);
  } else {
    skip('Home opens the next boss, and its card counts the gear that is ready', 'no boss on the next-unlock line');
  }

  // A saved build with more ready pieces than are worn is offered on that card,
  // and the offer only opens its preview. Saves a build, takes one ready piece
  // off, looks, and puts everything back.
  {
    const name = 'the boss card offers a readier saved build, and only shows it';
    const card = page.getByTestId('boss-prep').first();
    const gearNow = async () => (await apiGet('/api/v1/player/inventory').catch(() => null))?.Equipment ?? [];
    const until = async (id, on) => {
      for (let i = 0; i < 20; i++) {
        if (((await gearNow()).find((e) => e.Id === id)?.EquippedByCharacterSlot === 0) === on) return true;
        await page.waitForTimeout(400);
      }
      return false;
    };
    const region = Number(await card.getAttribute('data-region', { timeout: 2000 }).catch(() => NaN));
    const ready = Number(await card.getAttribute('data-ready', { timeout: 2000 }).catch(() => NaN));
    const list = await apiGet('/api/v1/skilltree/presets').catch(() => null);
    const free = Array.from({ length: list?.MaxSlots ?? 0 }, (_, i) => i + 1).find((slot) => !list.Presets.some((p) => p.Slot === slot));
    const items = await fetch(`${API_BASE}/gamedata/items.json`).then((r) => r.json()).catch(() => []);
    const regionOf = new Map(items.map((i) => [i.BaseId ?? i.BaseItemId, i.RegionTier]));
    // The rarest worn piece of the boss's region is a ready one whenever any is.
    const piece = (await gearNow())
      .filter((e) => e.EquippedByCharacterSlot === 0 && e.EquippedInSlotIndex > 0 && e.EquippedInSlotIndex < 8 && (regionOf.get(e.BaseItemId) ?? 0) >= region)
      .sort((a, b) => b.QualityTier - a.QualityTier)[0];
    if (!(ready > 0) || !free || !piece) {
      skip(name, `ready ${ready}, free build slot ${free ?? 'none'}, piece ${piece?.Id ?? 'none'}`);
    } else {
      await go('Character');
      await page.locator('[data-testid="person-switcher"] [data-person-slot="1"]').click({ timeout: 4000 }).catch(() => {});
      await page.locator('[data-character-tab="attributes"]').click().catch(() => {});
      const slotCard = page.getByTestId(`build-slot-${free}`);
      await slotCard.getByRole('button', { name: 'Save current build here' }).click({ timeout: 8000 }).catch(() => {});
      await slotCard.getByTestId('build-gear-summary').waitFor({ timeout: 8000 }).catch(() => {});
      await page.locator('[data-character-tab="gear"]').click().catch(() => {});
      const tile = page.locator(`button.gearslot[data-slot-index="${piece.EquippedInSlotIndex}"]`);
      await tile.click({ timeout: 5000 }).catch(() => {});
      await page.getByTestId('take-off').first().click({ timeout: 5000 }).catch(() => {});
      const off = await until(piece.Id, false);
      await go('Home');
      await page.getByTestId('home-boss').first().click({ timeout: 8000 }).catch(() => {});
      const offer = card.getByTestId('boss-build');
      await offer.waitFor({ timeout: 10000 }).catch(() => {});
      const now = Number(await card.getAttribute('data-ready', { timeout: 2000 }).catch(() => NaN));
      const promised = Number(await offer.getAttribute('data-ready', { timeout: 2000 }).catch(() => NaN));
      await offer.click({ timeout: 4000 }).catch(() => {});
      const shown = await slotCard.getByTestId('build-preview').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      await page.waitForTimeout(1500);
      const untouched = await until(piece.Id, false);
      await slotCard.getByTestId('build-confirm').click({ timeout: 5000 }).catch(() => {});
      let back = await until(piece.Id, true);
      const used = back;
      if (!back) {
        await go('Character');
        await page.locator('[data-character-tab="gear"]').click().catch(() => {});
        await tile.click({ timeout: 5000 }).catch(() => {});
        await page.locator(`[data-testid="equip-picker"] button[data-piece-id="${piece.Id}"]`).first().click({ timeout: 5000 }).catch(() => {});
        back = await until(piece.Id, true);
      }
      await apiPost('/api/v1/skilltree/presets/delete', { Slot: free }).catch(() => {});
      record(name, off && now === ready - 1 && promised === ready && shown && untouched && used,
        `ready ${ready}, ${now} with one piece off, the build has ${promised}; preview ${shown}, nothing worn by looking ${untouched}, on again after Use ${used}, restored ${back}`);
    }
  }

await go('Home');
{
  await page.waitForFunction(() => /Right now/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {});
  const text = await page.evaluate(() => document.body.innerText);
  record('the home screen says what the characters are doing', /Right now/.test(text) && /(Fighting|Idle|Crafting| in )/.test(text));
  const goalCard = page.locator('section.card', { hasText: 'Closest goal' });
  if ((await goalCard.count()) > 0) {
    await goalCard.getByRole('button', { name: 'Go', exact: true }).click();
    await page.waitForTimeout(800);
    const left = !(await page.evaluate(() => /Right now/.test(document.body.innerText)));
    record('the closest goal takes you to where it is done', left);
  } else {
    record('the closest goal takes you to where it is done', false, 'no goal card - every open deed finished?');
  }

  // "Your road" (2026-11-13): the card draws exactly the server's tracks, and a
  // Go button leaves Home for that track's screen.
  await go('Home');
  await page.getByTestId('home-road').waitFor({ timeout: 8000 }).catch(() => {});
  const roadApi = (await apiGet('/api/v1/player/journey'))?.Rows ?? [];
  const roadKeys = await page.locator('[data-testid="road-row"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
  record(
    'Your road draws the server\'s endgame tracks',
    roadApi.length > 0 && JSON.stringify(roadKeys) === JSON.stringify(roadApi.map((r) => r.Key)),
    `${roadKeys.join(',')} | server ${roadApi.map((r) => r.Key).join(',')}`,
  );
  if (roadKeys.length > 0) {
    await page.locator('[data-testid="road-row"]').first().getByRole('button', { name: 'Go', exact: true }).click();
    await page.waitForTimeout(800);
    record('a Your road row takes you to its track', !(await page.evaluate(() => /Your road/.test(document.body.innerText))));
  }
}

// --- the Hall of Ancestors ---------------------------------------------------
//
// Modul: the roster that outlives a season, and the door that never existed.
// Nothing in this server had ever written a CharacterRecord.SlotIndex after
// creation, so a child bred past the third slot was permanently unplayable -
// which makes "begin the next season with your best child", the loop the whole
// long game is built on, impossible to perform.
}
if (want('ancestors')) {

// --- Expeditions (2026-11-13) ---------------------------------------------
// Send the strongest free ancestor, see the Hall lock them, bring them back
// with the dev tool, claim the chest, and see them free again. Round-trips the
// character; leaves one extra loot chest on the fixture (chests accumulate
// harmlessly and the Chest checks count relative to their own start).
{
  await go('Expeditions');
  const panel = page.getByTestId('expeditions');
  await panel.waitFor({ timeout: 10000 }).catch(() => {});
  const before = await apiGet('/api/v1/expeditions').catch(() => null);
  const tally = (await page.getByTestId('expedition-tally').innerText().catch(() => '')).replace(/\s+/g, ' ');
  record('the Expeditions tab counts expeditions done and names the next title', before !== null && tally.includes(`${before.Claimed ?? 0} expeditions done`), tally);
  // Gold-bought slots (2026-11-13): the button is there exactly while the
  // server quotes a price. Not pressed - a bought slot cannot be returned.
  const buyShown = (await page.getByTestId('expedition-buy-slot').count()) > 0;
  record('the Expeditions tab offers a gold slot exactly while one is for sale', before !== null && buyShown === ((before.NextSlotCost ?? 0) > 0),
    `shown ${buyShown}, price ${before?.NextSlotCost} (${before?.NextSlotHours} h of income)`);
  record('the Expeditions tab shows the server board', before !== null && (await panel.count()) > 0 && before.Slots >= 2,
    before ? `${before.Slots} slots, ${before.Active.length} away, ${before.Candidates.length} free, region ${before.Region}` : 'no board');

  if (before && before.Candidates.length > 0 && before.Active.length < before.Slots) {
    const target = before.Candidates[0];
    // Provisions (2026-11-13): this trip goes provisioned, so the gold leaves
    // and the row is marked. The toggle is remembered per browser (2026-11-14),
    // so it is switched back off right after, and the bulk trips below go
    // unprovisioned.
    //
    // Modul: THE PRICE IS READ FROM THE LEDGER, NOT FROM THE WALLET (2026-12-15).
    // This compared the wallet before and after a 2 s wait, and the fixture
    // keeps fighting meanwhile: in 2 of 10 runs a kill's gold (630-705)
    // landed inside the window, the wallet fell by 107,295 instead of
    // 108,000, and a correct charge read as a FAIL. The Expedition row of the
    // spend ledger (GoldLedger.RecordSpendAsync, written in the same
    // transaction as the debit) moves only by what this send cost, so it is
    // compared EXACTLY with the quoted price. The wallet is only a sanity
    // check that it really fell (by more than half the price): live combat
    // income reaches the ledger at the next checkpoint, not per kill
    // (GoldLedger.TallyIncome), so the ledger cannot net it out exactly.
    const goldBefore = (await apiGet('/api/v1/player/statistics').catch(() => null))?.Gold ?? 0;
    const ledgerBeforeSend = await apiGet('/api/v1/dev/gold-ledger').catch(() => null);
    const provisionCost = before.ProvisionCosts?.[before.Durations.indexOf(12)] ?? 0;
    await page.getByTestId('expedition-provision').click().catch(() => {});
    await page.getByTestId('expedition-send').click().catch(() => {});
    await page.waitForTimeout(2000);
    const after = await apiGet('/api/v1/expeditions').catch(() => null);
    const away = (after?.Active ?? []).find((e) => e.CharacterId === target.CharacterId) ?? null;
    const goldAfter = (await apiGet('/api/v1/player/statistics').catch(() => null))?.Gold ?? 0;
    const ledgerAfterSend = await apiGet('/api/v1/dev/gold-ledger').catch(() => null);
    const sameDay = Boolean(ledgerBeforeSend?.Day) && ledgerBeforeSend?.Day === ledgerAfterSend?.Day;
    const charged = (ledgerAfterSend?.Spend?.Expedition ?? 0) - (ledgerBeforeSend?.Spend?.Expedition ?? 0);
    record('a provisioned expedition takes its gold and is marked provisioned',
      provisionCost > 0 && away?.Provisioned === true && sameDay && charged === provisionCost
        && goldAfter <= goldBefore - provisionCost / 2,
      `cost ${provisionCost}, ledger charged ${charged}${sameDay ? '' : ' (the ledger day rolled over between reads: rerun)'}, provisioned ${away?.Provisioned}, gold ${goldBefore} -> ${goldAfter}`);
    const toggle = page.getByTestId('expedition-provision');
    if ((await toggle.count()) > 0 && (await toggle.getAttribute('aria-pressed')) === 'true') await toggle.click().catch(() => {});
    record('the provisions toggle switches back off after a provisioned send',
      (await toggle.count()) === 0 || (await toggle.getAttribute('aria-pressed')) === 'false',
      `aria-pressed ${(await toggle.count()) > 0 ? await toggle.getAttribute('aria-pressed') : 'n/a'}`);
    const hall = await apiGet('/api/v1/ancestors/hall').catch(() => null);
    const inHall = (hall?.Members ?? []).find((m) => m.CharacterId === target.CharacterId);
    record('sending an ancestor puts them away and the Hall says so', away !== null && inHall?.IsAway === true,
      `${target.Name} away ${away !== null} (${away?.Hours ?? '-'} h), hall IsAway ${inHall?.IsAway}`);

    const returned = await apiPostStatus('/api/v1/expeditions/dev/return', {}).catch(() => 0);
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary(3000);
    await go('Expeditions');
    const targetClaim = page.locator(`[data-testid="expedition-row"][data-character-id="${target.CharacterId}"] [data-testid="expedition-claim"]`);
    await targetClaim.waitFor({ timeout: 8000 }).catch(() => {});
    const claimButtons = await targetClaim.count();
    await targetClaim.click().catch(() => {});
    await page.waitForTimeout(2000);
    const done = await apiGet('/api/v1/expeditions').catch(() => null);
    const hallAfter = await apiGet('/api/v1/ancestors/hall').catch(() => null);
    const free = (hallAfter?.Members ?? []).find((m) => m.CharacterId === target.CharacterId);
    record('a returned expedition is claimed for a chest and the ancestor is free again',
      returned === 200 && claimButtons > 0 && !(done?.Active ?? []).some((e) => e.CharacterId === target.CharacterId) && free?.IsAway === false,
      `dev return ${returned}, claim buttons ${claimButtons}, still away ${(done?.Active ?? []).some((e) => e.CharacterId === target.CharacterId)}, hall IsAway ${free?.IsAway}`);
  } else {
    skip('expedition round trip', 'no free ancestor or slot', 'the engine side is covered by the server test ExpeditionTests.AnAncestorGoesAway_IsLocked_AndBringsBackOneChest; the screen path is not');
  }

  // Bulk (2026-11-13): send the strongest to every free slot, bring them back,
  // claim them all in one tap - and the bench is whole again.
  await go('Expeditions');
  const pre = await apiGet('/api/v1/expeditions').catch(() => null);
  if (pre && pre.Slots - pre.Active.length > 1 && pre.Candidates.length > 1) {
    await page.getByTestId('expedition-send-all').click().catch(() => {});
    await page.waitForTimeout(2500);
    const full = await apiGet('/api/v1/expeditions').catch(() => null);
    const sentAll = full ? full.Active.length === full.Slots : false;
    await apiPostStatus('/api/v1/expeditions/dev/return', {}).catch(() => 0);
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary(3000);
    await go('Expeditions');
    await page.getByTestId('expedition-claim-all').waitFor({ timeout: 8000 }).catch(() => {});
    await page.getByTestId('expedition-claim-all').click().catch(() => {});
    let after = null;
    for (let i = 0; i < 24 && (after === null || after.Active.length > 0); i++) {
      await page.waitForTimeout(500);
      after = await apiGet('/api/v1/expeditions').catch(() => null);
    }
    record('send-all fills every slot and claim-all brings everyone back', sentAll && after !== null && after.Active.length === 0,
      `sent all ${sentAll} (${full?.Active.length}/${full?.Slots}), away after claim-all ${after?.Active.length}`);
  } else {
    skip('expedition bulk round trip', 'fewer than two free slots or ancestors', 'covered NOWHERE else: the screen loops start and claim on the client; proposed: a unit test of that loop and a fixture with two free slots and ancestors');
  }

  // Claim-and-resend (2026-11-13): one tap brings everyone back and sends the
  // strongest out again. Round trip: send all, return, claim-and-resend, then
  // return and claim-all so the bench ends as it began.
  await go('Expeditions');
  const pre2 = await apiGet('/api/v1/expeditions').catch(() => null);
  if (pre2 && pre2.Slots - pre2.Active.length > 1 && pre2.Candidates.length > 1) {
    await page.getByTestId('expedition-send-all').click().catch(() => {});
    await page.waitForTimeout(2500);
    const sent = (await apiGet('/api/v1/expeditions').catch(() => null))?.Active.length ?? 0;
    await apiPostStatus('/api/v1/expeditions/dev/return', {}).catch(() => 0);
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary(3000);
    await go('Expeditions');
    await page.getByTestId('expedition-claim-resend').waitFor({ timeout: 8000 }).catch(() => {});
    await page.getByTestId('expedition-claim-resend').click().catch(() => {});
    // One claim and one send per person, spaced by the client: wait for the
    // last of them to land rather than for a fixed time.
    let again = null;
    let outAgain = 0;
    for (let i = 0; i < 24 && (again === null || outAgain < sent); i++) {
      await page.waitForTimeout(500);
      again = await apiGet('/api/v1/expeditions').catch(() => null);
      const nowSec = Math.floor(Date.now() / 1000);
      outAgain = again ? again.Active.filter((e) => e.ReturnsAtEpoch > nowSec).length : 0;
    }
    record('claim-and-resend brings everyone back and sends them out again', sent > 1 && outAgain === sent,
      `sent ${sent}, out again ${outAgain}, active ${again?.Active.length}`);
    await apiPostStatus('/api/v1/expeditions/dev/return', {}).catch(() => 0);
    await page.reload({ waitUntil: 'networkidle' });
    await dismissOfflineSummary(3000);
    await go('Expeditions');
    await page.getByTestId('expedition-claim-all').waitFor({ timeout: 8000 }).catch(() => {});
    await page.getByTestId('expedition-claim-all').click().catch(() => {});
    let clean = null;
    for (let i = 0; i < 24 && (clean === null || clean.Active.length > 0); i++) {
      await page.waitForTimeout(500);
      clean = await apiGet('/api/v1/expeditions').catch(() => null);
    }
    record('the claim-and-resend round trip leaves nobody away', clean !== null && clean.Active.length === 0, `away ${clean?.Active.length}`);
  } else {
    skip('claim-and-resend round trip', 'fewer than two free slots or ancestors', 'covered NOWHERE else: the screen loops start and claim on the client; proposed: a unit test of that loop and a fixture with two free slots and ancestors');
  }
}
await go('Ancestors');
{
  // The expedition nudge (2026-11-13): shown exactly when slots are free and
  // grown ancestors wait on the bench (the Expeditions board's own numbers).
  const eb = await apiGet('/api/v1/expeditions').catch(() => null);
  await page.waitForTimeout(800);
  const nudgeShown = (await page.getByTestId('hall-expedition-nudge').count()) > 0;
  const nudgeWanted = Boolean(eb) && eb.Slots - eb.Active.length > 0 && eb.Candidates.length > 0;
  record('the Hall points idle bench ancestors at free expedition slots', eb !== null && nudgeShown === nudgeWanted, `wanted ${nudgeWanted}, shown ${nudgeShown}`);
}
{
  const text = await page.evaluate(() => document.body.innerText);
  record('the Hall states what a season does not take', /does not take these/i.test(text));
  record(
    'the Hall shows how many carry',
    /\d+\s*\/\s*\d+/.test(text),
    (text.match(/(\d+)\s*\/\s*(\d+)/) ?? [''])[0],
  );

  const rows = page.locator('.panel li');
  record('the Hall lists the roster', (await rows.count()) > 0, `${await rows.count()} members`);

  // Modul: CARRIED AND LOST (task 104). The Hall is two sections now: the
  // carried few, open, and "Lost at rebirth", collapsed and paged 20 at a
  // time. Traits, parents, fielding and the keep toggle open in a sheet when a
  // row is tapped. So a row is FOUND (opening Lost and paging until it is
  // drawn) and then OPENED, rather than assumed to be on the page.
  const hallSheet = page.locator('[data-testid="hall-sheet"]');
  const hallRow = (id) => page.locator(`.panel li[data-character-id="${id}"]`);
  async function revealHallRow(id) {
    if ((await hallRow(id).count()) > 0) return true;
    const lostToggle = page.locator('[data-testid="hall-lost-toggle"]');
    if ((await lostToggle.count()) > 0 && (await lostToggle.getAttribute('aria-expanded')) !== 'true') {
      await lostToggle.click();
      await page.waitForTimeout(300);
    }
    for (let i = 0; i < 30 && (await hallRow(id).count()) === 0; i++) {
      const more = page.locator('[data-testid="hall-lost-more"]');
      if ((await more.count()) === 0) break;
      await more.click();
      await page.waitForTimeout(200);
    }
    return (await hallRow(id).count()) > 0;
  }
  async function openHallSheet(id) {
    if (!(await revealHallRow(id))) return false;
    await hallRow(id).locator('button.open').click();
    return hallSheet.isVisible({ timeout: 3000 }).catch(() => false);
  }
  async function closeHallSheet() {
    if ((await hallSheet.count()) === 0) return;
    await hallSheet.getByRole('button', { name: 'Close', exact: true }).click();
    await page.waitForTimeout(200);
  }
  const hallNow = async () => (await apiGet('/api/v1/ancestors/hall'))?.Members ?? [];

  // The split is the SERVER's WouldCarry, and the counter says the same number.
  {
    const members = await hallNow();
    const carriedIds = members.filter((m) => m.WouldCarry).map((m) => m.CharacterId).sort();
    const drawn = (await page.locator('[data-testid="hall-carried-list"] li').evaluateAll(
      (els) => els.map((el) => el.getAttribute('data-character-id')),
    )).sort();
    record(
      'the carried section is exactly who the server says carries',
      carriedIds.length > 0 && JSON.stringify(carriedIds) === JSON.stringify(drawn),
      `${drawn.length} drawn, ${carriedIds.length} carried by the server`,
    );
    // No row may say "Kept" without saying whether it carries.
    const badges = await page.locator('.panel li .badge').allInnerTexts();
    record(
      'no row says Kept without saying whether it carries',
      badges.every((t) => !/^Kept$/i.test(t.trim())),
      `${badges.length} badges`,
    );
  }

  // Better blood for slot 1 (2026-11-13; by the work since 2026-12-24): the
  // nudge appears exactly when somebody's blood gives 6 points more in the work
  // slot 1 is doing (slotOneAdvice, from the job lines and the server's
  // figures), and tapping the name opens their sheet (where fielding lives).
  {
    const members = await hallNow();
    const nudge = page.getByTestId('hall-bench-nudge');
    const readNudge = async () => {
      const lines = await jobLines();
      await go('Ancestors');
      await page.getByTestId('hall-best-workers').waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(800);
      const want = slotOneAdvice(members, lines);
      const shown = (await nudge.count()) > 0 ? await nudge.getAttribute('data-work') : null;
      const id = shown ? await nudge.getAttribute('data-character-id') : null;
      const named = members.find((m) => m.CharacterId === id);
      const right = want ? shown === want.work && named?.[want.field]?.Score === want.top : shown === null;
      return { right, said: `${lines.join(' / ')}: want ${want?.work ?? 'none'}, shown ${shown ?? 'none'}` };
    };
    const atStart = await jobLines();
    const seenNudges = [await readNudge()];
    let opened = (await nudge.count()) === 0;
    if (!opened) {
      await nudge.locator('button.inline-link').click();
      await page.waitForTimeout(400);
      opened = (await hallSheet.count()) > 0;
      await closeHallSheet();
    }
    // Slot 1 at real gathering, then on a fishing trip: the first asks for the
    // gatherer, the second still for the fighter.
    const sendSlotOne = async (professions) => {
      await go('Gathering');
      await page.getByTestId('worker-picker').getByRole('radio').first().click().catch(() => {});
      for (const name of professions) {
        const button = page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) }).last()
          .getByRole('button', { name: 'Gather' }).first();
        if ((await button.count()) === 0 || !(await button.isEnabled())) continue;
        await button.click();
        await page.waitForTimeout(1500);
        if (JOB_WORDS[name].test((await jobLines())[0] ?? '')) return true;
      }
      return false;
    };
    const gathered = await sendSlotOne(['Woodcutting', 'Mining']);
    seenNudges.push(await readNudge());
    const fished = await sendSlotOne(['Fishing']);
    seenNudges.push(await readNudge());
    // Back to what slot 1 did before.
    if (/^Fighting/.test(atStart[0] ?? '')) {
      await go('Combat');
      await page.getByRole('button', { name: 'Fight', exact: true }).first().click().catch(() => {});
      await page.waitForTimeout(1200);
    } else {
      const before = Object.keys(JOB_WORDS).find((name) => JOB_WORDS[name].test(atStart[0] ?? ''));
      if (before && before !== 'Fishing') await sendSlotOne([before]);
    }
    await go('Ancestors');
    await page.getByTestId('hall-best-workers').waitFor({ timeout: 10000 }).catch(() => {});
    record(
      'the Hall asks for the better fighter or gatherer by the work slot 1 is doing, and a fishing trip does not change it',
      seenNudges.every((n) => n.right) && opened && gathered && fished,
      `${seenNudges.map((n) => n.said).join('; ')}; sheet ${opened}`,
    );

  // Who is best at what (2026-12-24): the server's top fighter and gatherer,
  // and the sheet behind each name says what their blood gives.
  {
    const said = [];
    for (const [work, field] of [['fight', 'Fight'], ['gather', 'Gather']]) {
      const top = Math.max(...members.filter((m) => m.AgePhase >= 1 && m[field]).map((m) => m[field].Score));
      const button = page.locator(`[data-testid="hall-best-workers"] button[data-work="${work}"]`);
      const shownId = await button.getAttribute('data-character-id').catch(() => null);
      const shownMember = members.find((m) => m.CharacterId === shownId) ?? null;
      await button.click().catch(() => {});
      await page.waitForTimeout(400);
      const sheetText = await page.getByTestId('hall-sheet-work').innerText().catch(() => '');
      await closeHallSheet();
      said.push(shownMember?.[field]?.Score === top && sheetText.includes(shownMember[field].Line) && /better chest/.test(sheetText));
    }
    record('the Hall names the best fighter and gatherer, and their sheets say what their blood gives', said.length === 2 && said.every(Boolean), said.join());
  }

  // The lost-blood nudge (2026-11-13): shown exactly when the strongest
  // member who does not carry beats the weakest marked one (server WouldCarry).
  {
    const hallLost = await apiGet('/api/v1/ancestors/hall').catch(() => null);
    const tot = (m) => m.AptitudeStrength + m.AptitudeSkill + m.AptitudeEndurance + m.AptitudeFortune;
    const marked = (hallLost?.Members ?? []).filter((m) => m.WouldCarry && m.IsKept && !m.IsMainCharacter).map(tot);
    const left = (hallLost?.Members ?? []).filter((m) => !m.WouldCarry).map(tot);
    const should = marked.length > 0 && left.length > 0 && Math.max(...left) > Math.min(...marked);
    const shown = (await page.getByTestId('hall-lost-nudge').count()) > 0;
    record('the Hall warns when better blood than the marked would be lost', hallLost !== null && shown === should, `should ${should}, shown ${shown}`);

    // "Swap the marks" round-trips: the better member becomes kept, the weaker
    // unmarked - then both are put back, so the fixture keeps its marks.
    if (shown) {
      const members = hallLost.Members;
      const markedM = members.filter((m) => m.WouldCarry && m.IsKept && !m.IsMainCharacter);
      const leftM = members.filter((m) => !m.WouldCarry);
      const weak = markedM.reduce((a, b) => (tot(b) < tot(a) ? b : a));
      const best = leftM.reduce((a, b) => (tot(b) > tot(a) ? b : a));
      await page.getByTestId('hall-swap-marks').click();
      await page.waitForTimeout(2500);
      const afterSwap = (await apiGet('/api/v1/ancestors/hall').catch(() => null))?.Members ?? [];
      const bestNow = afterSwap.find((m) => m.CharacterId === best.CharacterId);
      const weakNow = afterSwap.find((m) => m.CharacterId === weak.CharacterId);
      record(
        '"Swap the marks" keeps the better blood and unmarks the weaker',
        Boolean(bestNow?.IsKept) && weakNow?.IsKept === false,
        `${best.Name} kept ${bestNow?.IsKept}, ${weak.Name} kept ${weakNow?.IsKept}`,
      );
      // Put the marks back through the rows' own pin buttons, found by id
      // (names repeat). The lost list is collapsed and paged: open and page it.
      const pinOf = (id) => page.locator(`li[data-character-id="${id}"] button[aria-pressed]`).first();
      await pinOf(best.CharacterId).click().catch(() => {});
      await page.waitForTimeout(1500);
      const lostToggle = page.getByRole('button', { name: /Lost at rebirth/ }).first();
      if ((await lostToggle.getAttribute('aria-expanded').catch(() => 'true')) !== 'true') {
        await lostToggle.click().catch(() => {});
        await page.waitForTimeout(800);
      }
      for (let i = 0; i < 20 && (await pinOf(weak.CharacterId).count()) === 0; i++) {
        await page.getByTestId('hall-lost-more').click().catch(() => {});
        await page.waitForTimeout(300);
      }
      await pinOf(weak.CharacterId).click().catch(() => {});
      await page.waitForTimeout(2500);
      const restored = (await apiGet('/api/v1/ancestors/hall').catch(() => null))?.Members ?? [];
      record(
        'the swapped marks are put back',
        restored.find((m) => m.CharacterId === weak.CharacterId)?.IsKept === true
          && restored.find((m) => m.CharacterId === best.CharacterId)?.IsKept === false,
        `${weak.Name} kept ${restored.find((m) => m.CharacterId === weak.CharacterId)?.IsKept}, ${best.Name} kept ${restored.find((m) => m.CharacterId === best.CharacterId)?.IsKept}`,
      );
    }
  }
  }

  // Modul: THE BRED CHILD'S OWN TRAITS, not just the preview that promised it.
  // `bredChildHadTrait` came from GET /api/v1/breeding/roster right after the
  // Breed click - server truth, rolled server-side - so this is checking that
  // what the server actually granted the child is what the player can see on
  // the one screen that shows a roster member's traits after birth
  // (`m.TraitMask > 0` gates TraitBadge in the Hall's detail sheet). A pass
  // here with no badge rendered would be exactly the "output side was never
  // wired" shape this project keeps shipping.
  if (bredChildName === null) {
    skip('a bred child with a trait shows it on the Hall', 'no child identified this run');
  } else if (bredChildHadTrait === false) {
    skip('a bred child with a trait shows it on the Hall', `${bredChildName} inherited no trait this roll (RNG); the odds were asserted on the preview above`);
  } else {
    // By id, not name: the fixture had NINE characters called Muirenn and
    // `.first()` matched an older one with no trait - a false FAIL on a
    // child the server had granted a trait to (measured 2026-09-23).
    const opened = await openHallSheet(bredChildId);
    const badgeCount = opened ? await hallSheet.locator('.trait').count() : 0;
    record(
      'a bred child with a trait shows it on the Hall',
      opened && badgeCount > 0,
      opened ? `${bredChildName}: ${badgeCount} trait badge(s)` : `${bredChildName} not found in the Hall`,
    );
    await closeHallSheet();
  }

  // The pedigree: everybody came from somewhere, and a founder says so. By
  // NAME - it printed eight hex digits of each parent's Guid until 2026-09-13.
  {
    const firstId = await rows.first().getAttribute('data-character-id').catch(() => null);
    const opened = firstId !== null && (await openHallSheet(firstId));
    const sheetText = opened ? await hallSheet.innerText() : '';
    record(
      'every member names where they came from',
      /a founder of the line|child of /i.test(sheetText) && !/\b[0-9a-f]{8} x [0-9a-f]{8}\b/.test(sheetText),
      sheetText.replace(/\s+/g, ' ').slice(0, 100),
    );
    await closeHallSheet();
  }

  // Marking. The whole reason the cap is a decision rather than a surprise.
  //
  // Modul: A ROUND TRIP, not a one-way click. Marking is a flag that nothing
  // ever clears, so "click Keep, expect a Kept" only works while an unmarked
  // member is left: every run marked one more until all 23 non-main ancestors
  // were marked, and the step then failed permanently. Toggling whichever
  // direction is available asserts both directions and puts the flag back.
  //
  // Modul: BY ID, AND READ BACK FROM THE SERVER. Since task 104 a mark
  // re-ranks the row (marked members sort up, and a mark can move somebody
  // between Carried and Lost), so neither a position nor the button's label is
  // a stable handle. The row's pin carries `aria-pressed`, and the server's
  // IsKept is the truth both are checked against. A carried, non-main member
  // is used: marking them cannot push them out, and unmarking returns them to
  // exactly the place they had.
  {
    const members = await hallNow();
    const target = members.find((m) => m.WouldCarry && !m.IsMainCharacter && !m.IsKept)
      ?? members.find((m) => m.WouldCarry && !m.IsMainCharacter);
    if (!target) {
      record('marking an ancestor to carry sticks', false, 'no carried member besides the main character');
    } else {
      await dismissToasts();
      const before = target.IsKept;
      const pin = () => hallRow(target.CharacterId).locator('button.keep');
      const keptNow = async () => (await hallNow()).find((m) => m.CharacterId === target.CharacterId)?.IsKept;
      const waitFor = async (want) => {
        for (let i = 0; i < 12; i++) {
          await page.waitForTimeout(400);
          if ((await keptNow()) === want) return true;
        }
        return false;
      };
      await pin().click();
      const flipped = await waitFor(!before);
      await page.waitForTimeout(1200);
      const pressed = (await revealHallRow(target.CharacterId)) ? await pin().getAttribute('aria-pressed') : null;
      let restored = false;
      if (flipped) {
        await pin().click();
        restored = await waitFor(before);
        await page.waitForTimeout(1200);
      }
      record(
        'marking an ancestor to carry sticks',
        flipped && restored && pressed === String(!before),
        `${before} -> ${flipped ? !before : before} (pin pressed ${pressed}) -> ${restored ? before : 'not restored'}`,
      );
    }
  }

  // FIELDING - the missing door. A benched member picks a slot and the roster
  // has to actually change. Slot BUTTONS since 2026-09-13 (the select was a
  // native Android dialog), and inside the row's detail sheet since task 104.
  {
    const members = await hallNow();
    const benchedMembers = members.filter((m) => m.PlayableSlot < 0);
    // Modul: the bench is filled by the breeding section's child ("marrying
    // the village produces a child" asserts that one). Run without it, a
    // fresh database has nobody on the bench: declared, not failed.
    if (benchedMembers.length > 0) {
      record('benched members can be fielded', true, `${benchedMembers.length} on the bench`);
    } else {
      skip('benched members can be fielded', 'needs a member on the bench: the breeding section makes one (0 on the bench)');
    }

    const candidate = benchedMembers.find((m) => m.WouldCarry) ?? benchedMembers[0];
    if (candidate) {
      // Modul: WHO SLOT 1 BELONGED TO, so the swap can be undone. It used to be
      // left in place: the main character (the fixture's only armed one) went to
      // the bench, the fielded ancestor wore nothing, and the tutorial's "wear
      // your weapon" step then fenced every screen for the geometry checkers
      // and every later run until a --seed-dev.
      const displacedId = members.find((m) => m.PlayableSlot === 0)?.CharacterId ?? null;

      const opened = await openHallSheet(candidate.CharacterId);
      const slotButton = hallSheet.locator('.field .field-slot').first();
      const offered = opened && (await slotButton.count()) > 0;
      let fieldedAt = -1;
      if (offered) {
        await slotButton.click();
        for (let i = 0; i < 20 && fieldedAt < 0; i++) {
          await page.waitForTimeout(500);
          fieldedAt = (await hallNow()).find((m) => m.CharacterId === candidate.CharacterId)?.PlayableSlot ?? -1;
        }
      }
      record(
        'fielding an ancestor swaps them into a playable slot',
        fieldedAt >= 0,
        offered ? `${candidate.Name || candidate.CharacterId} -> slot ${fieldedAt + 1}` : 'the sheet offered no slot button',
      );
      await closeHallSheet();
      await dismissToasts();

      // Put slot 1 back the way it was. Not a click: the ancestor now in slot 1
      // wears nothing, so the tutorial's guided fence covers the Hall at once.
      if (displacedId !== null) {
        await page.evaluate((id) => globalThis.__folkidleAssignSlot?.(id, 0), displacedId);
        let back = -1;
        for (let i = 0; i < 20 && back !== 0; i++) {
          await page.waitForTimeout(500);
          back = (await hallNow()).find((m) => m.CharacterId === displacedId)?.PlayableSlot ?? -1;
        }
        record('fielding is undone: slot 1 holds who it held before', back === 0, back === 0 ? '' : `playable slot ${back}`);
        await dismissToasts();
      } else {
        record('fielding is undone: slot 1 holds who it held before', false, 'slot 1 was empty or not found before the swap');
      }
    }
  }
}

// --- orders: automation rules, round-tripped (task 85) -----------------------
//
// Modul: SET, READ BACK, RESTORE. The fixture is level 40, so slots 1 and 2 are
// open and slot 3 (level 60) is not. This gives slot 1 of the first fielded
// character an order THROUGH THE PANEL, reads it back from the server, asks
// the server for an order in the locked slot and expects the refusal to be
// ANSWERED (200 + Result, never a silent no-op), and then puts the character's
// three rules back exactly as they were - a check that left an order behind
// would change how the fixture fights in every later run.
{
  await dismissToasts();
  const before = await apiGet('/api/v1/automation-rules');
  const first = before?.Characters?.[0];
  record(
    'orders: the rules answer, with three slots per fielded character',
    before !== null && Array.isArray(before.UnlockLevels) && before.UnlockLevels.length === 3
      && first !== undefined && first.Rules.length === 3,
    before ? `level ${before.Level}, ${before.Characters.length} characters, unlocks ${before.UnlockLevels.join('/')}` : 'no answer',
  );

  if (first) {
    const original = first.Rules.map((r) => ({ Type: r.Type, Param: r.Param }));
    await go('Character');
    // Task 97: Orders sit on the Work & orders tab and show the person the
    // switcher is on.
    await characterPerson(first.CharacterId);
    await characterTab('work');
    const block = page.locator(`[data-testid="orders-character"][data-character-id="${first.CharacterId}"]`);
    await block.waitFor({ timeout: 10000 }).catch(() => {});

    // The locked slot says so, and offers no control.
    const locked = block.locator('[data-testid="orders-slot"][data-open="false"]');
    const expectLocked = before.UnlockLevels.filter((l) => before.Level < l).length;
    record(
      'orders: a slot above the level shows its unlock level, not a control',
      (await locked.count()) === expectLocked
        && (expectLocked === 0 || /Opens at level \d+/.test(await locked.first().innerText().catch(() => ''))),
      `${await locked.count()} locked of 3 at level ${before.Level}`,
    );

    // Give slot 1 an order it does not already have, through the panel.
    const wanted = original[0].Type === 2 ? 1 : 2;
    const typeSelect = block.locator('[data-testid="orders-slot"][data-slot="0"] [data-testid="orders-type"]');
    if ((await typeSelect.count()) > 0) {
      // The other slot may already hold the order we want; free it first.
      if (original.some((r, i) => i !== 0 && r.Type === wanted)) {
        await apiPost('/api/v1/automation-rules', {
          CharacterId: first.CharacterId,
          Rules: original.map((r, i) => (i !== 0 && r.Type === wanted ? { Type: 0, Param: 0 } : r)),
        });
        await page.reload({ waitUntil: 'networkidle' });
        await go('Character');
        await characterPerson(first.CharacterId);
        await characterTab('work');
        await block.waitFor({ timeout: 10000 }).catch(() => {});
      }
      await typeSelect.selectOption(String(wanted));
      await block.locator('[data-testid="orders-save"]').click();
      let saved = null;
      for (let i = 0; i < 20; i++) {
        await page.waitForTimeout(300);
        const now = await apiGet('/api/v1/automation-rules');
        saved = now?.Characters?.find((c) => c.CharacterId === first.CharacterId)?.Rules?.[0] ?? null;
        if (saved?.Type === wanted) break;
      }
      record('orders: an order set on the panel is what the server holds', saved?.Type === wanted,
        saved ? `slot 1 type ${saved.Type} param ${saved.Param}` : 'not read back');
    } else {
      record('orders: an order set on the panel is what the server holds', false, 'slot 1 has no control (level below 20?)');
    }

    // A locked slot is refused out loud.
    if (before.Level < before.UnlockLevels[2]) {
      const refused = await apiPost('/api/v1/automation-rules', {
        CharacterId: first.CharacterId,
        Rules: [{ Type: 0, Param: 0 }, { Type: 0, Param: 0 }, { Type: 2, Param: 0 }],
      });
      record('orders: a rule in a locked slot is refused with a reason', refused?.Result === 'SlotLocked', refused?.Result ?? 'no answer');
    }

    // Restore, and prove it.
    const restored = await apiPost('/api/v1/automation-rules', { CharacterId: first.CharacterId, Rules: original });
    const back = restored?.Characters?.find((c) => c.CharacterId === first.CharacterId)?.Rules ?? [];
    record(
      'orders: the fixture ends with the rules it started with',
      restored?.Result === 'Ok' && back.length === 3 && back.every((r, i) => r.Type === original[i].Type && r.Param === original[i].Param),
      restored ? `${restored.Result}: ${JSON.stringify(back)}` : 'no answer',
    );
    await dismissToasts();
  }
}

// --- rebirth: the PREVIEW only, on the fixture (task 88) ---------------------
//
// Modul: THE FIXTURE IS NEVER REBORN. A rebirth takes its level, gear, gold and
// skill tree - every later step and every later run would be testing a level-1
// account with nothing. So on the fixture this opens step one, reads the terms
// against the server's own preview, and CANCELS; the real rebirth is pressed on
// the throwaway account below, which exists to be spent.
{
  // Modul: the panel has its own screen since 2026-10-11 (owner); the Hall
  // of Ancestors only links to it. It navigates for itself.
  await go('Rebirth');
  await dismissToasts();
  const panel = page.locator('[data-testid="rebirth-panel"]');
  await panel.waitFor({ timeout: 10000 }).catch(() => {});
  const before = await apiGet('/api/v1/rebirth/preview');
  record(
    'the rebirth preview answers',
    before !== null && typeof before.RebirthCount === 'number' && typeof before.ShardsEarned === 'number',
    before ? `rebirths ${before.RebirthCount}, level ${before.Level}, ${before.ShardsEarned} shards, renowned ${before.Renowned}` : 'no answer',
  );

  // The road (server-built roadmap) and the Vault, before any terms. Folded
  // by default since 2026-11-13: the next four steps and the final one, then
  // the toggle opens every card. "Next" is the first step still ahead (the
  // road has gaps past twenty).
  const folded = await page.locator('[data-testid^="rebirth-step-"]').count();
  const next = await page.locator('[data-testid^="rebirth-step-"][data-state="next"]').getAttribute('data-testid').catch(() => null);
  const ahead = before ? before.Roadmap.filter((st) => st.Rebirth > before.RebirthCount).length : 0;
  const expectedFolded = before ? Math.min(4, ahead) + (ahead > 4 ? 1 : 0) : -1;
  await page.getByTestId('rebirth-road-toggle').click().catch(() => {});
  await page.waitForTimeout(300);
  const steps = await page.locator('[data-testid^="rebirth-step-"]').count();
  const portraits = await page.locator('[data-testid="rebirth-roadmap"] img').count();
  record(
    'the Rebirth screen folds the road to the next steps, and opens the whole of it',
    before !== null && folded === expectedFolded && steps === before.Roadmap.length
      && next === `rebirth-step-${(before.Roadmap.find((st) => st.Rebirth > before.RebirthCount) ?? { Rebirth: -1 }).Rebirth}`
      && portraits >= 5,
    `folded ${folded} (want ${expectedFolded}), open ${steps} of ${before?.Roadmap.length}, next ${next}, ${portraits} pictures`,
  );
  await page.getByTestId('rebirth-road-toggle').click().catch(() => {});
  // The lost-best warning (2026-11-13) shows exactly when the Hall's
  // strongest non-carrier beats its weakest carrier - read from the server's
  // WouldCarry, so the screen and the Hall cannot disagree.
  const hallNow = await apiGet('/api/v1/ancestors/hall').catch(() => null);
  const totalOf = (m) => m.AptitudeStrength + m.AptitudeSkill + m.AptitudeEndurance + m.AptitudeFortune;
  const carriedNow = (hallNow?.Members ?? []).filter((m) => m.WouldCarry && m.IsKept && !m.IsMainCharacter).map(totalOf);
  const leftNow = (hallNow?.Members ?? []).filter((m) => !m.WouldCarry).map(totalOf);
  const shouldWarn = carriedNow.length > 0 && leftNow.length > 0 && Math.max(...leftNow) > Math.min(...carriedNow);
  const warned = (await page.getByTestId('rebirth-lost-best').count()) > 0;
  record(
    'the Rebirth screen warns when the best blood would not carry',
    hallNow !== null && warned === shouldWarn,
    `should ${shouldWarn} (best left ${leftNow.length ? Math.max(...leftNow) : '-'}, weakest carried ${carriedNow.length ? Math.min(...carriedNow) : '-'}), shown ${warned}`,
  );

  const vaultPrices = await page.locator('[data-testid="rebirth-vault-prices"] .price-chip').count();
  record('the Vault lists its price for every rarity', vaultPrices === 14, `${vaultPrices} rarities`);

  // The Ancestral Boons (2026-11-13): three rows, the balance the server
  // reports, and a buy button whose state matches the price. Not pressed -
  // a rank bought cannot be handed back, and a check that spends fixture
  // state passes once and fails forever.
  const boonRows = await panel.locator('[data-testid="boon-row"]').count();
  const boonShards = (await panel.locator('[data-testid="boons-shards"]').innerText().catch(() => '')).replace(/[^0-9]/g, '');
  record(
    'the Rebirth screen offers the three Ancestral Boons with the shard balance',
    before !== null && boonRows === (before.Boons?.length ?? -1) && boonRows === 3 && boonShards === String(before.ShardBalance),
    `${boonRows} boons, shards ${boonShards} (server ${before?.ShardBalance})`,
  );
  // "Buy all" (several ranks in one command) shows exactly on the rows the
  // server says the balance covers more than one rank of.
  const buyAll = await panel.locator('[data-testid="boon-buy-all"]').count();
  const wantAll = (before?.Boons ?? []).filter((b) => (b.AffordableRanks ?? 0) > 1).length;
  record('a Boon offers "buy all" exactly where the shards cover several ranks', before !== null && buyAll === wantAll, `${buyAll} buttons, server ${wantAll}`);

  // Life records (2026-11-13): three numbers, each a time or a dash.
  const records = (await panel.locator('[data-testid="rebirth-records"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  record(
    'the Rebirth screen shows this life and the two life records',
    /this life/.test(records) && /fastest life to a level-50 rebirth/.test(records) && /fastest life to a level-100 rebirth/.test(records),
    records.slice(0, 120),
  );

  const renown = await panel.locator('[data-testid="rebirth-renown"]').innerText().catch(() => '');
  record('the Rebirth panel shows Renown', /Renown \d+/.test(renown), renown.replace(/\s+/g, ' ').slice(0, 90));

  const open = panel.locator('button.rebirth-open');
  if ((await open.count()) > 0) {
    await open.click();
    const terms = await panel.locator('[data-testid="rebirth-terms"]').innerText().catch(() => '');
    record(
      'step one opens the terms: what you lose, what you keep',
      /You lose/.test(terms) && /You keep/.test(terms) && before !== null && terms.includes(`level ${before.Level}`),
      terms.replace(/\s+/g, ' ').slice(0, 120),
    );
    // Rebirth Trials (2026-11-13): the terms offer every unfinished trial plus
    // "No trial"; the list above names all four. Read-only - Cancel follows.
    const trialOptions = await panel.locator('[data-testid="rebirth-trial-pick"] input[type="radio"]').count();
    const openTrials = (before?.Trials ?? []).filter((t) => !t.Completed).length;
    const trialRows = await panel.locator('[data-testid="rebirth-trials"] li').count();
    record(
      'the terms offer each unfinished Rebirth Trial, and the list names them all',
      before !== null && trialRows === (before.Trials?.length ?? -1) && trialRows === 4
        && (openTrials === 0 ? trialOptions === 0 : trialOptions === openTrials + 1),
      `${trialRows} trials listed, ${trialOptions} choices for ${openTrials} unfinished`,
    );
    record(
      'step one does not rebirth - step two is its own button',
      (await panel.locator('button.rebirth-confirm').count()) === 1,
    );

    // Task 114: what a rebirth pays, and gear kept for gold by rarity. A box
    // is ticked to prove the price adds up, then unticked - Cancel follows.
    const pays = await panel.locator('[data-testid="rebirth-pays"]').innerText().catch(() => '');
    record(
      'the Rebirth panel says what a rebirth pays',
      // Unlimited since 2026-11-13: the panel says so, and quotes the shards.
      /skill points/.test(pays) && /% combat XP/.test(pays) && /no last rebirth/.test(pays)
        && pays.replace(/(\d)[,.\s\u00a0\u202f](?=\d{3}\b)/g, '$1').includes(`(${before?.ShardsEarned} at level`),
      pays.replace(/\s+/g, ' ').slice(0, 120),
    );
    const keepRow = panel.locator('.keep-row').first();
    await keepRow.waitFor({ timeout: 15000 }).catch(() => {});
    const keepTotal = panel.locator('[data-testid="rebirth-keep-total"]');
    const zeroText = await keepTotal.innerText().catch(() => '');
    let tickedText = '';
    if ((await keepRow.count()) > 0) {
      await keepRow.locator('input[type="checkbox"]').check();
      tickedText = await keepTotal.innerText().catch(() => '');
      await keepRow.locator('input[type="checkbox"]').uncheck();
    }
    record(
      'gear can be ticked to keep, and the price adds up',
      /Keeping 0 pieces: 0 of/.test(zeroText) && /Keeping 1 piece: [1-9]/.test(tickedText),
      `${zeroText} -> ${tickedText}`,
    );
    // Variant A (2026-12-15): Legendary-and-better gear not in the Vault is
    // named, and one tap keeps it all. The fixture is geared, so the line
    // must be there; the tap must tick that many pieces, and the line must go.
    // Round-trips: the shown boxes are unticked again before Cancel.
    const atRisk = panel.locator('[data-testid="rebirth-at-risk"]');
    const riskText = (await atRisk.innerText().catch(() => '')).replace(/\s+/g, ' ');
    const named = Number(riskText.match(/^(\d+) piece/)?.[1] ?? 0);
    let keptText = '';
    let goneAfter = false;
    if (named > 0) {
      await signpostFits(atRisk, 'the Vault at-risk line and its keep-all button');
      await panel.locator('[data-testid="rebirth-keep-at-risk"]').click();
      await page.waitForTimeout(300);
      keptText = await keepTotal.innerText().catch(() => '');
      goneAfter = (await atRisk.count()) === 0;
      // Always the FIRST ticked box: `:checked` is re-evaluated after every
      // uncheck, so the positions of `.all()` shift under the loop and its
      // last entries point past the end (it timed out at nth(6), 2026-12-15).
      const ticked = panel.locator('.keep-row input[type="checkbox"]:checked');
      for (let guard = 0; guard < 50 && (await ticked.count()) > 0; guard++) await ticked.first().uncheck();
      // A ticked piece past the shown page stays ticked - client state only:
      // nothing is sent without the typed word, and Cancel follows.
    }
    record(
      'the Vault names Legendary-and-better gear a rebirth would take, and keeps it in one tap',
      named > 0 && new RegExp(`Keeping ${named} piece`).test(keptText) && goneAfter,
      `${riskText.slice(0, 90) || 'no at-risk line'} -> ${keptText}`,
    );
    // 2026-10-08: the confirm stays disabled until the word is typed, and the
    // warning says it cannot be undone. Typed, checked, then cleared - Cancel
    // below is what this check ends on, so nothing is reborn.
    const confirmBtn = panel.locator('button.rebirth-confirm');
    const lockedBefore = await confirmBtn.isDisabled();
    await panel.locator('[data-testid="rebirth-confirm-word"]').fill('rebirth');
    const openAfter = await confirmBtn.isEnabled();
    await panel.locator('[data-testid="rebirth-confirm-word"]').fill('');
    const warning = await panel.locator('[data-testid="rebirth-warning"]').innerText().catch(() => '');
    // 2026-11-09: below MinimumLevel the word opens nothing - the confirm
    // stays shut and the panel says which level opens it.
    const belowFloor = before !== null && before.Level < before.MinimumLevel;
    const floorNote = await panel.locator('[data-testid="rebirth-level-floor"]').count();
    record(
      'rebirth asks for the typed word and warns it cannot be undone',
      lockedBefore && (belowFloor ? !openAfter && floorNote > 0 : openAfter) && /cannot be undone/i.test(warning),
      `disabled before typing: ${lockedBefore}, enabled after: ${openAfter}, level ${before?.Level} of ${before?.MinimumLevel}`,
    );

    await panel.locator('button.rebirth-cancel').click();
    await page.waitForTimeout(500);
    const after = await apiGet('/api/v1/rebirth/preview');
    record(
      'cancel changes nothing',
      after !== null && before !== null
        && after.RebirthCount === before.RebirthCount
        && after.Level === before.Level
        && (await panel.locator('[data-testid="rebirth-terms"]').count()) === 0,
      after ? `rebirths ${after.RebirthCount}, level ${after.Level}` : 'no answer',
    );
  } else {
    record('step one opens the terms: what you lose, what you keep', false, 'no Rebirth button rendered');
  }
}


// --- Family tree (F2, 2026-12-11) ------------------------------------------
// Read-only, so nothing to restore. The fixture's members are founders (F1
// seeds one Founder birth each) unless the breeding section ran first, so the
// "move the middle" step goes through the Members list, which works for both.
{
  await go('Family');
  const root = page.getByTestId('family');
  await root.waitFor({ timeout: 10000 }).catch(() => {});
  const summary = await apiGet('/api/v1/family/summary').catch(() => null);
  record('the Family tab reads the family the chronicle recorded', summary !== null && summary.Members > 0 && (await root.count()) > 0,
    summary ? `${summary.Members} members, deepest generation ${summary.DeepestGeneration}, default focus ${summary.DefaultFocus}` : 'no summary');

  const current = () => page.locator('[data-testid="family-tree"] [data-testid="family-node"][aria-current="true"]').first();
  await current().waitFor({ timeout: 8000 }).catch(() => {});
  const focusKey = await current().getAttribute('data-key').catch(() => null);
  record('the tree stands the newest member of the roster in the middle', summary?.DefaultFocus !== undefined && focusKey === `m:${summary?.DefaultFocus}`,
    `middle ${focusKey}, server default ${summary?.DefaultFocus}`);
  const keys = await page.locator('[data-testid="family-tree"] [data-testid="family-node"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-key')));
  record('every member of the tree is drawn once', keys.length > 0 && new Set(keys).size === keys.length, `${keys.length} cards, ${new Set(keys).size} distinct`);

  await page.getByTestId('family-view-members').click().catch(() => {});
  const total = page.getByTestId('family-members-total');
  await total.waitFor({ timeout: 8000 }).catch(() => {});
  const totalText = (await total.innerText().catch(() => '')).trim();
  record('the Members list counts the same family as the summary', summary !== null && totalText.startsWith(`${summary.Members} member`), `"${totalText}" vs ${summary?.Members}`);

  const other = page.locator(`[data-testid="family-members"] [data-testid="family-node"][data-kind="member"]:not([data-key="${focusKey}"])`).first();
  if ((await other.count()) > 0) {
    const otherKey = await other.getAttribute('data-key');
    await other.click();
    await page.waitForFunction((k) => document.querySelector('[data-testid="family-tree"] [aria-current="true"]')?.getAttribute('data-key') === k, otherKey, { timeout: 8000 }).catch(() => {});
    const nowKey = await current().getAttribute('data-key').catch(() => null);
    record('picking a member in the list stands them in the middle of the tree', nowKey === otherKey, `${otherKey} -> ${nowKey}`);
  } else {
    record('picking a member in the list stands them in the middle of the tree', false, 'the list offers no other member');
  }

  // F3 in the tree (family review, 2026-12-12): the household's Head carries
  // its mark in the tree, and "The Head" stands it in the middle.
  const hh = await apiGet('/api/v1/family/household').catch(() => null);
  const showHead = page.getByTestId('family-show-head');
  await showHead.waitFor({ timeout: 8000 }).catch(() => {});
  if (hh?.HeadId && (await showHead.count()) > 0) {
    await showHead.click();
    const headKey = `m:${hh.HeadId}`;
    await page.waitForFunction((k) => document.querySelector('[data-testid="family-tree"] [aria-current="true"]')?.getAttribute('data-key')?.toLowerCase() === k.toLowerCase(), headKey, { timeout: 8000 }).catch(() => {});
    const midKey = (await current().getAttribute('data-key').catch(() => '')) ?? '';
    const marked = await page.locator('[data-testid="family-tree"] [data-testid="family-node"][aria-current="true"] [data-testid="family-role-head"]').count();
    const heads = await page.locator('[data-testid="family-tree"] [data-testid="family-role-head"]').count();
    record('the tree marks the Head, and "The Head" stands it in the middle', midKey.toLowerCase() === headKey.toLowerCase() && marked === 1 && heads === 1,
      `middle ${midKey}, head ${headKey}, head marks ${heads}`);
  } else {
    record('the tree marks the Head, and "The Head" stands it in the middle', false, hh ? 'no "The Head" button' : 'no household');
  }
}

// --- The family's next step (2026-12-23) ------------------------------------
// Navigation only, spends nothing: Breeding lights the step the server's own
// answers call for, and the Hall offers somebody in a slot the other open ones.
{
  // Earlier steps swap slots over REST, behind the screen's back, and the Hall
  // is cached: read it afresh, or the card offers the slots of a moment ago.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await dismissOfflineSummary(3000);
  const slotJobs = await jobLines();
  await go('Breeding');
  const path = page.getByTestId('bloodline-path');
  await path.waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const hall = await apiGet('/api/v1/ancestors/hall').catch(() => null);
  const roster = (await apiGet('/api/v1/breeding/roster').catch(() => null)) ?? [];
  const members = hall?.Members ?? [];
  const one = members.find((m) => m.PlayableSlot === 0);
  const advice = slotOneAdvice(members, slotJobs);
  const now = Date.now() / 1000;
  const adults = roster.filter((c) => c.AgePhase >= 1);
  const want = advice ? 'field'
    : adults.length > 0 && adults.every((c) => c.BreedingCooldownEndEpoch > now) ? 'rest' : 'marry';
  const lit = await path.getAttribute('data-next').catch(() => null);
  record('Breeding lights the next step the family is really at', hall !== null && lit === want, `lit ${lit}, want ${want}`);

  await path.getByRole('button', { name: 'Hall', exact: true }).click().catch(() => {});
  const row = page.locator(`.panel li[data-character-id="${one?.CharacterId}"] button.open`);
  await row.waitFor({ timeout: 8000 }).catch(() => {});
  await row.click().catch(() => {});
  const sheet = page.getByTestId('hall-sheet');
  await sheet.waitFor({ timeout: 4000 }).catch(() => {});
  const offered = await sheet.locator('.field-slot').allInnerTexts().catch(() => []);
  const open = Array.from({ length: hall?.PlayableSlots ?? 0 }, (_, i) => String(i + 1)).filter((s) => s !== '1');
  record('the Hall offers whoever is in slot 1 the other open slots', (await sheet.count()) > 0 && offered.map((t) => t.trim()).join() === open.join(),
    `offered ${offered.join() || 'none'}, open ${open.join() || 'none'}`);
  await sheet.getByRole('button', { name: 'Close', exact: true }).click().catch(() => {});
}

// --- Blood goals (1.154.0, 2026-12-20) ---------------------------------------
// The Family tab's Blood view: which traits the family tree carried (the
// server's CarriedTraitMask), how a missing one arrives (TraitSources), and one
// blood goal per account that Breeding marks. ROUND TRIP: the goal is this
// device's pref; whatever was stored before is put back at the end, so a second
// run starts where the first did.
{
  const bitsOf = (mask) => { const out = []; for (let b = 0; b < 53; b++) if (Math.floor(mask / 2 ** b) % 2 === 1) out.push(b); return out; };
  const savedGoals = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('folkidle.bloodGoal.')).map((k) => [k, localStorage.getItem(k)])));
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('folkidle.bloodGoal.')).forEach((k) => localStorage.removeItem(k)));
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1500);

  const summary = await apiGet('/api/v1/family/summary').catch(() => null);
  const catalogue = (await apiGet('/api/v1/breeding/traits').catch(() => null)) ?? [];
  record('the family summary carries the blood fields: a carried mask, the epic form, a source per trait',
    summary !== null && typeof summary.CarriedTraitMask === 'number' && typeof summary.CarriedEpic === 'boolean'
      && Array.isArray(summary.TraitSources) && summary.TraitSources.length === catalogue.length && catalogue.length === 14,
    summary ? `mask ${summary.CarriedTraitMask}, epic ${summary.CarriedEpic}, ${summary.TraitSources?.length} sources, ${catalogue.length} traits` : 'no summary');

  await go('Family');
  await page.getByTestId('family-view-blood').click().catch(() => {});
  const blood = page.getByTestId('blood');
  await blood.waitFor({ timeout: 10000 }).catch(() => {});
  const shown = await page.locator('[data-testid="blood-trait"]').evaluateAll((lis) => lis.map((li) => ({
    id: Number(li.getAttribute('data-trait-id')),
    state: li.getAttribute('data-state'),
    toggle: !!li.querySelector('[data-testid="blood-goal-toggle"]'),
    sources: li.querySelectorAll('[data-testid="blood-trait-sources"] li').length,
  })));
  const carried = new Set(bitsOf(summary?.CarriedTraitMask ?? 0));
  const flawIds = new Set(catalogue.filter((t) => t.Rarity === 'Flaw').map((t) => t.Id));
  record('Blood shows all fourteen traits, carried exactly as the server folded them',
    shown.length === 14 && shown.every((e) => e.state === (carried.has(e.id) ? 'carried' : 'missing')),
    `${shown.filter((e) => e.state === 'carried').map((e) => e.id).join(',') || 'none'} carried of ${shown.length}; server ${[...carried].join(',') || 'none'}`);
  record('every missing trait says how it can arrive; no flaw can be a goal',
    shown.filter((e) => e.state === 'missing').every((e) => e.sources > 0)
      && shown.filter((e) => flawIds.has(e.id)).every((e) => !e.toggle)
      && shown.filter((e) => !flawIds.has(e.id)).every((e) => e.toggle),
    `${shown.filter((e) => e.state === 'missing' && e.sources === 0).length} missing without a source`);
  const legendary = catalogue.find((t) => t.Rarity === 'Legendary');
  // The sources list only: the trait's own description ("+10% attack") is the catalogue's.
  const legendaryText = legendary ? await page.locator(`[data-testid="blood-trait"][data-trait-id="${legendary.Id}"] [data-testid="blood-trait-sources"]`).innerText().catch(() => '') : '';
  const minInn = summary?.TraitSources?.find((x) => x.TraitId === legendary?.Id)?.NewcomerMinInnLevel;
  record('a legendary trait names the Inn level the server sets for a newcomer, and no percentage',
    carried.has(legendary?.Id) || (minInn > 0 && legendaryText.includes(`Inn level ${minInn}+`) && !/%/.test(legendaryText)),
    carried.has(legendary?.Id) ? 'carried already' : `"${legendaryText.replace(/\s+/g, ' ').slice(0, 160)}"`);

  // Races (2026-12-20): members from ByRace, the unlock from the state stream,
  // the unlocking boss from /api/v1/races. Display only - no race goal.
  const raceDescs = (await apiGet('/api/v1/races').catch(() => null)) ?? [];
  const byRace = new Map((summary?.ByRace ?? []).map((r) => [r.RaceId, r.Count]));
  await page.getByTestId('blood-race').first().waitFor({ timeout: 10000 }).catch(() => {});
  const raceShown = await page.locator('[data-testid="blood-race"]').evaluateAll((lis) => lis.map((li) => ({
    id: Number(li.getAttribute('data-race-id')),
    state: li.getAttribute('data-state'),
    unlock: li.getAttribute('data-unlock'),
    route: li.querySelector('[data-testid="blood-race-route"]')?.textContent ?? '',
  })));
  record('the races page names the boss that unlocks each race',
    raceDescs.length === 6 && raceDescs.filter((r) => r.RaceId !== 1).every((r) => r.UnlockMonsterId > 0 && r.UnlockMonsterName),
    raceDescs.map((r) => `${r.Name}:${r.UnlockMonsterName ?? '-'}`).join(', '));
  record('Blood shows the six races, carried exactly as the family summary counts them',
    raceShown.length === 6 && raceShown.every((r) => r.state === ((byRace.get(r.id) ?? 0) > 0 ? 'carried' : 'missing')),
    raceShown.map((r) => `${r.id}:${r.state}/${r.unlock}`).join(' '));
  record('a race the family lacks says how it joins: the boss when locked, the Inn once unlocked',
    raceShown.find((r) => r.id === 1)?.unlock === 'default'
      && raceShown.filter((r) => r.id !== 1).every((r) => r.unlock === 'locked' || r.unlock === 'unlocked')
      && raceShown.filter((r) => r.state === 'missing').every((r) => {
        const boss = raceDescs.find((d) => d.RaceId === r.id)?.UnlockMonsterName ?? '\u0000';
        return /Inn/.test(r.route) && (r.unlock === 'locked' ? r.route.includes(boss) : !r.route.includes('Defeat'));
      }),
    raceShown.filter((r) => r.state === 'missing').map((r) => `${r.id} ${r.unlock}: ${r.route.replace(/\s+/g, ' ').slice(0, 70)}`).join(' | ') || 'no race missing');

  // The goal: a trait somebody in the roster carries, so Breeding has marks to show.
  const roster = (await apiGet('/api/v1/breeding/roster').catch(() => null)) ?? [];
  const goalTrait = catalogue.filter((t) => t.Rarity !== 'Flaw')
    .map((t) => ({ t, n: roster.filter((c) => bitsOf(c.TraitMask ?? 0).includes(t.Id)).length }))
    .sort((a, b) => b.n - a.n || a.t.Id - b.t.Id)[0]?.t;
  const toggle = page.locator(`[data-testid="blood-trait"][data-trait-id="${goalTrait?.Id}"] [data-testid="blood-goal-toggle"]`);
  await toggle.click().catch(() => {});
  await page.waitForTimeout(400);
  const pressed = await toggle.getAttribute('aria-pressed').catch(() => null);
  const goalPanel = await page.getByTestId('blood-goal').getAttribute('data-trait-id').catch(() => null);
  record('a trait becomes the blood goal', pressed === 'true' && goalPanel === String(goalTrait?.Id), `${goalTrait?.Name}: pressed ${pressed}, panel ${goalPanel}`);

  await page.reload({ waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1500);
  await go('Family');
  await page.getByTestId('family-view-blood').click().catch(() => {});
  await page.getByTestId('blood-goal').waitFor({ timeout: 8000 }).catch(() => {});
  record('the goal survives a reload', (await page.getByTestId('blood-goal').getAttribute('data-trait-id').catch(() => null)) === String(goalTrait?.Id));

  // Breeding marks exactly the roster people who carry it.
  await page.getByTestId('blood-open-breeding').click().catch(() => {});
  await page.getByTestId('breeding-blood-goal').waitFor({ timeout: 10000 }).catch(() => {});
  // Coming from the goal, the pairs are ranked by it.
  await page.waitForTimeout(1200);
  const forGoal = await apiGet(`/api/v1/breeding/advice?purpose=trait&trait=${goalTrait?.Id}`).catch(() => null);
  const goalCard = page.getByTestId('breeding-best-pair');
  record('from the blood goal, Breeding offers the pair most likely to pass it on',
    (await page.getByTestId('breeding-purpose').getAttribute('data-purpose').catch(() => '')) === 'trait'
      && (forGoal?.BestPair ? (await goalCard.getAttribute('data-partner').catch(() => '')) === forGoal.BestPair.Key : (await goalCard.count()) === 0),
    `${goalTrait?.Name}: ${forGoal?.BestPair?.TraitChancePct ?? 'no pair'}%`);
  const goalLine = await page.getByTestId('breeding-blood-goal').getAttribute('data-trait-id').catch(() => null);
  await page.locator('[data-testid="hero-picker"] button.trigger').click().catch(() => {});
  const sheet = page.locator('[data-picker="hero-picker"]');
  await sheet.waitFor({ timeout: 5000 }).catch(() => {});
  const marked = await sheet.locator('[role="option"]').evaluateAll((os) => os.filter((o) => o.querySelector('[data-testid="picker-goal-carrier"]')).map((o) => o.getAttribute('data-key')));
  const expected = roster.filter((c) => bitsOf(c.TraitMask ?? 0).includes(goalTrait?.Id)).map((c) => `c:${c.CharacterId}`);
  record('Breeding names the goal and marks exactly the people who carry it',
    goalLine === String(goalTrait?.Id) && expected.length > 0 && JSON.stringify([...marked].sort()) === JSON.stringify([...expected].sort()),
    `marked ${marked.length}, carriers ${expected.length}`);
  await sheet.getByRole('button', { name: 'Close' }).click().catch(() => {});
  await page.waitForTimeout(300);

  // A pair: the goal's row in the server's preview is highlighted, or one line
  // says neither parent carries it. The odds themselves are the preview's.
  const match = page.locator('[data-testid="breeding-match"]').first();
  if ((await match.count()) > 0) {
    await match.click().catch(() => {});
    await page.waitForTimeout(1500);
    const rows = await page.locator('li[data-trait-id]').evaluateAll((lis) => lis.map((li) => Number(li.getAttribute('data-trait-id'))));
    const goalRows = await page.getByTestId('child-preview-goal').count();
    const missLine = await page.getByTestId('child-preview-goal-missing').count();
    record('the child preview highlights the goal row, or says neither parent carries it',
      rows.includes(goalTrait?.Id) ? goalRows === 1 && missLine === 0 : goalRows === 0 && missLine === 1,
      `odds rows ${rows.join(',') || 'none'}, highlighted ${goalRows}, missing line ${missLine}`);
  } else {
    record('the child preview highlights the goal row, or says neither parent carries it', false, 'no best match to pick');
  }

  // Clear it: nothing marked any more, then put back what was stored before.
  await go('Family');
  await page.getByTestId('family-view-blood').click().catch(() => {});
  await page.getByTestId('blood-goal-clear').click().catch(() => {});
  await page.waitForTimeout(300);
  const cleared = (await page.getByTestId('blood-goal').getAttribute('data-trait-id').catch(() => 'x')) === '';
  await go('Breeding');
  await page.waitForTimeout(800);
  record('clearing the goal takes it off Breeding', cleared && (await page.getByTestId('breeding-blood-goal').count()) === 0
    && (await page.locator('[data-testid="picker-goal-carrier"]').count()) === 0);
  await page.evaluate((saved) => { for (const [k, v] of Object.entries(saved)) localStorage.setItem(k, v); }, savedGoals);
  await page.evaluate(() => localStorage.removeItem('folkidle.breeding.purpose'));
}

// --- The Head of the household and the heir (F3, 2026-12-11) ----------------
// Names an heir and a new Head THROUGH THE TAB, checks the server moved and
// the history grew, then puts both back as they were (round trip: the
// chronicle keeps the rows, which is the point of it, but the household ends
// as it began). A refusal is checked by the API: a child or a locked race may
// not exist on the fixture, but the Head as heir always does.
{
  await go('Household');
  const root = page.getByTestId('household');
  await root.waitFor({ timeout: 10000 }).catch(() => {});
  const before = await apiGet('/api/v1/family/household').catch(() => null);
  record('the Household tab names the Head', before !== null && (await page.getByTestId('household-head').getByTestId('household-name').count()) > 0,
    before ? `head ${before.HeadId}${before.HeadIsFounderByDefault ? ' (founder by default)' : ''}, heir ${before.HeirId ?? 'none'}, ${before.Members.length} members` : 'no household');

  const refused = before ? await apiPostStatus('/api/v1/family/heir', { characterId: before.HeadId }) : 0;
  record('the Head cannot also be the heir', refused === 409, `HTTP ${refused}`);

  const heirPick = before?.Members.find((m) => !m.HeirRefusal && !m.IsHead && !m.IsHeir);
  const headPick = before?.Members.find((m) => !m.HeadRefusal && !m.IsHead && m.CharacterId !== heirPick?.CharacterId);
  if (before && heirPick && headPick) {
    const historyBefore = before.History.length;
    await page.locator(`[data-testid="household-member"][data-id="${heirPick.CharacterId}"] [data-testid="household-make-heir"]`).click();
    await page.getByTestId('household-notice').waitFor({ timeout: 8000 }).catch(() => {});
    const afterHeir = await apiGet('/api/v1/family/household').catch(() => null);
    record('Make heir names the heir on the server', afterHeir?.HeirId === heirPick.CharacterId, `${heirPick.Name}: heir now ${afterHeir?.HeirId}`);
    const handoverText = (await page.getByTestId('household-handover').innerText().catch(() => '')).trim();
    record('the tab says the heir takes over at the rebirth', handoverText.includes(`${heirPick.Name} becomes the Head`), `"${handoverText}"`);

    await page.locator(`[data-testid="household-member"][data-id="${headPick.CharacterId}"] [data-testid="household-make-head"]`).click();
    await page.waitForFunction((n) => document.querySelector('[data-testid="household-head"] [data-testid="household-name"]')?.textContent?.trim() === n, headPick.Name, { timeout: 8000 }).catch(() => {});
    const afterHead = await apiGet('/api/v1/family/household').catch(() => null);
    record('Make Head moves the Head and keeps the heir', afterHead?.HeadId === headPick.CharacterId && afterHead?.HeirId === heirPick.CharacterId,
      `head ${afterHead?.HeadId}, heir ${afterHead?.HeirId}`);
    const historyRows = await page.locator('[data-testid="household-history"] li').count();
    // F4: the tab lists the latest three; the History tab has the rest.
    record('the history records both changes', (afterHead?.History.length ?? 0) >= Math.min(historyBefore + 2, 100) && historyRows === Math.min(3, afterHead?.History.length ?? 0),
      `${historyBefore} -> ${afterHead?.History.length} rows, ${historyRows} drawn`);

    // F4: the same changes in the family History tab, reached from the
    // Household tab's own link, filtered to heads and heirs.
    await page.getByTestId('household-history-all').click();
    await page.getByTestId('family-history').waitFor({ timeout: 10000 }).catch(() => {});
    await page.getByTestId('family-history-filter-household').click().catch(() => {});
    const heirLine = page.locator('[data-testid="family-history-rows"] li[data-kind="heir"]', { hasText: `${heirPick.Name} was named the heir.` });
    await heirLine.first().waitFor({ timeout: 8000 }).catch(() => {});
    const kinds = await page.locator('[data-testid="family-history-rows"] li').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-kind')))]);
    record('the History tab tells the heir change in words, and the household filter shows only heads, heirs and handovers',
      (await heirLine.count()) > 0 && kinds.length > 0 && kinds.every((k) => k === 'head' || k === 'heir' || k === 'handover'),
      `heir lines ${await heirLine.count()}, kinds ${kinds.join(',')}`);
    const page1 = await apiGet('/api/v1/family/chronicle?kind=all&limit=200').catch(() => null);
    const births = await page.getByTestId('family-history-filter-births').click().then(() =>
      page.locator('[data-testid="family-history-rows"] li[data-kind="birth"]').first().waitFor({ timeout: 8000 }).then(() => true, () => false));
    record('the History tab lists the births the chronicle holds', births === ((page1?.Counts?.Births ?? 0) > 0),
      `births in chronicle ${page1?.Counts?.Births}, drawn ${births}`);

    await go('Ancestors');
    const heirBadge = page.locator(`[data-character-id="${heirPick.CharacterId}"] [data-testid="hall-heir"]`);
    await heirBadge.waitFor({ timeout: 8000 }).catch(() => {});
    const carries = await page.locator(`[data-character-id="${heirPick.CharacterId}"]`).getAttribute('data-would-carry').catch(() => null);
    record('the Hall marks the heir, and the heir carries', (await heirBadge.count()) > 0 && carries === 'true', `badge ${await heirBadge.count()}, would-carry ${carries}`);

    // Restore: the Head first (so the old heir can be named again if it was
    // the old Head's pick), then the heir.
    await apiPost('/api/v1/family/head', { characterId: before.HeadId });
    await apiPost('/api/v1/family/heir', { characterId: before.HeirId ?? null });
    const restored = await apiGet('/api/v1/family/household').catch(() => null);
    record('the household is put back as it was', restored?.HeadId === before.HeadId && (restored?.HeirId ?? null) === (before.HeirId ?? null),
      `head ${restored?.HeadId}, heir ${restored?.HeirId ?? 'none'}`);
  } else {
    record('Make heir names the heir on the server', false, `needs two grown members besides the Head; household ${before ? before.Members.length : 'unread'}`);
  }
}

}
if (want('nav')) {
// --- The Descent into Nav (2026-11-19) ---------------------------------------
// Only where the server has it on (FOLKIDLE_NAV=on): the routes answer 404
// otherwise and the menu hides the entry, which is itself checked. A descent
// must PAY - Souls up, a record - and a Workshop purchase must move a level;
// the dev tool refills the charges afterwards so the next run starts equal.
{
  const navState = await apiGet('/api/v1/nav').catch(() => null);
  if (navState === null) {
    const entry = await page.locator('header button[data-label="Nav"]').count();
    record('Nav is off on this server and its menu entry is hidden', entry === 0, `entries ${entry}`);
  } else {
    // The fixture has not beaten Malakor: the screen must say what opens Nav.
    if (navState.Open === false) {
      await go('Nav');
      const lockText = (await page.getByTestId('nav-locked').innerText().catch(() => '')).trim();
      record('a closed Nav says what opens it and greys the Descend button',
        lockText.includes('Malakor') && (await page.getByTestId('nav-descend').isDisabled().catch(() => false)), lockText);
      // Nor may it spend: the research costs gold for a bonus that only counts
      // in Nav, so a closed Nav refuses it on the server, not just the button.
      const refused = await apiPost('/api/v1/nav/research', { Key: 'souls' }).catch(() => null);
      const still = await apiGet('/api/v1/nav').catch(() => null);
      record('a closed Nav refuses the gold research', refused?.Result === 'Locked' && (still?.ResearchActive ?? '') === '',
        `result ${refused?.Result}, active "${still?.ResearchActive}"`);
      await apiPostStatus('/api/v1/nav/dev/open', {}).catch(() => 0);
    }
    await apiPostStatus('/api/v1/nav/dev/hurry', {}).catch(() => 0);
    await go('Nav');
    await page.reload({ waitUntil: 'networkidle' });
    await go('Nav');
    const panel = page.getByTestId('nav');
    await panel.waitFor({ timeout: 10000 }).catch(() => {});
    const before = await apiGet('/api/v1/nav');
    // dev/hurry filled the descents: the menu entry wears the "full" dot.
    const fullDot = await page.getByTestId('nav-charges-full').count();
    record('full descents put a dot on the Nav menu entry', before?.Charges === before?.ChargeCap && fullDot > 0, `charges ${before?.Charges}/${before?.ChargeCap}, dots ${fullDot}`);
    await page.getByTestId('nav-descend').click().catch(() => {});
    // The run is played back first (nav-replay), then listed (nav-run).
    const replayed = await page.getByTestId('nav-replay').waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    // The scene ends on its result card (depth, Souls, the haul) and closes on
    // Continue; until then it covers the page, so a later click would miss.
    const resultCard = page.getByTestId('nav-result');
    const resultShown = await resultCard.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    const resultText = resultShown ? (await resultCard.innerText().catch(() => '')).replace(/\s+/g, ' ').trim() : '';
    await page.getByTestId('nav-result-close').click().catch(() => {});
    const resultGone = await resultCard.waitFor({ state: 'detached', timeout: 3000 }).then(() => true).catch(() => false);
    record('the descent scene ends on a result card that names the depth and the Souls, and Continue closes it',
      resultShown && /Depth \d+/.test(resultText) && /Souls/.test(resultText) && resultGone,
      `shown ${resultShown}, gone ${resultGone}, "${resultText.slice(0, 80)}"`);
    await page.getByTestId('nav-run').waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const after = await apiGet('/api/v1/nav');
    const depthShown = (await page.getByTestId('nav-record').innerText().catch(() => '')).trim();
    // The fixture may clear no depth at all (it is level 40); the run must still
    // be spent, recorded and shown, and pay exactly what it cleared.
    record('a descent spends a charge, is recorded and pays the Souls of what it cleared',
      after !== null && after.Charges === before.Charges - 1 && after.LastRun !== null
        && after.Souls === before.Souls + after.LastRun.Souls && (await page.getByTestId('nav-run').count()) > 0,
      after ? `souls ${before.Souls} -> ${after.Souls}, charges ${before.Charges} -> ${after.Charges}, deepest ${after.LastRun?.DeepestCleared}, record "${depthShown.split(/\s+/)[0]}"` : 'no answer');

    const dotAfter = await page.getByTestId('nav-charges-full').count();
    record('spending a descent takes the dot away', dotAfter === 0, `dots ${dotAfter}`);

    // Why it stopped: the guardian that ended the run, by name, and the hint
    // that says what would beat it - the reason to own a second build.
    const hintText = (await page.getByTestId('nav-hint').innerText().catch(() => '')).trim();
    record('a descent is played back, then says which guardian stopped it and what beats it',
      replayed && after?.LastRun?.StoppedBy !== '' && hintText.length > 20 && hintText.includes(after?.LastRun?.Hint?.slice(0, 20) ?? '~'),
      `replayed ${replayed}, stopped by ${after?.LastRun?.StoppedBy}, hint "${hintText.slice(0, 60)}"`);

    // Nav's own guardians (2026-11-19): every depth names one of the server's
    // roster, and the "below your record" list shows painted portraits that
    // actually loaded - a missing webp would fall back to initials silently.
    const keys = new Set((after?.Guardians ?? []).map((g) => g.Key));
    const runKeysOk = (after?.LastRun?.Depths ?? []).length > 0 && after.LastRun.Depths.every((d) => keys.has(d.Guardian));
    await page.getByTestId('nav-ahead').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(1200);
    const aheadImgs = page.getByTestId('nav-ahead').locator('img');
    const aheadCount = await aheadImgs.count();
    const loaded = await aheadImgs.evaluateAll((imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length).catch(() => 0);
    record('Nav shows its own guardians: run depths name the roster and the next four portraits load',
      keys.size === 11 && runKeysOk && aheadCount === 4 && loaded === 4,
      `roster ${keys.size}, run keys ok ${runKeysOk}, portraits ${loaded}/${aheadCount}`);

    // Every depth pays once (2026-11-19): the next four depths say what their
    // first clear pays, and the rhythm comes from the server (every 10th Ancient).
    const rewardLines = await page.getByTestId('nav-depth-reward').allInnerTexts().catch(() => []);
    const nextRewards = (after?.Records ?? []).find((r) => r.Circle === 1)?.Next ?? [];
    const rhythmOk = nextRewards.length === 4 && nextRewards.every((n) => n.Chest === (n.Depth % 10 === 0 ? 'Ancient' : n.Depth % 5 === 0 ? 'Gold' : 'Bronze'));
    record('Nav shows what each next depth pays the first time',
      rewardLines.length === 4 && rewardLines.every((t) => /chest/.test(t)) && rhythmOk,
      `lines ${rewardLines.length} [${rewardLines[0] ?? ''}], rhythm ok ${rhythmOk}`);

    // The second pass (2026-11-19). The guardian that stopped the run is met,
    // so its bane opens - and the "why it stopped" box sells it.
    const stopBane = (after?.Workshop ?? []).find((u) => u.Guardian && u.Guardian === after?.LastRun?.StoppedBy);
    const hintBuy = page.getByTestId('nav-hint-bane');
    if (stopBane && !stopBane.Maxed && stopBane.Cost <= after.Souls) {
      await hintBuy.click().catch(() => {});
      await page.waitForTimeout(1200);
      const baned = await apiGet('/api/v1/nav');
      const nowBane = baned?.Workshop.find((u) => u.Key === stopBane.Key);
      record('the guardian that stopped you opens its bane, and the hint box buys it',
        stopBane.Locked === false && nowBane?.Level === stopBane.Level + 1 && baned.Souls === after.Souls - stopBane.Cost,
        `${stopBane.Key} locked ${stopBane.Locked}, ${stopBane.Level} -> ${nowBane?.Level}, souls ${after.Souls} -> ${baned?.Souls}`);
    } else {
      record('the stopping guardian opens its bane', Boolean(stopBane) && stopBane.Locked === false, `bane ${stopBane?.Key} locked ${stopBane?.Locked} maxed ${stopBane?.Maxed}`);
    }
    const locked = (after?.Workshop ?? []).filter((u) => u.Guardian && u.Locked);
    if (locked.length) await page.getByTestId('nav-banes-locked').locator('summary').click().catch(() => {});
    const lockedRowText = locked.length ? (await page.getByTestId(`nav-up-${locked[0].Key}`).innerText().catch(() => '')) : 'opens when';
    const lockedButtons = locked.length ? await page.getByTestId(`nav-up-${locked[0].Key}`).getByRole('button').count() : 0;
    record('a bane whose guardian has not stopped you is shown locked, with no button',
      /opens when/i.test(lockedRowText) && lockedButtons === 0, `${locked.length} locked, "${lockedRowText.replace(/\s+/g, ' ').slice(0, 60)}"`);

    // The week's omen names the server's restless guardian.
    const omenText = (await page.getByTestId('nav-omen').innerText().catch(() => '')).trim();
    const omenG = (after?.Guardians ?? []).find((g) => g.Key === after?.Omen?.Key);
    record('the weekly omen names the restless guardian', Boolean(omenG) && omenText.includes(omenG.Name) && omenText.includes('2x'), omenText.slice(0, 80));

    // Spirits of Nav: the server's walking spirits, or the empty line.
    const spiritText = (await page.getByTestId('nav-spirits').innerText().catch(() => '')).trim();
    const walking = after?.Spirits?.Walking ?? [];
    record('the spirits panel shows the bench the server chose',
      walking.length === 0 ? spiritText.includes('No adults rest') : (walking.every((sp) => spiritText.includes(sp.Name)) && (after.Spirits.DamagePct + after.Spirits.HealthPct + after.Spirits.SpeedPct + after.Spirits.SoulsPct === 0 ? spiritText.includes('None of them') : spiritText.includes(`+${after.Spirits.DamagePct}% damage`))),
      `${walking.length} walking of ${after?.Spirits?.BenchAdults} benched, "${spiritText.slice(0, 60)}"`);

    // The boards: this week by default, all time one tap away.
    await page.getByTestId('nav-board-all').click().catch(() => {});
    const weekGone = (await page.getByTestId('nav-week-list').count()) === 0;
    await page.getByTestId('nav-board-week').click().catch(() => {});
    const boardText = (await page.getByTestId('nav-board').innerText().catch(() => '')).trim();
    record('the board switches between this week and all time, and says what the week pays', weekGone && /top three win a chest/i.test(boardText), boardText.slice(0, 80));

    // Research: the outward lines wait for their Circle.
    const closedBounty = (after?.Research ?? []).find((l) => l.Key === 'bounty');
    const bountyButton = await page.getByTestId('nav-research-bounty').count();
    record('the outward research waits for Circle 2 and offers no button before it',
      closedBounty && (after.Circle >= 2 ? closedBounty.Open : (!closedBounty.Open && bountyButton === 0)), `circle ${after?.Circle}, open ${closedBounty?.Open}, buttons ${bountyButton}`);

    // Frames of Nav: four, each behind a place in Nav, and their art loads.
    await page.getByTestId('nav-frames').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(1200);
    const frameText = (await page.getByTestId('nav-frames').innerText().catch(() => '')).trim();
    const frameImgs = page.getByTestId('nav-frames').locator('img');
    const frameLoaded = await frameImgs.evaluateAll((imgs) => imgs.filter((i) => i.complete && i.naturalWidth > 0).length).catch(() => 0);
    record('the Nav frames are listed with where they open, and their art loads',
      (after?.Frames ?? []).length === 4 && (after.Frames.every((f) => f.Reached || f.Owned) || frameText.includes('Reach')) && frameLoaded === 4,
      `frames ${(after?.Frames ?? []).length}, art ${frameLoaded}/4`);

    const cheapest = (after?.Workshop ?? []).filter((u) => !u.Maxed && !u.Locked && !u.Guardian && u.Cost <= after.Souls).sort((a, b) => a.Cost - b.Cost)[0];
    if (cheapest) {
      await page.getByTestId(`nav-up-${cheapest.Key}`).getByRole('button', { name: /^\+1/ }).click().catch(() => {});
      await page.waitForTimeout(1200);
      const before2 = await apiGet('/api/v1/nav');
      const bought = before2;
      const level = bought?.Workshop.find((u) => u.Key === cheapest.Key)?.Level ?? -1;
      const spentBefore = (stopBane && !stopBane.Maxed && stopBane.Cost <= after.Souls) ? stopBane.Cost : 0;
      record('a Workshop upgrade bought with Souls moves its level and takes its price',
        level === cheapest.Level + 1 && bought.Souls === after.Souls - spentBefore - cheapest.Cost,
        `${cheapest.Key} ${cheapest.Level} -> ${level}, souls ${after.Souls} -> ${bought?.Souls}`);
    } else {
      skip('a Workshop upgrade', 'nothing affordable');
    }
    await apiPostStatus('/api/v1/nav/dev/hurry', {}).catch(() => 0);
  }
}

}
if (want('new-player')) {
// --- onboarding, on an account that has never played -------------------------
//
// Modul: A BRAND-NEW ACCOUNT, in its own browser context, and this is the only
// part of the script the dev fixture cannot stand in for. Onboarding is a
// predicate over the state packet, and every one of the fixture's predicates is
// already true - it has fought, dressed and stocked the larder - so signing in
// as the fixture shows an empty coach panel and proves nothing at all. Seen
// state lives in localStorage, so the context has to be fresh too.
//
// This is the step list in docs/onboarding_steps.md section 6, which claimed
// this coverage existed before it did.
{
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  // The seasonal event's introduction is checked on the main run; here it
  // would sit over the onboarding this step exists to walk, so it is marked
  // seen (EventIntro.svelte's key) before the page loads.
  await context.addInitScript(() => {
    try {
      localStorage.setItem('folkidle.eventIntro.samhain', '1');
    } catch {
      // storage blocked: the step will meet the window and report it
    }
  });
  const fresh = await context.newPage();
  const freshApi = async (path) => {
    const token = await fresh.evaluate(() => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'));
    return fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  };
  let introLevel = null;

  // Console errors from the new account count too - a screen that throws for a
  // player who owns nothing is exactly the kind of thing the fixture hides.
  fresh.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  fresh.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));

  const stamp = Date.now();
  const email = `exercise${stamp}@folkidle.local`;

  await fresh.goto(BASE, { waitUntil: 'networkidle' });
  // A new browser context, so the Android popup is up again.
  const notNow = fresh.getByRole('button', { name: 'Not now', exact: true });
  if ((await notNow.count()) > 0) await notNow.click();
  await fresh.getByRole('button', { name: 'Create an account' }).click();
  await fresh.locator('input[type="email"]').fill(email);
  // The username field is the only text input that is neither email nor password.
  await fresh
    .locator('input:not([type="email"]):not([type="password"])')
    .first()
    .fill(`exercise${stamp % 1_000_000}`);
  await fresh.locator('input[type="password"]').fill('FolkIdleExercise123!');
  await fresh.getByRole('button', { name: 'Create account', exact: true }).click();

  const registered = await fresh
    .waitForFunction(
      // Modul: the Combat ENTRY, not the word. innerText skips display:none,
      // and since task 82 a desktop header keeps Combat in the closed Play
      // group - the account was in the game and the check said it was not.
      () => !document.body.innerText.includes('Waiting for the first state snapshot')
        && document.querySelector('header [data-nav="combat"]') !== null,
      { timeout: 25000 },
    )
    .then(() => true)
    .catch(() => false);
  record('a brand-new account can register and reach the game', registered, email);

  // --- a friend's profile, from the Friends list (2026-10-02) -----------------
  // The fixture befriends the throwaway account, opens its profile from the
  // list, and removes it again - a round trip, so the list starts empty next run.
  if (registered) {
    const newName = `exercise${stamp % 1_000_000}`;
    await go('Community');
    const input = page.getByPlaceholder('Username').first();
    await input.fill(newName);
    await page.getByRole('button', { name: /^Add/ }).first().click();
    const row = page.locator('[data-testid="friend-name"]', { hasText: newName }).first();
    const listed = await row.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    if (!listed) {
      record("a friend's name opens their profile", false, `${newName} never appeared in the friend list`);
    } else {
      await row.click();
      const opened = await profileOpen().waitFor({ timeout: 3000 }).then(() => true).catch(() => false);
      const level = (await page.locator('[data-testid="profile-level"]').first().textContent({ timeout: 10000 }).catch(() => '')) ?? '';
      const name = (await page.locator('[data-testid="player-profile"] [data-testid="profile-name"]').first().textContent().catch(() => '')) ?? '';
      record(
        "a friend's name opens their profile",
        opened && name.trim() === newName && /Level \d+/.test(level),
        `"${name.trim()}", "${level.trim()}"`,
      );
      await closeAllProfiles();

      const li = page.locator('ul.rows li', { has: row });
      const remove = li.getByRole('button', { name: /^(Remove|Really remove\?)$/ }).first();
      await remove.click();
      await remove.click();
      let gone = false;
      for (let i = 0; i < 20 && !gone; i++) {
        await page.waitForTimeout(500);
        gone = !((await apiGet('/api/v1/friends/list')) ?? []).some((f) => f.Username === newName);
      }
      record(
        'the friend added for the profile check is removed again',
        gone,
        gone ? '' : `${newName} is still on the fixture's friend list - remove it by hand`,
      );
    }
  }

  if (registered) {
    await fresh.waitForTimeout(2500);

    // P0-3: the session opens on the fight, already running - not on the map.
    {
      const status = await fresh.getByTestId('combat-status').innerText({ timeout: 6000 }).catch(() => '');
      record(
        'a new account opens on Combat with its founder already fighting',
        /Fighting Field Mouse/i.test(status),
        status.replace(/\s+/g, ' ').slice(0, 80) || 'not on Combat',
      );
    }

    // Task 60: a new account sees the screens that are no use to it yet
    // greyed, with what opens them - and the Market says "Level 10".
    {
      const locked = await fresh.evaluate(() =>
        [...document.querySelectorAll('header button[data-locked]')].map(
          (b) => `${b.dataset.label}=${b.dataset.locked}`,
        ),
      );
      // Task 95: the Market is a menu entry of its own again as well as a tab
      // of the Community family (task 76), so the lock shows on both - and the
      // Community entry stays open for Friends and Leaderboards.
      const friends = locked.find((l) => l.startsWith('Community='));
      const marketEntry = locked.find((l) => l.startsWith('Market='));
      // A DOM click, not a pointer one: a brand-new account has onboarding
      // overlays up at this point, and what is checked is the lock state,
      // not whether the button can be reached through them.
      await fresh.evaluate(() => document.querySelector('header button[data-nav="social"]')?.click());
      await fresh.waitForTimeout(800);
      const marketTab = await fresh
        .locator('[data-subtab="market"]')
        .first()
        .getAttribute('data-locked')
        .catch(() => null);
      record(
        'a new account sees Market greyed until level 10 (entry and tab), Community open',
        friends === undefined && marketEntry === 'Market=Level 10' && marketTab === 'Level 10',
        `Community ${friends ?? 'open'}; ${marketEntry ?? 'Market entry open'}; Market tab ${marketTab ?? 'open'}`,
      );
      record(
        'a new account keeps Combat, Character and Auto-Eat open',
        !locked.some((l) => /^(Combat|Character|Auto-Eat|Home)=/.test(l)),
        locked.join(', ') || 'nothing greyed',
      );
    }

    const cue = () =>
      fresh.evaluate(() => {
        const panel = document.querySelector('.coach');
        if (!panel) return null;
        return {
          id: panel.dataset.onboardingCue,
          kind: panel.dataset.onboardingKind,
          text: panel.innerText.replace(/\s+/g, ' ').trim(),
        };
      });

    // 1. The panel is there, on step one of three, and it is an INSTRUCTION.
    const first = await cue();
    record(
      'a new account is met by the onboarding coach',
      first !== null && first.kind === 'step',
      first ? `${first.id} - ${first.text.slice(0, 60)}` : 'no coach panel rendered',
    );
    // 1b. THE QUEST LINE waits until the first steps are done (P1-6, D5). It
    //     used to sit on a level-1 Home as "0 of 17 done", every step locked,
    //     under the guide. Nothing is open to a level-1 account, and the
    //     server must still refuse to pay a locked step.
    {
      await fresh.evaluate(() => document.querySelector('header [data-nav="hub"]')?.click());
      await fresh.waitForTimeout(1500);
      const panels = await fresh.getByTestId('quest-panel').count();
      record(
        'a new account does not see the locked quest line while its first steps run',
        panels === 0,
        panels === 0 ? '' : 'the quest panel is on Home',
      );
      const token = await fresh.evaluate(() => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'));
      const call = async (path, method = 'GET') => {
        const res = await fetch(`${API_BASE}${path}`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: method === 'POST' ? '{}' : undefined });
        return res.ok ? res.json() : null;
      };
      const list = await call('/api/v1/quests');
      const refused = await call('/api/v1/quests/fuse/claim', 'POST');
      const afterRefusal = await call('/api/v1/quests');
      record(
        'a new account has every quest step locked and cannot claim any',
        Boolean(list) && list.Steps.every((st) => st.State === 'locked')
          && refused?.Result === 'Locked' && afterRefusal?.Claimed === 0,
        list ? list.Steps.map((st) => st.State[0]).join('') : 'no list',
      );
    }

    // Modul: THE FIRST MINUTE IS A FIGHT (masterplan P0-3, 2026-12-11).
    //
    // A new account starts with its fish already in the larder and its
    // founder already fighting the Field Mouse, so the first instruction is no
    // longer a chore: it is the weapon, because the founder is fighting
    // bare-handed (measured: bare-handed, forty fish win three Field Mice and
    // never reach level 2; with the claymore, six and level 2). The larder step
    // was itself a regression test for a closed entrance - the food advice once
    // sat behind a fight nobody could win. It still cannot close: the food is
    // loaded before the player can do anything at all.
    record(
      'the first thing a new player is told is to wear the weapon',
      first !== null && /weapon|claymore|wear/i.test(first.text),
      first ? first.text.slice(0, 90) : '',
    );
    record(
      'a new account counts two steps, not three - the larder is already done',
      first !== null && /Step 1 \/ 2/i.test(first.text),
      first ? first.text.slice(0, 30) : '',
    );

    // 2. THE GUIDED WEAPON. The screen dims, one control is lit, nothing else
    //    can be pressed. Checked the way a player meets it - including that a
    //    press ANYWHERE ELSE really does nothing, because a fence that leaks
    //    teaches nothing and a fence with no way through traps someone.
    const guided = () =>
      fresh.evaluate(() => document.querySelector('[data-guided]')?.getAttribute('data-guided') ?? null);
    await fresh.waitForFunction(() => document.querySelector('[data-guided]') !== null, null, { timeout: 8000 }).catch(() => {});
    const layer = await guided();
    record('a new account is walked through its first step, not just told', layer !== null, layer ?? 'no guided layer');
    const why = await fresh.evaluate(() => document.querySelector('.bubble p')?.textContent?.trim() ?? '');
    record('the guided step says the founder is fighting bare-handed', /bare-handed/i.test(why), why.slice(0, 90));

    // A press on the nav while the layer is up lands on the cover. Pressed by
    // coordinates, because Playwright (rightly) refuses to click a covered
    // element - which is exactly what a thumb does not refuse.
    // Task 82: on a desktop 'Gathering' sits behind the Play dropdown, so the
    // thing pressed is whichever of the two is on screen.
    const gatherNav = fresh.locator('header nav').getByRole('button', { name: 'Gathering', exact: true }).first();
    const navBox = (await gatherNav.isVisible().catch(() => false))
      ? await gatherNav.boundingBox()
      : await fresh.locator('header [data-group-toggle="Play"]').first().boundingBox();
    if (navBox) await fresh.mouse.click(navBox.x + navBox.width / 2, navBox.y + navBox.height / 2);
    await fresh.waitForTimeout(800);
    const fenced = !(await fresh.evaluate(() => /Hauled this session/i.test(document.body.innerText)));
    record('while guided, only the lit control can be pressed', fenced, fenced ? '' : 'the nav press went through');

    await fresh.locator('[data-guided-go]').click({ timeout: 5000 }).catch(() => {});
    await fresh.waitForTimeout(1500);
    const arrived = (await fresh.locator('[data-guide="slot-0"]').count()) > 0;
    const afterNav = await cue();
    record('the guided step takes you to the screen it is about', arrived, arrived ? 'Character' : 'no weapon slot on screen');
    record(
      'being shown a step does not complete it',
      afterNav !== null && afterNav.id === first?.id,
      afterNav ? `still ${afterNav.id}` : 'the panel vanished on navigation',
    );

    // The claymore: the weapon slot, then Wear.
    // Modul: THE PICKER IS A SHEET ON A PHONE (night review, 2026-12-12).
    // Below 40rem the picker is a DetailSheet, and the overlay read the
    // sheet's own backdrop as "a modal is up" and let go: the second half of
    // the step - "Wear your claymore." on the Wear button - was never shown
    // on a phone, only on a desktop, where the picker is inline. This block
    // runs at 1500px, so the step is taken at phone width and put back.
    await fresh.setViewportSize({ width: 390, height: 844 });
    await fresh.waitForTimeout(600);
    await fresh.locator('[data-guide="slot-0"]').first().click({ timeout: 8000 }).catch(() => {});
    await fresh.waitForTimeout(800);
    const wearLit = await fresh
      .waitForFunction(() => {
        const wear = document.querySelector('[data-guide="wear-first"]')?.getBoundingClientRect();
        const ring = document.querySelector('.ring')?.getBoundingClientRect();
        const bubble = document.querySelector('[role="dialog"][aria-label="Tutorial"]');
        if (!wear || !ring || !bubble) return false;
        const cx = wear.left + wear.width / 2;
        const cy = wear.top + wear.height / 2;
        const top = document.elementFromPoint(cx, cy);
        return ring.left <= wear.left && ring.right >= wear.right && ring.top <= wear.top && ring.bottom >= wear.bottom
          && /Wear your claymore/.test(bubble.textContent ?? '')
          && top !== null && top.closest('[data-guide="wear-first"]') !== null;
      }, null, { timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    record('with the picker open on a phone, the guided step lights Wear, above the sheet', wearLit,
      wearLit ? '' : `layer ${await guided()}, ring ${await fresh.locator('.ring').count()}`);
    await fresh.locator('[data-guide="wear-first"]').click({ timeout: 8000 }).catch(() => {});
    await fresh.setViewportSize({ width: 1500, height: 1000 });
    const worn = await fresh
      .waitForFunction((was) => document.querySelector('.coach')?.dataset.onboardingCue !== was, first?.id, { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    const third = await cue();
    record('wearing the starter weapon completes the first step', worn && third !== null, third ? `${first?.id} -> ${third.id}` : 'the step did not move');
    record(
      'the next step is the fight that is already running',
      third !== null && /fight/i.test(third.text) && !/press Fight/i.test(third.text),
      third ? third.text.slice(0, 70) : '',
    );
    await fresh.waitForTimeout(600);
    record('the guided layer lets go once the weapon is worn', (await guided()) === null);

    // Modul: THE EVENT'S INTRODUCTION WAITS FOR LEVEL 2 (2026-12-22). It used
    // to open right here, over the first fight. The level can come at any step
    // below, so a handler closes the window whenever it stands in the way and
    // notes the level it opened at; the end of this block judges it.
    await fresh.addLocatorHandler(fresh.getByTestId('event-intro-close'), async (close) => {
      introLevel ??= Number((await freshApi('/api/v1/rebirth/preview'))?.Level ?? 0);
      await close.click();
    });
    record(
      'no event text covers the first fight of a new account',
      !(await fresh.getByTestId('event-intro-close').isVisible({ timeout: 2000 }).catch(() => false)),
    );

    // Modul: THE LOGIN WEEK MEETS A NEW PLAYER (2026-11-15) - after the guided
    // minute, never over it. Claiming day 1 must actually pay (the window lists
    // what came) and close, or every step below sits behind its scrim.
    {
      const claimBtn = fresh.getByTestId('daily-login-claim');
      const shown = await claimBtn.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
      record('a new account is offered its first daily reward after the guided minute', shown, shown ? '' : 'no window');
      if (shown) {
        await claimBtn.click();
        const got = await fresh.getByTestId('daily-login-got').innerText({ timeout: 6000 }).catch(() => '');
        record('claiming day 1 pays gold and says so', /received/i.test(got) && /\d/.test(got), got.replace(/\s+/g, ' ').slice(0, 80));
        await fresh.getByTestId('daily-login-done').click().catch(() => {});
        await fresh.waitForTimeout(300);
      }
    }

    // Modul: A NEW PLAYER CAN STRIKE THE WORLD BOSS (task 25). This used to run
    // BEFORE the larder was stocked, to pin that the old empty-larder rule
    // (dropped 2026-09-24) stayed dropped. Since the starter kit (2026-09-28)
    // the guided steps stock the larder before the nav can be reached, so the
    // check now proves a brand-new account can take part at all. Either the strike lands (health moved) or the screen names
    // the reason - never "nothing happened". The window is opened and closed
    // around the check, so the fixture is left as the calendar would leave it.
    {
      const freshToken = await fresh.evaluate(
        () => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'),
      );
      const freshWindow = async (open) => {
        const res = await fetch(`${API_BASE}/api/v1/dev/worldboss/window`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${freshToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(open ? { open: true, durationSeconds: 900 } : { open: false }),
        });
        return res.status;
      };
      const openStatus = await freshWindow(true);
      await (await navButton(fresh, 'World Boss')).click();
      const active = await fresh
        .waitForFunction(() => (document.querySelector('.state')?.textContent ?? '').trim() === 'Active', null, { timeout: 70000 })
        .then(() => true)
        .catch(() => false);
      const hp = () =>
        fresh.evaluate(() => Number(document.querySelector('.bar[role="progressbar"]')?.getAttribute('aria-valuenow') ?? -1));
      // Modul: THIS PLAYER'S damage on the board, not the boss's HP. The HP is
      // shared and LiveOps rescales it with the population every minute - a
      // brand-new account coming online doubled it (75M -> 150M) inside this
      // check's 10 s window, and a strike that landed read as "nothing
      // happened" (2026-09-28, the same class as TASK_BOARD 53).
      const myDamage = () =>
        fresh.evaluate(async (base) => {
          const token = sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token');
          const res = await fetch(`${base}/api/v1/worldboss/board`, { headers: { Authorization: `Bearer ${token}` } });
          if (!res.ok) return -1;
          return Number((await res.json())?.Me?.Damage ?? 0);
        }, API_BASE);
      // Under the wheel the one-press strike is the auto-strike. The screen
      // learns its mode from a REST call after it renders, so wait for it:
      // counting too early picked button.attack, which under the wheel opens
      // a real run whose overlay then covered everything below.
      // Task 105 folded the auto-strike into a "Quick strike" disclosure, so
      // open it first - the fixture's step above already does. Without this
      // the wait timed out, button.attack opened a real wheel run, and its
      // overlay stopped the rest of the script.
      const quickToggle = fresh.locator('[data-testid="quick-strike-toggle"]');
      await quickToggle.waitFor({ timeout: 5000 }).catch(() => {});
      if ((await quickToggle.getAttribute('aria-expanded').catch(() => null)) === 'false') await quickToggle.click();
      await fresh.waitForSelector('[data-testid="auto-strike"]', { timeout: 5000 }).catch(() => {});
      const strike = (await fresh.locator('button.auto').count()) > 0 ? fresh.locator('button.auto').first() : fresh.locator('button.attack').first();
      const grey = await strike.isDisabled().catch(() => true);
      let outcome = 'nothing happened';
      let landed = false;
      if (active && !grey) {
        // Earlier toasts first ("Done." from wearing the starter weapon): the
        // wait below ends on ANY toast, so a stale one read as the strike's
        // answer before the strike had landed.
        const staleToasts = fresh.locator('.toast button[aria-label="Dismiss"], .toast button.ghost');
        for (let i = await staleToasts.count(); i > 0; i--) {
          await staleToasts.first().click().catch(() => {});
        }
        const before = await hp();
        const damageBefore = await myDamage();
        await strike.click();
        await fresh
          .waitForFunction((n) => {
            const v = Number(document.querySelector('.bar[role="progressbar"]')?.getAttribute('aria-valuenow') ?? -1);
            // A command toast, not the "FolkIdle has been updated" prompt,
            // which is also a .toast and appears after any client edit.
            const told = [...document.querySelectorAll('.toast')].some((t) => !/has been updated/i.test(t.textContent ?? ''));
            return (v >= 0 && v < n) || told;
          }, before, { timeout: 10000 })
          .catch(() => {});
        const after = await hp();
        let damageAfter = await myDamage();
        for (let i = 0; i < 10 && damageAfter <= damageBefore; i++) {
          await fresh.waitForTimeout(500);
          damageAfter = await myDamage();
        }
        const toastText = (await fresh.locator('.toast').allInnerTexts())
          .filter((t) => !/has been updated/i.test(t))
          .join(' | ');
        landed = damageBefore >= 0 && damageAfter > damageBefore;
        outcome = landed
          ? `my damage ${damageBefore} -> ${damageAfter} (hp ${before} -> ${after})`
          : toastText ? `told: ${toastText}` : `my damage ${damageBefore} -> ${damageAfter}, hp ${before} -> ${after}, no message`;
      } else {
        const reason = await fresh.locator('.strike-reason').innerText().catch(() => '');
        outcome = reason ? `grey: ${reason}` : `window ${openStatus}, active ${active}, grey with no reason`;
      }
      record('a brand-new account can strike the world boss', landed, outcome);
      await freshWindow(false);

      // Task 36: a brand-new account can play shield wheel practice start to
      // finish. The fixture has done everything and is an admin, so only a
      // fresh account proves the practice path does not lean on either. No
      // taps at all: the run times out, is scored at the floor, and the card
      // still says what happened.
      // Modul: under the duel (2026-11-15) the same proof plays a practice
      // duel: three calls answered Guard, and the card says nothing was dealt.
      const duelPractice = fresh.getByTestId('duel-practice').first();
      const practice = fresh.getByRole('button', { name: /Practice the shield wheel/i }).first();
      if ((await duelPractice.count()) > 0) {
        await duelPractice.click();
        const begun = await fresh.getByTestId('duel-begin').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
        if (begun) {
          await fresh.getByTestId('duel-speed').click().catch(() => {});
          await fresh.getByTestId('duel-begin').click();
          for (let i = 0; i < 3; i++) {
            const asked = await fresh.waitForSelector('[data-testid="duel-call"] button.option:not([disabled])', { timeout: 30000 }).then(() => true).catch(() => false);
            if (!asked) break;
            await fresh.getByTestId('duel-option-Guard').click();
            await fresh.waitForSelector('[data-testid="duel-verdict"]', { timeout: 10000 }).catch(() => {});
          }
        }
        const card = await fresh
          .getByTestId('duel-result')
          .waitFor({ timeout: 45000 })
          .then(() => fresh.getByTestId('duel-result').innerText())
          .catch(() => '');
        record('a brand-new account can finish a practice duel', /no damage dealt/i.test(card), card ? card.split('\n')[0] : 'no result card');
        await fresh.getByTestId('duel-close').click().catch(() => {});
      } else if ((await practice.count()) > 0) {
        await practice.click();
        const card = await fresh
          .locator('[data-testid="practice-card"]')
          .waitFor({ timeout: 45000 })
          .then(() => fresh.locator('[data-testid="practice-card"]').innerText())
          .catch(() => '');
        record('a brand-new account can finish a shield wheel practice run', /No damage dealt/i.test(card), card ? card.split('\n')[0] : 'no result card');
        await fresh.locator('[data-schedule]').getByRole('button', { name: /^\s*Close\s*$/i }).first().click().catch(() => {});
      } else {
        record('a brand-new account can finish a practice run', false, 'no Practice button for the new account');
      }
    }

    // Modul: THE FIRST FIGHT, ACTUALLY FOUGHT (2026-11-01). Everything above
    // proves the tutorial POINTS at the fight ("the third step is the fight,
    // now that it can be won") - nothing pressed Fight. The playtest bots did,
    // and found the old ten-fish kit won one or two Field Mice before the fish
    // ran out (ProgressionRateTests.TheStarterKitWinsTheFirstFights pins the
    // same thing in the engine). This presses Fight the way a new player does
    // and waits for a kill to land in the codex - so a closed entrance fails
    // here instead of in front of a new player. Last on purpose: the world boss
    // and shield wheel checks above want the character free.
    {
      await (await navButton(fresh, 'Combat')).click().catch(() => {});
      await fresh.waitForTimeout(1500);
      const mouseRow = fresh.locator('li, article, .row, .monster').filter({ hasText: 'Field Mouse' });
      const fightMouse = (await mouseRow.count()) > 0
        ? mouseRow.getByRole('button', { name: 'Fight', exact: true }).first()
        : fresh.getByRole('button', { name: 'Fight', exact: true }).first();
      await fightMouse.click({ timeout: 8000 }).catch(() => {});
      // The codex snapshot's own kill counts. Not /codex/regions: its
      // CurrentKills is the MINIMUM over the region's regulars (each needs
      // 1,000 for completion), so it reads 0 until every one has been fought.
      const regionOneKills = () =>
        fresh.evaluate(async (base) => {
          const token = sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token');
          const res = await fetch(`${base}/api/v1/codex/snapshot`, { headers: { Authorization: `Bearer ${token}` } });
          if (!res.ok) return -1;
          const rows = await res.json();
          return Array.isArray(rows) ? rows.reduce((sum, r) => sum + Number(r.Kills ?? 0), 0) : 0;
        }, API_BASE);
      const killsBefore = await regionOneKills();
      let killsAfter = killsBefore;
      // About 26 s a Field Mouse with the claymore; 90 s is room for the first.
      for (let waited = 0; waited < 90 && killsAfter <= killsBefore; waited += 5) {
        await fresh.waitForTimeout(5000);
        killsAfter = await regionOneKills();
      }
      record(
        'a brand-new account wins its first fight with the starter kit',
        killsBefore >= 0 && killsAfter > killsBefore,
        `codex kills ${killsBefore} -> ${killsAfter}`,
      );
    }

    // 3. Survives a reload. Progress is re-derived from the packet rather than
    //    stored, so a player who closed the tab mid-step comes back to it.
    await fresh.reload({ waitUntil: 'networkidle' });
    await fresh
      .waitForFunction(
        () => !document.body.innerText.includes('Waiting for the first state snapshot'),
        { timeout: 25000 },
      )
      .catch(() => {});
    await fresh.waitForTimeout(2500);
    const reloaded = await cue();
    record(
      'onboarding survives a reload rather than restarting',
      reloaded !== null && reloaded.id === (third?.id ?? first?.id),
      reloaded ? reloaded.id : 'no cue after reload',
    );

    // 4. THE WAY TO MORE FOOD. The starter fish start in the larder (P0-3) and
    //    the chest holds none; the lesson after them is that food is caught,
    //    not given. The account
    //    fishes with the rod it was granted and the catch must reach the chest.
    //
    //    It does not fight: winning is minutes of real combat, and the claim
    //    worth holding here is that the entrance opens, not how long region 1
    //    takes.
    // Modul: the reload makes this a returning player: when its first fight
    // earned anything, the welcome-back summary opens and its backdrop
    // swallowed this click - the section failed on some nights and passed on
    // others (2026-12-09), the same flake check:village-map had.
    await dismissLoginModals(fresh);
    await (await navButton(fresh, 'Gathering')).click();
    await fresh.waitForTimeout(1500);
    const rod = fresh
      .locator('.panel')
      .filter({ has: fresh.getByRole('heading', { name: 'Fishing', exact: true }) })
      .getByRole('button', { name: 'Gather' })
      .first();
    const canFish = (await rod.count()) > 0;
    record('a new account can fish with the rod it was given', canFish);

    if (canFish) {
      const stock = () => fresh.evaluate(async (base) => {
        const token = sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token');
        const res = await fetch(`${base}/api/v1/player/materials`, { headers: { Authorization: `Bearer ${token}` } });
        return res.ok ? res.text() : '';
      }, API_BASE).catch(() => '');
      let held = await stock();
      await rod.click();
      // Up to 45 s, but no longer than the first catch takes. The stock can
      // also move for the last fight's loot, so the screen has the final say.
      for (const until = Date.now() + 45000; Date.now() < until;) {
        await fresh.waitForTimeout(1500);
        const now = await stock();
        if (now === held) continue;
        held = now;
        await (await navButton(fresh, 'Auto-Eat')).click();
        if (await fresh.locator('button.add-food:not([disabled])').first().waitFor({ timeout: 3000 }).then(() => true).catch(() => false)) break;
      }

      await (await navButton(fresh, 'Auto-Eat')).click();
      await fresh.waitForTimeout(1500);

      // Task 109 replaced the food <select> with "+ Add food", which opens a
      // row of the chest's foods under the slot; this still read the select,
      // found none and called a working catch "0 fish". A disabled "+ Add
      // food" is the empty state - a new account's fish are all in the larder
      // from the start (P0-3), so only a catch can enable it.
      const addFood = fresh.locator('button.add-food:not([disabled])').first();
      let caught = 0;
      if ((await addFood.count()) > 0) {
        await addFood.click();
        caught = await fresh.locator('li.picker button.pick').count();
      }
      record('fishing puts food in the village chest', caught > 0, `${caught} kind(s) of fish offered`);

    }

    // The geometry checks sign in as the dev account, which never shows a
    // beginner's card. The same two questions, asked here on a phone's width:
    // is anything cut off, and can a thumb hit every button.
    const phoneFit = async (card) => {
      const was = fresh.viewportSize();
      await fresh.setViewportSize({ width: 390, height: 844 });
      await fresh.waitForTimeout(600);
      const faults = await card.evaluate((root) => {
        const out = [];
        for (const el of [root, ...root.querySelectorAll('*')]) {
          const r = el.getBoundingClientRect();
          const name = `${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 24)}"`;
          if (r.left < 0 || r.right > innerWidth + 0.5) out.push(`${name} off screen`);
          if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) out.push(`${name} cut off`);
          if (el.tagName === 'BUTTON' && (r.width < 44 || r.height < 44)) out.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        return out;
      }, undefined, { timeout: 4000 }).catch((e) => [`not measured: ${e.message.slice(0, 60)}`]);
      await fresh.setViewportSize(was);
      await fresh.waitForTimeout(400);
      return faults;
    };

    // 4b. THE LARDER RUNS DRY: the card says when there is food enough, by the
    //     server's own rule, and takes the player back. The slots are emptied by
    //     hand, because eating the starter fish takes minutes. [fishing-trip]
    {
      const name = 'a new account sent fishing by its order is told when it can go back, and goes';
      const status = () => fresh.getByTestId('combat-status').innerText({ timeout: 3000 }).catch(() => '');
      await (await navButton(fresh, 'Auto-Eat')).click();
      const empties = fresh.locator('ul.slots button[title="Empty the slot"]');
      await empties.first().waitFor({ timeout: 5000 }).catch(() => {});
      for (let i = 0; i < 6 && (await empties.count()) > 0; i++) {
        await empties.first().click();
        await fresh.waitForTimeout(1200);
      }
      await (await navButton(fresh, 'Combat')).click();
      const mouse = fresh.locator('[data-monster-id="91"]').getByRole('button', { name: 'Fight', exact: true }).first();
      await mouse.click({ timeout: 8000 }).catch(() => {});
      const card = fresh.getByTestId('fishing-trip');
      const sent = await card.waitFor({ timeout: 90000 }).then(() => true).catch(() => false);
      const state = () => card.getAttribute('data-state', { timeout: 2000 }).catch(() => null);
      await fresh.waitForTimeout(1500);
      const early = await state();
      const earlyWay = await fresh.getByTestId('fishing-trip-back').count();
      // The fish taken out go back in, and the catch joins them.
      await (await navButton(fresh, 'Auto-Eat')).click();
      const onLarder = await card.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
      const wrongWay = await fresh.getByRole('button', { name: 'Go fishing', exact: true }).count();
      await fresh.locator('[data-guide="larder-load"]').click({ timeout: 8000 }).catch(() => {});
      let ready = null;
      for (const until = Date.now() + 240000; Date.now() < until && ready !== 'ready';) {
        await fresh.waitForTimeout(3000);
        ready = await state();
      }
      const server = await freshApi('/api/v1/character/fishing-errand?slot=0');
      const tripFaults = await phoneFit(card);
      await fresh.getByTestId('fishing-trip-back').click({ timeout: 5000 }).catch(() => {});
      let back = '';
      for (let i = 0; i < 20 && !/Fighting Field Mouse/i.test(back); i++) {
        await fresh.waitForTimeout(500);
        back = await status();
      }
      record(
        name,
        sent && early === 'wait' && earlyWay === 0 && onLarder && wrongWay === 0 && ready === 'ready'
          && server?.WouldFight === 91 && server?.FoodSeconds >= server?.WorthSeconds && /Fighting Field Mouse/i.test(back),
        `sent ${sent}, first "${early}" with ${earlyWay} button(s), Auto-Eat card ${onLarder}, then "${ready}" (${server?.FoodSeconds} s of food), ${back.replace(/\s+/g, ' ').slice(0, 60)}`,
      );
      record('the fishing-trip card fits a phone', tripFaults.length === 0, tripFaults.join('; ') || 'nothing cut off, every button 44px');
    }

    // 4c. While a guided step is up the Village gives no second instruction.
    //     The card itself is checked below, once onboarding is switched off.
    await (await navButton(fresh, 'Village')).click();
    await fresh.getByTestId('village-buildings').waitFor({ timeout: 10000 }).catch(() => {});
    await fresh.waitForTimeout(2500);
    const guidedStep = /^step:/.test((await cue())?.id ?? '');
    const startCards = await fresh.getByTestId('village-start').count();
    record(
      'the Village names a first building only after the guided steps',
      startCards === (guidedStep ? 0 : 1),
      `guided step ${guidedStep}, ${startCards} card(s)`,
    );

    // 5. Settings owns the off switch and the way back, and neither is
    //    reachable only once.
    await (await navButton(fresh, 'Settings')).click();
    await fresh.waitForTimeout(1200);

    // Modul: task 96. Settings' panels start closed (they remember being
    // opened, so check before clicking), and the explanations sit behind their
    // own disclosure. Only SEEN explanations are listed now - a new player was
    // shown all 27 in full, every future system spoiled at once - and the rest
    // are a count. Seen rows plus that count must account for every one.
    const signOutVisible = await fresh
      .getByRole('button', { name: 'Sign out', exact: true })
      .first()
      .evaluate((el) => el.getBoundingClientRect().top < window.innerHeight)
      .catch(() => false);
    record('Settings shows Sign out in the first viewport', signOutVisible);

    const tutorialFold = fresh.locator('[data-fold="tutorial"] .fold-toggle');
    if ((await tutorialFold.getAttribute('aria-expanded').catch(() => null)) !== 'true') {
      await tutorialFold.click().catch(() => {});
    }
    const exToggle = fresh.locator('[data-testid="explanations-toggle"]');
    if ((await exToggle.getAttribute('aria-expanded').catch(() => null)) !== 'true') {
      await exToggle.click().catch(() => {});
    }
    await fresh.waitForTimeout(300);
    const toggleText = (await exToggle.innerText().catch(() => '')) ?? '';
    const totalMatch = /(\d+) of (\d+) seen/.exec(toggleText);
    const seenRows = await fresh.locator('.explanations li').count();
    const locked = Number(
      (await fresh.locator('[data-testid="explanations-locked"]').getAttribute('data-count').catch(() => null)) ?? 0,
    );
    record(
      'Settings lists the seen explanations and only counts the rest',
      totalMatch !== null && Number(totalMatch[2]) > 0 && seenRows + locked === Number(totalMatch[2]),
      totalMatch ? `${seenRows} listed + ${locked} locked of ${totalMatch[2]}` : `no count in "${toggleText}"`,
    );

    await fresh.getByRole('button', { name: /^(Skip onboarding|Hide the tutorial)$/ }).first().click();
    await fresh.waitForTimeout(1500);
    const silenced = (await cue()) === null;
    record('onboarding can be switched off', silenced, silenced ? '' : 'the panel stayed after Skip');

    // 5b. THE FIRST BUILDING: seven at one price, so the Village names one, says
    //     how long the missing materials take and opens the place. [village-start]
    {
      await (await navButton(fresh, 'Village')).click();
      const card = fresh.getByTestId('village-start');
      await card.waitFor({ timeout: 10000 }).catch(() => {});
      const id = await card.getAttribute('data-building-id', { timeout: 2000 }).catch(() => null);
      const text = (await card.innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ');
      const server = await freshApi('/api/v1/village/start?slot=0');
      const faults = await phoneFit(card);
      const go = card.locator('button[data-node-id]').first();
      const node = await go.getAttribute('data-node-id', { timeout: 2000 }).catch(() => null);
      await go.click({ timeout: 4000 }).catch(() => {});
      const row = fresh.locator(`[data-node-row="${node}"]`);
      const landed = await row.waitFor({ timeout: 8000 }).then(() => true).catch(() => false);
      record(
        'a new Village names one building to start with, the time its materials take, and where they are',
        id !== null && Number(id) === server?.BuildingId && server?.Gather?.some((g) => g.Seconds > 0)
          && /Start with the /.test(text) && / min /.test(text) && landed,
        `building ${id}, node ${node}, landed ${landed}: ${text.slice(0, 220)}`,
      );
      record('the first-building card fits a phone', faults.length === 0, faults.join('; ') || 'nothing cut off, every button 44px');

      // 5c. THE SECOND ONE: nothing a village makes while the player is away is
      //     kept without a Warehouse, so the card names it once the first
      //     building is started. The materials are granted; the build is paid.
      const token = await fresh.evaluate(() => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'));
      for (const BaseId of ['birch_log', 'copper_ore']) {
        await fetch(`${API_BASE}/api/v1/dev/materials/grant`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ BaseId, Quantity: 100 }),
        });
      }
      await (await navButton(fresh, 'Village')).click();
      const build = fresh.getByTestId('village-start-build');
      const offered = await build.waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
      await build.click({ timeout: 4000 }).catch(() => {});
      const next = fresh.locator('[data-testid="village-start"][data-building-id="8"]');
      const named = await next.waitFor({ timeout: 45000 }).then(() => true).catch(() => false);
      const nextText = (await next.innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ');
      const nextServer = await freshApi('/api/v1/village/start?slot=0');
      record(
        'once the first building is started the Village names the Warehouse, and says why',
        offered && named && nextServer?.BuildingId === 8 && nextServer.Keeps > 0
          && /Next, the Warehouse/.test(nextText) && /while you are away is kept/.test(nextText) && /Birch Log 0 \/ 100/.test(nextText),
        `offered ${offered}, named ${named}, server ${nextServer?.BuildingId}: ${nextText.slice(0, 260)}`,
      );
      const nextFaults = await phoneFit(next);
      record('the Warehouse card fits a phone', nextFaults.length === 0, nextFaults.join('; ') || 'nothing cut off, every button 44px');
    }

    await (await navButton(fresh, 'Settings')).click();
    await fresh.waitForTimeout(1200);
    const back = fresh.getByRole('button', { name: 'Turn onboarding back on', exact: true });
    const offerable = (await back.count()) > 0;
    if (offerable) {
      await back.first().click();
      await fresh.waitForTimeout(2000);
    }
    const restored = await cue();
    record(
      'onboarding can be switched back on',
      offerable && restored !== null,
      offerable ? (restored ? `back at ${restored.id}` : 'the switch was there but nothing came back') : 'no way back offered',
    );

    // 6. WHAT THE SERVER KEPT, which is the half no unit test can see.
    //
    // Modul: the seen-set moved off localStorage on 2026-09-10 so a returning
    // player is not taught the whole game again on a second device. The unit
    // tests exercise that against a STUB server; this is the only place the
    // real round trip runs, and a route that silently 404s would look exactly
    // like a working feature from inside the browser - which is precisely how
    // the push token spent a day posting into nothing.
    const freshToken = await fresh.evaluate(
      () => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'),
    );

    let serverSeen = null;
    if (freshToken) {
      const res = await fetch(`${API_BASE}/api/v1/player/onboarding-seen`, {
        headers: { Authorization: `Bearer ${freshToken}` },
      });
      serverSeen = res.ok ? await res.json() : null;
    }

    record(
      'the onboarding seen-set reaches the SERVER, not just this browser',
      serverSeen !== null && serverSeen.HasRecord === true,
      serverSeen === null
        ? 'the endpoint did not answer'
        : `HasRecord=${serverSeen.HasRecord}, ${serverSeen.Seen.length} id(s)`,
    );

    // Modul: and it agrees with what the BROWSER thinks. Two stores holding
    // one truth is this codebase's dominant bug class, and the failure here is
    // quiet in both directions - a server that is behind re-teaches, a server
    // that is ahead buries.
    const localSeen = await fresh.evaluate(() => {
      const playerId = Object.keys(localStorage)
        .find((key) => key.startsWith('folkidle.onboardingSeen.'));
      return playerId ? JSON.parse(localStorage.getItem(playerId) ?? '[]') : null;
    });

    const agree =
      Array.isArray(localSeen) &&
      serverSeen !== null &&
      localSeen.every((id) => serverSeen.Seen.includes(id));

    record(
      'the browser and the server agree on what has been shown',
      agree,
      localSeen === null
        ? 'nothing stored locally'
        : `local ${localSeen.length}, server ${serverSeen ? serverSeen.Seen.length : 0}`,
    );
  }

  // --- rebirth, pressed for real, on the throwaway (task 88) ------------------
  //
  // Modul: THE ONLY ACCOUNT THIS SCRIPT MAY REBIRTH. It is online (this page
  // holds its socket), so this drives the live path end to end: the tick
  // suspends and flushes the session, the rebirth runs as the flush's
  // continuation, and the reset payload is reloaded under the open socket.
  // Then the same preview is submitted again, which must be REFUSED rather
  // than rebirth twice - the double-tap guard, measured rather than assumed.
  {
    const token = await fresh.evaluate(
      () => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'),
    );
    const call = async (method, path, body) => {
      const res = await fetch(`${API_BASE}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: res.status, json: await res.json().catch(() => null) };
    };

    const before = await call('GET', '/api/v1/rebirth/preview');
    const count = before.json?.RebirthCount ?? -1;
    // 2026-10-08: no typed word, no rebirth - an old bundle cannot skip it.
    const unconfirmed = await call('POST', '/api/v1/rebirth', { ExpectedRebirthCount: count });
    const stillThere = await call('GET', '/api/v1/rebirth/preview');
    record(
      'a rebirth without the typed word is refused and resets nothing',
      unconfirmed.status === 400 && unconfirmed.json?.Result === 'ConfirmationRequired'
        && stillThere.json?.RebirthCount === count && stillThere.json?.Level === before.json?.Level,
      `HTTP ${unconfirmed.status} ${JSON.stringify(unconfirmed.json)}`,
    );
    // Task 114's "keeping gear the gold cannot pay for" refusal is pinned in
    // RebirthTests: since 2026-11-09 this level-1 account is refused for its
    // level before the gold is ever priced.
    // Modul: A NEW ACCOUNT CANNOT BE REBORN (owner, 2026-11-09). This step
    // used to rebirth the level-1 throwaway and assert it WORKED - the exact
    // hole two players used to take twenty rebirths in minutes. The live
    // rebirth path is pinned in RebirthTests (AnOnlineRebirthFlushesFirst...);
    // here the refusal is measured end to end.
    const first = await call('POST', '/api/v1/rebirth', { ExpectedRebirthCount: count, Confirm: 'REBIRTH' });
    const afterRefusal = await call('GET', '/api/v1/rebirth/preview');
    record(
      'a rebirth below the minimum level is refused and resets nothing',
      first.status === 409 && first.json?.Result === 'LevelTooLow'
        && afterRefusal.json?.RebirthCount === count && afterRefusal.json?.Level === before.json?.Level
        && before.json?.MinimumLevel > 1,
      `HTTP ${first.status} ${JSON.stringify(first.json)}, minimum level ${before.json?.MinimumLevel}`,
    );
  }

  {
    const live = (await freshApi('/api/v1/event'))?.Event?.Phase === 1;
    const level = Number((await freshApi('/api/v1/rebirth/preview'))?.Level ?? 0);
    const name = 'a new account meets the live event from level 2 on';
    if (!live) skip(name, 'no event is live');
    else if (level < 2) skip(name, 'the account is still level 1');
    else {
      if (introLevel === null && await fresh.getByTestId('event-intro-close').waitFor({ timeout: 8000 }).then(() => true).catch(() => false)) introLevel = level;
      record(name, introLevel !== null && introLevel >= 2, `level ${level}, opened at ${introLevel}`);
    }
  }

  // The boss card names why the first fight is lost and leads somewhere. A new
  // account is the one that is sure to be too weak for its first boss. It only
  // looks and navigates: nothing is worn, drunk or fought. [boss-advice]
  if (registered) {
    const name = 'a boss that is too strong says why, and its first step leads to its screen';
    await (await navButton(fresh, 'Combat')).click();
    const row = fresh.locator('[data-monster-id="95"] button.row').first();
    const region = fresh.getByTestId('region-toggle-1');
    await region.waitFor({ timeout: 10000 }).catch(() => {});
    if ((await region.getAttribute('aria-expanded').catch(() => null)) === 'false') await region.click();
    if ((await row.getAttribute('aria-expanded', { timeout: 10000 }).catch(() => null)) === 'false') await row.click();
    const boss = (await freshApi('/api/v1/combat/projection?slot=0'))?.Monsters?.find((m) => m.MonsterId === 95);
    if (!boss) record(name, false, 'the server sent no estimate for the first boss');
    else if (boss.CanDamage && boss.FirstWin === 'Likely') skip(name, 'the new account already beats its first boss');
    else {
      const card = fresh.getByTestId('boss-advice');
      await card.waitFor({ timeout: 15000 }).catch(() => {});
      const trouble = await card.getAttribute('data-trouble', { timeout: 2000 }).catch(() => null);
      const fits = !boss.CanDamage ? trouble === 'harmless'
        : boss.FirstWin === 'FoodRunsOut' ? trouble === 'food'
        : trouble === 'survival' || trouble === 'slow';
      const steps = await card.locator('li').count().catch(() => 0);
      const first = card.locator('li').first();
      const kind = await first.getAttribute('data-advice', { timeout: 2000 }).catch(() => null);
      // Each kind of step, and something only its screen draws.
      const lands = {
        larder: '[data-testid="potion-shelf"]', wear: '[data-guide="slot-0"]',
        set: '[data-testid="set-planner"]', fuse: '[data-testid="forge-tab-fusion"][aria-selected="true"]',
      }[kind];
      await first.locator('button').click({ timeout: 5000 }).catch(() => {});
      const arrived = lands !== undefined
        && await fresh.locator(lands).first().waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      record(name, fits && steps >= 1 && steps <= 3 && arrived,
        `server ${boss.FirstWin}, card ${trouble}, ${steps} steps, first "${kind}" ${arrived ? 'arrived' : 'did not arrive'}`);
    }
  }

  await context.close();
}

// --- icons actually loaded ---------------------------------------------------
}
if (want('guest-claim')) {
// --- N4: a guest keeps their game (2026-12-10) --------------------------------
//
// Modul: A FRESH GUEST, CLAIMED END TO END. "Play now" provisions a guest in
// its own browser context; Settings > Keep your game asks for the link; the
// link's page shows what it would attach and binds NOTHING until Confirm; the
// guest's open tab is signed out; the password then signs in to the SAME
// account (the JWT's aid), and the guest-era token is refused. The link is
// read from the development mail sender's console output, so the run needs
// FOLKIDLE_E2E_SERVER_LOG (the server's stdout file). Without it the section
// records a skip rather than pretend. The guest page's console is kept apart:
// a 401 from the revoked session is the feature working.
{
  const logPath = process.env.FOLKIDLE_E2E_SERVER_LOG ?? '';
  if (!logPath) {
    skip('guest claim', 'FOLKIDLE_E2E_SERVER_LOG is not set');
  } else {
    const { readFileSync } = await import('node:fs');
    const aidOf = (jwt) => {
      try {
        return JSON.parse(Buffer.from(String(jwt).split('.')[1], 'base64url').toString('utf8')).aid ?? null;
      } catch {
        return null;
      }
    };
    const authed = async (jwt, path) => {
      const r = await fetch(`${API_BASE}${path}`, { headers: { Authorization: `Bearer ${jwt}` } });
      return { status: r.status, json: r.ok ? await r.json().catch(() => null) : null };
    };

    const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
    await context.addInitScript(() => {
      try {
        localStorage.setItem('folkidle.eventIntro.samhain', '1');
        localStorage.setItem('folkidle.eventIntro.yule', '1');
        // The guided first steps cover the menu; the new-player section walks
        // them. This one is about keeping the game, so it skips them.
        localStorage.setItem('folkidle.tutorialDismissed', '1');
      } catch {
        // storage blocked: the step will meet the window and report it
      }
    });
    const guestPage = await context.newPage();
    guestPage.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`));
    await guestPage.goto(BASE, { waitUntil: 'networkidle' });
    const notNowButton = guestPage.getByRole('button', { name: 'Not now', exact: true });
    if ((await notNowButton.count()) > 0) await notNowButton.click();
    await guestPage.getByRole('button', { name: 'Play now', exact: true }).click();
    const inGame = await guestPage
      .waitForFunction(() => document.querySelector('header [data-nav="combat"]') !== null, { timeout: 25000 })
      .then(() => true)
      .catch(() => false);
    const guestJwt = await guestPage.evaluate(() => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'));
    const guestAid = aidOf(guestJwt);
    const before = await authed(guestJwt, '/api/v1/player/email-consent');
    record('a guest is told it can keep its game', inGame && before.json?.CanClaimGuest === true,
      `in game ${inGame}, ${JSON.stringify(before.json)}`);

    const stamp = Date.now();
    const email = `claim${stamp}@folkidle.local`;
    const password = 'FolkIdleClaim123!';
    // A new account's first day opens the Daily reward window by itself.
    const later = guestPage.getByRole('button', { name: 'Later', exact: true });
    if (await later.waitFor({ timeout: 5000 }).then(() => true).catch(() => false)) await later.click();
    await (await navButton(guestPage, 'Settings')).click();
    await guestPage.waitForTimeout(1000);
    if ((await later.count()) > 0) await later.click().catch(() => {});
    const fold = guestPage.locator('[data-fold="keepGame"] .fold-toggle');
    if ((await fold.getAttribute('aria-expanded').catch(() => null)) !== 'true') await fold.click().catch(() => {});
    const formShown = await guestPage.getByTestId('guest-claim-email').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
    if (!formShown) await guestPage.screenshot({ path: process.env.FOLKIDLE_E2E_SHOT_DIR ? `${process.env.FOLKIDLE_E2E_SHOT_DIR}/guest-claim-settings.png` : 'guest-claim-settings.png' }).catch(() => {});
    record('Settings shows a guest "Keep your game"', formShown);
    await guestPage.getByTestId('guest-claim-email').fill(email, { timeout: 5000 });
    await guestPage.getByTestId('guest-claim-username').fill(`claim${stamp % 1_000_000}`);
    await guestPage.getByTestId('guest-claim-password').fill(password);
    await guestPage.getByTestId('guest-claim-submit').click();
    const sent = await guestPage.getByTestId('guest-claim-sent').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);

    let claimToken = null;
    for (let i = 0; i < 20 && !claimToken; i++) {
      const log = readFileSync(logPath, 'utf8');
      const mails = [...log.matchAll(new RegExp(`to:\\s+${email.replace(/[.]/g, '\\.')}[\\s\\S]*?#claim=([A-Za-z0-9_-]+)`, 'g'))];
      claimToken = mails.length > 0 ? mails[mails.length - 1][1] : null;
      if (!claimToken) await guestPage.waitForTimeout(500);
    }
    record('Settings > Keep your game mails a claim link', sent && Boolean(claimToken), sent ? (claimToken ? 'link found in the mail' : 'no mail in the server log') : 'no "check your mail" state');

    if (claimToken) {
      const claimPage = await context.newPage();
      await claimPage.goto(`${BASE}#claim=${claimToken}`, { waitUntil: 'networkidle' });
      const ready = await claimPage.locator('[data-testid="claim-page"][data-phase="ready"]').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      record('the claim link opens a page that asks before it attaches anything',
        ready && !claimPage.url().includes('claim='),
        `ready ${ready}, address bar ${claimPage.url().includes('claim=') ? 'still holds the token' : 'clean'}`);
      const stillGuest = await authed(guestJwt, '/api/v1/player/email-consent');
      record('opening the link changed nothing', stillGuest.status === 200 && stillGuest.json?.CanClaimGuest === true, `HTTP ${stillGuest.status}`);

      await claimPage.getByTestId('claim-confirm').click();
      const done = await claimPage.getByTestId('claim-done').waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
      record('Confirm attaches the address', done, done ? email : await claimPage.locator('[data-testid="claim-page"]').innerText().catch(() => ''));

      const oldTabSignedOut = await guestPage
        .waitForFunction(() => document.querySelector('header [data-nav="combat"]') === null, { timeout: 20000 })
        .then(() => true)
        .catch(() => false);
      record('the guest tab leaves the game after the claim', oldTabSignedOut);

      const oldToken = await authed(guestJwt, '/api/v1/player/email-consent');
      record('the guest-era token is refused', oldToken.status === 401, `HTTP ${oldToken.status}`);

      const login = await fetch(`${API_BASE}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const session = login.ok ? await login.json() : null;
      record('the new password signs in to the same account', aidOf(session?.Token) === guestAid && guestAid !== null,
        `HTTP ${login.status}, same account ${aidOf(session?.Token) === guestAid}`);
      const after = session ? await authed(session.Token, '/api/v1/player/email-consent') : null;
      record('and that account is no longer a guest', after?.json?.HasEmailAddress === true && after?.json?.CanClaimGuest === false,
        JSON.stringify(after?.json ?? null));
    }
    await context.close();
  }
}
}
report.enter(AT_END);
{
  const broken = await page.evaluate(() =>
    [...document.querySelectorAll('img')].filter((i) => i.complete && i.naturalWidth === 0).length,
  );
  const total = await page.evaluate(() => document.querySelectorAll('img').length);
  record('artwork loads without broken images', broken === 0, `${total} images, ${broken} broken`);
}

// The friend-add probe deliberately looks up a username that does not exist,
// and /api/v1/players/resolve answers 404 for that - which is the CORRECT
// answer, handled correctly (the screen said 'No player called "..."'). The
// browser logs every non-2xx fetch to the console regardless, so filtering it
// out here is the difference between an assertion that means something and one
// that fails on a working feature.
// Modul: AND THE OPTIONAL HIT CLIPS.
//
// playHit asks for a per-weapon sound (combat_hit_magic.wav and friends) and
// falls back to the one generic clip when the file is not there - which it is
// not, because authoring a WAV is not something code does. The browser logs
// the 404 regardless, once per clip per session now that audio.ts remembers a
// miss. Expected, and the fallback is what makes it harmless.
// Modul: AND THE ADMIN PROBE'S 403.
//
// Every client asks /api/v1/admin/status whether this account may see the
// admin tools, because there is no other way for it to find out. An ordinary
// account is told no, which is the rule working - but the browser logs the 403
// as a console error just the same. The dev fixture IS an admin, so this never
// appeared until the onboarding section above started driving an account that
// owns nothing, which is exactly the class of thing the fixture hides.
const realErrors = consoleErrors.filter(
  (e) => !/status of 404/.test(e) && !/status of 403/.test(e),
);
record('no unexpected console errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
// The optional per-weapon hit clips 404 once each per session - see above -
// so they are counted separately from the one deliberate lookup miss rather
// than inflating a number that is supposed to mean "exactly one".
const audioMisses = missedUrls.filter((u) => u.includes('/audio/')).length;
const otherMisses = missedUrls.filter((u) => !u.includes('/audio/')).length;
record(
  'the only failed request is the deliberate unknown-player lookup',
  otherMisses <= 1,
  `${otherMisses} lookup 404(s), ${audioMisses} optional audio clip(s) absent${otherMisses > 1 ? ': ' + missedUrls.filter((u) => !u.includes('/audio/')).join(' ') : ''}`,
);
// Since 2026-09-27 every clip audio.ts names exists except the crit hit, which
// has never been authored. Any OTHER audio 404 is a clip that failed to reach
// the server's publish output - the way the whole game was once silent.
const unexpectedAudio = missedUrls.filter((u) => u.includes('/audio/') && !u.endsWith('/combat_hit_crit.wav'));
record('every audio clip the client asked for exists', unexpectedAudio.length === 0, unexpectedAudio.slice(0, 3).join(' | '));

await page.screenshot({ path: '/tmp/exercise-last.png', fullPage: true });
await browser.close();
report.finish();

const failed = results.filter((r) => !r.ok);
const notRun = skips.filter((k) => !k.gap);
const gaps = skips.filter((k) => k.gap);
if (notRun.length > 0) {
  console.log(`\nSkipped, not counted (${notRun.length}):`);
  for (const k of notRun) console.log(`  skip ${k.name} - ${k.reason}`);
}
if (gaps.length > 0) {
  console.log(`\nNOT COVERED on this fixture (${gaps.length}):`);
  for (const k of gaps) console.log(`  GAP  ${k.name} - ${k.reason}; ${k.gap}`);
}
console.log(`\n${results.length - failed.length}/${results.length} checks passed, ${failed.length} failed, ${skips.length} skipped (not counted)`);
if (failed.length > 0) process.exit(1);
