import pLimit from 'p-limit';
import isEmail from 'validator/lib/isEmail';
import { storage } from '../services/storage.service';
import { sendTestEmail } from '../services/smtp-send.service';
import { mxService } from '../services/mx.service';
import { detectCatchAll } from '../services/smtp-verify.service';
import { emitProgress, emitLog, emitStageComplete, emitListUpdate } from '../socket';
import { logger } from '../config/logger';
import type { ListStats, EmailEntry, SmtpAccount, ProxyConfig } from '../types';

type ErrorType = 'rejection' | 'proxy' | 'smtp' | 'transient';

function classifyError(error: string, responseCode: number | undefined, usingProxy: boolean): ErrorType {
  if (responseCode && responseCode >= 550) return 'rejection';
  if (/\b55[0-9]\b/.test(error)) return 'rejection';
  if (/user.{0,15}(unknown|not found|does not exist|invalid)|no such (user|recipient)|mailbox.{0,20}(unavailable|not found|disabled|invalid)|address.{0,10}rejected|recipient.{0,15}(rejected|does not exist)/i.test(error)) {
    return 'rejection';
  }
  if (responseCode === 535 || /EAUTH|535|authentication.{0,15}(fail|error|invalid)|invalid.{0,10}(credentials|password|login)/i.test(error)) return 'smtp';
  if (responseCode === 421 || /421|too many.{0,10}connect|rate.?limit/i.test(error)) return 'smtp';
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ECONNRESET|connection.{0,15}(timeout|refused|reset)|socket.{0,10}timeout/i.test(error)) {
    return usingProxy ? 'proxy' : 'smtp';
  }
  if (/socks/i.test(error) && usingProxy) return 'proxy';
  return 'transient';
}

function genToken(): string {
  const rand = Math.random().toString(36).substring(2, 14) + Math.random().toString(36).substring(2, 14);
  return `evp-${rand.replace(/[^a-z0-9]/g, '').slice(0, 30)}`;
}

function emailSyntaxValid(email: string): boolean {
  if (!isEmail(email, { allow_utf8_local_part: false })) return false;
  const user = email.split('@')[0];
  if (user.length <= 2) return false;
  return true;
}

function countStats(emails: EmailEntry[]): ListStats {
  return {
    total: emails.length,
    valid: emails.filter(e => e.status === 'valid').length,
    invalid: emails.filter(e => e.status === 'invalid').length,
    catchAll: emails.filter(e => e.status === 'catch-all').length,
    disposable: emails.filter(e => e.status === 'disposable').length,
    risky: emails.filter(e => e.status === 'risky').length,
    bounced: emails.filter(e => e.verification?.bounced).length,
    error: emails.filter(e => e.status === 'error').length,
    pending: emails.filter(e => e.status === 'pending').length,
    awaitingBounce: emails.filter(e => e.status === 'pending-bounce').length,
  };
}

export async function runVerification(listId: string): Promise<void> {
  const list = storage.getList(listId);
  if (!list) throw new Error(`List ${listId} not found`);

  const settings = storage.getSettings();

  const log = (msg: string, level: 'info' | 'warn' | 'error' = 'info') => {
    logger.log(level, `[Verify][${listId}] ${msg}`);
    emitLog({ level, message: msg, category: 'verify', listId, timestamp: new Date().toISOString() });
    storage.addLog({ level, category: 'verify', message: msg, listId });
  };

  storage.updateList(listId, { status: 'processing' });

  try {
    if (settings.verificationMode === 'smtp-handshake') {
      await runHandshakeFlow(listId, log);
      return;
    }
    await runSendBounceFlow(listId, log);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error && err.stack ? err.stack.split('\n').slice(0, 5).join(' | ') : '';
    log(`❌ Fatal error in verification flow: ${msg}`, 'error');
    if (stack) log(`Stack: ${stack}`, 'error');
    storage.updateList(listId, { status: 'error' });
    emitListUpdate(listId, { status: 'error', error: msg });
    throw err;
  }
}

async function runSendBounceFlow(
  listId: string,
  log: (msg: string, level?: 'info' | 'warn' | 'error') => void,
): Promise<void> {
  const settings = storage.getSettings();

  const activeSmtp = storage.getSmtpAccounts().filter(a =>
    a.status === 'active' && a.imapHost && a.user && a.password,
  );
  if (activeSmtp.length === 0) {
    log('No active SMTP accounts with IMAP configured. Aborting.', 'error');
    storage.updateList(listId, { status: 'error' });
    return;
  }

  const templateId = settings.selectedTemplateId;
  const template = templateId ? storage.getTemplate(templateId) : storage.getTemplates()[0];
  if (!template) {
    log('No template selected. Aborting.', 'error');
    storage.updateList(listId, { status: 'error' });
    return;
  }
  log(`Starting verification: ${activeSmtp.length} SMTP/IMAP account(s), template "${template.name}"`);

  const allEmails = await storage.getEmails(listId);
  const total = allEmails.length;

  if (total === 0) {
    storage.updateList(listId, { status: 'completed', progress: 100 });
    emitStageComplete(listId, 1);
    return;
  }

  // ── Pre-pass: syntax + duplicates ────────────────────────────────────────
  const seen = new Set<string>();
  for (const e of allEmails) {
    if (e.verification) seen.add(e.email.toLowerCase()); // already processed entries
  }

  for (const entry of allEmails) {
    if (entry.status !== 'pending') continue;
    const lower = entry.email.toLowerCase();
    if (!emailSyntaxValid(lower)) {
      entry.syntaxValid = false;
      entry.status = 'invalid';
      entry.logs.push('[Verify] Invalid syntax');
      continue;
    }
    if (seen.has(lower)) {
      entry.isDuplicate = true;
      entry.status = 'invalid';
      entry.logs.push('[Verify] Duplicate');
      continue;
    }
    seen.add(lower);
    entry.syntaxValid = true;
  }
  await storage.saveEmails(listId, allEmails);

  // ── Pick targets to send to ──────────────────────────────────────────────
  const targets = allEmails.filter(e => e.status === 'pending');
  const targetCount = targets.length;
  log(`${targetCount}/${total} emails pass syntax/duplicate pre-check → sending`);

  if (targetCount === 0) {
    const stats = countStats(allEmails);
    storage.updateList(listId, { status: 'completed', progress: 100, stats });
    emitStageComplete(listId, 1);
    return;
  }

  // ── Session-scoped bans ──────────────────────────────────────────────────
  const bannedProxyIds = new Set<string>();
  const bannedSmtpIds = new Set<string>();
  const catchAllCache = new Map<string, boolean>();
  const mxCache = new Map<string, string[]>();

  let smtpRoundRobin = 0;
  let processed = 0;
  const minuteWindow: number[] = [];
  const hourWindow: number[] = [];
  const updates = new Map<string, Partial<EmailEntry>>();

  const getNextSmtp = (): SmtpAccount | null => {
    const available = activeSmtp.filter(a =>
      !bannedSmtpIds.has(a.id) &&
      (a.maxDaily === 0 || a.dailyCount < a.maxDaily),
    );
    if (available.length === 0) return null;
    const acc = available[smtpRoundRobin % available.length];
    smtpRoundRobin++;
    return acc;
  };

  const getNextProxy = (): ProxyConfig | null => {
    if (settings.proxyMode === 'none') return null;
    const available = storage.getProxies().filter(p =>
      p.status === 'active' && !bannedProxyIds.has(p.id),
    );
    if (available.length === 0) return null;
    if (settings.proxyMode === 'fixed') {
      return available.find(p => p.id === settings.fixedProxyId) ?? available[0];
    }
    return available[Math.floor(Math.random() * available.length)];
  };

  const checkRateLimit = async () => {
    const now = Date.now();
    while (minuteWindow.length && minuteWindow[0] < now - 60000) minuteWindow.shift();
    while (hourWindow.length && hourWindow[0] < now - 3600000) hourWindow.shift();
    if (settings.rateLimitPerMinute > 0 && minuteWindow.length >= settings.rateLimitPerMinute) {
      const wait = minuteWindow[0] + 60000 - now;
      log(`Rate limit/min — waiting ${Math.round(wait / 1000)}s`);
      await new Promise(r => setTimeout(r, wait));
    }
    if (settings.rateLimitPerHour > 0 && hourWindow.length >= settings.rateLimitPerHour) {
      const wait = hourWindow[0] + 3600000 - now;
      log(`Rate limit/hour — waiting ${Math.round(wait / 60000)}min`);
      await new Promise(r => setTimeout(r, wait));
    }
    minuteWindow.push(now);
    hourWindow.push(now);
  };

  const isCatchAllDomain = async (domain: string, smtp: SmtpAccount, proxy: ProxyConfig | null): Promise<boolean> => {
    if (!settings.detectCatchAll) return false;
    if (catchAllCache.has(domain)) return catchAllCache.get(domain)!;

    try {
      let mxRecords = mxCache.get(domain);
      if (!mxRecords) {
        const records = await mxService.resolveMx(domain);
        mxRecords = records.map(r => r.exchange);
        mxCache.set(domain, mxRecords);
      }
      if (mxRecords.length === 0) {
        catchAllCache.set(domain, false);
        return false;
      }

      const isCA = await detectCatchAll(
        domain,
        mxRecords[0],
        smtp.fromEmail,
        settings.verifyFromDomain,
        settings.catchAllSmtpTimeout,
        proxy || undefined,
      );
      catchAllCache.set(domain, isCA);
      return isCA;
    } catch {
      catchAllCache.set(domain, false);
      return false;
    }
  };

  const limit = pLimit(settings.concurrent);

  const processEmail = async (emailEntry: EmailEntry): Promise<void> => {
    const listStatus = storage.getList(listId)?.status;
    if (listStatus === 'paused' || listStatus === 'stopped') return;

    await checkRateLimit();

    const emailLogs = [...emailEntry.logs];
    let attempts = 0;
    let success = false;
    let rejected = false;
    let lastError = '';
    let lastResponseCode: number | undefined;
    let usedSmtp: SmtpAccount | null = null;
    let usedProxy: ProxyConfig | null = null;
    let tokenUsed: string | undefined;

    // ── Catch-all pre-check ─────────────────────────────────────────────
    const firstSmtp = getNextSmtp();
    if (!firstSmtp) {
      updates.set(emailEntry.id, {
        status: 'error',
        logs: [...emailLogs, '[Verify] No available SMTP accounts'],
      });
      return;
    }
    const firstProxy = getNextProxy();

    if (settings.detectCatchAll) {
      const isCA = await isCatchAllDomain(emailEntry.domain, firstSmtp, firstProxy);
      if (isCA) {
        emailLogs.push('[Verify] Catch-all domain — cannot verify via send/bounce');
        const status = settings.skipCatchAll ? 'catch-all' : 'risky';
        updates.set(emailEntry.id, {
          status,
          logs: emailLogs,
          verification: {
            bounced: false,
            attempts: 0,
            bouncedReason: 'Catch-all domain',
          },
        });
        return;
      }
    }

    // ── Send attempt loop ────────────────────────────────────────────────
    while (attempts < settings.retryAttempts && !success && !rejected) {
      const smtp = attempts === 0 ? firstSmtp : getNextSmtp();
      if (!smtp) {
        lastError = 'No available SMTP accounts';
        break;
      }

      const proxy = attempts === 0 ? firstProxy : getNextProxy();
      usedSmtp = smtp;
      usedProxy = proxy;
      attempts++;
      const token = genToken();
      tokenUsed = token;

      try {
        const result = await sendTestEmail({
          to: emailEntry.email,
          subject: template.subject,
          text: template.type === 'txt' ? template.content : undefined,
          html: template.type === 'html' ? template.content : undefined,
          smtp,
          proxy: proxy ?? undefined,
          timeout: settings.timeout,
          verifyToken: token,
        });

        if (result.success) {
          success = true;
          lastError = '';
          emailLogs.push(`[Verify] Accepted by server via ${smtp.user}${proxy ? ` → proxy ${proxy.host}` : ''} (token: ${token})`);
          storage.updateSmtpAccount(smtp.id, {
            usageCount: smtp.usageCount + 1,
            dailyCount: smtp.dailyCount + 1,
            lastUsed: new Date().toISOString(),
          });
        } else {
          lastError = result.error ?? 'Unknown error';
          lastResponseCode = result.responseCode;
          const errType = classifyError(lastError, lastResponseCode, !!proxy);
          emailLogs.push(`[Verify] Attempt ${attempts} (${errType}): ${lastError}`);

          if (errType === 'rejection') {
            rejected = true;
            log(`${emailEntry.email} → rejected by server (${lastResponseCode ?? '?'}): ${lastError}`, 'warn');
          } else if (errType === 'proxy' && proxy) {
            bannedProxyIds.add(proxy.id);
          } else if (errType === 'smtp') {
            bannedSmtpIds.add(smtp.id);
          } else if (attempts < settings.retryAttempts) {
            await new Promise(r => setTimeout(r, 2000));
          }
        }
      } catch (err: unknown) {
        lastError = err instanceof Error ? err.message : String(err);
        lastResponseCode = (err as { responseCode?: number }).responseCode;
        const errType = classifyError(lastError, lastResponseCode, !!proxy);
        emailLogs.push(`[Verify] Attempt ${attempts} exception (${errType}): ${lastError}`);
        if (errType === 'rejection') rejected = true;
        else if (errType === 'proxy' && proxy) bannedProxyIds.add(proxy.id);
        else if (errType === 'smtp') bannedSmtpIds.add(smtp.id);
        else if (attempts < settings.retryAttempts) await new Promise(r => setTimeout(r, 2000));
      }
    }

    // ── Classify outcome ─────────────────────────────────────────────────
    const nowIso = new Date().toISOString();
    const deadline = new Date(Date.now() + settings.bounceWaitMinutes * 60_000).toISOString();

    if (rejected) {
      updates.set(emailEntry.id, {
        status: 'invalid',
        logs: emailLogs,
        verifyToken: tokenUsed,
        verification: {
          verifyToken: tokenUsed,
          smtpAccountId: usedSmtp?.id,
          proxyId: usedProxy?.id,
          sendResponse: lastError,
          sendResponseCode: lastResponseCode,
          bounced: true,
          bouncedReason: lastError,
          attempts,
        },
      });
    } else if (success) {
      // Accepted → enter bounce-waiting state
      updates.set(emailEntry.id, {
        status: 'pending-bounce',
        logs: emailLogs,
        verifyToken: tokenUsed,
        verification: {
          verifyToken: tokenUsed,
          smtpAccountId: usedSmtp?.id,
          proxyId: usedProxy?.id,
          sendResponse: 'Accepted',
          sentAt: nowIso,
          templateId: template.id,
          bounced: false,
          attempts,
          bounceDeadline: deadline,
        },
      });
    } else {
      updates.set(emailEntry.id, {
        status: 'error',
        logs: emailLogs,
        verification: {
          verifyToken: tokenUsed,
          smtpAccountId: usedSmtp?.id,
          proxyId: usedProxy?.id,
          sendResponse: lastError,
          sendResponseCode: lastResponseCode,
          bounced: false,
          bouncedReason: lastError,
          attempts,
        },
      });
    }

    processed++;

    if (processed % 5 === 0 || processed === targetCount) {
      const snapshot = new Map(updates);
      updates.clear();
      await storage.updateEmailsBatch(listId, snapshot);
      const current = await storage.getEmails(listId);
      const stats = countStats(current);
      const progress = Math.round((processed / targetCount) * 100);
      storage.updateList(listId, { progress, stats, processedCount: processed });
      emitProgress({ listId, processed, total: targetCount, stats });
    }

    if (settings.delay > 0) await new Promise(r => setTimeout(r, settings.delay));
  };

  await Promise.all(targets.map(e => limit(() => processEmail(e))));

  if (updates.size > 0) {
    await storage.updateEmailsBatch(listId, updates);
  }

  const currentEmails = await storage.getEmails(listId);
  const stats = countStats(currentEmails);
  const awaiting = currentEmails.filter(e => e.status === 'pending-bounce').length;

  if (awaiting > 0) {
    log(`Send phase complete. Awaiting bounces for ${awaiting} emails (window: ${settings.bounceWaitMinutes}min).`);
    storage.updateList(listId, { status: 'awaiting-bounces', progress: 100, stats });
    emitListUpdate(listId, { status: 'awaiting-bounces', stats });
    // Scheduler will finalize once deadlines pass
    scheduleFinalize(listId);
  } else {
    storage.updateList(listId, { status: 'completed', progress: 100, stats });
    log(`Verification complete. valid=${stats.valid} invalid=${stats.invalid} catch-all=${stats.catchAll} error=${stats.error}`);
    emitStageComplete(listId, 1);
    emitListUpdate(listId, { status: 'completed', stats });
  }
}

// ── Bounce deadline finalizer ────────────────────────────────────────────────

const finalizeTimers = new Map<string, NodeJS.Timeout>();

function scheduleFinalize(listId: string): void {
  if (finalizeTimers.has(listId)) return;
  const timer = setInterval(() => {
    finalizePendingBounces(listId).catch(err => {
      logger.warn(`[Verify] finalize error for list ${listId}: ${err.message}`);
    });
  }, 30_000);
  finalizeTimers.set(listId, timer);
}

function clearFinalize(listId: string): void {
  const t = finalizeTimers.get(listId);
  if (t) {
    clearInterval(t);
    finalizeTimers.delete(listId);
  }
}

export async function finalizePendingBounces(listId: string): Promise<void> {
  const list = storage.getList(listId);
  if (!list) { clearFinalize(listId); return; }
  if (list.status !== 'awaiting-bounces') { clearFinalize(listId); return; }

  const emails = await storage.getEmails(listId);
  const now = Date.now();
  const updates = new Map<string, Partial<EmailEntry>>();

  for (const e of emails) {
    if (e.status !== 'pending-bounce') continue;
    const deadline = e.verification?.bounceDeadline;
    if (!deadline) continue;
    if (new Date(deadline).getTime() <= now) {
      updates.set(e.id, {
        status: 'valid',
        logs: [...e.logs, '[Verify] No bounce within window → valid'],
      });
    }
  }

  if (updates.size > 0) {
    await storage.updateEmailsBatch(listId, updates);
  }

  const refreshed = await storage.getEmails(listId);
  const stillPending = refreshed.filter(e => e.status === 'pending-bounce').length;
  const stats = countStats(refreshed);

  if (stillPending === 0) {
    storage.updateList(listId, { status: 'completed', progress: 100, stats });
    emitStageComplete(listId, 1);
    emitListUpdate(listId, { status: 'completed', stats });
    clearFinalize(listId);
  } else {
    storage.updateList(listId, { stats });
    emitListUpdate(listId, { stats, awaitingBounce: stillPending });
  }
}

// Called at startup to resume finalizers for lists stuck in awaiting-bounces
export function resumeFinalizers(): void {
  const lists = storage.getLists();
  for (const list of lists) {
    if (list.status === 'awaiting-bounces') {
      scheduleFinalize(list.id);
    }
  }
}

// ── Handshake (experimental) flow ────────────────────────────────────────────
// Uses raw SMTP RCPT TO conversation. No real email is sent.
// Runs with high concurrency through rotating proxies. Bans proxies that fail
// repeatedly within the session and retries the same email on another proxy.

import { smtpVerify } from '../services/smtp-verify.service';

async function runHandshakeFlow(
  listId: string,
  log: (msg: string, level?: 'info' | 'warn' | 'error') => void,
): Promise<void> {
  const settings = storage.getSettings();

  // ── Preflight diagnostics ─────────────────────────────────────────────
  const allProxies = storage.getProxies();
  const activeProxies = allProxies.filter(p => p.status === 'active');

  log('═══════════════════════════════════════════════════════════════');
  log('🔎 Handshake Verification — preflight');
  log(`Mode: smtp-handshake · threads: ${settings.handshakeConcurrent} · retry: ${settings.handshakeRetryAttempts}`);
  log(`Port: ${settings.handshakePort} · timeout: ${settings.handshakeTimeout}ms · proxy ban threshold: ${settings.handshakeProxyFailureThreshold}`);
  log(`Proxy mode: ${settings.proxyMode} · total proxies: ${allProxies.length} · active: ${activeProxies.length}`);
  log(`From: ${settings.verifyFromEmail} · From domain: ${settings.verifyFromDomain}`);

  if (settings.proxyMode !== 'none' && activeProxies.length === 0) {
    log('⚠️  Proxy mode is enabled but no active proxies are configured. Every connection will be attempted directly or fail.', 'warn');
  }
  if (settings.handshakePort === 25 && settings.proxyMode === 'none') {
    log('⚠️  Port 25 is commonly blocked for outbound traffic on residential/cloud ISPs. If every email errors with timeout, try routing through SOCKS5 proxies or switch verification mode.', 'warn');
  }
  if (/emailverifier\.pro$/i.test(settings.verifyFromDomain)) {
    log('⚠️  Default verifyFromDomain is still "emailverifier.pro". Many MX servers reject unknown domains — change it to a real domain you own in Settings.', 'warn');
  }

  const allEmails = await storage.getEmails(listId);
  const total = allEmails.length;
  log(`List has ${total} emails total`);

  if (total === 0) {
    log('List is empty — marking completed.', 'warn');
    storage.updateList(listId, { status: 'completed', progress: 100 });
    emitStageComplete(listId, 1);
    return;
  }

  // ── Preflight: syntax + duplicates ────────────────────────────────────
  const seen = new Set<string>();
  for (const e of allEmails) if (e.verification) seen.add(e.email.toLowerCase());

  let invalidSyntax = 0;
  let duplicates = 0;
  for (const entry of allEmails) {
    if (entry.status !== 'pending') continue;
    const lower = entry.email.toLowerCase();
    if (!emailSyntaxValid(lower)) {
      entry.syntaxValid = false;
      entry.status = 'invalid';
      entry.logs.push('[Handshake] Invalid syntax');
      invalidSyntax++;
      continue;
    }
    if (seen.has(lower)) {
      entry.isDuplicate = true;
      entry.status = 'invalid';
      entry.logs.push('[Handshake] Duplicate');
      duplicates++;
      continue;
    }
    seen.add(lower);
    entry.syntaxValid = true;
  }
  await storage.saveEmails(listId, allEmails);
  log(`Pre-check: ${invalidSyntax} invalid-syntax · ${duplicates} duplicates`);

  const targets = allEmails.filter(e => e.status === 'pending');
  const targetCount = targets.length;
  log(`${targetCount}/${total} emails queued for SMTP handshake`);

  if (targetCount === 0) {
    const stats = countStats(allEmails);
    storage.updateList(listId, { status: 'completed', progress: 100, stats });
    emitStageComplete(listId, 1);
    emitListUpdate(listId, { status: 'completed', stats });
    return;
  }

  log('═══════════════════════════════════════════════════════════════');

  // ── Proxy pool with failure tracking ──────────────────────────────────
  const bannedProxyIds = new Set<string>();
  const proxyFailures = new Map<string, number>();
  const failureThreshold = Math.max(1, settings.handshakeProxyFailureThreshold);
  const mxCache = new Map<string, string[]>();
  const updates = new Map<string, Partial<EmailEntry>>();
  let processed = 0;

  const availableProxies = (): ProxyConfig[] =>
    storage.getProxies().filter(p => p.status === 'active' && !bannedProxyIds.has(p.id));

  const pickProxy = (): ProxyConfig | null => {
    if (settings.proxyMode === 'none') return null;
    const pool = availableProxies();
    if (pool.length === 0) return null;
    if (settings.proxyMode === 'fixed') {
      return pool.find(p => p.id === settings.fixedProxyId) ?? pool[0];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const recordProxyFailure = (proxyId: string): boolean => {
    const n = (proxyFailures.get(proxyId) || 0) + 1;
    proxyFailures.set(proxyId, n);
    if (n >= failureThreshold) {
      bannedProxyIds.add(proxyId);
      return true;
    }
    return false;
  };

  const getMx = async (domain: string): Promise<{ records: string[]; error?: string }> => {
    const cached = mxCache.get(domain);
    if (cached) return { records: cached };
    try {
      const records = await mxService.resolveMx(domain);
      const mx = records.map(r => r.exchange);
      mxCache.set(domain, mx);
      return { records: mx };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      mxCache.set(domain, []);
      return { records: [], error: msg };
    }
  };

  const classifyHandshake = (code: number, message: string, usedProxy: boolean): {
    status: EmailEntry['status'];
    isProxyIssue: boolean;
    reason: string;
  } => {
    if (code === 250 || code === 251 || code === 252) {
      return { status: 'valid', isProxyIssue: false, reason: `Accepted (${code})` };
    }
    if (code >= 550 && code <= 559) {
      return { status: 'invalid', isProxyIssue: false, reason: `Permanent rejection (${code})` };
    }
    if (/user.{0,15}(unknown|not found|does not exist)|no such user|mailbox.{0,15}(unavailable|not found)/i.test(message)) {
      return { status: 'invalid', isProxyIssue: false, reason: 'Recipient not found (text match)' };
    }
    if (code >= 400 && code < 500) {
      return { status: 'risky', isProxyIssue: false, reason: `Temporary rejection / greylist (${code})` };
    }
    if (code === 0 && usedProxy) {
      return { status: 'error', isProxyIssue: true, reason: 'Connection failed via proxy — likely proxy issue' };
    }
    if (code === 0) {
      return { status: 'error', isProxyIssue: false, reason: 'Direct connection failed — port blocked or MX unreachable' };
    }
    return { status: 'error', isProxyIssue: false, reason: `Unhandled response (${code})` };
  };

  const processEmail = async (email: EmailEntry): Promise<void> => {
    const listStatus = storage.getList(listId)?.status;
    if (listStatus === 'paused' || listStatus === 'stopped') return;

    const logs = [...email.logs];

    // ── MX lookup ────────────────────────────────────────────────────
    const mxResult = await getMx(email.domain);
    if (mxResult.records.length === 0) {
      const reason = mxResult.error ? `DNS error: ${mxResult.error}` : 'No MX records';
      logs.push(`[Handshake] ${email.email} — ${reason}`);
      log(`${email.email} → ${reason}`, 'warn');
      updates.set(email.id, {
        status: 'invalid',
        logs,
        verification: { bounced: false, attempts: 0, bouncedReason: reason },
      });
      return;
    }
    const mxHost = mxResult.records[0];
    logs.push(`[Handshake] ${email.email} — resolved MX: ${mxHost} (of ${mxResult.records.length})`);

    // ── Send attempt loop ───────────────────────────────────────────
    let attempt = 0;
    let lastMessage = '';
    let lastCode = 0;
    let usedProxy: ProxyConfig | null = null;
    let finalStatus: EmailEntry['status'] = 'error';
    let finalReason = 'Retries exhausted without a conclusive response';
    let fullConversation: string[] = [];

    while (attempt < settings.handshakeRetryAttempts) {
      attempt++;
      const proxy = pickProxy();
      usedProxy = proxy;
      const proxyLabel = proxy ? `proxy ${proxy.host}:${proxy.port}` : 'direct';

      logs.push(`[Handshake] Attempt ${attempt}/${settings.handshakeRetryAttempts} via ${proxyLabel} → ${mxHost}:${settings.handshakePort}`);

      let result;
      try {
        result = await smtpVerify({
          email: email.email,
          mxHost,
          fromEmail: settings.verifyFromEmail,
          fromDomain: settings.verifyFromDomain,
          timeout: settings.handshakeTimeout,
          port: settings.handshakePort,
          proxy: proxy ?? undefined,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        logs.push(`[Handshake] Attempt ${attempt} threw: ${msg}`);
        log(`${email.email} → exception in smtpVerify: ${msg}`, 'error');
        lastMessage = msg;
        lastCode = 0;
        if (proxy) {
          const banned = recordProxyFailure(proxy.id);
          if (banned) log(`Proxy ${proxy.host}:${proxy.port} banned (exceeded ${failureThreshold} failures)`, 'warn');
        }
        if (attempt < settings.handshakeRetryAttempts) {
          await new Promise(r => setTimeout(r, 500));
          continue;
        }
        finalStatus = 'error';
        finalReason = msg;
        break;
      }

      lastMessage = result.message;
      lastCode = result.code;
      fullConversation = result.conversation || [];

      const { status, isProxyIssue, reason } = classifyHandshake(result.code, result.message, !!proxy);

      const attemptLog = `[Handshake] Attempt ${attempt} → code=${result.code} msg="${result.message}" via ${proxyLabel} → ${reason}`;
      logs.push(attemptLog);
      log(`${email.email}: ${reason} (${result.code}) via ${proxyLabel}`,
          status === 'error' || status === 'risky' ? 'warn' : 'info');

      if (isProxyIssue && proxy) {
        const banned = recordProxyFailure(proxy.id);
        if (banned) {
          log(`Proxy ${proxy.host}:${proxy.port} BANNED this session (${proxyFailures.get(proxy.id)} failures)`, 'warn');
        }
        if (attempt < settings.handshakeRetryAttempts) {
          const remaining = availableProxies().length;
          if (remaining === 0 && settings.proxyMode !== 'none') {
            logs.push('[Handshake] No more usable proxies — aborting retries');
            log(`${email.email} → proxy pool exhausted`, 'error');
            finalStatus = 'error';
            finalReason = 'Proxy pool exhausted';
            break;
          }
          await new Promise(r => setTimeout(r, 300));
          continue;
        }
        finalStatus = 'error';
        finalReason = reason;
        break;
      }

      finalStatus = status;
      finalReason = reason;
      break;
    }

    // Dump SMTP conversation on any non-valid outcome for debugging
    if (finalStatus !== 'valid' && fullConversation.length > 0) {
      logs.push('[Handshake] SMTP conversation:');
      for (const line of fullConversation.slice(-20)) {
        logs.push(`    ${line}`);
      }
    }

    updates.set(email.id, {
      status: finalStatus,
      logs,
      verification: {
        bounced: finalStatus === 'invalid',
        bouncedReason: finalReason,
        bouncedCode: lastCode ? String(lastCode) : undefined,
        sendResponse: lastMessage,
        sendResponseCode: lastCode,
        proxyId: usedProxy?.id,
        mxHost,
        attempts: attempt,
      },
    });

    processed++;

    // Flush every email so the user sees live progress
    const snapshot = new Map(updates);
    updates.clear();
    await storage.updateEmailsBatch(listId, snapshot);

    if (processed % 5 === 0 || processed === targetCount) {
      const current = await storage.getEmails(listId);
      const stats = countStats(current);
      const progress = Math.round((processed / targetCount) * 100);
      storage.updateList(listId, { progress, stats, processedCount: processed });
      emitProgress({ listId, processed, total: targetCount, stats });
    }
  };

  const limit = pLimit(Math.max(1, settings.handshakeConcurrent));
  await Promise.all(targets.map(e => limit(() => processEmail(e))));

  if (updates.size > 0) {
    await storage.updateEmailsBatch(listId, updates);
  }

  const finalEmails = await storage.getEmails(listId);
  const stats = countStats(finalEmails);
  storage.updateList(listId, { status: 'completed', progress: 100, stats });
  log('═══════════════════════════════════════════════════════════════');
  log(`✅ Handshake done · valid=${stats.valid} invalid=${stats.invalid} risky=${stats.risky} error=${stats.error}`);
  log(`Banned proxies: ${bannedProxyIds.size}/${allProxies.length} · MX cache: ${mxCache.size} domains`);
  if (stats.error > 0 && bannedProxyIds.size === allProxies.length && allProxies.length > 0) {
    log('⚠️  All proxies were banned. Check proxy credentials, SOCKS5 reachability, or increase the ban threshold.', 'warn');
  }
  if (stats.error > stats.valid + stats.invalid) {
    log('⚠️  More errors than conclusive results. Likely causes: port 25 blocked, verifyFromDomain reputation, proxies unreachable, DNS issues.', 'warn');
  }
  emitStageComplete(listId, 1);
  emitListUpdate(listId, { status: 'completed', stats });
}
