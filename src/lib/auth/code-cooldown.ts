import { normaliseEmail } from "./client-access";

export const CODE_COOLDOWN_MS = 30_000;

// In memory, best effort per server instance. A durable limit would need a table.
const lastSlot = new Map<string, number>();

/** True if this email may be sent a code now; records the slot. False if one was given under CODE_COOLDOWN_MS ago. */
export function takeCodeSlot(email: string, now = Date.now()): boolean {
  const key = normaliseEmail(email);
  const last = lastSlot.get(key);
  if (last !== undefined && now - last < CODE_COOLDOWN_MS) return false;
  for (const [k, t] of lastSlot) if (now - t >= CODE_COOLDOWN_MS) lastSlot.delete(k);
  lastSlot.set(key, now);
  return true;
}
