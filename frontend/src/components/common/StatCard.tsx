import { motion } from 'framer-motion';
import clsx from 'clsx';

interface StatCardProps {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  color: 'blue' | 'green' | 'red' | 'yellow' | 'orange' | 'purple' | 'pink' | 'gray' | 'cyan';
  subtitle?: string;
  trend?: number;
  delay?: number;
}

const COLOR_MAP: Record<StatCardProps['color'], string> = {
  blue:   'from-blue-500/20 to-blue-600/10 border-blue-500/30 text-blue-500',
  green:  'from-emerald-500/20 to-emerald-600/10 border-emerald-500/30 text-emerald-500',
  red:    'from-red-500/20 to-red-600/10 border-red-500/30 text-red-500',
  yellow: 'from-yellow-500/20 to-yellow-600/10 border-yellow-500/30 text-yellow-500',
  orange: 'from-orange-500/20 to-orange-600/10 border-orange-500/30 text-orange-500',
  purple: 'from-purple-500/20 to-purple-600/10 border-purple-500/30 text-purple-500',
  pink:   'from-pink-500/20 to-pink-600/10 border-pink-500/30 text-pink-500',
  gray:   'from-gray-500/20 to-gray-600/10 border-gray-500/30 text-gray-500',
  cyan:   'from-cyan-500/20 to-cyan-600/10 border-cyan-500/30 text-cyan-500',
};

export function StatCard({ label, value, icon, color, subtitle, delay = 0 }: StatCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay }}
      className={clsx(
        'card p-5 bg-gradient-to-br border',
        COLOR_MAP[color].split(' ').slice(0, 3).join(' ')
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">{label}</p>
          <p className="text-3xl font-bold mt-1 text-gray-900 dark:text-white">
            {typeof value === 'number' ? value.toLocaleString() : value}
          </p>
          {subtitle && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{subtitle}</p>}
        </div>
        <div className={clsx('p-2.5 rounded-xl bg-white/50 dark:bg-white/5', COLOR_MAP[color].split(' ')[3])}>
          {icon}
        </div>
      </div>
    </motion.div>
  );
}
