-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "StoredFile" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "originalName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "details" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteSetting" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoredFile_storageKey_key" ON "StoredFile"("storageKey");

-- CreateIndex
CREATE INDEX "StoredFile_ownerId_idx" ON "StoredFile"("ownerId");

-- CreateIndex
CREATE INDEX "StoredFile_isPublic_idx" ON "StoredFile"("isPublic");

-- CreateIndex
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SiteSetting_key_key" ON "SiteSetting"("key");

-- AddForeignKey
ALTER TABLE "StoredFile" ADD CONSTRAINT "StoredFile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ==================================================
-- Catalog integrity constraints
-- ==================================================

ALTER TABLE "Product"
ADD CONSTRAINT "Product_price_check"
CHECK ("price" >= 0);

ALTER TABLE "Product"
ADD CONSTRAINT "Product_stock_check"
CHECK ("stock" >= 0);

ALTER TABLE "Review"
ADD CONSTRAINT "Review_rating_check"
CHECK ("rating" BETWEEN 1 AND 5);


-- ==================================================
-- Cart integrity constraints
-- ==================================================

ALTER TABLE "CartItem"
ADD CONSTRAINT "CartItem_quantity_check"
CHECK ("quantity" > 0);


-- ==================================================
-- Order integrity constraints
-- ==================================================

ALTER TABLE "Order"
ADD CONSTRAINT "Order_amounts_check"
CHECK (
    "subtotal" >= 0
    AND "discountTotal" >= 0
    AND "total" >= 0
    AND "discountTotal" <= "subtotal"
    AND "total" = "subtotal" - "discountTotal"
);

ALTER TABLE "OrderItem"
ADD CONSTRAINT "OrderItem_quantity_check"
CHECK ("quantity" > 0);

ALTER TABLE "OrderItem"
ADD CONSTRAINT "OrderItem_amounts_check"
CHECK (
    "unitPrice" >= 0
    AND "lineTotal" >= 0
    AND "lineTotal" = "unitPrice" * "quantity"
);


-- ==================================================
-- Coupon integrity constraints
-- ==================================================

ALTER TABLE "Coupon"
ADD CONSTRAINT "Coupon_discountValue_check"
CHECK (
    "discountValue" > 0
    AND (
        "discountType" <> 'PERCENTAGE'
        OR "discountValue" <= 100
    )
);

ALTER TABLE "Coupon"
ADD CONSTRAINT "Coupon_maxUses_check"
CHECK ("maxUses" IS NULL OR "maxUses" > 0);

ALTER TABLE "Coupon"
ADD CONSTRAINT "Coupon_usedCount_check"
CHECK ("usedCount" >= 0);


-- ==================================================
-- Wallet integrity constraints
-- ==================================================

ALTER TABLE "Wallet"
ADD CONSTRAINT "Wallet_balance_check"
CHECK ("balance" >= 0);

ALTER TABLE "WalletTransaction"
ADD CONSTRAINT "WalletTransaction_amount_check"
CHECK ("amount" > 0);


-- ==================================================
-- File integrity constraints
-- ==================================================

ALTER TABLE "StoredFile"
ADD CONSTRAINT "StoredFile_sizeBytes_check"
CHECK ("sizeBytes" >= 0);
