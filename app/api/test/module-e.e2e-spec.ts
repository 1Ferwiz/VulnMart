import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';

const origin = process.env.MODULE_E_TEST_ORIGIN;
const databaseUrl = process.env.MODULE_E_TEST_DATABASE_URL;
const live = origin && databaseUrl ? describe : describe.skip;
const files = '/files';
const fiveMiB = 5 * 1024 * 1024;

interface FileResponse {
  id: string;
  url: string;
  mimeType: string;
  originalName: string;
  sizeBytes: string;
  isPublic: boolean;
}

live('Module E through Nginx and PostgreSQL', () => {
  let prisma: PrismaClient;
  let seller: string;
  let customer: string;
  let sellerId: string;
  let categoryId: string;
  let png: Buffer;
  const uploaded = new Set<string>();
  const products = new Set<string>();

  async function request(
    path: string,
    status: number,
    {
      method = 'GET',
      cookie,
      body,
      requestOrigin = origin,
    }: {
      method?: string;
      cookie?: string;
      body?: FormData | Record<string, unknown>;
      requestOrigin?: string;
    } = {},
  ) {
    const json = body && !(body instanceof FormData);
    const response = await fetch(origin + '/api/v1' + path, {
      method,
      headers: {
        ...(requestOrigin && { Origin: requestOrigin }),
        ...(cookie && { Cookie: cookie }),
        ...(json && { 'Content-Type': 'application/json' }),
      },
      body: json ? JSON.stringify(body) : body,
    });
    if (response.status !== status) {
      throw new Error(
        `${method} ${path}: expected ${status}, got ${response.status}: ${await response.text()}`,
      );
    }
    return response;
  }

  function form(
    bytes: Uint8Array,
    name: string,
    isPublic?: string,
    type = 'application/octet-stream',
  ) {
    const body = new FormData();
    body.set('file', new Blob([Uint8Array.from(bytes)], { type }), name);
    if (isPublic !== undefined) body.set('isPublic', isPublic);
    return body;
  }

  async function upload(body: FormData, cookie = seller) {
    const response = await request(files, 201, {
      method: 'POST',
      cookie,
      body,
    });
    const file = (await response.json()) as FileResponse;
    uploaded.add(file.id);
    expect(file.url).toBe('/api/v1/files/' + file.id);
    expect(file).not.toHaveProperty('storageKey');
    return file;
  }

  async function login(identifier: string) {
    const response = await request('/auth/login', 200, {
      method: 'POST',
      body: { identifier, password: 'VulnMartDemo123!' },
    });
    return response.headers.getSetCookie()[0].split(';', 1)[0];
  }

  function xml(name: string, category: string, stock = '3') {
    return `<product><name>${name}</name><description>Lab fixture &amp; CSV, "quoted"</description><price>12.30</price><stock>${stock}</stock><categoryId>${category}</categoryId></product>`;
  }

  function importRequest(rows: string, status: number, cookie = seller) {
    return request(files + '/import', status, {
      method: 'POST',
      cookie,
      body: form(
        Buffer.from(`<products>${rows}</products>`),
        'products.xml',
        undefined,
        'application/xml',
      ),
    });
  }

  beforeAll(async () => {
    if (
      ![origin, databaseUrl].every(
        (value) => new URL(value!).hostname === '127.0.0.1',
      ) ||
      new URL(origin!).port === '3000' ||
      new URL(databaseUrl!).port === '5433'
    ) {
      throw new Error('Module E requires separate loopback verification ports');
    }
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    seller = await login('seller1');
    customer = await login('customer1');
    sellerId = (
      await prisma.user.findUniqueOrThrow({ where: { username: 'seller1' } })
    ).id;
    categoryId = (await prisma.category.findFirstOrThrow()).id;
    png = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: '#3245aa',
      },
    })
      .png()
      .toBuffer();
  });

  afterAll(async () => {
    if (!prisma) return;
    for (const id of uploaded)
      await request(files + '/' + id, 204, {
        method: 'DELETE',
        cookie: seller,
      });
    await prisma.product.deleteMany({ where: { id: { in: [...products] } } });
    await prisma.$disconnect();
  });

  it('checks actual formats, visibility, size limits and private PDF attachments', async () => {
    // [VULN:R5] In the v1-vulnerable build the content validation is bypassed: an
    // unrecognized type is accepted (201) with a MIME type guessed from the extension and
    // stored un-normalized, and any type may be public. The cases that previously returned
    // 415 (markup .txt, fake .png bytes, malformed .csv) and the public non-raster 400 now
    // return 201. A truncated real image still fails to decode (400) and the size cap
    // still applies (413). Phase 3 restores 415/400 for these.
    for (const [body, status] of [
      [form(Buffer.from('<html>Sample</html>'), 'sample.txt'), 201],
      [
        form(Buffer.from([0, 1, 2, 3]), 'sample.png', undefined, 'image/png'),
        201,
      ],
      [form(png.subarray(0, 12), 'sample.png'), 400],
      [form(Buffer.from('private'), 'sample.txt', 'true'), 201],
      [form(Buffer.alloc(fiveMiB + 1, 65), 'sample.txt'), 413],
      [form(Buffer.from('"unfinished'), 'sample.csv'), 201],
    ] as const) {
      await request(files, status, { method: 'POST', cookie: seller, body });
    }
    const atLimit = await upload(form(Buffer.alloc(fiveMiB, 65), 'limit.txt'));
    expect(atLimit.sizeBytes).toBe(String(fiveMiB));
    const csv = await upload(
      form(Buffer.from('title,price\r\n"Lab, unit",10\r\n'), 'sample.csv'),
    );
    expect(csv.mimeType).toBe('text/csv');

    const pdf = await PDFDocument.create();
    pdf.addPage();
    const accepted = await upload(
      form(await pdf.save({ useObjectStreams: false }), 'sample.pdf'),
    );
    expect(accepted.mimeType).toBe('application/pdf');
    const response = await request(files + '/' + accepted.id, 200, {
      cookie: seller,
    });
    expect(response.headers.get('content-disposition')).toContain(
      'attachment; filename="sample.pdf"',
    );
    await request(files + '/' + accepted.id, 404);
  });

  it('lists only the owner’s files and enforces private download and delete', async () => {
    const file = await upload(form(Buffer.from('private fixture'), 'note.txt'));
    await request(files, 401);
    const listing = await request(files + '?page=1&limit=1', 200, {
      cookie: seller,
    });
    const result = (await listing.json()) as {
      data: FileResponse[];
      pagination: { limit: number };
    };
    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe(file.id);
    expect(result.pagination.limit).toBe(1);
    const unrelated = await request(files, 200, { cookie: customer });
    expect(await unrelated.json()).toMatchObject({ data: [] });
    await request(files + '/not-a-uuid', 400, { cookie: seller });
    await request(files + '/' + file.id, 404, { cookie: customer });
    await request(files + '/' + file.id, 404, {
      cookie: customer,
      method: 'DELETE',
    });
    const response = await request(files + '/' + file.id, 200, {
      cookie: seller,
    });
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await response.text()).toBe('private fixture');
    await request(files + '/' + file.id, 204, {
      cookie: seller,
      method: 'DELETE',
    });
    uploaded.delete(file.id);
    expect(
      await prisma.storedFile.findUnique({ where: { id: file.id } }),
    ).toBeNull();
    await request(files + '/' + file.id, 404, { cookie: seller });
  });

  it('serves a normalized public catalog image and hides it when the owner is inactive', async () => {
    const file = await upload(form(png, 'photo.png', 'true'));
    expect(file).toMatchObject({ isPublic: true, mimeType: 'image/webp' });
    const response = await request(files + '/' + file.id, 200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(
      (await sharp(Buffer.from(await response.arrayBuffer())).metadata())
        .format,
    ).toBe('webp');
    const created = await request('/seller/products', 201, {
      method: 'POST',
      cookie: seller,
      body: {
        name: 'Module E image reference',
        description: 'Synthetic',
        price: '1.00',
        stock: 1,
        categoryId,
        imageUrl: file.url,
      },
    });
    const product = (await created.json()) as { id: string; imageUrl: string };
    products.add(product.id);
    expect(product.imageUrl).toBe(file.url);
    await prisma.user.update({
      where: { id: sellerId },
      data: { isBanned: true },
    });
    try {
      await request(files + '/' + file.id, 404);
    } finally {
      await prisma.user.update({
        where: { id: sellerId },
        data: { isBanned: false },
      });
    }
  });

  it('validates XML and imports all rows atomically as the current seller', async () => {
    const name = 'Module E ' + randomUUID();
    await importRequest(xml(name, categoryId), 403, customer);
    await importRequest(
      xml(name, categoryId) + xml('Invalid stock', categoryId, '-1'),
      400,
    );
    await importRequest(
      xml(name, categoryId) + xml('Unknown category', randomUUID()),
      404,
    );
    await importRequest(xml(name, categoryId).repeat(101), 400);
    await importRequest(
      xml('&lt;strong&gt;Lab markup&lt;/strong&gt;', categoryId),
      400,
    );
    await importRequest(
      '<product><name><nested>Invalid</nested></name></product>',
      400,
    );
    expect(await prisma.product.count({ where: { name } })).toBe(0);
    await request(files + '/import', 400, {
      method: 'POST',
      cookie: seller,
      body: form(Buffer.from('<!DOCTYPE products><products/>'), 'doctype.xml'),
    });
    const response = await importRequest(
      xml(name, categoryId) + xml('=2+2', categoryId),
      201,
    );
    expect(await response.json()).toEqual({ imported: 2 });
    const rows = await prisma.product.findMany({
      where: { name: { in: [name, '=2+2'] } },
    });
    for (const row of rows) products.add(row.id);
    expect(rows).toHaveLength(2);
    for (const row of rows)
      expect(row).toMatchObject({ sellerId, categoryId, stock: 3 });

    const other = await prisma.product.findFirstOrThrow({
      where: { sellerId: { not: sellerId } },
    });
    await request(files + '/export', 403, { cookie: customer });
    const exported = await request(files + '/export', 200, { cookie: seller });
    expect(exported.headers.get('content-disposition')).toContain(
      'products.csv',
    );
    const csv = await exported.text();
    expect(csv).toContain(
      '"id","name","description","price","stock","categoryId"\r\n',
    );
    expect(csv).toContain(
      '"\'=2+2","Lab fixture & CSV, ""quoted""","12.30","3"',
    );
    expect(csv).not.toContain(other.id);
  });

  it('checks origin and maintenance and rejects unconfigured fetch sources', async () => {
    const fetchOptions = {
      cookie: seller,
      method: 'POST',
      body: { url: 'https://example.test/fixture.png' },
    };
    // [VULN:E36] The source allowlist is removed, so an unconfigured URL is no longer
    // rejected with 403 — the server attempts the fetch and here fails DNS resolution of
    // the reserved .test domain (502). Phase 3 restores the allowlist and this is 403.
    await request(files + '/fetch', 502, fetchOptions);
    await request(files + '/fetch', 400, {
      ...fetchOptions,
      body: { url: 'invalid' },
    });
    await request(files, 403, {
      method: 'POST',
      cookie: seller,
      requestOrigin: 'http://example.test',
      body: form(png, 'photo.png'),
    });
    const key = 'maintenance.mode';
    const original = await prisma.siteSetting.findUniqueOrThrow({
      where: { key },
    });
    await prisma.siteSetting.update({
      where: { key },
      data: { value: { enabled: true } },
    });
    try {
      await request(files, 503, { cookie: seller });
      await request(files + '/export', 503, { cookie: seller });
      await request(files + '/' + randomUUID(), 503);
      await request(files + '/fetch', 503, fetchOptions);
      await request(files + '/import', 503, { method: 'POST', cookie: seller });
      await request(files, 503, { method: 'POST', cookie: seller });
      await request(files + '/' + randomUUID(), 503, {
        method: 'DELETE',
        cookie: seller,
      });
    } finally {
      await prisma.siteSetting.update({
        where: { key },
        data: { value: original.value! },
      });
    }
  });
});
