import fs from 'fs-extra';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { config, defaultSettings } from '../config';
import { logger } from '../config/logger';
import type {
  Database, EmailList, EmailEntry, SmtpAccount,
  ProxyConfig, TestTemplate, AppSettings, LogEntry, ListStats, DomainMx
} from '../types';

const DB_FILE = path.join(config.dataDir, 'db.json');

const defaultStats: ListStats = {
  total: 0, valid: 0, invalid: 0, catchAll: 0,
  disposable: 0, risky: 0, bounced: 0, error: 0, pending: 0, awaitingBounce: 0,
};

const defaultDb: Database = {
  lists: [],
  smtpAccounts: [],
  proxies: [],
  templates: [],
  domainMxList: [],
  settings: defaultSettings,
  logs: [],
};

class StorageService {
  private db: Database = { ...defaultDb };
  private saveDebounceTimer: NodeJS.Timeout | null = null;

  async init(): Promise<void> {
    await fs.ensureDir(config.dataDir);
    await fs.ensureDir(config.uploadsDir);
    await fs.ensureDir(config.templatesDir);
    await fs.ensureDir(config.emailsDir);
    await fs.ensureDir(path.join(config.dataDir, 'winston-logs'));

    if (await fs.pathExists(DB_FILE)) {
      try {
        const raw = await fs.readJSON(DB_FILE);
        this.db = { ...defaultDb, ...raw };
        // Always merge with defaults so new fields are populated even in old db files
        this.db.settings = { ...defaultSettings, ...(raw.settings || {}) };
        logger.info('Database loaded from disk');
      } catch {
        logger.warn('Failed to load DB, starting fresh');
        this.db = { ...defaultDb };
        await this.save();
      }
    } else {
      await this.save();
      logger.info('New database created');
    }

    await this.loadDefaultTemplates();
  }

  private async loadDefaultTemplates(): Promise<void> {
    if (this.db.templates.length === 0) {
      const files = await fs.readdir(config.templatesDir).catch(() => [] as string[]);
      for (const file of files) {
        const ext = path.extname(file).toLowerCase().slice(1);
        if (ext !== 'txt' && ext !== 'html') continue;
        const content = await fs.readFile(path.join(config.templatesDir, file), 'utf-8').catch(() => '');
        if (!content) continue;
        const existing = this.db.templates.find(t => t.filename === file);
        if (!existing) {
          this.db.templates.push({
            id: uuidv4(),
            name: path.basename(file, path.extname(file)),
            subject: 'Test Email - EmailVerifier Pro',
            type: ext as 'txt' | 'html',
            filename: file,
            content,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }
      }
      await this.save();
    }
  }

  private async save(): Promise<void> {
    await fs.writeJSON(DB_FILE, this.db, { spaces: 2 });
  }

  private debouncedSave(): void {
    if (this.saveDebounceTimer) clearTimeout(this.saveDebounceTimer);
    this.saveDebounceTimer = setTimeout(() => this.save().catch(logger.error), 500);
  }

  // ─── Lists ─────────────────────────────────────────────────────────────────

  getLists(): EmailList[] {
    return [...this.db.lists].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getList(id: string): EmailList | undefined {
    return this.db.lists.find(l => l.id === id);
  }

  createList(name: string, filename: string, totalCount: number): EmailList {
    const list: EmailList = {
      id: uuidv4(),
      name,
      filename,
      totalCount,
      processedCount: 0,
      status: 'idle',
      progress: 0,
      stats: { ...defaultStats, total: totalCount, pending: totalCount },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.db.lists.push(list);
    this.debouncedSave();
    return list;
  }

  updateList(id: string, updates: Partial<EmailList>): EmailList | null {
    const idx = this.db.lists.findIndex(l => l.id === id);
    if (idx === -1) return null;
    this.db.lists[idx] = {
      ...this.db.lists[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.debouncedSave();
    return this.db.lists[idx];
  }

  deleteList(id: string): boolean {
    const idx = this.db.lists.findIndex(l => l.id === id);
    if (idx === -1) return false;
    this.db.lists.splice(idx, 1);
    fs.remove(path.join(config.emailsDir, `${id}.json`)).catch(() => {});
    this.debouncedSave();
    return true;
  }

  // ─── Emails ────────────────────────────────────────────────────────────────

  async saveEmails(listId: string, emails: EmailEntry[]): Promise<void> {
    const file = path.join(config.emailsDir, `${listId}.json`);
    await fs.writeJSON(file, emails, { spaces: 0 });
  }

  async getEmails(listId: string): Promise<EmailEntry[]> {
    const file = path.join(config.emailsDir, `${listId}.json`);
    if (!(await fs.pathExists(file))) return [];
    return fs.readJSON(file).catch(() => []);
  }

  async updateEmail(listId: string, emailId: string, updates: Partial<EmailEntry>): Promise<void> {
    const emails = await this.getEmails(listId);
    const idx = emails.findIndex(e => e.id === emailId);
    if (idx === -1) return;
    emails[idx] = { ...emails[idx], ...updates, updatedAt: new Date().toISOString() };
    await this.saveEmails(listId, emails);
  }

  async updateEmailsBatch(listId: string, updates: Map<string, Partial<EmailEntry>>): Promise<void> {
    const emails = await this.getEmails(listId);
    for (const email of emails) {
      const u = updates.get(email.id);
      if (u) Object.assign(email, u, { updatedAt: new Date().toISOString() });
    }
    await this.saveEmails(listId, emails);
  }

  // ─── SMTP Accounts ─────────────────────────────────────────────────────────

  getSmtpAccounts(): SmtpAccount[] {
    return this.db.smtpAccounts;
  }

  getSmtpAccount(id: string): SmtpAccount | undefined {
    return this.db.smtpAccounts.find(a => a.id === id);
  }

  createSmtpAccount(data: Omit<SmtpAccount, 'id' | 'usageCount' | 'dailyCount' | 'createdAt' | 'updatedAt'>): SmtpAccount {
    const account: SmtpAccount = {
      id: uuidv4(),
      ...data,
      usageCount: 0,
      dailyCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.db.smtpAccounts.push(account);
    this.debouncedSave();
    return account;
  }

  updateSmtpAccount(id: string, updates: Partial<SmtpAccount>): SmtpAccount | null {
    const idx = this.db.smtpAccounts.findIndex(a => a.id === id);
    if (idx === -1) return null;
    this.db.smtpAccounts[idx] = {
      ...this.db.smtpAccounts[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.debouncedSave();
    return this.db.smtpAccounts[idx];
  }

  deleteSmtpAccount(id: string): boolean {
    const idx = this.db.smtpAccounts.findIndex(a => a.id === id);
    if (idx === -1) return false;
    this.db.smtpAccounts.splice(idx, 1);
    this.debouncedSave();
    return true;
  }

  // ─── Proxies ───────────────────────────────────────────────────────────────

  getProxies(): ProxyConfig[] {
    return this.db.proxies;
  }

  getProxy(id: string): ProxyConfig | undefined {
    return this.db.proxies.find(p => p.id === id);
  }

  createProxy(data: Omit<ProxyConfig, 'id' | 'usageCount' | 'createdAt' | 'updatedAt'>): ProxyConfig {
    const proxy: ProxyConfig = {
      id: uuidv4(),
      ...data,
      usageCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.db.proxies.push(proxy);
    this.debouncedSave();
    return proxy;
  }

  updateProxy(id: string, updates: Partial<ProxyConfig>): ProxyConfig | null {
    const idx = this.db.proxies.findIndex(p => p.id === id);
    if (idx === -1) return null;
    this.db.proxies[idx] = {
      ...this.db.proxies[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.debouncedSave();
    return this.db.proxies[idx];
  }

  deleteProxy(id: string): boolean {
    const idx = this.db.proxies.findIndex(p => p.id === id);
    if (idx === -1) return false;
    this.db.proxies.splice(idx, 1);
    this.debouncedSave();
    return true;
  }

  clearProxies(): number {
    const count = this.db.proxies.length;
    this.db.proxies = [];
    this.debouncedSave();
    return count;
  }

  // ─── Templates ─────────────────────────────────────────────────────────────

  getTemplates(): TestTemplate[] {
    return this.db.templates;
  }

  getTemplate(id: string): TestTemplate | undefined {
    return this.db.templates.find(t => t.id === id);
  }

  createTemplate(data: Omit<TestTemplate, 'id' | 'createdAt' | 'updatedAt'>): TestTemplate {
    const tpl: TestTemplate = {
      id: uuidv4(),
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.db.templates.push(tpl);
    this.debouncedSave();
    return tpl;
  }

  updateTemplate(id: string, updates: Partial<TestTemplate>): TestTemplate | null {
    const idx = this.db.templates.findIndex(t => t.id === id);
    if (idx === -1) return null;
    this.db.templates[idx] = {
      ...this.db.templates[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.debouncedSave();
    return this.db.templates[idx];
  }

  deleteTemplate(id: string): boolean {
    const idx = this.db.templates.findIndex(t => t.id === id);
    if (idx === -1) return false;
    this.db.templates.splice(idx, 1);
    this.debouncedSave();
    return true;
  }

  // ─── Domain MX List ────────────────────────────────────────────────────────

  getDomainMxList(): DomainMx[] {
    return [...(this.db.domainMxList ?? [])];
  }

  getDomainMxByDomain(domain: string): DomainMx | undefined {
    return (this.db.domainMxList ?? []).find(d => d.domain === domain.toLowerCase());
  }

  addDomainMx(data: { domain: string; mxHost: string }): DomainMx {
    if (!this.db.domainMxList) this.db.domainMxList = [];
    const entry: DomainMx = {
      id: uuidv4(),
      domain: data.domain.toLowerCase().trim(),
      mxHost: data.mxHost.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.db.domainMxList.push(entry);
    this.debouncedSave();
    return entry;
  }

  updateDomainMx(id: string, data: Partial<Pick<DomainMx, 'domain' | 'mxHost'>>): DomainMx | null {
    if (!this.db.domainMxList) return null;
    const idx = this.db.domainMxList.findIndex(d => d.id === id);
    if (idx === -1) return null;
    this.db.domainMxList[idx] = { ...this.db.domainMxList[idx], ...data, updatedAt: new Date().toISOString() };
    this.debouncedSave();
    return this.db.domainMxList[idx];
  }

  deleteDomainMx(id: string): boolean {
    if (!this.db.domainMxList) return false;
    const idx = this.db.domainMxList.findIndex(d => d.id === id);
    if (idx === -1) return false;
    this.db.domainMxList.splice(idx, 1);
    this.debouncedSave();
    return true;
  }

  clearDomainMxList(): number {
    const count = (this.db.domainMxList ?? []).length;
    this.db.domainMxList = [];
    this.debouncedSave();
    return count;
  }

  // ─── Settings ──────────────────────────────────────────────────────────────

  getSettings(): AppSettings {
    return { ...defaultSettings, ...this.db.settings };
  }

  updateSettings(updates: Partial<AppSettings>): AppSettings {
    this.db.settings = { ...this.db.settings, ...updates };
    this.debouncedSave();
    return this.db.settings;
  }

  // ─── Logs ──────────────────────────────────────────────────────────────────

  getLogs(limit = 500, offset = 0, filters?: { level?: string; category?: string; listId?: string }): LogEntry[] {
    let logs = [...this.db.logs].reverse();
    if (filters?.level) logs = logs.filter(l => l.level === filters.level);
    if (filters?.category) logs = logs.filter(l => l.category === filters.category);
    if (filters?.listId) logs = logs.filter(l => l.listId === filters.listId);
    return logs.slice(offset, offset + limit);
  }

  addLog(entry: Omit<LogEntry, 'id' | 'timestamp'>): LogEntry {
    const log: LogEntry = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.db.logs.push(log);
    // Keep max 5000 logs in memory
    if (this.db.logs.length > 5000) {
      this.db.logs = this.db.logs.slice(-5000);
    }
    this.debouncedSave();
    return log;
  }

  clearLogs(): void {
    this.db.logs = [];
    this.debouncedSave();
  }
}

export const storage = new StorageService();
