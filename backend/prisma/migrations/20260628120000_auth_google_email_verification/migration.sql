-- CreateEnum
CREATE TYPE "identity"."EmailTokenType" AS ENUM ('VERIFY', 'PASSWORD_RESET');

-- AlterTable
ALTER TABLE "identity"."User" ADD COLUMN     "avatarUrl" TEXT,
ADD COLUMN     "emailVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "googleId" TEXT;

-- CreateTable
CREATE TABLE "identity"."EmailToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "identity"."EmailTokenType" NOT NULL DEFAULT 'VERIFY',
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailToken_tokenHash_key" ON "identity"."EmailToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailToken_userId_type_idx" ON "identity"."EmailToken"("userId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleId_key" ON "identity"."User"("googleId");

-- AddForeignKey
ALTER TABLE "identity"."EmailToken" ADD CONSTRAINT "EmailToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "identity"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

