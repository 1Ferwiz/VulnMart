import {
  CouponDiscountType,
  OrderStatus,
  PrismaClient,
  Role,
  WalletTransactionType,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';

const origin = process.env.MODULE_D_TEST_ORIGIN;
const databaseUrl = process.env.MODULE_D_TEST_DATABASE_URL;
const live = origin && databaseUrl ? describe : describe.skip;
const password = 'VulnMartDemo123!';

interface RequestOptions {
  method?: string;
  cookie?: string;
  body?: unknown;
  requestOrigin?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const body: unknown = await response.json();
  return body as T;
}

live('Module D through Nginx and PostgreSQL', () => {
  jest.setTimeout(30_000);
  let db: PrismaClient;
  let passwordHash: string;
  let sellerId: string;
  let categoryId: string;
  let adminCookie: string;
  let sellerCookie: string;
  const users: string[] = [];
  const wallets: string[] = [];
  const products: string[] = [];
  const coupons: string[] = [];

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
        ...(cookie && { Cookie: cookie }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(requestOrigin && { Origin: requestOrigin }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async function send(path: string, status: number, options?: RequestOptions) {
    const response = await request(path, options);
    if (response.status !== status) {
      throw new Error(
        `${options?.method ?? 'GET'} ${path}: expected ${status}, got ${response.status} ${await response.text()}`,
      );
    }
    return response;
  }

  async function login(identifier: string) {
    const response = await send('/auth/login', 200, {
      method: 'POST',
      body: { identifier, password },
    });
    return response.headers.getSetCookie()[0].split(';', 1)[0];
  }

  async function buyer(balance = '0.00', role: Role = Role.CUSTOMER) {
    const username =
      'module_d_' + randomUUID().slice(0, 10).replaceAll('-', '');
    const user = await db.user.create({
      data: {
        username,
        email: username + '@example.test',
        passwordHash,
        role,
        cart: { create: {} },
        wallet: { create: { balance } },
      },
      include: { wallet: true, cart: true },
    });
    users.push(user.id);
    wallets.push(user.wallet!.id);
    const cookie = await login(username);
    return {
      id: user.id,
      username,
      walletId: user.wallet!.id,
      cartId: user.cart!.id,
      cookie,
    };
  }

  async function product(
    price = '10.00',
    stock = 5,
    name = 'Module D ' + randomUUID(),
  ) {
    const item = await db.product.create({
      data: {
        name,
        description: 'Synthetic transaction fixture',
        price,
        stock,
        sellerId,
        categoryId,
      },
    });
    products.push(item.id);
    return item;
  }

  async function coupon(
    discountType: CouponDiscountType,
    discountValue: string,
    maxUses?: number,
    expiresAt?: Date,
  ) {
    const item = await db.coupon.create({
      data: {
        code: 'D_' + randomUUID().slice(0, 8).toUpperCase(),
        discountType,
        discountValue,
        maxUses,
        expiresAt,
      },
    });
    coupons.push(item.id);
    return item;
  }

  function put(
    cookie: string,
    productId: string,
    quantity: number,
    status = 200,
  ) {
    return send('/cart/items/' + productId, status, {
      method: 'PUT',
      cookie,
      body: { quantity },
    });
  }

  function checkout(cookie: string, status: number, couponCode?: string) {
    return send('/checkout', status, {
      method: 'POST',
      cookie,
      body: couponCode === undefined ? {} : { couponCode },
    });
  }

  function transfer(
    cookie: string,
    recipientUsername: string,
    amount: string,
    status: number,
  ) {
    return send('/wallet/transfer', status, {
      method: 'POST',
      cookie,
      body: { recipientUsername, amount },
    });
  }

  async function balance(id: string) {
    return (
      await db.wallet.findUniqueOrThrow({ where: { id } })
    ).balance.toFixed(2);
  }

  beforeAll(async () => {
    for (const endpoint of [origin!, databaseUrl!]) {
      if (
        !['127.0.0.1', 'localhost', '[::1]'].includes(
          new URL(endpoint).hostname,
        )
      ) {
        throw new Error('Use a dedicated loopback-only Module D test stack');
      }
    }
    db = new PrismaClient({ datasourceUrl: databaseUrl });
    ({ passwordHash } = await db.user.findUniqueOrThrow({
      where: { username: 'admin' },
    }));
    ({ id: sellerId } = await db.user.findUniqueOrThrow({
      where: { username: 'seller1' },
    }));
    ({ id: categoryId } = await db.category.findFirstOrThrow());
    [adminCookie, sellerCookie] = await Promise.all([
      login('admin'),
      login('seller1'),
    ]);
  });

  afterAll(async () => {
    if (!db) return;
    try {
      const where = { userId: { in: users } };
      await db.$transaction([
        db.couponRedemption.deleteMany({ where }),
        db.order.deleteMany({ where }),
        db.walletTransaction.deleteMany({
          where: { walletId: { in: wallets } },
        }),
        db.user.deleteMany({ where: { id: { in: users } } }),
        db.product.deleteMany({ where: { id: { in: products } } }),
        db.coupon.deleteMany({ where: { id: { in: coupons } } }),
      ]);
    } finally {
      await db.$disconnect();
    }
  });

  it('manages only the session cart and validates absolute quantities and product eligibility', async () => {
    const [customer, other, listing] = await Promise.all([
      buyer(),
      buyer(),
      product('12.34', 4),
    ]);
    await send('/cart', 401);
    await send('/cart', 403, { cookie: sellerCookie });
    expect(
      await (await send('/cart', 200, { cookie: customer.cookie })).json(),
    ).toEqual({ id: customer.cartId, items: [], subtotal: '0.00' });
    const itemPath = '/cart/items/' + listing.id;
    for (const body of [
      { quantity: '1' },
      { quantity: 0 },
      { quantity: 1, cartId: other.cartId },
      { quantity: 1, constructor: 'extra' },
    ]) {
      await send(itemPath, 400, {
        method: 'PUT',
        cookie: customer.cookie,
        body,
      });
    }
    await put(customer.cookie, randomUUID(), 1, 404);
    await put(customer.cookie, listing.id, 5, 409);
    await put(customer.cookie, listing.id, 2);
    const result = await put(customer.cookie, listing.id, 3);
    expect(await result.json()).toMatchObject({
      id: customer.cartId,
      subtotal: '37.02',
      items: [
        {
          productId: listing.id,
          quantity: 3,
          unitPrice: '12.34',
          stock: 4,
          available: true,
          lineSubtotal: '37.02',
        },
      ],
    });
    expect(
      await (await send('/cart', 200, { cookie: other.cookie })).json(),
    ).toMatchObject({ items: [] });
    expect(
      await db.cartItem.count({ where: { cartId: customer.cartId } }),
    ).toBe(1);
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: listing.id } })).stock,
    ).toBe(4);
    await db.product.update({
      where: { id: listing.id },
      data: { price: '13.20', isActive: false },
    });
    expect(
      await (await send('/cart', 200, { cookie: customer.cookie })).json(),
    ).toMatchObject({
      subtotal: '39.60',
      items: [{ available: false, unitPrice: '13.20' }],
    });
    await put(customer.cookie, listing.id, 1, 409);
    expect(
      await (
        await send(itemPath, 204, { method: 'DELETE', cookie: customer.cookie })
      ).text(),
    ).toBe('');
    await send(itemPath, 204, { method: 'DELETE', cookie: customer.cookie });
  });

  it('checks out at current prices and commits the paid order, stock, debit and cart clearing', async () => {
    const [customer, listing] = await Promise.all([
      buyer('100.00'),
      product('10.99'),
    ]);
    await put(customer.cookie, listing.id, 2);
    await db.product.update({
      where: { id: listing.id },
      data: { price: '11.23' },
    });
    const result = await checkout(customer.cookie, 201);
    const order = await readJson<{ id: string; paidAt: string }>(
      result.clone(),
    );
    expect(typeof order.paidAt).toBe('string');
    expect(await result.json()).toMatchObject({
      status: 'PAID',
      subtotal: '22.46',
      discountTotal: '0.00',
      total: '22.46',
      currency: 'EGP',
      coupon: null,
      items: [
        {
          productId: listing.id,
          productName: listing.name,
          quantity: 2,
          unitPrice: '11.23',
          lineTotal: '22.46',
        },
      ],
    });
    expect(await balance(customer.walletId)).toBe('77.54');
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: listing.id } })).stock,
    ).toBe(3);
    expect(
      await db.cartItem.count({ where: { cartId: customer.cartId } }),
    ).toBe(0);
    const payment = await db.walletTransaction.findFirstOrThrow({
      where: { referenceId: order.id },
    });
    expect([payment.type, payment.walletId, payment.amount.toFixed(2)]).toEqual(
      ['DEBIT', customer.walletId, '22.46'],
    );
    await db.product.update({
      where: { id: listing.id },
      data: { name: 'Updated name', price: '19.00' },
    });
    expect(
      await (
        await send('/orders/' + order.id, 200, { cookie: customer.cookie })
      ).json(),
    ).toMatchObject({
      items: [{ productName: listing.name, unitPrice: '11.23' }],
    });
  });

  it('validates checkout and rolls back every write when cart clearing fails', async () => {
    const [customer, item] = await Promise.all([
      buyer('40.00'),
      product('20.00', 4),
    ]);
    const reduction = await coupon(CouponDiscountType.FIXED_AMOUNT, '3.00', 1);
    await checkout(customer.cookie, 409);
    for (const body of [
      [],
      { total: '0.00' },
      { couponCode: null },
      { couponCode: 'invalid code' },
    ]) {
      await send('/checkout', 400, {
        method: 'POST',
        cookie: customer.cookie,
        body,
      });
    }
    await put(customer.cookie, item.id, 2);
    await db.product.update({ where: { id: item.id }, data: { stock: 1 } });
    await checkout(customer.cookie, 409, reduction.code);
    await db.product.update({
      where: { id: item.id },
      data: { stock: 4, price: '30.00' },
    });
    await checkout(customer.cookie, 409, reduction.code);
    await db.product.update({
      where: { id: item.id },
      data: { price: '9999999999.99' },
    });
    await checkout(customer.cookie, 409, reduction.code);
    await db.product.update({
      where: { id: item.id },
      data: { price: '20.00' },
    });

    await db.$executeRaw`
      CREATE FUNCTION module_d_test_reject_cart_clear() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD.quantity = 2 THEN RAISE EXCEPTION 'Synthetic checkout rollback'; END IF;
        RETURN OLD;
      END $$
    `;
    try {
      await db.$executeRaw`
        CREATE TRIGGER module_d_test_reject_cart_clear AFTER DELETE ON "CartItem"
        FOR EACH ROW EXECUTE FUNCTION module_d_test_reject_cart_clear()
      `;
      await checkout(customer.cookie, 500, reduction.code);
      expect(await db.order.count({ where: { userId: customer.id } })).toBe(0);
      expect(
        await db.couponRedemption.count({ where: { couponId: reduction.id } }),
      ).toBe(0);
      expect(
        await db.walletTransaction.count({
          where: { walletId: customer.walletId },
        }),
      ).toBe(0);
      expect(await balance(customer.walletId)).toBe('40.00');
      expect(
        await db.cartItem.count({ where: { cartId: customer.cartId } }),
      ).toBe(1);
      expect(
        (await db.product.findUniqueOrThrow({ where: { id: item.id } })).stock,
      ).toBe(4);
      expect(
        (await db.coupon.findUniqueOrThrow({ where: { id: reduction.id } }))
          .usedCount,
      ).toBe(0);
    } finally {
      await db.$executeRaw`DROP TRIGGER IF EXISTS module_d_test_reject_cart_clear ON "CartItem"`;
      await db.$executeRaw`DROP FUNCTION module_d_test_reject_cart_clear()`;
    }
  });

  it('validates coupons, supports half-up discounts and permits zero-total orders without zero debits', async () => {
    const [customer, item] = await Promise.all([
      buyer('2.00'),
      product('0.05', 5),
    ]);
    const percentage = await coupon(CouponDiscountType.PERCENTAGE, '10', 2);
    const fixed = await coupon(CouponDiscountType.FIXED_AMOUNT, '1.00', 1);
    const expired = await coupon(
      CouponDiscountType.FIXED_AMOUNT,
      '1.00',
      1,
      new Date(0),
    );
    const inactive = await coupon(CouponDiscountType.FIXED_AMOUNT, '1.00', 1);
    await db.coupon.update({
      where: { id: inactive.id },
      data: { isActive: false },
    });

    await put(customer.cookie, item.id, 1);
    for (const code of [expired.code, inactive.code, 'DOES_NOT_EXIST'])
      await checkout(customer.cookie, 409, code);
    expect(
      await (
        await checkout(customer.cookie, 201, percentage.code.toLowerCase())
      ).json(),
    ).toMatchObject({
      subtotal: '0.05',
      discountTotal: '0.01',
      total: '0.04',
      coupon: { code: percentage.code },
    });
    await put(customer.cookie, item.id, 1);
    await checkout(customer.cookie, 201, percentage.code);
    expect(
      await db.couponRedemption.count({
        where: { couponId: percentage.id, userId: customer.id },
      }),
    ).toBe(2);
    await put(customer.cookie, item.id, 1);
    await checkout(customer.cookie, 409, percentage.code);
    const paid = await checkout(customer.cookie, 201, fixed.code);
    const zero = await readJson<{ id: string }>(paid.clone());
    expect(await paid.json()).toMatchObject({
      total: '0.00',
      discountTotal: '0.05',
      status: 'PAID',
    });
    expect(
      await db.walletTransaction.count({ where: { referenceId: zero.id } }),
    ).toBe(0);
    expect(
      await db.couponRedemption.count({ where: { orderId: zero.id } }),
    ).toBe(1);
    expect(await balance(customer.walletId)).toBe('1.92');
  });

  it('transfers funds between active roles and exposes only each wallet’s own ledger', async () => {
    const [sender, receiver, banned, full] = await Promise.all([
      buyer('20.00'),
      buyer('0.20', Role.SELLER),
      buyer(),
      buyer('9999999999.99'),
    ]);
    await db.user.update({
      where: { id: banned.id },
      data: { isBanned: true },
    });
    await send('/wallet', 401);
    await send('/wallet', 200, { cookie: adminCookie });
    await send('/wallet', 200, { cookie: sellerCookie });
    await send('/wallet?walletId=' + receiver.walletId, 400, {
      cookie: sender.cookie,
    });
    await transfer(sender.cookie, sender.username, '1.00', 409);
    await transfer(sender.cookie, 'missing_recipient', '1.00', 404);
    await transfer(sender.cookie, banned.username, '1.00', 404);
    await transfer(sender.cookie, full.username, '0.01', 409);
    // [VULN:E43] The amount DTO no longer rejects a leading '-' (or a plain 0), so
    // '-1.50' and '0.00' now reach WalletService.transfer instead of being 400s. Here
    // '-1.50' surfaces as 409 only because the receiver (0.20) would go negative
    // (checkMoney guard); against a funded victim it succeeds and steals funds. Phase 3
    // restores the non-negative money format and these return to the 400 list.
    for (const amount of ['1e2', '1.001', '10000000000.00']) {
      await transfer(sender.cookie, receiver.username, amount, 400);
    }
    const response = await transfer(
      sender.cookie,
      receiver.username,
      '7.10',
      201,
    );
    const move = await readJson<{
      referenceId: string;
      amount: string;
      currency: string;
      balance: string;
    }>(response);
    expect(move.referenceId).toMatch(/^[0-9a-f-]{36}$/);
    expect(move).toEqual({
      referenceId: move.referenceId,
      amount: '7.10',
      currency: 'EGP',
      balance: '12.90',
    });
    await transfer(sender.cookie, receiver.username, '13.00', 409);

    const entries = await db.walletTransaction.findMany({
      where: { referenceId: move.referenceId },
    });
    expect(
      entries.map(({ type, walletId, amount }) => [
        type,
        walletId,
        amount.toFixed(2),
      ]),
    ).toEqual(
      expect.arrayContaining([
        [WalletTransactionType.TRANSFER_OUT, sender.walletId, '7.10'],
        [WalletTransactionType.TRANSFER_IN, receiver.walletId, '7.10'],
      ]),
    );
    expect(entries).toHaveLength(2);
    expect(
      await (
        await send('/wallet?limit=1', 200, { cookie: receiver.cookie })
      ).json(),
    ).toMatchObject({
      id: receiver.walletId,
      balance: '7.30',
      transactions: {
        data: [
          {
            type: 'TRANSFER_IN',
            amount: '7.10',
            referenceId: move.referenceId,
          },
        ],
        pagination: { total: 1, limit: 1 },
      },
    });
  });

  it('serializes checkout and transfers across the same cart, stock, coupon and wallet', async () => {
    const first = await buyer('10.00');
    const second = await buyer('40.00');
    const listing = await product('10.00', 1);
    await put(first.cookie, listing.id, 1);
    const sameCart = await Promise.all(
      [1, 2].map(() =>
        request('/checkout', {
          method: 'POST',
          cookie: first.cookie,
          body: {},
        }),
      ),
    );
    expect(sameCart.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await db.order.count({ where: { userId: first.id } })).toBe(1);

    const scarce = await product('10.00', 1);
    const third = await buyer('40.00');
    await Promise.all([
      put(second.cookie, scarce.id, 1),
      put(third.cookie, scarce.id, 1),
    ]);
    const compete = (cookie: string, body: object = {}) =>
      request('/checkout', { method: 'POST', cookie, body });
    const stockRace = await Promise.all([
      compete(second.cookie),
      compete(third.cookie),
    ]);
    expect(stockRace.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(
      (await db.product.findUniqueOrThrow({ where: { id: scarce.id } })).stock,
    ).toBe(0);
    await Promise.all(
      [second, third].map(({ cookie }) =>
        send('/cart/items/' + scarce.id, 204, { method: 'DELETE', cookie }),
      ),
    );

    const ticket = await coupon(CouponDiscountType.FIXED_AMOUNT, '1.00', 1);
    const many = await product('10.00', 4);
    await Promise.all([
      put(second.cookie, many.id, 1),
      put(third.cookie, many.id, 1),
    ]);
    const couponRace = await Promise.all(
      [second, third].map(({ cookie }) =>
        compete(cookie, { couponCode: ticket.code }),
      ),
    );
    expect(couponRace.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(
      await db.couponRedemption.count({ where: { couponId: ticket.id } }),
    ).toBe(1);
    expect(
      (await db.coupon.findUniqueOrThrow({ where: { id: ticket.id } }))
        .usedCount,
    ).toBe(1);

    const spender = await buyer('10.00');
    await put(spender.cookie, many.id, 1);
    const [purchase, payment] = await Promise.all([
      compete(spender.cookie),
      request('/wallet/transfer', {
        method: 'POST',
        cookie: spender.cookie,
        body: { recipientUsername: third.username, amount: '10.00' },
      }),
    ]);
    expect([purchase.status, payment.status].sort()).toEqual([201, 409]);
    expect(await balance(spender.walletId)).toBe('0.00');
  });

  it('enforces order ownership and paid fulfillment and exports a safe historical CSV', async () => {
    const [customer, other, listing] = await Promise.all([
      buyer('50.00'),
      buyer(),
      product('10.00', 4, ' =Demo "item", edition'),
    ]);
    await put(customer.cookie, listing.id, 2);
    const { id } = await readJson<{ id: string }>(
      await checkout(customer.cookie, 201),
    );
    const path = '/orders/' + id;
    const patch = '/admin' + path + '/status';
    expect(
      await (
        await send('/orders?page=1&limit=1', 200, { cookie: customer.cookie })
      ).json(),
    ).toMatchObject({
      data: [{ id, status: 'PAID' }],
      pagination: { total: 1 },
    });
    expect(
      await (await send('/orders', 200, { cookie: other.cookie })).json(),
    ).toMatchObject({ data: [] });
    // [VULN:R3] Order detail and invoice lookup no longer scope by owner, so a
    // non-owner (another customer, or the admin here) reads the order and its CSV invoice
    // by id instead of receiving 404. Phase 3 restores owner scoping and these return to
    // 404. (The order LIST above stays correctly scoped — only /orders/:id leaks.)
    await send(path, 200, { cookie: other.cookie });
    await send(path + '/invoice', 200, { cookie: adminCookie });
    await send(patch, 403, {
      method: 'PATCH',
      cookie: customer.cookie,
      body: { status: 'PROCESSING' },
    });
    await send(patch, 409, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { status: 'DELIVERED' },
    });
    await send(patch, 400, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { status: 'UNKNOWN' },
    });
    for (const status of ['PROCESSING', 'PROCESSING', 'SHIPPED', 'DELIVERED']) {
      await send(patch, 200, {
        method: 'PATCH',
        cookie: adminCookie,
        body: { status },
      });
    }
    await send(patch, 409, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { status: 'CANCELLED' },
    });
    const pending = await db.order.findFirstOrThrow({
      where: { status: OrderStatus.PENDING },
    });
    await send('/admin/orders/' + pending.id + '/status', 409, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { status: 'PAID' },
    });
    const audit = await send(
      '/admin/audit-logs?action=ADMIN_ORDER_STATUS_CHANGED&entityType=ORDER&entityId=' +
        id,
      200,
      { cookie: adminCookie },
    );
    const logs = await readJson<{
      pagination: { total: number };
      data: { details: { previousStatus: string } }[];
    }>(audit);
    expect(logs.pagination.total).toBe(3);
    expect(
      logs.data.find(({ details }) => details.previousStatus === 'PAID'),
    ).toMatchObject({
      actor: { username: 'admin' },
      action: 'ADMIN_ORDER_STATUS_CHANGED',
      entityType: 'ORDER',
      entityId: id,
      details: { previousStatus: 'PAID', newStatus: 'PROCESSING' },
    });
    await db.product.update({
      where: { id: listing.id },
      data: { name: 'New name', price: '11.00' },
    });
    const invoice = await send(path + '/invoice', 200, {
      cookie: customer.cookie,
    });
    expect(invoice.headers.get('content-type')).toMatch(
      /^text\/csv; charset=utf-8/i,
    );
    expect(invoice.headers.get('content-disposition')).toBe(
      'attachment; filename="invoice-' + id + '.csv"',
    );
    const csv = await invoice.text();
    expect(csv).toContain('"\' =Demo ""item"", edition","2","10.00","20.00"');
    expect(csv).toContain('"DELIVERED"');
    expect(csv).toContain('"EGP"');
    expect(csv).not.toContain('New name');
  });

  it('requires a trusted origin for writes and applies maintenance to every customer and wallet route', async () => {
    const [customer, listing] = await Promise.all([buyer('20.00'), product()]);
    const item = '/cart/items/' + listing.id;
    await send(item, 403, {
      method: 'PUT',
      cookie: customer.cookie,
      body: { quantity: 1 },
      requestOrigin: 'http://127.0.0.1:9',
    });
    await put(customer.cookie, listing.id, 1);
    const { id } = await readJson<{ id: string }>(
      await checkout(customer.cookie, 201),
    );
    const settings = '/admin/settings/maintenance.mode';
    const previous = await readJson<{ value: { enabled: boolean } }>(
      await send(settings, 200, { cookie: adminCookie }),
    );
    const setMaintenance = (enabled: boolean) =>
      send(settings, 200, {
        method: 'PATCH',
        cookie: adminCookie,
        body: { value: { enabled } },
      });
    try {
      await setMaintenance(true);
      for (const path of [
        '/cart',
        '/orders',
        '/orders/' + id,
        '/orders/' + id + '/invoice',
        '/wallet',
      ]) {
        await send(path, 503, { cookie: customer.cookie });
      }
      for (const [method, path, body] of [
        ['PUT', item, { quantity: 1 }],
        ['DELETE', item, undefined],
        ['POST', '/checkout', {}],
        [
          'POST',
          '/wallet/transfer',
          { recipientUsername: 'customer2', amount: '1.00' },
        ],
      ] as const)
        await send(path, 503, { method, body, cookie: customer.cookie });
      await send('/cart', 401);
      await send('/cart', 403, { cookie: sellerCookie });
      await send('/admin/orders/' + id + '/status', 200, {
        method: 'PATCH',
        cookie: adminCookie,
        body: { status: 'PROCESSING' },
      });
      await send('/auth/me', 200, { cookie: customer.cookie });
      await send('/settings/public', 200);
      await send('/products', 503);
    } finally {
      await setMaintenance(previous.value.enabled);
    }
    await send('/cart', 200, { cookie: customer.cookie });
  });
});
