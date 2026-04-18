import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs-extra';
import { v4 as uuidv4 } from 'uuid';
import { parse } from 'csv-parse/sync';
import { storage } from '../services/storage.service';
import { runVerification, finalizePendingBounces } from '../workers/verification.worker';
import { logger } from '../config/logger';
import { config } from '../config';
import type { EmailEntry } from '../types';

const router = Router();
const upload = multer({ dest: config.uploadsDir, limits: { fileSize: 50 * 1024 * 1024 } });

router.get('/', (req, res) => {
  try {
    res.json({ success: true, data: storage.getLists() });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
});

router.get('/:id', (req, res) => {
  const list = storage.getList(req.params.id);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });
  res.json({ success: true, data: list });
});

router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });

  try {
    const { originalname, path: filePath } = req.file;
    const ext = path.extname(originalname).toLowerCase();
    const raw = await fs.readFile(filePath, 'utf-8');
    let rawEmails: string[] = [];

    if (ext === '.csv') {
      const records = parse(raw, { skip_empty_lines: true, trim: true }) as string[][];
      for (const row of records) {
        for (const cell of row) {
          if (cell.includes('@')) rawEmails.push(cell.trim());
        }
      }
    } else {
      rawEmails = raw.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0 && l.includes('@'));
    }

    const uniqueRaw = [...new Set(rawEmails.map(e => e.toLowerCase()))];
    const listName = req.body.name || path.basename(originalname, ext);
    const list = storage.createList(listName, originalname, uniqueRaw.length);

    const emailEntries: EmailEntry[] = uniqueRaw.map(email => ({
      id: uuidv4(),
      listId: list.id,
      email: email.toLowerCase(),
      domain: email.split('@')[1] || '',
      status: 'pending',
      logs: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));

    await storage.saveEmails(list.id, emailEntries);
    await fs.remove(filePath);

    logger.info(`List uploaded: ${list.name} with ${uniqueRaw.length} emails`);
    res.json({ success: true, data: list });
  } catch (err) {
    logger.error(`Upload error: ${err}`);
    res.status(500).json({ success: false, error: String(err) });
  }
});

router.post('/:id/verify', async (req, res) => {
  const list = storage.getList(req.params.id);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });

  storage.updateList(list.id, { status: 'processing' });
  res.json({ success: true, message: 'Verification started' });

  runVerification(list.id).catch(err => {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error(`Verification fatal error for list ${list.id}: ${msg}`);
    if (err instanceof Error && err.stack) {
      logger.error(err.stack);
    }
    storage.addLog({
      level: 'error',
      category: 'verify',
      message: `Fatal: ${msg}`,
      listId: list.id,
    });
  });
});

router.post('/:id/finalize', async (req, res) => {
  const list = storage.getList(req.params.id);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });
  await finalizePendingBounces(list.id);
  res.json({ success: true, data: storage.getList(list.id) });
});

router.post('/:id/pause', (req, res) => {
  const updated = storage.updateList(req.params.id, { status: 'paused' });
  if (!updated) return res.status(404).json({ success: false, error: 'List not found' });
  res.json({ success: true, data: updated });
});

router.post('/:id/resume', async (req, res) => {
  const list = storage.getList(req.params.id);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });

  res.json({ success: true, message: 'Resuming...' });
  storage.updateList(list.id, { status: 'processing' });
  runVerification(list.id).catch(err => logger.error(`Verify resume error: ${err}`));
});

router.post('/:id/stop', (req, res) => {
  const updated = storage.updateList(req.params.id, { status: 'stopped' });
  if (!updated) return res.status(404).json({ success: false, error: 'List not found' });
  res.json({ success: true, data: updated });
});

router.delete('/:id', (req, res) => {
  const ok = storage.deleteList(req.params.id);
  if (!ok) return res.status(404).json({ success: false, error: 'List not found' });
  res.json({ success: true });
});

export default router;
