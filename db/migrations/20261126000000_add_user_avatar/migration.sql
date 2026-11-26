CREATE TABLE "UserAvatar" (
    "userId" UUID NOT NULL,
    "bytes" BYTEA NOT NULL,
    CONSTRAINT "UserAvatar_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "UserAvatar_bytes_size" CHECK (octet_length("bytes") BETWEEN 1 AND 524288),
    CONSTRAINT "UserAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
