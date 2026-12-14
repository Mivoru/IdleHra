#!/usr/bin/env node
// Verifies that a RUNNING server moves from Chronicle season 1 to season 2 at
// midnight UTC, with no restart and no reload of the page - on a LOCAL dev
// stack only.
//
// Modul: WHY A RUNNING SERVER NEEDS ITS OWN CHECK (2026-12-14). The release
// gate starts the server inside the season it checks, so it never sees the
// moment a season ends. The server computes the season from GameClock.UtcNow
// on every request (ChronicleEngine.CurrentSeason, PetEngine), and the pass
// window refetches every 15 s; this script watches that chain cross midnight
// instead of trusting the reading of the code.
//
// Start the server with FOLKIDLE_TICK_SPEED=2 and FOLKIDLE_SIM_START_UTC a few
// game minutes before 2026-12-15T00:00:00Z (dev tools only; production runs at
// speed 1 and ignores both). The script:
//   1. signs in and checks the server reports season 1;
//   2. before midnight, gives the fixture 2,500 XP on season 2's first day
//      (level 25) with levels 1-24 of season 2 already claimed;
//   3. opens the pass at 390 x 844 and leaves it open across midnight;
//   4. after midnight, without reloading, checks the open window shows season
//      2 with level 25 Ready and the Morana portrait loaded;
//   5. checks the API and the pets list moved too, claims level 25 through
//      the UI, and reads the grant from the database.
// It touches only the dev fixture, on the database named in CHRONICLE_DB.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/';
const API = process.env.FOLKIDLE_E2E_API ?? 'http://localhost:8080';
const DB = process.env.CHRONICLE_DB ?? '';
const OUT = process.env.CHRONICLE_OUT ?? 'chronicle-rollover';
const SPEED = Number(process.env.CHRONICLE_TICK_SPEED ?? 2);

if (!/sec_|chron/.test(DB)) {
  console.error(`Refusing CHRONICLE_DB="${DB}": a throwaway local database only.`);
  process.exit(2);
}
mkdirSync(OUT, { recursive: true });

const results = [];
function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
}
function finish() {
  writeFileSync(join(OUT, 'results.json'), JSON.stringify({ results }, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} checks passed, ${failed} failed`);
  return failed;
}
const sql = (q) => execFileSync('docker', ['exec', 'folk-idle-db', 'psql', '-U', 'postgres', '-d', DB, '-tAc', q], { encoding: 'utf8' }).trim();

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.setItem('folkidle.playedBefore', '1'));
await page.reload({ waitUntil: 'networkidle' });
const promo = page.getByRole('dialog', { name: 'FolkIdle for Android' });
if (await promo.count()) await page.getByRole('button', { name: 'Not now', exact: true }).click();
await page.getByRole('button', { name: 'Sign in' }).click();
await page.locator('input[type="email"]').fill('dev@folkidle.local');
await page.locator('input[type="password"]').fill('FolkIdleDev123!');
await page.getByRole('button', { name: 'Sign in', exact: true }).last().click();
await page.waitForSelector('header', { timeout: 30000 });
await page.waitForTimeout(3000);

const token = () => page.evaluate(() => sessionStorage.getItem('folkidle.token') ?? localStorage.getItem('folkidle.token'));
async function apiGet(path) {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${await token()}` } });
  return res.ok ? res.json() : null;
}
async function closeOverlays() {
  for (let i = 0; i < 8; i++) {
    const scrim = page.locator('.modal-scrim:visible');
    if (!(await scrim.count())) return;
    if (await page.getByTestId('chronicle-close').isVisible().catch(() => false)) return; // the pass itself
    const top = scrim.last();
    const named = top.locator('button[aria-label="Close"], button:has-text("Not now"), button:has-text("Later"), button:has-text("Continue"), button:has-text("OK"), button:has-text("Got it"), button:has-text("Close")').first();
    if (await named.count()) await named.click({ timeout: 3000 }).catch(() => page.keyboard.press('Escape'));
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}
async function openPass() {
  for (let round = 0; round < 3; round++) { await closeOverlays(); await page.waitForTimeout(1000); }
  if (!(await page.getByTestId('chronicle-tab-pass').isVisible().catch(() => false)))
    await page.locator('[data-testid="chronicle-bubble"]:visible, [data-testid="chronicle-head"]:visible').first().click({ timeout: 15000 });
  await page.getByTestId('chronicle-tab-pass').click({ timeout: 10000 });
  await page.getByTestId('chronicle-track').waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
}
const shownTitle = () => page.locator('[data-testid="chronicle-season"] h3').innerText().catch(() => '');

const pid = sql(`select "Id" from "PlayerRecords" where "Email" = 'dev@folkidle.local'`);
const before = await apiGet('/api/v1/chronicle');
record('before midnight the server says season 1', before?.Season === 1, `season ${before?.Season} "${before?.SeasonName}", ${before?.SecondsLeft} game s left`);
if (before?.Season !== 1 || !(before.SecondsLeft > 60)) {
  record('enough game time before midnight to set up', false, `SecondsLeft ${before?.SecondsLeft}: start the clock earlier`);
  await browser.close();
  process.exit(finish() ? 1 : 0);
}
const s1MaskBefore = sql(`select coalesce((select "ClaimedMask"::text from "PlayerChronicleSeasons" where "PlayerId" = ${pid} and "Season" = 1), 'none')`);
const petsBefore = await apiGet('/api/v1/pets');
const owlBefore = JSON.stringify(petsBefore ?? {}).includes('pet_chronicle_owl');

// Season 2 starts on day key 20802 (2026-12-15). Level 25 there, 1-24 claimed.
const s2Day = 20772 + 30;
sql(`insert into "PlayerMissionDays" ("PlayerId","DayKey","Actions","ClaimedMask","BonusClaimed","RerollsUsed","XpEarned","CreatedAtUtc")
     values (${pid}, ${s2Day}, '', 0, false, 0, 2500, now())
     on conflict ("PlayerId","DayKey") do update set "XpEarned" = 2500`);
const mask24 = (2n ** 25n) - 2n;
sql(`insert into "PlayerChronicleSeasons" ("PlayerId","Season","ClaimedMask","OverflowClaimed") values (${pid}, 2, ${mask24}, 0)
     on conflict ("PlayerId","Season") do update set "ClaimedMask" = ${mask24}, "OverflowClaimed" = 0`);
const still1 = await apiGet('/api/v1/chronicle');
record('XP dated season 2 does not leak into season 1', still1?.Season === 1 && still1?.Xp === before.Xp, `season ${still1?.Season}, xp ${before.Xp} -> ${still1?.Xp}`);

await openPass();
const titleBefore = await shownTitle();
record('the open pass shows season 1', titleBefore.includes(before.SeasonName), `title "${titleBefore}"`);
await page.screenshot({ path: join(OUT, 'before-midnight-390.png') });

// Wait across midnight with the window open: game seconds left / speed, plus
// two refetch intervals.
const secondsLeft = (await apiGet('/api/v1/chronicle'))?.SecondsLeft ?? before.SecondsLeft;
const waitMs = Math.ceil(secondsLeft / SPEED) * 1000 + 35000;
console.log(`     waiting ${Math.round(waitMs / 1000)} s wall for midnight UTC with the pass open`);
await page.waitForTimeout(waitMs);

const passStillOpen = await page.getByTestId('chronicle-track').isVisible().catch(() => false);
const titleAfter = await shownTitle();
await page.screenshot({ path: join(OUT, 'after-midnight-390.png') });
record('after midnight the same open window shows season 2, with no reload', passStillOpen && titleAfter.includes("Morana's Chronicle"), `window open ${passStillOpen}, title "${titleAfter}"`);

const after = await apiGet('/api/v1/chronicle');
record('after midnight the server says season 2, level 25', after?.Season === 2 && after?.Level === 25 && after?.SeasonName === "Morana's Chronicle", `season ${after?.Season} "${after?.SeasonName}", level ${after?.Level}, ${after?.SecondsLeft} game s left`);
const l25 = after?.Track?.find((t) => t.Level === 25);
record('level 25 is Ready and pays the Morana portrait', l25?.State === 'Ready' && JSON.stringify(l25?.Rewards ?? []).includes('Avatar: Morana'), `${l25?.State} ${JSON.stringify(l25?.Rewards ?? []).slice(0, 200)}`);

const petsAfter = await apiGet('/api/v1/pets');
const owlAfter = JSON.stringify(petsAfter ?? {}).includes('pet_chronicle_owl');
record("the pets list offers the Snow Owl once season 2 is on", !owlBefore && owlAfter, `before ${owlBefore}, after ${owlAfter}`);

// Reopen (a popup may have opened at midnight), then claim through the UI.
await openPass();
const step = page.locator('[data-testid="chronicle-track"] li[data-level="25"]');
await step.evaluate((el) => { const w = el.closest('.road-wrap'); if (w) w.scrollTop = el.offsetTop - (w.clientHeight - el.offsetHeight) / 2; }).catch(() => {});
const art = await step.locator('img').evaluateAll((els) => els.map((e) => ({ src: e.getAttribute('src'), w: e.naturalWidth })));
record('the level 25 step draws the Morana portrait', art.some((a) => /morana_avatar/.test(a.src ?? '') && a.w > 0), art.map((a) => `${a.src?.split('/').pop()}:${a.w}`).join(','));
await page.screenshot({ path: join(OUT, 'after-midnight-l25-390.png') });
await page.getByTestId('chronicle-claim-all').click();
await page.getByTestId('chronicle-got').waitFor({ timeout: 10000 }).catch(() => {});
const got = (await page.getByTestId('chronicle-got').innerText().catch(() => '')).replace(/\s+/g, ' ');
const granted = sql(`select count(*) from cosmetic_items where "PlayerId" = ${pid} and "DefinitionId" = 'avatar_chronicle_morana'`);
const mask = sql(`select "ClaimedMask" from "PlayerChronicleSeasons" where "PlayerId" = ${pid} and "Season" = 2`);
record('claiming level 25 after the switch grants the Morana portrait', granted === '1' && BigInt(mask) === (2n ** 26n) - 2n, `granted rows ${granted}, season 2 mask ${mask}, got: ${got.slice(0, 120)}`);
const s1MaskAfter = sql(`select coalesce((select "ClaimedMask"::text from "PlayerChronicleSeasons" where "PlayerId" = ${pid} and "Season" = 1), 'none')`);
record("season 1's claim row is untouched", s1MaskAfter === s1MaskBefore, `season 1 mask ${s1MaskBefore} -> ${s1MaskAfter}`);

record('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
process.exit(finish() ? 1 : 0);
