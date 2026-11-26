import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../../../infrastructure/database/prisma.service';
import { activeAccount, lockActiveAccount } from '../account-state';

export const avatarUploadLimit = 2 * 1024 * 1024;
const avatarUrl = '/api/v1/auth/me/avatar';
const pngSignature = Buffer.from('89504e470d0a1a0a', 'hex');
const jpegSignature = Buffer.from('ffd8ff', 'hex');

@Injectable()
export class AvatarService {
  constructor(private readonly prisma: PrismaService) {}

  async replace(userId: string, upload: Buffer) {
    if (
      !upload.subarray(0, 8).equals(pngSignature) &&
      !upload.subarray(0, 3).equals(jpegSignature) &&
      !(
        upload.toString('ascii', 0, 4) === 'RIFF' &&
        upload.toString('ascii', 8, 12) === 'WEBP'
      )
    ) {
      throw new UnsupportedMediaTypeException(
        'Choose a JPEG, PNG or WebP image',
      );
    }

    let bytes: Uint8Array<ArrayBuffer>;
    try {
      const normalized = await sharp(upload, {
        limitInputPixels: 4096 * 4096,
        failOn: 'warning',
      })
        .autoOrient()
        .resize(256, 256, { fit: 'inside', withoutEnlargement: true })
        .webp()
        .timeout({ seconds: 5 })
        .toBuffer();
      bytes = new Uint8Array(normalized);
    } catch {
      throw new BadRequestException(
        'Avatar could not be decoded within the image limits',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (!(await lockActiveAccount(tx, userId))) {
        throw new UnauthorizedException('Account unavailable');
      }
      await tx.userAvatar.upsert({
        where: { userId },
        create: { userId, bytes },
        update: { bytes },
      });
      await tx.user.update({ where: { id: userId }, data: { avatarUrl } });
    });

    return { avatarUrl };
  }

  async read(userId: string): Promise<Buffer> {
    const avatar = await this.prisma.userAvatar.findUnique({
      where: { userId, user: activeAccount },
      select: { bytes: true },
    });
    if (!avatar) throw new NotFoundException('Avatar not found');
    return Buffer.from(avatar.bytes);
  }
}
