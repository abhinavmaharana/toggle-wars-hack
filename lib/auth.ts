import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const UNLOCK_COOKIE = "pp_unlock";

const digest = (s: string) => createHash("sha256").update(`prepaidpilot:${s}`).digest();

export const FLAG_CONTROLS_OPEN = "demo_controls_open";
const OPEN_CACHE_MS = 15_000;
const g = globalThis as unknown as { __ppOpen?: { v: boolean; at: number } };

/**
 * Flagsmith flag `demo_controls_open`. On: every visitor can stream orders, deploy the policy and use
 * the kill switch, with no passcode. Off: DEMO_PASSCODE is required. Toggled in Flagsmith, no redeploy.
 * Fails closed: if Flagsmith cannot be read, the controls are locked.
 */
export async function demoOpen(): Promise<boolean> {
  const c = g.__ppOpen;
  if (c && Date.now() - c.at < OPEN_CACHE_MS) return c.v;
  try {
    const key = process.env.FLAGSMITH_SERVER_KEY || process.env.FLAGSMITH_ENVIRONMENT_KEY;
    if (!key) return false;
    const r = await fetch("https://edge.api.flagsmith.com/api/v1/flags/", {
      headers: { "X-Environment-Key": key },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!r.ok) return false;
    const flags = (await r.json()) as { enabled: boolean; feature: { name: string } }[];
    const v = flags.some((f) => f.feature.name === FLAG_CONTROLS_OPEN && f.enabled);
    g.__ppOpen = { v, at: Date.now() };
    return v;
  } catch {
    // Locked for this request only. Not cached: a slow first call after the server wakes up must
    // not lock the controls for the next 15 seconds.
    return false;
  }
}

/** True when a server passcode is configured. Without one the deployment is read-only. */
export function passcodeConfigured(): boolean {
  return Boolean(process.env.DEMO_PASSCODE);
}

/** Constant-time check of a submitted passcode against DEMO_PASSCODE. */
export function passcodeMatches(input: string): boolean {
  const expected = process.env.DEMO_PASSCODE;
  if (!expected) return false;
  return timingSafeEqual(digest(input), digest(expected));
}

/** Cookie value that proves the passcode was entered. Derived from the passcode, never the passcode itself. */
export function unlockToken(): string {
  return digest(process.env.DEMO_PASSCODE ?? "").toString("hex");
}

/**
 * May this request drive simulated traffic? Unlocked, or a local dev server with no passcode set.
 * Simulated traffic spends the Flagsmith API quota, so a public deploy needs the passcode.
 */
export async function canDrive(): Promise<boolean> {
  if (await demoOpen()) return true;
  if (!passcodeConfigured()) return process.env.NODE_ENV !== "production";
  return isUnlocked();
}

/** For route handlers that change the flag (rollout, kill switch): is this request unlocked? */
export async function isUnlocked(): Promise<boolean> {
  if (await demoOpen()) return true;
  return hasUnlockCookie();
}

/**
 * May this request contact a real shopper (a Sarvam call to a real phone)? Only with the passcode,
 * or on a local dev server with none set. The open-demo flag does not count: it would let anyone
 * on the internet place calls.
 */
export async function canCall(): Promise<boolean> {
  if (!passcodeConfigured()) return process.env.NODE_ENV !== "production";
  return hasUnlockCookie();
}

async function hasUnlockCookie(): Promise<boolean> {
  if (!passcodeConfigured()) return false;
  const jar = await cookies();
  const v = jar.get(UNLOCK_COOKIE)?.value;
  if (!v) return false;
  const a = Buffer.from(v);
  const b = Buffer.from(unlockToken());
  return a.length === b.length && timingSafeEqual(a, b);
}
