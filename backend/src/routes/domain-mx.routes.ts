import { Router } from 'express';
import { storage } from '../services/storage.service';

const router = Router();

// GET /api/domain-mx
router.get('/', (req, res) => {
  res.json({ success: true, data: storage.getDomainMxList() });
});

// POST /api/domain-mx
router.post('/', (req, res) => {
  const { domain, mxHost } = req.body;
  if (!domain || !mxHost) {
    return res.status(400).json({ success: false, error: 'domain and mxHost are required' });
  }
  const existing = storage.getDomainMxByDomain(domain);
  if (existing) {
    return res.status(409).json({ success: false, error: `Domain ${domain} already exists` });
  }
  const entry = storage.addDomainMx({ domain, mxHost });
  res.status(201).json({ success: true, data: entry });
});

// POST /api/domain-mx/bulk — import multiple lines: "domain:mxHost"
router.post('/bulk', (req, res) => {
  const { lines } = req.body as { lines: string[] };
  if (!Array.isArray(lines) || lines.length === 0) {
    return res.status(400).json({ success: false, error: 'lines array required' });
  }

  const existing = new Set(storage.getDomainMxList().map(d => d.domain));
  let imported = 0;
  let skipped = 0;

  for (const line of lines) {
    const parts = line.trim().split(':');
    if (parts.length < 2) { skipped++; continue; }
    const domain = parts[0].trim().toLowerCase();
    const mxHost = parts.slice(1).join(':').trim();
    if (!domain || !mxHost) { skipped++; continue; }
    if (existing.has(domain)) { skipped++; continue; }
    storage.addDomainMx({ domain, mxHost });
    existing.add(domain);
    imported++;
  }

  res.json({ success: true, imported, skipped });
});

// PUT /api/domain-mx/:id
router.put('/:id', (req, res) => {
  const updated = storage.updateDomainMx(req.params.id, req.body);
  if (!updated) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true, data: updated });
});

// DELETE /api/domain-mx (delete all)
router.delete('/', (req, res) => {
  const count = storage.clearDomainMxList();
  res.json({ success: true, count });
});

// DELETE /api/domain-mx/:id
router.delete('/:id', (req, res) => {
  const ok = storage.deleteDomainMx(req.params.id);
  if (!ok) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true });
});

export default router;
