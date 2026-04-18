import { Router } from 'express';
import { storage } from '../services/storage.service';
import { checkSingleProxy, checkAllProxies, stopProxyCheck, isCheckRunning } from '../services/proxy-check.service';
import { PROXY_SOURCES, autoImportFromSources } from '../services/proxy-sources.service';
import { logger } from '../config/logger';

const router = Router();

router.get('/', (req, res) => res.json({ success: true, data: storage.getProxies() }));

// List available auto-import sources
router.get('/sources', (req, res) => {
  res.json({ success: true, data: PROXY_SOURCES });
});

// Check status of ongoing proxy check
router.get('/check-status', (req, res) => {
  res.json({ success: true, data: { running: isCheckRunning() } });
});

router.post('/', (req, res) => {
  const { name, host, port, username, password, type } = req.body;
  if (!host || !port) return res.status(400).json({ success: false, error: 'host and port are required' });
  const proxy = storage.createProxy({
    name: name || `${host}:${port}`,
    host, port: parseInt(port, 10),
    username, password,
    type: type || 'socks5',
    status: 'active',
  });
  res.json({ success: true, data: proxy });
});

// Bulk import with deduplication
router.post('/bulk', (req, res) => {
  const { proxies } = req.body as { proxies: string[] };
  if (!Array.isArray(proxies)) return res.status(400).json({ success: false, error: 'proxies must be an array' });

  const existingKeys = new Set(storage.getProxies().map(p => `${p.host}:${p.port}`));
  const created = [];
  let skipped = 0;

  for (const line of proxies) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(':');
    if (parts.length < 2) continue;
    const [host, portStr, username, password] = parts;
    const key = `${host}:${portStr}`;
    if (existingKeys.has(key)) { skipped++; continue; }
    existingKeys.add(key);
    const proxy = storage.createProxy({
      name: `${host}:${portStr}`,
      host, port: parseInt(portStr, 10) || 1080,
      username: username || undefined,
      password: password || undefined,
      type: 'socks5', status: 'active',
    });
    created.push(proxy);
  }
  res.json({ success: true, data: created, count: created.length, skipped });
});

// Fire-and-forget: returns immediately, emits socket events as each proxy is checked
router.post('/check-all', (req, res) => {
  if (isCheckRunning()) {
    return res.json({ success: true, message: 'Already running', running: true });
  }
  const total = storage.getProxies().filter(p => p.status !== 'disabled').length;
  checkAllProxies().catch(err => logger.error(`check-all failed: ${err.message}`));
  res.json({ success: true, message: 'Check started', total });
});

// Stop an ongoing check
router.post('/stop-check', (req, res) => {
  stopProxyCheck();
  res.json({ success: true, message: 'Stop requested' });
});

// Auto-import from public free-proxy sources
router.post('/auto-import', async (req, res) => {
  const { sourceIds = [] } = req.body as { sourceIds?: string[] };

  const existingKeys = new Set(storage.getProxies().map(p => `${p.host}:${p.port}`));
  const results = await autoImportFromSources(
    sourceIds,
    existingKeys,
    (host, port) => storage.createProxy({ name: `${host}:${port}`, host, port, type: 'socks5', status: 'active' }),
  );

  const totalFetched = results.reduce((s, r) => s + r.fetched, 0);
  const totalImported = results.reduce((s, r) => s + r.imported, 0);
  const totalDuplicates = results.reduce((s, r) => s + r.duplicates, 0);

  logger.info(`Auto-import: ${totalImported} new proxies`, { category: 'proxy' });
  res.json({ success: true, data: { totalFetched, totalImported, totalDuplicates, sources: results, proxies: storage.getProxies() } });
});

// Validate single proxy (synchronous — only one proxy)
router.post('/:id/check', async (req, res) => {
  const proxy = storage.getProxies().find(p => p.id === req.params.id);
  if (!proxy) return res.status(404).json({ success: false, error: 'Proxy not found' });

  const result = await checkSingleProxy(proxy);
  const updated = storage.updateProxy(proxy.id, {
    status: proxy.status === 'disabled' ? 'disabled' : (result.ok ? 'active' : 'error'),
    latency: result.latency,
    lastChecked: new Date().toISOString(),
  });

  res.json({ success: true, data: { proxy: updated, result } });
});

router.put('/:id', (req, res) => {
  const updated = storage.updateProxy(req.params.id, req.body);
  if (!updated) return res.status(404).json({ success: false, error: 'Proxy not found' });
  res.json({ success: true, data: updated });
});

router.delete('/', (req, res) => {
  const count = storage.clearProxies();
  res.json({ success: true, count });
});

router.delete('/:id', (req, res) => {
  const ok = storage.deleteProxy(req.params.id);
  if (!ok) return res.status(404).json({ success: false, error: 'Proxy not found' });
  res.json({ success: true });
});

export default router;
