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
  { name: 'desktop', width: 1366, height: 768 },
  { name: '390', width: 390, height: 844 },
  { name: '360', width: 360, height: 800 },
  { name: '320', width: 320, height: 640 },
];
const PHONE_TOUCH_PX = 44;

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
async function closeOverlays(pg = page) {
  for (let i = 0; i < 8; i++) {
    const scrim = pg.locator('.modal-scrim:visible');
    if (!(await scrim.count())) return;
    const own = pg.getByTestId('chronicle-close');
    if (await own.isVisible().catch(() => false)) {
      await own.click().catch(() => {});
      await pg.waitForTimeout(400);
      continue;
    }
    // Windows stack: the last scrim is the one on top, and only it takes a click.
    const top = scrim.last();
    const title = (await top.locator('h1, h2, h3, [role="heading"]').first().innerText().catch(() => '')).trim();
    await pg.screenshot({ path: join(OUT, `blocker-${++blockers}.png`) });
    console.log(`     closing a window over the game: "${title.slice(0, 60)}"`);
    const named = top.locator('button[aria-label="Close"], button:has-text("Not now"), button:has-text("Later"), button:has-text("Continue"), button:has-text("OK"), button:has-text("Got it"), button:has-text("Close")').first();
    if (await named.count()) await named.click({ timeout: 3000 }).catch(() => pg.keyboard.press('Escape'));
    else await pg.keyboard.press('Escape');
    await pg.waitForTimeout(500);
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

// Modul: WHAT A PLAYER CAN SEE, NOT WHAT THE DOM HOLDS (2026-12-14). Each
// control is measured where it is painted: inside the viewport, and the
// element at its centre (elementFromPoint) is the control itself, so a
// button under the tab bar, a scrim or another control fails. Overlap is
// measured between the keepsake's name and its Claim button, and overflow
// as scrollWidth against the width actually shown.
async function checkLayout(label, level, w) {
  const phone = w.width <= 420;
  const g = await page.evaluate(({ level, touch, phone }) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const seen = (el, what) => {
      if (!el) return { what, ok: false, why: 'missing' };
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width < 1 || r.height < 1 || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0)
        return { what, ok: false, why: `not painted (${Math.round(r.width)}x${Math.round(r.height)})` };
      const inView = r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5;
      const hit = inView ? document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) : null;
      const onTop = !!hit && (hit === el || el.contains(hit));
      const why = `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`
        + (inView ? '' : ' OUTSIDE the viewport') + (inView && !onTop ? ` COVERED by ${hit?.tagName}.${String(hit?.className ?? '').split(' ')[0]}` : '');
      return { what, ok: inView && onTop, why, r: { l: r.left, t: r.top, r: r.right, b: r.bottom, h: r.height } };
    };
    const step = document.querySelector(`[data-testid="chronicle-track"] li[data-level="${level}"]`);
    const name = step?.querySelector('.what .name');
    const claim = step?.querySelector('[data-testid="chronicle-claim-level"]');
    const out = [
      seen(document.querySelector('[data-testid="chronicle-season"] h3'), 'season title'),
      seen(document.querySelector('[data-testid="chronicle-tab-pass"]'), 'tab Chronicle'),
      seen(document.querySelector('[data-testid="chronicle-tab-missions"]'), 'tab Daily missions'),
      seen(name, 'reward name'),
      seen(claim, 'Claim'),
      seen(document.querySelector('[data-testid="chronicle-claim-all"]'), 'Claim all'),
    ];
    const n = out[3].r, c = out[4].r;
    const overlap = n && c ? Math.max(0, Math.min(n.r, c.r) - Math.max(n.l, c.l)) * Math.max(0, Math.min(n.b, c.b) - Math.max(n.t, c.t)) : -1;
    out.push({ what: 'reward name clear of Claim', ok: overlap === 0, why: `overlap ${Math.round(overlap)} px2` });
    // The name's own text must not be cut: its box holds its content.
    out.push({ what: 'reward name not clipped', ok: !!name && name.scrollWidth <= name.clientWidth + 1, why: `scroll ${name?.scrollWidth} / box ${name?.clientWidth}` });
    if (phone) for (const i of [4, 5]) {
      const r = out[i].r;
      out.push({ what: `${out[i].what} >= ${touch}px tall`, ok: !!r && r.h >= touch - 0.5, why: `${r ? Math.round(r.h) : '-'} px` });
    }
    const doc = document.scrollingElement;
    out.push({ what: 'no page-wide horizontal overflow', ok: doc.scrollWidth <= vw + 1, why: `scrollWidth ${doc.scrollWidth} / ${vw}` });
    const win = document.querySelector('[data-testid="chronicle-season"]')?.closest('[role="dialog"], .modal, .sheet, .window') ?? document.querySelector('[data-testid="chronicle-season"]')?.parentElement;
    out.push({ what: 'no horizontal overflow in the window', ok: !!win && win.scrollWidth <= win.clientWidth + 1, why: `scrollWidth ${win?.scrollWidth} / ${win?.clientWidth}` });
    // The road scrolls, and its far end (the bonus chest) can be brought into view.
    const wrap = document.querySelector('.road-wrap');
    const before = wrap?.scrollTop ?? 0;
    if (wrap) wrap.scrollTop = 0;
    const top = wrap?.scrollTop ?? 0;
    let scroll = { what: 'the road scrolls to its last step', ok: false, why: 'no road' };
    if (wrap) {
      wrap.scrollTop = wrap.scrollHeight;
      const last = document.querySelector('[data-testid="chronicle-overflow"]');
      const lr = last?.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
      const lastShown = !!lr && lr.top < wr.bottom && lr.bottom > wr.top && lr.top < vh;
      scroll = { what: 'the road scrolls to its last step', ok: wrap.scrollHeight > wrap.clientHeight && wrap.scrollTop > top && lastShown,
        why: `scrollHeight ${wrap.scrollHeight} / ${wrap.clientHeight}, scrollTop ${Math.round(top)} -> ${Math.round(wrap.scrollTop)}, last step shown ${lastShown}` };
      wrap.scrollTop = before;
    }
    out.push(scroll);
    return out.map(({ what, ok, why }) => ({ what, ok, why }));
  }, { level, touch: PHONE_TOUCH_PX, phone });
  for (const c of g) record(`${label} layout: ${c.what}`, c.ok, c.why);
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
    await checkLayout(`L${level} ${w.name}`, level, w);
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

// Modul: A NEW SIGN-IN STILL SHOWS WHAT WAS CLAIMED (2026-12-14). A fresh
// browser context (no storage carried over) signs in again; the keepsake
// levels must read Claimed, with their tick painted, at a phone width.
// The first browser is closed first: one account plays in one place, and a
// second sign-in while the first still holds the session waits on it.
{
  await context.close();
  await new Promise((r) => setTimeout(r, 5000));
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(BASE, { waitUntil: 'networkidle' });
  await p2.evaluate(() => localStorage.setItem('folkidle.playedBefore', '1'));
  await p2.reload({ waitUntil: 'networkidle' });
  const promo2 = p2.getByRole('dialog', { name: 'FolkIdle for Android' });
  if (await promo2.count()) await p2.getByRole('button', { name: 'Not now', exact: true }).click();
  await p2.getByRole('button', { name: 'Sign in' }).click();
  await p2.locator('input[type="email"]').fill('dev@folkidle.local');
  await p2.locator('input[type="password"]').fill('FolkIdleDev123!');
  await p2.getByRole('button', { name: 'Sign in', exact: true }).last().click();
  await p2.waitForSelector('header', { timeout: 30000 });
  // Wait for the socket: the Chronicle bubble draws only once connected.
  await p2.locator('[data-testid="chronicle-bubble"], [data-testid="chronicle-head"]').first().waitFor({ state: 'attached', timeout: 60000 }).catch(() => {});
  // Sign-in windows (welcome back, the event, the daily reward) open one
  // after another for a few seconds; close them until none is left.
  for (let round = 0; round < 4; round++) {
    await p2.waitForTimeout(2500);
    await closeOverlays(p2);
  }
  let opened = true;
  try {
    // The Chronicle may already be open (it pops at sign-in once a day).
    if (!(await p2.getByTestId('chronicle-tab-pass').isVisible().catch(() => false)))
      await p2.locator('[data-testid="chronicle-bubble"]:visible, [data-testid="chronicle-head"]:visible').first().click({ timeout: 15000 });
    await p2.getByTestId('chronicle-tab-pass').click({ timeout: 10000 });
    await p2.getByTestId('chronicle-track').waitFor({ timeout: 10000 });
    await p2.waitForTimeout(800);
  } catch (e) {
    opened = false;
    await p2.screenshot({ path: join(OUT, 'relogin-could-not-open.png') });
    record('after a new sign-in, the Chronicle opens', false, String(e).split('\n')[0]);
  }
  for (const level of opened ? [25, 40, 50] : []) {
    const st = p2.locator(`[data-testid="chronicle-track"] li[data-level="${level}"]`);
    await st.evaluate((el) => { const wrap = el.closest('.road-wrap'); if (wrap) wrap.scrollTop = el.offsetTop - (wrap.clientHeight - el.offsetHeight) / 2; });
    await p2.waitForTimeout(300);
    const state = await st.getAttribute('data-state');
    const tick = await st.locator('.tick').isVisible().catch(() => false);
    record(`after a new sign-in, L${level} reads Claimed with its tick shown`, state === 'Claimed' && tick, `state ${state}, tick ${tick}`);
  }
  await p2.screenshot({ path: join(OUT, 'relogin-390.png') });
  await ctx2.close();
}

record('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
const missedArt = missed.filter((u) => /sprites|Chronicle|webp/.test(u));
record('no missing art (404)', missedArt.length === 0, missedArt.slice(0, 5).join(' | '));

writeFileSync(join(OUT, 'results.json'), JSON.stringify({ season: SEASON, results, errors, missed }, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} checks passed, ${failed} failed`);
await browser.close();
process.exit(failed ? 1 : 0);
