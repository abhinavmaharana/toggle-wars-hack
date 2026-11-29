"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { FLAG_POLICY, initialState, inr, type SimState } from "@/lib/sim";
import type { CheckId } from "@/lib/trust";
import type { DemoPhoneStartResponse, DemoPhoneState, DemoStepStatus } from "@/lib/demo-phone-types";

// Console state, backed by the server. The server sends simulated orders through Flagsmith
// (POST /api/simulate), rebuilds this SimState from what it actually recorded (GET /api/state), and
// writes the rollout and kill switch to Flagsmith (POST /api/rollout). The pages read the same
// SimState shape the old in-browser simulator produced, so their maths and design are unchanged.

export const STEPS = ["Dark launch", "Allowlist", "Canary 5%", "Experiment", "Policy live + 5% holdout"] as const;
export const STEP_TAGS = ["internal", "team", "5% live", "34/33/33", "95/5"] as const;

/** Orders sent per server round trip while streaming, and the pause between round trips. */
const BATCH = 25;
const PAUSE_MS = 700;
const POLL_MS = 5000;
/** Presenter's phone: poll fast while a call or message is still moving, slowly otherwise. */
const PHONE_FAST_MS = 2000;
const PHONE_SLOW_MS = 15000;
const PHONE_MISSING_MS = 60000;
const TERMINAL: ReadonlySet<DemoStepStatus> = new Set(["completed", "read", "failed", "no_answer", "off"]);
export const phoneActive = (p: DemoPhoneState | null) =>
  Boolean(p?.run && (!TERMINAL.has(p.run.call.status) || !TERMINAL.has(p.run.whatsapp.status)));

export type FlagsmithReadout = {
  experimentId: number;
  status: string;
  asOf: string | null;
  arms: { key: string; exposures: number; netSavedInr: number }[];
} | null;

type Ctx = {
  sim: SimState;
  /** True once the first server state has arrived. */
  loaded: boolean;
  running: boolean;
  stage: number;
  /** Value of the deployed prepaid_policy_threshold flag, or null when no policy is live. */
  deployed: number | null;
  /** Flagsmith's own experiment readout (exposures and net_saved_inr sum per arm), when available. */
  flagsmith: FlagsmithReadout;
  /** May this browser send simulated orders (unlocked, or a local server without a passcode)? */
  canDrive: boolean;
  /** The Flagsmith experiment currently running, if any. */
  experimentId: number | null;
  /** Start orders is starting a new Flagsmith experiment first. */
  starting: boolean;
  /** Reset is ending the experiment in Flagsmith and clearing the console. */
  resetting: boolean;
  /** When the current start began (ms since epoch), for the "waking up" hint. Null when not starting. */
  startingAt: number | null;
  /** The presenter's real call + WhatsApp for this run (GET /api/demo-phone). Null until known or when the route is missing. */
  phone: DemoPhoneState | null;
  toggleRun: () => void;
  /** Start the order stream once per visit, so Live opens with motion. */
  autoStart: () => void;
  reset: () => void;
  rollOut: () => void;
  kill: () => void;
  /** Move the rollout ladder one step up (dark launch → allowlist → canary → experiment). */
  advance: () => void;
  /** Demo fault: orders take the fail-open path, as if Flagsmith were unreachable. */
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

type StateResponse = {
  sim: Omit<SimState, "seen">;
  rollout: { stage: number; policyThreshold: number | null; experiment: { id: number; status: string } | null };
  canDrive: boolean;
  unlocked: boolean;
  flagsmith: FlagsmithReadout;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SimProvider({ children }: { children: React.ReactNode }) {
  const [sim, setSim] = useState<SimState>(() => initialState(0));
  const [loaded, setLoaded] = useState(false);
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState(3);
  const [deployed, setDeployed] = useState<number | null>(null);
  const [flagsmith, setFlagsmith] = useState<FlagsmithReadout>(null);
  const [canDrive, setCanDrive] = useState(false);
  const [experimentId, setExperimentId] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [startingAt, setStartingAt] = useState<number | null>(null);
  const [resetting, setResetting] = useState(false);
  const [phone, setPhone] = useState<DemoPhoneState | null>(null);
  /** Bumped after a demo-phone start so the poller re-reads at once. */
  const [phoneKick, setPhoneKick] = useState(0);
  const lastState = useRef<StateResponse | null>(null);
  const [broken, setBroken] = useState<ReadonlySet<CheckId>>(new Set());
  const [outage, setOutage] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toast, setToast] = useState("");
  const hide = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const started = useRef(false);
  /** The run the presenter's phone last rang for; cleared by Reset. */
  const phoneRun = useRef<string | null>(null);
  const outageRef = useRef(outage);
  useEffect(() => {
    outageRef.current = outage;
  }, [outage]);

  const say = useCallback((m: string) => {
    setToast(m);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setToast(""), 3200);
  }, []);

  const refresh = useCallback(async (): Promise<StateResponse | null> => {
    try {
      const r = await fetch("/api/state", { cache: "no-store" });
      if (!r.ok) return null;
      const j = (await r.json()) as StateResponse;
      lastState.current = j;
      setSim({ ...j.sim, seen: new Uint8Array(0) });
      setStage(j.rollout.stage);
      setDeployed(j.rollout.policyThreshold);
      setFlagsmith(j.flagsmith);
      setCanDrive(j.canDrive);
      setUnlocked(j.unlocked);
      setExperimentId(j.rollout.experiment?.id ?? null);
      setLoaded(true);
      return j;
    } catch {
      return null;
    }
  }, []);

  // First load, and again whenever the passcode state changes (it decides canDrive).
  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(t);
  }, [refresh, unlocked]);

  // While paused, keep the view in step with the server (another tab, a curl, the Flagsmith readout).
  useEffect(() => {
    if (running) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [running, refresh]);

  // Streaming: send a batch through the real pipeline, read the new state, repeat.
  useEffect(() => {
    if (!running) return;
    let live = true;
    (async () => {
      while (live) {
        let res: Response | null = null;
        try {
          res = await fetch("/api/simulate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orders: BATCH, outage: outageRef.current }),
          });
        } catch {
          res = null;
        }
        if (!live) break;
        if (res && !res.ok) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setRunning(false);
          if (res.status === 401) setDialogOpen(true);
          say(j.error ?? "Could not send orders");
          break;
        }
        await refresh();
        await wait(PAUSE_MS);
      }
    })();
    return () => {
      live = false;
    };
  }, [running, refresh, say]);

  // Ask the server whether this browser has already entered the passcode.
  useEffect(() => {
    fetch("/api/unlock")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { unlocked?: boolean } | null) => j && setUnlocked(Boolean(j.unlocked)))
      .catch(() => {});
  }, []);

  // Presenter's phone: read the real call and WhatsApp status for this run. A missing route (404) or
  // an error only slows the poll down; it never touches the simulation.
  useEffect(() => {
    let live = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      let next = PHONE_MISSING_MS;
      try {
        const r = await fetch("/api/demo-phone", { cache: "no-store" });
        if (r.ok) {
          const j = (await r.json()) as DemoPhoneState;
          if (!live) return;
          setPhone(j);
          next = phoneActive(j) ? PHONE_FAST_MS : PHONE_SLOW_MS;
        }
      } catch {
        /* keep the last state */
      }
      if (live) t = setTimeout(tick, next);
    };
    t = setTimeout(tick, phoneKick ? 300 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [phoneKick]);

  /** Fire-and-forget: ask the server to place the presenter's real call and WhatsApp for a fresh run. */
  const startPhone = useCallback((runId: string) => {
    fetch("/api/demo-phone", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runId }) })
      .then((r) => (r.ok ? (r.json() as Promise<DemoPhoneStartResponse>) : null))
      .then((j) => {
        if (j) setPhone({ configured: j.configured, canCall: j.canCall, run: j.run });
        setPhoneKick((k) => k + 1);
      })
      .catch(() => {});
  }, []);

  const rollout = useCallback(
    async (
      action: "advance" | "start_experiment" | "deploy_policy" | "kill" | "reset",
      done: (j: { stage: number; policyThreshold: number | null }) => string,
    ): Promise<boolean> => {
      // Ask the server again before showing the passcode box: the page may have loaded while the
      // server was waking up and could not read the open-controls flag yet.
      if (!unlocked && !(await refresh())?.unlocked) {
        setDialogOpen(true);
        return false;
      }
      say("Writing to Flagsmith…");
      try {
        const r = await fetch("/api/rollout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
        const j = (await r.json()) as { error?: string; stage: number; policyThreshold: number | null; errors?: string[] };
        if (r.status === 401) {
          setUnlocked(false);
          setDialogOpen(true);
        }
        if (!r.ok) {
          say(j.error ?? "Rollout change failed");
          return false;
        }
        // Reload the whole state at once: setting the stage before the counts would briefly pair
        // "no experiment" with the old orders and show the wrong status.
        if (!(await refresh())) {
          setStage(j.stage);
          setDeployed(j.policyThreshold);
        }
        say(j.errors?.length ? `${done(j)} Flagsmith reported: ${j.errors[0]}` : done(j));
        return true;
      } catch {
        say("Could not reach the server");
        return false;
      }
    },
    [unlocked, say, refresh],
  );

  const value = useMemo<Ctx>(
    () => ({
      sim,
      loaded,
      running,
      stage,
      deployed,
      flagsmith,
      canDrive,
      experimentId,
      starting,
      startingAt,
      resetting,
      phone,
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
      toggleRun: () => {
        if (running) return setRunning(false);
        if (starting) return;
        setStarting(true);
        setStartingAt(Date.now());
        void (async () => {
          try {
            // Re-check with the server rather than trusting a locked state from page load.
            const fresh = canDrive ? null : await refresh();
            if (!canDrive && !fresh?.canDrive) return setDialogOpen(true);
            // No experiment running (kill switch, or an early rollout step): start one first, so
            // the orders are measured instead of all going to control.
            if ((fresh?.rollout.stage ?? stage) < 3) {
              const ok = await rollout("start_experiment", () => "New Flagsmith experiment started, 34/33/33. Sending orders…");
              if (!ok) return;
            }
            // The presenter's real call + WhatsApp: once per run, whatever the stage (a fresh
            // experiment, or orders under a shipped rule). Resume doesn't ring again; Reset re-arms it.
            const st = lastState.current;
            const expId = st?.rollout.experiment?.id;
            const runId = expId ? String(expId) : (phoneRun.current ?? `run-${Date.now()}`);
            if (runId !== phoneRun.current && (st?.unlocked ?? fresh?.unlocked ?? unlocked) && phone?.canCall !== false) {
              phoneRun.current = runId;
              startPhone(runId);
            }
            setRunning(true);
          } finally {
            setStarting(false);
            setStartingAt(null);
          }
        })();
      },
      autoStart: () => {
        if (started.current || !canDrive || stage !== 3) return;
        started.current = true;
        setRunning(true);
      },
      reset: () => {
        setRunning(false);
        setResetting(true);
        phoneRun.current = null;
        void rollout("reset", () => "Reset: experiment ended in Flagsmith and the console is cleared. Press Run the experiment for a fresh run.").finally(() =>
          setResetting(false),
        );
      },
      toggleBroken: (id) =>
        setBroken((b) => {
          const n = new Set(b);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        }),
      fixAll: () => setBroken(new Set()),
      rollOut: () => void rollout("deploy_policy", (j) => `${FLAG_POLICY} set to ${inr(j.policyThreshold ?? 0)} in Flagsmith. No redeploy.`),
      kill: () => void rollout("kill", () => "Kill switch: every order back to control, policy unset in Flagsmith"),
      advance: () =>
        void rollout("advance", (j) => (j.stage === 3 ? "New Flagsmith experiment started, 34/33/33" : `Rollout moved to ${STEPS[j.stage]}`)),
    }),
    [sim, loaded, running, stage, deployed, flagsmith, canDrive, experimentId, starting, startingAt, resetting, phone, broken, outage, unlocked, dialogOpen, toast, say, rollout, refresh, startPhone],
  );

  return <SimContext.Provider value={value}>{children}</SimContext.Provider>;
}
