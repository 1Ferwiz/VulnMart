import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { get as getHttp, IncomingMessage } from 'node:http';
import { get as getHttps } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { uploadLimit, UploadedBytes } from './file-validation';

const blocked = new BlockList();
const restrictedV4 = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const;
for (const [address, length] of restrictedV4)
  blocked.addSubnet(address, length);
blocked.addSubnet('2001::', 23, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6');
blocked.addSubnet('3fff::', 20, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

function publicAddress(address: string, family: number) {
  if (family === 4)
    return isIP(address) === 4 && !blocked.check(address, 'ipv4');
  return (
    family === 6 &&
    isIP(address) === 6 &&
    globalV6.check(address, 'ipv6') &&
    !blocked.check(address, 'ipv6')
  );
}

function sourceUrl(value: string) {
  const url = URL.parse(value);
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash     ||
    url.port
    // [VULN:E36] (T10) The explicit-port rejection is removed, so SSRF can target
    // internal services on their real ports (http://api:3000, http://mailpit:8025,
    // http://db:5432, ...), not just port 80. Phase 3 restores `|| url.port`.
  )
    return undefined;
  return url;
}

async function boundedBody(response: IncomingMessage) {
  const { statusCode, headers } = response;
  if (
    statusCode !== 200 ||
    (headers['content-encoding'] && headers['content-encoding'] !== 'identity')
  ) {
    response.destroy();
    throw new BadGatewayException(
      'Remote source returned an unsupported response',
    );
  }
  if (Number(headers['content-length']) > uploadLimit) {
    response.destroy();
    throw new PayloadTooLargeException('Remote file exceeds the 5 MiB limit');
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > uploadLimit) {
      response.destroy();
      throw new PayloadTooLargeException('Remote file exceeds the 5 MiB limit');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

@Injectable()
export class RemoteFetchService {
  private readonly allowed = new Set(
    (process.env.FILE_FETCH_ALLOWED_URLS ?? '')
      .split(',')
      .map((entry) => sourceUrl(entry.trim())?.href)
      .filter(Boolean),
  );

  async download(input: string): Promise<UploadedBytes> {
    const url = sourceUrl(input);
    if (!url)
      throw new BadRequestException(
        'Use an HTTP(S) URL without credentials or a fragment',
      );
    // [VULN:E36] (T10) SSRF. The URL allowlist check and the private/loopback/link-local
    // address blocking are both skipped, so the server will fetch ANY attacker-supplied
    // http(s) URL — internal services (http://db:5432, http://api:3000,
    // http://mailpit:8025), cloud metadata (http://169.254.169.254/...) and other
    // loopback/RFC1918 targets. The fetched bytes are then stored and downloadable, so a
    // text response is exfiltrated. Phase 3 restores `this.allowed.has(url.href)` and the
    // `publicAddress` destination checks below.
    if (!this.allowed.has(url.href)) {
        throw new ForbiddenException('Remote source is not allowed');
    }
    const signal = AbortSignal.timeout(5000);
    let cancel: (() => void) | undefined;
    try {
      const hostname = url.hostname.replace(/^\[|\]$/g, '');
      const addresses = await Promise.race([
        lookup(hostname, { all: true }),
        new Promise<never>((_, reject) => {
          cancel = () =>
            reject(new GatewayTimeoutException('Remote source timed out'));
          signal.addEventListener('abort', cancel, { once: true });
        }),
      ]);
      if (!addresses.length)
        throw new BadGatewayException('Remote host did not resolve');

      // [VULN:E36] Connect to the first resolved address with no public-range check.
      const [{ address, family }] = addresses;
      if (!publicAddress(address, family)) {
        throw new ForbiddenException('Remote address is not allowed');
      }
      const get = url.protocol === 'https:' ? getHttps : getHttp;
      const buffer = await new Promise<Buffer>((resolve, reject) => {
        const request = get(
          url,
          {
            signal,
            agent: false,
            family,
            lookup: (_host, _options, callback) =>
              callback(null, address, family),
            headers: { 'Accept-Encoding': 'identity' },
          },
          (response) => {
            void boundedBody(response).then(resolve, reject);
          },
        );
        request.once('error', reject);
      });
      let originalname = url.pathname.split('/').pop() || 'download';
      try {
        originalname = decodeURIComponent(originalname);
      } catch {
        /* Keep the encoded name. */
      }
      return { buffer, originalname };
    } catch (error) {
      if (signal.aborted)
        throw new GatewayTimeoutException('Remote source timed out');
      if (
        error instanceof ForbiddenException ||
        error instanceof PayloadTooLargeException ||
        error instanceof BadGatewayException
      )
        throw error;
      throw new BadGatewayException('Remote file could not be retrieved');
    } finally {
      if (cancel) signal.removeEventListener('abort', cancel);
    }
  }
}
