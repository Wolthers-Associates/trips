import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { johJohTrip } from "@/test/trip-fixture";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: vi.fn() }));
vi.mock("@/lib/auth/client-access", () => ({ clientAccess: vi.fn() }));
vi.mock("@/lib/trips/keys", () => ({ decodeKeyParam: (k: string) => k, resolveTripKey: vi.fn() }));
vi.mock("@/lib/trips/load", () => ({ loadTripView: vi.fn() }));
vi.mock("@/lib/suppliers/suggest", () => ({ suppliersForTrip: vi.fn(async () => []), tripCountry: vi.fn(async () => "Brazil") }));
vi.mock("@/lib/weather/trip-weather", () => ({ tripWeather: vi.fn(async () => ({})) }));
vi.mock("@/components/shell/AppBar", () => ({ default: () => null }));
vi.mock("@/components/shell/VisitorBar", () => ({ default: () => null }));
vi.mock("@/components/calendar/CalendarPage", () => ({ default: vi.fn(() => null) }));

import CalendarPage from "@/components/calendar/CalendarPage";
import { getViewer } from "@/lib/auth/viewer";
import { resolveTripKey } from "@/lib/trips/keys";
import { loadTripView } from "@/lib/trips/load";
import TripCalendarPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(resolveTripKey).mockResolvedValue({ tripId: "t1", canonicalKey: "JOH-JUL27", isAlias: false });
  vi.mocked(getViewer).mockResolvedValue({ kind: "staff", profileId: "u1", name: "Daniel Wolthers", email: "daniel@wolthers.com" });
});

describe("the trip calendar page", () => {
  it("works out the trip's clock on the server and hands it to the calendar", async () => {
    vi.mocked(loadTripView).mockResolvedValue(johJohTrip({ startPlace: { label: "Amsterdam", lat: 52.37, lng: 4.9 } }));
    render(await TripCalendarPage({ params: Promise.resolve({ key: "JOH-JUL27" }) }));
    expect(vi.mocked(CalendarPage).mock.calls[0][0]).toMatchObject({ timeZone: "Europe/Amsterdam", isStaff: true });
  });
});
