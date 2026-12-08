import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";
import type { CompanyHit } from "@/lib/companies/search";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { locateCompany } from "./locate";

const company = (p: Partial<CompanyHit>): CompanyHit => ({
  id: "c1", name: "Cooxupé", fantasyName: null, city: null, state: null, country: null, address: null, lat: null, lng: null, individual: false, ...p,
});
const geocodeOk = (lat: number, lng: number) =>
  vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "OK", results: [{ geometry: { location: { lat, lng }, location_type: "ROOFTOP" } }] }) });

afterEach(() => vi.unstubAllGlobals());

describe("locateCompany", () => {
  it("uses stored coordinates without geocoding", async () => {
    h.admin = fakeAdmin({ company_locations: [] }).client;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await locateCompany(company({ lat: -21.3, lng: -46.7, city: "Guaxupé" }))).toEqual({
      lat: -21.3, lng: -46.7, town: "Guaxupé", precision: "address",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("prefers the chosen company location", async () => {
    h.admin = fakeAdmin({
      company_locations: [{ id: "loc1", company_id: "c1", latitude: -21.5, longitude: -45.4, city: "Varginha", is_headquarters: false }],
    }).client;
    vi.stubGlobal("fetch", vi.fn());
    expect(await locateCompany(company({ lat: -21.3, lng: -46.7 }), { locationId: "loc1" })).toEqual({
      lat: -21.5, lng: -45.4, town: "Varginha", precision: "address",
    });
  });

  it("geocodes an address in Brazil and saves it on the company", async () => {
    const fake = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] });
    h.admin = fake.client;
    const fetchMock = geocodeOk(-21.31, -46.71);
    vi.stubGlobal("fetch", fetchMock);
    const result = await locateCompany(company({ address: "Rua Manoel Joaquim 1", city: "Guaxupé", state: "MG" }));
    expect(result).toEqual({ lat: -21.31, lng: -46.71, town: "Guaxupé", precision: "address" });
    expect(String(fetchMock.mock.calls[0][0])).toContain("region=br");
    expect(fake.calls.find((c) => c.table === "companies" && c.op === "update")?.payload).toEqual({ latitude: -21.31, longitude: -46.71 });
  });

  it("falls back to the city centre without saving it", async () => {
    const fake = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] });
    h.admin = fake.client;
    vi.stubGlobal("fetch", geocodeOk(-21.3, -46.7));
    expect(await locateCompany(company({ city: "Guaxupé", state: "MG" }))).toMatchObject({ precision: "city", town: "Guaxupé" });
    expect(fake.calls.some((c) => c.op === "update")).toBe(false);
  });

  it("returns null with nothing to go on", async () => {
    h.admin = fakeAdmin({ company_locations: [] }).client;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await locateCompany(company({}))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("finds a company whose address Google can't pin by its name on Google Places, without saving that to sys", async () => {
    const fake = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] });
    h.admin = fake.client;
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes("places:searchText")
          ? { places: [
              { id: "x", displayName: { text: "Cooxupé Armazém" }, location: { latitude: -21.0, longitude: -46.0 }, addressComponents: [{ longText: "Monte Santo de Minas", types: ["locality"] }] },
              { id: "y", displayName: { text: "Cooxupé" }, location: { latitude: -21.31, longitude: -46.73 }, addressComponents: [{ longText: "Guaxupé", types: ["locality"] }] },
            ] }
          : { status: "OK", results: [{ partial_match: true, geometry: { location: { lat: -21.3, lng: -46.7 }, location_type: "GEOMETRIC_CENTER" } }] },
    })));
    const result = await locateCompany(company({ name: "COOP. REG. DOS CAFEIC. GUAXUPE", fantasyName: "COOXUPE", address: "Rod. BR 146, 100, Japy", city: "Guaxupe", state: "MG" }));
    expect(result).toEqual({ lat: -21.31, lng: -46.73, town: "Guaxupe", precision: "address" });
    expect(fake.calls.some((c) => c.table === "companies" && c.op === "update")).toBe(false);
  });

  const places = (list: { name: string; town: string; types?: string[] }[]) =>
    vi.fn().mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url.includes("places:searchText")
          ? { places: list.map((p, i) => ({ id: `p${i}`, displayName: { text: p.name }, types: p.types ?? [], location: { latitude: -21.31, longitude: -46.73 }, addressComponents: [{ longText: p.town, types: ["locality"] }] })) }
          : { status: "OK", results: [{ geometry: { location: { lat: -21.3, lng: -46.7 }, location_type: "APPROXIMATE" } }] },
    }));

  it("takes no hotel, restaurant or town hall that carries the company's name", async () => {
    h.admin = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] }).client;
    vi.stubGlobal("fetch", places([{ name: "Hotel Cooxupé", town: "Guaxupé", types: ["lodging"] }, { name: "Restaurante da Cooxupé", town: "Guaxupé", types: ["restaurant", "food"] }]));
    expect(await locateCompany(company({ name: "COOXUPE", city: "Guaxupé" }))).toMatchObject({ precision: "city" });
  });

  it("matches the brand as a whole word only", async () => {
    h.admin = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] }).client;
    vi.stubGlobal("fetch", places([{ name: "Cooxupéx Transportes", town: "Guaxupé" }]));
    expect(await locateCompany(company({ name: "COOXUPE", city: "Guaxupé" }))).toMatchObject({ precision: "city" });
  });

  it("doesn't search for a company named after its own town", async () => {
    h.admin = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] }).client;
    const fetchMock = places([{ name: "Guaxupé Café", town: "Guaxupé" }]);
    vi.stubGlobal("fetch", fetchMock);
    expect(await locateCompany(company({ name: "Guaxupé Café Ltda", city: "Guaxupé" }))).toMatchObject({ precision: "city" });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("places:searchText"))).toBe(false);
  });

  it("does not save a vague or partial match to sys", async () => {
    const fake = fakeAdmin({ company_locations: [], companies: [{ id: "c1" }] });
    h.admin = fake.client;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "OK", results: [{ partial_match: true, geometry: { location: { lat: -21.3, lng: -46.7 }, location_type: "APPROXIMATE" } }] }),
    }));
    const result = await locateCompany(company({ address: "Fazenda Boa Vista, zona rural", city: "Guaxupé" }));
    expect(result).toMatchObject({ precision: "city" });
    expect(fake.calls.some((c) => c.op === "update")).toBe(false);
  });
});
