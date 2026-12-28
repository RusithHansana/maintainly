import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { DateTime } from 'luxon';
import { Clock } from '../../../shared/domain/clock.port';
import type { Env } from '../../../shared/infrastructure/env';
import { SlaConfigRepository } from '../../sla/application/ports/sla-config.repository';
import { RunPreventiveGenerationUseCase } from '../application/use-cases/run-preventive-generation.use-case';

export const PM_GENERATION_QUEUE_NAME = 'pm-generation';
export const PM_GENERATION_JOB_ID = 'pm-generation-tick';
export const PM_GENERATION_INTERVAL_MS = 3_600_000;

@Injectable()
export class PmGenerationProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PmGenerationProcessor.name);
  private redis: IORedis | null = null;
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly runPreventiveGeneration: RunPreventiveGenerationUseCase,
    private readonly slaConfig: SlaConfigRepository,
    private readonly clock: Clock,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') {
      return;
    }

    const redisUrl = this.config.get('REDIS_URL', { infer: true });
    try {
      this.redis = new IORedis(redisUrl, { maxRetriesPerRequest: null });
      this.redis.on('error', (err) => {
        this.logger.error(
          `PM generation Redis error: ${err.message}`,
          err.stack,
        );
      });

      this.queue = new Queue(PM_GENERATION_QUEUE_NAME, {
        connection: this.redis,
      });
      this.queue.on('error', (err) => {
        this.logger.error(
          `PM generation queue error: ${err.message}`,
          err.stack,
        );
      });

      await this.queue.upsertJobScheduler(
        PM_GENERATION_JOB_ID,
        { every: PM_GENERATION_INTERVAL_MS },
        { name: PM_GENERATION_JOB_ID },
      );

      this.worker = new Worker(
        PM_GENERATION_QUEUE_NAME,
        async () => {
          await this.handleTick();
        },
        { connection: this.redis },
      );

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `PM generation job ${job?.id ?? 'unknown'} failed: ${err.message}`,
          err.stack,
        );
      });
      this.worker.on('error', (err) => {
        this.logger.error(
          `PM generation worker error: ${err.message}`,
          err.stack,
        );
      });
    } catch (err) {
      await this.onModuleDestroy();
      throw err;
    }
  }

  async handleTick(): Promise<void> {
    const now = this.clock.now();
    const calendar = await this.slaConfig.findCalendar();
    let timeZone = 'UTC';
    if (calendar?.timeZone) {
      timeZone = calendar.timeZone;
    } else {
      this.logger.warn(
        'Business calendar setting not found; falling back to UTC for PM generation tick.',
      );
    }

    const localHour = DateTime.fromJSDate(now, { zone: timeZone }).hour;
    if (localHour < 1) {
      return;
    }

    const result = await this.runPreventiveGeneration.execute();
    if (result.created > 0 || result.skippedRetired > 0 || result.errors > 0) {
      this.logger.log(
        `PM generation tick (${result.businessDate}): ${result.created} created, ${result.skippedExisting} existing, ${result.skippedRetired} retired skipped, ${result.errors} error(s).`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    if (this.redis) {
      await this.redis.quit();
    }
    this.worker = null;
    this.queue = null;
    this.redis = null;
  }
}
