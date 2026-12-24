import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SentMessageInfo } from 'nodemailer';
import { EmailSender } from '../domain/email-sender.port';
import { EmailDeliveryError } from '../domain/errors';
import type { Env } from './env';

export interface MailTransporter {
  sendMail(message: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<SentMessageInfo>;
}

export const SMTP_TRANSPORTER = Symbol('SMTP_TRANSPORTER');

@Injectable()
export class SmtpEmailSender extends EmailSender {
  private readonly from: string;

  constructor(
    @Inject(SMTP_TRANSPORTER) private readonly transporter: MailTransporter,
    config: ConfigService<Env, true>,
  ) {
    super();
    this.from = config.get('SMTP_FROM', { infer: true });
  }

  async send(input: {
    to: string;
    subject: string;
    text: string;
    html?: string;
  }): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        ...(input.html !== undefined ? { html: input.html } : {}),
      });
    } catch (cause) {
      throw new EmailDeliveryError(`Failed to send email to "${input.to}"`, { cause });
    }
  }
}
