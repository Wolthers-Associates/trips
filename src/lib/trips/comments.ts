import { createAdminClient } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/auth/viewer";

export interface CommentInput {
  name: string;
  body: string;
  rating?: number;
  /** Honeypot: hidden from people, filled in by bots. */
  website?: string;
}

export interface TripComment {
  name: string;
  body: string;
  rating: number | null;
  createdAt: string;
  /** Posted by signed-in Wolthers staff; a typed-in name can't fake this. */
  isStaff: boolean;
}

export function validateComment(input: CommentInput): { ok: true } | { ok: false; error: string } {
  const name = (input.name ?? "").trim();
  const body = (input.body ?? "").trim();
  if (input.website) return { ok: false, error: "Rejected." };
  if (!name || name.length > 80) return { ok: false, error: "Add your name (up to 80 characters)." };
  if (!body || body.length > 2000) return { ok: false, error: "Write a comment (up to 2,000 characters)." };
  if (input.rating != null && !(Number.isInteger(input.rating) && input.rating >= 1 && input.rating <= 5)) {
    return { ok: false, error: "Rating must be 1 to 5 stars." };
  }
  return { ok: true };
}

// Anyone with the link can comment under a name; staff post as themselves.
export async function addComment(tripId: string, input: CommentInput, viewer: Viewer): Promise<void> {
  const name = viewer.kind === "staff" ? viewer.name : input.name;
  const checked = validateComment({ ...input, name });
  if (!checked.ok) throw new Error(checked.error);

  const { error } = await createAdminClient()
    .from("trip_comments")
    .insert({
      trip_id: tripId,
      author_name: name.trim(),
      author_profile_id: viewer.kind === "staff" ? viewer.profileId : null,
      body: input.body.trim(),
      rating: input.rating ?? null,
    });
  if (error) throw new Error(`Could not save the comment: ${error.message}`);
}

export async function listComments(tripId: string): Promise<TripComment[]> {
  const { data } = await createAdminClient()
    .from("trip_comments")
    .select("author_name, author_profile_id, body, rating, created_at")
    .eq("trip_id", tripId)
    .order("created_at", { ascending: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((c: any) => ({
    name: c.author_name,
    body: c.body,
    rating: c.rating ?? null,
    createdAt: c.created_at,
    isStaff: c.author_profile_id != null,
  }));
}
