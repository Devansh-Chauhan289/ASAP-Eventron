import { Injectable, Logger } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import { AppConfig } from '@shared/config/config.module';
import {
  BusinessRuleError,
  UnauthenticatedError,
} from '@shared/common/errors/domain-error';

export interface GoogleProfile {
  googleId: string; // the stable Google subject id
  email: string;
  emailVerified: boolean;
  name: string;
  picture?: string;
}

/**
 * Verifies a Google ID token (the credential the frontend's Google Identity Services returns)
 * against Google's public keys. We never trust the client's claims directly — the token's
 * signature + audience are validated server-side (Section 13).
 */
@Injectable()
export class GoogleVerifier {
  private readonly logger = new Logger(GoogleVerifier.name);
  private readonly client?: OAuth2Client;
  readonly enabled: boolean;

  constructor(private readonly config: AppConfig) {
    const clientId = this.config.google.clientId;
    this.enabled = !!clientId;
    if (this.enabled) this.client = new OAuth2Client(clientId);
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    if (!this.enabled || !this.client) {
      throw new BusinessRuleError(
        'Google sign-in is not configured on this server',
      );
    }
    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.config.google.clientId,
      });
      const p = ticket.getPayload();
      if (!p || !p.sub || !p.email) {
        throw new UnauthenticatedError('Invalid Google token');
      }
      return {
        googleId: p.sub,
        email: p.email,
        emailVerified: p.email_verified ?? false,
        name: p.name ?? p.email.split('@')[0] ?? p.email,
        picture: p.picture,
      };
    } catch (e) {
      if (e instanceof BusinessRuleError) throw e;
      this.logger.warn(`Google token verification failed: ${(e as Error).message}`);
      throw new UnauthenticatedError('Could not verify Google sign-in');
    }
  }
}
