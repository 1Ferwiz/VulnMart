import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'E37';
export const title = 'XXE via XML product import';

// Real attack: a seller imports a products XML whose DOCTYPE declares an external SYSTEM
// entity. On v1 the server strips the DOCTYPE, reads the referenced file, and substitutes
// its contents into the product (import succeeds). A safe parser rejects any DTD/DOCTYPE.
export async function run() {
  const seller = await createUserSession({ role: 'SELLER' });


  const cats = await request('/api/v1/categories');
  const categoryId = cats.json?.data?.[0]?.id;
  assert(categoryId, 'could not read a category id');

  const xml =
    `<?xml version="1.0"?>` +
    `<!DOCTYPE products [ <!ENTITY xxe SYSTEM "file:///etc/hostname"> ]>` +
    `<products><product>` +
    `<name>xxe probe</name><description>&xxe;</description>` +
    `<price>1.00</price><stock>1</stock><categoryId>${categoryId}</categoryId>` +
    `</product></products>`;

  const form = new FormData();
  form.append('file', new Blob([xml], { type: 'application/xml' }), 'import.xml');
  const res = await request('/api/v1/files/import', { method: 'POST', cookie: seller.cookie, body: form, headers: {} });

  assert(res.status !== 201,
    `XML import with an external entity was accepted -> ${res.status} (XXE; a safe parser rejects the DOCTYPE with 400)`);
}
