import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import { config } from './config';
import { logger } from './config/logger';
import { storage } from './services/storage.service';
import { initSocket } from './socket';
import { bounceMonitor } from './services/bounce-monitor.service';
import { resumeFinalizers } from './workers/verification.worker';
import { checkAllProxies } from './services/proxy-check.service';
import apiRouter from './routes';

async function bootstrap() {
  await storage.init();
  logger.info('Storage initialized');

  const app = express();
  const httpServer = http.createServer(app);

  initSocket(httpServer);

  app.use(cors({ origin: config.frontendUrl, credentials: true }));
  app.use(helmet({ crossOriginEmbedderPolicy: false }));
  app.use(compression() as express.RequestHandler);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(morgan('dev'));

  app.use('/api', rateLimit({
    windowMs: 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  app.use('/api', apiRouter);

  app.use((req, res) => {
    res.status(404).json({ success: false, error: 'Route not found' });
  });

  app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.error(`Unhandled error: ${err.message}`);
    res.status(500).json({ success: false, error: err.message });
  });

  httpServer.listen(config.port, () => {
    logger.info(`🚀 EmailVerifier Pro backend running on port ${config.port}`);
  });

  // Start bounce monitor (polls each active SMTP/IMAP account's inbox)
  await bounceMonitor.start();
  logger.info('Bounce monitor started');

  // Resume deadline finalizers for lists that were awaiting bounces before restart
  resumeFinalizers();

  // Periodic proxy health check
  let lastProxyCheckAt = 0;
  setInterval(() => {
    const intervalMin = storage.getSettings().proxyCheckInterval;
    if (intervalMin <= 0) return;
    const now = Date.now();
    if (now - lastProxyCheckAt >= intervalMin * 60 * 1000) {
      lastProxyCheckAt = now;
      checkAllProxies().catch((err) => logger.error(`Periodic proxy check failed: ${err.message}`));
    }
  }, 60_000);
}

bootstrap().catch((err) => {
  logger.error(`Fatal startup error: ${err}`);
  process.exit(1);
});
