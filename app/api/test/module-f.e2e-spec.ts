import type { OpenAPIObject } from '@nestjs/swagger';

const origin = process.env.MODULE_F_TEST_ORIGIN;
const live = origin ? describe : describe.skip;
const legacy = '/api/v0/admin/users';
const current = '/api/v1/admin/users';
const docsJson = '/api/docs-json';

const expectedRoutes = {
  GET: [
    '/api',
    '/api/v1/auth/me',
    '/api/v1/auth/me/avatar',
    '/api/v1/admin/dashboard',
    '/api/v1/admin/users',
    '/api/v1/admin/users/{id}',
    '/api/v1/admin/audit-logs',
    '/api/v1/admin/settings',
    '/api/v1/admin/settings/{key}',
    '/api/v1/settings/public',
    '/api/v1/categories',
    '/api/v1/categories/{id}',
    '/api/v1/products',
    '/api/v1/products/{id}',
    '/api/v1/products/{id}/reviews',
    '/api/v1/seller/products',
    '/api/v1/seller/products/{id}',
    '/api/v1/cart',
    '/api/v1/orders',
    '/api/v1/orders/{id}',
    '/api/v1/orders/{id}/invoice',
    '/api/v1/wallet',
    '/api/v1/files',
    '/api/v1/files/{id}',
    '/api/v1/files/export',
    legacy,
  ],
  POST: [
    '/api/v1/auth/register',
    '/api/v1/auth/login',
    '/api/v1/auth/logout',
    '/api/v1/auth/logout-all',
    '/api/v1/auth/change-password',
    '/api/v1/auth/forgot-password',
    '/api/v1/auth/reset-password',
    '/api/v1/admin/categories',
    '/api/v1/seller/products',
    '/api/v1/products/{id}/reviews',
    '/api/v1/checkout',
    '/api/v1/wallet/transfer',
    '/api/v1/files',
    '/api/v1/files/import',
    '/api/v1/files/fetch',
  ],
  PUT: ['/api/v1/auth/me/avatar', '/api/v1/cart/items/{productId}'],
  PATCH: [
    '/api/v1/auth/me',
    '/api/v1/admin/users/{id}/role',
    '/api/v1/admin/users/{id}/ban',
    '/api/v1/admin/settings/{key}',
    '/api/v1/admin/categories/{id}',
    '/api/v1/seller/products/{id}',
    '/api/v1/products/{id}/reviews/me',
    '/api/v1/admin/orders/{id}/status',
  ],
  DELETE: [
    '/api/v1/auth/me',
    '/api/v1/admin/categories/{id}',
    '/api/v1/seller/products/{id}',
    '/api/v1/products/{id}/reviews/me',
    '/api/v1/admin/reviews/{id}',
    '/api/v1/cart/items/{productId}',
    '/api/v1/files/{id}',
  ],
};

live('Module F through Nginx and PostgreSQL', () => {
  let admin: string;

  async function request(path: string, status: number, options?: RequestInit) {
    const response = await fetch(origin + path, options);
    if (response.status !== status) {
      throw new Error(
        `${options?.method ?? 'GET'} ${path}: expected ${status}, got ${response.status}`,
      );
    }
    return response;
  }

  async function login(identifier: string) {
    const response = await request('/api/v1/auth/login', 200, {
      method: 'POST',
      headers: { Origin: origin!, 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password: 'VulnMartDemo123!' }),
    });
    return response.headers.getSetCookie()[0].split(';', 1)[0];
  }

  async function openApi() {
    const response = await request(docsJson, 200);
    expect(response.headers.get('content-type')).toMatch(
      /^application\/json\b/,
    );
    return (await response.json()) as OpenAPIObject;
  }

  beforeAll(async () => {
    const url = new URL(origin!);
    if (
      url.origin !== origin ||
      url.protocol !== 'http:' ||
      url.hostname !== '127.0.0.1' ||
      !url.port ||
      url.port === '3000'
    ) {
      throw new Error('Module F requires an isolated loopback Compose origin');
    }
    admin = await login('admin');
  });

  it('serves Swagger UI and its bundled assets through Nginx', async () => {
    const response = await request('/api/docs', 200);
    expect(response.headers.get('content-type')).toMatch(/^text\/html\b/);
    expect(await response.text()).toContain('swagger-ui-bundle.js');
    const assets = [
      ['/api/docs/swagger-ui-bundle.js', /javascript/],
      ['/api/docs/swagger-ui-init.js', /javascript/],
      ['/api/docs/swagger-ui.css', /text\/css/],
    ] as const;
    for (const [path, contentType] of assets) {
      const asset = await request(path, 200);
      expect(asset.headers.get('content-type')).toMatch(contentType);
    }
  });

  it('serves an OpenAPI document with the complete current operation inventory', async () => {
    const spec = await openApi();
    expect(spec.openapi).toMatch(/^3\.0\./);
    expect(spec.servers).toEqual([{ url: '/' }]);
    expect(spec.info.title).toBe('VulnMart API');
    const methods = new Set(
      Object.keys(expectedRoutes).map((method) => method.toLowerCase()),
    );
    const actual = Object.entries(spec.paths).flatMap(([path, item]) =>
      Object.keys(item)
        .filter((key) => methods.has(key))
        .map((key) => `${key.toUpperCase()} ${path}`),
    );
    const expected = Object.entries(expectedRoutes).flatMap(([method, paths]) =>
      paths.map((path) => `${method} ${path}`),
    );
    expect(actual).toHaveLength(58);
    expect(actual.sort()).toEqual(expected.sort());
    for (const [, schemaName] of JSON.stringify(spec).matchAll(
      /"\$ref":"#\/components\/schemas\/([^"]+)"/g,
    )) {
      expect(spec.components?.schemas).toHaveProperty(schemaName);
    }
  });

  it('describes session, request, binary, pagination, and error contracts', async () => {
    const spec = await openApi();
    expect(spec.components?.securitySchemes?.session).toEqual({
      type: 'apiKey',
      in: 'cookie',
      name: 'vm_session',
    });
    expect(spec.components?.schemas?.LoginDto).toMatchObject({
      required: expect.arrayContaining(['identifier', 'password']) as unknown,
    });
    expect(spec.paths['/api/v1/auth/login'].post).toMatchObject({
      'x-origin-required': true,
      requestBody: {
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/LoginDto' },
          },
        },
      },
      responses: { '200': { headers: { 'Set-Cookie': {} } }, '401': {} },
    });
    expect(spec.paths[legacy].get).toMatchObject({
      deprecated: true,
      security: [{ session: [] }],
      'x-required-roles': ['ADMIN'],
      parameters: expect.arrayContaining([
        expect.objectContaining({
          name: 'limit',
          in: 'query',
          required: false,
        }),
        expect.objectContaining({
          name: 'sortOrder',
          in: 'query',
          required: false,
        }),
      ]) as unknown,
      responses: {
        '200': { headers: { Deprecation: {}, Link: {} } },
        '400': {},
        '401': {},
        '403': {},
      },
    });
    expect(spec.paths['/api/v1/files'].post).toMatchObject({
      requestBody: {
        content: {
          'multipart/form-data': {
            schema: {
              required: ['file'],
              properties: {
                file: { type: 'string', format: 'binary' },
                isPublic: { type: 'string', enum: ['true', 'false'] },
              },
            },
          },
        },
      },
      responses: { '201': {}, '413': {}, '415': {}, '503': {} },
    });
    expect(spec.paths['/api/v1/files/{id}'].get).toMatchObject({
      security: [{}, { session: [] }],
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      responses: {
        '200': {
          content: {
            'application/pdf': { schema: { type: 'string', format: 'binary' } },
          },
        },
      },
    });
    for (const path of [
      '/api/v1/files/export',
      '/api/v1/orders/{id}/invoice',
    ]) {
      expect(spec.paths[path].get?.responses['200']).toMatchObject({
        content: {
          'text/csv': { schema: { type: 'string', format: 'binary' } },
        },
        headers: { 'Content-Disposition': {} },
      });
    }
    expect(
      spec.paths['/api/v1/files/{id}'].delete?.responses['204'],
    ).not.toHaveProperty('content');
  });

  it('returns the same safe administrator response as v1 and signals deprecation', async () => {
    const query =
      '?page=1&limit=1&role=CUSTOMER&status=ACTIVE&sortBy=username&sortOrder=asc';
    const options = { headers: { Cookie: admin } };
    const response = await request(legacy + query, 200, options);
    const v1 = await request(current + query, 200, options);
    expect(response.headers.get('deprecation')).toMatch(/^@\d+$/);
    expect(response.headers.get('link')).toBe(
      '</api/v1/admin/users>; rel="successor-version"',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(v1.headers.has('deprecation')).toBe(false);
    const body = (await response.json()) as {
      data: Record<string, unknown>[];
      pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
      };
    };
    expect(body).toEqual(await v1.json());
    expect(body.pagination).toMatchObject({
      page: 1,
      limit: 1,
      total: 5,
      totalPages: 5,
    });
    expect(body.data).toHaveLength(1);
    expect(Object.keys(body.data[0]).sort()).toEqual([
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
  });

  it('exposes the v0 user list to any caller (v1-vulnerable)', async () => {
    // [VULN:E31] The legacy v0 controller has no authentication or authorization guards,
    // so anonymous callers, invalid sessions and non-admin accounts all receive the full
    // user list (200) instead of 401/403. Phase 3 restores
    // `@UseGuards(SessionAuthGuard, RolesGuard)` + `@Roles([ADMIN])` and these become
    // 401/401/403 again.
    await request(legacy, 200);
    await request(legacy, 200, { headers: { Cookie: 'vm_session=invalid' } });
    for (const roleFixture of ['seller1', 'customer1']) {
      const cookie = await login(roleFixture);
      await request(legacy, 200, { headers: { Cookie: cookie } });
    }
  });

  it('validates existing queries and remains available during marketplace maintenance', async () => {
    const headers = { Cookie: admin };
    await request(legacy + '?limit=0', 400, { headers });
    await request(legacy + '?extra=value', 400, { headers });
    const setting = '/api/v1/admin/settings/maintenance.mode';
    const response = await request(setting, 200, { headers });
    const original = (await response.json()) as { value: { enabled: boolean } };
    const update = (value: { enabled: boolean }) =>
      request(setting, 200, {
        method: 'PATCH',
        headers: {
          ...headers,
          Origin: origin!,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ value }),
      });
    try {
      await update({ enabled: true });
      await request('/api/v1/products', 503);
      await request(legacy, 200, { headers });
    } finally {
      await update(original.value);
    }
  });
});
