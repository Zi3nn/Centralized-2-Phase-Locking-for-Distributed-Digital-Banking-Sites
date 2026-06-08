"use client";



import {

  createContext,

  useCallback,

  useContext,

  useEffect,

  useRef,

  useState,

  ReactNode,

} from "react";



export const BRANCH_IDS = Array.from({ length: 10 }, (_, i) => `B${String(i + 1).padStart(2, "0")}`);



export type BranchState = "up" | "down";

export type ParticleKind = "request" | "release" | "fault";



export interface FaultParticle {

  id: number;

  branchIdx: number;

  failed: boolean;

  toGlm: boolean;

  kind: ParticleKind;

}



interface FaultContextType {

  branchStatus: Record<string, BranchState>;

  toggleBranch: (branchId: string) => Promise<void>;

  setBranchStatus: (branchId: string, status: BranchState) => Promise<void>;

  fetchStatus: () => Promise<void>;

  glmAlert: boolean;

  faultParticles: FaultParticle[];

  consumeParticle: (id: number) => void;

  accountBranches: Record<string, string>;

  loading: boolean;

  liveMode: boolean;

}



const defaultStatus = (): Record<string, BranchState> =>

  Object.fromEntries(BRANCH_IDS.map((id) => [id, "up"])) as Record<string, BranchState>;



const FaultContext = createContext<FaultContextType>({

  branchStatus: defaultStatus(),

  toggleBranch: async () => {},

  setBranchStatus: async () => {},

  fetchStatus: async () => {},

  glmAlert: false,

  faultParticles: [],

  consumeParticle: () => {},

  accountBranches: {},

  loading: true,

  liveMode: false,

});



let particleCounter = 0;



const TX_ID_RE = /(TX-[\w-]+)/;

const FROM_BRANCH_RE = /FROM_BRANCH\s+(B\d{2})/i;

const SITE_DOWN_RE = /SITE_DOWN\s+(B\d{2})/i;



function branchIdToIndex(branchId: string): number | null {

  const idx = BRANCH_IDS.indexOf(branchId);

  return idx >= 0 ? idx : null;

}



function resolveBranchFromAccount(

  line: string,

  accountBranches: Record<string, string>

): number | null {

  const accountMatch = line.match(/\b(?:READ|WRITE)\s+(A\d+)/i);

  if (!accountMatch) return null;

  const branchId = accountBranches[accountMatch[2]];

  return branchId ? branchIdToIndex(branchId) : null;

}



function resolveBranchFromCache(

  line: string,

  accountBranches: Record<string, string>,

  txBranchCache: Map<string, number>

): number | null {

  const txMatch = line.match(TX_ID_RE);

  const txId = txMatch?.[1];

  if (txId && txBranchCache.has(txId)) {

    return txBranchCache.get(txId)!;

  }

  return resolveBranchFromAccount(line, accountBranches);

}



interface LogParticleEvent {

  branchIdx: number;

  toGlm: boolean;

  failed: boolean;

  kind: ParticleKind;

}



interface ParseLogResult {

  particle: LogParticleEvent | null;

  glmAlert: boolean;

  cacheTx?: { txId: string; branchIdx: number };

}



function parseLogEvent(

  line: string,

  accountBranches: Record<string, string>,

  txBranchCache: Map<string, number>

): ParseLogResult {

  const upper = line.toUpperCase();

  const isGlmServer = upper.includes("GLM_SERVER");

  const txMatch = line.match(TX_ID_RE);

  const txId = txMatch?.[1];

  const fromBranchMatch = line.match(FROM_BRANCH_RE);



  const siteDownMatch = line.match(SITE_DOWN_RE);

  if (siteDownMatch) {

    const branchIdx = branchIdToIndex(siteDownMatch[1]);

    if (branchIdx === null) return { particle: null, glmAlert: false };

    return {

      particle: { branchIdx, toGlm: true, failed: true, kind: "fault" },

      glmAlert: false,

    };

  }



  if (upper.includes("TIMEOUT")) {

    return { particle: null, glmAlert: true };

  }



  if (upper.includes("ABORT")) {

    const branchIdx = fromBranchMatch

      ? branchIdToIndex(fromBranchMatch[1])

      : resolveBranchFromCache(line, accountBranches, txBranchCache);

    if (branchIdx === null) return { particle: null, glmAlert: false };

    return {

      particle: { branchIdx, toGlm: true, failed: true, kind: "fault" },

      glmAlert: false,

    };

  }



  if (upper.includes("BEGIN") && fromBranchMatch) {

    const branchIdx = branchIdToIndex(fromBranchMatch[1]);

    if (branchIdx === null) return { particle: null, glmAlert: false };

    return {

      particle: { branchIdx, toGlm: true, failed: false, kind: "request" },

      glmAlert: false,

      cacheTx: txId ? { txId, branchIdx } : undefined,

    };

  }



  if (!isGlmServer && upper.includes("REQUEST") && fromBranchMatch) {

    const branchIdx = branchIdToIndex(fromBranchMatch[1]);

    if (branchIdx === null) return { particle: null, glmAlert: false };

    return {

      particle: { branchIdx, toGlm: true, failed: false, kind: "request" },

      glmAlert: false,

      cacheTx: txId ? { txId, branchIdx } : undefined,

    };

  }



  if (isGlmServer && upper.includes("RELEASE")) {

    const branchIdx = resolveBranchFromCache(line, accountBranches, txBranchCache);

    if (branchIdx === null) return { particle: null, glmAlert: false };

    return {

      particle: { branchIdx, toGlm: false, failed: false, kind: "release" },

      glmAlert: false,

    };

  }



  return { particle: null, glmAlert: false };

}



export function FaultProvider({ children }: { children: ReactNode }) {

  const [branchStatus, setBranchStatusState] = useState<Record<string, BranchState>>(defaultStatus);

  const [glmAlert, setGlmAlert] = useState(false);

  const [faultParticles, setFaultParticles] = useState<FaultParticle[]>([]);

  const [accountBranches, setAccountBranches] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);

  const [liveMode, setLiveMode] = useState(false);

  const seenLogLines = useRef<Set<string>>(new Set());

  const glmAlertTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const liveModeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const txBranchCache = useRef<Map<string, number>>(new Map());

  const accountBranchesRef = useRef(accountBranches);



  useEffect(() => {

    accountBranchesRef.current = accountBranches;

  }, [accountBranches]);



  const pushParticle = useCallback((event: LogParticleEvent) => {

    const id = particleCounter++;

    setFaultParticles((prev) => [

      ...prev.slice(-30),

      { id, ...event },

    ]);

  }, []);



  const markLive = useCallback(() => {

    setLiveMode(true);

    if (liveModeTimer.current) clearTimeout(liveModeTimer.current);

    liveModeTimer.current = setTimeout(() => setLiveMode(false), 15000);

  }, []);



  const flashGlm = useCallback(() => {

    setGlmAlert(true);

    if (glmAlertTimer.current) clearTimeout(glmAlertTimer.current);

    glmAlertTimer.current = setTimeout(() => setGlmAlert(false), 3000);

  }, []);



  const fetchStatus = useCallback(async () => {

    try {

      const res = await fetch("/api/fault", { cache: "no-store" });

      const data = await res.json();

      if (data.branches) {

        setBranchStatusState(data.branches);

      }

    } catch {

      // keep current state

    } finally {

      setLoading(false);

    }

  }, []);



  const setBranchStatus = useCallback(async (branchId: string, status: BranchState) => {

    const res = await fetch("/api/fault", {

      method: "POST",

      headers: { "Content-Type": "application/json" },

      body: JSON.stringify({ branchId, status }),

    });

    const data = await res.json();

    if (data.branches) {

      setBranchStatusState(data.branches);

    }

  }, []);



  const toggleBranch = useCallback(

    async (branchId: string) => {

      const current = branchStatus[branchId] ?? "up";

      await setBranchStatus(branchId, current === "up" ? "down" : "up");

    },

    [branchStatus, setBranchStatus]

  );



  const consumeParticle = useCallback((id: number) => {

    setFaultParticles((prev) => prev.filter((p) => p.id !== id));

  }, []);



  useEffect(() => {

    fetchStatus();

    const interval = setInterval(fetchStatus, 2000);

    return () => clearInterval(interval);

  }, [fetchStatus]);



  useEffect(() => {

    fetch("/api/accounts")

      .then((r) => r.json())

      .then((data) => {

        if (data.accounts) setAccountBranches(data.accounts);

      })

      .catch(() => {});

  }, []);



  useEffect(() => {

    const pollLogs = async () => {

      try {

        const res = await fetch("/api/logs?limit=80", { cache: "no-store" });

        const data = await res.json();

        const lines: string[] = data.lines ?? [];

        let hadNewLines = false;



        for (const line of lines) {

          if (seenLogLines.current.has(line)) continue;

          seenLogLines.current.add(line);

          hadNewLines = true;



          const result = parseLogEvent(

            line,

            accountBranchesRef.current,

            txBranchCache.current

          );



          if (result.cacheTx) {

            txBranchCache.current.set(result.cacheTx.txId, result.cacheTx.branchIdx);

            if (txBranchCache.current.size > 200) {

              const entries = Array.from(txBranchCache.current.entries()).slice(-100);

              txBranchCache.current = new Map(entries);

            }

          }



          if (result.glmAlert) flashGlm();

          if (result.particle) pushParticle(result.particle);

        }



        if (hadNewLines) markLive();



        if (seenLogLines.current.size > 500) {

          const recent = Array.from(seenLogLines.current).slice(-200);

          seenLogLines.current = new Set(recent);

        }

      } catch {

        // ignore

      }

    };



    pollLogs();

    const interval = setInterval(pollLogs, 1500);

    return () => clearInterval(interval);

  }, [flashGlm, pushParticle, markLive]);



  return (

    <FaultContext.Provider

      value={{

        branchStatus,

        toggleBranch,

        setBranchStatus,

        fetchStatus,

        glmAlert,

        faultParticles,

        consumeParticle,

        accountBranches,

        loading,

        liveMode,

      }}

    >

      {children}

    </FaultContext.Provider>

  );

}



export function useFault() {

  return useContext(FaultContext);

}

