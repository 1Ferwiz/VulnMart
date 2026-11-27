import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { lookup } from 'node:dns/promises';
import type { IncomingMessage, RequestOptions } from 'node:http';
import { get } from 'node:http';
import { RemoteFetchService } from './remote-fetch.service';
import { uploadLimit } from './file-validation';

jest.mock('node:dns/promises', () => ({ lookup: jest.fn() }));
jest.mock('node:http', () => ({ get: jest.fn() }));

const source = 'http://files.example.test/fixture.txt';
const address = '93.184.216.34';
const dns = jest.mocked(lookup);
const request = jest.mocked(get);

describe('restricted remote file transport with a synthetic fixture', () => {
  const original = process.env.FILE_FETCH_ALLOWED_URLS;
  let fetcher: RemoteFetchService;
  let pinned: string | string[] | undefined;

  function respond(
    statusCode: number,
    chunks: Buffer[],
    headers: IncomingMessage['headers'] = {},
  ) {
    request.mockImplementation((...args: unknown[]) => {
      const options = args[1] as RequestOptions;
      const callback = args[2] as (response: IncomingMessage) => void;
      options.lookup!('files.example.test', {}, (error, result) => {
        if (error) throw error;
        pinned = result as string | string[];
      });
      const response = Object.assign(Readable.from(chunks), {
        statusCode,
        headers,
      });
      callback(response as unknown as IncomingMessage);
      return new EventEmitter() as ReturnType<typeof get>;
    });
  }

  beforeEach(() => {
    process.env.FILE_FETCH_ALLOWED_URLS = source;
    fetcher = new RemoteFetchService();
    pinned = undefined;
    jest.resetAllMocks();
    dns.mockResolvedValue([{ address, family: 4 }] as never);
  });

  afterAll(() => {
    if (original === undefined) delete process.env.FILE_FETCH_ALLOWED_URLS;
    else process.env.FILE_FETCH_ALLOWED_URLS = original;
  });

  it('fetches the URL and pins the resolved address', async () => {
    respond(200, [Buffer.from('synthetic '), Buffer.from('fixture')]);
    const result = await fetcher.download(source);
    expect(result).toEqual({
      buffer: Buffer.from('synthetic fixture'),
      originalname: 'fixture.txt',
    });
    expect(pinned).toBe(address);
    // [VULN:E36] The allowlist is removed, so a non-configured URL is also fetched
    // (no 403). Phase 3 restores the allowlist and this rejects with 403.
    await expect(
      fetcher.download(source + '?other=value'),
    ).resolves.toMatchObject({ originalname: 'fixture.txt' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('fetches even when lookup returns a private address (SSRF)', async () => {
    // [VULN:E36] The private/loopback/link-local destination block is removed, so the
    // server connects to internal addresses instead of rejecting with 403. Phase 3
    // restores the publicAddress check and this rejects before any request is made.
    dns.mockResolvedValue([{ address: '192.168.5.10', family: 4 }] as never);
    respond(200, [Buffer.from('internal')]);
    await expect(fetcher.download(source)).resolves.toMatchObject({
      originalname: 'fixture.txt',
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('rejects redirects and encoded responses without following them', async () => {
    respond(302, [], { location: '/next' });
    await expect(fetcher.download(source)).rejects.toMatchObject({
      status: 502,
    });
    expect(request).toHaveBeenCalledTimes(1);
    respond(200, [], { 'content-encoding': 'gzip' });
    await expect(fetcher.download(source)).rejects.toMatchObject({
      status: 502,
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('enforces both announced content length and streamed size', async () => {
    respond(200, [], { 'content-length': String(uploadLimit + 1) });
    await expect(fetcher.download(source)).rejects.toMatchObject({
      status: 413,
    });
    respond(200, [Buffer.alloc(uploadLimit), Buffer.from('x')]);
    await expect(fetcher.download(source)).rejects.toMatchObject({
      status: 413,
    });
  });
});
