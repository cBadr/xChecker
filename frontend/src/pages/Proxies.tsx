import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus, Trash2, Globe, RefreshCw, ShieldCheck,
  Download, AlertTriangle, ChevronDown, ChevronUp,
  CheckSquare, Square, StopCircle, X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { proxiesApi, settingsApi } from '../services/api';
import { getSocket } from '../services/socket';
import { useAppStore } from '../store';
import type { ProxyConfig, ProxySource, AutoImportResult } from '../types';

// ─── helpers ─────────────────────────────────────────────────────────────────

function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  return `${Math.floor(m / 60)}h ago`;
}

function LatencyBadge({ proxy }: { proxy: ProxyConfig }) {
  if (!proxy.lastChecked) return <span className="text-xs text-gray-400 dark:text-gray-500">Not checked</span>;
  if (proxy.status === 'error') {
    return <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 font-medium">Failed</span>;
  }
  if (!proxy.latency) return null;
  const label = proxy.latency < 1000 ? `${proxy.latency}ms` : `${(proxy.latency / 1000).toFixed(1)}s`;
  const cls =
    proxy.latency < 200 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' :
    proxy.latency < 500 ? 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400' :
    'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400';
  return <span className={`text-xs px-1.5 py-0.5 rounded font-mono font-medium ${cls}`}>{label}</span>;
}

function StatusDot({ status, checking }: { status: ProxyConfig['status']; checking: boolean }) {
  if (checking) return <span className="w-2 h-2 rounded-full bg-brand-400 animate-ping inline-block flex-shrink-0" />;
  const cls = status === 'active' ? 'bg-emerald-500' : status === 'error' ? 'bg-red-500' : 'bg-gray-400';
  return <span className={`w-2 h-2 rounded-full ${cls} inline-block flex-shrink-0`} />;
}

// ─── ProxyRow ────────────────────────────────────────────────────────────────

interface RowProps {
  proxy: ProxyConfig;
  checking: boolean;
  globalCheckRunning: boolean;
  onCheck: () => void;
  onToggle: () => void;
  onDelete: () => void;
}

function ProxyRow({ proxy, checking, globalCheckRunning, onCheck, onToggle, onDelete }: RowProps) {
  return (
    <motion.div layout className="card p-3 flex items-center gap-3">
      <StatusDot status={proxy.status} checking={checking} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
            {proxy.name || `${proxy.host}:${proxy.port}`}
          </p>
          <LatencyBadge proxy={proxy} />
        </div>
        <p className="text-xs text-gray-500 mt-0.5">
          {proxy.host}:{proxy.port}
          {proxy.username && ' · auth'}
          {' · used: '}{proxy.usageCount}
          {proxy.lastChecked && <span className="text-gray-400"> · {timeAgo(proxy.lastChecked)}</span>}
        </p>
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <button onClick={onCheck} disabled={checking || globalCheckRunning} title="Validate"
          className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-brand-500 disabled:opacity-40 transition-colors">
          {checking ? <RefreshCw size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
        </button>
        <button onClick={onToggle}
          className={`text-xs px-2 py-0.5 rounded border transition-colors ${
            proxy.status === 'active'
              ? 'border-emerald-400 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/20'
              : proxy.status === 'error'
              ? 'border-red-400 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20'
              : 'border-gray-300 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}>
          {proxy.status === 'active' ? 'Active' : proxy.status === 'error' ? 'Suspended' : 'Disabled'}
        </button>
        <button onClick={onDelete}
          className="p-1.5 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-red-400">
          <Trash2 size={14} />
        </button>
      </div>
    </motion.div>
  );
}

// ─── AutoImportPanel ─────────────────────────────────────────────────────────

interface AutoImportPanelProps {
  sources: ProxySource[];
  selected: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearAll: () => void;
  importing: boolean;
  result: AutoImportResult | null;
  onImport: () => void;
}

function AutoImportPanel({ sources, selected, onToggle, onSelectAll, onClearAll, importing, result, onImport }: AutoImportPanelProps) {
  const sourceName = (id: string) => sources.find(s => s.id === id)?.name ?? id;
  return (
    <motion.div key="autoImport" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      className="card p-4 space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Auto Import from Free Sources</h3>
        <p className="text-xs text-gray-500 mt-0.5">
          Fetches SOCKS5 proxies from public lists. Duplicates are skipped. Validation starts automatically after import.
        </p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Sources</span>
          <button onClick={onSelectAll} className="text-xs text-brand-500 hover:underline flex items-center gap-0.5">
            <CheckSquare size={11} /> All
          </button>
          <button onClick={onClearAll} className="text-xs text-gray-400 hover:underline flex items-center gap-0.5">
            <Square size={11} /> None
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {sources.map(source => (
            <label key={source.id}
              className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                selected.includes(source.id)
                  ? 'border-brand-400 bg-brand-50 dark:bg-brand-900/20 dark:border-brand-600'
                  : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}>
              <input type="checkbox" checked={selected.includes(source.id)} onChange={() => onToggle(source.id)}
                className="mt-0.5 accent-brand-600" />
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">{source.name}</p>
                <p className="text-xs text-gray-500">{source.description}</p>
              </div>
            </label>
          ))}
        </div>
      </div>

      <button onClick={onImport} disabled={importing || selected.length === 0}
        className="btn-primary flex items-center gap-2 text-sm disabled:opacity-60">
        {importing
          ? <><RefreshCw size={14} className="animate-spin" /> Fetching from {selected.length} sources...</>
          : <><Download size={14} /> Import from {selected.length} source{selected.length !== 1 ? 's' : ''}</>}
      </button>

      {result && (
        <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden text-sm">
          <div className="bg-gray-50 dark:bg-gray-800 px-3 py-2 flex items-center gap-4 text-xs font-medium flex-wrap">
            <span className="text-emerald-600 dark:text-emerald-400">+{result.totalImported} imported</span>
            <span className="text-gray-500">{result.totalDuplicates} skipped</span>
            <span className="text-gray-500">{result.totalFetched} fetched total</span>
          </div>
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {result.sources.map(r => (
              <div key={r.sourceId} className="px-3 py-2 flex items-center gap-2">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300 w-28 flex-shrink-0">
                  {sourceName(r.sourceId)}
                </span>
                {r.error ? (
                  <span className="text-xs text-red-500 flex items-center gap-1">
                    <AlertTriangle size={10} /> {r.error}
                  </span>
                ) : (
                  <span className="text-xs text-gray-500">
                    {r.fetched} fetched · <span className="text-emerald-600 dark:text-emerald-400">+{r.imported}</span>
                    {r.duplicates > 0 && ` · ${r.duplicates} skipped`}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export default function Proxies() {
  const { settings, setSettings, proxyCheckRunning, proxyCheckProgress, setProxyCheckRunning, setProxyCheckProgress } = useAppStore();
  const [proxies, setProxies] = useState<ProxyConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [proxyMode, setProxyMode] = useState<'none' | 'fixed' | 'random'>('none');
  const [fixedProxyId, setFixedProxyId] = useState('');

  // Panel visibility
  const [showForm, setShowForm] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [showAutoImport, setShowAutoImport] = useState(false);
  const [showSuspended, setShowSuspended] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  // Forms
  const [form, setForm] = useState({ name: '', host: '', port: '1080', username: '', password: '' });
  const [bulkText, setBulkText] = useState('');
  const [saving, setSaving] = useState(false);

  // Checking state
  const [checkingIds, setCheckingIds] = useState<Set<string>>(new Set());

  // Auto-import
  const [sources, setSources] = useState<ProxySource[]>([]);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<AutoImportResult | null>(null);

  // Track check-done toast
  const checkToastRef = useRef<string | undefined>(undefined);

  // ── derived ──
  const mainProxies = proxies.filter(p => p.status !== 'error');
  const suspendedProxies = proxies.filter(p => p.status === 'error');
  const activeCount = proxies.filter(p => p.status === 'active').length;

  // ── socket: real-time proxy updates ──
  useEffect(() => {
    const socket = getSocket();

    const onProxyUpdate = (updated: ProxyConfig) => {
      setProxies(prev => prev.map(p => p.id === updated.id ? updated : p));
    };

    const onCheckProgress = (data: { checked: number; total: number; done: boolean; stopped?: boolean }) => {
      if (data.done) {
        if (checkToastRef.current) {
          const all = proxies; // stale but ok for toast message — store has final state
          toast.dismiss(checkToastRef.current);
          checkToastRef.current = undefined;
        }
        // Refresh full list once done
        proxiesApi.getAll().then(setProxies).catch(() => {});
      }
    };

    socket.on('proxy:update', onProxyUpdate);
    socket.on('proxy:check-progress', onCheckProgress);
    return () => {
      socket.off('proxy:update', onProxyUpdate);
      socket.off('proxy:check-progress', onCheckProgress);
    };
  }, []);

  // ── initial load + check status ──
  const refresh = async () => {
    const data = await proxiesApi.getAll();
    setProxies(data);
    setLoading(false);
  };

  useEffect(() => {
    refresh();
    settingsApi.get().then(s => { setSettings(s); setProxyMode(s.proxyMode); setFixedProxyId(s.fixedProxyId || ''); });
    proxiesApi.getCheckStatus().then(({ running }) => {
      if (running) setProxyCheckRunning(true);
    }).catch(() => {});
  }, []);

  // ── load sources when panel opens ──
  useEffect(() => {
    if (showAutoImport && sources.length === 0) {
      proxiesApi.getSources().then(data => { setSources(data); setSelectedSourceIds(data.map(s => s.id)); }).catch(() => {});
    }
  }, [showAutoImport]);

  const saveProxySettings = async (mode: typeof proxyMode, fixedId?: string) => {
    const updated = await settingsApi.update({ proxyMode: mode, fixedProxyId: fixedId || '' });
    setSettings(updated);
    toast.success('Proxy settings saved');
  };

  // ── add single ──
  const handleAdd = async () => {
    if (!form.host || !form.port) { toast.error('Host and port required'); return; }
    setSaving(true);
    try {
      const p = await proxiesApi.create({ ...form, port: parseInt(form.port), type: 'socks5', status: 'active' });
      setProxies(prev => [...prev, p]);
      setForm({ name: '', host: '', port: '1080', username: '', password: '' });
      setShowForm(false);
      toast.success('Proxy added — validating...');
      handleCheckOne(p);
    } catch { toast.error('Failed to add proxy'); }
    finally { setSaving(false); }
  };

  // ── bulk import ──
  const handleBulkAdd = async () => {
    const lines = bulkText.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    try {
      const result = await proxiesApi.bulkCreate(lines);
      const msg = result.skipped > 0 ? `Added ${result.count} (${result.skipped} duplicates skipped)` : `Added ${result.count} proxies`;
      toast.success(msg);
      setBulkText('');
      setShowBulk(false);
      await refresh();
      if (result.count > 0) handleCheckAll();
    } catch { toast.error('Bulk add failed'); }
  };

  // ── auto-import ──
  const handleAutoImport = async () => {
    if (selectedSourceIds.length === 0) { toast.error('Select at least one source'); return; }
    setImporting(true);
    setImportResult(null);
    const toastId = toast.loading(`Fetching from ${selectedSourceIds.length} sources...`);
    try {
      const result = await proxiesApi.autoImport(selectedSourceIds);
      setImportResult(result);
      setProxies(result.proxies);
      if (result.totalImported > 0) {
        toast.success(`Imported ${result.totalImported} proxies — starting validation`, { id: toastId });
        handleCheckAll();
      } else {
        toast(`No new proxies (${result.totalDuplicates} already exist)`, { id: toastId });
      }
    } catch { toast.error('Auto-import failed', { id: toastId }); }
    finally { setImporting(false); }
  };

  // ── delete / toggle ──
  const handleDelete = async (id: string) => {
    await proxiesApi.delete(id);
    setProxies(prev => prev.filter(p => p.id !== id));
    toast.success('Proxy deleted');
  };

  const handleDeleteAll = async () => {
    try {
      const res = await proxiesApi.deleteAll();
      setProxies([]);
      setConfirmDeleteAll(false);
      toast.success(`Deleted ${res.count} proxies`);
    } catch { toast.error('Failed to delete all proxies'); }
  };

  const handleToggleStatus = async (proxy: ProxyConfig) => {
    const newStatus = proxy.status === 'disabled' ? 'active' : 'disabled';
    await proxiesApi.update(proxy.id, { status: newStatus });
    setProxies(prev => prev.map(p => p.id === proxy.id ? { ...p, status: newStatus } : p));
  };

  // ── check single ──
  const handleCheckOne = async (proxy: ProxyConfig) => {
    setCheckingIds(prev => new Set([...prev, proxy.id]));
    try {
      const res = await proxiesApi.check(proxy.id);
      setProxies(prev => prev.map(p => p.id === proxy.id ? res.proxy : p));
      if (res.result.ok) toast.success(`${proxy.name || proxy.host}: ${res.result.latency}ms`);
      else toast.error(`${proxy.name || proxy.host}: Failed`);
    } catch { toast.error('Check failed'); }
    finally { setCheckingIds(prev => { const s = new Set(prev); s.delete(proxy.id); return s; }); }
  };

  // ── check all (fire-and-forget) ──
  const handleCheckAll = async () => {
    if (proxyCheckRunning) return;
    try {
      const res = await proxiesApi.checkAll();
      if (!res.running) {
        setProxyCheckRunning(true);
        setProxyCheckProgress({ checked: 0, total: res.total ?? 0 });
        checkToastRef.current = toast.loading(`Checking ${res.total} proxies...`) as string;
      }
    } catch { toast.error('Failed to start check'); }
  };

  // ── stop check ──
  const handleStopCheck = async () => {
    await proxiesApi.stopCheck().catch(() => {});
    toast('Stop requested — finishing current checks...');
  };

  // ── source helpers ──
  const toggleSource = (id: string) =>
    setSelectedSourceIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  // ── progress % ──
  const progressPct = proxyCheckProgress
    ? Math.round((proxyCheckProgress.checked / Math.max(proxyCheckProgress.total, 1)) * 100)
    : 0;

  return (
    <div className="space-y-4 max-w-3xl">

      {/* ── Proxy Mode ── */}
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4">Proxy Mode</h3>
        <div className="flex gap-2 flex-wrap">
          {(['none', 'fixed', 'random'] as const).map(mode => (
            <button key={mode}
              onClick={() => { setProxyMode(mode); saveProxySettings(mode, fixedProxyId); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium capitalize border transition-colors ${
                proxyMode === mode
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800'
              }`}>
              {mode === 'none' ? 'No Proxy' : mode === 'fixed' ? 'Fixed Proxy' : 'Random Rotation'}
            </button>
          ))}
        </div>
        {proxyMode === 'fixed' && (
          <div className="mt-3">
            <label className="label">Select Fixed Proxy</label>
            <select className="input max-w-xs" value={fixedProxyId}
              onChange={e => { setFixedProxyId(e.target.value); saveProxySettings('fixed', e.target.value); }}>
              <option value="">-- Select proxy --</option>
              {proxies.filter(p => p.status === 'active').map(p => (
                <option key={p.id} value={p.id}>{p.name || `${p.host}:${p.port}`}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* ── Actions bar ── */}
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={() => { setShowForm(v => !v); setShowBulk(false); setShowAutoImport(false); }}
          className="btn-primary flex items-center gap-1.5 text-sm py-1.5 px-3">
          <Plus size={14} /> Add
        </button>
        <button onClick={() => { setShowBulk(v => !v); setShowForm(false); setShowAutoImport(false); }}
          className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3">
          <Globe size={14} /> Bulk
        </button>
        <button onClick={() => { setShowAutoImport(v => !v); setShowForm(false); setShowBulk(false); }}
          className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3">
          <Download size={14} /> Auto Import
        </button>

        {/* Check All / Stop */}
        {proxies.length > 0 && (
          proxyCheckRunning ? (
            <button onClick={handleStopCheck}
              className="flex items-center gap-1.5 text-sm py-1.5 px-3 rounded-lg border border-red-400 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
              <StopCircle size={14} /> Stop Check
            </button>
          ) : (
            <button onClick={handleCheckAll}
              className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3">
              <ShieldCheck size={14} /> Check All
            </button>
          )
        )}

        {/* Delete All */}
        {proxies.length > 0 && !proxyCheckRunning && (
          confirmDeleteAll ? (
            <div className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800">
              <span className="text-xs text-red-600 dark:text-red-400">Delete all {proxies.length}?</span>
              <button onClick={handleDeleteAll} className="text-xs font-semibold text-red-600 hover:text-red-800 dark:text-red-400">Yes</button>
              <button onClick={() => setConfirmDeleteAll(false)} className="text-gray-400 hover:text-gray-600">
                <X size={12} />
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmDeleteAll(true)}
              className="flex items-center gap-1.5 text-sm py-1.5 px-3 rounded-lg border border-gray-200 dark:border-gray-700 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
              <Trash2 size={14} /> Delete All
            </button>
          )
        )}

        {/* Stats */}
        {proxies.length > 0 && (
          <div className="ml-auto flex items-center gap-3 text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" /> {activeCount} active
            </span>
            {suspendedProxies.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 inline-block" /> {suspendedProxies.length} suspended
              </span>
            )}
            <span>{proxies.length} total</span>
          </div>
        )}
      </div>

      {/* ── Progress bar ── */}
      <AnimatePresence>
        {proxyCheckRunning && proxyCheckProgress && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="card px-4 py-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
              <span className="flex items-center gap-1.5">
                <RefreshCw size={11} className="animate-spin text-brand-500" />
                Checking proxies…
              </span>
              <span className="font-mono font-medium">
                {proxyCheckProgress.checked} / {proxyCheckProgress.total} ({progressPct}%)
              </span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
              <motion.div className="bg-brand-500 h-1.5 rounded-full"
                animate={{ width: `${progressPct}%` }}
                transition={{ duration: 0.3 }} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Forms ── */}
      <AnimatePresence>
        {showForm && (
          <motion.div key="addForm" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="card p-4">
            <h3 className="text-sm font-semibold mb-3">Add Socks5 Proxy</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Name (optional)</label>
                <input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="My Proxy" /></div>
              <div><label className="label">Host</label>
                <input className="input" value={form.host} onChange={e => setForm(f => ({ ...f, host: e.target.value }))} placeholder="proxy.example.com" /></div>
              <div><label className="label">Port</label>
                <input className="input" type="number" value={form.port} onChange={e => setForm(f => ({ ...f, port: e.target.value }))} /></div>
              <div><label className="label">Username (optional)</label>
                <input className="input" value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} /></div>
              <div className="col-span-2 sm:col-span-1"><label className="label">Password (optional)</label>
                <input className="input" type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} /></div>
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={handleAdd} disabled={saving} className="btn-primary text-sm">Save</button>
              <button onClick={() => setShowForm(false)} className="btn-secondary text-sm">Cancel</button>
            </div>
          </motion.div>
        )}

        {showBulk && (
          <motion.div key="bulkForm" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="card p-4">
            <h3 className="text-sm font-semibold mb-1">Bulk Import</h3>
            <p className="text-xs text-gray-500 mb-3">
              One per line: <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">host:port</code> or{' '}
              <code className="bg-gray-100 dark:bg-gray-800 px-1 rounded">host:port:user:pass</code>. Duplicates skipped.
            </p>
            <textarea className="input h-36 font-mono text-xs" value={bulkText} onChange={e => setBulkText(e.target.value)}
              placeholder={"192.168.1.1:1080\n10.0.0.1:1080:user:pass"} />
            <p className="text-xs text-gray-400 mt-1">
              {bulkText.split('\n').filter(l => l.trim()).length} lines · Validation starts automatically after import
            </p>
            <div className="flex gap-2 mt-3">
              <button onClick={handleBulkAdd} className="btn-primary text-sm">Import & Validate</button>
              <button onClick={() => setShowBulk(false)} className="btn-secondary text-sm">Cancel</button>
            </div>
          </motion.div>
        )}

        {showAutoImport && (
          <AutoImportPanel
            sources={sources}
            selected={selectedSourceIds}
            onToggle={toggleSource}
            onSelectAll={() => setSelectedSourceIds(sources.map(s => s.id))}
            onClearAll={() => setSelectedSourceIds([])}
            importing={importing}
            result={importResult}
            onImport={handleAutoImport}
          />
        )}
      </AnimatePresence>

      {/* ── Proxy list ── */}
      {loading ? (
        <div className="flex justify-center py-8">
          <div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : proxies.length === 0 ? (
        <div className="card p-12 text-center text-gray-400">No proxies yet</div>
      ) : (
        <div className="space-y-2">
          {mainProxies.map(proxy => (
            <ProxyRow key={proxy.id}
              proxy={proxy}
              checking={checkingIds.has(proxy.id)}
              globalCheckRunning={proxyCheckRunning}
              onCheck={() => handleCheckOne(proxy)}
              onToggle={() => handleToggleStatus(proxy)}
              onDelete={() => handleDelete(proxy.id)}
            />
          ))}

          {/* ── Suspended section ── */}
          {suspendedProxies.length > 0 && (
            <div className="border border-red-200 dark:border-red-800/40 rounded-xl overflow-hidden">
              <button onClick={() => setShowSuspended(v => !v)}
                className="w-full flex items-center justify-between px-4 py-3 bg-red-50 dark:bg-red-900/10 hover:bg-red-100/60 dark:hover:bg-red-900/20 transition-colors">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={14} className="text-red-500 flex-shrink-0" />
                  <span className="text-sm font-medium text-red-600 dark:text-red-400">
                    Suspended ({suspendedProxies.length})
                  </span>
                  <span className="text-xs text-red-400 hidden sm:inline">— failed checks, excluded from use</span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {!proxyCheckRunning && (
                    <button onClick={e => { e.stopPropagation(); handleCheckAll(); }}
                      className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1">
                      <RefreshCw size={11} /> Re-check
                    </button>
                  )}
                  {showSuspended ? <ChevronUp size={14} className="text-red-400" /> : <ChevronDown size={14} className="text-red-400" />}
                </div>
              </button>

              <AnimatePresence>
                {showSuspended && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden' }}>
                    <div className="px-3 py-3 bg-red-50/40 dark:bg-red-900/5">
                      <p className="text-xs text-red-400 mb-3">
                        Auto-restored when they pass validation.
                        {settings?.proxyCheckInterval
                          ? ` Next check in ~${settings.proxyCheckInterval} min.`
                          : ' Enable periodic checks in Settings.'}
                      </p>
                      <div className="space-y-2">
                        {suspendedProxies.map(proxy => (
                          <ProxyRow key={proxy.id}
                            proxy={proxy}
                            checking={checkingIds.has(proxy.id)}
                            globalCheckRunning={proxyCheckRunning}
                            onCheck={() => handleCheckOne(proxy)}
                            onToggle={() => handleToggleStatus(proxy)}
                            onDelete={() => handleDelete(proxy.id)}
                          />
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
