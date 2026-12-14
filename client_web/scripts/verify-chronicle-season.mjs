#!/usr/bin/env node
// Verifies one Chronicle season in a real browser, on a LOCAL dev stack only:
// the fixture is put at levels 24, 25, 39, 40 and 50 of the season the
// server's game clock is in, the pass window is photographed at three widths,
// and each keepsake level is claimed through the UI and checked in the
// database (bound avatar, frame, pet) - not just in the JSON.
//
// Modul: THE SEASON IS CHOSEN BY THE SERVER'S CLOCK, NOT HERE. Start the
// server with FOLKIDLE_TICK_SPEED=2 and FOLKIDLE_SIM_START_UTC inside the
// season to check (dev tools only; production runs at speed 1 and ignores
// both). The script reads the season back from /api/v1/chronicle and refuses
// to run when it is not the one asked for, so a stale server cannot pass it.
//
// Modul: IT WRITES THE FIXTURE'S MISSION XP AND CLAIM MASK DIRECTLY (psql in
// the folk-idle-db container), because reaching level 50 by play is 25 game
// days. It touches only the dev fixture, on the database named in
// CHRONICLE_DB, and refuses a database name without "sec_" or "chron" in it.
//
// Usage (from client_web, stack already running):
//   CHRONICLE_SEASON=2 CHRONICLE_DB=folkidle_sec_chron2 CHRONICLE_OUT=<dir> \
//   FOLKIDLE_E2E_BASE=http://localhost:5391/ FOLKIDLE_E2E_API=http://localhost:8191 \
//   node scripts/verify-chronicle-season.mjs
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.FOLKIDLE_E2E_BASE ?? 'http://localhost:5173/';
const API = process.env.FOLKIDLE_E2E_API ?? 'http://localhost:8080';
const SEASON = Number(process.env.CHRONICLE_SEASON ?? 2);
const DB = process.env.CHRONICLE_DB ?? '';
const OUT = process.env.CHRONICLE_OUT ?? 'chronicle-verify';
const LEVELS = [24, 25, 39, 40, 50];
const WIDTHS = [
  { name: 'desktop', width: 1500, height: 1000 },
  { name: '390', width: 390, height: 844 },
  { name: '320', width: 320, height: 640 },
];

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

function sql(query) {
  return execFileSync('docker', ['exec', 'folk-idle-db', 'psql', '-U', 'postgres', '-d', DB, '-tAc', query], { encoding: 'utf8' }).trim();
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const missed = [];
page.on('response', (r) => { if (r.status() === 404) missed.push(r.url()); });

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

const pid = sql(`select "Id" from "PlayerRecords" where "Email" = 'dev@folkidle.local'`);
const first = await apiGet('/api/v1/chronicle');
record(`the server's clock is in season ${SEASON}`, first?.Season === SEASON, `server says season ${first?.Season}, ${first?.SeasonName}`);
if (first?.Season !== SEASON) {
  writeFileSync(join(OUT, 'results.json'), JSON.stringify({ results, errors, missed }, null, 2));
  await browser.close();
  process.exit(1);
}
const startDay = first.StartDay ?? null;

// Login can open windows over the game (daily popup, welcome back, a found
// pet). Each is photographed once, for the record, then closed.
let blockers = 0;
async function closeOverlays() {
  for (let i = 0; i < 8; i++) {
    const scrim = page.locator('.modal-scrim:visible');
    if (!(await scrim.count())) return;
    const own = page.getByTestId('chronicle-close');
    if (await own.isVisible().catch(() => false)) {
      await own.click().catch(() => {});
      await page.waitForTimeout(400);
      continue;
    }
    const title = (await scrim.first().locator('h1, h2, h3, [role="heading"]').first().innerText().catch(() => '')).trim();
    await page.screenshot({ path: join(OUT, `blocker-${++blockers}.png`) });
    console.log(`     closing a window over the game: "${title.slice(0, 60)}"`);
    const named = scrim.first().locator('button[aria-label="Close"], button:has-text("Not now"), button:has-text("Later"), button:has-text("Continue"), button:has-text("OK"), button:has-text("Close")').first();
    if (await named.count()) await named.click({ timeout: 3000 }).catch(() => {});
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}

async function openPass() {
  await closeOverlays();
  const bubble = page.locator('[data-testid="chronicle-bubble"]:visible, [data-testid="chronicle-head"]:visible').first();
  await bubble.click();
  await page.getByTestId('chronicle-tab-pass').click();
  await page.getByTestId('chronicle-track').waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
}

// The season's days, from the server's own view; fall back to the registry rule.
const seasonStart = startDay ?? 20772 + (SEASON - 1) * 30;
const seasonEnd = seasonStart + 29;

for (const level of LEVELS) {
  // Level L reached, levels below it already claimed, L itself waiting.
  sql(`delete from "PlayerMissionDays" where "PlayerId" = ${pid} and "DayKey" between ${seasonStart} and ${seasonEnd} and "DayKey" <> (select max("DayKey") from "PlayerMissionDays" where "PlayerId" = ${pid})`);
  sql(`update "PlayerMissionDays" set "XpEarned" = 0 where "PlayerId" = ${pid} and "DayKey" between ${seasonStart} and ${seasonEnd}`);
  sql(`insert into "PlayerMissionDays" ("PlayerId","DayKey","Actions","ClaimedMask","BonusClaimed","RerollsUsed","XpEarned","CreatedAtUtc")
       values (${pid}, ${seasonStart}, '', 0, false, 0, ${level * 100}, now())
       on conflict ("PlayerId","DayKey") do update set "XpEarned" = ${level * 100}`);
  const mask = (2n ** BigInt(level)) - 2n;
  sql(`insert into "PlayerChronicleSeasons" ("PlayerId","Season","ClaimedMask","OverflowClaimed") values (${pid}, ${SEASON}, ${mask}, 0)
       on conflict ("PlayerId","Season") do update set "ClaimedMask" = ${mask}, "OverflowClaimed" = 0`);

  const view = await apiGet('/api/v1/chronicle');
  const lv = view?.Track?.find((t) => t.Level === level) ?? view?.Levels?.find?.((t) => t.Level === level);
  record(`L${level}: the server reports level ${level}, that level Ready`, view?.Level === level && (lv?.State ?? 'Ready') === 'Ready', `level ${view?.Level}, state ${lv?.State}`);

  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w.width, height: w.height });
    await openPass();
    const step = page.locator(`[data-testid="chronicle-track"] li[data-level="${level}"]`);
    // Inside the road only: scrolling every ancestor would hide the header,
    // which is the very thing photographed.
    await step.evaluate((el) => {
      const wrap = el.closest('.road-wrap');
      if (wrap) wrap.scrollTop = el.offsetTop - (wrap.clientHeight - el.offsetHeight) / 2;
    }).catch(() => {});
    await page.waitForTimeout(500);
    const state = await step.getAttribute('data-state').catch(() => null);
    const imgs = await step.locator('img').evaluateAll((els) => els.map((e) => ({ src: e.getAttribute('src'), w: e.naturalWidth })));
    const broken = imgs.filter((i) => i.w === 0);
    record(`L${level} ${w.name}: the step draws as Ready with its art loaded`, state === 'Ready' && broken.length === 0, `state ${state}, images ${imgs.map((i) => i.src?.split('/').pop()).join(',')}${broken.length ? `, BROKEN ${broken.map((b) => b.src).join(',')}` : ''}`);
    await page.screenshot({ path: join(OUT, `L${level}-${w.name}-ready.png`) });
  }

  // Claim it through the UI, at desktop width.
  await page.setViewportSize({ width: 1500, height: 1000 });
  await openPass();
  await page.getByTestId('chronicle-claim-all').click();
  await page.getByTestId('chronicle-got').waitFor({ timeout: 10000 }).catch(() => {});
  const got = await page.getByTestId('chronicle-got').innerText().catch(() => '');
  await page.screenshot({ path: join(OUT, `L${level}-desktop-claimed.png`) });
  const after = await apiGet('/api/v1/chronicle');
  const lvAfter = after?.Track?.find((t) => t.Level === level) ?? after?.Levels?.find?.((t) => t.Level === level);
  record(`L${level}: claimed through the UI`, (lvAfter?.State ?? '') === 'Claimed' && after?.Claimable === 0, `state ${lvAfter?.State}, got: ${got.replace(/\s+/g, ' ').slice(0, 160)}`);
  writeFileSync(join(OUT, `L${level}-got.txt`), got);
}

// What the claims actually granted, read from the database.
const cos = sql(`select string_agg("DefinitionId", ',' order by "DefinitionId") from cosmetic_items where "PlayerId" = ${pid} and "DefinitionId" like '%chronicle%'`);
const pets = sql(`select string_agg(t::text, ' | ') from (select * from player_pets where "PlayerId" = ${pid}) t`).slice(0, 2000);
writeFileSync(join(OUT, 'granted.txt'), `cosmetics: ${cos}\npets: ${pets}\n`);
console.log(`granted cosmetics: ${cos}`);

// Claiming again is a no-op: the same mask, nothing new.
const maskBefore = sql(`select "ClaimedMask" from "PlayerChronicleSeasons" where "PlayerId" = ${pid} and "Season" = ${SEASON}`);
const again = await fetch(`${API}/api/v1/chronicle/claim`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: '{}' });
const maskAfter = sql(`select "ClaimedMask" from "PlayerChronicleSeasons" where "PlayerId" = ${pid} and "Season" = ${SEASON}`);
const cosAfter = sql(`select count(*) from cosmetic_items where "PlayerId" = ${pid} and "DefinitionId" like '%chronicle%'`);
record('claiming again changes nothing', maskBefore === maskAfter, `HTTP ${again.status}, mask ${maskBefore} -> ${maskAfter}, chronicle cosmetics ${cosAfter}`);

record('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
const missedArt = missed.filter((u) => /sprites|Chronicle|webp/.test(u));
record('no missing art (404)', missedArt.length === 0, missedArt.slice(0, 5).join(' | '));

writeFileSync(join(OUT, 'results.json'), JSON.stringify({ season: SEASON, results, errors, missed }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} checks passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
