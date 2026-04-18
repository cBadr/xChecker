import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Trash2, Play, Pause, Square, RotateCcw, ExternalLink, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { listsApi } from '../services/api';
import { useAppStore } from '../store';
import { ListStatusBadge } from '../components/common/Badge';
import { ProgressBar } from '../components/common/ProgressBar';
import { formatDistanceToNow } from 'date-fns';
import type { EmailList } from '../types';

function overallProgress(list: EmailList): number {
  if (list.status === 'completed') return 100;
  return list.progress ?? 0;
}

export default function Lists() {
  const navigate = useNavigate();
  const { lists, setLists } = useAppStore();
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState<string | null>(null);

  const refresh = () => {
    setLoading(true);
    listsApi.getAll().then(data => { setLists(data); setLoading(false); }).catch(() => setLoading(false));
  };

  useEffect(() => { refresh(); }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this list and all its results?')) return;
    setDeleting(id);
    try {
      await listsApi.delete(id);
      setLists(lists.filter(l => l.id !== id));
      toast.success('List deleted');
    } catch (err) {
      toast.error('Failed to delete');
    } finally {
      setDeleting(null);
    }
  };

  const handleAction = async (list: EmailList, action: 'verify' | 'finalize' | 'pause' | 'resume' | 'stop') => {
    try {
      const fns = {
        verify: () => listsApi.verify(list.id),
        finalize: () => listsApi.finalize(list.id),
        pause: () => listsApi.pause(list.id),
        resume: () => listsApi.resume(list.id),
        stop: () => listsApi.stop(list.id),
      };
      await fns[action]();
      toast.success(`Action ${action} triggered`);
      setTimeout(refresh, 500);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    }
  };

  if (loading) {
    return <div className="flex justify-center py-12"><div className="w-7 h-7 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-500">{lists.length} {lists.length === 1 ? 'list' : 'lists'}</p>
        <div className="flex gap-2">
          <button onClick={refresh} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3">
            <RefreshCw size={14} /> Refresh
          </button>
          <button onClick={() => navigate('/upload')} className="btn-primary flex items-center gap-1.5 text-sm py-1.5 px-3">
            <Plus size={14} /> Upload New
          </button>
        </div>
      </div>

      {lists.length === 0 ? (
        <div className="card p-16 text-center">
          <p className="text-gray-400 mb-3">No lists yet</p>
          <button onClick={() => navigate('/upload')} className="btn-primary">Upload First List</button>
        </div>
      ) : (
        <div className="space-y-3">
          {lists.map((list, i) => (
            <motion.div key={list.id}
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="card p-4 hover:shadow-md transition-shadow"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-semibold text-gray-900 dark:text-white truncate">{list.name}</h3>
                    <ListStatusBadge status={list.status} />
                  </div>
                  <p className="text-xs text-gray-500">
                    {list.totalCount.toLocaleString()} emails · Created {formatDistanceToNow(new Date(list.createdAt), { addSuffix: true })}
                  </p>

                  {/* Stats mini-row */}
                  <div className="flex gap-3 mt-2 text-xs">
                    {[
                      ['Pending', list.stats?.pending, 'text-gray-400'],
                      ['Valid', list.stats?.valid, 'text-emerald-600'],
                      ['Invalid', list.stats?.invalid, 'text-red-500'],
                      ['Risky', list.stats?.risky, 'text-amber-500'],
                      ['Catch-all', list.stats?.catchAll, 'text-yellow-600'],
                      ['Disposable', list.stats?.disposable, 'text-orange-500'],
                      ['Bounced', list.stats?.bounced, 'text-pink-500'],
                      ['Error', list.stats?.error, 'text-rose-400'],
                    ].map(([label, val, cls]) => val !== undefined && Number(val) > 0 && (
                      <span key={String(label)}><span className={String(cls)}>{Number(val)}</span> {label}</span>
                    ))}
                  </div>

                  {/* Progress */}
                  <div className="mt-3">
                    <ProgressBar value={overallProgress(list)} showLabel={false} size="sm"
                      color={list.status === 'completed' ? 'bg-emerald-500' :
                             list.status === 'error' ? 'bg-red-500' : 'bg-brand-500'} />
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  {(list.status === 'idle' || list.status === 'error') && (
                    <button onClick={() => handleAction(list, 'verify')} title="Start Verification"
                      className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-blue-500">
                      <Play size={15} />
                    </button>
                  )}
                  {list.status === 'awaiting-bounces' && (
                    <button onClick={() => handleAction(list, 'finalize')} title="Finalize now (skip remaining wait)"
                      className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-amber-500">
                      <RotateCcw size={15} />
                    </button>
                  )}
                  {list.status === 'processing' && (
                    <>
                      <button onClick={() => handleAction(list, 'pause')} title="Pause"
                        className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-yellow-500">
                        <Pause size={15} />
                      </button>
                      <button onClick={() => handleAction(list, 'stop')} title="Stop"
                        className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-red-500">
                        <Square size={15} />
                      </button>
                    </>
                  )}
                  {(list.status === 'paused' || list.status === 'stopped') && (
                    <button onClick={() => handleAction(list, 'resume')} title="Resume"
                      className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-brand-500">
                      <RotateCcw size={15} />
                    </button>
                  )}
                  <button onClick={() => navigate('/results', { state: { listId: list.id } })} title="View Results"
                    className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500">
                    <ExternalLink size={15} />
                  </button>
                  <button onClick={() => handleDelete(list.id)} disabled={deleting === list.id} title="Delete"
                    className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-400 hover:text-red-600">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
