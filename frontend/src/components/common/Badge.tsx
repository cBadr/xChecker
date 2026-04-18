import clsx from 'clsx';
import type { EmailStatus } from '../../types';

const STATUS_CONFIG: Record<string, { label: string; class: string }> = {
  valid:      { label: 'Valid',      class: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' },
  invalid:    { label: 'Invalid',    class: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400' },
  'catch-all':{ label: 'Catch-all',  class: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400' },
  disposable: { label: 'Disposable', class: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400' },
  risky:      { label: 'Risky',      class: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' },
  bounced:    { label: 'Bounced',    class: 'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-400' },
  error:      { label: 'Error',      class: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400' },
  pending:    { label: 'Pending',    class: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400' },
  processing: { label: 'Processing', class: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400' },
  sent:       { label: 'Sent',       class: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-400' },
  'pending-bounce': { label: 'Awaiting bounce', class: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' },
};

interface BadgeProps {
  status: EmailStatus | string;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, size = 'sm' }: BadgeProps) {
  const cfg = STATUS_CONFIG[status] || { label: status, class: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400' };
  return (
    <span className={clsx(
      'inline-flex items-center font-medium rounded-full',
      size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm',
      cfg.class
    )}>
      {cfg.label}
    </span>
  );
}

export function ListStatusBadge({ status }: { status: string }) {
  const config: Record<string, string> = {
    idle: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
    processing: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400',
    'awaiting-bounces': 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400',
    completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400',
    paused: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400',
    stopped: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400',
    error: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
  };
  const labels: Record<string, string> = {
    idle: 'Idle', processing: 'Verifying...', 'awaiting-bounces': 'Awaiting Bounces',
    completed: 'Completed', paused: 'Paused', stopped: 'Stopped', error: 'Error',
  };
  return (
    <span className={clsx('inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full', config[status] || config.idle)}>
      {labels[status] || status}
    </span>
  );
}
