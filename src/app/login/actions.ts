"use server";

import { resolveTripKey } from "@/lib/trips/keys";
import { sendSignInCodeIfOnATrip } from "@/lib/auth/sign-in-code";
import { takeCodeSlot } from "@/lib/auth/code-cooldown";
import { after } from "next/server";
import { MIN_ANSWER_MS } from "./timing";

/** A typed trip code opens that trip (any case, old keys too). It is only a view of the trip, so no rate limit. */
export async function openTrip(code: string): Promise<{ key: string } | null> {
  const resolved = await resolveTripKey(code.trim());
  return resolved ? { key: resolved.canonicalKey } : null;
}

/** An email address is at most 254 characters. */
const MAX_EMAIL = 254;

/** Emails a sign-in code if the address is on a trip. The work runs after the answer, which always takes MIN_ANSWER_MS. */
export async function requestSignInCode(email: string): Promise<void> {
  // A server action takes anything a caller sends; what can't be an email schedules nothing, in the same time.
  if (typeof email === "string" && email.length <= MAX_EMAIL && email.includes("@")) {
    after(async () => {
      try {
        if (!takeCodeSlot(email)) return;
        await sendSignInCodeIfOnATrip(email);
      } catch (err) {
        console.error("requestSignInCode failed", err);
      }
    });
  }
  await new Promise<void>((resolve) => setTimeout(resolve, MIN_ANSWER_MS));
}
