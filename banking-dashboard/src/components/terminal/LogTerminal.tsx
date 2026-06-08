"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Terminal, RefreshCw, Trash2, Pause, Play } from "lucide-react";

interface LogLine {
  id: number;
  raw: string;
  timestamp: string;
  content: string;
  type: "granted" | "waiting" | "timeout" | "abort" | "begin" | "commit" | "request" | "release" | "scenario" | "server" | "info";
}

function classifyLine(raw: string): LogLine["type"] {
  const u = raw.toUpperCase();
  if (u.includes("GRANTED")) return "granted";
  if (u.includes("WAITING")) return "waiting";
  if (u.includes("TIMEOUT")) return "timeout";
  if (u.includes("ABORT") || u.includes("SITE_DOWN")) return "abort";
  if (u.includes("BEGIN")) return "begin";
  if (u.includes("COMMIT")) return "commit";
  if (u.includes("REQUEST")) return "request";
  if (u.includes("RELEASE")) return "release";
  if (u.includes("SCENARIO") || u.includes("START") || u.includes("END")) return "scenario";
  if (u.includes("GLM_SERVER") && (u.includes("START") || u.includes("STOP"))) return "server";
  return "info";
}

const TYPE_STYLES: Record<LogLine["type"], string> = {
  granted:  "text-emerald-400",
  waiting:  "text-amber-400",
  timeout:  "text-rose-400",
  abort:    "text-rose-500",
  begin:    "text-cyan-400",
  commit:   "text-emerald-300",
  request:  "text-amber-300",
  release:  "text-slate-400",
  scenario: "text-violet-300 font-semibold",
  server:   "text-blue-400",
  info:     "text-slate-400",
};

const TYPE_PREFIX: Record<LogLine["type"], string> = {
  granted:  "✓ GRANTED",
  waiting:  "⏳ WAITING",
  timeout:  "✗ TIMEOUT",
  abort:    "✗ ABORT",
  begin:    "▶ BEGIN",
  commit:   "● COMMIT",
  request:  "→ REQUEST",
  release:  "← RELEASE",
  scenario: "═══ SCENARIO",
  server:   "⚡ SERVER",
  info:     "  INFO",
};

function parseLine(raw: string, index: number): LogLine {
  const match = raw.match(/^\[([^\]]+)\]\s*(.*)/);
  const timestamp = match ? match[1] : "";
  const content = match ? match[2] : raw;
  const type = classifyLine(raw);
  return { id: index, raw, timestamp, content, type };
}

interface LogTerminalProps {
  refreshTrigger?: number;
}

export default function LogTerminal({ refreshTrigger }: LogTerminalProps) {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const fetchLogs = useCallback(async () => {
    if (pausedRef.current) return;
    setLoading(true);
    try {
      const res = await fetch("/api/logs?limit=120");
      const data = await res.json();
      if (Array.isArray(data.lines)) {
        setLines(data.lines.map((l: string, index: number) => parseLine(l, index)));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
    const iv = setInterval(fetchLogs, 5000);
    return () => clearInterval(iv);
  }, [fetchLogs]);

  useEffect(() => {
    if (refreshTrigger !== undefined) {
      fetchLogs();
    }
  }, [refreshTrigger, fetchLogs]);

  // Auto-scroll inside the container only — never scrolls the page
  useEffect(() => {
    if (!paused && containerRef.current) {
      const el = containerRef.current;
      // Only auto-scroll if user is already near the bottom (within 80px)
      const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
      if (isNearBottom) {
        // Use requestAnimationFrame so it doesn't block clicks
        requestAnimationFrame(() => {
          el.scrollTop = el.scrollHeight;
        });
      }
    }
  }, [lines, paused]);

  const clear = () => setLines([]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.5 }}
      className="glass-card border border-slate-700/60 flex flex-col"
      style={{ height: 380 }}
    >
      {/* Terminal Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/60 shrink-0">
        <div className="flex items-center gap-3">
          {/* Traffic lights */}
          <div className="flex gap-1.5">
            <div className="w-3 h-3 rounded-full bg-rose-500" />
            <div className="w-3 h-3 rounded-full bg-amber-400" />
            <div className="w-3 h-3 rounded-full bg-emerald-400" />
          </div>
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-400" />
            <span className="text-slate-300 text-sm font-mono font-medium">
              simulation.log
            </span>
            {loading && (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
              >
                <RefreshCw className="w-3 h-3 text-slate-500" />
              </motion.div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* Legend */}
          <div className="hidden md:flex items-center gap-3 text-xs mr-3">
            <span className="text-emerald-400">● GRANTED</span>
            <span className="text-amber-400">● WAITING</span>
            <span className="text-rose-400">● ABORT</span>
            <span className="text-cyan-400">● BEGIN</span>
            <span className="text-violet-300">● SCENARIO</span>
          </div>
          <button
            onClick={() => setPaused((p) => !p)}
            className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-white hover:border-slate-500 transition-all"
            title={paused ? "Resume" : "Pause"}
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={fetchLogs}
            className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-emerald-400 hover:border-emerald-500/50 transition-all"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={clear}
            className="p-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-400 hover:text-rose-400 hover:border-rose-500/50 transition-all"
            title="Clear"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Log body */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-0.5 bg-black/40"
        style={{ scrollbarWidth: "thin" }}
      >
        <AnimatePresence initial={false}>
          {lines.length === 0 ? (
            <div className="flex items-center justify-center h-full text-slate-600 text-sm">
              No log data — run a simulation to see output
            </div>
          ) : (
            lines.map((line, index) => (
              <motion.div
                key={`${index}-${line.raw}`}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.15 }}
                className="flex gap-3 leading-relaxed group hover:bg-white/[0.02] px-1 rounded"
              >
                <span className="text-slate-700 shrink-0 select-none hidden sm:block">
                  {line.timestamp.split(" ")[1]}
                </span>
                <span
                  className={`shrink-0 w-24 hidden md:block ${TYPE_STYLES[line.type]}`}
                >
                  {/* colored type tag */}
                </span>
                <span className={`break-all ${TYPE_STYLES[line.type]}`}>
                  {line.content}
                </span>
              </motion.div>
            ))
          )}
        </AnimatePresence>
        <div ref={bottomRef} />
      </div>

      {/* Status bar */}
      <div className="flex items-center justify-between px-4 py-2 border-t border-slate-700/60 text-xs text-slate-600 shrink-0 bg-black/20">
        <span className="font-mono">{lines.length} lines</span>
        {paused && (
          <span className="text-amber-400 font-medium animate-pulse">⏸ PAUSED</span>
        )}
        <span className="font-mono">UTF-8 · auto-scroll {paused ? "off" : "on"}</span>
      </div>
    </motion.div>
  );
}
