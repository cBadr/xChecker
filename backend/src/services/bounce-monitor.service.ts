import { ImapFlow } from 'imapflow';
import { storage } from './storage.service';
import { parseBounceMessage } from './bounce-parser.service';
import { logger } from '../config/logger';
import { emitLog, emitListUpdate } from '../socket';
import type { SmtpAccount, EmailEntry } from '../types';

interface AccountMonitor {
  accountId: string;
  client: ImapFlow | null;
  timer: NodeJS.Timeout | null;
  running: boolean;
  lastSeenUid: number;
}

class BounceMonitorService {
  private monitors = new Map<string, AccountMonitor>();
  private started = false;

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    await this.reconcile();
  }

  async stop(): Promise<void> {
    this.started = false;
    for (const m of this.monitors.values()) {
      if (m.timer) clearInterval(m.timer);
      try { await m.client?.logout(); } catch { /* ignore */ }
    }
    this.monitors.clear();
  }

  // Re-sync monitors with current active SMTP accounts that have IMAP configured
  async reconcile(): Promise<void> {
    if (!this.started) return;
    const accounts = storage.getSmtpAccounts().filter(
      a => a.status === 'active' && a.imapHost && a.user && a.password
    );
    const validIds = new Set(accounts.map(a => a.id));

    // Remove monitors for accounts no longer eligible
    for (const [id, m] of this.monitors) {
      if (!validIds.has(id)) {
        if (m.timer) clearInterval(m.timer);
        try { await m.client?.logout(); } catch { /* ignore */ }
        this.monitors.delete(id);
      }
    }

    // Start monitors for new accounts
    for (const acc of accounts) {
      if (!this.monitors.has(acc.id)) {
        this.spawn(acc);
      }
    }
  }

  private spawn(account: SmtpAccount): void {
    const monitor: AccountMonitor = {
      accountId: account.id,
      client: null,
      timer: null,
      running: false,
      lastSeenUid: 0,
    };
    this.monitors.set(account.id, monitor);

    const intervalSec = Math.max(5, storage.getSettings().bounceCheckIntervalSeconds || 15);
    monitor.timer = setInterval(() => {
      if (!monitor.running) this.pollOnce(account.id).catch(err => {
        logger.warn(`[Bounce] poll error for ${account.user}: ${err.message}`);
      });
    }, intervalSec * 1000);

    // First run immediately
    this.pollOnce(account.id).catch(() => { /* already logged */ });
  }

  private async pollOnce(accountId: string): Promise<void> {
    const monitor = this.monitors.get(accountId);
    if (!monitor || monitor.running) return;

    const account = storage.getSmtpAccount(accountId);
    if (!account || !account.imapHost) return;

    monitor.running = true;
    const client = new ImapFlow({
      host: account.imapHost,
      port: account.imapPort || 993,
      secure: account.imapSecure ?? true,
      auth: { user: account.user, pass: account.password },
      logger: false,
      tls: { rejectUnauthorized: false },
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        const settings = storage.getSettings();
        const moveFolder = settings.bounceMoveFolder || 'Verified-Bounces';
        await this.ensureFolder(client, moveFolder);

        // Collect pending-bounce entries grouped by token for fast lookup
        const pendingByToken = await this.buildPendingTokenMap();
        if (pendingByToken.size === 0) {
          return;
        }

        // Fetch unseen messages — narrow net, cheap
        const uids: number[] = [];
        for await (const msg of client.fetch({ seen: false }, { uid: true, envelope: true })) {
          uids.push(msg.uid);
        }

        for (const uid of uids) {
          try {
            const { content } = await client.download(String(uid), undefined, { uid: true });
            const chunks: Buffer[] = [];
            for await (const c of content) chunks.push(c as Buffer);
            const raw = Buffer.concat(chunks);

            const parsed = await parseBounceMessage(raw);
            if (!parsed.isBounce) {
              continue;
            }

            // Match by verify token first (most reliable), then by recipient
            const matched = this.matchBounce(parsed, pendingByToken);
            if (matched.length === 0) {
              // Mark as read anyway so we don't reprocess
              await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
              continue;
            }

            for (const { listId, entry } of matched) {
              await this.applyBounce(listId, entry, parsed);
            }

            // Move to bounces folder and mark seen
            try {
              await client.messageMove(String(uid), moveFolder, { uid: true });
            } catch {
              await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
            }
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            logger.warn(`[Bounce] failed to process UID ${uid}: ${msg}`);
          }
        }
      } finally {
        lock.release();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.warn(`[Bounce] IMAP error for ${account.user}: ${msg}`);
    } finally {
      try { await client.logout(); } catch { /* ignore */ }
      monitor.running = false;
    }
  }

  private async ensureFolder(client: ImapFlow, folder: string): Promise<void> {
    try {
      await client.mailboxCreate(folder);
    } catch {
      /* likely already exists */
    }
  }

  private async buildPendingTokenMap(): Promise<Map<string, { listId: string; entry: EmailEntry }>> {
    const map = new Map<string, { listId: string; entry: EmailEntry }>();
    const lists = storage.getLists();
    for (const list of lists) {
      if (list.status !== 'awaiting-bounces' && list.status !== 'completed' && list.status !== 'processing') continue;
      const emails = await storage.getEmails(list.id);
      for (const e of emails) {
        if (e.status === 'pending-bounce' && e.verifyToken) {
          map.set(e.verifyToken.toLowerCase(), { listId: list.id, entry: e });
        }
      }
    }
    return map;
  }

  private matchBounce(
    parsed: Awaited<ReturnType<typeof parseBounceMessage>>,
    pending: Map<string, { listId: string; entry: EmailEntry }>,
  ): Array<{ listId: string; entry: EmailEntry }> {
    const hits: Array<{ listId: string; entry: EmailEntry }> = [];
    const seen = new Set<string>();

    for (const token of parsed.verifyTokens) {
      const match = pending.get(token.toLowerCase());
      if (match && !seen.has(match.entry.id)) {
        hits.push(match);
        seen.add(match.entry.id);
      }
    }

    if (hits.length > 0) return hits;

    // Fallback: match by recipient address
    const recipientSet = new Set(parsed.failedRecipients.map(r => r.toLowerCase()));
    for (const { listId, entry } of pending.values()) {
      if (recipientSet.has(entry.email.toLowerCase()) && !seen.has(entry.id)) {
        hits.push({ listId, entry });
        seen.add(entry.id);
      }
    }
    return hits;
  }

  private async applyBounce(
    listId: string,
    entry: EmailEntry,
    parsed: Awaited<ReturnType<typeof parseBounceMessage>>,
  ): Promise<void> {
    const reason = parsed.diagnosticText || parsed.originalSubject || 'Bounce received';
    const code = parsed.statusCode;
    const nowIso = new Date().toISOString();

    const updatedEntry: Partial<EmailEntry> = {
      status: 'invalid',
      verification: {
        ...(entry.verification || { bounced: false, attempts: 0 }),
        bounced: true,
        bouncedReason: reason,
        bouncedCode: code,
        bounceReceivedAt: nowIso,
      },
      logs: [...entry.logs, `[Bounce] ${code || ''} ${reason}`.trim()],
    };

    const map = new Map<string, Partial<EmailEntry>>();
    map.set(entry.id, updatedEntry);
    await storage.updateEmailsBatch(listId, map);

    storage.addLog({
      level: 'info',
      category: 'bounce',
      message: `Bounce matched for ${entry.email} — marked invalid`,
      listId,
      emailId: entry.id,
    });
    emitLog({
      level: 'info',
      category: 'bounce',
      message: `${entry.email} → bounce received (${code || 'n/a'})`,
      listId,
      timestamp: nowIso,
    });
    emitListUpdate(listId, { bounce: { emailId: entry.id, email: entry.email, code, reason } });
  }
}

export const bounceMonitor = new BounceMonitorService();
