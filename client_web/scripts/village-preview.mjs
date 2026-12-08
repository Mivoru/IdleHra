// Modul: VILLAGE MAP PREVIEWS (2026-12-08). Screenshots of the REAL Village
// screen (not a demo page) for art review: the framed village on a desktop
// and a 390px phone, a zoomed-in look at one building, and the arrange mode
// with its grid. Written to docs/design/screenshots/village/ so a review does
// not depend on anyone's temp folder. Dev box only (signs in as the fixture).
//
//   node scripts/village-preview.mjs [outDir]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { signIn, go } from './screens.mjs';

const out = process.argv[2] ?? join(import.meta.dirname, '..', '..', 'docs', 'design', 'screenshots', 'village');
mkdirSync(out, { recursive: true });

async function session(viewport, touch) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await context.newPage();
  await signIn(page);
  await go(page, 'Village');
  const map = page.locator('[data-testid="village-map"]');
  await map.locator('canvas').waitFor({ timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-testid="village-map"]')?.scrollIntoView({ block: 'center' }));
  // Paintings load after the first frame; give them time to arrive.
  await page.waitForTimeout(4000);
  return { browser, page, map };
}

{
  const { browser, page, map } = await session({ width: 1366, height: 900 }, false);
  await map.screenshot({ path: join(out, 'village-desktop.png') });
  const canvas = map.locator('canvas');
  const box = await canvas.boundingBox();
  // Zoom out to show the forest ring and the stream.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 5; i++) {
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(800);
  await map.screenshot({ path: join(out, 'village-desktop-wide.png') });
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(800);
  await map.screenshot({ path: join(out, 'village-desktop-zoomed.png') });
  await page.getByTestId('village-map-arrange').click();
  await page.waitForTimeout(600);
  await map.screenshot({ path: join(out, 'village-arrange.png') });
  await page.getByRole('button', { name: 'Cancel' }).click();
  await browser.close();
}
{
  // Construction, without spending the fixture: the builds answer is replaced
  // in the browser only (the server is never asked to start anything), with
  // two upgrades running - one just begun, one nearly done.
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await page.route('**/api/v1/village/builds', async (route) => {
    const now = Math.floor(Date.now() / 1000);
    await route.fulfill({
      json: {
        NowEpoch: now, Builders: 2, NextBuilderAtTownHall: 6, QueueEnabled: true, QueueCapacity: 3,
        Active: [
          { BuildingId: 1, TargetLevel: 6, CompletesAtEpoch: now + 5400, DurationSeconds: 7200 },
          { BuildingId: 2, TargetLevel: 6, CompletesAtEpoch: now + 600, DurationSeconds: 7200 },
        ],
        Queue: [],
      },
    });
  });
  await signIn(page);
  await go(page, 'Village');
  const map = page.locator('[data-testid="village-map"]');
  await map.locator('canvas').waitFor({ timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-testid="village-map"]')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(3000);
  const box = await map.locator('canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.4);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(1200);
  await map.screenshot({ path: join(out, 'village-construction.png') });
  await browser.close();
}
{
  const { browser, page } = await session({ width: 390, height: 844 }, true);
  await page.screenshot({ path: join(out, 'village-mobile.png') });
  await browser.close();
}
console.log(`previews written to ${out}`);
