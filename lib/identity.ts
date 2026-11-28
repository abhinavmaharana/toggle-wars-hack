import "server-only";
import { createHash } from "node:crypto";

// A shopper's Flagsmith identity is sha256(E.164 phone number), hex. The raw number is hashed on
// arrival and never stored, logged or returned. Same phone, same identity, same arm: sticky.

const E164 = /^\+[1-9]\d{7,14}$/;

export function isE164(phone: string): boolean {
  return E164.test(phone);
}

export function identityOf(phone: string): string {
  return createHash("sha256").update(phone).digest("hex");
}

/** The short form returned in API responses (first 12 hex characters). */
export const identityPrefix = (identity: string) => identity.slice(0, 12);
