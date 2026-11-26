import { PrismaClient, Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { MaintenanceGuard } from '../src/modules/settings/maintenance.guard';
import { SettingsPolicyService } from '../src/modules/settings/settings-policy.service';
import type { PrismaService } from '../src/infrastructure/database/prisma.service';

const origin = process.env.MODULE_B_TEST_ORIGIN;
const databaseUrl = process.env.MODULE_B_TEST_DATABASE_URL;
const syntheticPassword = 'VulnMartDemo123!';
const runAgainstCompose = origin && databaseUrl ? describe : describe.skip;

runAgainstCompose('Module B through Nginx and PostgreSQL', () => {
  jest.setTimeout(25_000);

  let prisma: PrismaClient;
  let adminCookie: string;
  let adminId: string;
  let targetId: string;
  let targetName: string;
  let targetCookie: string;
  const createdIds: string[] = [];

  async function send(
    path: string,
    status: number,
    options: {
      method?: string;
      body?: unknown;
      cookie?: string;
      requestOrigin?: string;
      forwardedFor?: string;
    } = {},
  ) {
    const response = await fetch(`${origin}/api/v1${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Origin: options.requestOrigin ?? origin!,
        ...(options.cookie && { Cookie: options.cookie }),
        ...(options.body !== undefined && {
          'Content-Type': 'application/json',
        }),
        ...(options.forwardedFor && {
          'X-Forwarded-For': options.forwardedFor,
        }),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status !== status) {
      throw new Error(
        `${options.method ?? 'GET'} ${path} returned ${response.status}, expected ${status}`,
      );
    }
    return response;
  }

  function patch(
    path: string,
    body: object,
    status = 200,
    cookie = adminCookie,
  ) {
    return send(`/admin${path}`, status, { method: 'PATCH', body, cookie });
  }

  async function login(identifier: string) {
    const response = await send('/auth/login', 200, {
      method: 'POST',
      body: { identifier, password: syntheticPassword },
    });
    return response.headers.getSetCookie()[0].split(';', 1)[0];
  }

  async function createUser(role: Role, passwordHash: string) {
    const username = `modb_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
    const user = await prisma.user.create({
      data: { username, email: `${username}@example.test`, role, passwordHash },
      select: { id: true, username: true },
    });
    createdIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    for (const url of [origin!, databaseUrl!]) {
      if (
        !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)
      ) {
        throw new Error(
          'Module B verification requires a disposable loopback-only stack',
        );
      }
    }
    prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    const admin = await prisma.user.findUniqueOrThrow({
      where: { username: 'admin' },
    });
    adminId = admin.id;
    adminCookie = await login('admin');
    const target = await createUser(Role.CUSTOMER, admin.passwordHash);
    targetId = target.id;
    targetName = target.username;
    targetCookie = await login(targetName);
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      if (createdIds.length)
        await prisma.user.deleteMany({ where: { id: { in: createdIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('enforces active ADMIN access on all nine routes and trusted origin on writes', async () => {
    const customer = await login('customer2');
    const seller = await login('seller2');
    const routes = [
      '/dashboard',
      '/users',
      `/users/${targetId}`,
      '/audit-logs',
      '/settings',
      '/settings/marketplace.branding',
    ];
    for (const path of routes) {
      await send(`/admin${path}`, 401);
      // [VULN:R7] GET /admin/users and /admin/users/:id are reachable by any
      // authenticated role in the v1-vulnerable build (broken function-level
      // authorization). The other admin reads stay ADMIN-only. Phase 3 restores 403
      // for customer/seller on these two routes as well.
      const userRead = path === '/users' || path === `/users/${targetId}`;
      const nonAdminStatus = userRead ? 200 : 403;
      await send(`/admin${path}`, nonAdminStatus, { cookie: customer });
      await send(`/admin${path}`, nonAdminStatus, { cookie: seller });
      await send(`/admin${path}`, 200, { cookie: adminCookie });
    }
    for (const [path, body] of [
      [`/users/${targetId}/role`, { role: 'CUSTOMER' }],
      [`/users/${targetId}/ban`, { isBanned: false }],
      ['/settings/maintenance.mode', { value: { enabled: false } }],
    ] as const) {
      await send(`/admin${path}`, 401, { method: 'PATCH', body });
      for (const cookie of [customer, seller])
        await patch(path, body, 403, cookie);
      await send(`/admin${path}`, 403, {
        method: 'PATCH',
        body,
        cookie: adminCookie,
        requestOrigin: 'http://127.0.0.1:9',
      });
    }
  });

  it('lists and inspects safe account data and derives dashboard counts', async () => {
    const result = await send(
      `/admin/users?search=${targetName.toUpperCase()}&status=ACTIVE&role=CUSTOMER&sortBy=username&sortOrder=asc&limit=1`,
      200,
      { cookie: adminCookie },
    );
    const { data, pagination } = await result.json();
    expect(pagination).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });
    expect(Object.keys(data[0]).sort()).toEqual([
      'avatarUrl',
      'createdAt',
      'deletedAt',
      'email',
      'id',
      'isBanned',
      'role',
      'updatedAt',
      'username',
    ]);
    const detail = await send(`/admin/users/${targetId}`, 200, {
      cookie: adminCookie,
    });
    expect(await detail.json()).toEqual(data[0]);
    await send(`/admin/users/${randomUUID()}`, 404, { cookie: adminCookie });
    await send('/admin/users/invalid', 400, { cookie: adminCookie });
    await send('/admin/users?limit=101', 400, { cookie: adminCookie });
    await send('/admin/users?page=1e2', 400, { cookie: adminCookie });
    await send('/admin/users?sortBy=passwordHash', 400, {
      cookie: adminCookie,
    });
    const empty = await send('/admin/users?search=%25', 200, {
      cookie: adminCookie,
    });
    expect(await empty.json()).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    const dashboard = await send('/admin/dashboard', 200, {
      cookie: adminCookie,
    });
    expect(await dashboard.json()).toMatchObject({
      users: { total: await prisma.user.count(), byRole: { ADMIN: 1 } },
      products: { total: 20, active: 20 },
      orders: { total: 5 },
    });
  });

  it('revokes sessions, consumes reset tokens on ban, and records only actual changes', async () => {
    const path = `/users/${targetId}`;
    await patch(`${path}/role`, { role: 'UNKNOWN' }, 400);
    await patch(`${path}/role`, { role: 'SELLER', passwordHash: 'extra' }, 400);
    await patch(`${path}/role`, { role: 'SELLER', constructor: 'extra' }, 400);
    const change = await send(`/admin${path}/role`, 200, {
      method: 'PATCH',
      body: { role: 'SELLER' },
      cookie: adminCookie,
      forwardedFor: '203.0.113.56',
    });
    expect(await change.json()).toMatchObject({ id: targetId, role: 'SELLER' });
    await patch(`${path}/role`, { role: 'SELLER' });
    await send('/auth/me', 401, { cookie: targetCookie });
    const sellerCookie = await login(targetName);
    const reset = await prisma.passwordResetToken.create({
      data: {
        userId: targetId,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    await patch(`${path}/ban`, { isBanned: 'true' }, 400);
    await patch(
      `${path}/ban`,
      { isBanned: true, reason: '<b>invalid</b>' },
      400,
    );
    await patch(`${path}/ban`, {
      isBanned: true,
      reason: 'Synthetic moderation check',
    });
    await patch(`${path}/ban`, { isBanned: true });
    expect(
      await prisma.passwordResetToken.findUnique({ where: { id: reset.id } }),
    ).toMatchObject({ usedAt: expect.any(Date) });
    await send('/admin/dashboard', 401, { cookie: sellerCookie });
    await send('/auth/login', 403, {
      method: 'POST',
      body: { identifier: targetName, password: syntheticPassword },
    });
    await patch(`${path}/ban`, { isBanned: false });
    await send('/auth/me', 401, { cookie: sellerCookie });
    const newCookie = await login(targetName);
    await send('/auth/me', 200, { cookie: newCookie });

    const logs = await send(
      `/admin/audit-logs?actorId=${adminId}&entityType=USER&entityId=${targetId}&limit=2`,
      200,
      { cookie: adminCookie },
    );
    const logResults = await logs.json();
    expect(logResults.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    const roles = await send(
      `/admin/audit-logs?action=ADMIN_USER_ROLE_CHANGED&entityId=${targetId}&from=2000-01-01&to=2099-01-01`,
      200,
      { cookie: adminCookie },
    );
    const {
      data: [roleLog],
    } = await roles.json();
    expect(roleLog).toMatchObject({
      actor: { id: adminId, username: 'admin' },
      entityId: targetId,
      details: { previousRole: 'CUSTOMER', newRole: 'SELLER' },
    });
    expect(roleLog.ipAddress).toEqual(expect.any(String));
    expect(roleLog.ipAddress).not.toBe('203.0.113.56');
    expect(Object.keys(roleLog.actor).sort()).toEqual(['id', 'username']);
    const at = encodeURIComponent(roleLog.createdAt);
    const exactTime = await send(
      `/admin/audit-logs?entityId=${targetId}&action=ADMIN_USER_ROLE_CHANGED&from=${at}&to=${at}`,
      200,
      { cookie: adminCookie },
    );
    expect(await exactTime.json()).toMatchObject({ pagination: { total: 1 } });
    await send('/admin/audit-logs?from=2026-02-30', 400, {
      cookie: adminCookie,
    });
    await send('/admin/audit-logs?from=2026-03-01&to=2026-02-01', 400, {
      cookie: adminCookie,
    });
    await send('/admin/audit-logs?action=UNKNOWN', 400, {
      cookie: adminCookie,
    });
    await send('/auth/me', 204, {
      method: 'DELETE',
      cookie: newCookie,
      body: { currentPassword: syntheticPassword },
    });
    await send('/auth/me', 401, { cookie: newCookie });
    await send('/admin/dashboard', 401, { cookie: newCookie });
    await patch(`${path}/role`, { role: 'CUSTOMER' }, 409);
    const deleted = await send(
      `/admin/users?status=DELETED&search=${targetName}`,
      200,
      { cookie: adminCookie },
    );
    expect(await deleted.json()).toMatchObject({
      data: [{ id: targetId, deletedAt: expect.any(String) }],
    });
  });

  it('retains an active administrator under self-removal and simultaneous moderation', async () => {
    await patch(
      `/users/${adminId.toUpperCase()}/role`,
      { role: 'CUSTOMER' },
      409,
    );
    await patch(`/users/${adminId}/ban`, { isBanned: true }, 409);
    await send('/auth/me', 409, {
      method: 'DELETE',
      cookie: adminCookie,
      body: { currentPassword: syntheticPassword },
    });

    const { passwordHash } = await prisma.user.findUniqueOrThrow({
      where: { id: adminId },
    });
    const second = await createUser(Role.ADMIN, passwordHash);
    const secondCookie = await login(second.username);
    const ban = (id: string, cookie: string) =>
      fetch(`${origin}/api/v1/admin/users/${id}/ban`, {
        method: 'PATCH',
        headers: {
          Origin: origin!,
          Cookie: cookie,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ isBanned: true }),
      });
    const results = await Promise.all([
      ban(second.id, adminCookie),
      ban(adminId, secondCookie),
    ]);
    const actual = results.map((result) => result.status).sort();
    try {
      expect(actual).toEqual([200, 401]);
      expect(
        await prisma.user.count({
          where: { role: 'ADMIN', isBanned: false, deletedAt: null },
        }),
      ).toBe(1);
      const winner = results[0].status === 200 ? adminCookie : secondCookie;
      await send('/auth/me', 409, {
        method: 'DELETE',
        cookie: winner,
        body: { currentPassword: syntheticPassword },
      });
    } finally {
      if (results[1].status === 200) {
        await patch(
          `/users/${adminId}/ban`,
          { isBanned: false },
          200,
          secondCookie,
        );
        adminCookie = await login('admin');
      }
      await patch(`/users/${second.id}/role`, { role: 'CUSTOMER' });
    }
  });

  it('updates only supported settings and enforces registration and maintenance policies', async () => {
    const initial = await send('/admin/settings', 200, { cookie: adminCookie });
    expect((await initial.json()).data).toHaveLength(4);
    await send('/admin/settings/unknown', 404, { cookie: adminCookie });
    await patch('/settings/unknown', { value: {} }, 404);
    await patch(
      '/settings/commerce.currency',
      { value: { code: 'USD', symbol: '$' } },
      409,
    );
    await patch(
      '/settings/registration.policy',
      { value: { enabled: 'false' } },
      400,
    );
    await patch(
      '/settings/registration.policy',
      { value: { enabled: false, extra: true } },
      400,
    );
    await patch(
      '/settings/registration.policy',
      { value: { enabled: false, ['__proto__']: true } },
      400,
    );
    await patch(
      '/settings/marketplace.branding',
      { value: { name: 'Only name' } },
      400,
    );

    const branding = {
      name: 'Demo marketplace',
      tagline: 'Synthetic verification',
    };
    const previous = await (await send('/settings/public', 200)).json();
    const guard = new MaintenanceGuard(
      new SettingsPolicyService(prisma as PrismaService),
    );
    try {
      const result = await patch('/settings/marketplace.branding', {
        value: branding,
      });
      const changed = await result.json();
      expect(changed).toMatchObject({
        value: branding,
        updatedAt: expect.any(String),
        editable: true,
      });
      const where = {
        action: 'ADMIN_SETTING_UPDATED',
        entityId: 'marketplace.branding',
      };
      const auditCount = await prisma.auditLog.count({ where });
      const duplicate = await patch('/settings/marketplace.branding', {
        value: { tagline: branding.tagline, name: branding.name },
      });
      expect(await duplicate.json()).toEqual(changed);
      expect(await prisma.auditLog.count({ where })).toBe(auditCount);
      await patch('/settings/registration.policy', {
        value: { enabled: false },
      });
      await patch('/settings/maintenance.mode', { value: { enabled: true } });
      await expect(guard.canActivate()).rejects.toMatchObject({ status: 503 });
      expect(await (await send('/settings/public', 200)).json()).toEqual({
        branding,
        registration: { enabled: false },
        maintenance: { enabled: true },
        currency: { code: 'EGP', symbol: 'EGP' },
      });
      await send('/admin/dashboard', 200, { cookie: adminCookie });
      const customer = await login('customer2');
      await send('/auth/me', 200, { cookie: customer });
      await send('/auth/forgot-password', 202, {
        method: 'POST',
        body: { email: 'missing-module-b@example.test' },
      });
      const username = `modb_${randomUUID().slice(0, 8)}`;
      const body = {
        username,
        email: `${username}@example.test`,
        password: syntheticPassword,
      };
      await send('/auth/register', 403, { method: 'POST', body });
      expect(await prisma.user.count({ where: { username } })).toBe(0);
      await patch('/settings/registration.policy', {
        value: { enabled: true },
      });
      const registration = await (
        await send('/auth/register', 201, { method: 'POST', body })
      ).json();
      createdIds.push(registration.id);
      expect(registration.role).toBe('CUSTOMER');
    } finally {
      await patch('/settings/marketplace.branding', {
        value: previous.branding,
      });
      await patch('/settings/registration.policy', {
        value: previous.registration,
      });
      await patch('/settings/maintenance.mode', {
        value: previous.maintenance,
      });
    }
    await expect(guard.canActivate()).resolves.toBe(true);
  });

  it('rolls back changes when PostgreSQL rejects the required audit event', async () => {
    const { passwordHash } = await prisma.user.findUniqueOrThrow({
      where: { id: adminId },
    });
    const account = await createUser(Role.CUSTOMER, passwordHash);
    const cookie = await login(account.username);
    const reset = await prisma.passwordResetToken.create({
      data: {
        userId: account.id,
        tokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const original = await prisma.siteSetting.findUniqueOrThrow({
      where: { key: 'marketplace.branding' },
    });
    await prisma.$executeRaw`
      CREATE FUNCTION module_b_test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.details->>'reason' = 'Module B simulated audit failure'
          OR NEW.details->'newValue'->>'name' = 'Module B simulated audit failure' THEN
          RAISE EXCEPTION 'Synthetic audit insertion failure';
        END IF;
        RETURN NEW;
      END $$
    `;
    try {
      await prisma.$executeRaw`
        CREATE TRIGGER module_b_test_reject_audit BEFORE INSERT ON "AuditLog"
        FOR EACH ROW EXECUTE FUNCTION module_b_test_reject_audit()
      `;
      await patch(
        `/users/${account.id}/ban`,
        { isBanned: true, reason: 'Module B simulated audit failure' },
        500,
      );
      expect(
        await prisma.user.findUnique({ where: { id: account.id } }),
      ).toMatchObject({ isBanned: false });
      expect(
        await prisma.passwordResetToken.findUnique({ where: { id: reset.id } }),
      ).toMatchObject({ usedAt: null });
      expect(
        await prisma.auditLog.count({ where: { entityId: account.id } }),
      ).toBe(0);
      await send('/auth/me', 200, { cookie });

      await patch(
        '/settings/marketplace.branding',
        {
          value: {
            name: 'Module B simulated audit failure',
            tagline: 'Verification',
          },
        },
        500,
      );
      expect(
        await prisma.siteSetting.findUnique({
          where: { key: 'marketplace.branding' },
        }),
      ).toEqual(original);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER IF EXISTS module_b_test_reject_audit ON "AuditLog"`;
      await prisma.$executeRaw`DROP FUNCTION module_b_test_reject_audit()`;
    }
  });
});
