"use client";

import { motion } from "framer-motion";
import { Bell, Search, Activity, Menu } from "lucide-react";

export default function Header() {
  return (
    <header className="h-16 shrink-0 border-b border-slate-800/80 bg-[#070e1a]/80 backdrop-blur-sm flex items-center justify-between px-4 md:px-6 relative z-10">
      {/* Left */}
      <div className="flex items-center gap-4">
        {/* Mobile hamburger */}
        <button className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-all">
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <h1 className="text-white font-bold text-lg leading-none gradient-text">
            Distributed C2PL Banking
          </h1>
          <p className="text-slate-500 text-xs mt-0.5">
            Real-time simulation dashboard
          </p>
        </div>
      </div>

      {/* Center – search bar */}
      <div className="hidden md:flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 rounded-xl px-3 py-2 w-64 focus-within:border-violet-500/60 focus-within:ring-1 focus-within:ring-violet-500/20 transition-all">
        <Search className="w-4 h-4 text-slate-500" />
        <input
          className="bg-transparent text-sm text-slate-300 placeholder:text-slate-600 outline-none w-full"
          placeholder="Search logs, accounts…"
        />
      </div>

      {/* Right */}
      <div className="flex items-center gap-3">
        {/* Live indicator */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30">
          <motion.div
            animate={{ scale: [1, 1.4, 1], opacity: [1, 0.5, 1] }}
            transition={{ duration: 1.5, repeat: Infinity }}
            className="w-2 h-2 rounded-full bg-emerald-400"
          />
          <span className="text-emerald-400 text-xs font-medium">Live</span>
        </div>

        {/* Activity */}
        <button className="p-2 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-400 hover:text-violet-400 hover:border-violet-500/50 transition-all">
          <Activity className="w-4 h-4" />
        </button>

        {/* Notifications */}
        <button className="relative p-2 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-400 hover:text-amber-400 hover:border-amber-500/50 transition-all">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400" />
        </button>

        {/* Avatar */}
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-600 to-cyan-600 flex items-center justify-center text-white text-xs font-bold">
          DB
        </div>
      </div>
    </header>
  );
}
