import { request, assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';

export const id = 'R5';
export const title = 'Unrestricted file upload (active content)';

// Real attack: upload a public SVG carrying script. A safe server rejects non-image content
// (415); on v1 it is stored and later served inline so the script runs in the browser.
export async function run() {
  const { cookie } = await createUserSession();
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="window.__x=1"><script>1</script></svg>';
  const form = new FormData();
  form.append('isPublic', 'true');
  form.append('file', new Blob([svg], { type: 'image/svg+xml' }), 'payload.svg');

  const res = await request('/api/v1/files', { method: 'POST', cookie, body: form, headers: {} });
  assert(res.status === 415 || res.status === 400,
    `uploading active SVG content -> ${res.status}, expected 415 (unrestricted upload)`);
}
