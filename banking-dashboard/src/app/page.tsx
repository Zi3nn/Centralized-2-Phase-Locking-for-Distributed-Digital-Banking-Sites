"use client";

import { useEffect, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Zap,
  Clock,
  TrendingUp,
  AlertTriangle,
  Database,
  Network,
  Activity,
  Server,
} from "lucide-react";

import { NavigationProvider, useNavigation } from "@/context/NavigationContext";
import { FaultProvider } from "@/context/FaultContext";
import Sidebar from "@/components/layout/Sidebar";
import Header from "@/components/layout/Header";
import MetricCard from "@/components/dashboard/MetricCard";
import ThroughputChart from "@/components/dashboard/ThroughputChart";
import WaitTimeChart from "@/components/dashboard/WaitTimeChart";
import BenchmarkSummary from "@/components/dashboard/BenchmarkSummary";
import NetworkTopology from "@/components/topology/NetworkTopology";
import ControlPanel from "@/components/control/ControlPanel";
import LogTerminal from "@/components/terminal/LogTerminal";

interface ResultRow {
  Concurrency: number;
  TotalTransactions: number;
  TotalExecutionTime: number;
  AverageWaitTime: number;
  MaxWaitTime: number;
  Throughput: number;
  Success: number;
  Failed: number;
  AbortRate: number;
  InitialTotalBalance: number;
  FinalTotalBalance: number;
  CrossSiteTransactions: number;
  AverageQueueWait: number;
}

const pageVariants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.3 } },
  exit:    { opacity: 0, y: -8, transition: { duration: 0.2 } },
};

// ── Inner content (has access to navigation context) ─────────────────────────
function DashboardContent() {
  const { activePage } = useNavigation();
  const [data, setData] = useState<ResultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const refreshData = useCallback(() => {
    fetch("/api/results")
      .then((r) => r.json())
      .then((rows) => { setData(rows); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => { refreshData(); }, [refreshData, refreshTrigger]);

  const handleSimulationComplete = () => {
    refreshData();
    setRefreshTrigger((prev) => prev + 1);
  };

  const latest = data[data.length - 1];
  const best   = data.reduce((a, b) => (a.Throughput > b.Throughput ? a : b), data[0] ?? ({} as ResultRow));
  const totalTx = data.reduce((s, r) => s + r.TotalTransactions, 0);
  const avgAbort = data.length
    ? (data.reduce((s, r) => s + r.AbortRate, 0) / data.length) * 100
    : 0;

  return (
    <main className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
      <AnimatePresence mode="wait">

        {/* ── DASHBOARD ─────────────────────────────────────────── */}
        {activePage === "dashboard" && (
          <motion.div key="dashboard" variants={pageVariants} initial="initial" animate="animate" exit="exit" className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold text-white">
                  System <span className="gradient-text">Overview</span>
                </h2>
                <p className="text-slate-400 text-sm mt-1">
                  Centralized 2-Phase Locking · 10 Branch Databases · SQLite
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Server className="w-3.5 h-3.5" />
                <span>GLM host=127.0.0.1:8765</span>
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 pulse-neon" />
              </div>
            </div>

            {/* KPI Cards */}
            {!loading && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard title="Best Throughput"     value={best?.Throughput?.toFixed(1) ?? "—"}    unit="tx/s" subtitle={`At concurrency ${best?.Concurrency ?? "—"}`}          icon={Zap}           color="purple" delay={0}   />
                <MetricCard title="Avg Wait Time"       value={latest?.AverageWaitTime?.toFixed(3) ?? "—"} unit="s" subtitle={`Max ${latest?.MaxWaitTime?.toFixed(3) ?? "—"}s at C=100`} icon={Clock}         color="amber"  delay={0.1} />
                <MetricCard title="Total Transactions"  value={totalTx || "—"}                         unit="tx"   subtitle="Across all 3 scenarios"                                  icon={TrendingUp}    color="cyan"   delay={0.2} />
                <MetricCard title="Abort Rate"          value={avgAbort.toFixed(1)}                    unit="%"    subtitle="0% — full consistency"                                   icon={AlertTriangle} color="emerald" delay={0.3} />
              </div>
            )}
            {loading && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="glass-card p-5 h-36 shimmer rounded-2xl border border-slate-700/40" />
                ))}
              </div>
            )}

            {/* Charts */}
            {!loading && data.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ThroughputChart data={data} />
                <WaitTimeChart data={data} />
              </div>
            )}

            {/* Topology + Control */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2"><NetworkTopology /></div>
              <div><ControlPanel onSimulationComplete={handleSimulationComplete} /></div>
            </div>

            {/* Benchmark summary */}
            {!loading && data.length > 0 && <BenchmarkSummary data={data} />}

            {/* Live Terminal */}
            <div>
              <div className="flex items-center gap-2 mb-4">
                <Activity className="w-4 h-4 text-emerald-400" />
                <h3 className="text-white font-semibold">Live Log Stream</h3>
                <span className="text-slate-500 text-sm">— simulation.log</span>
              </div>
              <LogTerminal refreshTrigger={refreshTrigger} />
            </div>

            {/* Info banner */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { icon: Database,  title: "10 Branch Sites",  desc: "B01–B10 SQLite databases with fragmented account data",           color: "text-cyan-400",   bg: "bg-cyan-500/10 border-cyan-500/20"   },
                { icon: Network,   title: "Centralized 2PL",  desc: "All lock requests routed through a single GLM HTTP server",       color: "text-violet-400", bg: "bg-violet-500/10 border-violet-500/20" },
                { icon: Activity,  title: "78% Hot Accounts", desc: "Hot-spot skewed workload mimicking real banking contention",       color: "text-amber-400",  bg: "bg-amber-500/10 border-amber-500/20"  },
              ].map(({ icon: Icon, title, desc, color, bg }) => (
                <div key={title} className={`glass-card border p-4 ${bg}`}>
                  <div className="flex items-center gap-3 mb-2">
                    <Icon className={`w-4 h-4 ${color}`} />
                    <span className="text-white text-sm font-semibold">{title}</span>
                  </div>
                  <p className="text-slate-400 text-xs leading-relaxed">{desc}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {/* ── TOPOLOGY ──────────────────────────────────────────── */}
        {activePage === "topology" && (
          <motion.div key="topology" variants={pageVariants} initial="initial" animate="animate" exit="exit" className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white">
                Network <span className="gradient-text">Topology</span>
              </h2>
              <p className="text-slate-400 text-sm mt-1">
                Click chi nhánh B01–B10 để giả lập sập — Fault Injection trực quan
              </p>
            </div>
            <NetworkTopology />
          </motion.div>
        )}

        {/* ── LOGS / TERMINAL ───────────────────────────────────── */}
        {activePage === "terminal" && (
          <motion.div key="terminal" variants={pageVariants} initial="initial" animate="animate" exit="exit" className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white">
                Live <span className="gradient-text">Logs</span>
              </h2>
              <p className="text-slate-400 text-sm mt-1">
                Real-time simulation output from simulation.log
              </p>
            </div>
            <LogTerminal refreshTrigger={refreshTrigger} />
          </motion.div>
        )}

        {/* ── CONTROL ───────────────────────────────────────────── */}
        {activePage === "control" && (
          <motion.div key="control" variants={pageVariants} initial="initial" animate="animate" exit="exit" className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-white">
                Simulation <span className="gradient-text">Control</span>
              </h2>
              <p className="text-slate-400 text-sm mt-1">
                Configure and launch distributed transaction benchmarks
              </p>
            </div>
            <div className="max-w-xl">
              <ControlPanel onSimulationComplete={handleSimulationComplete} />
            </div>
          </motion.div>
        )}

      </AnimatePresence>
    </main>
  );
}

// ── Root page (wraps everything in the provider) ──────────────────────────────
export default function DashboardPage() {
  return (
    <NavigationProvider>
      <FaultProvider>
        <div className="flex h-screen bg-[#030712] grid-bg overflow-hidden">
          <Sidebar />
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            <Header />
            <DashboardContent />
          </div>
        </div>
      </FaultProvider>
    </NavigationProvider>
  );
}
