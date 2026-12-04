import { createAdminClient } from "@/lib/supabase/admin";
import { sendSignInCodeEmail } from "@/lib/email/sign-in-code";
import { accessFor, loadTravellers, normaliseEmail, type TravellerRow } from "./client-access";

export interface CodeDeps {
  travellers: () => Promise<TravellerRow[]>;
  ensureUser: (email: string) => Promise<void>;
  /** Mints a one-time code for the login, and says which auth user it belongs to. */
  mintCode: (email: string) => Promise<{ code: string; userId: string }>;
  /** Whether that login may be handed a code. Must fail closed. */
  loginMayHaveCode: (userId: string) => Promise<boolean>;
  send: (to: string, code: string) => Promise<void>;
}

/**
 * Mirrors sys's refuseUnconfirmedLogin. Public sign-up is on in the shared project, so anyone can sign up a
 * traveller's address with their own password and leave it unconfirmed; using a code confirms the login and
 * would hand them the account. So only a confirmed login, or one with a QC `profiles` row (WAQC's own invite
 * flow), may have a code. A failed lookup refuses.
 */
export async function loginMayHaveCode(userId: string): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.getUserById(userId);
    if (error || !data?.user) {
      console.error(`sign-in code: could not check login ${userId}`);
      return false;
    }
    if (data.user.email_confirmed_at) return true;
    const { data: qcProfile, error: qcErr } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
    if (qcErr) console.error(`sign-in code: could not check login ${userId}`);
    return !qcErr && !!qcProfile;
  } catch {
    console.error(`sign-in code: could not check login ${userId}`);
    return false;
  }
}

const defaultDeps: CodeDeps = {
  travellers: loadTravellers,
  async ensureUser(email) {
    const { error } = await createAdminClient().auth.admin.createUser({ email, email_confirm: true });
    if (!error) return;
    // Accounts are shared with sys and WAQC, so an existing login is fine (loginMayHaveCode vets it).
    if (error.code === "email_exists" || /already been registered/i.test(error.message)) return;
    throw new Error(`Could not create login: ${error.message}`);
  },
  async mintCode(email) {
    const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "magiclink", email });
    const code = data?.properties?.email_otp;
    const userId = data?.user?.id;
    if (error || !code || !userId) throw new Error(`Could not mint a code: ${error?.message ?? "no code returned"}`);
    return { code, userId };
  },
  loginMayHaveCode,
  send: sendSignInCodeEmail,
};

/** Emails a sign-in code only if the address is on a trip. Returns whether it sent; callers must never expose that. */
export async function sendSignInCodeIfOnATrip(email: string, deps: CodeDeps = defaultDeps): Promise<boolean> {
  const wanted = normaliseEmail(email);
  if (!wanted.includes("@") || wanted.endsWith("@wolthers.com")) return false;
  if (!accessFor(wanted, await deps.travellers())) return false;
  await deps.ensureUser(wanted);
  const { code, userId } = await deps.mintCode(wanted);
  if (!(await deps.loginMayHaveCode(userId))) {
    // The id only, never the email.
    console.warn(`sign-in code: none sent to login ${userId}, its email is unconfirmed and it has no QC profile (or the check failed)`);
    return false;
  }
  await deps.send(wanted, code);
  return true;
}
