"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { openTrip, requestSignInCode } from "./actions";
import { MicrosoftButton } from "./MicrosoftButton";

type Step = "start" | "password" | "code" | "choose";

const WAIT_SECONDS = 30;
const INPUT =
  "h-11 w-full rounded-[10px] border border-line-strong bg-card px-3.5 text-[15px] text-ink outline-none placeholder:text-ink-3 focus:border-accent";
const PRIMARY =
  "mt-2.5 h-11 w-full cursor-pointer rounded-[10px] bg-brand text-[15px] font-semibold text-white disabled:opacity-60";
const WENT_WRONG = "Something went wrong. Try again.";
const LINK = "cursor-pointer font-medium text-accent hover:opacity-80";

export function SignInForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [value, setValue] = useState("");
  const [secret, setSecret] = useState(""); // the password, the code, or the new password, whichever step is showing
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  const typed = value.trim();
  const email = typed.toLowerCase();

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function go(next: Step) {
    setStep(next);
    setSecret("");
    setError(null);
  }

  /** Runs a handler; if a call throws (network drop, server-action failure), shows one neutral line and frees the form. */
  async function guarded(work: () => Promise<void>) {
    try {
      await work();
    } catch {
      setError(WENT_WRONG);
      setBusy(false);
    }
  }

  function microsoft(hint?: string) {
    return guarded(() => startMicrosoft(hint));
  }

  async function startMicrosoft(hint?: string) {
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "azure",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        scopes: "openid profile email",
        ...(hint ? { queryParams: { login_hint: hint } } : {}),
      },
    });
    if (error) {
      setError(WENT_WRONG);
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    return guarded(() => advance());
  }

  async function advance() {
    if (step === "start") {
      if (!typed) return;
      if (typed.includes("@")) {
        if (email.endsWith("@wolthers.com")) await microsoft(email);
        else go("password");
        return;
      }
      setBusy(true);
      const trip = await openTrip(typed);
      if (trip) router.push(`/trips/${trip.key}`);
      else {
        setError("No trip with that code.");
        setBusy(false);
      }
      return;
    }
    const auth = createClient().auth;
    setBusy(true);
    if (step === "password") {
      const { error } = await auth.signInWithPassword({ email, password: secret });
      if (error) {
        setError("That didn't work. Check your password, or email yourself a code.");
        setBusy(false);
      } else router.replace("/");
    } else if (step === "code") {
      const { error } = await auth.verifyOtp({ email, token: secret.replace(/\s/g, ""), type: "magiclink" });
      if (error) setError("That code didn't work. Check the latest email, or send a new one.");
      else go("choose");
      setBusy(false);
    } else {
      if (secret.length < 8) {
        setError("Use at least 8 characters.");
        setBusy(false);
        return;
      }
      const { error } = await auth.updateUser({ password: secret });
      // Supabase refuses a password equal to the current one; it's already set, so that counts as done.
      if (!error || error.code === "same_password") router.replace("/");
      else {
        setError(error.code === "weak_password" ? "That password isn't strong enough. Try a different one." : WENT_WRONG);
        setBusy(false);
      }
    }
  }

  function sendCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    return guarded(async () => {
      await requestSignInCode(email);
      setBusy(false);
      setSecret("");
      setStep("code");
      setWait(WAIT_SECONDS);
    });
  }

  const who = (
    <p className="mb-3.5 text-center text-sm text-ink-2">
      {email} ·{" "}
      <button type="button" onClick={() => go("start")} className={LINK}>
        Change
      </button>
    </p>
  );
  // Lets password managers pair the password with the email. Read-only, out of the tab order and hidden from screen readers.
  const username = (
    <input
      type="email"
      name="username"
      autoComplete="username"
      value={email}
      readOnly
      tabIndex={-1}
      aria-hidden="true"
      className="sr-only"
    />
  );
  const problem = error && (
    <p role="alert" className="mt-2 text-[13px] text-no">
      {error}
    </p>
  );

  return (
    <form onSubmit={submit} className="flex flex-col" noValidate>
      {step === "start" && (
        <>
          <MicrosoftButton onClick={() => microsoft()} busy={busy} />
          <div className="my-[22px] flex items-center gap-3 text-[13px] text-ink-3">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <label htmlFor="who" className="sr-only">
            Email or trip code
          </label>
          <input
            id="who"
            className={INPUT}
            style={error ? { borderColor: "var(--t-no)" } : undefined}
            placeholder="Email or trip code"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          {problem}
          <button type="submit" disabled={busy} className={PRIMARY}>
            Continue
          </button>
          <p className="mt-[18px] text-center text-[13px] leading-normal text-ink-3">
            Have a trip code? It opens that trip straight away.
          </p>
        </>
      )}

      {step === "password" && (
        <>
          {who}
          {username}
          <label htmlFor="password" className="sr-only">
            Password
          </label>
          <input
            id="password"
            type="password"
            className={INPUT}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="current-password"
            autoFocus
          />
          {problem}
          <button type="submit" disabled={busy} className={PRIMARY}>
            Sign in
          </button>
          <p className="mt-[18px] text-center text-[13px] leading-normal text-ink-3">
            First time, or forgot your password?
            <br />
            <button type="button" onClick={sendCode} className={LINK}>
              Email me a code
            </button>
          </p>
        </>
      )}

      {step === "code" && (
        <>
          {who}
          <p className="mb-3.5 text-center text-[13px] leading-normal text-ink-3">
            If your email is on one of our trips, a code is on its way.
          </p>
          <label htmlFor="code" className="sr-only">
            6-digit code
          </label>
          <input
            id="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            className={`${INPUT} text-center font-figures text-xl font-medium tracking-[0.3em]`}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoFocus
          />
          {problem}
          <button type="submit" disabled={busy} className={PRIMARY}>
            Continue
          </button>
          <p className="mt-[18px] text-center text-[13px] text-ink-3">
            {wait > 0 ? (
              `Send a new code in ${wait}s`
            ) : (
              <button type="button" onClick={sendCode} className={LINK}>
                Send a new code
              </button>
            )}
          </p>
        </>
      )}

      {step === "choose" && (
        <>
          <p className="mb-1 text-center text-[17px] font-semibold text-ink">Choose a password</p>
          <p className="mb-3.5 text-center text-[13px] text-ink-3">Next time, sign in with your email and this.</p>
          {username}
          <label htmlFor="new-password" className="sr-only">
            New password
          </label>
          <input
            id="new-password"
            type="password"
            className={INPUT}
            placeholder="At least 8 characters"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="new-password"
            autoFocus
          />
          {problem}
          <button type="submit" disabled={busy} className={PRIMARY}>
            Save and continue
          </button>
        </>
      )}
    </form>
  );
}
