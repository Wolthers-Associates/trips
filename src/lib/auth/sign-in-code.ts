import { createAdminClient } from "@/lib/supabase/admin";
import { sendSignInCodeEmail } from "@/lib/email/sign-in-code";
import { accessFor, loadTravellers, normaliseEmail, type TravellerRow } from "./client-access";

export interface CodeDeps {
  travellers: () => Promise<TravellerRow[]>;
  ensureUser: (email: string) => Promise<void>;
  mintCode: (email: string) => Promise<string>;
  send: (to: string, code: string) => Promise<void>;
}

const defaultDeps: CodeDeps = {
  travellers: loadTravellers,
  async ensureUser(email) {
    const { error } = await createAdminClient().auth.admin.createUser({ email, email_confirm: true });
    if (!error) return;
    // Accounts are shared with sys and WAQC, so an existing login is fine.
    if (error.code === "email_exists" || /already been registered/i.test(error.message)) return;
    throw new Error(`Could not create login: ${error.message}`);
  },
  async mintCode(email) {
    const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "magiclink", email });
    const code = data?.properties?.email_otp;
    if (error || !code) throw new Error(`Could not mint a code: ${error?.message ?? "no code returned"}`);
    return code;
  },
  send: sendSignInCodeEmail,
};

/** Emails a sign-in code only if the address is on a trip. Returns whether it sent; callers must never expose that. */
export async function sendSignInCodeIfOnATrip(email: string, deps: CodeDeps = defaultDeps): Promise<boolean> {
  const wanted = normaliseEmail(email);
  if (!wanted.includes("@") || wanted.endsWith("@wolthers.com")) return false;
  if (!accessFor(wanted, await deps.travellers())) return false;
  await deps.ensureUser(wanted);
  const code = await deps.mintCode(wanted);
  await deps.send(wanted, code);
  return true;
}
