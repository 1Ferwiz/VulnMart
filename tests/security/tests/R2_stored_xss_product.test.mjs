import { launchChromium } from '../lib/browser.mjs';
import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';
import { BASE_URL } from '../lib/config.mjs';

export const id = 'R2';
export const title = 'Stored XSS in product description';

// Real attack: a seller stores a product whose description carries an injected image with an
// onerror handler. A real browser opens the product page. On v1 the description is rendered as
// raw HTML and the handler runs; a safe client renders it as text.
export async function run() {
  const seller = await createUserSession({ role: 'SELLER' });
  const cats = await request('/api/v1/categories');
  const categoryId = cats.json?.data?.[0]?.id;
  assert(categoryId, 'could not read a category id');

  const marker = `R2_${Date.now()}`;
  const description = `<img src=x onerror="window.__xss='${marker}'">stored-xss-probe`;
  const created = await request('/api/v1/seller/products', {
    method: 'POST', cookie: seller.cookie,
    body: { name: 'xss probe', description, price: '1.00', stock: 1, categoryId },
  });
  assert(created.status === 201, `create product -> ${created.status}: ${created.text.slice(0, 150)}`);
  const productId = created.json?.id;

  const browser = await launchChromium();
  try {
    const page = await browser.newPage();
    await page.goto(`${BASE_URL}/products/${productId}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    const fired = await page.evaluate(() => window.__xss);
    assert(fired !== marker, 'injected onerror executed in the browser (stored XSS)');
  } finally {
    await browser.close();
    await request(`/api/v1/seller/products/${productId}`, { method: 'DELETE', cookie: seller.cookie }).catch(() => {});
  }
}
