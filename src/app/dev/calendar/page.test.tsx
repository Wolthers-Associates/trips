import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import DevCalendarPage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("/dev/calendar", () => {
  it("is not found in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevCalendarPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
