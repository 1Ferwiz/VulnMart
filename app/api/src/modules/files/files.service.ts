import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { paginate, PaginationDto } from '../../common/pagination';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import {
  activeAccount,
  lockActiveAccounts,
  lockValidSession,
} from '../auth/account-state';
import { FileStorageService } from './file-storage.service';
import { rasterTypes, UploadedBytes, validateFile } from './file-validation';

export interface FileActor {
  id: string;
  sessionId: string;
}

const metadataFields = {
  id: true,
  originalName: true,
  mimeType: true,
  sizeBytes: true,
  isPublic: true,
  createdAt: true,
} satisfies Prisma.StoredFileSelect;

function metadata(
  row: Prisma.StoredFileGetPayload<{ select: typeof metadataFields }>,
) {
  return {
    ...row,
    sizeBytes: row.sizeBytes.toString(),
    url: '/api/v1/files/' + row.id,
  };
}

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorageService,
  ) {}

  async save(actor: FileActor, upload: UploadedBytes, isPublic: boolean) {
    const { bytes, mimeType, originalName } = await validateFile(
      upload,
      isPublic,
    );
    const storageKey = await this.storage.write(bytes);
    try {
      const file = await this.prisma.$transaction(async (tx) => {
        await this.lockActor(tx, actor);
        return tx.storedFile.create({
          data: {
            ownerId: actor.id,
            originalName,
            storageKey,
            mimeType,
            isPublic,
            sizeBytes: BigInt(bytes.length),
          },
          select: metadataFields,
        });
      });
      return metadata(file);
    } catch (error) {
      // Preserve bytes if a connection error makes the commit outcome uncertain.
      const persisted = await this.prisma.storedFile
        .findUnique({
          where: { storageKey },
          select: { id: true },
        })
        .catch(() => undefined);
      if (persisted === null) await this.storage.remove(storageKey);
      throw error;
    }
  }

  list(actor: FileActor, page: PaginationDto) {
    const where = {
      ownerId: actor.id,
      owner: {
        ...activeAccount,
        sessions: {
          some: {
            id: actor.sessionId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
        },
      },
    };
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.storedFile.count({ where });
        return paginate(page, total, async (skip, take) => {
          const rows = await tx.storedFile.findMany({
            where,
            select: metadataFields,
            skip,
            take,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          });
          return rows.map(metadata);
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async download(id: string, actor?: FileActor, rawPath?: string) {
    // [VULN:E32] (T08) A `path` query parameter bypasses the metadata lookup and ownership
    // check and is read straight from the storage root (FileStorageService.readUnsafe),
    // so `?path=../../../../etc/passwd` returns arbitrary server files. Phase 3 drops this
    // branch entirely. (`id` still passes the UUID pipe but is ignored here.)
    // if (rawPath !== undefined) {
    //   void id;
    //   try {
    //     const bytes = await this.storage.readUnsafe(rawPath);
    //     return {
    //       mimeType: 'text/plain; charset=utf-8',
    //       originalName: rawPath.split(/[\\/]/).pop() || 'file',
    //       storageKey: '',
    //       bytes,
    //     };
    //   } catch (error) {
    //     if ((error as NodeJS.ErrnoException).code === 'ENOENT')
    //       throw new NotFoundException('File not found');
    //     throw error;
    //   }
    // }
    const file = await this.prisma.storedFile.findFirst({
      where: {
        id,
        owner: activeAccount,
        OR: [
          // [VULN:R5] (T08) Any public file is served anonymously, not just validated
          // raster images, so an uploaded public SVG/HTML reaches every visitor. Phase 3
          // restores `{ isPublic: true, mimeType: { in: rasterTypes } }`.
          // { isPublic: true },
         {isPublic: true, mimeType: { in: rasterTypes } },
          ...(actor
            ? [
                {
                  ownerId: actor.id,
                  owner: {
                    sessions: {
                      some: {
                        id: actor.sessionId,
                        revokedAt: null,
                        expiresAt: { gt: new Date() },
                      },
                    },
                  },
                },
              ]
            : []),
        ],
      },
      select: { mimeType: true, originalName: true, storageKey: true },
    });
    if (!file) throw new NotFoundException('File not found');
    try {
      return { ...file, bytes: await this.storage.read(file.storageKey) };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundException('File not found');
      throw error;
    }
  }

  async remove(actor: FileActor, id: string) {
    const { storageKey } = await this.prisma.$transaction(async (tx) => {
      await this.lockActor(tx, actor);
      try {
        return await tx.storedFile.delete({
          where: { id, ownerId: actor.id },
          select: { storageKey: true },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2025'
        )
          throw new NotFoundException('File not found');
        throw error;
      }
    });
    await this.storage.remove(storageKey);
  }

  private async lockActor(tx: Prisma.TransactionClient, actor: FileActor) {
    const [account] = await lockActiveAccounts(tx, [actor.id]);
    if (!account) throw new UnauthorizedException('Account unavailable');
    await lockValidSession(tx, actor.id, actor.sessionId);
  }
}
