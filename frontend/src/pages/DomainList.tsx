import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Trash2, Pencil, Check, X, Download, Upload, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { domainMxApi } from '../services/api';
import type { DomainMx } from '../types';

export default function DomainList() {
  const [entries, setEntries] = useState<DomainMx[]>([]);
  const [loading, setLoading] = useState(true);

  // Add form
  const [addDomain, setAddDomain] = useState('');
  const [addMx, setAddMx] = useState('');
  const [adding, setAdding] = useState(false);

  // Inline edit
  const [editId, setEditId] = useState<string | null>(null);
  const [editDomain, setEditDomain] = useState('');
  const [editMx, setEditMx] = useState('');

  // Bulk import
  const [bulkText, setBulkText] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  // Delete all
  const [confirmClear, setConfirmClear] = useState(false);

  const load = () => {
    setLoading(true);
    domainMxApi.getAll()
      .then(setEntries)
      .catch(() => toast.error('Failed to load domain list'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const handleAdd = async () => {
    if (!addDomain.trim() || !addMx.trim()) return;
    setAdding(true);
    try {
      const entry = await domainMxApi.create(addDomain.trim(), addMx.trim());
      setEntries(prev => [entry, ...prev]);
      setAddDomain('');
      setAddMx('');
      toast.success(`Added ${entry.domain}`);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : 'Failed to add');
    } finally { setAdding(false); }
  };

  const startEdit = (e: DomainMx) => {
    setEditId(e.id);
    setEditDomain(e.domain);
    setEditMx(e.mxHost);
  };

  const saveEdit = async () => {
    if (!editId) return;
    try {
      const updated = await domainMxApi.update(editId, { domain: editDomain.trim(), mxHost: editMx.trim() });
      setEntries(prev => prev.map(e => e.id === editId ? updated : e));
      setEditId(null);
      toast.success('Updated');
    } catch { toast.error('Failed to update'); }
  };

  const handleDelete = async (id: string, domain: string) => {
    try {
      await domainMxApi.delete(id);
      setEntries(prev => prev.filter(e => e.id !== id));
      toast.success(`Removed ${domain}`);
    } catch { toast.error('Failed to delete'); }
  };

  const handleClearAll = async () => {
    try {
      await domainMxApi.deleteAll();
      setEntries([]);
      setConfirmClear(false);
      toast.success('All entries cleared');
    } catch { toast.error('Failed to clear'); }
  };

  const handleBulkImport = async () => {
    const lines = bulkText.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) return;
    setImporting(true);
    try {
      const result = await domainMxApi.bulkImport(lines);
      toast.success(`Imported ${result.imported}, skipped ${result.skipped}`);
      setBulkText('');
      setBulkOpen(false);
      load();
    } catch { toast.error('Import failed'); }
    finally { setImporting(false); }
  };

  const handleExport = () => {
    const text = entries.map(e => `${e.domain}:${e.mxHost}`).join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'domain-mx-list.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">Domain MX Whitelist</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Pre-configure MX records for known domains. Stage 2 will use these instead of DNS lookups.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setBulkOpen(v => !v)} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3">
            <Upload size={14} /> Bulk Import
          </button>
          {entries.length > 0 && (
            <button onClick={handleExport} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3">
              <Download size={14} /> Export
            </button>
          )}
          {entries.length > 0 && !confirmClear && (
            <button onClick={() => setConfirmClear(true)} className="btn-secondary text-red-500 dark:text-red-400 flex items-center gap-1.5 text-sm py-1.5 px-3">
              <Trash2 size={14} /> Clear All
            </button>
          )}
          {confirmClear && (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-red-500 font-medium">Delete all {entries.length}?</span>
              <button onClick={handleClearAll} className="btn-danger text-xs py-1 px-2">Yes</button>
              <button onClick={() => setConfirmClear(false)} className="btn-secondary text-xs py-1 px-2"><X size={12} /></button>
            </div>
          )}
        </div>
      </div>

      {/* Bulk import panel */}
      {bulkOpen && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="card p-4 space-y-3">
          <p className="text-xs text-gray-500">One entry per line in format: <code className="bg-gray-100 dark:bg-gray-700 px-1 rounded">domain.com:mx-host.com</code></p>
          <textarea
            className="input text-xs font-mono h-32 resize-none"
            placeholder={"gmail.com:gmail-smtp-in.l.google.com\nyahoo.com:mta5.am0.yahoodns.net"}
            value={bulkText}
            onChange={e => setBulkText(e.target.value)}
          />
          <div className="flex gap-2">
            <button onClick={handleBulkImport} disabled={importing || !bulkText.trim()} className="btn-primary text-sm py-1.5 px-4">
              {importing ? 'Importing…' : 'Import'}
            </button>
            <button onClick={() => setBulkOpen(false)} className="btn-secondary text-sm py-1.5 px-3">Cancel</button>
          </div>
        </motion.div>
      )}

      {/* Add row */}
      <div className="card p-4">
        <div className="flex gap-2">
          <input
            className="input text-sm flex-1"
            placeholder="domain (e.g. gmail.com)"
            value={addDomain}
            onChange={e => setAddDomain(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
          <input
            className="input text-sm flex-1"
            placeholder="MX host (e.g. gmail-smtp-in.l.google.com)"
            value={addMx}
            onChange={e => setAddMx(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
          <button
            onClick={handleAdd}
            disabled={adding || !addDomain.trim() || !addMx.trim()}
            className="btn-primary flex items-center gap-1.5 text-sm py-1.5 px-4 flex-shrink-0"
          >
            <Plus size={14} /> Add
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-10"><div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>
        ) : entries.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-gray-400">
            <AlertTriangle size={28} className="mb-2 opacity-40" />
            <p className="text-sm">No domains configured yet.</p>
            <p className="text-xs mt-1 opacity-70">Stage 2 will use DNS for all domains.</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-800">
              <tr>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">Domain</th>
                <th className="text-left px-4 py-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">MX Host</th>
                <th className="w-20 px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {entries.map(entry => (
                <tr key={entry.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-900 dark:text-gray-100">
                    {editId === entry.id ? (
                      <input className="input text-xs py-1 w-full" value={editDomain} onChange={e => setEditDomain(e.target.value)} />
                    ) : entry.domain}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-gray-500 dark:text-gray-400">
                    {editId === entry.id ? (
                      <input className="input text-xs py-1 w-full" value={editMx} onChange={e => setEditMx(e.target.value)} />
                    ) : entry.mxHost}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      {editId === entry.id ? (
                        <>
                          <button onClick={saveEdit} className="p-1 rounded text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20"><Check size={14} /></button>
                          <button onClick={() => setEditId(null)} className="p-1 rounded text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"><X size={14} /></button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => startEdit(entry)} className="p-1 rounded text-gray-400 hover:text-brand-500 hover:bg-gray-100 dark:hover:bg-gray-700"><Pencil size={13} /></button>
                          <button onClick={() => handleDelete(entry.id, entry.domain)} className="p-1 rounded text-gray-400 hover:text-red-500 hover:bg-gray-100 dark:hover:bg-gray-700"><Trash2 size={13} /></button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {entries.length > 0 && (
        <p className="text-xs text-gray-400 text-right">{entries.length} domain{entries.length !== 1 ? 's' : ''} configured</p>
      )}
    </div>
  );
}
