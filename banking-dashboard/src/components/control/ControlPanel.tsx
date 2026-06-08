"use client";

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play,
  Zap,
  ArrowRightLeft,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Settings,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Timer,
} from "lucide-react";
import { useFault } from "@/context/FaultContext";

interface SimResult {
  status: string;
  concurrency?: number;
  throughput?: number;
  avg_wait_time?: number;
  abort_rate?: number;
  message?: string;
}

const CONCURRENCY_LEVELS = [
  { level: 10,  color: "emerald", label: "Light Load" },
  { level: 50,  color: "amber",   label: "Medium Load" },
  { level: 100, color: "rose",    label: "Heavy Load" },
];

const BUTTON_COLOR: Record<string, string> = {
  emerald: "border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400 hover:shadow-[0_0_20px_rgba(16,185,129,0.3)]",
  amber:   "border-amber-500/40   text-amber-400   hover:bg-amber-500/20   hover:border-amber-400   hover:shadow-[0_0_20px_rgba(245,158,11,0.3)]",
  rose:    "border-rose-500/40    text-rose-400    hover:bg-rose-500/20    hover:border-rose-400    hover:shadow-[0_0_20px_rgba(244,63,94,0.3)]",
};

interface ControlPanelProps {
  onSimulationComplete?: () => void;
}

export default function ControlPanel({ onSimulationComplete }: ControlPanelProps) {
  const { branchStatus, accountBranches } = useFault();
  const [runningLevel, setRunningLevel] = useState<number | null>(null);
  const [result, setResult] = useState<SimResult | null>(null);
  const [showCustom, setShowCustom] = useState(false);
  const [customForm, setCustomForm] = useState({
    txType: "transfer",
    fromAccount: "A0001",
    toAccount: "A0002",
    amount: "50000",
    accountId: "A0001",
    delta: "10000",
  });
  const [customRunning, setCustomRunning] = useState(false);
  const [timeoutDemoRunning, setTimeoutDemoRunning] = useState(false);

  const offlineBranches = useMemo(
    () => Object.entries(branchStatus).filter(([, s]) => s === "down").map(([id]) => id),
    [branchStatus]
  );

  const affectedOfflineBranches = useMemo(() => {
    const branches = new Set<string>();
    if (customForm.txType === "transfer") {
      const fromBranch = accountBranches[customForm.fromAccount];
      const toBranch = accountBranches[customForm.toAccount];
      if (fromBranch && branchStatus[fromBranch] === "down") branches.add(fromBranch);
      if (toBranch && branchStatus[toBranch] === "down") branches.add(toBranch);
    } else {
      const branch = accountBranches[customForm.accountId];
      if (branch && branchStatus[branch] === "down") branches.add(branch);
    }
    return Array.from(branches);
  }, [customForm, accountBranches, branchStatus]);

  const runSim = async (concurrency: number) => {
    setRunningLevel(concurrency);
    setResult(null);
    try {
      const res = await fetch("/api/run-simulation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ concurrency }),
      });
      const data = await res.json();
      setResult(data);
      if (data.status === "success" && onSimulationComplete) {
        onSimulationComplete();
      }
    } catch {
      setResult({ status: "error", message: "Connection failed" });
    } finally {
      setRunningLevel(null);
    }
  };

  const runCustom = async () => {
    setCustomRunning(true);
    setResult(null);
    try {
      const res = await fetch("/api/run-simulation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "custom", ...customForm }),
      });
      const data = await res.json();
      setResult(data);
      if (data.status === "success" && onSimulationComplete) {
        onSimulationComplete();
      }
    } catch {
      setResult({ status: "error", message: "Connection failed" });
    } finally {
      setCustomRunning(false);
    }
  };

  const runTimeoutDemo = async () => {
    setTimeoutDemoRunning(true);
    setResult(null);
    try {
      const res = await fetch("/api/fault/timeout-demo", { method: "POST" });
      const data = await res.json();
      setResult(data);
      if (data.status === "success" && onSimulationComplete) {
        onSimulationComplete();
      }
    } catch {
      setResult({ status: "error", message: "Không thể chạy demo Lock Timeout" });
    } finally {
      setTimeoutDemoRunning(false);
    }
  };

  const isRunning = runningLevel !== null || customRunning || timeoutDemoRunning;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.3 }}
      className="glass-card border border-violet-500/20 p-6 shadow-[0_0_30px_rgba(139,92,246,0.1)] space-y-6"
    >
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-xl bg-violet-500/10 border border-violet-500/30">
          <Settings className="w-5 h-5 text-violet-400" />
        </div>
        <div>
          <h3 className="text-white font-semibold text-lg">Control Panel</h3>
          <p className="text-slate-400 text-sm">Chạy mô phỏng & giao dịch tùy chỉnh</p>
        </div>
      </div>

      {offlineBranches.length > 0 && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Chi nhánh đang OFFLINE: {offlineBranches.join(", ")}</p>
            <p className="text-rose-400/80 mt-1">
              Giao dịch qua chi nhánh sập sẽ ABORT và giải phóng khóa tự động.
            </p>
          </div>
        </div>
      )}

      {/* Benchmark buttons */}
      <div>
        <p className="text-slate-500 text-xs uppercase tracking-wider mb-3">
          Run Benchmark Scenario
        </p>
        <div className="grid grid-cols-3 gap-3">
          {CONCURRENCY_LEVELS.map(({ level, color, label }) => (
            <motion.button
              key={level}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => runSim(level)}
              disabled={isRunning}
              className={`relative flex flex-col items-center gap-2 p-4 rounded-xl border bg-slate-900/50 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed ${BUTTON_COLOR[color]}`}
            >
              {runningLevel === level ? (
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                >
                  <RefreshCw className="w-5 h-5" />
                </motion.div>
              ) : (
                <Play className="w-5 h-5" />
              )}
              <div className="text-center">
                <div className="font-bold text-sm">C = {level}</div>
                <div className="text-xs opacity-70">{label}</div>
              </div>
              {runningLevel === level && (
                <motion.div
                  className="absolute inset-0 rounded-xl"
                  style={{ border: `1px solid currentColor` }}
                  animate={{ opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 1, repeat: Infinity }}
                />
              )}
            </motion.button>
          ))}
        </div>
      </div>

      {/* Custom transaction */}
      <div className="border border-slate-700/50 rounded-xl overflow-hidden">
        <button
          onClick={() => setShowCustom((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 text-slate-300 hover:text-white hover:bg-slate-800/50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-cyan-400" />
            <span className="text-sm font-medium">Custom Transaction</span>
          </div>
          {showCustom ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>

        <AnimatePresence>
          {showCustom && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="overflow-hidden"
            >
              <div className="px-4 pb-4 space-y-4 border-t border-slate-700/50 pt-4">
                {/* Type selector */}
                <div>
                  <label className="text-slate-400 text-xs mb-2 block uppercase tracking-wider">
                    Transaction Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {["transfer", "update"].map((t) => (
                      <button
                        key={t}
                        onClick={() => setCustomForm((f) => ({ ...f, txType: t }))}
                        className={`py-2 rounded-lg border text-sm font-medium transition-all ${
                          customForm.txType === t
                            ? "bg-violet-500/20 border-violet-500/60 text-violet-300"
                            : "bg-slate-800/50 border-slate-700 text-slate-400 hover:border-slate-600"
                        }`}
                      >
                        {t.charAt(0).toUpperCase() + t.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                {customForm.txType === "transfer" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-400 text-xs mb-1.5 block">From Account</label>
                      <input
                        type="text"
                        value={customForm.fromAccount}
                        onChange={(e) => setCustomForm((f) => ({ ...f, fromAccount: e.target.value }))}
                        className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 transition-all"
                        placeholder="A0001"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 text-xs mb-1.5 block">To Account</label>
                      <input
                        type="text"
                        value={customForm.toAccount}
                        onChange={(e) => setCustomForm((f) => ({ ...f, toAccount: e.target.value }))}
                        className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 transition-all"
                        placeholder="A0002"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="text-slate-400 text-xs mb-1.5 block">Amount (VND)</label>
                      <input
                        type="number"
                        value={customForm.amount}
                        onChange={(e) => setCustomForm((f) => ({ ...f, amount: e.target.value }))}
                        className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 transition-all"
                        placeholder="50000"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-slate-400 text-xs mb-1.5 block">Account ID</label>
                      <input
                        type="text"
                        value={customForm.accountId}
                        onChange={(e) => setCustomForm((f) => ({ ...f, accountId: e.target.value }))}
                        className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 transition-all"
                        placeholder="A0001"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 text-xs mb-1.5 block">Delta (VND)</label>
                      <input
                        type="number"
                        value={customForm.delta}
                        onChange={(e) => setCustomForm((f) => ({ ...f, delta: e.target.value }))}
                        className="w-full bg-slate-800/60 border border-slate-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-violet-500/60 focus:ring-1 focus:ring-violet-500/30 transition-all"
                        placeholder="10000"
                      />
                    </div>
                  </div>
                )}

                {affectedOfflineBranches.length > 0 && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <p>
                      Cảnh báo: tài khoản thuộc chi nhánh{" "}
                      <strong>{affectedOfflineBranches.join(", ")}</strong> đang sập.
                      Giao dịch sẽ kích hoạt <strong>ABORT + RELEASE</strong>.
                    </p>
                  </div>
                )}

                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={runCustom}
                  disabled={isRunning}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white font-medium text-sm shadow-lg hover:shadow-violet-500/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {customRunning ? (
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                    >
                      <RefreshCw className="w-4 h-4" />
                    </motion.div>
                  ) : (
                    <Zap className="w-4 h-4" />
                  )}
                  {customRunning ? "Submitting…" : "Submit Transaction"}
                </motion.button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Fault tolerance demos */}
      <div>
        <p className="text-slate-500 text-xs uppercase tracking-wider mb-3">
          Fault Tolerance Demo
        </p>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          onClick={runTimeoutDemo}
          disabled={isRunning}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 font-medium text-sm hover:bg-rose-500/20 hover:border-rose-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {timeoutDemoRunning ? (
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
            >
              <RefreshCw className="w-4 h-4" />
            </motion.div>
          ) : (
            <Timer className="w-4 h-4" />
          )}
          {timeoutDemoRunning ? "Đang chạy…" : "Demo Lock Timeout"}
        </motion.button>
        <p className="text-slate-600 text-[10px] mt-2 leading-relaxed">
          Kịch bản contention: TIMEOUT → ABORT → RELEASE. Xem log và GLM nhấp nháy đỏ trên Topology.
        </p>
      </div>

      {/* Result toast */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className={`p-4 rounded-xl border text-sm ${
              result.status === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <div className="flex items-center gap-2 font-medium mb-2">
              {result.status === "success" ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <AlertCircle className="w-4 h-4" />
              )}
              {result.status === "success" ? "Simulation Complete" : "Error"}
            </div>
            {result.throughput !== undefined && (
              <div className="text-xs space-y-1 text-slate-300">
                <p>Throughput: <strong>{result.throughput.toFixed(2)} tx/s</strong></p>
                <p>Avg Wait: <strong>{result.avg_wait_time?.toFixed(4)}s</strong></p>
                <p>Abort Rate: <strong>{((result.abort_rate ?? 0) * 100).toFixed(1)}%</strong></p>
              </div>
            )}
            {result.message && <p className="text-xs">{result.message}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
