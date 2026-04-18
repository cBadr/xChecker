import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, Trash2, Filter } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { logsApi, listsApi } from '../services/api';
import { useAppStore } from '../store';
import type { LogEntry, EmailList } from '../types';

const LEVEL_COLORS: Record<string, string> = {
  info: 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30',
  warn: 'text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/30',
  error: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30',
  debug: 'text-gray-500 bg-gray-100 dark:bg-gray-800',
};

const CATEGORY_COLORS: Record<string, string> = {
  system: 'text-purple-600 dark:text-purple-400',
  verify: 'text-blue-600 dark:text-blue-400',
  bounce: 'text-pink-600 dark:text-pink-400',
  smtp: 'text-orange-600 dark:text-orange-400',
  proxy: 'text-cyan-600 dark:text-cyan-400',
  api: 'text-gray-500',
};

export default function Logs() {
  const { liveLogs } = useAppStore();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [lists, setLists] = useState<EmailList[]>([]);
  const [loading, setLoading] = useState(true);
  const [levelFilter, setLevelFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [listIdFilter, setListIdFilter] = useState('');
  const [showLive, setShowLive] = useState(false);

  const refresh = () => {
    setLoading(true);
    const params: Record<string, string | number> = { limit: 300 };
    if (levelFilter) params.level = levelFilter;
    if (categoryFilter) params.category = categoryFilter;
    if (listIdFilter) params.listId = listIdFilter;

    Promise.all([logsApi.get(params), listsApi.getAll()]).then(([data, listData]) => {
      setLogs(data);
      setLists(listData);
      setLoading(false);
    }).catch(() => setLoading(false));
  };

  useEffect(() => { refresh(); }, [levelFilter, categoryFilter, listIdFilter]);

  const handleClear = async () => {
    if (!confirm('Clear all logs?')) return;
    await logsApi.clear();
    setLogs([]);
    toast.success('Logs cleared');
  };

  const displayLogs = showLive ? liveLogs : logs;

  return (
    <div className="space-y-4 max-w-5xl">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {/* Live toggle */}
        <button onClick={() => setShowLive(v => !v)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${showLive ? 'bg-brand-600 text-white border-brand-600' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'}`}>
          {showLive ? '● Live Feed' : '○ Live Feed'}
        </button>

        {/* Level filter */}
        <select className="input max-w-32 text-xs" value={levelFilter} onChange={e => setLevelFilter(e.target.value)}>
          <option value="">All levels</option>
          {['info', 'warn', 'error', 'debug'].map(l => <option key={l} value={l}>{l}</option>)}
        </select>

        {/* Category filter */}
        <select className="input max-w-36 text-xs" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
          <option value="">All categories</option>
          {['system', 'verify', 'bounce', 'smtp', 'proxy', 'api'].map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        {/* List filter */}
        <select className="input max-w-48 text-xs" value={listIdFilter} onChange={e => setListIdFilter(e.target.value)}>
          <option value="">All lists</option>
          {lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>

        <div className="flex gap-2 ml-auto">
          <button onClick={refresh} className="btn-secondary flex items-center gap-1.5 text-xs py-1.5 px-3">
            <RefreshCw size={12} /> Refresh
          </button>
          <button onClick={handleClear} className="btn-danger flex items-center gap-1.5 text-xs py-1.5 px-3">
            <Trash2 size={12} /> Clear
          </button>
        </div>
      </div>

      {/* Logs */}
      {loading ? (
        <div className="flex justify-center py-12"><div className="w-7 h-7 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : displayLogs.length === 0 ? (
        <div className="card p-12 text-center text-gray-400">No logs yet</div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wider w-36">Time</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wider w-16">Level</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wider w-20">Category</th>
                  <th className="px-3 py-2 text-left font-semibold text-gray-500 uppercase tracking-wider">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800 font-mono">
                {displayLogs.map(log => (
                  <tr key={log.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                    <td className="px-3 py-1.5 text-gray-400 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${LEVEL_COLORS[log.level] || 'text-gray-500'}`}>
                        {log.level}
                      </span>
                    </td>
                    <td className={`px-3 py-1.5 ${CATEGORY_COLORS[log.category] || 'text-gray-500'} font-semibold`}>
                      {log.category}
                    </td>
                    <td className="px-3 py-1.5 text-gray-700 dark:text-gray-300">
                      {log.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-2 border-t border-gray-100 dark:border-gray-800">
            <p className="text-xs text-gray-400">{displayLogs.length} log entries</p>
          </div>
        </motion.div>
      )}
    </div>
  );
}
