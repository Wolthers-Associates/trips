import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ viewer: vi.fn(), remove: vi.fn(), move: vi.fn() }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: h.viewer }));
vi.mock("@/app/trips/[key]/block-actions", () => ({ deleteItemAction: h.remove }));
vi.mock("@/app/trips/[key]/actions", () => ({ moveItemAction: h.move }));

import type { NextRequest } from "next/server";
import { ITEM_GONE, UNEXPECTED } from "@/lib/plan-edits/messages";
import { POST } from "./route";

const post = (body: unknown, origin: string | null = "https://trips.wolthers.com") =>
  POST(new Request("https://trips.wolthers.com/api/plan-edits", { method: "POST", headers: { host: "trips.wolthers.com", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) }) as NextRequest);

beforeEach(() => {
  vi.clearAllMocks();
  h.viewer.mockResolvedValue({ kind: "staff" });
  h.remove.mockResolvedValue({ ok: true });
});

describe("POST /api/plan-edits", () => {
  it("runs the edit", async () => {
    expect(await (await post({ name: "deleteItem", args: ["i1"] })).json()).toEqual({ ok: true });
    expect(h.remove).toHaveBeenCalledWith("i1");
  });

  it("is for signed-in staff, from our own pages", async () => {
    for (const kind of ["public", "client"]) {
      h.viewer.mockResolvedValueOnce({ kind });
      expect((await post({ name: "deleteItem", args: ["i1"] })).status).toBe(401);
    }
    expect((await post({ name: "deleteItem", args: ["i1"] }, "https://evil.example")).status).toBe(403);
    expect((await post({ name: "deleteItem", args: ["i1"] }, null)).status).toBe(403);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("knows only the plan's edits", async () => {
    for (const body of [null, { name: "deleteTrip", args: [] }, { name: "constructor", args: [] }, { name: "deleteItem", args: "i1" }]) expect((await post(body)).status).toBe(400);
  });

  it("counts an item that is already gone as deleted, but not as moved", async () => {
    h.remove.mockResolvedValue({ ok: false, error: ITEM_GONE });
    h.move.mockResolvedValue({ ok: false, error: ITEM_GONE });
    expect(await (await post({ name: "deleteItem", args: ["i1"] })).json()).toEqual({ ok: true });
    expect(await (await post({ name: "moveItem", args: ["i1", "2026-12-17", 600] })).json()).toMatchObject({ ok: false, code: "GONE" });
  });

  it("marks a failure that may pass, so the phone tries again", async () => {
    h.remove.mockResolvedValue({ ok: false, error: UNEXPECTED });
    expect(await (await post({ name: "deleteItem", args: ["i1"] })).json()).toMatchObject({ ok: false, code: "UNEXPECTED" });
  });
});
