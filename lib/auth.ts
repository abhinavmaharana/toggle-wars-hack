import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const UNLOCK_COOKIE = "pp_unlock";

const digest = (s: string) => createHash("sha256").update(`prepaidpilot:${s}`).digest();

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

/** For route handlers that change the flag (rollout, kill switch): is this request unlocked? */
export async function isUnlocked(): Promise<boolean> {
  if (!passcodeConfigured()) return false;
  const jar = await cookies();
  const v = jar.get(UNLOCK_COOKIE)?.value;
  if (!v) return false;
  const a = Buffer.from(v);
  const b = Buffer.from(unlockToken());
  return a.length === b.length && timingSafeEqual(a, b);
}
