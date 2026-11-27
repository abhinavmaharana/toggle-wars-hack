"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { addOrders, initialState, type SimState } from "@/lib/sim";

export const STEPS = ["Dark launch", "Allowlist", "Canary 5%", "Experiment", "Winner 95% + 5% holdout"] as const;
export const STEP_TAGS = ["internal", "team", "5% live", "34/33/33", "95/5"] as const;

type Ctx = {
  sim: SimState;
  running: boolean;
  stage: number;
  toggleRun: () => void;
  reset: () => void;
  rollOut: () => void;
  kill: () => void;
  broken: boolean;
  setBroken: (b: boolean) => void;
  toast: string;
  say: (m: string) => void;
};

const SimContext = createContext<Ctx | null>(null);

export function useSim(): Ctx {
  const c = useContext(SimContext);
  if (!c) throw new Error("useSim must be used inside SimProvider");
  return c;
}

export function SimProvider({ children }: { children: React.ReactNode }) {
  const [sim, setSim] = useState<SimState>(() => initialState());
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(3);
  const [broken, setBroken] = useState(false);
  const [toast, setToast] = useState("");
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const say = useCallback((m: string) => {
    setToast(m);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setToast(""), 2200);
  }, []);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSim((s) => addOrders(s, 8)), 800);
    return () => clearInterval(t);
  }, [running]);

  const value = useMemo<Ctx>(
    () => ({
      sim,
      running,
      stage,
      broken,
      setBroken,
      toast,
      say,
      toggleRun: () => setRunning((r) => !r),
      reset: () => setSim(initialState()),
      rollOut: () => {
        setStage(4);
        say("Winner live for 95%. Holdout stays on control.");
      },
      kill: () => {
        setStage(0);
        say("Kill switch: flag set back to control");
      },
    }),
    [sim, running, stage, broken, toast, say],
  );

  return <SimContext.Provider value={value}>{children}</SimContext.Provider>;
}
