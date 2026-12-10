// Modul: THE COACH COVERS NOTHING ON A DESKTOP (sprint 1, 2026-12-10, visual
// audit N1). The onboarding coach used to be fixed at the bottom centre at
// every width, and on Home at 1366 an expanded tutorial step sat over the
// "Your road" column. From 40rem it now lives in #coach-dock, in the page
// flow above the screen. This proves it the way a player would see it:
//
//   - at desktop widths (and a short desktop height) the coach is in the dock,
//     not fixed, and no visible text or control of the screen intersects it;
//   - its toggle is reachable by keyboard;
//   - at phone width it is still the fixed strip the owner approved
//     (2026-12-01) - this change must not touch the phone.
//
// overlap-check.mjs cannot see this class: it compares CONTROL pairs, and the
// thing the coach covered was text.
//
// Dev-box tool: it signs in as the dev fixture, which must have a cue showing
// (it has had "You have points waiting" since it was seeded). Screenshots go
// to the directory given as the first argument, if any.
import { join } from 'node:path';
import { go, open, signIn } from './screens.mjs';

const outDir = process.argv[2] ?? null;
const SIZES = [
  { width: 1366, height: 768 },
  { width: 1366, height: 600 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
];
const SCREENS_TO_CHECK = ['Home', 'Combat', 'Character'];

const { browser, page } = await open({ width: 1366, height: 768 });
await signIn(page);

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log(`FAIL ${msg}`);
};

for (const size of SIZES) {
  await page.setViewportSize(size);
  for (const label of SCREENS_TO_CHECK) {
    await go(page, label);
    await page.waitForTimeout(900);
    const where = `${label} @ ${size.width}x${size.height}`;
    const state = await page.evaluate(() => {
      const coach = document.querySelector('[data-onboarding-cue]');
      if (!coach || coach.getAttribute('aria-hidden') === 'true') return { present: false };
      const st = getComputedStyle(coach);
      const r = coach.getBoundingClientRect();
      // Everything else on the page that a player reads or presses.
      const candidates = [...document.querySelectorAll('main *, .screen-main *, button, a, p, h1, h2, h3, li, span')]
        .filter((el) => !coach.contains(el) && !el.contains(coach));
      const covered = [];
      for (const el of candidates) {
        const er = el.getBoundingClientRect();
        if (er.width < 4 || er.height < 4) continue;
        const es = getComputedStyle(el);
        if (es.visibility === 'hidden' || es.display === 'none' || Number(es.opacity) === 0) continue;
        // Fixed chrome (header, tab bar, bubbles) is not "the screen".
        let fixed = false;
        for (let p = el; p; p = p.parentElement) {
          const ps = getComputedStyle(p);
          if (ps.position === 'fixed' || ps.position === 'sticky') { fixed = true; break; }
        }
        if (fixed) continue;
        const hasText = (el.textContent ?? '').trim().length > 0;
        const isControl = /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
        if (!hasText && !isControl) continue;
        const ix = Math.min(r.right, er.right) - Math.max(r.left, er.left);
        const iy = Math.min(r.bottom, er.bottom) - Math.max(r.top, er.top);
        if (ix > 2 && iy > 2) covered.push(`${el.tagName.toLowerCase()} "${(el.textContent ?? '').trim().slice(0, 30)}"`);
      }
      const head = coach.querySelector('button');
      return {
        present: true,
        position: st.position,
        inDock: coach.parentElement?.id === 'coach-dock',
        covered: covered.slice(0, 5),
        coveredCount: covered.length,
        headFocusable: !!head && head.tabIndex >= 0 && !head.disabled,
      };
    });

    if (outDir) await page.screenshot({ path: join(outDir, `coach_${label}_${size.width}x${size.height}.png`) });

    if (!state.present) {
      console.log(`note ${where}: no coach showing - nothing to check`);
      continue;
    }
    if (size.width >= 640) {
      if (state.position !== 'static' || !state.inDock) fail(`${where}: coach is ${state.position}, in dock: ${state.inDock}`);
      if (state.coveredCount > 0) fail(`${where}: coach intersects ${state.coveredCount} element(s): ${state.covered.join(', ')}`);
    } else if (state.position !== 'fixed' || state.inDock) {
      fail(`${where}: the phone coach must stay the fixed strip (is ${state.position}, in dock: ${state.inDock})`);
    }
    if (!state.headFocusable) fail(`${where}: the coach toggle cannot take keyboard focus`);
    console.log(`ok   ${where}: ${state.position}${state.inDock ? ', docked' : ''}`);
  }
}

// Keyboard: Tab from the top of the page reaches the coach's toggle at desktop width.
await page.setViewportSize({ width: 1366, height: 768 });
await go(page, 'Home');
await page.waitForTimeout(600);
let reached = false;
await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null));
for (let i = 0; i < 60 && !reached; i++) {
  await page.keyboard.press('Tab');
  reached = await page.evaluate(() => !!document.activeElement?.closest('[data-onboarding-cue]'));
}
if (!reached) fail('keyboard: 60 Tabs never reached the coach at 1366px');
else console.log('ok   keyboard: Tab reaches the coach toggle');

console.log(`\n${failures} failure(s)`);
await browser.close();
process.exit(failures > 0 ? 1 : 0);
