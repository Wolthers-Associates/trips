// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ count: vi.fn(), clearNotes: vi.fn(), notes: vi.fn() }));
vi.mock("@/lib/notes/recording-queue", () => ({ recordingsOnDevice: h.count }));
vi.mock("@/lib/notes/note-store", () => ({ clearSavedNotes: h.clearNotes, notesOnDevice: h.notes }));

import SignOutForm from "./SignOutForm";

const DRAFT = "trips:note-draft:0123456789abcdef:new:i1";
let submit: ReturnType<typeof vi.spyOn>;
let confirm: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(DRAFT, "{}");
  submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
  confirm = vi.fn();
  vi.stubGlobal("confirm", confirm);
  h.count.mockReset();
  h.clearNotes.mockReset();
  h.clearNotes.mockResolvedValue(undefined);
  h.notes.mockReset();
  h.notes.mockResolvedValue(0);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const signOut = () => {
  if (!screen.queryByRole("button", { name: "Sign out" })) {
    render(
      <SignOutForm>
        <button type="submit">Sign out</button>
      </SignOutForm>,
    );
  }
  fireEvent.submit(screen.getByRole("button", { name: "Sign out" }).closest("form")!);
};

describe("SignOutForm", () => {
  it("with no recordings waiting, clears the drafts and signs out without asking", async () => {
    h.count.mockResolvedValue(0);
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it("sign-out calls clearSavedNotes alongside clearAllDrafts, and a failing clear doesn't stop it", async () => {
    h.count.mockResolvedValue(0);
    h.clearNotes.mockRejectedValue(new Error("NO_STORAGE"));
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(h.clearNotes).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it("with recordings waiting, asks first; Cancel keeps you signed in, drafts and all", async () => {
    h.count.mockResolvedValue(2);
    confirm.mockReturnValue(false);
    signOut();
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        "2 recordings from this phone haven't uploaded yet. They stay on this phone until you sign in again. Sign out anyway?",
      ),
    );
    expect(submit).not.toHaveBeenCalled();
    expect(localStorage.getItem(DRAFT)).toBe("{}");
  });

  it("signs out when you say so, and asks about one recording in the singular", async () => {
    h.count.mockResolvedValue(1);
    confirm.mockReturnValue(true);
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledWith(
      "1 recording from this phone hasn't uploaded yet. It stays on this phone until you sign in again. Sign out anyway?",
    );
    expect(localStorage.getItem(DRAFT)).toBeNull();
  });

  it("can ask again after Cancel", async () => {
    h.count.mockResolvedValue(1);
    confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
    signOut();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("signs out without asking when the phone can't say what's waiting", async () => {
    h.count.mockRejectedValue(new Error("NO_STORAGE"));
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("signs out when the phone can't show the question, and can sign out again after", async () => {
    h.count.mockResolvedValue(2);
    confirm.mockImplementation(() => {
      throw new Error("dialogs blocked");
    });
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(localStorage.getItem(DRAFT)).toBeNull();
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
  });

  it("signs out without asking when the check takes over 2 seconds", async () => {
    vi.useFakeTimers();
    h.count.mockReturnValue(new Promise(() => {}));
    signOut();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(submit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("a second tap while it checks doesn't ask twice", async () => {
    let answer: (n: number) => void = () => {};
    h.count.mockReturnValue(new Promise<number>((resolve) => (answer = resolve)));
    confirm.mockReturnValue(true);
    signOut();
    signOut();
    answer(3);
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(h.count).toHaveBeenCalledTimes(1);
  });
});

describe("SignOutForm: notes waiting on this device", () => {
  it("asks about notes that haven't uploaded, in the singular and the plural", async () => {
    h.count.mockResolvedValue(0);
    h.notes.mockResolvedValue(1);
    confirm.mockReturnValue(false);
    signOut();
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        "1 note from this device hasn't uploaded yet. It stays on this device until you sign in again. Sign out anyway?",
      ),
    );
    h.notes.mockResolvedValue(3);
    signOut();
    await waitFor(() =>
      expect(confirm).toHaveBeenLastCalledWith(
        "3 notes from this device haven't uploaded yet. They stay on this device until you sign in again. Sign out anyway?",
      ),
    );
    expect(submit).not.toHaveBeenCalled();
    expect(h.clearNotes).not.toHaveBeenCalled();
    expect(localStorage.getItem(DRAFT)).toBe("{}");
  });

  it("asks one question about notes and recordings together", async () => {
    h.count.mockResolvedValue(2);
    h.notes.mockResolvedValue(1);
    confirm.mockReturnValue(false);
    signOut();
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        "1 note and 2 recordings from this device haven't uploaded yet. They stay on this device until you sign in again. Sign out anyway?",
      ),
    );
    h.count.mockResolvedValue(1);
    h.notes.mockResolvedValue(4);
    confirm.mockReturnValue(true);
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenLastCalledWith(
      "4 notes and 1 recording from this device haven't uploaded yet. They stay on this device until you sign in again. Sign out anyway?",
    );
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("counts notes and recordings at the same time, each under the same 2 seconds", async () => {
    vi.useFakeTimers();
    h.count.mockResolvedValue(1);
    h.notes.mockReturnValue(new Promise(() => {}));
    confirm.mockReturnValue(true);
    signOut();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(confirm).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    // Notes couldn't say in time: the question covers what is known.
    expect(confirm).toHaveBeenCalledWith(
      "1 recording from this phone hasn't uploaded yet. It stays on this phone until you sign in again. Sign out anyway?",
    );
    expect(h.count).toHaveBeenCalledTimes(1);
    expect(h.notes).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("signs out without asking when the device can't say how many notes wait", async () => {
    h.count.mockResolvedValue(0);
    h.notes.mockRejectedValue(new Error("NO_STORAGE"));
    signOut();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(confirm).not.toHaveBeenCalled();
  });

  it("waits for the uploaded copies to go before the page leaves", async () => {
    h.count.mockResolvedValue(0);
    let cleared: () => void = () => {};
    h.clearNotes.mockReturnValue(new Promise<void>((resolve) => (cleared = resolve)));
    signOut();
    await waitFor(() => expect(h.clearNotes).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(submit).not.toHaveBeenCalled();
    cleared();
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
  });

  it("never hangs on clearing them: after 2 seconds it signs out all the same", async () => {
    vi.useFakeTimers();
    h.count.mockResolvedValue(0);
    h.clearNotes.mockReturnValue(new Promise(() => {}));
    signOut();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.clearNotes).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(submit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});
