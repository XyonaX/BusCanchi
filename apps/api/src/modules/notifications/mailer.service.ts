import type { VenueStatus } from '@canchi/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import {
  renderBookingCancellationEmail,
  renderBookingConfirmationEmail,
  renderBookingReminderEmail,
  renderClubModerationEmail,
  renderPasswordResetEmail,
  renderVerificationEmail,
} from './email-templates';

export interface MailAttachment {
  filename: string;
  content: string; // base64 or utf-8 string
  encoding?: 'base64' | 'utf-8';
  contentType?: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachment[];
}

export type EmailJobPayload =
  | {
      type: 'email_verification';
      to: string;
      fullName: string;
      verifyUrl: string;
      expiresInHours: number;
    }
  | {
      type: 'password_reset';
      to: string;
      fullName: string;
      resetUrl: string;
      expiresInMinutes: number;
    }
  | {
      type: 'club_moderation';
      to: string;
      ownerFullName: string;
      venueName: string;
      status: VenueStatus;
      reason: string | null;
      dashboardUrl: string;
    }
  | {
      type: 'booking_confirmation';
      to: string;
      playerName: string;
      bookingCode: string;
      venueName: string;
      venueAddress: string;
      courtName: string;
      startsAtLabel: string;
      totalPriceCents: number;
      paidOnlineCents: number;
      remainingAtClubCents: number;
      receiptUrl: string;
      attachments?: MailAttachment[];
    }
  | {
      type: 'booking_cancellation';
      to: string;
      recipientName: string;
      bookingCode: string;
      venueName: string;
      courtName: string;
      startsAtLabel: string;
      withinNoticeWindow: boolean;
      depositRetained: boolean;
      reason: string | null;
    }
  | {
      type: 'booking_reminder';
      to: string;
      playerName: string;
      bookingCode: string;
      venueName: string;
      venueAddress: string;
      courtName: string;
      startsAtLabel: string;
      remainingAtClubCents: number;
      ticketUrl: string;
    };

export function renderEmailJob(payload: EmailJobPayload): MailMessage {
  switch (payload.type) {
    case 'email_verification':
      return {
        to: payload.to,
        ...renderVerificationEmail(payload),
      };
    case 'password_reset':
      return {
        to: payload.to,
        ...renderPasswordResetEmail(payload),
      };
    case 'club_moderation':
      return {
        to: payload.to,
        ...renderClubModerationEmail(payload),
      };
    case 'booking_confirmation':
      return {
        to: payload.to,
        ...renderBookingConfirmationEmail(payload),
        ...(payload.attachments ? { attachments: payload.attachments } : {}),
      };
    case 'booking_cancellation':
      return {
        to: payload.to,
        ...renderBookingCancellationEmail(payload),
      };
    case 'booking_reminder':
      return {
        to: payload.to,
        ...renderBookingReminderEmail(payload),
      };
  }
}

export interface MailerService {
  sendMail(message: MailMessage): Promise<void>;
  sendEmailJob(payload: EmailJobPayload): Promise<void>;
}

export interface NodemailerMailerOptions {
  transporter?: Transporter;
  from?: string;
}

export class NodemailerMailerService implements MailerService {
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(options: NodemailerMailerOptions = {}) {
    this.from = options.from ?? env.EMAIL_FROM;
    this.transporter =
      options.transporter ??
      nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        ...(env.SMTP_USER && env.SMTP_PASS
          ? {
              auth: {
                user: env.SMTP_USER,
                pass: env.SMTP_PASS,
              },
            }
          : {}),
      });
  }

  async sendMail(message: MailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.attachments ? { attachments: message.attachments } : {}),
    });
  }

  async sendEmailJob(payload: EmailJobPayload): Promise<void> {
    const rendered = renderEmailJob(payload);
    await this.sendMail(rendered);
  }
}

export class InMemoryMailerService implements MailerService {
  readonly sentMessages: MailMessage[] = [];
  readonly sentPayloads: EmailJobPayload[] = [];

  async sendMail(message: MailMessage): Promise<void> {
    this.sentMessages.push(message);
  }

  async sendEmailJob(payload: EmailJobPayload): Promise<void> {
    this.sentPayloads.push(payload);
    const rendered = renderEmailJob(payload);
    await this.sendMail(rendered);
  }

  reset(): void {
    this.sentMessages.length = 0;
    this.sentPayloads.length = 0;
  }
}
