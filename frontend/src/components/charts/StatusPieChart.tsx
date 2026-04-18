import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import type { ListStats } from '../../types';

const COLORS = ['#10b981', '#ef4444', '#f59e0b', '#f97316', '#eab308', '#ec4899'];
const LABELS = ['Valid', 'Invalid', 'Catch-all', 'Disposable', 'Risky', 'Bounced'];
const KEYS: (keyof ListStats)[] = ['valid', 'invalid', 'catchAll', 'disposable', 'risky', 'bounced'];

interface Props { stats: ListStats }

export function StatusPieChart({ stats }: Props) {
  const data = KEYS.map((k, i) => ({ name: LABELS[i], value: stats[k] || 0, color: COLORS[i] }))
    .filter(d => d.value > 0);

  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-gray-400 text-sm">
        No data yet
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={50} outerRadius={80}
             paddingAngle={3} dataKey="value">
          {data.map((entry, idx) => (
            <Cell key={idx} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', color: '#f1f5f9' }}
          formatter={(value: number) => [value.toLocaleString(), '']}
        />
        <Legend
          formatter={(v) => <span style={{ color: '#94a3b8', fontSize: '12px' }}>{v}</span>}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
