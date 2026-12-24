import { config as loadEnv } from 'dotenv';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { envSchema, type Env } from '../src/shared/infrastructure/env';
import { S3FileStorage } from '../src/shared/infrastructure/s3-file-storage';
import { SmtpEmailSender } from '../src/shared/infrastructure/smtp-email-sender';
import { SystemClock } from '../src/shared/infrastructure/system-clock';

loadEnv({ path: '../../.env' });

async function main() {
  const env = envSchema.parse(process.env);
  const config = new ConfigService<Env, true>(env);

  const clock = new SystemClock();
  const storage = new S3FileStorage(config);
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: false,
  });
  const email = new SmtpEmailSender(transporter, config);

  const now = clock.now();
  const key = `smoke/ports-smoke-${now.getTime()}.txt`;
  const payload = Buffer.from(`Maintainly ports smoke test at ${now.toISOString()}`, 'utf8');

  await storage.putObject({ key, body: payload, contentType: 'text/plain' });
  const fetched = await storage.getObject(key);
  await storage.deleteObject(key);

  await email.send({
    to: 'smoke@maintainly.local',
    subject: 'Maintainly Ports Smoke Test',
    text: `Smoke test executed at ${now.toISOString()}\nS3 round-trip: ${fetched.body.toString('utf8')}`,
  });

  console.log({
    clockNow: now.toISOString(),
    s3Key: key,
    s3RoundTrip: fetched.body.toString('utf8'),
    contentType: fetched.contentType,
    mailpitUi: 'http://localhost:8025',
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
