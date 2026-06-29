import { Injectable, Logger } from '@nestjs/common';
import sgMail from '@sendgrid/mail';
import { AppConfig } from '@shared/config/config.module';
import { assertNotInTransaction } from '@shared/prisma/tx-context';

/**
 * SendGrid email adapter (Section 12). If no API key is configured (local dev), it logs the
 * message instead of sending — so the booking flow works end-to-end without external email.
 */
@Injectable()
export class SendgridAdapter {
  private readonly logger = new Logger(SendgridAdapter.name);
  private readonly enabled: boolean;

  constructor(private readonly config: AppConfig) {
    const key = this.config.sendgrid.apiKey;
    // Real SendGrid keys are `SG.<~66 chars>`. A short/placeholder key (e.g. "SG.xxx")
    // is treated as "not configured" → dev logging instead of a doomed 401 call.
    this.enabled = !!key && key.startsWith('SG.') && key.length >= 40;
    if (this.enabled) sgMail.setApiKey(key);
    else this.logger.warn('SendGrid not configured — emails will be logged, not sent.');
  }

  async send(input: {
    to: string;
    subject: string;
    text: string;
  }): Promise<{ ok: boolean; response: Record<string, unknown> }> {
    assertNotInTransaction('SendGrid.send');
    if (!this.enabled) {
      // Dev mode (no SendGrid key): log the full message so links (e.g. email verification)
      // are usable locally without a real mail server.
      this.logger.log(
        `[email:dev] to=${input.to} subject="${input.subject}"\n${input.text}`,
      );
      return { ok: true, response: { dev: true } };
    }
    try {
      const [res] = await sgMail.send({
        to: input.to,
        from: this.config.sendgrid.fromEmail,
        subject: input.subject,
        text: input.text,
      });
      return { ok: res.statusCode < 300, response: { status: res.statusCode } };
    } catch (e) {
      this.logger.error('SendGrid send failed', e as Error);
      return { ok: false, response: { error: (e as Error).message } };
    }
  }
}
