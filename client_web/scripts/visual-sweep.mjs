// Modul: SCREENSHOTS OF EVERY DESTINATION, BOTH SCHEMES, SIX WIDTHS (task 138).
//
// The UI redesign is judged before/after, and "it looks better" is not a
// measurement anyone can repeat. This walks the same list every other
// checker walks (screens.mjs - the nav is the authority) and writes one
// viewport screenshot per destination x width x scheme into a folder, plus a
// full-page one at phone widths. Take a sweep on `main` before a redesign PR
// and another on the branch, and compare the two folders side by side.
//
// It SIGNS IN AS THE DEV FIXTURE, like the geometry checkers, so it is a
// dev-box tool - never aim it at production. It spends nothing: it only
// navigates.
//
//   node scripts/visual-sweep.mjs <outDir> [--widths 390x844,1366x768] [--schemes dark,light] [--only "Combat|Chest"]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCREENS, open, signIn, go } from './screens.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? 'visual-sweep';
const WIDTHS = flag('--widths', '360x800,390x844,430x932,768x1024,1366x768,1920x1080')
  .split(',')
  .map((s) => s.split('x').map(Number));
const SCHEMES = flag('--schemes', 'dark,light').split(',');
const ONLY = flag('--only', null)?.split('|') ?? null;

mkdirSync(OUT, { recursive: true });
const slug = (s) => s.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
const index = [];

for (const scheme of SCHEMES) {
  for (const [w, h] of WIDTHS) {
    const tag = `${w}x${h}_${scheme}`;
    const { browser, page, errors } = await open({ width: w, height: h });
    // Both: the media query (anything still keyed on it) and the stored
    // choice appearance.ts / boot.js read, so the sweep pins the scheme
    // whatever the default is.
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript((s) => {
      try {
        localStorage.setItem('folkidle.scheme', s);
      } catch {}
    }, scheme);
    await signIn(page);
    for (const label of SCREENS) {
      if (ONLY && !ONLY.includes(label)) continue;
      const name = `${slug(label)}__${tag}`;
      try {
        const outcome = await go(page, label);
        if (outcome?.locked) {
          index.push({ name, locked: outcome.locked });
          continue;
        }
        await page.waitForTimeout(700);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(OUT, `${name}.png`) });
        if (w <= 430) await page.screenshot({ path: join(OUT, `${name}__full.png`), fullPage: true });
        index.push({ name });
        console.log(`ok   ${name}`);
      } catch (e) {
        index.push({ name, error: e.message.split('\n')[0] });
        console.log(`FAIL ${name} - ${e.message.split('\n')[0]}`);
      }
    }
    for (const err of errors) console.log(`note ${tag} ${err}`);
    await browser.close();
  }
}
writeFileSync(join(OUT, 'index.json'), JSON.stringify(index, null, 1));
