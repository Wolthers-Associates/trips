import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type Viewer = { kind: "staff"; profileId: string; name: string; email: string } | { kind: "public" };
export type StaffViewer = Extract<Viewer, { kind: "staff" }>;

const PUBLIC: Viewer = { kind: "public" };

// Staff are signed-in users whose sys profile is internal. Anyone else,
// signed in or not, sees a trip the way a client with the link does.
export async function getViewer(): Promise<Viewer> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return PUBLIC;

  const { data: profile } = await createAdminClient()
    .from("user_profiles")
    .select("full_name, email, user_type")
    .eq("id", user.id)
    .maybeSingle();
  if (profile?.user_type !== "internal") return PUBLIC;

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
