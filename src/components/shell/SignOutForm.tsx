"use client";

import type { ReactNode } from "react";
import { clearAllDrafts } from "@/lib/notes/draft-keys";

// Signs out with a POST. Every unsent note kept on this device goes first, before the request leaves, so the next
// person to sign in here never gets them.
export default function SignOutForm({ children }: { children: ReactNode }) {
  return (
    <form method="post" action="/auth/signout" onSubmit={() => clearAllDrafts()}>
      {children}
    </form>
  );
}
