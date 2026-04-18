export type EmailStatus =
  | 'pending'
  | 'processing'
  | 'sent'
  | 'pending-bounce'
  | 'valid'
  | 'invalid'
  | 'catch-all'
  | 'disposable'
  | 'risky'
  | 'bounced'
  | 'error';

export type ListStatus =
  | 'idle'
  | 'processing'
  | 'awaiting-bounces'
  | 'completed'
  | 'paused'
  | 'stopped'
  | 'error';

export type SmtpAccountStatus = 'active' | 'disabled' | 'error' | 'rate-limited';
export type ProxyType = 'socks5';
export type ProxyStatus = 'active' | 'disabled' | 'error';
export type ProxyMode = 'none' | 'fixed' | 'random';
export type LogLevel = 'info' | 'warn' | 'error' | 'debug';
export type LogCategory = 'system' | 'verify' | 'bounce' | 'smtp' | 'proxy' | 'api';

export interface VerificationResult {
  verifyToken?: string;
  smtpAccountId?: string;
  proxyId?: string;
  mxHost?: string;
  sendResponse?: string;
  sendResponseCode?: number;
  sentAt?: string;
  templateId?: string;
  bounced: boolean;
  bouncedReason?: string;
  bouncedCode?: string;
  bounceReceivedAt?: string;
  attempts: number;
  bounceDeadline?: string;
}

export interface EmailEntry {
  id: string;
  listId: string;
  email: string;
  domain: string;
  status: EmailStatus;
  syntaxValid?: boolean;
  isDuplicate?: boolean;
  verifyToken?: string;
  verification?: VerificationResult;
  logs: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ListStats {
  total: number;
  valid: number;
  invalid: number;
  catchAll: number;
  disposable: number;
  risky: number;
  bounced: number;
  error: number;
  pending: number;
  awaitingBounce: number;
}

export interface EmailList {
  id: string;
  name: string;
  filename: string;
  totalCount: number;
  processedCount: number;
  status: ListStatus;
  progress: number;
  stats: ListStats;
  createdAt: string;
  updatedAt: string;
}

export interface SmtpAccount {
  id: string;
  name: string;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  fromEmail: string;
  fromName: string;
  imapHost?: string;
  imapPort?: number;
  imapSecure?: boolean;
  status: SmtpAccountStatus;
  usageCount: number;
  dailyCount: number;
  maxDaily: number;
  lastUsed?: string;
  lastReset?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProxyConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  username?: string;
  password?: string;
  type: ProxyType;
  status: ProxyStatus;
  usageCount: number;
  lastUsed?: string;
  lastChecked?: string;
  latency?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TestTemplate {
  id: string;
  name: string;
  subject: string;
  type: 'txt' | 'html';
  filename: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type VerificationMode = 'send-bounce' | 'smtp-handshake';

export interface AppSettings {
  verificationMode: VerificationMode;
  delay: number;
  concurrent: number;
  rateLimitPerMinute: number;
  rateLimitPerHour: number;
  timeout: number;
  proxyMode: ProxyMode;
  fixedProxyId: string;
  selectedTemplateId: string;
  verifyFromEmail: string;
  verifyFromDomain: string;
  retryAttempts: number;
  skipCatchAll: boolean;
  skipDisposable: boolean;
  proxyCheckInterval: number;
  bounceWaitMinutes: number;
  bounceCheckIntervalSeconds: number;
  bounceMoveFolder: string;
  detectCatchAll: boolean;
  catchAllSmtpTimeout: number;
  handshakeConcurrent: number;
  handshakeRetryAttempts: number;
  handshakeTimeout: number;
  handshakeProxyFailureThreshold: number;
  handshakePort: number;
  proxyCheckConcurrent: number;
  proxyCheckTimeout: number;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  data?: unknown;
  listId?: string;
  emailId?: string;
}

export interface DomainMx {
  id: string;
  domain: string;
  mxHost: string;
  createdAt: string;
  updatedAt: string;
}

export interface Database {
  lists: EmailList[];
  smtpAccounts: SmtpAccount[];
  proxies: ProxyConfig[];
  templates: TestTemplate[];
  domainMxList: DomainMx[];
  settings: AppSettings;
  logs: LogEntry[];
  catchAllDomains?: Record<string, boolean>;
}

export interface JobProgress {
  listId: string;
  stage?: number;
  processed: number;
  total: number;
  currentEmail?: string;
  stats: ListStats;
}
