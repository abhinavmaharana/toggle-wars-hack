"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { computePolicy } from "@/lib/policy";
import { FLAG_POLICY, addOrders, addOutageOrders, initialState, inr, type SimState } from "@/lib/sim";
import type { CheckId } from "@/lib/trust";

export const STEPS = ["Dark launch", "Allowlist", "Canary 5%", "Experiment", "Policy live + 5% holdout"] as const;
export const STEP_TAGS = ["internal", "team", "5% live", "34/33/33", "95/5"] as const;

type Ctx = {
  sim: SimState;
  running: boolean;
  stage: number;
  /** Value of the deployed prepaid_policy_threshold flag, or null when no policy is live. */
  deployed: number | null;
  toggleRun: () => void;
  /** Start the order stream once per visit, so Live opens with motion. */
  autoStart: () => void;
  reset: () => void;
  rollOut: () => void;
  kill: () => void;
  /** Demo fault: Flagsmith unreachable, SDK fails open to control. */
  outage: boolean;
  toggleOutage: () => void;
  broken: ReadonlySet<CheckId>;
  toggleBroken: (id: CheckId) => void;
  fixAll: () => void;
  unlocked: boolean;
  setUnlocked: (u: boolean) => void;
  dialogOpen: boolean;
  openDialog: () => void;
  closeDialog: () => void;
  say: (m: string) => void;
  toast: string;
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
  const [deployed, setDeployed] = useState<number | null>(null);
  const [broken, setBroken] = useState<ReadonlySet<CheckId>>(new Set());
  const [outage, setOutage] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toast, setToast] = useState("");
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const started = useRef(false);

  const say = useCallback((m: string) => {
    setToast(m);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setToast(""), 2200);
  }, []);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSim((s) => (outage ? addOutageOrders(s, 4) : addOrders(s, 30))), 800);
    return () => clearInterval(t);
  }, [running, outage]);

  // Ask the server whether this browser has already entered the passcode.
  useEffect(() => {
    fetch("/api/unlock")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { unlocked?: boolean } | null) => j && setUnlocked(Boolean(j.unlocked)))
      .catch(() => {});
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      sim,
      running,
      stage,
      deployed,
      broken,
      outage,
      toggleOutage: () => setOutage((o) => !o),
      unlocked,
      setUnlocked,
      dialogOpen,
      openDialog: () => setDialogOpen(true),
      closeDialog: () => setDialogOpen(false),
      toast,
      say,
      toggleRun: () => setRunning((r) => !r),
      autoStart: () => {
        if (started.current) return;
        started.current = true;
        setRunning(true);
      },
      reset: () => setSim(initialState()),
      toggleBroken: (id) =>
        setBroken((b) => {
          const n = new Set(b);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        }),
      fixAll: () => setBroken(new Set()),
      rollOut: () => {
        if (!unlocked) return setDialogOpen(true);
        const t = computePolicy(sim).threshold;
        if (t === null) return say("Not enough orders to generate a policy yet");
        setStage(4);
        setDeployed(t);
        say(`${FLAG_POLICY} set to ${inr(t)}. No redeploy.`);
      },
      kill: () => {
        if (!unlocked) return setDialogOpen(true);
        setStage(0);
        setDeployed(null);
        say("Kill switch: every order back to control");
      },
    }),
    [sim, running, stage, deployed, broken, outage, unlocked, dialogOpen, toast, say],
  );

  return <SimContext.Provider value={value}>{children}</SimContext.Provider>;
}

