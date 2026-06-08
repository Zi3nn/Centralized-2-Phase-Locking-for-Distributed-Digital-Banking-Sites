"use client";

import { memo, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Activity, AlertTriangle } from "lucide-react";
import { BRANCH_IDS, useFault } from "@/context/FaultContext";

const BRANCHES = BRANCH_IDS;
const RADIUS = 190;

function branchPosition(index: number, total: number) {
  const angle = (index / total) * 2 * Math.PI - Math.PI / 2;
  return {
    x: Math.cos(angle) * RADIUS,
    y: Math.sin(angle) * RADIUS,
  };
}

interface Particle {
  id: string;
  from: number;
  toGlm: boolean;
  color: string;
  failed: boolean;
  kind: "request" | "release" | "fault" | "ambient";
}

const PARTICLE_COLORS = [
  "#8b5cf6", "#06b6d4", "#10b981", "#f59e0b", "#f43f5e",
  "#a78bfa", "#22d3ee", "#34d399", "#fbbf24", "#fb7185",
];

const OFFLINE_COLOR = "#ef4444";

const NetworkTopology = memo(function NetworkTopology() {
  const { branchStatus, toggleBranch, glmAlert, faultParticles, consumeParticle, liveMode } = useFault();
  const [particles, setParticles] = useState<Particle[]>([]);
  const [activeNodes, setActiveNodes] = useState<Set<number>>(new Set());
  const [lockCount, setLockCount] = useState(0);
  const [hoveredBranch, setHoveredBranch] = useState<string | null>(null);
  const animFrame = useRef<ReturnType<typeof setTimeout> | null>(null);
  const processedFaultIds = useRef<Set<number>>(new Set());
  const particleIdRef = useRef(0);
  const nextParticleId = () => {
    particleIdRef.current += 1;
    return `particle-${particleIdRef.current}`;
  };

  const onlineIndices = BRANCHES.map((b, i) => (branchStatus[b] === "up" ? i : -1)).filter((i) => i >= 0);

  useEffect(() => {
    if (liveMode) {
      if (animFrame.current) clearTimeout(animFrame.current);
      return;
    }

    const spawn = () => {
      if (onlineIndices.length === 0) {
        animFrame.current = setTimeout(spawn, 1000);
        return;
      }

      const branchIdx = onlineIndices[Math.floor(Math.random() * onlineIndices.length)];
      const color = PARTICLE_COLORS[branchIdx];

      setParticles((prev) => [
        ...prev.slice(-30),
        { id: nextParticleId(), from: branchIdx, toGlm: true, color, failed: false, kind: "ambient" },
      ]);
      setActiveNodes((prev) => new Set(prev).add(branchIdx));
      setLockCount((c) => c + 1);

      setTimeout(() => {
        setParticles((prev) => [
          ...prev.slice(-30),
          { id: nextParticleId(), from: branchIdx, toGlm: false, color, failed: false, kind: "ambient" },
        ]);
        setActiveNodes((prev) => {
          const next = new Set(prev);
          next.delete(branchIdx);
          return next;
        });
      }, 600);

      animFrame.current = setTimeout(spawn, 400 + Math.random() * 800);
    };

    animFrame.current = setTimeout(spawn, 500);
    return () => {
      if (animFrame.current) clearTimeout(animFrame.current);
    };
  }, [onlineIndices.length, liveMode]);

  useEffect(() => {
    for (const fp of faultParticles) {
      if (processedFaultIds.current.has(fp.id)) continue;
      processedFaultIds.current.add(fp.id);

      const color = fp.failed ? OFFLINE_COLOR : PARTICLE_COLORS[fp.branchIdx];
      setParticles((prev) => [
        ...prev.slice(-30),
        { id: nextParticleId(), from: fp.branchIdx, toGlm: fp.toGlm, color, failed: fp.failed, kind: fp.kind },
      ]);

      if (fp.kind === "request" || fp.kind === "fault") {
        setLockCount((c) => c + 1);
      }

      if (fp.toGlm) {
        setActiveNodes((prev) => new Set(prev).add(fp.branchIdx));
      }

      setTimeout(() => {
        if (fp.toGlm) {
          setActiveNodes((prev) => {
            const next = new Set(prev);
            next.delete(fp.branchIdx);
            return next;
          });
        }
        consumeParticle(fp.id);
      }, 700);
    }
  }, [faultParticles, consumeParticle]);

  const SVG_SIZE = 500;
  const CENTER = SVG_SIZE / 2;
  const offlineCount = BRANCHES.filter((b) => branchStatus[b] === "down").length;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.7, delay: 0.1 }}
      className="glass-card border border-violet-500/20 p-6 shadow-[0_0_40px_rgba(139,92,246,0.15)] flex flex-col"
    >
      <div className="flex items-center justify-between mb-4 shrink-0">
        <div>
          <h3 className="text-white font-semibold text-lg">Network Topology</h3>
          <p className="text-slate-400 text-sm mt-0.5">
            Click chi nhánh để giả lập sập (Fault Injection)
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          {offlineCount > 0 && (
            <span className="text-rose-400 font-medium flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              {offlineCount} offline
            </span>
          )}
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-emerald-400 pulse-neon" />
            <span className="text-emerald-400 font-medium">{lockCount} locks processed</span>
          </div>
        </div>
      </div>

      {hoveredBranch && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-slate-800/60 border border-slate-700/50 text-xs text-slate-300">
          Chi nhánh <strong className="text-white">{hoveredBranch}</strong>:{" "}
          {branchStatus[hoveredBranch] === "down" ? (
            <span className="text-rose-400">OFFLINE — Click để khôi phục</span>
          ) : (
            <span className="text-emerald-400">ONLINE — Click để sập chi nhánh</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-center overflow-hidden">
        <svg
          width={SVG_SIZE}
          height={SVG_SIZE}
          viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
          className="max-w-full"
          style={{ maxHeight: 460 }}
        >
          <defs>
            <radialGradient id="glmGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#4c1d95" stopOpacity="0.1" />
            </radialGradient>
            <radialGradient id="glmCore" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#6d28d9" />
            </radialGradient>
            <radialGradient id="branchGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#164e63" />
              <stop offset="100%" stopColor="#0c1f2b" />
            </radialGradient>
            <radialGradient id="branchOfflineGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#7f1d1d" />
              <stop offset="100%" stopColor="#450a0a" />
            </radialGradient>
            <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glmGlow" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur stdDeviation="8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <circle
            cx={CENTER} cy={CENTER} r={RADIUS}
            fill="none"
            stroke="rgba(139,92,246,0.12)"
            strokeWidth={1}
            strokeDasharray="6 6"
          />
          <circle
            cx={CENTER} cy={CENTER} r={RADIUS + 28}
            fill="none"
            stroke="rgba(6,182,212,0.06)"
            strokeWidth={1}
          />

          {BRANCHES.map((branch, i) => {
            const { x, y } = branchPosition(i, 10);
            const isOffline = branchStatus[branch] === "down";
            const isActive = activeNodes.has(i);
            const color = isOffline ? OFFLINE_COLOR : PARTICLE_COLORS[i];

            return (
              <line
                key={`line-${i}`}
                x1={CENTER + x}
                y1={CENTER + y}
                x2={CENTER}
                y2={CENTER}
                stroke={
                  isOffline
                    ? "rgba(239,68,68,0.15)"
                    : isActive
                      ? color
                      : "rgba(139,92,246,0.12)"
                }
                strokeWidth={isActive && !isOffline ? 1.5 : 0.8}
                strokeDasharray={isActive && !isOffline ? undefined : "4 6"}
                style={{ transition: "stroke 0.3s, stroke-width 0.3s" }}
              />
            );
          })}

          <AnimatePresence>
            {particles.map((p) => {
              const { x: bx, y: by } = branchPosition(p.from, 10);
              const startX = p.toGlm ? CENTER + bx : CENTER;
              const startY = p.toGlm ? CENTER + by : CENTER;
              const endX = p.toGlm ? CENTER : CENTER + bx;
              const endY = p.toGlm ? CENTER : CENTER + by;

              const isRelease = p.kind === "release";
              const radius = p.failed ? 5 : isRelease ? 3 : 4;

              return (
                <motion.circle
                  key={p.id}
                  r={radius}
                  fill={p.color}
                  filter={isRelease ? undefined : "url(#glow)"}
                  initial={{ cx: startX, cy: startY, opacity: isRelease ? 0.7 : 1, scale: 1 }}
                  animate={{
                    cx: endX,
                    cy: endY,
                    opacity: p.failed ? [1, 1, 0] : isRelease ? [0.7, 0.4, 0] : [1, 0.8, 0],
                    scale: p.failed ? [1, 1.6, 0.4] : isRelease ? [1, 1.1, 0.5] : [1, 1.4, 0.6],
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: p.failed ? 0.7 : isRelease ? 0.5 : 0.55, ease: "easeInOut" }}
                />
              );
            })}
          </AnimatePresence>

          {BRANCHES.map((branch, i) => {
            const { x, y } = branchPosition(i, 10);
            const isOffline = branchStatus[branch] === "down";
            const isActive = activeNodes.has(i) && !isOffline;
            const color = isOffline ? OFFLINE_COLOR : PARTICLE_COLORS[i];

            return (
              <g
                key={branch}
                transform={`translate(${CENTER + x}, ${CENTER + y})`}
                className="cursor-pointer"
                onClick={() => toggleBranch(branch)}
                onMouseEnter={() => setHoveredBranch(branch)}
                onMouseLeave={() => setHoveredBranch(null)}
                style={{ cursor: "pointer" }}
              >
                {isActive && (
                  <motion.circle
                    r={22}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.5}
                    initial={{ opacity: 0.8, scale: 1 }}
                    animate={{ opacity: 0, scale: 2 }}
                    transition={{ duration: 0.8, repeat: Infinity }}
                  />
                )}

                <circle
                  r={18}
                  fill={isOffline ? "url(#branchOfflineGrad)" : "url(#branchGrad)"}
                  stroke={isOffline ? OFFLINE_COLOR : isActive ? color : "rgba(6,182,212,0.3)"}
                  strokeWidth={isOffline ? 2.5 : isActive ? 2 : 1}
                  filter={isActive ? "url(#glow)" : undefined}
                  style={{ transition: "stroke 0.3s" }}
                />

                {isOffline && (
                  <text
                    textAnchor="middle"
                    dy={-24}
                    fontSize={12}
                    fill={OFFLINE_COLOR}
                  >
                    ⚠
                  </text>
                )}

                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={10}
                  fontFamily="monospace"
                  fontWeight="600"
                  fill={isOffline ? "#fca5a5" : isActive ? color : "#94a3b8"}
                  style={{ transition: "fill 0.3s", pointerEvents: "none" }}
                >
                  {branch}
                </text>
              </g>
            );
          })}

          <g transform={`translate(${CENTER}, ${CENTER})`}>
            <circle r={70} fill="url(#glmGrad)" />
            {glmAlert ? (
              <motion.circle
                r={44}
                fill="none"
                stroke="#ef4444"
                strokeWidth={2}
                animate={{ scale: [1, 1.4, 1], opacity: [0.8, 0.2, 0.8] }}
                transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut" }}
              />
            ) : (
              <>
                <motion.circle
                  r={44}
                  fill="none"
                  stroke="rgba(139,92,246,0.4)"
                  strokeWidth={1.5}
                  animate={{ scale: [1, 1.3, 1], opacity: [0.5, 0.1, 0.5] }}
                  transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
                />
                <motion.circle
                  r={36}
                  fill="none"
                  stroke="rgba(139,92,246,0.5)"
                  strokeWidth={1}
                  animate={{ scale: [1, 1.2, 1], opacity: [0.6, 0.2, 0.6] }}
                  transition={{ duration: 2, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
                />
              </>
            )}
            <circle
              r={28}
              fill={glmAlert ? "#7f1d1d" : "url(#glmCore)"}
              filter="url(#glmGlow)"
              style={{ transition: "fill 0.3s" }}
            />
            <text textAnchor="middle" dy="-6" fontSize={9} fontFamily="monospace" fontWeight="700" fill="#e9d5ff">
              GLM
            </text>
            <text textAnchor="middle" dy="7" fontSize={7} fontFamily="monospace" fill="#c4b5fd">
              :8765
            </text>
          </g>
        </svg>
      </div>

      <div className="grid grid-cols-5 gap-2 mt-4 shrink-0">
        {BRANCHES.map((b, i) => {
          const isOffline = branchStatus[b] === "down";
          const dotColor = isOffline ? OFFLINE_COLOR : PARTICLE_COLORS[i];
          return (
            <button
              key={b}
              type="button"
              onClick={() => toggleBranch(b)}
              className="flex items-center gap-1.5 text-xs hover:bg-slate-800/40 rounded px-1 py-0.5 transition-colors text-left"
              title={isOffline ? "Click để khôi phục" : "Click để sập chi nhánh"}
            >
              <div
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  background: dotColor,
                  boxShadow: activeNodes.has(i) && !isOffline ? `0 0 6px ${dotColor}` : "none",
                }}
              />
              <span
                className={
                  isOffline
                    ? "text-rose-400 font-medium"
                    : activeNodes.has(i)
                      ? "text-white font-medium"
                      : "text-slate-500"
                }
              >
                {b}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-4 mt-3 text-[10px] text-slate-500">
        <span className="flex items-center gap-1">
          <Activity className="w-3 h-3 text-emerald-500" /> Online
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-500" /> Offline (Fault)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" /> ABORT/TIMEOUT
        </span>
      </div>
    </motion.div>
  );
});

export default NetworkTopology;
