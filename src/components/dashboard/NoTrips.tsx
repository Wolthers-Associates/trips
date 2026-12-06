import SignOutForm from "@/components/shell/SignOutForm";

/** What a signed-in person sees when their email is on no trip: one line and a way out. */
export default function NoTrips() {
  return (
    <main className="mx-auto grid max-w-[1240px] justify-items-center gap-4 px-8 py-20 text-center max-[600px]:px-4">
      <p className="m-0 text-base font-semibold tracking-[-0.01em] text-ink">You&apos;re not on any trips yet</p>
      <SignOutForm>
        <button
          type="submit"
          className="inline-flex h-9 items-center rounded-[9px] border border-line bg-card px-3.5 text-[13px] font-semibold text-ink hover:border-line-strong"
        >
          Sign out
        </button>
      </SignOutForm>
    </main>
  );
}
