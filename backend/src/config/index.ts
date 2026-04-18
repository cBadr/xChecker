import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3001', 10),
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  verifyFromEmail: process.env.VERIFY_FROM_EMAIL || 'verify@emailverifier.pro',
  verifyFromDomain: process.env.VERIFY_FROM_DOMAIN || 'emailverifier.pro',
  dataDir: path.join(process.cwd(), 'data'),
  uploadsDir: path.join(process.cwd(), 'uploads'),
  templatesDir: path.join(process.cwd(), 'test-templates'),
  emailsDir: path.join(process.cwd(), 'data', 'emails'),
};

export const defaultSettings = {
  verificationMode: 'send-bounce' as const,
  delay: 500,
  concurrent: 3,
  rateLimitPerMinute: 30,
  rateLimitPerHour: 500,
  timeout: 30000,
  proxyMode: 'none' as const,
  fixedProxyId: '',
  selectedTemplateId: '',
  verifyFromEmail: config.verifyFromEmail,
  verifyFromDomain: config.verifyFromDomain,
  retryAttempts: 3,
  skipCatchAll: true,
  skipDisposable: true,
  proxyCheckInterval: 0,
  bounceWaitMinutes: 1,
  bounceCheckIntervalSeconds: 15,
  bounceMoveFolder: 'Verified-Bounces',
  detectCatchAll: true,
  catchAllSmtpTimeout: 8000,
  handshakeConcurrent: 20,
  handshakeRetryAttempts: 3,
  handshakeTimeout: 10000,
  handshakeProxyFailureThreshold: 2,
  handshakePort: 25,
  proxyCheckConcurrent: 100,
  proxyCheckTimeout: 8000,
};
