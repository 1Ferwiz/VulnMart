import { PrismaClient, Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const origin = process.env.MODULE_C_TEST_ORIGIN;
const databaseUrl = process.env.MODULE_C_TEST_DATABASE_URL;
const live = origin && databaseUrl ? describe : describe.skip;
const password = 'VulnMartDemo123!';

interface RequestOptions {
  method?: string;
  body?: unknown;
  cookie?: string;
  requestOrigin?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json();
  return body as T;
}

live('Module C through Nginx and PostgreSQL', () => {
  jest.setTimeout(30_000);

  let prisma: PrismaClient;
  let admin: string;
  let seller: string;
  let otherSeller: string;
  let customer: string;
  let otherCustomer: string;
  let sellerId: string;
  let customerId: string;
  let otherCustomerId: string;
  let passwordHash: string;
  let fixtureCategory: string;
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const userIds: string[] = [];

  function request(
    path: string,
    {
      method = 'GET',
      cookie,
      body,
      requestOrigin = origin,
    }: RequestOptions = {},
  ) {
    return fetch(`${origin}/api/v1${path}`, {
      method,
      headers: {
        ...(requestOrigin && { Origin: requestOrigin }),
        ...(cookie && { Cookie: cookie }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function expectStatus(
    path: string,
    status: number,
    options?: RequestOptions,
  ) {
    const response = await request(path, options);
    if (response.status !== status) {
      throw new Error(
        `${options?.method ?? 'GET'} ${path}: expected ${status}, received ${response.status} ${await response.text()}`,
      );
    }
    return response;
  }

  async function login(identifier: string) {
    const response = await expectStatus('/auth/login', 200, {
      method: 'POST',
      body: { identifier, password },
    });
    return response.headers.getSetCookie()[0].split(';', 1)[0];
  }

  async function createUser(role: Role) {
    const username = 'modulec_' + randomUUID().slice(0, 8);
    const user = await prisma.user.create({
      data: { username, email: username + '@example.test', role, passwordHash },
    });
    userIds.push(user.id);
    return user;
  }

  async function product(
    cookie = seller,
    overrides: Record<string, unknown> = {},
  ) {
    const response = await expectStatus('/seller/products', 201, {
      method: 'POST',
      cookie,
      body: {
        name: 'Catalog ' + randomUUID(),
        description: 'Synthetic product',
        price: '12.30',
        stock: 3,
        categoryId: fixtureCategory,
        ...overrides,
      },
    });
    const created: { id: string; sellerId: string; price: string } =
      await readJson(response);
    productIds.push(created.id);
    return created;
  }

  async function category(name = 'Catalog category ' + randomUUID()) {
    const response = await expectStatus('/admin/categories', 201, {
      method: 'POST',
      cookie: admin,
      body: { name },
    });
    const created: { id: string; name: string } = await readJson(response);
    categoryIds.push(created.id);
    return created;
  }

  beforeAll(async () => {
    for (const url of [origin!, databaseUrl!]) {
      if (
        !['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)
      ) {
        throw new Error(
          'Use a dedicated loopback-only Module C Compose environment',
        );
      }
    }
    prisma = new PrismaClient({ datasourceUrl: databaseUrl });
    ({ passwordHash } = await prisma.user.findUniqueOrThrow({
      where: { username: 'admin' },
    }));
    fixtureCategory = (await prisma.category.findFirstOrThrow()).id;
    const firstSeller = await createUser(Role.SELLER);
    const secondSeller = await createUser(Role.SELLER);
    const firstCustomer = await createUser(Role.CUSTOMER);
    const secondCustomer = await createUser(Role.CUSTOMER);
    sellerId = firstSeller.id;
    customerId = firstCustomer.id;
    otherCustomerId = secondCustomer.id;
    [admin, seller, otherSeller, customer, otherCustomer] = await Promise.all([
      login('admin'),
      login(firstSeller.username),
      login(secondSeller.username),
      login(firstCustomer.username),
      login(secondCustomer.username),
    ]);
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      // Clean up only the IDs created for this isolated run.
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('validates category changes, serializes case-insensitive names and protects product references', async () => {
    const name = 'Concurrent Category ' + randomUUID();
    const body = { name };
    await expectStatus('/admin/categories', 401, { method: 'POST', body });
    await expectStatus('/admin/categories', 403, {
      method: 'POST',
      body,
      cookie: seller,
    });
    await expectStatus('/admin/categories', 403, {
      method: 'POST',
      body,
      cookie: customer,
    });
    await expectStatus('/admin/categories', 403, {
      method: 'POST',
      body,
      cookie: admin,
      requestOrigin: 'http://127.0.0.1:9',
    });
    const results = await Promise.all(
      [name, name.toUpperCase()].map((value) =>
        request('/admin/categories', {
          method: 'POST',
          cookie: admin,
          body: { name: value },
        }),
      ),
    );
    expect(results.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const created: { id: string } = await readJson(
      results.find((response) => response.status === 201)!,
    );
    categoryIds.push(created.id);
    const path = '/admin/categories/' + created.id;
    await expectStatus(path, 400, { method: 'PATCH', cookie: admin, body: {} });
    const renamed = name + ' renamed';
    const updated = await expectStatus(path, 200, {
      method: 'PATCH',
      cookie: admin,
      body: { name: renamed, description: 'Useful description' },
    });
    expect(await updated.json()).toMatchObject({
      name: renamed,
      productCount: 0,
    });
    await expectStatus(path, 200, {
      method: 'PATCH',
      cookie: admin,
      body: { name: renamed, description: 'Useful description' },
    });
    const audit = await expectStatus(
      '/admin/audit-logs?entityType=CATEGORY&entityId=' +
        created.id +
        '&action=ADMIN_CATEGORY_UPDATED',
      200,
      { cookie: admin },
    );
    expect(await audit.json()).toMatchObject({
      pagination: { total: 1 },
      data: [{ action: 'ADMIN_CATEGORY_UPDATED' }],
    });

    await product(seller, { categoryId: created.id, isActive: false });
    const publicCategory = await expectStatus('/categories/' + created.id, 200);
    expect(await publicCategory.json()).toMatchObject({ productCount: 0 });
    await expectStatus(path, 409, { method: 'DELETE', cookie: admin });

    const unused = await category();
    await expectStatus('/admin/categories/' + unused.id, 204, {
      method: 'DELETE',
      cookie: admin,
    });
    await expectStatus('/categories/' + unused.id, 404);
    await expectStatus('/categories', 200);
    await expectStatus('/categories/not-a-uuid', 400);
  });

  it('serializes product assignment against deletion of an unused category', async () => {
    const unused = await category();
    const [creation, deletion] = await Promise.all([
      request('/seller/products', {
        method: 'POST',
        cookie: seller,
        body: {
          name: 'Concurrent assignment',
          description: 'Fixture',
          price: '50.00',
          categoryId: unused.id,
        },
      }),
      request('/admin/categories/' + unused.id, {
        method: 'DELETE',
        cookie: admin,
      }),
    ]);
    if (creation.status === 201) {
      const created: { id: string } = await readJson(creation);
      productIds.push(created.id);
      expect(deletion.status).toBe(409);
      expect(
        await prisma.product.findUnique({ where: { id: created.id } }),
      ).toMatchObject({ categoryId: unused.id });
    } else {
      expect([creation.status, deletion.status]).toEqual([404, 204]);
    }
  });

  it('enforces seller ownership, validates writes and preserves product IDs through deactivation', async () => {
    const body = {
      name: 'Catalog test',
      description: 'Standalone fixture',
      price: '99.95',
      categoryId: fixtureCategory,
    };
    await expectStatus('/seller/products', 401);
    for (const cookie of [admin, customer]) {
      await expectStatus('/seller/products', 403, { cookie });
      await expectStatus('/seller/products', 403, {
        method: 'POST',
        cookie,
        body,
      });
    }
    for (const fields of [
      { sellerId: randomUUID() },
      { price: '0.00' },
      { price: '1e2' },
      { price: '10000000000.00' },
      { price: '2.321' },
      { price: 2 },
      { stock: '2' },
      { stock: 2147483648 },
      { isActive: 'false' },
      { categoryId: 'invalid' },
      { imageUrl: 'https://example.test/image.png' },
      { imageUrl: '/assets/../image.png' },
    ]) {
      await expectStatus('/seller/products', 400, {
        method: 'POST',
        cookie: seller,
        body: { ...body, ...fields },
      });
    }
    await expectStatus('/seller/products', 404, {
      method: 'POST',
      cookie: seller,
      body: { ...body, categoryId: randomUUID() },
    });
    const created = await product(seller, {
      imageUrl: '/assets/catalog/sample.png',
      price: '9999999999.99',
    });
    expect(created).toMatchObject({ price: '9999999999.99', sellerId });
    const privatePath = '/seller/products/' + created.id;
    const publicPath = '/products/' + created.id;
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      await expectStatus(privatePath, 404, {
        method,
        cookie: otherSeller,
        body: method === 'PATCH' ? { price: '3.00' } : undefined,
      });
    }
    await expectStatus(privatePath, 400, {
      method: 'PATCH',
      cookie: seller,
      body: {},
    });
    await expectStatus(privatePath, 400, {
      method: 'PATCH',
      cookie: seller,
      body: { name: null },
    });
    const updated = await expectStatus(privatePath, 200, {
      method: 'PATCH',
      cookie: seller,
      body: { stock: 0, imageUrl: null, price: '4.1' },
    });
    expect(await updated.json()).toMatchObject({
      id: created.id,
      stock: 0,
      price: '4.10',
      imageUrl: null,
    });
    await expectStatus(publicPath, 200);
    const deletion = await expectStatus(privatePath, 204, {
      method: 'DELETE',
      cookie: seller,
    });
    expect(await deletion.text()).toBe('');
    await expectStatus(privatePath, 204, { method: 'DELETE', cookie: seller });
    await expectStatus(publicPath, 404);
    expect(
      await prisma.product.findUnique({ where: { id: created.id } }),
    ).toMatchObject({ isActive: false });
    await expectStatus(privatePath, 200, { cookie: seller });
    const listings = await expectStatus(
      '/seller/products?status=INACTIVE&inStock=false&sortBy=stock',
      200,
      { cookie: seller },
    );
    expect(await listings.json()).toMatchObject({
      data: [expect.objectContaining({ id: created.id })],
    });
    await expectStatus(privatePath, 200, {
      method: 'PATCH',
      cookie: seller,
      body: { isActive: true },
    });
    await expectStatus(publicPath, 200);
  });

  it('filters and sorts visible products before pagination using full rating precision', async () => {
    const group = await category();
    const matching = 'Filter ' + randomUUID();
    const low = await product(seller, {
      categoryId: group.id,
      name: matching + ' 100%',
      price: '12.00',
    });
    const high = await product(seller, {
      categoryId: group.id,
      description: matching,
      price: '2.00',
    });
    const unrated = await product(seller, {
      categoryId: group.id,
      description: matching,
      price: '100.00',
      stock: 0,
    });
    await product(seller, {
      categoryId: group.id,
      description: matching,
      isActive: false,
    });
    await prisma.review.createMany({
      data: [
        { userId: customerId, productId: low.id, rating: 3, body: 'A review' },
        {
          userId: otherCustomerId,
          productId: low.id,
          rating: 4,
          body: 'Another review',
        },
        { userId: customerId, productId: high.id, rating: 4, body: 'A review' },
        {
          userId: otherCustomerId,
          productId: high.id,
          rating: 5,
          body: 'Another review',
        },
      ],
    });

    const listing =
      '/products?categoryId=' +
      group.id +
      '&search=' +
      encodeURIComponent(matching.toUpperCase());
    const page = await expectStatus(
      listing + '&sortBy=rating&sortOrder=asc&limit=1&page=2',
      200,
    );
    expect(await page.json()).toMatchObject({
      data: [{ id: high.id, averageRating: 4.5, reviewCount: 2 }],
      pagination: { total: 3, totalPages: 3 },
    });
    const sorted = await expectStatus(
      listing + '&sortBy=rating&sortOrder=desc',
      200,
    );
    const { data }: { data: { id: string }[] } = await readJson(sorted);
    expect(data.map(({ id }) => id)).toEqual([high.id, low.id, unrated.id]);
    const range = await expectStatus(
      listing +
        '&sellerId=' +
        sellerId +
        '&minPrice=2&maxPrice=12&minRating=3.51&inStock=true&sortBy=price',
      200,
    );
    expect(await range.json()).toMatchObject({
      data: [{ id: high.id }],
      pagination: { total: 1 },
    });
    const numeric = await expectStatus(
      listing + '&sortBy=price&sortOrder=asc',
      200,
    );
    const ordered: { data: { id: string }[] } = await readJson(numeric);
    expect(ordered.data.map(({ id }) => id)).toEqual([
      high.id,
      low.id,
      unrated.id,
    ]);
    const empty = await expectStatus('/products?sellerId=' + randomUUID(), 200);
    expect(await empty.json()).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
    const literal = await expectStatus(listing + '%20100%25', 200);
    expect(await literal.json()).toMatchObject({
      data: [{ id: low.id }],
      pagination: { total: 1 },
    });
    const detail = await expectStatus('/products/' + unrated.id, 200);
    expect(await detail.json()).toMatchObject({
      averageRating: null,
      reviewCount: 0,
      stock: 0,
      seller: { id: sellerId },
    });
    for (const query of [
      'minPrice=3&maxPrice=2',
      // [VULN:E1] categoryId no longer requires a UUID (v1-vulnerable), so a
      // non-UUID value is accepted instead of rejected with 400. Phase 3 restores
      // `@IsUUID()` and this case returns to the 400 list.
      'inStock=True',
      'minRating=5.1',
      'sortBy=sellerId',
      'unexpected=1',
    ]) {
      await expectStatus('/products?' + query, 400);
    }
    const count = await expectStatus('/categories/' + group.id, 200);
    expect(await count.json()).toMatchObject({ productCount: 3 });

    const distinct = await createUser(Role.CUSTOMER);
    const name = 'Precise ' + randomUUID();
    const precise = await product(seller, { name });
    await prisma.review.createMany({
      data: [customerId, otherCustomerId, distinct.id].map((userId, index) => ({
        userId,
        productId: precise.id,
        rating: index === 0 ? 5 : 4,
        body: 'Precision fixture',
      })),
    });
    const search =
      '/products?search=' + encodeURIComponent(name) + '&minRating=';
    const below = await expectStatus(search + '4.33333333333333331', 200);
    const above = await expectStatus(search + '4.33333333333333334', 200);
    expect(await below.json()).toMatchObject({
      data: [{ id: precise.id, averageRating: 4.33 }],
    });
    expect(await above.json()).toMatchObject({
      data: [],
      pagination: { total: 0 },
    });
  });

  it('hides listings and revokes seller access as account eligibility changes', async () => {
    for (const state of ['banned', 'deleted', 'demoted']) {
      const user = await createUser(Role.SELLER);
      const cookie = await login(user.username);
      const listing = await product(cookie);
      const path = '/admin/users/' + user.id;
      if (state === 'banned') {
        await expectStatus(path + '/ban', 200, {
          method: 'PATCH',
          cookie: admin,
          body: { isBanned: true },
        });
      } else if (state === 'deleted') {
        await expectStatus('/auth/me', 204, {
          method: 'DELETE',
          cookie,
          body: { currentPassword: password },
        });
      } else {
        await expectStatus(path + '/role', 200, {
          method: 'PATCH',
          cookie: admin,
          body: { role: 'CUSTOMER' },
        });
        const existing = await expectStatus(
          '/admin/audit-logs?action=ADMIN_USER_ROLE_CHANGED&entityType=USER&entityId=' +
            user.id +
            '&limit=1',
          200,
          { cookie: admin },
        );
        expect(await existing.json()).toMatchObject({
          data: [{ action: 'ADMIN_USER_ROLE_CHANGED' }],
          pagination: { total: 1, limit: 1 },
        });
      }
      await expectStatus('/products/' + listing.id, 404);
      await expectStatus('/products/' + listing.id + '/reviews', 404);
      await expectStatus('/seller/products/' + listing.id, 401, { cookie });
      expect(
        await prisma.product.findUnique({ where: { id: listing.id } }),
      ).toMatchObject({ isActive: true });
    }
  });

  it('enforces review ownership, duplicate protection, author privacy and moderation', async () => {
    const listing = await product(seller, { stock: 0 });
    const path = '/products/' + listing.id + '/reviews';
    const initial = await expectStatus(path, 200);
    expect(await initial.json()).toMatchObject({
      summary: {
        averageRating: null,
        reviewCount: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    });

    const write = {
      method: 'POST',
      body: { rating: 5, body: 'Helpful product' },
    };
    for (const cookie of [admin, seller])
      await expectStatus(path, 403, { ...write, cookie });
    await expectStatus(path, 401, write);
    await expectStatus(path, 400, {
      method: 'POST',
      cookie: customer,
      body: { rating: 4.5, body: 'Invalid' },
    });
    await expectStatus(path, 400, {
      method: 'POST',
      cookie: customer,
      body: { rating: 5, body: '   ' },
    });
    const duplicate = await Promise.all([
      request(path, { ...write, cookie: customer }),
      request(path, { ...write, cookie: customer }),
    ]);
    expect(duplicate.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    const created: { id: string } = await readJson(
      duplicate.find((response) => response.status === 201)!,
    );
    await expectStatus(path + '/me', 404, {
      method: 'PATCH',
      cookie: otherCustomer,
      body: { rating: 1 },
    });
    await expectStatus(path + '/me', 404, {
      method: 'DELETE',
      cookie: otherCustomer,
    });
    await expectStatus(path + '/me', 400, {
      method: 'PATCH',
      cookie: customer,
      body: {},
    });
    await expectStatus(path + '/me', 200, {
      method: 'PATCH',
      cookie: customer,
      body: { rating: 4 },
    });

    const removed = await createUser(Role.CUSTOMER);
    const removedCookie = await login(removed.username);
    const moderation = await expectStatus(path, 201, {
      ...write,
      cookie: removedCookie,
    });
    const removal: { id: string } = await readJson(moderation);
    await expectStatus('/auth/me', 204, {
      method: 'DELETE',
      cookie: removedCookie,
      body: { currentPassword: password },
    });
    const reviews = await expectStatus(path + '?rating=5&limit=1', 200);
    expect(await reviews.json()).toMatchObject({
      data: [
        { id: removal.id, author: { id: null, username: 'Deleted account' } },
      ],
      pagination: { total: 1 },
      summary: { averageRating: 4.5, reviewCount: 2 },
    });
    await expectStatus('/seller/products/' + listing.id, 204, {
      method: 'DELETE',
      cookie: seller,
    });
    await expectStatus(path, 404);
    await expectStatus(path + '/me', 404, {
      method: 'PATCH',
      cookie: customer,
      body: { rating: 1 },
    });
    await expectStatus(path + '/me', 204, {
      method: 'DELETE',
      cookie: customer,
    });
    expect(
      await prisma.review.findUnique({ where: { id: created.id } }),
    ).toBeNull();
    await expectStatus('/admin/reviews/' + removal.id, 403, {
      method: 'DELETE',
      cookie: seller,
    });
    await expectStatus('/admin/reviews/' + removal.id, 204, {
      method: 'DELETE',
      cookie: admin,
    });
    const audit = await expectStatus(
      '/admin/audit-logs?action=ADMIN_REVIEW_DELETED&entityType=REVIEW&entityId=' +
        removal.id,
      200,
      { cookie: admin },
    );
    expect(await audit.json()).toMatchObject({
      data: [
        {
          details: { productId: listing.id, authorId: removed.id, rating: 5 },
          actor: { username: 'admin' },
        },
      ],
      pagination: { total: 1 },
    });
    await expectStatus('/admin/audit-logs?action=ADMIN_REVIEW_DELETED', 401);
  });

  it('blocks the designated routes during maintenance and preserves administrative access', async () => {
    const listing = await product();
    const reviewPath = '/products/' + listing.id + '/reviews';
    const review = await expectStatus(reviewPath, 201, {
      method: 'POST',
      cookie: customer,
      body: { rating: 2, body: 'Maintenance fixture' },
    });
    const { id }: { id: string } = await readJson(review);
    const settings = '/admin/settings/maintenance.mode';
    const state = await expectStatus(settings, 200, { cookie: admin });
    const previous: { value: { enabled: boolean } } = await readJson(state);
    try {
      await expectStatus(settings, 200, {
        method: 'PATCH',
        cookie: admin,
        body: { value: { enabled: true } },
      });
      for (const route of [
        '/products',
        '/products/' + listing.id,
        '/categories',
        '/categories/' + fixtureCategory,
        reviewPath,
      ]) {
        await expectStatus(route, 503);
      }
      for (const [method, route] of [
        ['GET', '/seller/products'],
        ['GET', '/seller/products/' + listing.id],
        ['POST', '/seller/products'],
        ['PATCH', '/seller/products/' + listing.id],
        ['DELETE', '/seller/products/' + listing.id],
      ])
        await expectStatus(route, 503, { method, cookie: seller });
      for (const [method, route] of [
        ['POST', reviewPath],
        ['PATCH', reviewPath + '/me'],
        ['DELETE', reviewPath + '/me'],
      ]) {
        await expectStatus(route, 503, { method, cookie: customer });
      }
      await expectStatus('/seller/products', 401);
      await expectStatus('/seller/products', 403, { cookie: customer });
      const available = await category();
      await expectStatus('/admin/categories/' + available.id, 200, {
        method: 'PATCH',
        cookie: admin,
        body: { description: 'Available during maintenance' },
      });
      await expectStatus('/admin/categories/' + available.id, 204, {
        method: 'DELETE',
        cookie: admin,
      });
      await expectStatus('/admin/reviews/' + id, 204, {
        method: 'DELETE',
        cookie: admin,
      });
      await expectStatus('/admin/dashboard', 200, { cookie: admin });
      await expectStatus('/auth/me', 200, { cookie: customer });
      const publicSettings = await expectStatus('/settings/public', 200);
      expect(await publicSettings.json()).toMatchObject({
        maintenance: { enabled: true },
      });
    } finally {
      await expectStatus(settings, 200, {
        method: 'PATCH',
        cookie: admin,
        body: { value: previous.value },
      });
    }
    await expectStatus('/products', previous.value.enabled ? 503 : 200);
  });

  it('rolls back moderation and category writes when the required audit insert fails', async () => {
    const listing = await product();
    const review = await prisma.review.create({
      data: {
        productId: listing.id,
        userId: customerId,
        rating: 2,
        body: 'Rollback fixture',
      },
    });
    const unused = await category();
    const before = await prisma.category.findUniqueOrThrow({
      where: { id: unused.id },
    });

    await prisma.$executeRaw`
      CREATE FUNCTION module_c_test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.action IN ('ADMIN_REVIEW_DELETED', 'ADMIN_CATEGORY_UPDATED') THEN
          RAISE EXCEPTION 'Synthetic Module C audit failure';
        END IF;
        RETURN NEW;
      END $$
    `;
    try {
      await prisma.$executeRaw`
        CREATE TRIGGER module_c_test_reject_audit BEFORE INSERT ON "AuditLog"
        FOR EACH ROW EXECUTE FUNCTION module_c_test_reject_audit()
      `;
      await expectStatus('/admin/reviews/' + review.id, 500, {
        method: 'DELETE',
        cookie: admin,
      });
      await expectStatus('/admin/categories/' + unused.id, 500, {
        method: 'PATCH',
        cookie: admin,
        body: { name: unused.name + ' rollback' },
      });
      expect(
        await prisma.review.findUnique({ where: { id: review.id } }),
      ).toEqual(review);
      expect(
        await prisma.category.findUnique({ where: { id: unused.id } }),
      ).toEqual(before);
      expect(
        await prisma.auditLog.count({ where: { entityId: review.id } }),
      ).toBe(0);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER IF EXISTS module_c_test_reject_audit ON "AuditLog"`;
      await prisma.$executeRaw`DROP FUNCTION module_c_test_reject_audit()`;
    }
  });
});
