import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

@Injectable()
export class FileStorageService {
  private readonly root = resolve(
    process.env.FILE_STORAGE_DIR || 'tmp/stored-files',
  );
  private readonly logger = new Logger(FileStorageService.name);

  async write(bytes: Buffer) {
    const key = randomUUID();
    const target = this.path(key);
    const staging = target + '.upload';
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    try {
      await writeFile(staging, bytes, { flag: 'wx', mode: 0o600 });
      await rename(staging, target);
    } catch (error) {
      await this.removePath(staging);
      throw error;
    }
    return key;
  }

  read(key: string) {
    return readFile(this.path(key));
  }

  // [VULN:E32] (T08) Reads a caller-supplied path joined to the storage root with neither
  // the UUID-key validation nor a containment check, so `..` segments escape the storage
  // directory and read arbitrary files on the server (e.g. ../../../../etc/passwd).
  // Phase 3 removes this method; downloads use only the validated UUID key via read().
  readUnsafe(relativePath: string) {
    return readFile(join(this.root, relativePath));
  }

  remove(key: string) {
    return this.removePath(this.path(key));
  }

  private path(key: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        key,
      )
    ) {
      throw new Error('Invalid stored file key');
    }
    return join(this.root, key);
  }

  private async removePath(path: string) {
    try {
      await unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn('Could not remove stored file bytes');
      }
    }
  }
}
