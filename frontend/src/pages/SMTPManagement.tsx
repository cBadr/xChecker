import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, CheckCircle, XCircle, Loader, RotateCcw, Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { smtpApi } from '../services/api';
import type { SmtpAccount } from '../types';

const EMPTY_FORM = {
  name: '', host: '', port: '587', secure: false,
  user: '', password: '', fromEmail: '', fromName: 'EmailVerifier Pro', maxDaily: '500',
  imapHost: '', imapPort: '993', imapSecure: true,
};

export default function SMTPManagement() {
  const [accounts, setAccounts] = useState<SmtpAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [testing, setTesting] = useState<string | null>(null);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  const refresh = () => {
    smtpApi.getAll().then(data => { setAccounts(data); setLoading(false); }).catch(() => setLoading(false));
  };

  useEffect(() => { refresh(); }, []);

  const handleSave = async () => {
    if (!form.host || !form.user || !form.password) {
      toast.error('Host, user, and password are required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        port: parseInt(form.port),
        maxDaily: parseInt(form.maxDaily),
        imapPort: form.imapPort ? parseInt(form.imapPort) : 993,
      };
      if (editId) {
        const updated = await smtpApi.update(editId, payload);
        setAccounts(prev => prev.map(a => a.id === editId ? updated : a));
        toast.success('Account updated');
      } else {
        const created = await smtpApi.create(payload);
        setAccounts(prev => [...prev, created]);
        toast.success('Account added');
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
      setEditId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string) => {
    setTesting(id);
    try {
      const result = await smtpApi.test(id);
      if (result.ok) {
        toast.success(`Connection OK: ${result.message}`);
        setAccounts(prev => prev.map(a => a.id === id ? { ...a, status: 'active' } : a));
      } else {
        toast.error(`Connection failed: ${result.message}`);
        setAccounts(prev => prev.map(a => a.id === id ? { ...a, status: 'error' } : a));
      }
    } catch {
      toast.error('Test failed');
    } finally {
      setTesting(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this SMTP account?')) return;
    try {
      await smtpApi.delete(id);
      setAccounts(prev => prev.filter(a => a.id !== id));
      toast.success('Account deleted');
    } catch { toast.error('Delete failed'); }
  };

  const handleToggle = async (acc: SmtpAccount) => {
    const updated = await smtpApi.update(acc.id, { status: acc.status === 'active' ? 'disabled' : 'active' });
    setAccounts(prev => prev.map(a => a.id === acc.id ? updated : a));
  };

  const F = (k: keyof typeof form, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{accounts.length} accounts</p>
        <button onClick={() => { setShowForm(true); setForm(EMPTY_FORM); setEditId(null); }}
          className="btn-primary flex items-center gap-1.5 text-sm py-1.5 px-3">
          <Plus size={14} /> Add Account
        </button>
      </div>

      {/* Form */}
      <AnimatePresence>
        {showForm && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
            className="card p-5 border-brand-200 dark:border-brand-700/50">
            <h3 className="text-sm font-semibold mb-4 text-gray-900 dark:text-white">
              {editId ? 'Edit SMTP Account' : 'Add SMTP Account'}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="label">Account Name</label>
                <input className="input" value={form.name} onChange={e => F('name', e.target.value)} placeholder="My SMTP Account" />
              </div>
              <div>
                <label className="label">SMTP Host</label>
                <input className="input" value={form.host} onChange={e => F('host', e.target.value)} placeholder="smtp.gmail.com" />
              </div>
              <div>
                <label className="label">Port</label>
                <input className="input" type="number" value={form.port} onChange={e => F('port', e.target.value)} />
              </div>
              <div>
                <label className="label">Username / Email</label>
                <input className="input" value={form.user} onChange={e => F('user', e.target.value)} placeholder="user@example.com" />
              </div>
              <div>
                <label className="label">Password</label>
                <input className="input" type="password" value={form.password} onChange={e => F('password', e.target.value)} placeholder="••••••••" />
              </div>
              <div>
                <label className="label">From Email</label>
                <input className="input" value={form.fromEmail} onChange={e => F('fromEmail', e.target.value)} placeholder="noreply@example.com" />
              </div>
              <div>
                <label className="label">From Name</label>
                <input className="input" value={form.fromName} onChange={e => F('fromName', e.target.value)} />
              </div>
              <div>
                <label className="label">Max Daily Sends</label>
                <input className="input" type="number" value={form.maxDaily} onChange={e => F('maxDaily', e.target.value)} />
              </div>
              <div className="flex items-center gap-2 mt-4">
                <input type="checkbox" id="secure" checked={form.secure} onChange={e => F('secure', e.target.checked)} className="w-4 h-4 rounded text-brand-500" />
                <label htmlFor="secure" className="text-sm text-gray-700 dark:text-gray-300">SSL/TLS (port 465)</label>
              </div>

              <div className="col-span-2 mt-3 pt-3 border-t border-gray-200 dark:border-gray-700">
                <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">IMAP — Bounce Detection</p>
                <p className="text-xs text-gray-500 mb-3">The IMAP inbox of this account is polled to detect bounce-back messages. Credentials match SMTP; only the host may differ.</p>
              </div>
              <div>
                <label className="label">IMAP Host</label>
                <input className="input" value={form.imapHost} onChange={e => F('imapHost', e.target.value)} placeholder="imap.gmail.com" />
              </div>
              <div>
                <label className="label">IMAP Port</label>
                <input className="input" type="number" value={form.imapPort} onChange={e => F('imapPort', e.target.value)} />
              </div>
              <div className="flex items-center gap-2 col-span-2">
                <input type="checkbox" id="imapSecure" checked={form.imapSecure} onChange={e => F('imapSecure', e.target.checked)} className="w-4 h-4 rounded text-brand-500" />
                <label htmlFor="imapSecure" className="text-sm text-gray-700 dark:text-gray-300">IMAP uses SSL/TLS (port 993)</label>
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={handleSave} disabled={saving} className="btn-primary text-sm flex items-center gap-1.5">
                {saving ? <><div className="w-3 h-3 border border-white border-t-transparent rounded-full animate-spin" /> Saving...</> : 'Save'}
              </button>
              <button onClick={() => { setShowForm(false); setEditId(null); }} className="btn-secondary text-sm">Cancel</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Accounts list */}
      {loading ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : accounts.length === 0 ? (
        <div className="card p-12 text-center text-gray-400">No SMTP accounts yet</div>
      ) : (
        <div className="space-y-2">
          {accounts.map(acc => (
            <div key={acc.id} className="card p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${acc.status === 'active' ? 'bg-emerald-500' : acc.status === 'error' ? 'bg-red-500' : 'bg-gray-400'}`} />
                  <div>
                    <p className="font-medium text-sm text-gray-900 dark:text-white">{acc.name || acc.user}</p>
                    <p className="text-xs text-gray-500">{acc.host}:{acc.port} · {acc.fromEmail} · Used: {acc.usageCount.toLocaleString()} · Today: {acc.dailyCount}/{acc.maxDaily}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => handleTest(acc.id)} disabled={testing === acc.id}
                    className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-blue-500" title="Test connection">
                    {testing === acc.id ? <Loader size={14} className="animate-spin" /> : <CheckCircle size={14} />}
                  </button>
                  <button onClick={() => smtpApi.resetCounter(acc.id).then(refresh)} title="Reset daily counter"
                    className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500">
                    <RotateCcw size={14} />
                  </button>
                  <button onClick={() => handleToggle(acc)}
                    className="px-2 py-0.5 rounded text-xs font-medium border border-current transition-colors
                      ${acc.status === 'active' ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400'}">
                    {acc.status === 'active' ? 'Active' : 'Disabled'}
                  </button>
                  <button onClick={() => { setEditId(acc.id); setForm({ name: acc.name, host: acc.host, port: String(acc.port), secure: acc.secure, user: acc.user, password: acc.password, fromEmail: acc.fromEmail, fromName: acc.fromName, maxDaily: String(acc.maxDaily), imapHost: acc.imapHost || '', imapPort: String(acc.imapPort || 993), imapSecure: acc.imapSecure ?? true }); setShowForm(true); }}
                    className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500">
                    <Eye size={14} />
                  </button>
                  <button onClick={() => handleDelete(acc.id)}
                    className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-red-400">
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
