import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { mockClient } from 'aws-sdk-client-mock';
import { StorageError } from '../domain/errors';
import type { Env } from './env';
import { S3FileStorage } from './s3-file-storage';

const s3Mock = mockClient(S3Client);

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

describe('S3FileStorage', () => {
  beforeEach(() => {
    s3Mock.reset();
  });

  it('sends PutObjectCommand with bucket, key, body, and contentType', async () => {
    s3Mock.on(PutObjectCommand).resolves({});
    const storage = new S3FileStorage(makeConfig());
    const body = Buffer.from('hello');

    await storage.putObject({ key: 'a/b.txt', body, contentType: 'text/plain' });

    expect(s3Mock.commandCalls(PutObjectCommand)).toHaveLength(1);
    expect(s3Mock.commandCalls(PutObjectCommand)[0].args[0].input).toEqual({
      Bucket: 'maintainly',
      Key: 'a/b.txt',
      Body: body,
      ContentType: 'text/plain',
    });
  });

  it('maps SDK putObject failures to StorageError', async () => {
    s3Mock.on(PutObjectCommand).rejects(new Error('network down'));
    const storage = new S3FileStorage(makeConfig());

    await expect(
      storage.putObject({ key: 'a/b.txt', body: Buffer.from('x'), contentType: 'text/plain' }),
    ).rejects.toThrow(StorageError);
  });

  it('reads back object bytes and contentType via GetObjectCommand', async () => {
    s3Mock.on(GetObjectCommand).resolves({
      ContentType: 'text/plain',
      Body: {
        transformToByteArray: async () => new Uint8Array(Buffer.from('hello')),
      } as never,
    });
    const storage = new S3FileStorage(makeConfig());

    const result = await storage.getObject('a/b.txt');

    expect(result.contentType).toBe('text/plain');
    expect(result.body.toString('utf8')).toBe('hello');
  });

  it('deletes object via DeleteObjectCommand', async () => {
    s3Mock.on(DeleteObjectCommand).resolves({});
    const storage = new S3FileStorage(makeConfig());

    await storage.deleteObject('a/b.txt');

    expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(1);
    expect(s3Mock.commandCalls(DeleteObjectCommand)[0].args[0].input).toEqual({
      Bucket: 'maintainly',
      Key: 'a/b.txt',
    });
  });
});
