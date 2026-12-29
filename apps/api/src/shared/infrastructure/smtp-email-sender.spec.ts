import { ConfigService } from '@nestjs/config';
import { EmailDeliveryError } from '../domain/errors';
import type { Env } from './env';
import { SmtpEmailSender, type MailTransporter } from './smtp-email-sender';

function makeConfig(): ConfigService<Env, true> {
  return new ConfigService<Env, true>({
    NODE_ENV: 'test',
    API_PORT: 3001,
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
    REDIS_URL: 'redis://localhost:6379',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_ACCESS_TTL: '15m',
    REFRESH_TTL_DAYS: 7,
    S3_ENDPOINT: 'http://localhost:8333',
    S3_REGION: 'us-east-1',
    S3_BUCKET: 'maintainly',
    S3_ACCESS_KEY: 'test-key',
    S3_SECRET_KEY: 'test-secret',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    SMTP_FROM: 'no-reply@maintainly.local',
  });
}

describe('SmtpEmailSender', () => {
  it('passes from, to, subject, text, and optional html to transporter', async () => {
    const sendMail = jest.fn().mockResolvedValue({ messageId: '1' });
    const transporter: MailTransporter = { sendMail };
    const sender = new SmtpEmailSender(transporter, makeConfig());

    await sender.send({
      to: 'user@maintainly.local',
      subject: 'Hello',
      text: 'Plain text',
      html: '<p>Hello</p>',
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: 'no-reply@maintainly.local',
      to: 'user@maintainly.local',
      subject: 'Hello',
      text: 'Plain text',
      html: '<p>Hello</p>',
    });
  });

  it('maps transport failures to EmailDeliveryError', async () => {
    const transporter: MailTransporter = {
      sendMail: jest.fn().mockRejectedValue(new Error('smtp offline')),
    };
    const sender = new SmtpEmailSender(transporter, makeConfig());

    await expect(
      sender.send({ to: 'user@maintainly.local', subject: 'Hi', text: 'Body' }),
    ).rejects.toThrow(EmailDeliveryError);
  });
});
