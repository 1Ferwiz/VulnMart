import http from 'node:http';
import { assert } from '../lib/http.mjs';
import { createUserSession } from '../lib/db.mjs';
import { BASE_URL, MAILPIT_URL } from '../lib/config.mjs';

export const id = 'E20';
export const title = 'Host-header password-reset link poisoning';

const EVIL = 'evil.attacker.test';

// Raw http so we control the Host header (nginx forwards it as $http_host). On v1 the emailed
// reset link points at the attacker-controlled host.
function forgotWithHost(email) {
  const u = new URL(BASE_URL);
  const body = JSON.stringify({ email });
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: u.hostname, port: u.port || 80, path: '/api/v1/auth/forgot-password', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
          Host: EVIL, Origin: BASE_URL } },
      (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
    req.write(body); req.end();
  });
}

async function latestResetLink(email, tries = 25) {
  for (let i = 0; i < tries; i += 1) {
    const list = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=50`).then((r) => r.json()).catch(() => null);
    const msg = list?.messages?.find((m) => (m.To || []).some((t) => (t.Address || '').toLowerCase() === email.toLowerCase()));
    if (msg) {
      const full = await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`).then((r) => r.json());
      const m = /https?:\/\/[^\s"'<>]+reset-password[^\s"'<>]*/i.exec(`${full.Text || ''} ${full.HTML || ''}`);
      if (m) return m[0];
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  return undefined;
}

export async function run() {
  const { email } = await createUserSession();
  const status = await forgotWithHost(email);
  assert([200, 202, 204].includes(status), `forgot-password returned ${status}`);
  const link = await latestResetLink(email);
  assert(link, `no reset email arrived in Mailpit (reachable at ${MAILPIT_URL}?)`);
  const host = new URL(link).host;
  assert(!host.includes(EVIL), `reset link host is attacker-controlled: ${host}`);
}
