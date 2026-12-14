import { BASE_URL, ORIGIN, SEED_PASSWORD, TEST_PASSWORD } from './config.mjs';

export const SESSION_COOKIE = 'vm_session';

// A low-level request helper. Returns { status, ok, headers, setCookie, text, json }.
// `cookie` is a raw Cookie header value. `origin` sets the Origin header; pass null to omit.
export async function request(path, options = {}) {
  const { method = 'GET', body, cookie, headers = {}, origin } = options;
  const h = { ...headers };
  const stateChanging = method !== 'GET' && method !== 'HEAD';
  if (origin !== null) h['Origin'] = origin ?? (stateChanging ? ORIGIN : undefined);
  if (h['Origin'] === undefined) delete h['Origin'];
  if (cookie) h['Cookie'] = cookie;
  let payload = body;
  const passthrough =
    body === undefined ||
    typeof body === 'string' ||
    body instanceof Uint8Array ||
    body instanceof FormData ||
    body instanceof Blob ||
    body instanceof ArrayBuffer;
  if (!passthrough) {
    // Plain object -> JSON. FormData is left alone so fetch sets the multipart boundary.
    h['Content-Type'] = h['Content-Type'] || 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE_URL + path, { method, headers: h, body: payload, redirect: 'manual' });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : undefined; } catch { /* non-JSON */ }
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return { status: res.status, ok: res.ok, headers: res.headers, setCookie, text, json };
}

// Extract the session cookie value from Set-Cookie headers.
export function sessionFrom(setCookie = []) {
  for (const line of setCookie) {
    const m = /(?:^|;\s*)vm_session=([^;]+)/.exec(line) || /^vm_session=([^;]+)/.exec(line);
    if (m && m[1] && m[1] !== '') return `${SESSION_COOKIE}=${m[1]}`;
  }
  return undefined;
}

export async function login(identifier, password = SEED_PASSWORD, extra = {}) {
  const res = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { identifier, password, ...extra },
  });
  const cookie = sessionFrom(res.setCookie);
  return { ...res, cookie };
}

let counter = 0;
export function uniqueName(prefix = 't') {
  counter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${counter}${rand}`.slice(0, 30);
}

// Register a fresh customer and return { username, email, cookie, user }.
export async function registerCustomer() {
  const username = uniqueName('sec');
  const email = `${username}@sectest.local`;
  const reg = await request('/api/v1/auth/register', {
    method: 'POST',
    body: { username, email, password: TEST_PASSWORD },
  });
  if (reg.status !== 201) {
    throw new Error(`register failed (${reg.status}): ${reg.text.slice(0, 200)}`);
  }
  const li = await login(username, TEST_PASSWORD);
  if (!li.cookie) throw new Error(`login after register failed (${li.status})`);
  return { username, email, cookie: li.cookie, user: reg.json };
}

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}
