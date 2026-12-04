import { normaliseEmail } from "@/lib/auth/client-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type Viewer =
  | { kind: "staff"; profileId: string; name: string; email: string }
  | { kind: "client"; userId: string; email: string }
  | { kind: "public" };
export type StaffViewer = Extract<Viewer, { kind: "staff" }>;

const PUBLIC: Viewer = { kind: "public" };

// Staff are signed-in users whose sys profile is internal, approved
// (status active; sys creates new sign-ins as pending) and not deactivated. Anyone else,
// signed out is public; anyone signed in with a confirmed email who isn't staff is a client
// (who may be on no trip yet). An unconfirmed email (an unverified address from another
// Microsoft tenant, or an unconfirmed sign-up) proves nothing, so that person is public.
// Either way they see a trip the way a visitor with the link does.
export async function getViewer(): Promise<Viewer> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return PUBLIC;

  const { data: profile } = await createAdminClient()
    .from("user_profiles")
    .select("full_name, email, user_type, status, is_active")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.user_type !== "internal" || profile.status !== "active" || profile.is_active === false) {
    if (!user.email_confirmed_at) return PUBLIC;
    return { kind: "client", userId: user.id, email: normaliseEmail(user.email ?? "") };
  }

  return {
    kind: "staff",
    profileId: user.id,
    name: profile.full_name ?? profile.email ?? "Wolthers staff",
    email: profile.email ?? "",
  };
}

export async function requireStaff(): Promise<StaffViewer> {
  const viewer = await getViewer();
  if (viewer.kind !== "staff") throw new Error("STAFF_ONLY");
  return viewer;
}
