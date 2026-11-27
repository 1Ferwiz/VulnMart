import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiExtension,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import type { ApiResponseOptions, SchemaObject } from '@nestjs/swagger';
import { OrderStatus, Role, WalletTransactionType } from '@prisma/client';
import {
  AdminAuditAction,
  AdminAuditEntity,
} from '../modules/admin/admin-audit.types';
import { settingKeys } from '../modules/settings/setting-values';

const string = { type: 'string' } as const;
const uuid = { type: 'string', format: 'uuid' } as const;
const date = { type: 'string', format: 'date-time' } as const;
const integer = { type: 'integer' } as const;
const boolean = { type: 'boolean' } as const;
const money = { type: 'string', example: '12.50' } as const;
const role = {
  type: 'string',
  enum: Object.values(Role),
} satisfies SchemaObject;
const binary = { type: 'string', format: 'binary' } as const;
const array = (items: SchemaObject): SchemaObject => ({ type: 'array', items });
const nullable = (schema: SchemaObject): SchemaObject => ({
  ...schema,
  nullable: true,
});

function object(
  properties: Record<string, SchemaObject>,
  required = Object.keys(properties),
): SchemaObject {
  return { type: 'object', properties, required };
}

const pagination = object({
  page: integer,
  limit: integer,
  total: integer,
  totalPages: integer,
});
const paginated = (item: SchemaObject, extra?: Record<string, SchemaObject>) =>
  object({ data: array(item), pagination, ...extra });
const dataList = (item: SchemaObject) => object({ data: array(item) });

const account = {
  id: uuid,
  username: string,
  email: { ...string, format: 'email' },
  role,
};
const dates = { createdAt: date, updatedAt: date };
const profile = object({ ...account, avatarUrl: nullable(string) });
const user = object({
  ...account,
  ...dates,
  avatarUrl: nullable(string),
  isBanned: boolean,
  deletedAt: nullable(date),
});
const audit = object({
  id: uuid,
  actorId: nullable(uuid),
  actor: nullable(object({ id: uuid, username: string })),
  action: { ...string, enum: Object.values(AdminAuditAction) },
  entityType: { ...string, enum: Object.values(AdminAuditEntity) },
  entityId: nullable(string),
  details: {},
  ipAddress: nullable(string),
  createdAt: date,
});
const setting = object({
  key: { ...string, enum: settingKeys },
  value: {},
  description: nullable(string),
  updatedAt: date,
  editable: boolean,
});
const category = object({
  id: uuid,
  name: string,
  description: nullable(string),
  ...dates,
  productCount: integer,
});
const rating = {
  averageRating: { type: 'number', nullable: true },
  reviewCount: integer,
} satisfies Record<string, SchemaObject>;
const product = {
  id: uuid,
  name: string,
  description: string,
  price: money,
  stock: integer,
  isActive: boolean,
  imageUrl: nullable(string),
  ...dates,
  category: object({ id: uuid, name: string }),
  ...rating,
};
const publicProduct = object({
  ...product,
  seller: object({ id: uuid, username: string }),
});
const ownedProduct = object({ ...product, sellerId: uuid, categoryId: uuid });
const review = object({
  id: uuid,
  productId: uuid,
  rating: integer,
  body: string,
  ...dates,
  author: object({ id: nullable(uuid), username: string }),
});
const order = {
  id: uuid,
  status: { ...string, enum: Object.values(OrderStatus) },
  subtotal: money,
  discountTotal: money,
  total: money,
  currency: string,
  ...dates,
  paidAt: nullable(date),
};
const orderItem = object({
  id: uuid,
  productId: uuid,
  productName: string,
  quantity: integer,
  unitPrice: money,
  lineTotal: money,
});
const ledgerEntry = object({
  id: uuid,
  type: { ...string, enum: Object.values(WalletTransactionType) },
  amount: money,
  description: nullable(string),
  referenceId: nullable(string),
  createdAt: date,
});
const file = object({
  id: uuid,
  originalName: string,
  mimeType: string,
  sizeBytes: { ...string, pattern: '^\\d+$' },
  isPublic: boolean,
  createdAt: date,
  url: string,
});

export const responseSchemas = {
  diagnostic: object({ message: string, userCount: integer }),
  message: object({ message: string }),
  registration: object({ ...account, createdAt: date }),
  login: object({ user: object(account), expiresAt: date, returnTo: string }, [
    'user',
    'expiresAt',
  ]),
  currentAccount: object({
    user: {
      ...object(
        { ...account, avatarUrl: nullable(string) },
        Object.keys(account),
      ),
      additionalProperties: true,
    },
  }),
  profile: object({ user: profile }),
  avatar: object({ avatarUrl: string }),
  users: paginated(user),
  user,
  audit: paginated(audit),
  setting,
  settings: dataList(setting),
  publicSettings: object({
    branding: object({ name: string, tagline: string }),
    currency: object({ code: string, symbol: string }),
    registration: object({ enabled: boolean }),
    maintenance: object({ enabled: boolean }),
  }),
  dashboard: object({
    users: object({
      total: integer,
      active: integer,
      banned: integer,
      deleted: integer,
      byRole: object({ CUSTOMER: integer, SELLER: integer, ADMIN: integer }),
    }),
    products: object({ total: integer, active: integer }),
    orders: object({ total: integer }),
  }),
  category,
  categories: dataList(category),
  publicProduct,
  publicProducts: paginated(publicProduct),
  ownedProduct,
  ownedProducts: paginated(ownedProduct),
  review,
  reviews: paginated(review, {
    summary: object({
      ...rating,
      distribution: object({
        1: integer,
        2: integer,
        3: integer,
        4: integer,
        5: integer,
      }),
    }),
  }),
  cart: object({
    id: uuid,
    items: array(
      object({
        productId: uuid,
        name: string,
        imageUrl: nullable(string),
        unitPrice: money,
        quantity: integer,
        stock: integer,
        available: boolean,
        lineSubtotal: money,
      }),
    ),
    subtotal: money,
  }),
  order: object(order),
  orders: paginated(object(order)),
  orderDetail: object({
    ...order,
    items: array(orderItem),
    coupon: nullable(object({ code: string })),
  }),
  wallet: object({
    id: uuid,
    balance: money,
    currency: string,
    transactions: paginated(ledgerEntry),
  }),
  transfer: object({
    referenceId: uuid,
    amount: money,
    currency: string,
    balance: money,
  }),
  imported: object({ imported: integer }),
  file,
  files: paginated(file),
};

const errorSchema = object(
  {
    statusCode: integer,
    message: { oneOf: [string, array(string)] },
    error: string,
  },
  ['statusCode', 'message'],
);

const errors: Record<number, string> = {
  400: 'Invalid request',
  401: 'Authentication failed or session unavailable',
  403: 'Request disallowed',
  404: 'Resource unavailable',
  409: 'Conflict with current state',
  413: 'Payload too large',
  415: 'Unsupported media type',
  429: 'Rate limit reached',
  502: 'Upstream response rejected',
  503: 'Service unavailable',
  504: 'Upstream request timed out',
};

interface Contract {
  summary: string;
  status?: number;
  schema?: SchemaObject;
  response?: Omit<ApiResponseOptions, 'status' | 'description'>;
  auth?: 'session' | 'optional';
  roles?: Role[];
  origin?: boolean;
  maintenance?: boolean;
  uuidParam?: string;
  description?: string;
  deprecated?: boolean;
  errors?: number[];
}

export function ApiContract({
  summary,
  status = 200,
  schema,
  response,
  auth,
  roles,
  origin,
  maintenance,
  uuidParam,
  description,
  deprecated,
  errors: statusCodes = [],
}: Contract) {
  const notes = [
    description,
    roles && `Active role required: ${roles.join(', ')}.`,
    origin && 'A trusted Origin is required. Browsers send it automatically.',
    maintenance && 'Unavailable during marketplace maintenance.',
  ]
    .filter(Boolean)
    .join(' ');
  return applyDecorators(
    ApiOperation({
      summary,
      description: notes || undefined,
      deprecated,
      ...(auth === 'optional'
        ? { security: [{}, { session: [] }] }
        : auth || roles
          ? { security: [{ session: [] }] }
          : {}),
    }),
    ApiResponse({
      status,
      description: status === 204 ? 'No content' : 'Success',
      ...(schema && { schema }),
      ...response,
    }),
    ...statusCodes.map((code) =>
      ApiResponse({
        status: code,
        description: errors[code],
        schema: errorSchema,
      }),
    ),
    ...(roles ? [ApiExtension('x-required-roles', roles)] : []),
    ...(origin ? [ApiExtension('x-origin-required', true)] : []),
    ...(uuidParam
      ? [ApiParam({ name: uuidParam, required: true, schema: uuid })]
      : []),
  );
}

export function ApiFileBody(field: string, visibility = false) {
  return applyDecorators(
    ApiConsumes('multipart/form-data'),
    ApiBody({
      required: true,
      schema: object(
        {
          [field]: binary,
          ...(visibility && {
            isPublic: { ...string, enum: ['true', 'false'], default: 'false' },
          }),
        },
        [field],
      ),
    }),
  );
}

export const binaryContent = (...types: string[]) =>
  Object.fromEntries(types.map((type) => [type, { schema: binary }]));

export const csvResponse = {
  content: binaryContent('text/csv'),
  headers: { 'Content-Disposition': { schema: string } },
};
