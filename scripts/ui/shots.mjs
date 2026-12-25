// Screenshots of the main screens against saved replies, so the look can be
// checked without YouTube. Needs `npm run dev` and Playwright:
//   npx -y -p playwright-core node scripts/ui/shots.mjs <out-dir> [dark|light] [page,page]
// PLAYWRIGHT_CORE can point at an installed playwright-core folder.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const BASE = process.env.BASE || 'http://localhost:5173';
const [out = 'shots', theme = 'dark', only] = process.argv.slice(2);
const fixtures = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url)));
const sizes = { desktop: [1440, 900], tablet: [900, 1100], phone: [390, 844] };
const pages = {
  home: '/', search: '/search', results: '/search?q=daft%20punk', album: '/album/demo', artist: '/artist/demo',
  playlist: '/playlist/demo', library: '/library', liked: '/library?tab=liked', replay: '/replay',
  together: '/listen-together', connections: '/integrations', addons: '/addons', extension: '/extension',
  spotify: '/spotify', discord: '/discord', account: '/account', settings: '/settings', missing: '/nowhere',
};
const wanted = Object.entries(pages).filter(([name]) => !only || only.split(',').includes(name));
mkdirSync(out, { recursive: true });

const reply = (path) => {
  if (path.startsWith('/home')) return fixtures.home;
  if (path.startsWith('/search')) return fixtures.search;
  if (path.startsWith('/suggestions')) return { results: fixtures.search.songs };
  if (path.startsWith('/album')) return fixtures.album;
  if (path.startsWith('/artist')) return fixtures.artist;
  if (path.startsWith('/playlist')) return fixtures.playlist;
  if (path.startsWith('/lyrics')) return fixtures.lyrics;
  return null;
};

const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', args: ['--mute-audio'] });
await Promise.all(
  Object.entries(sizes).map(async ([size, [width, height]]) => {
    const phone = size === 'phone';
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, isMobile: phone, hasTouch: phone });
    await context.route(/localhost:\d+\/api\//, (route) => {
      const body = reply(new URL(route.request().url()).pathname.replace('/api', ''));
      return body ? route.fulfill({ json: body }) : route.fulfill({ status: 503, json: { error: 'Not in the saved replies.' } });
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => console.log(size, 'page error:', error.message));
    const go = (path) =>
      page.evaluate((to) => {
        history.pushState({ key: String(Math.random()) }, '', to); // the router tells visits apart by key
        dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
      }, path);
    const shot = (name) => page.screenshot({ path: `${out}/${name}-${size}-${theme}.png` });

    await page.goto(`${BASE}/search?q=daft%20punk`);
    await page.locator('.track-hit').nth(5).click();
    for (const [name, path] of wanted) {
      await go(path);
      await page.waitForTimeout(1100);
      await shot(name);
      const wide = await page.evaluate(() => {
        const main = document.querySelector('#main-scroll');
        return main ? main.scrollWidth - main.clientWidth : 0;
      });
      if (wide > 1) console.log(size, name, `scrolls sideways by ${wide}px`);
    }
    if (!only || only.includes('queue')) {
      await page.evaluate(() => document.querySelector('[aria-label="Up next"].player-btn')?.click());
      await page.waitForTimeout(700);
      await shot('queue');
      await page.keyboard.press('Escape');
      await page.evaluate(() => document.querySelector('[aria-label="Close up next"]')?.click());
      await page.waitForTimeout(400);
    }
    if (!only || only.includes('full')) {
      await page.evaluate(() => document.querySelector('.player-track')?.click());
      await page.waitForTimeout(900);
      await shot('full');
    }
    await context.close();
  })
);
await browser.close();
