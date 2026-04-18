import { Router } from 'express';
import { storage } from '../services/storage.service';
import { testSmtpConnection } from '../services/smtp-send.service';
import { bounceMonitor } from '../services/bounce-monitor.service';

const router = Router();

router.get('/', (req, res) => res.json({ success: true, data: storage.getSmtpAccounts() }));

router.post('/', async (req, res) => {
  const {
    name, host, port, secure, user, password, fromEmail, fromName, maxDaily,
    imapHost, imapPort, imapSecure,
  } = req.body;

  if (!host || !user || !password || !fromEmail) {
    return res.status(400).json({ success: false, error: 'Missing required fields' });
  }

  const account = storage.createSmtpAccount({
    name: name || `${user}@${host}`,
    host,
    port: parseInt(port, 10) || 587,
    secure: Boolean(secure),
    user,
    password,
    fromEmail: fromEmail || user,
    fromName: fromName || 'EmailVerifier Pro',
    imapHost: imapHost || undefined,
    imapPort: imapPort ? parseInt(imapPort, 10) : 993,
    imapSecure: imapSecure !== undefined ? Boolean(imapSecure) : true,
    status: 'active',
    maxDaily: parseInt(maxDaily, 10) || 500,
  });

  bounceMonitor.reconcile().catch(() => { /* ignore */ });
  res.json({ success: true, data: account });
});

router.put('/:id', async (req, res) => {
  const updated = storage.updateSmtpAccount(req.params.id, req.body);
  if (!updated) return res.status(404).json({ success: false, error: 'Account not found' });
  bounceMonitor.reconcile().catch(() => { /* ignore */ });
  res.json({ success: true, data: updated });
});

router.delete('/:id', async (req, res) => {
  const ok = storage.deleteSmtpAccount(req.params.id);
  if (!ok) return res.status(404).json({ success: false, error: 'Account not found' });
  bounceMonitor.reconcile().catch(() => { /* ignore */ });
  res.json({ success: true });
});

router.post('/:id/test', async (req, res) => {
  const account = storage.getSmtpAccount(req.params.id);
  if (!account) return res.status(404).json({ success: false, error: 'Account not found' });
  const result = await testSmtpConnection(account);
  if (result.ok) {
    storage.updateSmtpAccount(account.id, { status: 'active' });
  } else {
    storage.updateSmtpAccount(account.id, { status: 'error' });
  }
  bounceMonitor.reconcile().catch(() => { /* ignore */ });
  res.json({ success: true, data: result });
});

router.post('/:id/reset-counter', (req, res) => {
  const updated = storage.updateSmtpAccount(req.params.id, {
    dailyCount: 0,
    lastReset: new Date().toISOString(),
  });
  if (!updated) return res.status(404).json({ success: false, error: 'Account not found' });
  res.json({ success: true, data: updated });
});

export default router;
