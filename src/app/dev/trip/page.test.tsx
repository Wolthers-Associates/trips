import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("server-only", () => ({}));

import DevTripPage from "./page";

afterEach(() => vi.unstubAllEnvs());

describe("/dev/trip", () => {
  it("is not found in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(DevTripPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
