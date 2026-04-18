import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { config } from '../config';
import { logger } from '../config/logger';

let connection: IORedis | null = null;

export function getRedisConnection(): IORedis {
  if (!connection) {
    connection = new IORedis(config.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });
    connection.on('error', (err) => logger.warn(`Redis error: ${err.message}`));
  }
  return connection;
}

export let stage1Queue: Queue | null = null;
export let stage2Queue: Queue | null = null;
export let stage3Queue: Queue | null = null;
export let redisAvailable = false;

export async function initQueues(): Promise<boolean> {
  try {
    const conn = getRedisConnection();
    await conn.connect();
    await conn.ping();
    redisAvailable = true;

    stage1Queue = new Queue('stage1', { connection: conn });
    stage2Queue = new Queue('stage2', { connection: conn });
    stage3Queue = new Queue('stage3', { connection: conn });

    logger.info('BullMQ queues initialized with Redis');
    return true;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Redis not available (${msg}). Jobs will run in-process.`);
    redisAvailable = false;
    return false;
  }
}

export async function addStage1Job(listId: string): Promise<void> {
  if (stage1Queue) {
    await stage1Queue.add('process', { listId }, {
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 50,
    });
  }
}

export async function addStage2Job(listId: string): Promise<void> {
  if (stage2Queue) {
    await stage2Queue.add('process', { listId }, {
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 50,
    });
  }
}

export async function addStage3Job(listId: string): Promise<void> {
  if (stage3Queue) {
    await stage3Queue.add('process', { listId }, {
      attempts: 1,
      removeOnComplete: 100,
      removeOnFail: 50,
    });
  }
}
