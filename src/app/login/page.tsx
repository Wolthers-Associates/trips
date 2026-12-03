"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signInWithMicrosoft() {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "azure",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: "openid profile email",
      },
    });
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#1a1a1a] p-6 text-[#f3f3f3] [color-scheme:light]">
      <div className="w-full max-w-sm rounded-xl border border-white/10 bg-[#212121] p-8 text-center">
        <h1 className="text-xl font-semibold">Wolthers Trips</h1>
        <p className="mt-2 text-sm text-white/60">Staff sign in with your Wolthers Microsoft account.</p>
        <button
          onClick={signInWithMicrosoft}
          disabled={busy}
          className="mt-6 w-full rounded-lg bg-brand px-4 py-2.5 font-medium text-white disabled:opacity-60"
        >
          {busy ? "Opening Microsoft…" : "Sign in with Microsoft"}
        </button>
        {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
      </div>
    </main>
  );
}
