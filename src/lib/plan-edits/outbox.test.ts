import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discardFailed, flush, getState, newItemId, NoAnswer, PATIENCE_MS, resetOutbox, retryFailed, savePlan, settle } from "./outbox";
import type { EditCall, EditResult } from "./types";

// The server, for these tests: what it holds, and whether there is a signal.
let sent: EditCall[];
let signal: boolean;
let answer: (edit: EditCall) => EditResult | Promise<EditResult>;
const send = async (edit: EditCall) => {
  if (!signal) throw new NoAnswer();
  sent.push({ name: edit.name, args: edit.args } as EditCall);
  return answer(edit);
};
const stored = () => Object.keys(localStorage).filter((k) => k.startsWith("plan-edit:"));
const remove = (id: string) => savePlan("K", "deleteItem", [id], `Delete ${id}`);

beforeEach(() => {
  sent = [];
  signal = true;
  answer = () => ({ ok: true });
  resetOutbox(send);
});
afterEach(() => vi.useRealTimers());

describe("the outbox", () => {
  it("saves at once when there is a signal, and leaves nothing behind", async () => {
    expect(await remove("a")).toEqual({ ok: true });
    expect(sent).toEqual([{ name: "deleteItem", args: ["a"] }]);
    expect(stored()).toEqual([]);
  });

  it("keeps an edit on the device with no signal, and sends them in order when it's back", async () => {
    signal = false;
    expect(await remove("a")).toMatchObject({ ok: true, queued: true });
    expect(await savePlan("K", "moveItem", ["b", "2026-12-17", 600], "Move b")).toMatchObject({ queued: true });
    expect(getState().offline).toBe(true);
    expect(stored()).toHaveLength(2);

    signal = true;
    await flush();
    expect(sent.map((e) => e.args[0])).toEqual(["a", "b"]);
    expect(stored()).toEqual([]);
    expect(getState()).toMatchObject({ offline: false, arrived: 1 });
  });

  it("still has them after the page was closed", async () => {
    signal = false;
    await remove("a");
    resetOutbox(send); // a new page: only localStorage is left
    signal = true;
    await flush();
    expect(sent).toEqual([{ name: "deleteItem", args: ["a"] }]);
  });

  it("doesn't keep the form waiting on a weak signal: the edit goes on by itself", async () => {
    vi.useFakeTimers();
    let finish = (_: EditResult) => {};
    answer = () => new Promise((r) => (finish = r));
    const saving = remove("a");
    await vi.advanceTimersByTimeAsync(PATIENCE_MS);
    expect(await saving).toMatchObject({ ok: true, queued: true });
    expect(stored()).toHaveLength(1);
    finish({ ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(stored()).toEqual([]);
    expect(getState().arrived).toBe(1);
  });

  it("tells the open form when the server refuses, and keeps nothing", async () => {
    answer = () => ({ ok: false, error: "Ends before it starts." });
    expect(await remove("a")).toEqual({ ok: false, error: "Ends before it starts." });
    expect(getState().edits).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it("keeps a refused edit that had waited, to try again or drop, and sends the ones after it", async () => {
    signal = false;
    await remove("a");
    await remove("b");
    signal = true;
    answer = (e) => (e.args[0] === "a" ? { ok: false, error: "No." } : { ok: true });
    await flush();
    expect(getState().edits.filter((e) => e.state === "failed").map((e) => [e.label, e.error])).toEqual([["Delete a", "No."]]);
    expect(stored()).toHaveLength(1);

    answer = () => ({ ok: true });
    retryFailed();
    await flush();
    expect(stored()).toEqual([]);

    signal = false;
    await remove("c");
    signal = true;
    answer = () => ({ ok: false, error: "No." });
    await flush();
    discardFailed();
    expect(stored()).toEqual([]);
  });

  it("tries again when the server had a bad moment", async () => {
    signal = false;
    await remove("a");
    signal = true;
    answer = () => ({ ok: false, error: "Something went wrong.", code: "UNEXPECTED" });
    await flush();
    expect(getState().edits[0].state).toBe("waiting");
    answer = () => ({ ok: true });
    await flush();
    expect(stored()).toEqual([]);
  });

  it("draws a saved edit until the plan comes back with it", async () => {
    await remove("a");
    expect(getState().edits.map((e) => e.state)).toEqual(["sent"]);
    settle("OTHER");
    expect(getState().edits).toHaveLength(1);
    settle("K");
    expect(getState().edits).toEqual([]);
  });

  it("works with storage blocked, while the page is open", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    signal = false;
    await remove("a");
    signal = true;
    await flush();
    expect(sent).toHaveLength(1);
    spy.mockRestore();
  });

  it("makes ids the server accepts", () => {
    expect(newItemId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe("over the network", () => {
  const respond = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })));
  beforeEach(() => resetOutbox());
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the edit when signed out, and says so", async () => {
    respond(401, { error: "Sign in to save" });
    expect(await remove("a")).toMatchObject({ queued: true });
    expect(getState().signIn).toBe(true);
    expect(stored()).toHaveLength(1);
  });

  it("isn't fooled by a Wi-Fi login page answering for the server", async () => {
    respond(200, "<html>Welcome to Hotel Wi-Fi</html>");
    expect(await remove("a")).toMatchObject({ queued: true });
    expect(stored()).toHaveLength(1);
  });
});
