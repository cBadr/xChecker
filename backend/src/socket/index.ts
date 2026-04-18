import { Server as HttpServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import { config } from '../config';
import { logger } from '../config/logger';
import type { JobProgress, ProxyConfig } from '../types';

let io: SocketServer | null = null;

export function initSocket(httpServer: HttpServer): SocketServer {
  io = new SocketServer(httpServer, {
    cors: {
      origin: config.frontendUrl,
      methods: ['GET', 'POST'],
    },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  io.on('connection', (socket) => {
    logger.debug(`Socket connected: ${socket.id}`);
    socket.on('disconnect', () => logger.debug(`Socket disconnected: ${socket.id}`));
  });

  return io;
}

export function getIo(): SocketServer | null {
  return io;
}

export function emitProgress(progress: JobProgress): void {
  io?.emit('progress', progress);
}

export function emitLog(log: { level: string; message: string; category: string; listId?: string; timestamp: string }): void {
  io?.emit('log', log);
}

export function emitListUpdate(listId: string, data: Record<string, unknown>): void {
  io?.emit('list:update', { listId, ...data });
}

export function emitStageComplete(listId: string, stage: number): void {
  io?.emit('stage:complete', { listId, stage });
}

export function emitStats(stats: Record<string, unknown>): void {
  io?.emit('stats', stats);
}

export function emitProxyUpdate(proxy: ProxyConfig): void {
  io?.emit('proxy:update', proxy);
}

export function emitProxyCheckProgress(data: { checked: number; total: number; done: boolean; stopped?: boolean }): void {
  io?.emit('proxy:check-progress', data);
}
