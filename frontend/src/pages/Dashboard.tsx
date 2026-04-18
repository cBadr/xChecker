import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  Mail, CheckCircle, XCircle, Repeat, Trash2, AlertTriangle,
  Activity, ArrowRight, Play
} from 'lucide-react';
import { StatCard } from '../components/common/StatCard';
import { ProgressBar } from '../components/common/ProgressBar';
import { StatusPieChart } from '../components/charts/StatusPieChart';
import { ProgressLineChart } from '../components/charts/ProgressLineChart';
import { ListStatusBadge } from '../components/common/Badge';
import { listsApi } from '../services/api';
import { useAppStore } from '../store';
import { formatDistanceToNow } from 'date-fns';
import type { EmailList, ListStats } from '../types';

const EMPTY_STATS: ListStats = {
  total: 0, valid: 0, invalid: 0, catchAll: 0,
  disposable: 0, risky: 0, bounced: 0, error: 0, pending: 0, awaitingBounce: 0,
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { lists, setLists, liveLogs, progress } = useAppStore();
  const [loading, setLoading] = useState(true);
  const [chartData] = useState([
    { time: '0s', valid: 0, invalid: 0, processed: 0 },
  ]);

  useEffect(() => {
    listsApi.getAll().then(data => {
      setLists(data);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const aggregateStats = lists.reduce<ListStats>((acc, list) => ({
    total: acc.total + (list.stats?.total || 0),
    valid: acc.valid + (list.stats?.valid || 0),
    invalid: acc.invalid + (list.stats?.invalid || 0),
    catchAll: acc.catchAll + (list.stats?.catchAll || 0),
    disposable: acc.disposable + (list.stats?.disposable || 0),
    risky: acc.risky + (list.stats?.risky || 0),
    bounced: acc.bounced + (list.stats?.bounced || 0),
    error: acc.error + (list.stats?.error || 0),
    pending: acc.pending + (list.stats?.pending || 0),
    awaitingBounce: acc.awaitingBounce + (list.stats?.awaitingBounce || 0),
  }), { ...EMPTY_STATS });

  const activeList = lists.find(l =>
    l.status === 'processing' || l.status === 'awaiting-bounces' || l.status === 'paused'
  );

  const activeProgress = activeList ? progress[activeList.id] : undefined;

  const STAT_CARDS = [
    { label: 'Total Emails', value: aggregateStats.total, icon: <Mail size={20} />, color: 'blue' as const },
    { label: 'Valid', value: aggregateStats.valid, icon: <CheckCircle size={20} />, color: 'green' as const },
    { label: 'Invalid', value: aggregateStats.invalid, icon: <XCircle size={20} />, color: 'red' as const },
    { label: 'Catch-all', value: aggregateStats.catchAll, icon: <Repeat size={20} />, color: 'yellow' as const },
    { label: 'Disposable', value: aggregateStats.disposable, icon: <Trash2 size={20} />, color: 'orange' as const },
    { label: 'Risky', value: aggregateStats.risky, icon: <AlertTriangle size={20} />, color: 'purple' as const },
    { label: 'Bounced', value: aggregateStats.bounced, icon: <Activity size={20} />, color: 'pink' as const },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl">
      {/* Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-4">
        {STAT_CARDS.map((card, i) => (
          <StatCard key={card.label} {...card} delay={i * 0.05} />
        ))}
      </div>

      {/* Active Job */}
      {activeList && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="card p-5 border-brand-200 dark:border-brand-700/50 bg-brand-50/50 dark:bg-brand-900/10"
        >
          <div className="flex items-center justify-between mb-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
                <h2 className="font-semibold text-gray-900 dark:text-white">Active Job</h2>
                <ListStatusBadge status={activeList.status} />
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{activeList.name}</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-brand-600 dark:text-brand-400">
                {activeProgress ? Math.round((activeProgress.processed / activeProgress.total) * 100) : 0}%
              </p>
              <p className="text-xs text-gray-500">
                {activeProgress?.processed?.toLocaleString() || 0} / {activeProgress?.total?.toLocaleString() || activeList.totalCount.toLocaleString()}
              </p>
            </div>
          </div>
          <div className="space-y-3">
            <ProgressBar value={activeList.progress ?? 0} size="md"
              color={activeList.status === 'awaiting-bounces' ? 'bg-indigo-500' : 'bg-brand-500'} />
            {activeList.status === 'awaiting-bounces' && activeList.stats?.awaitingBounce ? (
              <p className="text-xs text-indigo-600 dark:text-indigo-400">
                Awaiting bounce responses for {activeList.stats.awaitingBounce} emails…
              </p>
            ) : null}
          </div>
        </motion.div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
          className="card p-5">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Result Distribution</h2>
          <StatusPieChart stats={aggregateStats} />
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}
          className="card p-5">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Verification Progress</h2>
          <ProgressLineChart data={chartData} />
        </motion.div>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Lists */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
          className="card p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Recent Lists</h2>
            <button onClick={() => navigate('/lists')}
              className="text-xs text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1">
              View all <ArrowRight size={12} />
            </button>
          </div>
          {lists.length === 0 ? (
            <div className="text-center py-8">
              <Mail className="w-10 h-10 text-gray-300 dark:text-gray-700 mx-auto mb-3" />
              <p className="text-sm text-gray-500">No lists yet</p>
              <button onClick={() => navigate('/upload')}
                className="mt-3 btn-primary text-sm flex items-center gap-2 mx-auto">
                <Play size={14} /> Upload First List
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {lists.slice(0, 5).map(list => (
                <div key={list.id}
                  onClick={() => navigate('/results', { state: { listId: list.id } })}
                  className="flex items-center justify-between p-2.5 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{list.name}</p>
                    <p className="text-xs text-gray-500">{list.totalCount.toLocaleString()} emails · {formatDistanceToNow(new Date(list.createdAt), { addSuffix: true })}</p>
                  </div>
                  <ListStatusBadge status={list.status} />
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {/* Live Activity Feed */}
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}
          className="card p-5">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-4">Live Activity Feed</h2>
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {liveLogs.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-4">Waiting for activity...</p>
            ) : (
              liveLogs.slice(0, 10).map(log => (
                <div key={log.id} className="flex items-start gap-2 text-xs">
                  <span className="text-gray-400 flex-shrink-0 font-mono">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                  <span className={
                    log.level === 'error' ? 'text-red-500' :
                    log.level === 'warn' ? 'text-yellow-500' :
                    'text-gray-600 dark:text-gray-400'
                  }>{log.message}</span>
                </div>
              ))
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
