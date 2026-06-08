"use client";

import { motion } from "framer-motion";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

interface DataRow {
  Concurrency: number;
  Throughput: number;
  AverageWaitTime: number;
  MaxWaitTime: number;
  AbortRate: number;
  Success: number;
  Failed: number;
}

interface ThroughputChartProps {
  data: DataRow[];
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
      <div className="glass-card border border-violet-500/40 p-3 shadow-2xl">
        <p className="text-slate-300 text-xs font-semibold mb-2">
          Concurrency: <span className="text-violet-400">{label}</span>
        </p>
        {payload.map((entry) => (
          <p key={entry.dataKey} className="text-xs" style={{ color: entry.color }}>
            {entry.name}: <span className="font-bold">{Number(entry.value).toFixed(2)}</span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

export default function ThroughputChart({ data }: ThroughputChartProps) {
  const chartData = data.map((row) => ({
    concurrency: row.Concurrency,
    throughput: row.Throughput,
    avgWait: row.AverageWaitTime,
    maxWait: row.MaxWaitTime,
  }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.2 }}
      className="glass-card border border-violet-500/20 p-6 shadow-[0_0_30px_rgba(139,92,246,0.1)]"
    >
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-white font-semibold text-lg">Throughput vs Concurrency</h3>
          <p className="text-slate-400 text-sm mt-0.5">Transactions per second across load levels</p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-0.5 bg-violet-400 rounded" />
            <span className="text-slate-400">Throughput</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="w-3 h-0.5 bg-cyan-400 rounded border-dashed" style={{ borderTop: '2px dashed' }} />
            <span className="text-slate-400">Avg Wait</span>
          </div>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
          <defs>
            <linearGradient id="throughputGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
          <XAxis
            dataKey="concurrency"
            tick={{ fill: "#64748b", fontSize: 12 }}
            axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
            tickLine={false}
            label={{ value: "Concurrency Level", position: "insideBottom", offset: -2, fill: "#475569", fontSize: 11 }}
          />
          <YAxis
            tick={{ fill: "#64748b", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            yAxisId="throughput"
            domain={["auto", "auto"]}
          />
          <YAxis
            yAxisId="wait"
            orientation="right"
            tick={{ fill: "#64748b", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
            domain={[0, "auto"]}
          />
          <Tooltip content={<CustomTooltip />} />
          <ReferenceLine yAxisId="throughput" y={40} stroke="rgba(139,92,246,0.3)" strokeDasharray="4 4" />
          <Line
            yAxisId="throughput"
            type="monotone"
            dataKey="throughput"
            stroke="url(#throughputGrad)"
            strokeWidth={3}
            dot={{ fill: "#8b5cf6", strokeWidth: 2, r: 6, stroke: "#1e1b4b" }}
            activeDot={{ r: 8, fill: "#a78bfa", stroke: "#8b5cf6", strokeWidth: 2 }}
            name="Throughput (tx/s)"
          />
          <Line
            yAxisId="wait"
            type="monotone"
            dataKey="avgWait"
            stroke="#06b6d4"
            strokeWidth={2}
            strokeDasharray="6 3"
            dot={{ fill: "#06b6d4", strokeWidth: 2, r: 5, stroke: "#0c4a6e" }}
            activeDot={{ r: 7, fill: "#22d3ee", stroke: "#06b6d4", strokeWidth: 2 }}
            name="Avg Wait (s)"
          />
        </LineChart>
      </ResponsiveContainer>
    </motion.div>
  );
}
