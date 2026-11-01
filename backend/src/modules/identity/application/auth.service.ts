import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { UserRepository } from '../infrastructure/user.repository';
import { GoogleVerifier } from '../infrastructure/google-verifier';
import { AppConfig } from '@shared/config/config.module';
import { PrismaService } from '@shared/prisma/prisma.service';
import { OutboxRepository } from '@shared/outbox/outbox.repository';
import { makeEvent } from '@shared/events/domain-event.envelope';
import { EVENTS } from '@shared/events/event-names';
import {
  BusinessRuleError,
  ConflictError,
  UnauthenticatedError,
  NotFoundError,
} from '@shared/common/errors/domain-error';
import { AuthUser } from '@shared/common/decorators/current-user.decorator';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

const RESET_TTL_MS = 60 * 60 * 1000; // 1h
const RESET_COOLDOWN_MS = 60 * 1000;

interface RefreshClaims {
  sub: string;
  sid: string; // session id
}

/**
 * Authentication use-cases (Section 13). Argon2id password hashing, JWT access tokens,
 * and rotating refresh tokens persisted as a hash in identity.Session (never plaintext).
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
    private readonly google: GoogleVerifier,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxRepository,
  ) {}

  async register(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<{ user: PublicUser; tokens: TokenPair }> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) throw new ConflictError('Email already registered');

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });
    const user = await this.users.createWithCredential({
      email: input.email,
      displayName: input.displayName,
      passwordHash,
    });
    await this.sendVerificationEmail(user.id, user.email, user.displayName);
    const tokens = await this.issueTokens(this.toAuthUser(user));
    return { user: this.toPublic(user), tokens };
  }

  /** Google sign-in: verify the ID token, then find-or-create the federated user. */
  async googleSignIn(input: {
    idToken: string;
    userAgent?: string;
    ip?: string;
  }): Promise<{ user: PublicUser; tokens: TokenPair }> {
    const profile = await this.google.verify(input.idToken);

    let user = await this.users.findByGoogleId(profile.googleId);
    if (!user) {
      // Link to an existing email account if one exists, else create a new one.
      const byEmail = await this.users.findByEmail(profile.email);
      if (byEmail) {
        user = await this.users.linkGoogle(
          byEmail.id,
          profile.googleId,
          profile.picture,
        );
      } else {
        user = await this.users.createGoogleUser({
          email: profile.email,
          displayName: profile.name,
          googleId: profile.googleId,
          avatarUrl: profile.picture,
        });
      }
    }

    const tokens = await this.issueTokens(this.toAuthUser(user), {
      userAgent: input.userAgent,
      ip: input.ip,
    });
    return { user: this.toPublic(user), tokens };
  }

  // ── email verification ───────────────────────────────────
  /** Creates a single-use token and emails a verification link (via the Notifications context). */
  async sendVerificationEmail(
    userId: string,
    email: string,
    displayName: string,
  ): Promise<void> {
    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h
    const verifyUrl = `${this.config.frontendUrl}/verify-email?token=${rawToken}`;

    try {
      await this.prisma.runTransaction(async (tx) => {
        await tx.emailToken.create({
          data: { userId, tokenHash, type: 'VERIFY', expiresAt },
        });
        await this.outbox.append(tx, [
          makeEvent({
            eventType: EVENTS.NOTIFICATION_DISPATCH_REQUESTED,
            aggregateType: 'User',
            aggregateId: userId,
            userId,
            payload: {
              userId,
              channel: 'EMAIL',
              templateId: 'verify_email',
              dedupeKey: `verify:${tokenHash.slice(0, 16)}`,
              data: { displayName, verifyUrl, email },
            },
          }),
        ]);
      });
    } catch (e) {
      // Don't fail registration if the email can't be queued — user can resend.
      this.logger.error(`Failed to queue verification email for ${email}`, e as Error);
    }
  }

  async verifyEmail(rawToken: string): Promise<{ verified: boolean }> {
    const tokenHash = this.hashToken(rawToken);
    const token = await this.users.findEmailToken(tokenHash);
    if (!token || token.type !== 'VERIFY') {
      throw new BusinessRuleError('Invalid verification link');
    }
    if (token.usedAt) {
      return { verified: true }; // idempotent — already verified
    }
    if (token.expiresAt < new Date()) {
      throw new BusinessRuleError('This verification link has expired');
    }
    await this.users.markEmailVerified(token.userId);
    await this.users.consumeEmailToken(token.id);
    return { verified: true };
  }

  async resendVerification(userId: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundError('User', userId);
    if (user.emailVerified) return;
    await this.sendVerificationEmail(user.id, user.email, user.displayName);
  }

  // ── password reset ───────────────────────────────────────
  /**
   * Emails a single-use reset link (1h). Always resolves the same way whether or not the
   * account exists, so the endpoint can't be used to enumerate emails. A short cooldown stops
   * the endpoint being used to spam an inbox; issuing a new link invalidates older ones.
   */
  async forgotPassword(email: string): Promise<void> {
    const user = await this.users.findByEmail(email.trim());
    if (!user) return;

    const latest = await this.users.findLatestEmailToken(user.id, 'PASSWORD_RESET');
    if (latest && Date.now() - latest.createdAt.getTime() < RESET_COOLDOWN_MS) return;

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TTL_MS);
    const resetUrl = `${this.config.frontendUrl}/reset-password?token=${rawToken}`;

    try {
      await this.prisma.runTransaction(async (tx) => {
        await tx.emailToken.updateMany({
          where: { userId: user.id, type: 'PASSWORD_RESET', usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.emailToken.create({
          data: { userId: user.id, tokenHash, type: 'PASSWORD_RESET', expiresAt },
        });
        await this.outbox.append(tx, [
          makeEvent({
            eventType: EVENTS.NOTIFICATION_DISPATCH_REQUESTED,
            aggregateType: 'User',
            aggregateId: user.id,
            userId: user.id,
            payload: {
              userId: user.id,
              channel: 'EMAIL',
              templateId: 'password_reset',
              dedupeKey: `reset:${tokenHash.slice(0, 16)}`,
              data: { displayName: user.displayName, resetUrl, email: user.email },
            },
          }),
        ]);
      });
    } catch (e) {
      // Same response either way; log so ops can see delivery problems.
      this.logger.error(`Failed to queue password reset email for ${user.email}`, e as Error);
    }
  }

  async resetPassword(rawToken: string, password: string): Promise<{ reset: boolean }> {
    const token = await this.users.findEmailToken(this.hashToken(rawToken));
    if (!token || token.type !== 'PASSWORD_RESET') {
      throw new BusinessRuleError('This reset link is invalid');
    }
    if (token.usedAt) {
      throw new BusinessRuleError(
        'This reset link has already been used. Request a new one.',
      );
    }
    if (token.expiresAt < new Date()) {
      throw new BusinessRuleError('This reset link has expired. Request a new one.');
    }
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.users.resetPassword({ userId: token.userId, passwordHash });
    return { reset: true };
  }

  async login(input: {
    email: string;
    password: string;
    userAgent?: string;
    ip?: string;
  }): Promise<{ user: PublicUser; tokens: TokenPair }> {
    const user = await this.users.findByEmail(input.email);
    if (!user || !user.credential) throw new UnauthenticatedError('Invalid credentials');

    const ok = await argon2.verify(user.credential.passwordHash, input.password);
    if (!ok) throw new UnauthenticatedError('Invalid credentials');

    const tokens = await this.issueTokens(this.toAuthUser(user), {
      userAgent: input.userAgent,
      ip: input.ip,
    });
    return { user: this.toPublic(user), tokens };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    let claims: RefreshClaims;
    try {
      claims = await this.jwt.verifyAsync<RefreshClaims>(refreshToken, {
        secret: this.config.jwt.refreshSecret,
      });
    } catch {
      throw new UnauthenticatedError('Invalid refresh token');
    }

    const session = await this.users.findSession(claims.sid);
    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthenticatedError('Session expired');
    }
    // Rotation: the presented token must match the stored hash, else treat as reuse/theft.
    if (session.refreshHash !== this.hashToken(refreshToken)) {
      await this.users.revokeSession(session.id);
      throw new UnauthenticatedError('Refresh token reuse detected');
    }

    const user = await this.users.findById(claims.sub);
    if (!user) throw new UnauthenticatedError();

    return this.rotate(session.id, this.toAuthUser(user));
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const claims = await this.jwt.verifyAsync<RefreshClaims>(refreshToken, {
        secret: this.config.jwt.refreshSecret,
      });
      await this.users.revokeSession(claims.sid);
    } catch {
      // logout is best-effort; an invalid token is already "logged out"
    }
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundError('User', userId);
    return this.toPublic(user);
  }

  async updateProfile(
    userId: string,
    data: { displayName?: string; phone?: string },
  ): Promise<PublicUser> {
    const user = await this.users.updateProfile(userId, data);
    return this.toPublic(user);
  }

  async registerDevice(
    userId: string,
    token: string,
    platform: string,
  ): Promise<void> {
    await this.users.upsertDeviceToken(userId, token, platform);
  }

  // ── token helpers ──────────────────────────────────────────────
  private async issueTokens(
    user: AuthUser,
    meta?: { userAgent?: string; ip?: string },
  ): Promise<TokenPair> {
    const sessionId = randomUUID();
    const refreshToken = await this.signRefresh(user.userId, sessionId);
    const expiresAt = new Date(Date.now() + this.config.jwt.refreshTtl * 1000);
    await this.users.createSession({
      id: sessionId, // persist with the SAME id encoded in the refresh JWT
      userId: user.userId,
      refreshHash: this.hashToken(refreshToken),
      expiresAt,
      userAgent: meta?.userAgent,
      ip: meta?.ip,
    });
    const accessToken = await this.signAccess(user);
    return {
      accessToken,
      refreshToken,
      expiresIn: this.config.jwt.accessTtl,
    };
  }

  private async rotate(sessionId: string, user: AuthUser): Promise<TokenPair> {
    const refreshToken = await this.signRefresh(user.userId, sessionId);
    const expiresAt = new Date(Date.now() + this.config.jwt.refreshTtl * 1000);
    await this.users.rotateSession(
      sessionId,
      this.hashToken(refreshToken),
      expiresAt,
    );
    const accessToken = await this.signAccess(user);
    return { accessToken, refreshToken, expiresIn: this.config.jwt.accessTtl };
  }

  private signAccess(user: AuthUser): Promise<string> {
    return this.jwt.signAsync(
      { sub: user.userId, email: user.email, role: user.role },
      {
        secret: this.config.jwt.accessSecret,
        expiresIn: this.config.jwt.accessTtl,
      },
    );
  }

  private signRefresh(userId: string, sessionId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, sid: sessionId },
      {
        secret: this.config.jwt.refreshSecret,
        expiresIn: this.config.jwt.refreshTtl,
      },
    );
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private toAuthUser(user: {
    id: string;
    email: string;
    role: string;
  }): AuthUser {
    return {
      userId: user.id,
      email: user.email,
      role: user.role as AuthUser['role'],
    };
  }

  private toPublic(user: {
    id: string;
    email: string;
    displayName: string;
    phone: string | null;
    emailVerified: boolean;
    avatarUrl: string | null;
    createdAt: Date;
  }): PublicUser {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      phone: user.phone,
      emailVerified: user.emailVerified,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt.toISOString(),
    };
  }
}

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  phone: string | null;
  emailVerified: boolean;
  avatarUrl: string | null;
  createdAt: string;
}
