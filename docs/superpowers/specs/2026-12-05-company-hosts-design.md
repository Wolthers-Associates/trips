# Hosts from every office of a company — design

Status: approved by Daniel 2026-12-05 ("and all good", on the proposal below; the company search part added from his follow-up the same day). Short design, small change.

## Why

- **Too many Cooxupés.** sys holds each office, warehouse and buying station of a company as its own company, because their contracts and addresses differ. Today the "Hosted by" list on a visit shows only the people saved under the one office being visited. The person hosting us is often saved under another office ("registered in cooxupé Santos, or guaxupe… Doesn't matter, same company").
- **Offices stay apart.** Daniel doesn't want them grouped in sys: "some of them have different warehouses, purchase stations, and internal market needs them distinct — sales contract are different as well". His rule: "if we have the same name of the company, but different addresses, consider to show the people from the same company as hosts".
- **New hosts get saved.** "For hosts, if we add someone, add them to the company too, saving a new contact."
- **One company, many locations.** "If it's the same company name or fantasy name, add one, and we can see a list of all locations — with the address, so we know the destination. The people can be mixed in."

## Goals

- The company search shows a company once, however many offices it has. Picking it lists all its locations with their addresses, and picking a location sets where the visit goes.
- The "Hosted by" list shows the people of the visited office first, then the people of the company's other offices.
- "+ Add someone" saves a new person as a contact of the visited office in sys and makes them the host.
- The company search hides inactive companies, so retired duplicates stop showing.

## Non-goals and anti-goals

- No company groups (sys's `company_groups` stays unused here) and no merging of companies.
- No change to sys's code. Trips writes contacts to the shared `contacts` table, which sys already reads.
- **Anti-goal:** two unrelated companies must never share hosts because they share a common word ("Cooperativa", "Fazenda").
- **Anti-goal:** adding a host must never create a second contact for an email the office already has.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| sys company groups | Exact, but forces grouping Daniel doesn't want | Rejected by Daniel |
| **Same-name rule** | Automatic, no setup; can miss offices with different names | **Chosen** (Daniel's rule) |
| Staff link offices by hand in trips | Exact, but setup work for every company | Rejected: more work than the problem |

## Design

**The same-name rule:**
- The visited company's **brand word** is the first word of its trading name (`fantasy_name ?? name`), ignoring accents and capitals.
- Another company is the same company when its `name` or `fantasy_name` contains that brand word as a whole word, ignoring accents and capitals.
- Generic first words match nothing but the company itself: Coop, Cooperativa, Fazenda, Sítio, Café, Comercial, Exportadora, and any word under 3 letters (Claude's call).
- Only active companies and active contacts count.

**The host list** (`/api/company-contacts`, used by the visit popover):
- The visited office's people come first.
- Then each other office's people, under a heading with that office's town (the office's name if it has no town).
- Companies show as `fantasy_name ?? name`.
- Picking a host from another office is allowed. `setVisitHostAction` today accepts only the visited office's contacts; it accepts any contact the same rule allows.

**"+ Add someone"** (staff only, in the visit popover):
- It asks for a name (required), and a role, email and phone (optional).
- It saves the person to `contacts` under the **visited office**: `company_id`, `name`, `role` (up to 50 characters), `email`, `phone`, `is_active` true, `created_by` the staff member's user id. It then sets them as the visit's host.
- The email is checked the way sys's `contacts_email_format` check does. sys keeps one contact per email per company, so if the office already has that email, the existing contact becomes the host and the popover says so.
- Every write checks `{ error }`; a failure shows a message, and nothing is half-saved.

**Company search: one row per company, then the location:**
- **Where:** the two host-side searches on the staff calendar, the drawer's company tab (`FindPlacePanel`) and "+ Add a supplier" (`SupplierPanel`). The client search on the new-trip form (buyers) stays as it is (Claude's call: Daniel's request is about hosts).
- **One row:** results that are the same company under the rule above show as one row: the company's name and "{n} locations". The name shown is the shortest trading name among its offices, usually the plain one ("Cooxupé") (Claude's call). A company with one office shows as today.
- **The locations:** picking the row lists the company's offices among the results; typing the company's name finds them all, and host searches return up to 50 results so none are cut off (Claude's call: one search per keystroke, not one per company found). Each shows its trading name if it differs from the row's, its address, and its town and state, so it's clear where the visit goes. They're sorted by town.
- **Sites inside one office** (sys `company_locations`: a farm, a mill) stay where they are today: after picking, the visit popover's "Visit another site…" still lists them.
- **Picking a location** does exactly what picking a company does today: that office becomes the visit's company, and its place.
- **Inactive companies:** `trip_search_companies` gains `and c.is_active`. The SQL goes to Daniel to paste.
- **Not changed:** the suggested-suppliers list (ranked from sys contracts) keeps one row per office, because its bags and contracts belong to each office (Claude's call).

## Constraints

- Colours only from the `cal-*` tokens; tap targets `[@media(hover:none)]:min-h-11`.
- Server actions in a "use server" file, messages in `MESSAGES`.
- Tests use the `fakeAdmin` double; no real database.

## Left to the builder

- Where the rule's matching runs: in SQL or in the route after a broad name search.
- The form's layout in the popover and its copy, in the app's voice.
