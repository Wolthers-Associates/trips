import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// A small stand-in for user-event (not installed): typing sets the whole value, clicking clicks.
const userEvent = {
  setup: () => ({
    type: async (el: HTMLElement, text: string) => { fireEvent.change(el, { target: { value: text } }); },
    click: async (el: HTMLElement) => { await act(async () => { fireEvent.click(el); }); },
  }),
};

const auth = {
  signInWithOAuth: vi.fn(),
  signInWithPassword: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
};
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth }) }));
vi.mock("./actions", () => ({ openTrip: vi.fn(), requestSignInCode: vi.fn() }));
const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

import { openTrip, requestSignInCode } from "./actions";
import { SignInForm } from "./SignInForm";

const open = vi.mocked(openTrip);
const ask = vi.mocked(requestSignInCode);

async function typeAndContinue(value: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email or trip code"), value);
  await user.click(screen.getByRole("button", { name: "Continue" }));
  return user;
}

async function toCodeStep() {
  const user = await typeAndContinue("thomas@johjoh.com");
  await user.click(await screen.findByRole("button", { name: "Email me a code" }));
  await screen.findByText("If your email is on one of our trips, a code is on its way.");
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.signInWithOAuth.mockResolvedValue({ error: null });
  ask.mockResolvedValue(undefined);
  render(<SignInForm />);
});
afterEach(cleanup);

describe("SignInForm", () => {
  it("a trip code opens the trip", async () => {
    open.mockResolvedValue({ key: "RIC-DEC26" });
    await typeAndContinue("ric-dec26");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/trips/RIC-DEC26"));
    expect(open).toHaveBeenCalledWith("ric-dec26");
  });

  it("an unknown code says so", async () => {
    open.mockResolvedValue(null);
    await typeAndContinue("nope");
    expect(await screen.findByText("No trip with that code.")).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it("a wolthers.com email goes to Microsoft with the address filled in", async () => {
    await typeAndContinue("daniel@wolthers.com");
    await waitFor(() => expect(auth.signInWithOAuth).toHaveBeenCalled());
    const arg = auth.signInWithOAuth.mock.calls[0][0];
    expect(arg.provider).toBe("azure");
    expect(arg.options.queryParams.login_hint).toBe("daniel@wolthers.com");
    expect(arg.options.redirectTo).toMatch(/\/auth\/callback$/);
  });

  it("another email moves to the password step", async () => {
    await typeAndContinue("thomas@johjoh.com");
    expect(await screen.findByLabelText("Password")).toBeTruthy();
    expect(screen.getByText(/thomas@johjoh\.com/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change" })).toBeTruthy();
  });

  it("a wrong password gets the neutral message", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    const user = await typeAndContinue("thomas@johjoh.com");
    await user.type(await screen.findByLabelText("Password"), "wrongpass");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("That didn't work. Check your password, or email yourself a code.")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it("a right password goes to the main page", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    const user = await typeAndContinue("thomas@johjoh.com");
    await user.type(await screen.findByLabelText("Password"), "rightpass1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("asking for a code shows the code step and waits 30s to resend", async () => {
    await toCodeStep();
    expect(ask).toHaveBeenCalledWith("thomas@johjoh.com");
    expect(screen.getByText("Send a new code in 30s")).toBeTruthy();
  });

  it("a wrong code gets the neutral message", async () => {
    auth.verifyOtp.mockResolvedValue({ error: { message: "bad" } });
    const user = await toCodeStep();
    await user.type(screen.getByLabelText("6-digit code"), "111111");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("That code didn't work. Check the latest email, or send a new one.")).toBeTruthy();
  });

  it("a good code moves to Choose a password, with no way to skip", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const user = await toCodeStep();
    await user.type(screen.getByLabelText("6-digit code"), "482 913");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Choose a password")).toBeTruthy();
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "thomas@johjoh.com", token: "482913", type: "magiclink" });
    expect(screen.queryByText(/not now/i)).toBeNull();
  });

  it("a short password is refused", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const user = await toCodeStep();
    await user.type(screen.getByLabelText("6-digit code"), "482913");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(await screen.findByLabelText("New password"), "short");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByText("Use at least 8 characters.")).toBeTruthy();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("a long enough password is saved", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    auth.updateUser.mockResolvedValue({ error: null });
    const user = await toCodeStep();
    await user.type(screen.getByLabelText("6-digit code"), "482913");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(await screen.findByLabelText("New password"), "longenough1");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "longenough1" });
  });

  async function saveNewPassword(error: { code?: string; message: string } | null) {
    auth.verifyOtp.mockResolvedValue({ error: null });
    auth.updateUser.mockResolvedValue({ error });
    const user = await toCodeStep();
    await user.type(screen.getByLabelText("6-digit code"), "482913");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(await screen.findByLabelText("New password"), "longenough1");
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
  }

  it("a new password equal to the current one counts as saved", async () => {
    await saveNewPassword({ code: "same_password", message: "New password should be different from the old password." });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a password the project's rules refuse says so, and stays on the step", async () => {
    await saveNewPassword({ code: "weak_password", message: "Password is known to be weak and easy to guess" });
    expect(await screen.findByText("That password isn't strong enough. Try a different one.")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Save and continue" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("any other refusal of the new password gets the neutral line", async () => {
    await saveNewPassword({ code: "unexpected_failure", message: "boom" });
    expect(await screen.findByText("Something went wrong. Try again.")).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  function usernameField() {
    const field = document.querySelector('input[autocomplete="username"]') as HTMLInputElement | null;
    expect(field).not.toBeNull();
    expect(field!.name).toBe("username");
    expect(field!.value).toBe("thomas@johjoh.com");
    expect(field!.readOnly).toBe(true);
    expect(field!.tabIndex).toBe(-1);
    return field!;
  }

  it("the password step carries the email for password managers, out of the keyboard's way", async () => {
    await typeAndContinue(" Thomas@JohJoh.com ");
    await screen.findByLabelText("Password");
    usernameField();
    expect(screen.getByText(/thomas@johjoh\.com/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change" })).toBeTruthy();
  });

  it("Choose a password carries the email for password managers too", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const user = await toCodeStep();
    await user.type(screen.getByLabelText("6-digit code"), "482913");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByLabelText("New password");
    usernameField();
  });

  it("Change goes back to the start with the email kept", async () => {
    const user = await typeAndContinue("thomas@johjoh.com");
    await user.click(await screen.findByRole("button", { name: "Change" }));
    const input = (await screen.findByLabelText("Email or trip code")) as HTMLInputElement;
    expect(input.value).toBe("thomas@johjoh.com");
  });

  it("a network failure while opening a trip shows 'Something went wrong. Try again.' and the form works again", async () => {
    open.mockRejectedValue(new Error("network"));
    await typeAndContinue("ric-dec26");
    expect(await screen.findByText("Something went wrong. Try again.")).toBeTruthy();
    expect((screen.getByLabelText("Email or trip code") as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a failed code request keeps you on the password step with the same line", async () => {
    ask.mockRejectedValue(new Error("down"));
    const user = await typeAndContinue("thomas@johjoh.com");
    await user.click(await screen.findByRole("button", { name: "Email me a code" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeTruthy();
    expect(screen.getByLabelText("Password")).toBeTruthy();
    expect(screen.queryByText(/Send a new code in/)).toBeNull();
  });

  it("a thrown sign-in error shows the same line", async () => {
    auth.signInWithPassword.mockRejectedValue(new Error("fetch failed"));
    const user = await typeAndContinue("thomas@johjoh.com");
    await user.type(await screen.findByLabelText("Password"), "rightpass1");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Something went wrong. Try again.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sign in" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
