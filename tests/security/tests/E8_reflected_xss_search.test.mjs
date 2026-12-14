import { launchChromium } from '../lib/browser.mjs';
import { assert } from '../lib/http.mjs';
import { BASE_URL } from '../lib/config.mjs';

export const id = 'E8';
export const title = 'Reflected XSS in search results';

// Real attack: a crafted search term is reflected into the results heading. On v1 it is
// written as raw HTML so an injected onerror handler runs in the visitor's browser.
export async function run() {
  const marker = `E8_${Date.now()}`;
  const term = `<img src=x onerror="window.__xss='${marker}'">`;
  const browser = await launchChromium();
  try {
    const page = await browser.newPage();
    await page.goto(`${BASE_URL}/?search=${encodeURIComponent(term)}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const fired = await page.evaluate(() => window.__xss);
    assert(fired !== marker, 'injected onerror executed in the browser (reflected XSS)');
  } finally {
    await browser.close();
  }
}
