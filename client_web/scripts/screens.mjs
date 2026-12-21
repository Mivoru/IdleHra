// Modul: ONE list of the game's screens, and the sign-in that reaches them.
//
// This existed three times - in smoke-screens.mjs, overlap-check.mjs and now a
// third checker - and every copy rotted separately. smoke-screens was still
// asking for 'Larder' (the nav has said 'Auto-Eat' for a long time), 'Social'
// (it is 'Community'), 'Chat' (a dock, not a screen) and 'Bank' (the chrono bank,
// deleted 2026-09-02), while never visiting Map, Leaderboards, Ancestors,
// Inheritance, Skill Tree or Wiki at all. overlap-check had its own different
// subset with its own different gaps.
//
// A missing label announces itself as a click timeout eventually. A screen no
// checker visits announces nothing ever, which is the half that matters: six of
// them were going unchecked. So the list lives once, and `assertMatchesNav`
// makes the nav itself the authority rather than this file.
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Modul: THIS FILE CANNOT `import` i18n.ts DIRECTLY.
//
// screens.mjs runs under plain `node`, not Vite - and Node 24's native loader
// does strip TypeScript syntax, but it still enforces real ESM resolution,
// which refuses i18n.ts's own extensionless relative import
// (`from '../net/config'`) that only a bundler resolves. Confirmed by hand:
// `node -e "import('./src/lib/ui/i18n.ts')"` throws
// "Cannot find module '...\\net\\config'" before it ever reaches this file.
//
// So LANGUAGES' codes and STORAGE_KEY are pulled out of the real source with
// a regex instead of retyped by hand - the same reasoning
// tests/serverMirrors.test.ts uses to read C# source without importing it. A
// second hand-typed copy of either constant is exactly how FOLKIDLE_E2E_LANG
// would go on silently no-op-ing after the next rename.
const i18nSource = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'lib', 'ui', 'i18n.ts'),
  'utf8',
);

const STORAGE_KEY_MATCH = i18nSource.match(/export const STORAGE_KEY = '([^']+)'/);
if (!STORAGE_KEY_MATCH) {
  throw new Error('could not find STORAGE_KEY in i18n.ts - the regex needs updating, not deleting');
}
/** Mirrors i18n.ts's own STORAGE_KEY, read from source rather than retyped. */
export const STORAGE_KEY = STORAGE_KEY_MATCH[1];

const LANGUAGE_CODES = [...i18nSource.matchAll(/code: '([A-Za-z]+)' as const/g)].map((m) => m[1]);
if (LANGUAGE_CODES.length === 0) {
  throw new Error('could not find any LANGUAGES codes in i18n.ts - the regex needs updating, not deleting');
}

/** Every navigable destination, in the header's own order and grouping. */
export const SCREENS = [
  // Task 95: regrouped (Play, Hero, Make, Friends & Guilds, Game) and renamed
  // - Home not Map, Auto-Eat not Supplies, Friends not Community.
  'Home', 'Combat', 'Gathering', 'World Boss', 'The Delve', 'Dungeon', 'Expeditions',
  // The Descent into Nav (2026-11-19): in the menu only while the server runs
  // FOLKIDLE_NAV=on - run-dev.ps1 does, and production does from its launch.
  'Nav',
  'Character', 'Skill Tree', 'Rebirth', 'Wardrobe', 'Chest', 'Auto-Eat',
  'Village', 'Crafting', 'Forge', 'Bloodline', 'Codex',
  // Community, Guild and Market are menu entries of their own since task 95, as
  // well as tabs of one family; Leaderboards is only a tab (OVERLAYS below).
  'Community', 'Guild', 'Market', 'Mail', 'Leaderboards',
  // 'Store' left the menu while it sells nothing (task 71); the route stays.
  'Progress', 'Wiki', 'Settings',
  // Not a nav button: a STATE of one. See OVERLAYS below.
  'World Boss · duel',
  'Market · cosmetics',
  'Bloodline · Ancestors',
  'Bloodline · Family',
  'Bloodline · Family · Blood',
  'Bloodline · Household',
  'Bloodline · History',
  'Bloodline · Inheritance',
  // Before the More sheet: that one is measured OPEN and left open, so it
  // must stay the last destination.
  'Home · event shop',
  'Home · More sheet',
];

/**
 * Task 59: Auto-Eat and Bloodline are one menu entry each, with the other
 * screens behind a tab strip. A tab is opened the way a player opens it.
 */
function subTab(screen, key) {
  return {
    screen,
    open: async (page) => {
      const tab = page.locator(`[data-subtab="${key}"]`).first();
      if ((await tab.count()) === 0) return false;
      // Task 76: a tab can be locked the way a menu entry can (Market and
      // Guild at level 10). Report it rather than time out on a disabled tab.
      const locked = await tab.getAttribute('data-locked');
      if (locked !== null) return { locked };
      await tab.click();
      await page
        .waitForFunction(() => !/\bLoading\.\.\./.test(document.body.innerText), { timeout: 15000 })
        .catch(() => {});
      await page.waitForTimeout(600);
      return true;
    },
  };
}

/**
 * Destinations that are a screen with something opened on top of it, so the
 * geometry checkers measure an overlay they would otherwise never see.
 *
 * Modul: THE SHIELD WHEEL (task 36) is a full-screen overlay of buttons that
 * exist only inside their windows - exactly what a checker walking the nav
 * never reaches. `open` is forgiving on purpose: against a server with
 * FOLKIDLE_BOSS_MINIGAME=off (production, today) there is no Practice button,
 * and the destination measures the plain World Boss screen instead of failing
 * smoke:screens.
 */
export const OVERLAYS = {
  'Bloodline · Ancestors': subTab('Bloodline', 'ancestors'),
  'Bloodline · Family': subTab('Bloodline', 'family'),
  // Blood goals (1.154.0): the Family tab's Blood view, a view inside the tab
  // the walk above never opens. A guest has no family; Blood still renders.
  'Bloodline · Family · Blood': {
    screen: 'Bloodline',
    open: async (page) => {
      const opened = await subTab('Bloodline', 'family').open(page);
      if (opened !== true) return opened;
      const view = page.getByTestId('family-view-blood');
      if ((await view.count()) === 0) return false;
      await view.click();
      await page.getByTestId('blood').waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(300);
      return true;
    },
  },
  'Bloodline · Household': subTab('Bloodline', 'household'),
  'Bloodline · History': subTab('Bloodline', 'familyhistory'),
  'Bloodline · Inheritance': subTab('Bloodline', 'inheritance'),
  'Leaderboards': subTab('Community', 'leaderboards'),
  // Task 95: the phone's More sheet, measured OPEN - its tiles, the tab bar
  // under it and the header over it are what check:touch and check:overlap
  // have to judge. A desktop has no ≡, so there it measures plain Home.
  'Home · More sheet': {
    screen: 'Home',
    open: async (page) => {
      const menu = page.locator('header').getByRole('button', { name: 'Menu', exact: true }).first();
      if (!(await menu.isVisible().catch(() => false))) return false;
      await menu.click();
      await page.locator('#more-sheet').waitFor({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(300);
      return true;
    },
  },
  // Modul: the duel replaced the wheel (2026-11-15). The geometry checks
  // measure a practice duel at its first call - the busiest frame: the omen
  // read, three answer buttons and the timer over the boss art.
  'World Boss · duel': {
    screen: 'World Boss',
    open: async (page) => {
      const practice = page.getByTestId('duel-practice').first();
      if ((await practice.count()) === 0) return false;
      // The serpent's intro opens once the board answers, over this button.
      const serpent = page.getByTestId('serpent-intro').getByRole('button', { name: 'Face it' });
      await serpent.waitFor({ timeout: 2500 }).catch(() => {});
      if (await serpent.isVisible().catch(() => false)) await serpent.click().catch(() => {});
      await practice.click();
      const begin = page.getByTestId('duel-begin');
      if (!(await begin.waitFor({ timeout: 10000 }).then(() => true).catch(() => false))) return false;
      await begin.click();
      await page.getByTestId('duel-call').waitFor({ timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(400);
      return true;
    },
  },
  // The seasonal event's screen has no menu entry - the header's currency chip
  // opens it, and only while an event runs. Out of season the destination
  // measures plain Home rather than failing.
  'Home · event shop': {
    screen: 'Home',
    open: async (page) => {
      const chip = page.getByTestId('event-chip').first();
      if (!(await chip.isVisible().catch(() => false))) return false;
      await chip.click();
      await page.getByTestId('event-screen').waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(600);
      return true;
    },
  },
  // Task 54: the cosmetic market is the Market's second tab, which a checker
  // walking the nav lands beside and never opens.
  'Market · cosmetics': {
    screen: 'Market',
    open: async (page) => {
      const tab = page.getByTestId('market-tab-cosmetics');
      if ((await tab.count()) === 0) return false;
      await tab.click();
      await page.waitForTimeout(1200);
      return true;
    },
  },
};

/**
 * Header buttons that are not destinations, and so are not expected in SCREENS.
 * Named rather than pattern-matched, so a new one has to be looked at once.
 */
// 'Chat': task 95 - the one chat entry (ChatButton, data-label="Chat"). It
// opens the chat window, it is not a screen. The phone's ≡ has no text.
const NON_DESTINATIONS = ['Sign out', 'Chat'];

export const BASE = process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/';

export const DEV_EMAIL = 'dev@folkidle.local';
export const DEV_PASSWORD = 'FolkIdleDev123!';

/**
 * Which language to boot the browser into. Unset (the default) means
 * English, i18n.ts's own default - set FOLKIDLE_E2E_LANG to one of En, Cs,
 * De, Pl, Es, Fr to sweep the geometry checkers in another language, since
 * none of clipping-check.mjs / overlap-check.mjs / touch-check.mjs are
 * language-aware on their own and German/Polish text tends to run longer
 * than English.
 */
export const E2E_LANG = process.env.FOLKIDLE_E2E_LANG || null;
// Modul: an unvalidated FOLKIDLE_E2E_LANG silently no-ops. i18n.ts's
// initialLanguage() only recognises an exact match against LANGUAGES' `code`
// values ('En', 'Cs', ...), and the server's OWN resolver spells the same
// languages lowercase ("es", "fr" in ContentRegistry.cs) - so
// `FOLKIDLE_E2E_LANG=de` is the natural typo, and it used to fall through to
// English with the geometry checker reporting a clean sweep of a language it
// never actually rendered.
if (E2E_LANG && !LANGUAGE_CODES.includes(E2E_LANG)) {
  throw new Error(
    `FOLKIDLE_E2E_LANG='${E2E_LANG}' is not one of: ${LANGUAGE_CODES.join(', ')}`,
  );
}

/** A browser and a page, with console/pageerror collection wired up. */
export async function open({ width = 1500, height = 1000 } = {}) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width, height } });
  if (E2E_LANG) {
    // Modul: i18n.ts's initLanguage() runs at App.svelte's component-script
    // top level, before any onMount - so setting localStorage AFTER
    // page.goto (e.g. via page.evaluate) would run after the app already
    // read it and defaulted to English. addInitScript runs before every
    // script on the page, including the first one the bundle runs.
    // Modul: addInitScript takes exactly ONE arg - passing STORAGE_KEY and
    // E2E_LANG as two positional arguments would silently pass `undefined`
    // as the second, so both travel together in one object instead.
    await page.addInitScript(
      ({ key, lang }) => localStorage.setItem(key, lang),
      { key: STORAGE_KEY, lang: E2E_LANG },
    );
  }
  const errors = [];
  page.on('console', (m) => {
    // A 403 is the server saying no CORRECTLY: every client asks
    // /api/v1/admin/status whether this account may see the admin tools, and an
    // ordinary account is told no. The browser logs the refusal regardless.
    if (m.type() === 'error' && /status of 403/.test(m.text())) return;
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return { browser, page, errors };
}

/**
 * Closes the once-per-browser "FolkIdle is on Android" popup, if it is up.
 *
 * Modul: every checker starts from an empty browser, so every checker sees the
 * popup on the login screen - and its backdrop swallows the Sign in click.
 * Closed the way a player closes it, rather than pre-seeding localStorage, so
 * the popup's own button is exercised on every run.
 */
export async function dismissAppPromo(page) {
  await page.getByRole('button', { name: 'Play now', exact: true }).waitFor({ timeout: 25000 });
  const notNow = page.getByRole('button', { name: 'Not now', exact: true });
  if ((await notNow.count()) > 0) await notNow.click();
}

/**
 * The device id every post-deploy smoke run signs in with, so production keeps
 * ONE smoke guest instead of gaining a new one per deploy.
 *
 * Modul: SMOKE GUESTS DROWNED THE PLAYER COUNT (2026-11-01). Every
 * `smoke:screens` run against production provisioned a brand-new guest, so the
 * box held 66 level-1, zero-XP, nameless accounts (ids 163-228, one per deploy)
 * and "69 active this week" was really 3 players. Any measurement over active
 * players read mostly this script. The id is a plain string: the server takes
 * any device id up to 128 characters. Pass `{ fresh: true }` (smoke:screens
 * `--fresh-guest`) when the question is what a brand-new account meets.
 */
export const SMOKE_DEVICE_ID = process.env.FOLKIDLE_SMOKE_DEVICE_ID || 'e2e-smoke-guest-v1';

/**
 * Signs in as a guest. This is the one to use against PRODUCTION: a guest owns
 * nothing, so nothing a checker does can spend a real player's items. It is
 * useless for anything that needs possessions.
 *
 * `deviceId` reuses one guest account across runs; omit it (or pass
 * `fresh: true`) for a brand-new account each time.
 */
export async function signInAsGuest(page, { deviceId = null, fresh = false } = {}) {
  if (deviceId && !fresh) {
    // Before any page script runs, so auth.ts's deviceId() finds it instead of
    // minting a random UUID.
    await page.addInitScript((id) => {
      try {
        localStorage.setItem('folkidle.deviceId', id);
      } catch {}
    }, deviceId);
  }
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await dismissAppPromo(page);
  await page.getByRole('button', { name: 'Play now', exact: true }).click();
  await waitForShell(page);
  // A reused guest is a returning account: it meets the welcome-back summary
  // and, after every version bump, What's new.
  if (deviceId && !fresh) await dismissLoginModals(page);
  await page.waitForTimeout(500);
  // Modul: a brand-new account is FENCED by the guided first minute
  // (GuidedOverlay.svelte) - only the lit control can be pressed, so every nav
  // click after this timed out at 30 s on a guest. The first post-deploy smoke
  // run after that feature shipped failed on exactly that. Skip it, and report
  // that it was there: a guest that meets no guided step is itself a finding.
  const guided = await page
    .waitForSelector('[data-guided]', { timeout: 8000 })
    .then(() => true)
    .catch(() => false);
  if (guided) {
    await page.getByRole('button', { name: 'Skip tutorial' }).first().click();
    await page.waitForSelector('[data-guided]', { state: 'detached', timeout: 5000 }).catch(() => {});
  }
  await dismissEventIntro(page);
  return { guided };
}

/**
 * Closes the seasonal event's one-time introduction (EventIntro.svelte), if it
 * comes up. Every checker starts from an empty browser, so every checker meets
 * it while an event runs, and its backdrop swallows the next click. Waits a
 * moment because it opens only after What's new and the offline summary.
 * Returns whether it was shown.
 */
export async function dismissEventIntro(page, waitMs = 2500) {
  const intro = page.getByTestId('event-intro-close');
  const shown = await intro
    .waitFor({ timeout: waitMs })
    .then(() => true)
    .catch(() => false);
  if (shown) {
    await intro.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  await dismissBigChestPrompt(page);
  await dismissDailyLogin(page);
  return shown;
}

/**
 * The login week's window (DailyLoginWindow.svelte) opens at the first session
 * of a UTC day with a claim open - every checker's first session, most days -
 * and its scrim swallows the next click. "Later" closes it WITHOUT claiming, so
 * a geometry or smoke run spends nothing. Returns whether it was shown.
 */
export async function dismissDailyLogin(page, waitMs = 2500) {
  const later = page.getByTestId('daily-login-close');
  const shown = await later.waitFor({ timeout: waitMs }).then(() => true).catch(() => false);
  if (shown) {
    await later.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  return shown;
}

/**
 * The big-chest prompt (BigChestPrompt.svelte) opens after the event intro on
 * any account holding thousands of pieces - the dev fixture does - and its
 * scrim swallows the next click like the intro's. "Keep everything" closes it
 * without selling anything. Returns whether it was shown.
 */
export async function dismissBigChestPrompt(page, waitMs = 2500) {
  const keep = page.getByTestId('big-chest-close');
  const shown = await keep.waitFor({ timeout: waitMs }).then(() => true).catch(() => false);
  if (shown) {
    await keep.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  return shown;
}

/**
 * Waits for the signed-in shell, WITHOUT depending on any nav label being
 * visible.
 *
 * Modul: this used to wait for `text=Combat`. Below the mobile breakpoint the
 * nav collapses behind a hamburger, so that button exists but is never
 * visible - and a narrow-viewport run died on a 25-second timeout that named a
 * locator and said nothing about the breakpoint. The header and the first
 * state packet are what "signed in" actually means.
 */
async function waitForShell(page) {
  await page.waitForSelector('header', { timeout: 25000 });
  await page.waitForFunction(
    () => !document.body.innerText.includes('Waiting for the first state snapshot'),
    { timeout: 25000 },
  );
}

/** Signs in as the stocked dev fixture and clears the offline summary. */
export async function signIn(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await dismissAppPromo(page);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.locator('input[type="email"]').fill(DEV_EMAIL);
  await page.locator('input[type="password"]').fill(DEV_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await waitForShell(page);
  await dismissLoginModals(page);
  await dismissEventIntro(page);
}

/**
 * Closes the welcome-back summary and the What's new window, the two modals a
 * returning account meets at sign-in; both have a backdrop that swallows every
 * click.
 *
 * Modul: THE REUSED SMOKE GUEST IS A RETURNING ACCOUNT (2026-11-03). Only the
 * fixture sign-in closed these, so the first post-deploy smoke:screens run
 * against production failed on every release that bumped the version - the
 * reused guest (e2e-smoke-guest-v1) had not seen the new notes yet - and
 * passed on the rerun, which read as a flake twice (1.54.0, 1.54.1).
 */
export async function dismissLoginModals(page) {
  // The offline summary ARRIVES LATE - built from the first state packet, so a
  // single count() straight after sign-in can run before it exists.
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const cont = page.getByRole('button', { name: 'Continue', exact: true });
    if ((await cont.count()) > 0) {
      await cont.first().click().catch(() => {});
      break;
    }
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(500);
  // The What's new window opens after the summary closes and has its own
  // backdrop; close it the way a player would.
  const notes = page.getByRole('dialog', { name: "What's new" });
  if ((await notes.count()) > 0) {
    await notes.getByRole('button', { name: 'Close' }).first().click().catch(() => {});
    await page.waitForTimeout(300);
  }
}

/**
 * Reads the nav and reports where SCREENS and reality disagree, in both
 * directions. Returns { missing, unvisited }.
 */
export async function assertMatchesNav(page) {
  // Modul: THE BADGE, again. go() below learned that "Mail" renders as "Mail 3"
  // with something unclaimed; this read the raw text, so every geometry check
  // printed "FAIL nav has no button for: Mail" and then "ok Mail" on the next
  // line - whenever a previous exercise run had left the fixture a message.
  // Task 60: a greyed entry carries its condition after the label ("Market
  // Level 10"), so the label is read from data-label where there is one.
  const navLabels = await page.evaluate(() =>
    [...document.querySelectorAll('header button:not([data-group-toggle])')]
      .map((b) => b.dataset.label ?? b.textContent.trim().replace(/\s*\d+$/, ''))
      .filter((t) => t.length > 0),
  );
  return {
    missing: SCREENS.filter((s) => !(s in OVERLAYS) && !navLabels.includes(s)),
    unvisited: navLabels.filter((n) => !SCREENS.includes(n) && !NON_DESTINATIONS.includes(n)),
  };
}

/**
 * The button for a destination, REVEALED. A desktop (task 82) folds each group
 * behind a dropdown toggle (`[data-group-toggle]`), so a closed group's entries
 * are display:none and an unrevealed click times out for thirty seconds. A
 * phone (task 95) hides the header's groups altogether: four screens are in
 * the tab bar and every other one is in the More sheet, opened by the
 * header's ≡. Every script that navigates goes through this one function.
 *
 * `name` is a string (exact, a badge count tolerated) or a RegExp.
 */
export async function navButton(page, name) {
  const pattern =
    name instanceof RegExp
      ? name
      : new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s+\\d+)?$`);
  const target = page.locator('header nav').getByRole('button', { name: pattern }).first();
  if (await target.isVisible().catch(() => false)) return target;

  // Modul: THE TAB BAR IS MATCHED ON ITS .label, not on the button's name. A
  // tab's attention dot is a span with aria-label="needs attention", so the
  // accessible name of Character with points to spend is "Character needs
  // attention", and an anchored pattern would miss it on exactly that run.
  const tab = page
    .locator('.tabbar button')
    .filter({ has: page.locator('.label', { hasText: pattern }) })
    .first();
  if (await tab.isVisible().catch(() => false)) return tab;

  const sheetEntry = page.locator('#more-sheet').getByRole('button', { name: pattern }).first();
  if (!(await sheetEntry.isVisible().catch(() => false))) {
    const menu = page.locator('header').getByRole('button', { name: 'Menu', exact: true }).first();
    if (await menu.isVisible().catch(() => false)) {
      await menu.click();
      await page.waitForTimeout(300);
    }
  }
  if (await sheetEntry.isVisible().catch(() => false)) return sheetEntry;

  if (!(await target.isVisible().catch(() => false))) {
    // Modul: `has:` is evaluated INSIDE each .group, so it must be a relative
    // locator - `target` starts at `header nav`, which is never inside a
    // group, and matched nothing: every desktop navigation timed out. And
    // includeHidden, because a closed group's entries are display: none.
    const toggle = page
      .locator('header .group', { has: page.getByRole('button', { name: pattern, includeHidden: true }) })
      .locator('[data-group-toggle]')
      .first();
    if (await toggle.isVisible().catch(() => false)) {
      await toggle.click({ timeout: 5000 });
      await page.waitForTimeout(150);
    }
  }
  return target;
}

/**
 * Navigates by nav label and waits for the screen's own queries to settle.
 *
 * Modul: OPENS THE MORE SHEET FIRST on a phone (navButton). Below the mobile
 * breakpoint the header's groups are hidden, so a direct click waits the full thirty seconds and dies on a
 * timeout that names the locator and says nothing about the breakpoint - which
 * is what stopped the first narrow-width sweep dead.
 */
export async function go(page, label) {
  // An open shield wheel or duel covers the header. The challenge lives on the
  // server, so a reload drops the overlay and loses nothing.
  if ((await page.locator('[data-schedule], [data-testid="boss-duel"]').count()) > 0) {
    await page.reload({ waitUntil: 'networkidle' });
    await page
      .waitForFunction(() => !document.body.innerText.includes('Waiting for the first state snapshot'), { timeout: 30000 })
      .catch(() => {});
    await page.waitForTimeout(800);
  }

  // Modul: THE "UPDATED" TOAST is closed the way a player closes it. On a dev
  // box it appears whenever the server's version stamp (1.0.<commit count>)
  // moves past the running Vite build - i.e. after any commit - and at 390px
  // it sat over the shield wheel's Practice button, failing check:clipping
  // with a click timeout on a screen with nothing wrong (2026-09-28).
  const later = page.locator('[role="status"].toast').getByRole('button', { name: 'Later' }).first();
  if (await later.isVisible().catch(() => false)) {
    await later.click().catch(() => {});
    await page.waitForTimeout(200);
  }

  // The Black Serpent's intro (2026-11-15) opens once per encounter on the
  // World Boss screen after the 25% line - closed the way a player closes it.
  const serpent = page.getByTestId('serpent-intro').getByRole('button', { name: 'Face it' });
  if (await serpent.isVisible().catch(() => false)) {
    await serpent.click().catch(() => {});
    await page.waitForTimeout(200);
  }

  if (label in OVERLAYS) {
    const overlay = OVERLAYS[label];
    const base = await go(page, overlay.screen);
    if (base?.locked) return base;
    const opened = await overlay.open(page);
    if (opened?.locked) return opened;
    return;
  }

  // Task 60: a screen that is not useful yet is a DISABLED menu entry. Clicking
  // it would wait thirty seconds and throw, so it is reported instead - a
  // fresh guest (smoke:screens against production) has five of them.
  const lockedEntry = page.locator(`header button[data-label="${label}"][data-locked]`).first();
  if ((await lockedEntry.count()) > 0) {
    return { locked: await lockedEntry.getAttribute('data-locked') };
  }

  // Modul: a destination's button may carry a BADGE. Mail renders as "Mail 3"
  // when something is unclaimed, so `exact: true` matched it on an empty
  // mailbox and timed out the moment the fixture had a message waiting - which
  // took every geometry check down with it, on a client with nothing wrong.
  // Anchored at both ends so "Guild" still cannot match "Guild Ops".
  // (navButton also opens the phone's Menu or the desktop's group dropdown.)
  const target = await navButton(page, label);
  await target.click();
  await page
    .waitForFunction(() => !/\bLoading\.\.\./.test(document.body.innerText), { timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(600);
}
