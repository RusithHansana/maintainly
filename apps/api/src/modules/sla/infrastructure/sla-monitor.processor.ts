import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import type { Env } from '../../../shared/infrastructure/env';
import { RunSlaMonitorTickUseCase } from '../application/use-cases/run-sla-monitor-tick.use-case';

export const SLA_MONITOR_QUEUE_NAME = 'sla-monitor';
export const SLA_MONITOR_JOB_ID = 'sla-check-tick';
export const SLA_MONITOR_INTERVAL_MS = 60_000;

@Injectable()
export class SlaMonitorProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SlaMonitorProcessor.name);
  private redis: IORedis | null = null;
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly runSlaMonitorTick: RunSlaMonitorTickUseCase,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'test') {
      return;
    }

    const redisUrl = this.config.get('REDIS_URL', { infer: true });
    try {
      this.redis = new IORedis(redisUrl, { maxRetriesPerRequest: null });
      this.redis.on('error', (err) => {
        this.logger.error(`SLA monitor Redis error: ${err.message}`, err.stack);
      });

      this.queue = new Queue(SLA_MONITOR_QUEUE_NAME, { connection: this.redis });
      this.queue.on('error', (err) => {
        this.logger.error(`SLA monitor queue error: ${err.message}`, err.stack);
      });

      await this.queue.upsertJobScheduler(
        SLA_MONITOR_JOB_ID,
        { every: SLA_MONITOR_INTERVAL_MS },
        { name: SLA_MONITOR_JOB_ID },
      );

      this.worker = new Worker(
        SLA_MONITOR_QUEUE_NAME,
        async () => {
          const result = await this.runSlaMonitorTick.execute();
          if (result.emitted > 0) {
            this.logger.log(
              `SLA monitor tick emitted ${result.emitted} event(s) (${result.claimed} claimed).`,
            );
          }
        },
        { connection: this.redis },
      );

      this.worker.on('failed', (job, err) => {
        this.logger.error(
          `SLA monitor job ${job?.id ?? 'unknown'} failed: ${err.message}`,
          err.stack,
        );
      });
      this.worker.on('error', (err) => {
        this.logger.error(`SLA monitor worker error: ${err.message}`, err.stack);
      });
    } catch (err) {
      await this.onModuleDestroy();
      throw err;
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
