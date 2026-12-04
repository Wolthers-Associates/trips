import { SignInForm } from "./SignInForm";

export const metadata = { title: "Sign in · Wolthers Trips" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-page p-6 text-ink">
      <div className="w-full max-w-[380px] rounded-[14px] border border-line bg-card px-8 pb-9 pt-10">
        <div className="mb-8 flex items-center justify-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/logos/wolthers-logo-green.svg"
            alt="Wolthers & Associates"
            className="h-[30px]"
            style={{ display: "var(--t-show-light)" }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/logos/wolthers-logo-off-white.svg"
            alt="Wolthers & Associates"
            className="h-[30px]"
            style={{ display: "var(--t-show-dark)" }}
          />
          <span className="h-[22px] w-px bg-line-strong" />
          <span className="text-[17px] font-semibold">Trips</span>
        </div>
        <SignInForm />
      </div>
    </main>
  );
}
