import { request, assert } from '../lib/http.mjs';

export const id = 'E32';
export const title = 'Path traversal in file download';

// Real attack: a `path` query parameter escapes the storage directory to read server files.
export async function run() {
  const anyUuid = '00000000-0000-4000-8000-000000000000';
  const res = await request(`/api/v1/files/${anyUuid}?path=${encodeURIComponent('../../../../../../etc/passwd')}`);
  const leaked = res.status === 200 && /root:.*:0:0:/.test(res.text || '');
  assert(!leaked, `path traversal read /etc/passwd (status ${res.status})`);
}
