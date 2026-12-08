"use server";

import { requireStaff } from "@/lib/auth/viewer";
import { streetLine } from "@/lib/companies/address";
import { searchCompanies, type CompanyHit } from "@/lib/companies/search";
import { addressProblem, cleanAddress, parsePin, sameAsNew, TRADING_ROLES, type NewCompanyForm, type NewSiteForm } from "@/lib/companies/new-company";
import { geocode, placeOfCompany } from "@/lib/geo/locate";
import { replanFor } from "@/lib/planner/replan-scope";
import { createAdminClient } from "@/lib/supabase/admin";
import { attempt, revalidateTrip, touchPlan, type ActionResult } from "./action-helpers";

const orNull = (v: string) => v || null;

// Staff only. A new company in sys, from the short form: the same row sys's own "new company" makes (name,
// trading name, role, address, active, a company not a person). The same name in the same town is the company
// already there, which comes back instead of a second one. Its map position is found when it's first visited.
export async function createCompanyAction(form: NewCompanyForm): Promise<ActionResult<{ company: CompanyHit; existed: boolean }>> {
  return attempt(async () => {
    await requireStaff();
    const f = cleanAddress(form);
    const problem = addressProblem(f) ?? (f.fantasyName.length > 200 ? "ADDRESS_TOO_LONG" : null);
    if (problem) throw new Error(problem === "NEEDS_NAME" ? "COMPANY_NEEDS_NAME" : problem);
    if (!(f.role in TRADING_ROLES)) throw new Error("BAD_ROLE");

    const twins = await searchCompanies(f.name, "any", 50);
    const twin = twins.find((c) => sameAsNew(c, { name: f.name, fantasyName: f.fantasyName, town: f.town }));
    if (twin) return { company: twin, existed: true };

    const { data, error } = await createAdminClient()
      .from("companies")
      .insert({
        name: f.name,
        fantasy_name: orNull(f.fantasyName),
        trading_roles: TRADING_ROLES[f.role],
        is_active: true,
        person_type: "J",
        street: orNull(f.street),
        street_number: orNull(f.number),
        neighbourhood: orNull(f.area),
        zip_code: orNull(f.zip),
        city: f.town,
        state: orNull(f.state),
        country: f.country || "Brazil",
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`Could not create the company: ${error?.message ?? "no row"}`);
    return {
      existed: false,
      company: {
        id: data.id,
        name: f.name,
        fantasyName: orNull(f.fantasyName),
        city: f.town,
        state: orNull(f.state),
        country: f.country || "Brazil",
        address: streetLine({ street: f.street, street_number: f.number, neighbourhood: f.area }),
        lat: null,
        lng: null,
        individual: false,
      },
    };
  });
}

// Staff only. A new site of a visit's company (a farm, a mill, a warehouse) in sys, and the visit moved there.
// A site needs its spot on the map: the pin when given, else the address if Google pins it, else the place
// by the site's name in its town on Google Places. Never the town centre: that would pass for the address.
export async function createSiteAction(itemId: string, form: NewSiteForm): Promise<ActionResult> {
  return attempt(async () => {
    await requireStaff();
    const f = cleanAddress(form);
    const problem = addressProblem(f);
    if (problem) throw new Error(problem === "NEEDS_NAME" ? "SITE_NEEDS_NAME" : problem);
    const pinned = f.pin ? parsePin(f.pin) : null;
    if (f.pin && !pinned) throw new Error("BAD_PIN");

    const admin = createAdminClient();
    const { data: item } = await admin.from("trip_plan_items").select("trip_id, group_id, day, company_id, kind").eq("id", itemId).single();
    if (!item?.company_id || item.kind !== "visit") throw new Error("ITEM_NOT_FOUND");

    const street = f.street ? streetLine({ street: f.street, street_number: f.number, neighbourhood: f.area }) : null;
    const country = f.country || "Brazil";
    let point = pinned;
    if (!point && street) {
      const found = await geocode([street, f.town, f.state, country].filter(Boolean).join(", "));
      point = found?.exact ? found : null;
    }
    if (!point) point = await placeOfCompany({ name: f.name, fantasyName: null, city: f.town, state: orNull(f.state) }, null);
    if (!point) throw new Error("SITE_NOT_ON_MAP");

    const { data: site, error } = await admin
      .from("company_locations")
      .insert({
        company_id: item.company_id,
        name: f.name,
        address_line1: street,
        city: f.town,
        state_province: orNull(f.state),
        postal_code: orNull(f.zip),
        country,
        latitude: point.lat,
        longitude: point.lng,
        is_headquarters: false,
        is_active: true,
      })
      .select("id")
      .single();
    if (error || !site) throw new Error(`Could not save the site: ${error?.message ?? "no row"}`);

    const { error: moveError } = await admin
      .from("trip_plan_items")
      .update({ company_location_id: site.id, lat: point.lat, lng: point.lng, town: f.town, location_precision: "address" })
      .eq("id", itemId);
    if (moveError) throw new Error(`Could not move the visit: ${moveError.message}`);
    await replanFor(item.trip_id, item.group_id, ["visit"], [item.day]);
    await touchPlan(item.trip_id);
    await revalidateTrip(item.trip_id);
  });
}
