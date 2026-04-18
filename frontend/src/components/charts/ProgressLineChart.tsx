import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

interface DataPoint {
  time: string;
  valid?: number;
  invalid?: number;
  processed?: number;
}

interface Props {
  data: DataPoint[];
}

export function ProgressLineChart({ data }: Props) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-gray-400 text-sm">
        Start verification to see progress
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 5, right: 5, bottom: 5, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
        <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
        <Tooltip
          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', color: '#f1f5f9' }}
        />
        <Legend formatter={(v) => <span style={{ color: '#94a3b8', fontSize: '12px' }}>{v}</span>} />
        <Line type="monotone" dataKey="valid" stroke="#10b981" strokeWidth={2} dot={false} name="Valid" />
        <Line type="monotone" dataKey="invalid" stroke="#ef4444" strokeWidth={2} dot={false} name="Invalid" />
        <Line type="monotone" dataKey="processed" stroke="#6366f1" strokeWidth={2} dot={false} name="Processed" />
      </LineChart>
    </ResponsiveContainer>
  );
}
