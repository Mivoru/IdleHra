// Modul: THE VILLAGE MAP UNDER A FINGER (2026-12-07). The map is a canvas, so
// none of the DOM geometry checkers can see into it, and the questions a phone
// asks of it are about GESTURES: does a tap open a building, does a drag pan
// instead of tapping, does a pinch zoom, does a dragged building land where the
// finger left it and survive a reload. This drives real touch events through
// CDP on a 390px touch viewport and asserts what the server stored.
//
// Round-trips: the layout it moves is saved back to what it found, so the
// check passes the second time too. Dev box only (signs in as the dev fixture).
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { BASE, signIn, go, dismissLoginModals } from './screens.mjs';

const TILE_W = 128;
const TILE_H = 64;
const toScreen = (gx, gy) => ({ x: (gx - gy) * (TILE_W / 2), y: (gx + gy) * (TILE_H / 2) });

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

let layout = null;
page.on('response', async (response) => {
  if (response.url().endsWith('/api/v1/village/layout') && response.request().method() === 'GET') {
    try {
      layout = await response.json();
    } catch {}
  }
});

await signIn(page);
await go(page, 'Village');
const canvas = page.locator('[data-testid="village-map"] canvas');
await canvas.waitFor({ timeout: 20000 });
// The canvas resizes while the screen settles, which Playwright's stability
// wait can read as "not stable" forever: scroll the wrapper by hand instead.
async function bringMapIntoView() {
  await page.evaluate(() => document.querySelector('[data-testid="village-map"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(300);
}
for (let i = 0; i < 40 && !layout; i++) await page.waitForTimeout(250);
check(layout !== null && layout.Buildings?.length === 9, 'layout arrives with all nine buildings');
// Opening the screen is not a level-up: the levels arrive after the first
// render, and once that played the completion burst on every building.
const bursts = async () => page.locator('[data-testid="village-map"]').getAttribute('data-bursts');
await page.waitForTimeout(1500);
check((await bursts()) === '0', `opening the village plays no completion burst (bursts: ${await bursts()})`);
// Task 139: the map is shown only once its paintings have decoded, so the
// player never sees the coloured placeholder blocks first.
await page.locator('[data-testid="village-map"][data-ready="true"]').waitFor({ timeout: 10000 }).catch(() => {});
const placeholderCount = await page.locator('[data-testid="village-map"]').getAttribute('data-placeholders');
check(placeholderCount === '0', `opening the village draws no placeholder (placeholders: ${placeholderCount})`);
if (!layout) {
  await browser.close();
  process.exit(1);
}
const original = layout.Buildings.map(({ BuildingId, X, Y }) => ({ BuildingId, X, Y }));

await bringMapIntoView();
const box = await canvas.boundingBox();

// The view as fitView frames it (mirrors VillageMap.svelte).
function view(placements) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of placements) {
    const X = p.X - 1, Y = p.Y - 1, S = p.Size + 2;
    minX = Math.min(minX, toScreen(X, Y + S).x);
    maxX = Math.max(maxX, toScreen(X + S, Y).x);
    minY = Math.min(minY, toScreen(X, Y).y - 150);
    maxY = Math.max(maxY, toScreen(X + S, Y + S).y);
  }
  const fitted = Math.max(0.15, Math.min(1.2, box.width / (maxX - minX), box.height / (maxY - minY)));
  // VillageMap's zoom-out floor (clampView): the view must stay in the painted wood.
  const GRID = 24, FAR = 20, outer = GRID / 2 + FAR - 2, inner = GRID / 2 + 1;
  const floor = (box.width / 2 / (outer * TILE_W) + box.height / 2 / (outer * TILE_H)) / (1 - inner / outer);
  const scale = Math.max(fitted, floor);  return { scale, ox: box.width / 2 - ((minX + maxX) / 2) * scale, oy: box.height / 2 - ((minY + maxY) / 2) * scale };
}
const v = view(layout.Buildings);
/** Page coordinates of a grid point. */
const at = (gx, gy) => {
  const s = toScreen(gx, gy);
  return { x: box.x + v.ox + s.x * v.scale, y: box.y + v.oy + s.y * v.scale };
};
/** The middle of a footprint's ground diamond: always on the building, whatever its height. */
const centre = (p) => at(p.X + p.Size / 2, p.Y + p.Size / 2);

// Modul: a reload is a returning player: the welcome-back summary opens when
// the workers earned anything in the seconds between, and its backdrop
// swallowed the next nav click - a flake that depended on what gathering
// happened to finish (2026-12-08).
async function reload() {
  await page.reload({ waitUntil: 'networkidle' });
  await dismissLoginModals(page);
}

const cdp = await context.newCDPSession(page);
const touch = (type, points) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id, radiusX: 2, radiusY: 2, force: 1 })),
  });
async function drag(from, to, steps = 12) {
  await touch('touchStart', [from]);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }]);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd', []);
  await page.waitForTimeout(150);
}
// A tap opens the building's card (a bottom sheet at this width).
const pickedName = () =>
  page.evaluate(() => document.querySelector('[data-testid="building-card"] strong')?.textContent?.trim() ?? null);
const closeCard = () =>
  page.evaluate(() => document.querySelector('[data-testid="building-card"] .close')?.click());
// The app scrolls inside its own containers, not only the window: sum every scroller above the map.
const scrollY = () =>
  page.evaluate(() => {
    let total = window.scrollY;
    for (let el = document.querySelector('[data-testid="village-map"]'); el && el !== document.documentElement; el = el.parentElement) total += el.scrollTop;
    return total;
  });

// 1. A tap on the Forge opens its card, which offers the Forge screen and closes again.
const forge = layout.Buildings.find((b) => b.BuildingId === 1);
await touch('touchStart', [centre(forge)]);
await touch('touchEnd', []);
await page.waitForTimeout(400);
const picked = await pickedName();
check(picked !== null && /forge/i.test(picked), `a tap on the Forge opens its card (card: ${picked})`);
const openLabel = await page.locator('[data-testid="building-card-open"]').textContent().catch(() => null);
check(/forge/i.test(openLabel ?? ''), `the Forge card opens the Forge (button: ${openLabel})`);
const sheet = await page.locator('[data-testid="building-card"]').boundingBox();
check(sheet !== null && sheet.y + sheet.height <= 844 && sheet.width > 300, 'on a phone the card is a sheet inside the screen');
await closeCard();
await page.waitForTimeout(200);
check((await pickedName()) === null, 'the card closes');

// 2. A drag that starts on a building pans the map and picks nothing, and does not scroll the page.
await bringMapIntoView();
Object.assign(box, await canvas.boundingBox());
const before = await scrollY();
const inn = layout.Buildings.find((b) => b.BuildingId === 2);
const innAt = centre(inn);
await drag(innAt, { x: innAt.x + 60, y: innAt.y + 50 });
check((await pickedName()) === null, 'a drag over a building is a pan, not a tap');
const afterPan = await scrollY();
check(Math.abs(afterPan - before) < 2, `panning the map does not scroll the page (${before} -> ${afterPan})`);

// 3. Pinch out zooms in: the shot changes and nothing breaks.
const shotBefore = await canvas.screenshot();
const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
await touch('touchStart', [{ x: mid.x - 30, y: mid.y }, { x: mid.x + 30, y: mid.y }]);
for (let i = 1; i <= 10; i++) {
  await touch('touchMove', [{ x: mid.x - 30 - i * 8, y: mid.y }, { x: mid.x + 30 + i * 8, y: mid.y }]);
  await page.waitForTimeout(16);
}
await touch('touchEnd', []);
await page.waitForTimeout(300);
check(Buffer.compare(shotBefore, await canvas.screenshot()) !== 0, 'a pinch changes the view');
check((await pickedName()) === null, 'a pinch picks nothing');

// Back to the framed view for the arrange step: a reload re-frames it.
layout = null;
await reload();
await go(page, 'Village');
await canvas.waitFor({ timeout: 20000 });
for (let i = 0; i < 40 && !layout; i++) await page.waitForTimeout(250);
await bringMapIntoView();
await page.waitForTimeout(500);
Object.assign(box, await canvas.boundingBox());
Object.assign(v, view(layout.Buildings));

// Task 139: holding a building still opens the editor with it lifted; the
// release opens no card. Cancel leaves the layout as it was.
{
  const forgeAgain = layout.Buildings.find((b) => b.BuildingId === 1);
  await touch('touchStart', [centre(forgeAgain)]);
  await page.waitForTimeout(700);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  const editorOpen = await page.getByTestId('village-map-done').isVisible().catch(() => false);
  check(editorOpen, 'holding a building opens the editor');
  check((await pickedName()) === null, `the long press opens no card (card: ${await pickedName()})`);
  await page.getByTestId('village-map-cancel').click().catch(() => {});
  await page.waitForTimeout(300);
}

// Steps 4-6 change the stored layout; whatever happens, put back what was found.
try {
  // 4. Edit: drag the Shrine two tiles along +X onto free ground and press Done.
  await page.getByTestId('village-map-edit').click();
  const shrine = layout.Buildings.find((b) => b.BuildingId === 11);
  const free = (x, y, size) =>
    x >= 0 && y >= 0 && x + size <= layout.GridSize && y + size <= layout.GridSize &&
    layout.Buildings.every((o) => o.BuildingId === 11 || x >= o.X + o.Size || o.X >= x + size || y >= o.Y + o.Size || o.Y >= y + size);
  const target = [[-2, 0], [0, 2], [-3, 0], [0, 3], [2, 2]].map(([dx, dy]) => ({ X: shrine.X + dx, Y: shrine.Y + dy }))
    .find((t) => free(t.X, t.Y, shrine.Size));
  check(Boolean(target), 'a free spot near the Shrine exists');
  await drag(centre(shrine), centre({ ...shrine, ...target }), 16);
  await page.getByTestId('village-map-done').click();
  await page.waitForTimeout(800);

  // 5. The move survives a reload: the server stored it.
  layout = null;
  await reload();
  await go(page, 'Village');
  for (let i = 0; i < 40 && !layout; i++) await page.waitForTimeout(250);
  const moved = layout?.Buildings.find((b) => b.BuildingId === 11);
  check(moved?.X === target?.X && moved?.Y === target?.Y, `the dragged Shrine is stored at ${target?.X},${target?.Y} (got ${moved?.X},${moved?.Y})`);

  // 6. A drop onto the Town Hall snaps back and saves nothing new.
  await canvas.waitFor({ timeout: 20000 });
  await bringMapIntoView();
  await page.waitForTimeout(500);
  Object.assign(box, await canvas.boundingBox());
  Object.assign(v, view(layout.Buildings));
  await page.getByTestId('village-map-edit').click();
  const hall = layout.Buildings.find((b) => b.BuildingId === 9);
  await drag(centre(moved), centre(hall), 16);
  await page.getByTestId('village-map-done').click();
  await page.waitForTimeout(800);
  layout = null;
  await reload();
  await go(page, 'Village');
  for (let i = 0; i < 40 && !layout; i++) await page.waitForTimeout(250);
  const after = layout?.Buildings.find((b) => b.BuildingId === 11);
  check(after?.X === moved?.X && after?.Y === moved?.Y, 'a drop on the Town Hall snaps back');
  await page.waitForTimeout(1500);
  check((await bursts()) === '0', `reopening the village plays no completion burst (bursts: ${await bursts()})`);
} finally {
  // Restore what was found, through the same endpoint the client uses.
  const restored = await page.evaluate(async (placements) => {
    const { saveVillageLayout } = await import('/src/lib/net/rest.ts');
    const answer = await saveVillageLayout(placements);
    return answer?.Refusal ?? 'ok';
  }, original);
  check(restored === 'ok', `original layout restored (${restored})`);
}

// 8. Decorating, round-tripped: buy a birch only if none waits in storage,
// place it with a tap, check the server stored the spot, then store it again.
// The fixture ends where it started apart from, once ever, one birch.
{
  const rest = async (path, body) =>
    page.evaluate(async ({ path, body }) => {
      const m = await import('/src/lib/net/rest.ts');
      return body === undefined ? m.fetchVillageDecorations() : m[path](...body);
    }, { path, body });
  await bringMapIntoView();
  await page.getByTestId('village-map-edit').click();
  await page.getByTestId('decor-panel').waitFor({ timeout: 10000 });
  let decor = await rest('fetch');
  const storedBirch = () => decor.Pieces.find((p) => p.Kind === 'birch' && p.X === null);
  if (!storedBirch()) {
    await page.locator('[data-testid="decor-buy"][data-kind="birch"]').click();
    await page.waitForTimeout(800);
    decor = await rest('fetch');
  }
  const birch = storedBirch();
  check(Boolean(birch), 'a birch is bought into storage (or was already there)');
  await page.locator('[data-testid="decor-place"][data-kind="birch"]').click();
  // Place scrolls the map back smoothly; let that finish, then make sure.
  await page.waitForTimeout(900);
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  Object.assign(box, await canvas.boundingBox());
  Object.assign(v, view(layout.Buildings));
  // A free corner tile of the map: tap it, then confirm.
  const occupied = (x, y) =>
    layout.Buildings.some((b) => x >= b.X && x < b.X + b.Size && y >= b.Y && y < b.Y + b.Size) ||
    decor.Pieces.some((p) => p.X !== null && x >= p.X && x < p.X + p.Size && y >= p.Y && y < p.Y + p.Size);
  // The ghost's toolbar floats over the map; a tap under it presses a button, not a tile.
  const bar = await page.getByTestId('piece-tools').boundingBox().catch(() => null);
  const underBar = (x, y) => {
    const q = at(x + 0.5, y + 0.5);
    return bar !== null && q.x > bar.x - 10 && q.x < bar.x + bar.width + 10 && q.y > bar.y - 10 && q.y < bar.y + bar.height + 10;
  };
  const spot = [[3, 12], [4, 12], [3, 13], [12, 3], [12, 20], [20, 12], [3, 16], [16, 3]].find(([x, y]) => !occupied(x, y) && !underBar(x, y));
  await touch('touchStart', [at(spot[0] + 0.5, spot[1] + 0.5)]);
  await touch('touchEnd', []);
  await page.waitForTimeout(300);
  await page.getByTestId('decor-confirm').click();
  await page.waitForTimeout(800);
  decor = await rest('fetch');
  const placed = decor.Pieces.find((p) => p.Id === birch?.Id);
  check(placed?.X === spot[0] && placed?.Y === spot[1], `the birch stands where it was tapped (${spot}) - got ${placed?.X},${placed?.Y}`);
  await page.screenshot({ path: process.env.VILLAGE_DECOR_SHOT ?? join(tmpdir(), 'village-decor-check.png') });
  // Task 139: a placed decoration is dragged like a building - pressed,
  // moved, written where it is dropped - and a tap brings Turn / Remove up
  // beside it. Remove sends it back to storage.
  const next = [[spot[0] + 2, spot[1]], [spot[0], spot[1] + 2], [spot[0] - 2, spot[1]]].find(([x, y]) => x >= 0 && y >= 0 && !occupied(x, y));
  await drag(at(spot[0] + 0.5, spot[1] + 0.5), at(next[0] + 0.5, next[1] + 0.5), 12);
  await page.waitForTimeout(900);
  decor = await rest('fetch');
  const dragged = decor.Pieces.find((p) => p.Id === birch?.Id);
  check(dragged?.X === next[0] && dragged?.Y === next[1], `a dragged birch is stored where it was dropped (${next}) - got ${dragged?.X},${dragged?.Y}`);
  await touch('touchStart', [at(next[0] + 0.5, next[1] + 0.5)]);
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  const removeButton = page.getByTestId('decor-store');
  check(await removeButton.isVisible().catch(() => false), 'a tap on the birch shows Remove beside it');
  await removeButton.click().catch(() => {});
  await page.waitForTimeout(800);
  decor = await rest('fetch');
  if (decor.Pieces.find((p) => p.Id === birch.Id)?.X !== null) await rest('storeDecoration', [birch.Id]);
  check(decor.Pieces.find((p) => p.Id === birch.Id)?.X === null, 'Remove sends the birch back to storage');

  // 9. A drawn path: drag the dirt-path tool across four free tiles, check the
  // server laid exactly those, then lift them with the eraser. Erased tiles go
  // to storage, so every run after the first lays them again for free.
  await page.getByTestId('decor-panel').waitFor({ timeout: 10000 });
  await page.locator('[data-testid="path-tool"][data-kind="dirt_path"]').click();
  // The tools sit under the map; the click scrolls the map away, and
  // scrollIntoView on the host does not bring it back here, the canvas does.
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  Object.assign(box, await canvas.boundingBox());
  decor = await rest('fetch');
  const row = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]
    .map((y) => [2, 3, 4, 5].map((x) => [x, y]))
    .find((cells) => cells.every(([x, y]) => !occupied(x, y)));
  check(Boolean(row), 'four free tiles in a row exist for a path');
  let pathAnswer = 'no request';
  page.on('response', async (r) => {
    if (r.url().includes('/decorations/path')) pathAnswer = `${r.request().postData()} -> ${(await r.text().catch(() => '')).slice(0, 40)}`;
  });
  // Task 139: the stroke under a held finger must stay drawn. It lived in the
  // layer the smoke timer empties 20 times a second, so a path being drawn
  // blinked out ~50 ms after each move - the flicker the owner saw. Hold the
  // finger still past several smoke frames and compare the first cell against
  // the grass it covered before the stroke.
  const first = at(row[0][0] + 0.5, row[0][1] + 0.5);
  const last = at(row[3][0] + 0.5, row[3][1] + 0.5);
  const cellClip = { x: first.x - 6, y: first.y - 3, width: 12, height: 6 };
  const grassShot = await page.screenshot({ clip: cellClip });
  await touch('touchStart', [first]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [{ x: first.x + ((last.x - first.x) * i) / 10, y: first.y + ((last.y - first.y) * i) / 10 }]);
    await page.waitForTimeout(16);
  }
  let blinked = 0;
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(70);
    if (Buffer.compare(grassShot, await page.screenshot({ clip: cellClip })) === 0) blinked++;
  }
  check(blinked === 0, `a held stroke stays drawn (${blinked} of 6 frames showed bare grass)`);
  await touch('touchEnd', []);
  await page.waitForTimeout(900);
  decor = await rest('fetch');
  const onRow = () => decor.Pieces.filter((p) => p.Kind === 'dirt_path' && p.X !== null && row.some(([x, y]) => p.X === x && p.Y === y));
  check(onRow().length === 4, `a drag lays a dirt path on the four tiles it crossed (laid ${onRow().length}; ${pathAnswer})`);
  await page.getByTestId('path-eraser').click();
  await canvas.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  Object.assign(box, await canvas.boundingBox());
  await drag(at(row[0][0] + 0.5, row[0][1] + 0.5), at(row[3][0] + 0.5, row[3][1] + 0.5), 10);
  await page.waitForTimeout(900);
  decor = await rest('fetch');
  check(onRow().length === 0, `the eraser lifts them into storage (left ${onRow().length})`);
  await page.getByTestId('path-eraser').click();
  await page.getByTestId('village-map-done').click().catch(() => {});
}

// 7. The Mine's card opens Gathering scrolled to Mining, not a page that does not exist.
layout = null;
await reload();
await go(page, 'Village');
await canvas.waitFor({ timeout: 20000 });
for (let i = 0; i < 40 && !layout; i++) await page.waitForTimeout(250);
await bringMapIntoView();
await page.waitForTimeout(500);
Object.assign(box, await canvas.boundingBox());
Object.assign(v, view(layout.Buildings));
const mine = layout.Buildings.find((b) => b.BuildingId === 7);
await touch('touchStart', [centre(mine)]);
await touch('touchEnd', []);
await page.waitForTimeout(400);
check(/mine/i.test((await pickedName()) ?? ''), `a tap on the Mine opens its card (card: ${await pickedName()})`);
await page.locator('[data-testid="building-card-open"]').click();
const mining = page.locator('[data-profession="Mining"]');
await mining.waitFor({ timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1200);
const miningBox = await mining.boundingBox().catch(() => null);
check(miningBox !== null && miningBox.y < 844 && miningBox.y + miningBox.height > 0, `Open lands on Gathering with Mining in view (y: ${miningBox?.y})`);

check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
// The closing shot goes to the temp folder unless asked for: written into the
// working directory it showed up in `git status` after every run.
await page.screenshot({ path: process.env.VILLAGE_SHOT ?? join(tmpdir(), 'village-map-check.png') });
await browser.close();
console.log(failures.length === 0 ? 'village map: all checks passed' : `village map: ${failures.length} failed`);
process.exit(failures.length === 0 ? 0 : 1);
