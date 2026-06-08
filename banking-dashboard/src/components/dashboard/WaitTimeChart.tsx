"use client";

import { motion } from "framer-motion";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

interface DataRow {
  Concurrency: number;
  AverageWaitTime: number;
  MaxWaitTime: number;
  AbortRate: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    color: string;
    dataKey: string | number;
  }>;
  label?: string;
}

const CustomTooltip = ({ active, payload, label }: CustomTooltipProps) => {
  if (active && payload && payload.length) {
    return (
      <div className="glass-card border border-cyan-500/40 p-3 shadow-2xl">
        <p className="text-slate-300 text-xs font-semibold mb-2">
          Concurrency: <span className="text-cyan-400">{label}</span>
        </p>
        {payload.map((entry) => (
          <p key={entry.dataKey} className="text-xs" style={{ color: entry.color }}>
            {entry.name}:{" "}
            <span className="font-bold">{Number(entry.value).toFixed(4)}s</span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

const AVG_COLORS = ["#06b6d4", "#0ea5e9", "#3b82f6"];
const MAX_COLORS = ["#8b5cf6", "#a855f7", "#c084fc"];

export default function WaitTimeChart({ data }: { data: DataRow[] }) {
  const chartData = data.map((row) => ({
    concurrency: `C=${row.Concurrency}`,
    avgWait: row.AverageWaitTime,
    maxWait: row.MaxWaitTime,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.35 }}
      className="glass-card border border-cyan-500/20 p-6 shadow-[0_0_30px_rgba(6,182,212,0.1)]"
    >
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-white font-semibold text-lg">Lock Wait Times</h3>
          <p className="text-slate-400 text-sm mt-0.5">Average and max wait duration per scenario</p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded bg-cyan-400" />
            <span className="text-slate-400">Avg Wait</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-3 rounded bg-violet-400" />
            <span className="text-slate-400">Max Wait</span>
          </div>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={chartData} barGap={4} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis
            dataKey="concurrency"
            tick={{ fill: "#64748b", fontSize: 12 }}
            axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => `${v}s`}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
          <Bar dataKey="avgWait" name="Avg Wait" radius={[6, 6, 0, 0]} maxBarSize={48}>
            {chartData.map((_, idx) => (
              <Cell key={`avg-${idx}`} fill={AVG_COLORS[idx % AVG_COLORS.length]} />
            ))}
          </Bar>
          <Bar dataKey="maxWait" name="Max Wait" radius={[6, 6, 0, 0]} maxBarSize={48}>
            {chartData.map((_, idx) => (
              <Cell key={`max-${idx}`} fill={MAX_COLORS[idx % MAX_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </motion.div>
  );
}
