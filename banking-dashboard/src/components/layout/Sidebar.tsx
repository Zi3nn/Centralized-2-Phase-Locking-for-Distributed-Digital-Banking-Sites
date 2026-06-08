"use client";

import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Network,
  Terminal,
  Settings,
  Database,
  Shield,
  Activity,
  ChevronRight,
} from "lucide-react";
import { useNavigation, PageId } from "@/context/NavigationContext";
import { BRANCH_IDS, useFault } from "@/context/FaultContext";

const NAV_ITEMS: { id: PageId; label: string; icon: React.ElementType }[] = [
  { id: "dashboard", label: "Dashboard",  icon: LayoutDashboard },
  { id: "topology",  label: "Topology",   icon: Network         },
  { id: "terminal",  label: "Logs",       icon: Terminal        },
  { id: "control",   label: "Control",    icon: Settings        },
];

const BRANCH_COLORS = [
  "#8b5cf6","#06b6d4","#10b981","#f59e0b","#f43f5e",
  "#a78bfa","#22d3ee","#34d399","#fbbf24","#fb7185",
];

export default function Sidebar() {
  const { activePage, setActivePage } = useNavigation();
  const { branchStatus } = useFault();

  return (
    <aside className="hidden lg:flex flex-col w-64 shrink-0 bg-[#070e1a] border-r border-slate-800/80 min-h-screen">
      {/* Logo */}
      <div className="flex items-center gap-3 px-5 py-6 border-b border-slate-800/80">
        <div className="relative">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-cyan-600 flex items-center justify-center">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#070e1a] pulse-neon" />
        </div>
        <div>
          <p className="text-white font-bold text-sm leading-none">C2PL Banking</p>
          <p className="text-slate-500 text-xs mt-1">Distributed Simulator</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-1">
        <p className="text-slate-600 text-[10px] uppercase tracking-widest px-3 mb-3">
          Navigation
        </p>
        {NAV_ITEMS.map((item) => {
          const isActive = activePage === item.id;
          return (
            <motion.button
              key={item.id}
              whileHover={{ x: 2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setActivePage(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer group transition-all text-left ${
                isActive
                  ? "bg-violet-500/15 border border-violet-500/30 text-violet-300"
                  : "text-slate-500 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent"
              }`}
            >
              <div className="flex items-center gap-3">
                <item.icon className="w-4 h-4" />
                <span className="text-sm font-medium">{item.label}</span>
              </div>
              {isActive && <ChevronRight className="w-3.5 h-3.5 opacity-60" />}
            </motion.button>
          );
        })}

        {/* Branch list */}
        <div className="mt-6">
          <p className="text-slate-600 text-[10px] uppercase tracking-widest px-3 mb-3">
            Branch Databases
          </p>
          <div className="space-y-1">
            {BRANCH_IDS.map((branchId, i) => {
              const isDown = branchStatus[branchId] === "down";
              return (
                <motion.button
                  key={branchId}
                  whileHover={{ x: 2 }}
                  onClick={() => setActivePage("topology")}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer hover:bg-slate-800/40 transition-all group text-left"
                >
                  <div
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: isDown ? "#ef4444" : BRANCH_COLORS[i],
                      boxShadow: isDown ? "0 0 6px #ef4444" : `0 0 6px ${BRANCH_COLORS[i]}`,
                    }}
                  />
                  <span
                    className={`text-xs group-hover:text-slate-200 transition-colors font-mono ${
                      isDown ? "text-rose-400" : "text-slate-400"
                    }`}
                  >
                    {branchId}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    {isDown ? (
                      <span className="text-[10px] text-rose-400 font-medium">OFF</span>
                    ) : (
                      <Activity className="w-3 h-3 text-slate-700 group-hover:text-emerald-500 transition-colors" />
                    )}
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Footer */}
      <div className="px-4 py-4 border-t border-slate-800/80">
        <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-800/60 border border-slate-700/50">
          <Database className="w-4 h-4 text-violet-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-slate-300 text-xs font-medium truncate">GLM Server</p>
            <p className="text-emerald-400 text-xs">● Online :8765</p>
          </div>
        </div>
      </div>
    </aside>
  );
}
