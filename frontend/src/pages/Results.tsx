import { useEffect, useState, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import {
  useReactTable, getCoreRowModel, getFilteredRowModel,
  getSortedRowModel, getPaginationRowModel,
  createColumnHelper, flexRender, type SortingState
} from '@tanstack/react-table';
import { motion } from 'framer-motion';
import { Download, Search, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, X, FileText } from 'lucide-react';
import { resultsApi, listsApi } from '../services/api';
import { useAppStore } from '../store';
import { StatusBadge } from '../components/common/Badge';
import type { EmailEntry, EmailList } from '../types';

const columnHelper = createColumnHelper<EmailEntry>();

const STATUS_OPTIONS = ['all', 'pending', 'valid', 'invalid', 'risky', 'catch-all', 'disposable', 'bounced', 'error'];

export default function Results() {
  const location = useLocation();
  const { lists, setLists } = useAppStore();
  const [selectedListId, setSelectedListId] = useState<string>((location.state as { listId?: string })?.listId || '');
  const [emails, setEmails] = useState<EmailEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [detailsEntry, setDetailsEntry] = useState<EmailEntry | null>(null);
  const LIMIT = 100;

  useEffect(() => {
    if (lists.length === 0) {
      listsApi.getAll().then(setLists);
    }
  }, []);

  useEffect(() => {
    if (!selectedListId) return;
    setLoading(true);
    const params: Record<string, string | number> = { page, limit: LIMIT };
    if (statusFilter !== 'all') params.status = statusFilter;
    if (searchQuery) params.search = searchQuery;

    resultsApi.getEmails(selectedListId, params).then((res: { data: EmailEntry[]; pagination: { total: number } }) => {
      setEmails(res.data);
      setTotalCount(res.pagination.total);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [selectedListId, statusFilter, searchQuery, page]);

  const columns = useMemo(() => [
    columnHelper.accessor('email', {
      header: 'Email',
      cell: info => <span className="font-mono text-xs">{info.getValue()}</span>,
    }),
    columnHelper.accessor('domain', {
      header: 'Domain',
      cell: info => <span className="text-xs text-gray-500">{info.getValue()}</span>,
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: info => <StatusBadge status={info.getValue()} />,
    }),
    columnHelper.accessor(row => row.verification?.sentAt, {
      id: 'sentAt',
      header: 'Sent',
      cell: info => {
        const sent = info.getValue();
        if (!sent) return <span className="text-gray-400 text-xs">—</span>;
        return <span className="text-xs text-emerald-600">✓</span>;
      },
    }),
    columnHelper.accessor(row => row.verification?.bouncedCode, {
      id: 'bounceCode',
      header: 'Bounce',
      cell: info => {
        const code = info.getValue();
        if (!code) return <span className="text-gray-400 text-xs">—</span>;
        return <span className="text-xs font-mono text-red-500">{code}</span>;
      },
    }),
    columnHelper.accessor(row => row.verification?.bouncedReason, {
      id: 'reason',
      header: 'Reason',
      cell: info => {
        const r = info.getValue();
        return r ? <span className="text-xs text-gray-500 truncate max-w-64 block" title={r}>{r}</span> : <span className="text-gray-400 text-xs">—</span>;
      },
    }),
    columnHelper.display({
      id: 'details',
      header: 'Details',
      cell: info => (
        <button
          onClick={() => setDetailsEntry(info.row.original)}
          className="text-xs text-brand-600 hover:text-brand-700 dark:text-brand-400 inline-flex items-center gap-1"
          title="View full logs"
        >
          <FileText size={12} /> Logs
        </button>
      ),
    }),
  ], []);

  const table = useReactTable({
    data: emails,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: true,
    pageCount: Math.ceil(totalCount / LIMIT),
  });

  const selectedList: EmailList | undefined = lists.find(l => l.id === selectedListId);

  return (
    <div className="space-y-4 max-w-full">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* List selector */}
        <select
          value={selectedListId}
          onChange={e => { setSelectedListId(e.target.value); setPage(1); }}
          className="input max-w-xs"
        >
          <option value="">-- Select a list --</option>
          {lists.map(l => (
            <option key={l.id} value={l.id}>{l.name} ({l.totalCount.toLocaleString()})</option>
          ))}
        </select>

        {/* Status filter */}
        <div className="flex gap-1 flex-wrap">
          {STATUS_OPTIONS.map(s => (
            <button key={s}
              onClick={() => { setStatusFilter(s); setPage(1); }}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors capitalize ${
                statusFilter === s
                  ? 'bg-brand-600 text-white'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}>
              {s}
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
          <input className="input pl-8 w-48 text-xs" placeholder="Search email/domain..."
            value={searchQuery} onChange={e => { setSearchQuery(e.target.value); setPage(1); }} />
        </div>

        {/* Export buttons */}
        {selectedListId && (
          <div className="flex gap-2 ml-auto">
            <a href={resultsApi.exportCsv(selectedListId, statusFilter)}
               className="btn-secondary flex items-center gap-1.5 text-xs py-1.5 px-3" download>
              <Download size={13} /> CSV
            </a>
            <a href={resultsApi.exportExcel(selectedListId)}
               className="btn-secondary flex items-center gap-1.5 text-xs py-1.5 px-3" download>
              <FileSpreadsheet size={13} /> Excel
            </a>
          </div>
        )}
      </div>

      {!selectedListId ? (
        <div className="card p-16 text-center">
          <p className="text-gray-400">Select a list to view results</p>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-12">
          <div className="w-7 h-7 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800/50 border-b border-gray-200 dark:border-gray-700">
                {table.getHeaderGroups().map(hg => (
                  <tr key={hg.id}>
                    {hg.headers.map(header => (
                      <th key={header.id}
                        onClick={header.column.getToggleSortingHandler()}
                        className="px-4 py-2.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider cursor-pointer select-none hover:text-gray-700 dark:hover:text-gray-300">
                        <div className="flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {header.column.getIsSorted() === 'asc' && <ChevronUp size={12} />}
                          {header.column.getIsSorted() === 'desc' && <ChevronDown size={12} />}
                        </div>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {table.getRowModel().rows.map(row => (
                  <tr key={row.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors">
                    {row.getVisibleCells().map(cell => (
                      <td key={cell.id} className="px-4 py-2">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-gray-700">
            <p className="text-xs text-gray-500">
              {totalCount.toLocaleString()} results · Page {page} of {Math.ceil(totalCount / LIMIT)}
            </p>
            <div className="flex gap-1">
              <button disabled={page <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40">
                <ChevronLeft size={16} />
              </button>
              <button disabled={page >= Math.ceil(totalCount / LIMIT)}
                onClick={() => setPage(p => p + 1)}
                className="p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Details drawer */}
      {detailsEntry && (
        <div className="fixed inset-0 z-50 flex justify-end" onClick={() => setDetailsEntry(null)}>
          <div className="absolute inset-0 bg-black/30" />
          <motion.div
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
            className="relative w-full max-w-2xl bg-white dark:bg-gray-900 shadow-2xl h-full overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 px-5 py-3 flex items-center justify-between">
              <div>
                <p className="font-mono text-sm text-gray-900 dark:text-white">{detailsEntry.email}</p>
                <p className="text-xs text-gray-500">{detailsEntry.domain}</p>
              </div>
              <button onClick={() => setDetailsEntry(null)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 rounded">
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">Status</p>
                  <StatusBadge status={detailsEntry.status} />
                </div>
                <div>
                  <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">Attempts</p>
                  <p className="text-sm">{detailsEntry.verification?.attempts ?? 0}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">MX Host</p>
                  <p className="text-xs font-mono text-gray-700 dark:text-gray-300">{detailsEntry.verification?.mxHost || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">Response Code</p>
                  <p className="text-xs font-mono">{detailsEntry.verification?.sendResponseCode ?? '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">Response / Reason</p>
                  <p className="text-xs text-gray-700 dark:text-gray-300 break-words">
                    {detailsEntry.verification?.bouncedReason || detailsEntry.verification?.sendResponse || '—'}
                  </p>
                </div>
                {detailsEntry.verification?.proxyId && (
                  <div>
                    <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">Proxy</p>
                    <p className="text-xs font-mono text-gray-700 dark:text-gray-300">{detailsEntry.verification.proxyId}</p>
                  </div>
                )}
                {detailsEntry.verification?.smtpAccountId && (
                  <div>
                    <p className="text-[10px] uppercase text-gray-500 font-semibold mb-1">SMTP Account</p>
                    <p className="text-xs font-mono text-gray-700 dark:text-gray-300">{detailsEntry.verification.smtpAccountId}</p>
                  </div>
                )}
              </div>

              <div>
                <p className="text-[10px] uppercase text-gray-500 font-semibold mb-2">Full Log Trail</p>
                <div className="bg-gray-900 dark:bg-black rounded-lg p-3 max-h-96 overflow-y-auto">
                  {detailsEntry.logs.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">No logs recorded.</p>
                  ) : (
                    <pre className="text-[11px] font-mono text-gray-100 whitespace-pre-wrap break-all leading-relaxed">
                      {detailsEntry.logs.join('\n')}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
