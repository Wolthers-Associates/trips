import { describe, expect, it } from "vitest";
import { validateCreateTrip, type CreateTripInput } from "./validate";

const valid: CreateTripInput = {
  title: "Joh Joh origin trip",
  clientIds: ["c1"],
  staffIds: [],
  travellers: [],
  startDate: "2027-07-06",
  endDate: "2027-07-09",
  startPlace: { label: "Santos", lat: -23.96, lng: -46.33 },
  endPlace: null,
};

describe("validateCreateTrip", () => {
  it("needs only title, client, dates and a start point", () => {
    expect(validateCreateTrip(valid)).toEqual({ ok: true, value: valid });
  });

  it("reports each missing required field", () => {
    const result = validateCreateTrip({ ...valid, title: "  ", clientIds: [], endDate: "2027-07-01", startPlace: null as never });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["clientIds", "endDate", "startPlace", "title"]);
  });

  it("rejects a malformed custom key", () => {
    const result = validateCreateTrip({ ...valid, key: "joh jul" });
    expect(result.ok).toBe(false);
  });

  it("uppercases and trims a custom key", () => {
    const result = validateCreateTrip({ ...valid, key: " joh-jul27 " });
    expect(result.ok && result.value.key).toBe("JOH-JUL27");
  });
});
