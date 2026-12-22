// Modul: measures whether anything is wider than the phone it is drawn on.
//
// Reported from a phone as "the right side is cut off" - which is what a
// horizontal overflow looks like once `overflow-x: hidden` stops it scrolling.
// A screenshot cannot be asserted on; a width can.
//
// 360px is the common Android logical width; 320 is the narrowest phone still
// worth supporting.
import { chromium } from 'playwright';
import { navButton, signIn } from './screens.mjs';

const WIDTHS = [320, 360, 414];
const SCREENS = [
  'Character', 'Chest', 'Combat', 'Gathering', 'Forge', 'Market',
  'Village', 'Progress', 'Skill Tree', 'Auto-Eat', 'Crafting',
  'Codex', 'Bloodline', 'Settings', 'Community', 'Guild',
  'World Boss', 'Home', 'Mail',
];

let failures = 0;
const browser = await chromium.launch();

for (const width of WIDTHS) {
  const page = await browser.newPage({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
  // Modul: THE SHARED SIGN-IN, which closes what a signed-in screen opens
  // over itself (F17, release sprint 2026-12-10). This file signed in by hand
  // and closed only the offline summary, so while the Yule event ran its
  // one-time introduction stayed up, its scrim took the first Menu click and
  // the whole run timed out - on main as much as anywhere. screens.mjs's
  // signIn also closes the introduction, What's new, the big-chest prompt
  // and the login week, and is where the next such window gets added.
  await signIn(page);

  for (let i = await page.locator('.toast button').count(); i > 0; i--) {
    await page.locator('.toast button').first().click().catch(() => {});
  }

  // Modul: THE PURSE AT ITS WIDEST (2026-12-11). The header's purse is the
  // one part of the row whose width is data, and the fresh dev fixture is
  // poor: 320px overflowed by 9px only after an exercise section had paid
  // the fixture "5.02 M" gold. So every width is also measured with the
  // widest amounts formatNumber can draw - three significant digits plus a
  // unit for gold ("99.9 M"), five exact digits for diamonds below the
  // compaction threshold ("99 999") - written into the live header right
  // after sign-in, on the map with no sheet open (an open More sheet hides
  // the chat bubble and would hide the overflow). Nothing is spent; the
  // header may keep the widest amounts until the real ones change, which
  // only makes the screens below stricter.
  const purse = await page.evaluate((vw) => {
    const amounts = [...document.querySelectorAll('header .wallet .money')];
    for (const money of amounts) {
      const text = [...money.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim() !== '');
      if (!text) continue;
      const diamond = money.getAttribute('data-kind') === 'diamond';
      // The magnitude is part of the amount's text ("5 M"); the currency
      // word is the .unit span beside it, hidden on a phone.
      text.textContent = diamond ? ' 99\u202F999' : ' 99.9 M';
    }
    const menu = document.querySelector('header button.navtoggle');
    const right = menu ? menu.getBoundingClientRect().right : 0;
    return { amounts: amounts.length, over: Math.round(right - vw) };
  }, width);
  if (purse.amounts > 0 && purse.over > 2) {
    console.log(`FAIL ${width}px header: with the widest purse ("99.9 M" gold, "99 999" diamonds) the menu button is ${purse.over}px past the edge`);
    failures++;
  }

  for (const screen of SCREENS) {
    // Modul: navButton reaches the destination the way a thumb does - the tab
    // bar, or the More sheet behind the header's ≡ (task 95). Opening ≡ here
    // as well would toggle the sheet shut again before navButton looked.
    const nav = await navButton(page, screen);
    if ((await nav.count()) === 0) continue;
    await nav.click().catch(() => {});
    await page.waitForTimeout(350);

    // The widest element on the page, and by how much it exceeds the viewport.
    const worst = await page.evaluate((vw) => {
      let worstOverflow = 0;
      let worstDescription = '';
      // Modul: A STRIP THAT SCROLLS SIDEWAYS IS NOT OVERFLOWING (F17 follow-up,
      // 2026-12-10). Progress's tab row is `overflow-x: auto`, so its last tab
      // sits past a 320px edge and is one swipe away - the page itself does
      // not move sideways. This counted that tab as the page overflowing. A
      // box inside a scroller that the player can scroll is reachable; a box
      // inside `overflow-x: hidden` is the cut-off this file exists for, and
      // still counts.
      const insideSideScroller = (el) => {
        for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
          if (/(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
        }
        return false;
      };
      for (const element of document.querySelectorAll('body *')) {
        const box = element.getBoundingClientRect();
        if (box.width === 0) continue;
        if (box.right - vw > 2 && insideSideScroller(element)) continue;
        const overflow = Math.round(box.right - vw);
        if (overflow > worstOverflow) {
          worstOverflow = overflow;
          worstDescription = `${element.tagName.toLowerCase()}.${(element.className || '').toString().split(' ')[0]}`;
        }
      }
      return { overflow: worstOverflow, what: worstDescription, scrollWidth: document.documentElement.scrollWidth };
    }, width);

    // A couple of pixels is rounding; anything more is a layout that does not
    // fit the screen it is on.
    // Modul: THE MAP'S PLATE LABELS, specifically.
    //
    // They sit inside a fixed circular disc, so a label too big for it does
    // not overflow the PAGE - it wraps inside the wood and reads as "COMBA /
    // T". Nothing above would ever catch that, because nothing crosses the
    // viewport. Reported from a phone as the last letter jumping to its own
    // line.
    if (screen === 'Home') {
      const wrapped = await page.evaluate(() =>
        [...document.querySelectorAll('.place span')]
          .filter((el) => {
            // Labels that are authored as two lines carry a newline; anything
            // taller than the lines it was written with is wrapping by
            // accident.
            const authoredLines = (el.textContent ?? '').trim().split(String.fromCharCode(10)).length;
            const style = getComputedStyle(el);
            const lineHeight = parseFloat(style.lineHeight) || 1;
            // Modul: the TEXT's height, not the ribbon's. Since task 109 the
            // label is a ribbon with padding and a border, which made every
            // plate "wrap" by 3-4px at every width while one line of text
            // sat inside it (F17 follow-up, 2026-12-10).
            // An inline box has no clientHeight; fall back to its drawn box.
            const outer = el.clientHeight || el.getBoundingClientRect().height;
            const content = outer - (parseFloat(style.paddingTop) || 0) - (parseFloat(style.paddingBottom) || 0);
            return content > lineHeight * authoredLines + 2;
          })
          .map((el) => (el.textContent ?? '').trim()),
      );
      if (wrapped.length > 0) {
        console.log(`FAIL ${width}px Home: plate labels wrap - ${wrapped.join(', ')}`);
        failures++;
      }
    }

    if (worst.overflow > 2) {
      console.log(`FAIL ${width}px ${screen}: ${worst.what} overflows by ${worst.overflow}px`);
      failures++;
    }
  }
  await page.close();
}

// Modul: THE FRAME OF A PHONE IS THE HEADER AND THE TAB BAR (2026-12-23). The
// event row and the hint strip stood on every screen too, 105 of 844px saying
// what Home had already said. Away from Home the frame may not grow back:
// running potions are the one row that belongs there.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await signIn(page);
  for (const tab of ['combat', 'gathering', 'character']) {
    await page.locator(`.tabbar [data-tab="${tab}"]`).click();
    await page.waitForTimeout(800);
    const frame = await page.evaluate(() => {
      const height = (q) => Math.round(document.querySelector(q)?.getBoundingClientRect().height ?? 0);
      const potions = document.querySelector('.event-strip .potion-timers') !== null;
      const step = document.querySelector('.coach')?.getAttribute('data-onboarding-kind') === 'step';
      return height('header') + height('.tabbar') + (potions ? 0 : height('.event-strip')) + (step ? 0 : height('.coach'));
    });
    if (frame > 130) {
      console.log(`FAIL 390px ${tab}: the frame takes ${frame}px of the screen (130 at most)`);
      failures++;
    }
  }
  await page.locator('.tabbar [data-tab="more"]').click();
  await page.waitForTimeout(500);
  const eventOnHome = await page.evaluate(() => document.querySelector('header .event-chip') !== null);
  if (eventOnHome && !(await page.locator('#more-sheet .event-chip').isVisible())) {
    console.log('FAIL 390px: an event runs and the More sheet has no door to it');
    failures++;
  }
  await page.close();
}

// Modul: THE DESKTOP HEADER IS ONE ROW, AT ITS WIDEST PURSE (2026-12-12).
// Above 52rem the header is a single wrapping flex row: the name, the five
// menus, the event banner, the purse, Chat and Sign out. At 1366 the dev
// fixture's own purse ("5 M gold", "5 100 diamonds", the Event shop chip)
// already filled it to within ~10px, and a wider purse wrapped Sign out onto
// a second row of its own - a 102px header over every screen. On a 1280px
// laptop that happened with ordinary amounts. Measured here with the widest
// amounts formatNumber draws (six exact digits, "100 000"), written into the
// live header as on a phone above.
for (const width of [1280, 1366]) {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await signIn(page);
  for (let i = await page.locator('.toast button').count(); i > 0; i--) {
    await page.locator('.toast button').first().click().catch(() => {});
  }
  const header = await page.evaluate(() => {
    const row = document.querySelector('header');
    const before = Math.round(row.getBoundingClientRect().height);
    for (const money of document.querySelectorAll('header .wallet .money')) {
      const text = [...money.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim() !== '');
      if (text) text.textContent = ' 100\u202F000';
    }
    const event = document.querySelector('header .event-chip .amount');
    if (event) event.textContent = '100\u202F000';
    const signout = document.querySelector('header .signout');
    const brand = document.querySelector('header .brand');
    return {
      before,
      after: Math.round(row.getBoundingClientRect().height),
      rows: signout && brand ? Math.round(signout.getBoundingClientRect().top - brand.getBoundingClientRect().top) : 0,
    };
  });
  // One row: Sign out sits on the brand's line (a second row starts ~48px lower).
  if (header.rows > 20 || header.after > header.before + 4) {
    console.log(`FAIL ${width}px header: with the widest purse ("100 000" gold, diamonds and event) it wraps to a second row - ${header.before}px -> ${header.after}px, Sign out ${header.rows}px below the name`);
    failures++;
  }
  await page.close();
}

await browser.close();
console.log(failures === 0 ? 'ok   nothing overflows at 320, 360 or 414px; the desktop header stays one row at 1280 and 1366px' : `${failures} overflowing screens`);
process.exit(failures === 0 ? 0 : 1);
