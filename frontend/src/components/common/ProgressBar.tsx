import { motion } from 'framer-motion';
import clsx from 'clsx';

interface ProgressBarProps {
  value: number;
  label?: string;
  color?: string;
  showLabel?: boolean;
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
}

const SIZE_MAP = { sm: 'h-1.5', md: 'h-2.5', lg: 'h-4' };

export function ProgressBar({
  value, label, color = 'bg-brand-500', showLabel = true, size = 'md', animated = true
}: ProgressBarProps) {
  const pct = Math.min(100, Math.max(0, value));
  return (
    <div className="w-full">
      {(showLabel || label) && (
        <div className="flex justify-between mb-1.5">
          {label && <span className="text-xs text-gray-500 dark:text-gray-400">{label}</span>}
          {showLabel && <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{pct.toFixed(0)}%</span>}
        </div>
      )}
      <div className={clsx('w-full bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden', SIZE_MAP[size])}>
        <motion.div
          className={clsx(color, 'h-full rounded-full', animated && pct > 0 && pct < 100 && 'animate-pulse-slow')}
          initial={{ width: '0%' }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        />
      </div>
    </div>
  );
}

interface StageProgressProps {
  stage: number;
  progress: number;
  label: string;
  color: string;
  active?: boolean;
  completed?: boolean;
}

export function StageProgress({ stage, progress, label, color, active, completed }: StageProgressProps) {
  return (
    <div className="flex items-center gap-3">
      <div className={clsx(
        'flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold',
        completed ? 'bg-emerald-500 text-white' :
        active ? 'bg-brand-500 text-white animate-pulse' :
        'bg-gray-200 dark:bg-gray-700 text-gray-500'
      )}>
        {completed ? '✓' : stage}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex justify-between mb-1">
          <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{label}</span>
          <span className="text-xs text-gray-500">{progress}%</span>
        </div>
        <ProgressBar value={progress} color={color} showLabel={false} size="sm" />
      </div>
    </div>
  );
}
