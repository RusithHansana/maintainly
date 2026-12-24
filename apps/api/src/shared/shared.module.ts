import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { Clock } from './domain/clock.port';
import { EmailSender } from './domain/email-sender.port';
import { FileStorage } from './domain/file-storage.port';
import type { Env } from './infrastructure/env';
import { PrismaService } from './infrastructure/prisma.service';
import { S3FileStorage } from './infrastructure/s3-file-storage';
import { SMTP_TRANSPORTER, SmtpEmailSender } from './infrastructure/smtp-email-sender';
import { SystemClock } from './infrastructure/system-clock';

@Global()
@Module({
  providers: [
    PrismaService,
    { provide: Clock, useClass: SystemClock },
    { provide: FileStorage, useClass: S3FileStorage },
    {
      provide: SMTP_TRANSPORTER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        nodemailer.createTransport({
          host: config.get('SMTP_HOST', { infer: true }),
          port: config.get('SMTP_PORT', { infer: true }),
          secure: false,
        }),
    },
    { provide: EmailSender, useClass: SmtpEmailSender },
  ],
  exports: [PrismaService, Clock, FileStorage, EmailSender],
})
export class SharedModule {}
