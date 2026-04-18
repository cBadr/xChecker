import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Save, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { settingsApi } from '../services/api';
import { useAppStore } from '../store';
import { LegalWarning } from '../components/common/LegalWarning';
import type { AppSettings } from '../types';

interface FieldDef {
  key: keyof AppSettings;
  label: string;
  desc: string;
  type: 'text' | 'number' | 'select';
  options?: { value: number | string; label: string }[];
}

interface FieldProps {
  label: string;
  description?: string;
  children: React.ReactNode;
}

function Field({ label, description, children }: FieldProps) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 border-b border-gray-100 dark:border-gray-800">
      <div className="flex-1">
        <p className="text-sm font-medium text-gray-900 dark:text-white">{label}</p>
        {description && <p className="text-xs text-gray-500 mt-0.5">{description}</p>}
      </div>
      <div className="w-56 flex-shrink-0">{children}</div>
    </div>
  );
}

export default function Settings() {
  const { setSettings } = useAppStore();
  const [s, setS] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    settingsApi.get().then(data => { setS(data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    if (!s) return;
    setSaving(true);
    try {
      const updated = await settingsApi.update(s);
      setSettings(updated);
      toast.success('Settings saved');
    } catch { toast.error('Failed to save'); }
    finally { setSaving(false); }
  };

  const update = <K extends keyof AppSettings>(key: K, val: AppSettings[K]) => {
    setS(prev => prev ? { ...prev, [key]: val } : prev);
  };

  if (loading || !s) {
    return <div className="flex justify-center py-12"><div className="w-7 h-7 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  const sections: { title: string; fields: FieldDef[] }[] = [
    {
      title: '🧭 Verification Mode',
      fields: [
        { key: 'verificationMode', label: 'Verification Mode', desc: 'Send-bounce: real email + inbox monitoring (definitive). SMTP-handshake: RCPT TO probe only (experimental, fast, no actual send).', type: 'select', options: [
          { value: 'send-bounce', label: 'Send + Bounce monitoring (definitive)' },
          { value: 'smtp-handshake', label: 'SMTP Handshake (experimental, fast)' },
        ]},
      ],
    },
    {
      title: '⚡ SMTP Handshake Mode (Experimental)',
      fields: [
        { key: 'handshakeConcurrent', label: 'Threads', desc: 'Parallel handshake operations. Higher = faster but more proxy stress.', type: 'number' },
        { key: 'handshakeRetryAttempts', label: 'Retry Attempts', desc: 'Retries per email when the failure looks proxy-related', type: 'number' },
        { key: 'handshakeTimeout', label: 'Handshake Timeout (ms)', desc: 'Timeout for each RCPT TO probe', type: 'number' },
        { key: 'handshakeProxyFailureThreshold', label: 'Proxy Ban Threshold', desc: 'Ban a proxy after N consecutive failures in this session', type: 'number' },
        { key: 'handshakePort', label: 'SMTP Port', desc: 'Usually 25. Set to 0 to auto-try 25 then 587.', type: 'select', options: [
          { value: 25, label: '25 (standard MX)' },
          { value: 587, label: '587 (submission)' },
          { value: 465, label: '465 (SMTPS)' },
          { value: 0, label: '0 (auto: 25 → 587)' },
        ]},
      ],
    },
    {
      title: '📬 Bounce Detection',
      fields: [
        { key: 'bounceWaitMinutes', label: 'Bounce Wait Window (min)', desc: 'How long to wait for a bounce before marking the email as valid', type: 'number' },
        { key: 'bounceCheckIntervalSeconds', label: 'IMAP Poll Interval (sec)', desc: 'How often to poll each SMTP inbox for bounces', type: 'number' },
        { key: 'bounceMoveFolder', label: 'Bounce Archive Folder', desc: 'IMAP folder where processed bounce messages are moved', type: 'text' },
      ],
    },
    {
      title: '⚙️ Verification',
      fields: [
        { key: 'verifyFromEmail', label: 'Verify From Email', desc: 'Fallback from-email if SMTP account does not set one', type: 'text' },
        { key: 'verifyFromDomain', label: 'Verify From Domain', desc: 'Domain used for EHLO in catch-all probes', type: 'text' },
        { key: 'catchAllSmtpTimeout', label: 'Catch-all Probe Timeout (ms)', desc: 'Timeout for the pre-send catch-all SMTP probe', type: 'number' },
        { key: 'proxyCheckInterval', label: 'Proxy Check Interval (min)', desc: 'Auto-validate proxies every N minutes (0 = disabled)', type: 'number' },
      ],
    },
    {
      title: '📤 Email Sending',
      fields: [
        { key: 'delay', label: 'Delay Between Sends (ms)', desc: 'Pause between each email send', type: 'number' },
        { key: 'concurrent', label: 'Concurrent Sends', desc: 'Parallel send operations', type: 'number' },
        { key: 'retryAttempts', label: 'Retry Attempts', desc: 'How many times to retry a failed send', type: 'number' },
        { key: 'timeout', label: 'Send Timeout (ms)', desc: 'Timeout for each send attempt', type: 'number' },
      ],
    },
    {
      title: '🧪 Proxy Checking',
      fields: [
        { key: 'proxyCheckConcurrent', label: 'Proxy Check Threads', desc: 'Parallel proxy checks. 50–200 is typical for large pools. Capped at 1000.', type: 'number' },
        { key: 'proxyCheckTimeout', label: 'Proxy Check Timeout (ms)', desc: 'How long to wait for a proxy to respond before marking it failed', type: 'number' },
      ],
    },
    {
      title: '⏱️ Rate Limiting',
      fields: [
        { key: 'rateLimitPerMinute', label: 'Rate Limit / Minute', desc: 'Max emails per minute across all accounts', type: 'number' },
        { key: 'rateLimitPerHour', label: 'Rate Limit / Hour', desc: 'Max emails per hour across all accounts', type: 'number' },
      ],
    },
  ];

  const toggleFields = [
    { key: 'detectCatchAll' as const, label: 'Detect Catch-all Domains', desc: 'Probe each domain before sending — catch-all domains cannot be verified by bounce' },
    { key: 'skipCatchAll' as const, label: 'Skip Catch-all Emails', desc: 'Mark catch-all addresses without sending (otherwise marked risky)' },
    { key: 'skipDisposable' as const, label: 'Skip Disposable Emails', desc: 'Do not process disposable email addresses' },
  ];

  return (
    <div className="space-y-6 max-w-3xl">
      <LegalWarning />

      {sections.map(section => (
        <motion.div key={section.title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-5">
          <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-1">{section.title}</h3>
          {section.fields.map(f => (
            <Field key={f.key} label={f.label} description={f.desc}>
              {f.type === 'select' ? (
                <select className="input text-sm"
                  value={String(s[f.key])}
                  onChange={e => {
                    const raw = e.target.value;
                    const parsed = /^-?\d+$/.test(raw) ? parseInt(raw, 10) : raw;
                    update(f.key, parsed as never);
                  }}>
                  {f.options?.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              ) : (
                <input className="input text-sm"
                  type={f.type} value={String(s[f.key])}
                  onChange={e => update(f.key, (f.type === 'number' ? parseInt(e.target.value) : e.target.value) as never)} />
              )}
            </Field>
          ))}
        </motion.div>
      ))}

      {/* Toggle settings */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="card p-5">
        <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-1">🚫 Skip Options</h3>
        {toggleFields.map(f => (
          <Field key={f.key} label={f.label} description={f.desc}>
            <button onClick={() => update(f.key, !s[f.key])}
              className={`relative w-12 h-6 rounded-full transition-colors ${s[f.key] ? 'bg-brand-500' : 'bg-gray-300 dark:bg-gray-600'}`}>
              <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${s[f.key] ? 'left-6' : 'left-0.5'}`} />
            </button>
          </Field>
        ))}
      </motion.div>

      {/* Save button */}
      <div className="flex gap-3">
        <button onClick={handleSave} disabled={saving}
          className="btn-primary flex items-center gap-2 py-2.5 px-6">
          {saving ? <><RefreshCw size={15} className="animate-spin" /> Saving...</> : <><Save size={15} /> Save Settings</>}
        </button>
      </div>
    </div>
  );
}
