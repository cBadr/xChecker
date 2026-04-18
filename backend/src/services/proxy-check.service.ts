import { SocksClient } from 'socks';
import pLimit from 'p-limit';
import { storage } from './storage.service';
import { logger } from '../config/logger';
import { emitProxyUpdate, emitProxyCheckProgress } from '../socket';
import type { ProxyConfig } from '../types';

const TEST_HOST = '1.1.1.1';
const TEST_PORT = 80;
const DEFAULT_CHECK_TIMEOUT = 8000;

// ─── Global check state ──────────────────────────────────────────────────────
let checkRunning = false;
let stopRequested = false;

export function isCheckRunning(): boolean { return checkRunning; }
export function stopProxyCheck(): void { stopRequested = true; }

// ─── Single proxy ────────────────────────────────────────────────────────────
export interface ProxyCheckResult {
  ok: boolean;
  latency?: number;
  error?: string;
}

export async function checkSingleProxy(proxy: ProxyConfig, timeout?: number): Promise<ProxyCheckResult> {
  const start = Date.now();
  const timeoutMs = timeout ?? storage.getSettings().proxyCheckTimeout ?? DEFAULT_CHECK_TIMEOUT;
  try {
    const { socket } = await SocksClient.createConnection({
      proxy: {
        host: proxy.host,
        port: proxy.port,
        type: 5,
        ...(proxy.username ? { userId: proxy.username } : {}),
        ...(proxy.password ? { password: proxy.password } : {}),
      },
      command: 'connect',
      destination: { host: TEST_HOST, port: TEST_PORT },
      timeout: timeoutMs,
    });
    socket.destroy();
    return { ok: true, latency: Date.now() - start };
  } catch (err: any) {
    return { ok: false, error: err.message };
  }
}

// ─── Check all (fire-and-forget, stop-able, emits socket events) ─────────────
export async function checkAllProxies(): Promise<void> {
  if (checkRunning) return;
  checkRunning = true;
  stopRequested = false;

  const proxies = storage.getProxies().filter(p => p.status !== 'disabled');
  const total = proxies.length;
  let checked = 0;

  const settings = storage.getSettings();
  const concurrency = Math.max(1, Math.min(1000, settings.proxyCheckConcurrent || 100));
  const timeout = settings.proxyCheckTimeout ?? DEFAULT_CHECK_TIMEOUT;
  const startedAt = Date.now();

  logger.info(`Proxy check started: ${total} proxies · threads=${concurrency} · timeout=${timeout}ms`, { category: 'proxy' });
  emitProxyCheckProgress({ checked: 0, total, done: false });

  const limit = pLimit(concurrency);

  try {
    await Promise.all(
      proxies.map(proxy =>
        limit(async () => {
          if (stopRequested) return;

          const result = await checkSingleProxy(proxy, timeout);
          const updated = storage.updateProxy(proxy.id, {
            status: result.ok ? 'active' : 'error',
            latency: result.latency,
            lastChecked: new Date().toISOString(),
          });

          checked++;
          if (updated) emitProxyUpdate(updated);
          emitProxyCheckProgress({ checked, total, done: false });
        })
      )
    );
  } finally {
    checkRunning = false;
    const wasStopped = stopRequested;
    stopRequested = false;

    const all = storage.getProxies();
    const active = all.filter(p => p.status === 'active').length;
    const errors = all.filter(p => p.status === 'error').length;

    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    logger.info(
      wasStopped
        ? `Proxy check stopped at ${checked}/${total} in ${elapsed}s: ${active} active, ${errors} failed`
        : `Proxy check complete in ${elapsed}s: ${active} active, ${errors} failed (throughput: ${(checked / Math.max(0.1, Number(elapsed))).toFixed(0)}/s)`,
      { category: 'proxy' }
    );

    emitProxyCheckProgress({ checked, total, done: true, stopped: wasStopped });
  }
}
