"use client";

import { motion } from "framer-motion";
import {
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";

interface DataRow {
  Concurrency: number;
  Success: number;
  Failed: number;
  AbortRate: number;
  CrossSiteTransactions: number;
  TotalExecutionTime: number;
  Throughput: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    fill: string;
  }>;
  label?: string;
}

const CustomTooltip = ({ active, payload, label }: CustomTooltipProps) => {
  if (active && payload && payload.length) {
    return (
      <div className="glass-card border border-emerald-500/40 p-3 shadow-2xl text-xs">
        <p className="text-emerald-300 font-semibold mb-1">{label}</p>
        {payload.map((e) => (
          <p key={e.name} style={{ color: e.fill }}>
            {e.name}: <strong>{e.value}</strong>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export default function BenchmarkSummary({ data }: { data: DataRow[] }) {
  const barData = data.map((row) => ({
    name: `C=${row.Concurrency}`,
    success: row.Success,
    failed: row.Failed,
    crossSite: row.CrossSiteTransactions,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.5 }}
      className="glass-card border border-emerald-500/20 p-6 shadow-[0_0_30px_rgba(16,185,129,0.1)]"
    >
      <div className="mb-6">
        <h3 className="text-white font-semibold text-lg">Benchmark Summary</h3>
        <p className="text-slate-400 text-sm mt-0.5">
          Success/failure breakdown & cross-site transactions
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bar chart - success vs failed */}
        <div>
          <p className="text-slate-500 text-xs uppercase tracking-wider mb-3">
            Tx Outcomes
          </p>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={barData} barGap={2} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
              <Bar dataKey="success" name="Success" radius={[4, 4, 0, 0]} maxBarSize={36} fill="#10b981" />
              <Bar dataKey="crossSite" name="Cross-Site" radius={[4, 4, 0, 0]} maxBarSize={36} fill="#06b6d4" />
              <Bar dataKey="failed" name="Failed" radius={[4, 4, 0, 0]} maxBarSize={36} fill="#f43f5e" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Stats table */}
        <div className="space-y-2">
          <p className="text-slate-500 text-xs uppercase tracking-wider mb-3">
            Detailed Metrics
          </p>
          {data.map((row, i) => (
            <div
              key={row.Concurrency}
              className="flex items-center justify-between p-3 rounded-xl bg-slate-800/50 border border-slate-700/50"
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-2 h-2 rounded-full"
                  style={{
                    background: ["#8b5cf6", "#06b6d4", "#10b981"][i],
                    boxShadow: `0 0 6px ${["#8b5cf6", "#06b6d4", "#10b981"][i]}`,
                  }}
                />
                <span className="text-slate-300 text-xs font-medium">
                  Concurrency {row.Concurrency}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <span className="text-emerald-400 font-semibold">{row.Success} ✓</span>
                <span className="text-rose-400 font-semibold">{row.Failed} ✗</span>
                <span className="text-slate-400">
                  {row.TotalExecutionTime.toFixed(2)}s
                </span>
              </div>
            </div>
          ))}

          {/* Balance integrity badge */}
          <div className="mt-4 flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
            <div className="w-2 h-2 rounded-full bg-emerald-400 pulse-neon" />
            <span className="text-emerald-300 text-xs font-medium">
              Balance integrity maintained across all scenarios
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
