"use server";

import { resolveTripKey } from "@/lib/trips/keys";
import { sendSignInCodeIfOnATrip } from "@/lib/auth/sign-in-code";
import { MIN_ANSWER_MS } from "./timing";

/** A typed trip code opens that trip (any case, old keys too). It is only a view of the trip, so no rate limit. */
export async function openTrip(code: string): Promise<{ key: string } | null> {
  const resolved = await resolveTripKey(code.trim());
  return resolved ? { key: resolved.canonicalKey } : null;
}

/** Emails a sign-in code if the address is on a trip. Answers the same, and no faster than MIN_ANSWER_MS, either way. */
export async function requestSignInCode(email: string): Promise<void> {
  const floor = new Promise<void>((resolve) => setTimeout(resolve, MIN_ANSWER_MS));
  try {
    await sendSignInCodeIfOnATrip(email);
  } catch (err) {
    console.error("requestSignInCode failed", err);
  }
  await floor;
}
