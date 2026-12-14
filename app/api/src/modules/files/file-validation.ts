import {
BadRequestException,
PayloadTooLargeException,
UnsupportedMediaTypeException
} from '@nestjs/common';
import { extname } from 'node:path';
import { Worker } from 'node:worker_threads';
import sharp from 'sharp';

export const uploadLimit = 5 * 1024 * 1024;
export const rasterTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const containsMarkup = (text: string) =>
  /<\s*(?:[!?]|\/?[a-z][a-z\d:_-]*(?=[\s/>]))/iu.test(text);

export interface UploadedBytes {
  buffer: Buffer;
  originalname: string;
}

export function safeName(value: string) {
  return (
    value
      .replace(/[\\/:*?"<>|\p{Cc}\p{Cf}\p{Cs}]/gu, '_')
      .trim()
      .replace(/^\.+/, '')
      .slice(0, 180)
      .replace(/\p{Cs}/gu, '_') || 'download'
  );
}

export function attachment(name: string) {
  const fallback = name.replace(/[^a-zA-Z0-9 ._-]/g, '_');
  const encoded = encodeURIComponent(name).replace(
    /[!'()*]/g,
    (char) => '%' + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function isRaster(bytes: Buffer) {
  return (
    bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
    bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ||
    (bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP')
  );
}

function validPdf(bytes: Buffer) {
  // Parse in a separate worker so validation has an independent time and heap limit.
  return new Promise<boolean>((resolve) => {
    const worker = new Worker(
      `
      const { parentPort, workerData } = require('node:worker_threads');
      const { PDFDocument, PDFArray, PDFDict, PDFStream, PDFName } =
        require(workerData.parser);
      const blocked = new Set([
        'AA', 'A', 'OpenAction', 'JS', 'JavaScript', 'Launch', 'SubmitForm',
        'ImportData', 'RichMedia', 'EmbeddedFiles', 'EmbeddedFile', 'Filespec',
        'FileAttachment', 'EF', 'AF', 'XFA', 'AcroForm', 'Movie', 'Sound', '3D',
        'Rendition', 'GoToR', 'GoToE', 'URI', 'FDecodeParms', 'FFilter',
      ]);
      function passive(value, depth = 0) {
        if (depth > 64) return false;
        if (value instanceof PDFName) return !blocked.has(value.decodeText());
        if (value instanceof PDFStream)
          return !value.dict.has(PDFName.of('F')) && passive(value.dict, depth + 1);
        if (value instanceof PDFDict)
          return value.entries().every(([key, child]) =>
            passive(key, depth + 1) && passive(child, depth + 1));
        if (value instanceof PDFArray)
          return value.asArray().every(child => passive(child, depth + 1));
        return true;
      }
      PDFDocument.load(workerData.bytes, { throwOnInvalidObject: true, updateMetadata: false })
        .then(pdf => parentPort.postMessage(
          pdf.getPageCount() > 0 &&
          pdf.context.enumerateIndirectObjects().every(([, value]) => passive(value))
        ))
        .catch(() => parentPort.postMessage(false));
      `,
      {
        eval: true,
        workerData: { bytes, parser: require.resolve('pdf-lib') },
        resourceLimits: { maxOldGenerationSizeMb: 64, stackSizeMb: 2 },
      },
    );
    const timer = setTimeout(() => {
      resolve(false);
      void worker.terminate();
    }, 2500);
    const finish = (valid: boolean) => {
      clearTimeout(timer);
      resolve(valid);
      void worker.terminate();
    };
    worker.once('message', (valid: unknown) => finish(valid === true));
    worker.once('error', () => finish(false));
    worker.once('exit', () => finish(false));
  });
}

function validCsv(text: string) {
  let state: 'start' | 'unquoted' | 'quoted' | 'closed' = 'start';
  for (const char of text) {
    if (state === 'quoted') {
      if (char === '"') state = 'closed';
      continue;
    }
    if (state === 'closed' && char === '"') {
      state = 'quoted';
      continue;
    }
    if (char === ',' || char === '\r' || char === '\n') {
      state = 'start';
      continue;
    }
    if (state === 'closed') return false;
    if (char === '"') {
      if (state !== 'start') return false;
      state = 'quoted';
    } else {
      state = 'unquoted';
    }
  }
  return state !== 'quoted';
}

function textType(bytes: Buffer, name: string) {
  const ext = extname(name).toLowerCase();
  if (ext !== '.txt' && ext !== '.csv') return undefined;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    if (
      !text.trim() ||
      /[^\P{Cc}\t\r\n]/u.test(text) ||
      containsMarkup(text) ||
      /^(?:#!|%PDF-)/.test(text.trimStart()) ||
      (ext === '.csv' && !validCsv(text))
    )
      return undefined;
    return ext === '.csv' ? 'text/csv' : 'text/plain';
  } catch {
    return undefined;
  }
}

export async function validateFile(upload: UploadedBytes, isPublic: boolean) {
  const { buffer } = upload;
  if (!buffer.length)
    throw new BadRequestException('A nonempty file is required');
  if (buffer.length > uploadLimit)
    throw new PayloadTooLargeException('File exceeds the 5 MiB limit');
  const originalName = safeName(upload.originalname);
  let bytes = buffer;
  let mimeType: string | undefined;
  if (isRaster(buffer)) {
    try {
      bytes = await sharp(buffer, {
        limitInputPixels: 4096 * 4096,
        failOn: 'warning',
      })
        .autoOrient()
        .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
        .webp()
        .timeout({ seconds: 5 })
        .toBuffer();
      mimeType = 'image/webp';
    } catch {
      throw new BadRequestException(
        'Image could not be decoded within the limits',
      );
    }
  } else if (buffer.toString('latin1', 0, 5) === '%PDF-') {
    const start = buffer.toString('latin1', 0, 16);
    const end = buffer.toString('latin1', Math.max(0, buffer.length - 1024));
    const trailer = /startxref\s+(\d+)\s+%%EOF[\t\r\n ]*$/.exec(end);
    const xref = Number(trailer?.[1]);
    const names = buffer
      .toString('latin1')
      .replace(/#([0-9a-f]{2})/gi, (_, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      );
    if (
      !/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(start) ||
      !Number.isSafeInteger(xref) ||
      xref < 9 ||
      !/^xref\s/.test(buffer.toString('latin1', xref, xref + 6)) ||
      /\/(?:ObjStm|XRef)\b/.test(names) ||
      !(await validPdf(buffer))
    ) {
      throw new BadRequestException(
        'PDF is malformed or contains unsupported features',
      );
    }
    mimeType = 'application/pdf';
  } else {
    mimeType = textType(buffer, originalName);
  }
  // [VULN:R5] (T08) Unrestricted upload. When no safe type is recognized, instead of
  // rejecting with 415 the file is accepted anyway: the MIME type is guessed from the
  // (attacker-controlled) extension and the raw bytes are stored WITHOUT normalization,
  // so active content (SVG/HTML/JS, polyglots, scripts, arbitrary binaries) is uploaded.
  // The "only raster images can be public" restriction is also removed, so a public
  // SVG/HTML file is served inline (see files.service download) and runs in the browser —
  // stored XSS via file upload. Phase 3 throws UnsupportedMediaType here and restores the
  // public-raster check.
//   if (!mimeType) {
//     mimeType = guessType(originalName);
//     bytes = buffer;
//   }
//   if (bytes.length > uploadLimit)
//     throw new PayloadTooLargeException(
//       'Normalized file exceeds the 5 MiB limit',
//     );
//   return { bytes, originalName, mimeType };
// }

if (!mimeType) {
  throw new UnsupportedMediaTypeException(
  'Only JPEG, PNG, WebP, PDF, TXT, or CSV files are accepted',
  );
  }
  if (isPublic && !rasterTypes.includes(mimeType)) {
  throw new UnsupportedMediaTypeException('Only image files can be public');
  }
  if (bytes.length > uploadLimit)
  throw new PayloadTooLargeException('Normalized file exceeds the 5 MiB limit');
  return { bytes, originalName, mimeType };
}

function guessType(name: string) {
  const types: Record<string, string> = {
    '.svg': 'image/svg+xml',
    '.html': 'text/html',
    '.htm': 'text/html',
    '.xml': 'application/xml',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.pdf': 'application/pdf',
  };
  return types[extname(name).toLowerCase()] ?? 'application/octet-stream';
}
