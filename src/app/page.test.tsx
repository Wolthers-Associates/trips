import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Viewer } from "@/lib/auth/viewer";

vi.mock("@/lib/auth/viewer", () => ({ getViewer: vi.fn() }));
vi.mock("@/lib/auth/client-access", () => ({ clientAccess: vi.fn() }));
vi.mock("@/lib/trips/dashboard", () => ({ loadDashboard: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));
vi.mock("@/components/dashboard/Dashboard", () => ({ default: vi.fn(() => <div data-testid="dashboard" />) }));
vi.mock("@/components/shell/AppBar", () => ({ default: vi.fn(() => null) }));

import { redirect } from "next/navigation";
import Dashboard from "@/components/dashboard/Dashboard";
import { clientAccess } from "@/lib/auth/client-access";
import { getViewer } from "@/lib/auth/viewer";
import { loadDashboard } from "@/lib/trips/dashboard";
import Home from "./page";

const viewer = vi.mocked(getViewer);
const access = vi.mocked(clientAccess);
const load = vi.mocked(loadDashboard);
const client: Viewer = { kind: "client", userId: "u2", email: "thomas@johjoh.com" };

beforeEach(() => {
  vi.clearAllMocks();
  load.mockResolvedValue([]);
});

describe("the main page", () => {
  it("sends a public visitor to sign in", async () => {
    viewer.mockResolvedValue({ kind: "public" });
    await expect(Home()).rejects.toThrow("NEXT_REDIRECT");
    expect(redirect).toHaveBeenCalledWith("/login");
    expect(load).not.toHaveBeenCalled();
  });

  it("a client on no trip sees 'You're not on any trips yet', and no trips are read", async () => {
    viewer.mockResolvedValue(client);
    access.mockResolvedValue(null);
    render(await Home());
    expect(screen.getByText("You're not on any trips yet")).toBeInTheDocument();
    expect(access).toHaveBeenCalledWith("thomas@johjoh.com");
    expect(load).not.toHaveBeenCalled();
    expect(Dashboard).not.toHaveBeenCalled();
  });

  it("a client's trips are read by exactly their trip ids, and shown as a client's", async () => {
    viewer.mockResolvedValue(client);
    access.mockResolvedValue({ tripIds: ["t1"], companyIds: [], name: "Thomas" });
    render(await Home());
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]).toEqual([["t1"]]);
    expect(vi.mocked(Dashboard).mock.calls[0][0]).toMatchObject({ audience: "client" });
  });

  it("staff read every trip", async () => {
    viewer.mockResolvedValue({ kind: "staff", profileId: "u1", name: "Daniel Wolthers", email: "daniel@wolthers.com" });
    render(await Home());
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0]).toEqual([]);
    expect(access).not.toHaveBeenCalled();
    expect(vi.mocked(Dashboard).mock.calls[0][0].audience).toBeUndefined();
  });
});
