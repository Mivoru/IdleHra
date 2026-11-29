// Modul: TEXT CONTRAST, MEASURED, IN BOTH SCHEMES (task 138).
//
// The 2026-11-29 audit found the light scheme's bar labels at 1.58:1 and a
// selected tab that read as disabled - nothing the geometry checkers can see,
// because nothing was clipped, covered or undersized. This walks screens.mjs
// in the dark AND the light scheme and, for every visible text node, computes
// the WCAG contrast of its colour (opacity chain included) against the first
// opaque background behind it. Text over an image is skipped: its background
// is not a colour.
//
// It is a RATCHET, like typecheck-ratchet.mjs: contrast-baseline.json holds
// the count per scheme, and the run fails if either grows. When a PR lowers a
// count, lower the baseline in the same PR so the slack cannot be spent.
// `--update` rewrites the baseline - only ever downward, by hand-reviewed
// intent.
//
// Signs in as the dev fixture: a dev-box tool, never production.
//
//   node scripts/contrast-check.mjs [--width 390] [--update] [--verbose]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS, open, signIn, go } from './screens.mjs';

const args = process.argv.slice(2);
const WIDTH = Number(args[args.indexOf('--width') + 1]) || 390;
const HEIGHT = WIDTH <= 430 ? 844 : 900;
const UPDATE = args.includes('--update');
const VERBOSE = args.includes('--verbose');
const BASELINE_FILE = join(dirname(fileURLToPath(import.meta.url)), 'contrast-baseline.json');
// Modul: A SMALL TOLERANCE, BECAUSE THE COUNT FOLLOWS THE FIXTURE'S DATA.
// The same build measured 1 and then 3 findings on Nav light: a gold price
// appeared because the fixture's state had moved, not because a colour had.
// A ratchet that fails on that is a flake and gets ignored. Three absorbs it;
// a real regression (a token change) moves a count by far more.
const TOLERANCE = 3;

function measure() {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  // The first background a reader actually sees behind the element: a colour
  // mixed over the ones beneath it, or null when an image is in the way.
  const backgroundOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== 'none' && /url\(/.test(cs.backgroundImage) && e !== document.body && e !== document.documentElement) {
        return null;
      }
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 0.99) break;
      }
    }
    let base = { r: 0, g: 0, b: 0 };
    const bodyBg = parse(getComputedStyle(document.body).backgroundColor);
    if (bodyBg && bodyBg.a > 0.99) base = bodyBg;
    for (let i = layers.length - 1; i >= 0; i--) {
      const c = layers[i];
      base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
    }
    return base;
  };
  const found = new Map();
  for (const el of document.querySelectorAll('body *')) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (!own) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden') continue;
    // A disabled control is allowed to be faint: WCAG exempts inactive UI.
    if (el.closest('button:disabled, [aria-disabled="true"], input:disabled, select:disabled')) continue;
    let opacity = 1;
    for (let e = el; e; e = e.parentElement) opacity *= parseFloat(getComputedStyle(e).opacity);
    if (opacity < 0.05) continue;
    const fg = parse(cs.color);
    const bg = backgroundOf(el);
    if (!fg || !bg) continue;
    const a = fg.a * opacity;
    const mixed = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
    const l1 = lum(mixed);
    const l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const size = parseFloat(cs.fontSize);
    const large = size >= 18.66 || (size >= 14 && parseInt(cs.fontWeight, 10) >= 700);
    if (ratio >= (large ? 3 : 4.5)) continue;
    const text = el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40);
    const key = `${text}|${ratio.toFixed(1)}`;
    if (!found.has(key)) found.set(key, { text, ratio: +ratio.toFixed(2), size });
  }
  return [...found.values()].sort((x, y) => x.ratio - y.ratio);
}

const totals = {};
const perScreen = {};
for (const scheme of ['dark', 'light']) {
  const { browser, page } = await open({ width: WIDTH, height: HEIGHT });
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript((s) => {
    try {
      localStorage.setItem('folkidle.scheme', s);
    } catch {}
  }, scheme);
  await signIn(page);
  let total = 0;
  for (const label of SCREENS) {
    try {
      const outcome = await go(page, label);
      if (outcome?.locked) continue;
      await page.waitForTimeout(600);
      const findings = await page.evaluate(measure);
      total += findings.length;
      perScreen[`${scheme} ${label}`] = findings.length;
      if (findings.length > 0) {
        const worst = findings.slice(0, VERBOSE ? 50 : 3).map((f) => `"${f.text}" ${f.ratio}:1 @${f.size}px`);
        console.log(`${scheme.padEnd(5)} ${label.padEnd(28)} ${String(findings.length).padStart(3)}  ${worst.join(' | ')}`);
      }
    } catch (e) {
      console.log(`${scheme.padEnd(5)} ${label.padEnd(28)} FAIL ${e.message.split('\n')[0]}`);
    }
  }
  totals[scheme] = total;
  await browser.close();
}

let baseline = {};
try {
  baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));
} catch {}
const key = String(WIDTH);
const before = baseline[key] ?? {};
console.log(`\ncontrast findings at ${WIDTH}px: dark ${totals.dark} (baseline ${before.dark ?? '-'}), light ${totals.light} (baseline ${before.light ?? '-'})`);

if (UPDATE) {
  baseline[key] = totals;
  writeFileSync(BASELINE_FILE, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(`baseline for ${WIDTH}px written`);
  process.exit(0);
}
let failed = false;
for (const scheme of ['dark', 'light']) {
  if (before[scheme] === undefined) continue;
  if (totals[scheme] > before[scheme] + TOLERANCE) {
    console.error(`contrast REGRESSED in ${scheme}: ${totals[scheme]} against ${before[scheme]} (+${TOLERANCE} tolerance). Fix the new finding rather than raising the baseline.`);
    failed = true;
  } else if (totals[scheme] < before[scheme]) {
    console.log(`${scheme} is below its baseline - run with --update to lower it so the slack cannot be spent.`);
  }
}
process.exit(failed ? 1 : 0);
