import { Role } from '@prisma/client';
import type { Prisma } from '@prisma/client';

import { activeAccount } from '../auth/account-state';

export const publicProduct = {
  isActive: true,
  seller: { role: Role.SELLER, ...activeAccount },
} satisfies Prisma.ProductWhereInput;
