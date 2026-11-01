import { Injectable } from '@nestjs/common';
import { PrismaService } from '@shared/prisma/prisma.service';

/**
 * Wraps Prisma for the Identity context (Rule 5/7). Other contexts reference users by
 * `userId` only (logical ref) — they never query these tables (Rule 8).
 */
@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      include: { credential: true },
    });
  }

  findById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async createWithCredential(input: {
    email: string;
    displayName: string;
    passwordHash: string;
  }) {
    return this.prisma.user.create({
      data: {
        email: input.email,
        displayName: input.displayName,
        credential: { create: { passwordHash: input.passwordHash } },
      },
    });
  }

  findByGoogleId(googleId: string) {
    return this.prisma.user.findUnique({ where: { googleId } });
  }

  createGoogleUser(input: {
    email: string;
    displayName: string;
    googleId: string;
    avatarUrl?: string;
  }) {
    // Google verified the email → mark verified, no password credential.
    return this.prisma.user.create({
      data: { ...input, emailVerified: true },
    });
  }

  linkGoogle(id: string, googleId: string, avatarUrl?: string) {
    return this.prisma.user.update({
      where: { id },
      data: { googleId, emailVerified: true, ...(avatarUrl ? { avatarUrl } : {}) },
    });
  }

  markEmailVerified(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { emailVerified: true },
    });
  }

  // ── email tokens (verification) ──────────────────────────
  createEmailToken(input: {
    userId: string;
    tokenHash: string;
    type?: 'VERIFY' | 'PASSWORD_RESET';
    expiresAt: Date;
  }) {
    return this.prisma.emailToken.create({
      data: {
        userId: input.userId,
        tokenHash: input.tokenHash,
        type: input.type ?? 'VERIFY',
        expiresAt: input.expiresAt,
      },
    });
  }

  findEmailToken(tokenHash: string) {
    return this.prisma.emailToken.findUnique({ where: { tokenHash } });
  }

  consumeEmailToken(id: string) {
    return this.prisma.emailToken.update({
      where: { id },
      data: { usedAt: new Date() },
    });
  }

  findLatestEmailToken(userId: string, type: 'VERIFY' | 'PASSWORD_RESET') {
    return this.prisma.emailToken.findFirst({
      where: { userId, type },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Password reset: set the new hash (creating a credential for Google-only users), burn the
   * token, revoke every session so stolen refresh tokens die, and mark the email verified —
   * the user just proved they control the inbox.
   */
  resetPassword(input: { userId: string; passwordHash: string }) {
    const now = new Date();
    return this.prisma.$transaction([
      this.prisma.credential.upsert({
        where: { userId: input.userId },
        create: { userId: input.userId, passwordHash: input.passwordHash },
        update: { passwordHash: input.passwordHash },
      }),
      this.prisma.emailToken.updateMany({
        where: { userId: input.userId, type: 'PASSWORD_RESET', usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.session.updateMany({
        where: { userId: input.userId, revokedAt: null },
        data: { revokedAt: now },
      }),
      this.prisma.user.update({
        where: { id: input.userId },
        data: { emailVerified: true },
      }),
    ]);
  }

  updateProfile(id: string, data: { displayName?: string; phone?: string }) {
    return this.prisma.user.update({ where: { id }, data });
  }

  createSession(input: {
    id: string; // must match the sessionId encoded in the refresh JWT (sid claim)
    userId: string;
    refreshHash: string;
    expiresAt: Date;
    userAgent?: string;
    ip?: string;
  }) {
    return this.prisma.session.create({ data: input });
  }

  findSession(id: string) {
    return this.prisma.session.findUnique({ where: { id } });
  }

  rotateSession(id: string, refreshHash: string, expiresAt: Date) {
    return this.prisma.session.update({
      where: { id },
      data: { refreshHash, expiresAt },
    });
  }

  revokeSession(id: string) {
    return this.prisma.session.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  upsertDeviceToken(userId: string, token: string, platform: string) {
    return this.prisma.deviceToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, lastSeenAt: new Date() },
    });
  }
}
