import { Router } from 'express';
import { stringify } from 'csv-stringify/sync';
import * as XLSX from 'xlsx';
import { storage } from '../services/storage.service';
import type { EmailEntry } from '../types';

const router = Router();

function toRow(e: EmailEntry) {
  const v = e.verification;
  return {
    Email: e.email,
    Domain: e.domain,
    Status: e.status,
    'Syntax Valid': e.syntaxValid === false ? 'No' : 'Yes',
    'Duplicate': e.isDuplicate ? 'Yes' : 'No',
    'SMTP Account': v?.smtpAccountId || '',
    'Send Response': v?.sendResponse || '',
    'Send Code': v?.sendResponseCode ?? '',
    'Sent At': v?.sentAt || '',
    'Bounced': v?.bounced ? 'Yes' : 'No',
    'Bounce Code': v?.bouncedCode || '',
    'Bounce Reason': v?.bouncedReason || '',
    'Bounce Received At': v?.bounceReceivedAt || '',
    'Attempts': v?.attempts ?? 0,
  };
}

router.get('/:listId', async (req, res) => {
  const { listId } = req.params;
  const { status, domain, search, page = '1', limit = '100' } = req.query as Record<string, string>;

  const list = storage.getList(listId);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });

  let emails = await storage.getEmails(listId);
  if (status && status !== 'all') emails = emails.filter(e => e.status === status);
  if (domain) emails = emails.filter(e => e.domain.includes(domain));
  if (search) {
    const s = search.toLowerCase();
    emails = emails.filter(e => e.email.toLowerCase().includes(s) || e.domain.toLowerCase().includes(s));
  }

  const total = emails.length;
  const pageNum = Math.max(1, parseInt(page, 10));
  const limitNum = Math.min(500, Math.max(1, parseInt(limit, 10)));
  const offset = (pageNum - 1) * limitNum;
  const paginated = emails.slice(offset, offset + limitNum);

  res.json({
    success: true,
    data: paginated,
    pagination: { total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) },
  });
});

router.get('/:listId/export/csv', async (req, res) => {
  const { listId } = req.params;
  const { status } = req.query as { status?: string };

  const list = storage.getList(listId);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });

  let emails = await storage.getEmails(listId);
  if (status && status !== 'all') emails = emails.filter(e => e.status === status);

  const csv = stringify(emails.map(toRow), { header: true });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="results-${listId}-${status || 'all'}.csv"`);
  res.send(csv);
});

router.get('/:listId/export/excel', async (req, res) => {
  const { listId } = req.params;
  const { status } = req.query as { status?: string };

  const list = storage.getList(listId);
  if (!list) return res.status(404).json({ success: false, error: 'List not found' });

  let emails = await storage.getEmails(listId);
  if (status && status !== 'all') emails = emails.filter(e => e.status === status);

  const ws = XLSX.utils.json_to_sheet(emails.map(toRow));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Results');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="results-${listId}.xlsx"`);
  res.send(buf);
});

export default router;
