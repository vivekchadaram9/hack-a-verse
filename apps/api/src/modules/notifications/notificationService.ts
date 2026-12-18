import nodemailer from 'nodemailer';
import { AppConfig } from '../../config/env';
import { logger } from '../../shared/logger';

export interface OutboxMessage {
  id: string;
  to: string;
  subject: string;
  kind: 'OTP_EMAIL' | 'INVITE_EMAIL' | 'TEST_EMAIL';
  otp_preview?: string;
  invite_url?: string;
  delivery_status: 'SENT_SMTP' | 'SMTP_FAILED' | 'DEV_OUTBOX_ONLY';
  error_message?: string;
  created_at: string;
}

export interface InvitationEmailParams {
  to: string;
  candidateName: string;
  campaignTitle: string;
  organisationName: string;
  inviteUrl: string;
  expiresAt: Date;
}

export interface SmtpRuntimeConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface EmailSendResult {
  delivered: boolean;
  status: OutboxMessage['delivery_status'];
  error?: string;
}

export interface INotificationService {
  sendOtpEmail(
    to: string,
    candidateName: string,
    campaignTitle: string,
    otpCode: string
  ): Promise<EmailSendResult>;
  sendInvitationEmail(params: InvitationEmailParams): Promise<EmailSendResult>;
  sendTestEmail(to: string): Promise<{ delivered: boolean; message: string }>;
  verifyStartup?(): Promise<void>;
  configureSmtp(smtp: SmtpRuntimeConfig): Promise<void>;
  getSmtpStatus(): {
    configured: boolean;
    host: string;
    port: number;
    secure: boolean;
    user_masked: string;
    from: string;
    last_error?: string;
  };
  getDevOutbox(): OutboxMessage[];
  clearDevOutbox(): void;
}

function maskUser(user?: string): string {
  if (!user) return '';
  const [local, domain] = user.split('@');
  if (!domain) return `${user.slice(0, 2)}***`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export class NotificationService implements INotificationService {
  private transporter: nodemailer.Transporter | null = null;
  private readonly devOutbox: OutboxMessage[] = [];
  private smtpConfig: SmtpRuntimeConfig;
  private readonly enableDevOutbox: boolean;
  private lastError?: string;

  constructor(config: AppConfig) {
    this.enableDevOutbox = config.enableDevDemoRoutes;
    this.smtpConfig = {
      host: config.smtpHost ?? '',
      port: config.smtpPort,
      secure: config.smtpSecure,
      user: config.smtpUser ?? '',
      pass: config.smtpPass ?? '',
      from: config.smtpFrom,
    };
    this.rebuildTransporter();
  }

  private getFormattedFrom(): string {
    const rawFrom = (this.smtpConfig.from || '').trim();
    const user = (this.smtpConfig.user || '').trim();
    if (!rawFrom && user) {
      return `"WelHire Test Labs" <${user}>`;
    }
    if (rawFrom && !rawFrom.includes('@') && user.includes('@')) {
      return `"${rawFrom.replace(/"/g, '')}" <${user}>`;
    }
    return rawFrom || 'WelHire Test Labs <no-reply@welhire.local>';
  }

  private rebuildTransporter(): void {
    if (!this.smtpConfig.host) {
      this.transporter = null;
      return;
    }
    // Port 587 uses STARTTLS (secure: false); implicit TLS (secure: true) applies only to port 465.
    const effectiveSecure =
      Number(this.smtpConfig.port) === 587 ? false : Boolean(this.smtpConfig.secure);
    this.smtpConfig.secure = effectiveSecure;

    this.transporter = nodemailer.createTransport({
      host: this.smtpConfig.host,
      port: Number(this.smtpConfig.port) || 587,
      secure: effectiveSecure,
      ...(Number(this.smtpConfig.port) === 587 ? { requireTLS: true } : {}),
      ...(this.smtpConfig.user && this.smtpConfig.pass
        ? {
            auth: {
              user: this.smtpConfig.user,
              pass: this.smtpConfig.pass,
            },
          }
        : {}),
    });
  }

  async verifyStartup(): Promise<void> {
    if (!this.transporter) return;
    try {
      await this.transporter.verify();
      this.lastError = undefined;
      logger.info({ host: this.smtpConfig.host }, 'Nodemailer SMTP connection verified');
    } catch (err) {
      this.lastError = (err as Error).message;
      logger.warn(
        { host: this.smtpConfig.host, err: this.lastError },
        'Nodemailer SMTP startup verification failed — check credentials in apps/api/.env or /settings'
      );
    }
  }

  async configureSmtp(smtp: SmtpRuntimeConfig): Promise<void> {
    const normalized: SmtpRuntimeConfig = {
      ...smtp,
      port: Number(smtp.port) || 587,
      secure: Number(smtp.port) === 587 ? false : Boolean(smtp.secure),
    };
    const prev = { ...this.smtpConfig };
    this.smtpConfig = normalized;
    this.rebuildTransporter();
    if (this.transporter) {
      try {
        await this.transporter.verify();
        this.lastError = undefined;
      } catch (err) {
        this.lastError = (err as Error).message;
        // Restore previous valid settings if verify failed, while retaining error visibility
        if (prev.host) {
          this.smtpConfig = prev;
          this.rebuildTransporter();
        }
        throw err;
      }
    }
  }

  getSmtpStatus() {
    return {
      configured: Boolean(this.transporter && this.smtpConfig.host),
      host: this.smtpConfig.host,
      port: this.smtpConfig.port,
      secure: this.smtpConfig.secure,
      user_masked: maskUser(this.smtpConfig.user),
      from: this.getFormattedFrom(),
      ...(this.lastError ? { last_error: this.lastError } : {}),
    };
  }

  async sendOtpEmail(
    to: string,
    candidateName: string,
    campaignTitle: string,
    otpCode: string
  ): Promise<EmailSendResult> {
    const subject = `WelHire Test Labs Verification Code — ${campaignTitle}`;
    const text = [
      `Hello ${candidateName},`,
      '',
      `Your one-time verification code for "${campaignTitle}" is: ${otpCode}`,
      'This code expires in 10 minutes. Do not share it with anyone.',
      '',
      'If you did not request this code, you may safely ignore this email.',
    ].join('\n');

    let deliveryStatus: OutboxMessage['delivery_status'] = 'DEV_OUTBOX_ONLY';
    let errorMessage: string | undefined;

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from: this.getFormattedFrom(),
          to,
          subject,
          text,
        });
        deliveryStatus = 'SENT_SMTP';
        this.lastError = undefined;
      } catch (err) {
        deliveryStatus = 'SMTP_FAILED';
        errorMessage = (err as Error).message;
        this.lastError = errorMessage;
        logger.error({ err: errorMessage, to }, 'Nodemailer OTP SMTP delivery failed');
      }
    }

    if (this.enableDevOutbox) {
      this.devOutbox.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        to,
        subject,
        kind: 'OTP_EMAIL',
        otp_preview: otpCode,
        delivery_status: deliveryStatus,
        error_message: errorMessage,
        created_at: new Date().toISOString(),
      });
      if (this.devOutbox.length > 50) {
        this.devOutbox.length = 50;
      }
    }

    return {
      delivered: deliveryStatus === 'SENT_SMTP',
      status: deliveryStatus,
      ...(errorMessage ? { error: errorMessage } : {}),
    };
  }

  async sendInvitationEmail(params: InvitationEmailParams): Promise<EmailSendResult> {
    const subject = `Assessment Invitation: ${params.campaignTitle} (${params.organisationName} · WelHire Test Labs)`;
    const text = [
      `Hello ${params.candidateName},`,
      '',
      `You have been invited by ${params.organisationName} via WelHire Test Labs to complete "${params.campaignTitle}".`,
      `Open your unique assessment link: ${params.inviteUrl}`,
      `This link expires on ${params.expiresAt.toUTCString()}.`,
    ].join('\n');

    let deliveryStatus: OutboxMessage['delivery_status'] = 'DEV_OUTBOX_ONLY';
    let errorMessage: string | undefined;

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from: this.getFormattedFrom(),
          to: params.to,
          subject,
          text,
        });
        deliveryStatus = 'SENT_SMTP';
        this.lastError = undefined;
      } catch (err) {
        deliveryStatus = 'SMTP_FAILED';
        errorMessage = (err as Error).message;
        this.lastError = errorMessage;
        logger.error({ err: errorMessage, to: params.to }, 'Nodemailer invitation SMTP delivery failed');
      }
    }

    if (this.enableDevOutbox) {
      this.devOutbox.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        to: params.to,
        subject,
        kind: 'INVITE_EMAIL',
        invite_url: params.inviteUrl,
        delivery_status: deliveryStatus,
        error_message: errorMessage,
        created_at: new Date().toISOString(),
      });
      if (this.devOutbox.length > 50) {
        this.devOutbox.length = 50;
      }
    }

    return {
      delivered: deliveryStatus === 'SENT_SMTP',
      status: deliveryStatus,
      ...(errorMessage ? { error: errorMessage } : {}),
    };
  }

  async sendTestEmail(to: string): Promise<{ delivered: boolean; message: string }> {
    if (!this.transporter) {
      return {
        delivered: false,
        message: 'SMTP is not configured. Enter SMTP host, email, and password/app-password first.',
      };
    }
    try {
      await this.transporter.sendMail({
        from: this.getFormattedFrom(),
        to,
        subject: 'WelHire Test Labs — SMTP Verification Test',
        text: 'Your Nodemailer SMTP configuration for WelHire Test Labs is working properly.',
      });
      this.lastError = undefined;
      return { delivered: true, message: `Test email sent to ${to}` };
    } catch (err) {
      const msg = (err as Error).message;
      this.lastError = msg;
      return {
        delivered: false,
        message: `SMTP send failed: ${msg}`,
      };
    }
  }

  getDevOutbox(): OutboxMessage[] {
    return [...this.devOutbox];
  }

  clearDevOutbox(): void {
    this.devOutbox.length = 0;
  }
}
