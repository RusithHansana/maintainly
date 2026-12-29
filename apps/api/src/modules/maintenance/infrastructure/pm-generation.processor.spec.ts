import type { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import type { Clock } from '../../../shared/domain/clock.port';
import type { Env } from '../../../shared/infrastructure/env';
import type { SlaConfigRepository } from '../../sla/application/ports/sla-config.repository';
import type { RunPreventiveGenerationUseCase } from '../application/use-cases/run-preventive-generation.use-case';
import {
  PM_GENERATION_INTERVAL_MS,
  PM_GENERATION_JOB_ID,
  PM_GENERATION_QUEUE_NAME,
  PmGenerationProcessor,
} from './pm-generation.processor';

jest.mock('ioredis');
jest.mock('bullmq');

function createResult(overrides?: Partial<{
  created: number;
  skippedExisting: number;
  skippedRetired: number;
  errors: number;
}>) {
  return {
    runAt: '2026-01-05T01:00:00.000Z',
    businessDate: '2026-01-05',
    evaluated: 1,
    created: overrides?.created ?? 1,
    skippedExisting: overrides?.skippedExisting ?? 0,
    skippedRetired: overrides?.skippedRetired ?? 0,
    errors: overrides?.errors ?? 0,
  };
}

function makeProcessor(options: {
  nodeEnv?: string;
  now?: Date;
  timeZone?: string | null;
}) {
  const config = {
    get: jest.fn((key: string) => {
      if (key === 'NODE_ENV') return options.nodeEnv ?? 'test';
      if (key === 'REDIS_URL') return 'redis://127.0.0.1:6379';
      return undefined;
    }),
  } as unknown as ConfigService<Env, true>;

  const runPreventiveGeneration = {
    execute: jest.fn().mockResolvedValue(createResult()),
  } as unknown as jest.Mocked<RunPreventiveGenerationUseCase>;

  const calendar =
    options.timeZone === null
      ? null
      : {
          id: 1,
          workingDays: [1, 2, 3, 4, 5],
          startMinute: 480,
          endMinute: 1020,
          timeZone: options.timeZone ?? 'UTC',
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        };

  const slaConfig = {
    findCalendar: jest.fn().mockResolvedValue(calendar),
  } as unknown as jest.Mocked<SlaConfigRepository>;

  const clock = {
    now: jest.fn(() => options.now ?? new Date('2026-01-05T01:00:00.000Z')),
  } as unknown as jest.Mocked<Clock>;

  const processor = new PmGenerationProcessor(
    config,
    runPreventiveGeneration,
    slaConfig,
    clock,
  );

  return { processor, config, runPreventiveGeneration, slaConfig, clock };
}

describe('PmGenerationProcessor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('handleTick', () => {
    it.each([
      ['00:30 UTC', '2026-01-05T00:30:00.000Z'],
      ['00:59 UTC', '2026-01-05T00:59:59.000Z'],
    ])('skips generation before 01:00 business time (%s)', async (_label, iso) => {
      const { processor, runPreventiveGeneration } = makeProcessor({
        now: new Date(iso),
        timeZone: 'UTC',
      });

      await processor.handleTick();

      expect(runPreventiveGeneration.execute).not.toHaveBeenCalled();
    });

    it.each([
      ['01:00 UTC', '2026-01-05T01:00:00.000Z'],
      ['14:30 UTC', '2026-01-05T14:30:00.000Z'],
    ])('runs generation at or after 01:00 business time (%s)', async (_label, iso) => {
      const { processor, runPreventiveGeneration } = makeProcessor({
        now: new Date(iso),
        timeZone: 'UTC',
      });

      await processor.handleTick();

      expect(runPreventiveGeneration.execute).toHaveBeenCalledTimes(1);
    });

    it('evaluates the hour gate using BusinessCalendarSetting.timeZone', async () => {
      // 2026-01-05T05:30:00Z is 00:30 EST in America/New_York -> skip
      const before = makeProcessor({
        now: new Date('2026-01-05T05:30:00.000Z'),
        timeZone: 'America/New_York',
      });
      await before.processor.handleTick();
      expect(before.runPreventiveGeneration.execute).not.toHaveBeenCalled();

      // 2026-01-05T06:00:00Z is 01:00 EST in America/New_York -> run
      const atGate = makeProcessor({
        now: new Date('2026-01-05T06:00:00.000Z'),
        timeZone: 'America/New_York',
      });
      await atGate.processor.handleTick();
      expect(atGate.runPreventiveGeneration.execute).toHaveBeenCalledTimes(1);
    });

    it('falls back to UTC and logs a warning when calendar setting is missing', async () => {
      const { processor, runPreventiveGeneration } = makeProcessor({
        now: new Date('2026-01-05T00:45:00.000Z'),
        timeZone: null,
      });
      const warnSpy = jest
        .spyOn((processor as unknown as { logger: { warn: jest.Mock } }).logger, 'warn')
        .mockImplementation(() => {});

      await processor.handleTick();

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(runPreventiveGeneration.execute).not.toHaveBeenCalled();
    });

    it('delegates repeated ticks on the same business date to RunPreventiveGenerationUseCase', async () => {
      const { processor, runPreventiveGeneration } = makeProcessor({
        now: new Date('2026-01-05T02:00:00.000Z'),
        timeZone: 'UTC',
      });

      await processor.handleTick();
      await processor.handleTick();

      expect(runPreventiveGeneration.execute).toHaveBeenCalledTimes(2);
    });
  });

  describe('lifecycle', () => {
    it('does not initialize Redis, Queue, or Worker when NODE_ENV=test', async () => {
      const { processor } = makeProcessor({ nodeEnv: 'test' });

      await processor.onModuleInit();

      expect(IORedis).not.toHaveBeenCalled();
      expect(Queue).not.toHaveBeenCalled();
      expect(Worker).not.toHaveBeenCalled();
    });

    it('registers hourly pm-generation-tick scheduler and worker outside test mode', async () => {
      const redisQuit = jest.fn().mockResolvedValue('OK');
      const queueClose = jest.fn().mockResolvedValue(undefined);
      const workerClose = jest.fn().mockResolvedValue(undefined);
      const upsertJobScheduler = jest.fn().mockResolvedValue(undefined);

      (IORedis as unknown as jest.Mock).mockImplementation(() => ({
        on: jest.fn(),
        quit: redisQuit,
      }));
      (Queue as unknown as jest.Mock).mockImplementation(() => ({
        on: jest.fn(),
        upsertJobScheduler,
        close: queueClose,
      }));
      (Worker as unknown as jest.Mock).mockImplementation(() => ({
        on: jest.fn(),
        close: workerClose,
      }));

      const { processor } = makeProcessor({ nodeEnv: 'production' });
      await processor.onModuleInit();

      expect(Queue).toHaveBeenCalledWith(
        PM_GENERATION_QUEUE_NAME,
        expect.any(Object),
      );
      expect(upsertJobScheduler).toHaveBeenCalledWith(
        PM_GENERATION_JOB_ID,
        { every: PM_GENERATION_INTERVAL_MS },
        { name: PM_GENERATION_JOB_ID },
      );
      expect(Worker).toHaveBeenCalledWith(
        PM_GENERATION_QUEUE_NAME,
        expect.any(Function),
        expect.any(Object),
      );

      await processor.onModuleDestroy();
      expect(workerClose).toHaveBeenCalledTimes(1);
      expect(queueClose).toHaveBeenCalledTimes(1);
      expect(redisQuit).toHaveBeenCalledTimes(1);
    });

    it('cleans up initialized clients and rethrows when upsertJobScheduler fails', async () => {
      const boom = new Error('Redis unavailable');
      const redisQuit = jest.fn().mockResolvedValue('OK');
      const queueClose = jest.fn().mockResolvedValue(undefined);

      (IORedis as unknown as jest.Mock).mockImplementation(() => ({
        on: jest.fn(),
        quit: redisQuit,
      }));
      (Queue as unknown as jest.Mock).mockImplementation(() => ({
        on: jest.fn(),
        upsertJobScheduler: jest.fn().mockRejectedValue(boom),
        close: queueClose,
      }));

      const { processor } = makeProcessor({ nodeEnv: 'development' });

      await expect(processor.onModuleInit()).rejects.toThrow('Redis unavailable');
      expect(queueClose).toHaveBeenCalledTimes(1);
      expect(redisQuit).toHaveBeenCalledTimes(1);

      // Subsequent destroy must be a no-op since fields were reset to null.
      await expect(processor.onModuleDestroy()).resolves.toBeUndefined();
      expect(queueClose).toHaveBeenCalledTimes(1);
      expect(redisQuit).toHaveBeenCalledTimes(1);
    });

    it('is safe to call onModuleDestroy when clients are null', async () => {
      const { processor } = makeProcessor({ nodeEnv: 'test' });
      await expect(processor.onModuleDestroy()).resolves.toBeUndefined();
    });
  });
});
