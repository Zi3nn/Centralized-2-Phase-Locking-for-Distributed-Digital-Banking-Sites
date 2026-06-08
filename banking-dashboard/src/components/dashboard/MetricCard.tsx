"use client";

import { motion } from "framer-motion";
import { LucideIcon } from "lucide-react";

interface MetricCardProps {
  title: string;
  value: string | number;
  unit?: string;
  subtitle?: string;
  icon: LucideIcon;
  color: "purple" | "cyan" | "emerald" | "amber" | "rose";
  trend?: "up" | "down" | "neutral";
  delay?: number;
}

const colorMap = {
  purple: {
    icon: "text-violet-400",
    bg: "bg-violet-500/10",
    border: "border-violet-500/30",
    glow: "shadow-[0_0_20px_rgba(139,92,246,0.25)]",
    bar: "bg-gradient-to-r from-violet-600 to-violet-400",
    badge: "bg-violet-500/20 text-violet-300",
  },
  cyan: {
    icon: "text-cyan-400",
    bg: "bg-cyan-500/10",
    border: "border-cyan-500/30",
    glow: "shadow-[0_0_20px_rgba(6,182,212,0.25)]",
    bar: "bg-gradient-to-r from-cyan-600 to-cyan-400",
    badge: "bg-cyan-500/20 text-cyan-300",
  },
  emerald: {
    icon: "text-emerald-400",
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/30",
    glow: "shadow-[0_0_20px_rgba(16,185,129,0.25)]",
    bar: "bg-gradient-to-r from-emerald-600 to-emerald-400",
    badge: "bg-emerald-500/20 text-emerald-300",
  },
  amber: {
    icon: "text-amber-400",
    bg: "bg-amber-500/10",
    border: "border-amber-500/30",
    glow: "shadow-[0_0_20px_rgba(245,158,11,0.25)]",
    bar: "bg-gradient-to-r from-amber-600 to-amber-400",
    badge: "bg-amber-500/20 text-amber-300",
  },
  rose: {
    icon: "text-rose-400",
    bg: "bg-rose-500/10",
    border: "border-rose-500/30",
    glow: "shadow-[0_0_20px_rgba(244,63,94,0.25)]",
    bar: "bg-gradient-to-r from-rose-600 to-rose-400",
    badge: "bg-rose-500/20 text-rose-300",
  },
};

export default function MetricCard({
  title,
  value,
  unit,
  subtitle,
  icon: Icon,
  color,
  delay = 0,
}: MetricCardProps) {
  const c = colorMap[color];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
      whileHover={{ y: -4, transition: { duration: 0.2 } }}
      className={`glass-card p-5 ${c.glow} border ${c.border} hover-lift cursor-default`}
    >
      <div className="flex items-start justify-between mb-4">
        <div className={`p-2.5 rounded-xl ${c.bg} border ${c.border}`}>
          <Icon className={`w-5 h-5 ${c.icon}`} />
        </div>
        <span className={`text-xs font-medium px-2 py-1 rounded-full ${c.badge}`}>
          LIVE
        </span>
      </div>

      <div className="space-y-1">
        <p className="text-slate-400 text-xs font-medium uppercase tracking-wider">
          {title}
        </p>
        <div className="flex items-baseline gap-1.5">
          <motion.span
            key={`${title}-${value}`}
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.3 }}
            className="text-3xl font-bold text-white"
          >
            {value}
          </motion.span>
          {unit && (
            <span className={`text-sm font-medium ${c.icon}`}>{unit}</span>
          )}
        </div>
        {subtitle && (
          <p className="text-slate-500 text-xs">{subtitle}</p>
        )}
      </div>

      {/* Animated accent bar */}
      <div className="mt-4 h-1 bg-slate-800 rounded-full overflow-hidden">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: "100%" }}
          transition={{ duration: 1.2, delay: delay + 0.3, ease: "easeOut" }}
          className={`h-full rounded-full ${c.bar}`}
        />
      </div>
    </motion.div>
  );
}
