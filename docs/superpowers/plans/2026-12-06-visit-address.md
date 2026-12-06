# A visit's address, read from sys and fixed in a dialog: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trips reads a company's address from sys's street fields. A company visit's panel gets an Add/Edit address link that opens a centered dialog, which saves the address to sys and moves the visit.

**Architecture:**
- One helper, `streetLine`, builds a company's address line from sys's `street`, `street_number` and `neighbourhood` (falling back to the old `address` column). Every place trips reads a company address uses it.
- A staff-only GET route loads a company's address for the dialog.
- A server action saves it to `companies`, geocodes it and moves the visit.
- The calendar's visit panel opens the dialog. DndCalendar hands the panel the refreshed item after a save.

**Tech Stack:** Next 16 App Router (server actions), React 19, Tailwind 4 (`cal-*` tokens), Supabase admin client, vitest 4 + Testing Library + jsdom, Google Geocoding (`geocode()` in `src/lib/geo/locate.ts`).

**Spec:** `docs/superpowers/specs/2026-12-06-visit-address-design.md`

## Global Constraints

- Work on branch `feat/visit-address` (made from main). Do not push.
- Show companies as `fantasy_name ?? name` (use `companyDisplayName` from `src/lib/companies/display.ts`).
- No SQL and no migrations. Never write sys's old `companies.address` column.
- A `"use server"` file exports only `export async function …` declarations, never `export type {…}`, `export {…}` or `export *`; `src/app/use-server-exports.test.ts` guards this. Shared types live in `src/lib/companies/address.ts`.
- Every button and input on touch screens has `[@media(hover:none)]:min-h-11`.
- Exact copy (only these strings):
  - Links: `Add address`, `Edit address`.
  - Dialog title: `Address of {visit name}`. Sub-line: `From sys. Contracts print this address too.`
  - Field labels: `Street`, `No.`, `Area`, `ZIP`, `Town`, `State`, `Country`.
  - Buttons: `Cancel` (`Close` after a save that keeps the dialog open), `Save and move` (`Saving…` while saving), `Try again`.
  - Loading and load failure: `Loading address…`, `Couldn't load the address.`
  - After a save: `Saved to sys. Google couldn't find the exact spot, so the visit is at the centre of {town}.` and `Saved to sys. Google couldn't find this address or town, so the visit hasn't moved.`
  - Network failure: `Couldn't reach the server. Try again.`
  - Server messages: `Give at least the town.`, `One of the lines is too long. Shorten it and save again.`
- Line limits (characters, after trimming): street 200, number 20, area 100, zip 20, town 100, state 50, country 60.
- Commands:
  - Tests: `npx vitest run <file>`; the whole suite with `npx vitest run`.
  - Types: `npx tsc --noEmit`.
- Git:
  - Stage only the files you changed, by path. Never `git add -A` or `git add .`.
  - Never `git stash`. Never commit `.impeccable/`.
  - End commit messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A visit moved to "another site" (`company_location_id` set) whose address is then saved.** It moves to the saved address and its site is cleared, so the old site doesn't keep winning. Test in Task 2.
2. **A Town of only spaces.** Treated as empty: Save stays disabled in the dialog, and the action refuses it with `Give at least the town.` and writes nothing. Tests in Tasks 2 and 3.
3. **Save pressed twice quickly.** The button is disabled while saving, so only one save runs. Test in Task 3.
4. **The pinned supplier card (`fixed z-50`, portaled to `<body>`) is open beside the visit.** The dialog is portaled to `<body>` at `z-[60]`, so it sits above the card and isn't trapped under the panel's `z-40`. Test in Task 3.
5. **A company whose `street` is empty but whose old `address` column has text.** The dialog's Street is filled from the old column, so nothing typed before is lost. Test in Task 2 (route).

---

### Task 1: Read sys's street fields wherever trips reads a company address

**Files:**
- Create: `src/lib/companies/address.ts`, `src/lib/companies/address.test.ts`
- Modify: `src/lib/companies/search.ts` (the second read, after the RPC)
- Modify: `src/lib/companies/offices.ts` (the visited office's select)
- Modify: `src/app/trips/[key]/actions.ts` (`addVisit`'s select and its `locateCompany` call)
- Modify: `src/lib/planner/plan-trip.ts` (the `companies` select and `toHit`)
- Test: `src/lib/companies/search.test.ts`, `src/lib/companies/offices.test.ts`, `src/app/trips/[key]/block-actions.test.ts`, `src/lib/planner/plan-trip.test.ts`

**Interfaces:**
- Produces:
  - `streetLine(row: { street?: string | null; street_number?: string | null; neighbourhood?: string | null; address?: string | null }): string | null` in `src/lib/companies/address.ts`.
  - `STREET_COLUMNS = "street, street_number, neighbourhood"`, exported from the same file, for selects.
  - `CompanyHit.address` (unchanged type) now holds `streetLine(...)`.

- [ ] **Step 1: Write the failing tests for `streetLine`** in `src/lib/companies/address.test.ts`, `describe("streetLine")`:
  - `it("joins street, number and area")`: `{ street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy" }` → `"Rod. BR 146, 100, Japy"`.
  - `it.each(["S/N", "SN", "s/n", "S.N.", " s/n "])("leaves out a number of %s")`: street `"Rodovia SP, KM 205"`, number = the case, neighbourhood `"Chácara Cafecran"` → `"Rodovia SP, KM 205, Chácara Cafecran"`.
  - `it("uses the old address column when street is empty")`: `{ street: "  ", address: "Rua Manoel Joaquim 1" }` → `"Rua Manoel Joaquim 1"`.
  - `it("prefers the street fields over the old column")`: `{ street: "Rua A", address: "Old line" }` → `"Rua A"`.
  - `it("is null with nothing to go on")`: `{}` and `{ street: null, address: " " }` → `null`.
- [ ] **Step 2: Run it and check it fails.** Run: `npx vitest run src/lib/companies/address.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `streetLine` and `STREET_COLUMNS`.** Trim every part. The number is skipped when it matches `/^s\.?\s*\/?\s*n\.?$/i`. Join with `", "`.
- [ ] **Step 4: Run it and check it passes.** Same command. Expected: PASS.
- [ ] **Step 5: Write the failing call-site tests:**
  - `search.test.ts`, `it("builds the address from sys's street fields")`: the RPC row has `address: null`. The `companies` row read after it has `street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy", person_type: "J"`. The hit's `address` is `"Rod. BR 146, 100, Japy"`.
  - `offices.test.ts`, `it("builds the visited office's address from sys's street fields")`: the visited row has the same three fields and `address: null`, so `result[0].address === "Rod. BR 146, 100, Japy"`.
  - `block-actions.test.ts`, `it("locates a new visit by sys's street fields")`:
    - Change the file's `@/lib/geo/locate` mock to a hoisted `vi.fn` with the same answer.
    - Seed `companies` row `c1` with `street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy", city: "Guaxupe", state: "MG"`.
    - Call `addVisitAction("K", "c1", { day: "2026-12-14", startMin: 600 })`.
    - Check `locateCompany` was called with `expect.objectContaining({ address: "Rod. BR 146, 100, Japy" })`.
  - `plan-trip.test.ts`, `it("locates companies by sys's street fields")`: give company `a` `street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy"`. `h.locateCompany` gets an object with `address: "Rod. BR 146, 100, Japy"` for `a`.
- [ ] **Step 6: Run them and check they fail.** Run: `npx vitest run src/lib/companies src/app/trips/[key]/block-actions.test.ts src/lib/planner/plan-trip.test.ts`. Expected: the four new tests FAIL (address null or undefined).
- [ ] **Step 7: Make every read use `STREET_COLUMNS`.**
  - `searchCompanies`: add the street columns to the `person_type` read (`"id, person_type, " + STREET_COLUMNS`), and set `address: streetLine({ ...thatRow, address: r.address })`.
  - `sameCompanyOffices`: add the columns to its select, and set `address: streetLine(c)`.
  - `addVisit`: add the columns to its select, and pass `address: streetLine(c)`.
  - `plan-trip.ts`: add the columns to its select, and set `toHit`'s `address: streetLine(r)`.
- [ ] **Step 8: Run the tests and the types.** Run: `npx vitest run src/lib src/app/trips` and `npx tsc --noEmit`. Expected: all pass, no type errors.
- [ ] **Step 9: Commit.** Run `git add` on the four source files, the new helper and the four test files, then commit with the message `feat(trips): read sys's street, number and area for a company's address`.

### Task 2: Load and save a company's address (route and server action)

**Files:**
- Modify: `src/lib/companies/address.ts` (form type, limits, `addressFormOf`)
- Create: `src/app/api/company-address/route.ts`, `src/app/api/company-address/route.test.ts`
- Modify: `src/app/trips/[key]/actions.ts` (new `saveVisitAddressAction` after `setVisitLocationAction`)
- Modify: `src/app/trips/[key]/action-helpers.ts` (two `MESSAGES` entries, right after `LOCATION_HAS_NO_COORDINATES`, not at the end)
- Test: `src/app/trips/[key]/actions.test.ts` (new `describe("saveVisitAddressAction")`)

**Interfaces:**
- Consumes:
  - `streetLine` and `STREET_COLUMNS` (Task 1).
  - `geocode(query): Promise<{ lat; lng; exact } | null>` from `src/lib/geo/locate.ts`.
  - `replanWithNext`, `touchPlan` and `revalidateTrip`, as `setVisitLocationAction` uses them.
- Produces, in `src/lib/companies/address.ts`:
  - `interface AddressForm { street: string; number: string; area: string; zip: string; town: string; state: string; country: string }`.
  - `type AddressOutcome = "address" | "town" | "unchanged"`.
  - `const ADDRESS_LIMITS: Record<keyof AddressForm, number>`, with the Global Constraints values.
  - `addressFormOf(row): AddressForm`. Maps `street` (or the old `address` when `street` is empty), `street_number`, `neighbourhood`, `zip_code`, `city`, `state` and `country`; `""` for null.
- Produces, the route: `GET /api/company-address?companyId=…`. It answers:
  - `{ name: string; address: AddressForm }`;
  - 403 `{ error: "Staff only" }` for non-staff;
  - 400 `{ error: "companyId is required" }` without the parameter;
  - 404 `{ error: "Not found" }` when no company has that id;
  - 500 `{ error: "Could not load the address" }` on a read error.
- Produces, the action, in `actions.ts`: `saveVisitAddressAction(itemId: string, form: AddressForm): Promise<ActionResult<AddressOutcome>>`.

- [ ] **Step 1: Write the failing route tests** (pattern: `src/app/api/company-contacts/route.test.ts`):
  - `it("gives a staff member the company's address from sys")`: the row has `name: "COOP. REG. DOS CAFEIC. GUAXUPE"`, `fantasy_name: "COOXUPE"`, `street: "Rod. BR 146"`, `street_number: "100"`, `neighbourhood: "Japy"`, `zip_code: null`, `city: "Guaxupe"`, `state: "MG"`, `country: null`, `address: null`. The answer is `{ name: "COOXUPE", address: { street: "Rod. BR 146", number: "100", area: "Japy", zip: "", town: "Guaxupe", state: "MG", country: "" } }`.
  - `it("fills Street from the old address column when street is empty")`: `street: null, address: "Rua Manoel Joaquim 1"` gives `address.street === "Rua Manoel Joaquim 1"`.
  - `it("is staff only")` → 403. `it("asks for a company id")` → 400. `it("says when the company is gone")` → 404. `it("reports a failed read")` → 500.
- [ ] **Step 2: Write the failing action tests** in `actions.test.ts`:
  - Stub `fetch` for Google. A `geocode`-shaped reply `{ status: "OK", results: [{ geometry: { location: { lat, lng }, location_type } , partial_match? }] }` is answered per URL.
  - Seed: visit `v1` (`trip_id: "t1"`, `group_id: "g1"`, `day: "2027-07-07"`, `kind: "visit"`, `company_id: "co1"`, `company_location_id: "loc1"`), and company `co1` with old `latitude: -1, longitude: -1`.
  - `form = { street: "Rod. BR 146", number: "100", area: "Japy", zip: "", town: "Guaxupe", state: "MG", country: "" }`.
  - `it("saves the address to sys, and moves the visit to the exact spot Google finds")`:
    - Google answers `ROOFTOP` (-21.29, -46.70).
    - The result is `{ ok: true, value: "address" }`.
    - The first geocode URL contains `encodeURIComponent("Rod. BR 146, 100, Japy, Guaxupe, MG, Brasil")`.
    - The `companies` update payload equals `{ street: "Rod. BR 146", street_number: "100", neighbourhood: "Japy", zip_code: null, city: "Guaxupe", state: "MG", country: null, latitude: -21.29, longitude: -46.70 }`.
    - `v1` has `lat: -21.29, lng: -46.70, town: "Guaxupe", location_precision: "address", company_location_id: null`.
    - `h.replanDay` was called.
  - `it("puts the visit at the town centre, and clears the company's stored point, when Google can't find the exact spot")`:
    - The address query answers `GEOMETRIC_CENTER` with `partial_match: true`. The query `"Guaxupe, MG, Brasil"` answers (-21.30, -46.71).
    - The result is `"town"`.
    - The `companies` update has `latitude: null, longitude: null`.
    - `v1` has `location_precision: "city"` at (-21.30, -46.71), and `company_location_id: null`.
  - `it("still saves the address when Google finds neither, and leaves the visit where it was")`:
    - `ZERO_RESULTS` for both queries.
    - The result is `"unchanged"`.
    - `companies` was updated. There was no `trip_plan_items` update, and `h.replanDay` wasn't called.
  - `it("looks up only the town when there is no street")`: `street: ""`. There is exactly one geocode call, its URL contains `encodeURIComponent("Guaxupe, MG, Brasil")`, and the result is `"town"`.
  - `it.each(["", "   "])("refuses a town of %j and writes nothing")`: the result is `{ ok: false, error: "Give at least the town." }`, and no update calls were made.
  - `it("refuses a line over its limit and writes nothing")`: `number` of 21 characters gives `"One of the lines is too long. Shorten it and save again."`.
  - `it("is staff only")`, giving the STAFF_ONLY message. `it("refuses an item with no company")`, giving the ITEM_NOT_FOUND message.
  - `it("doesn't move the visit when saving the company fails")`: with `failures` `{ "companies:update": "boom" }`, the result is `ok: false`, and there was no `trip_plan_items` update.
- [ ] **Step 3: Run them and check they fail.** Run: `npx vitest run src/app/api/company-address src/app/trips/[key]/actions.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement the helper additions, the route and the action.** The action does these steps in order:
  1. `requireStaff()`.
  2. Trim every field. Throw `ADDRESS_NEEDS_TOWN` if the town is empty, and `ADDRESS_TOO_LONG` if any field is over its limit.
  3. Read the item's `trip_id, group_id, day, company_id`. Throw `ITEM_NOT_FOUND` if there's no item or no `company_id`.
  4. When the street isn't empty, geocode `[streetLine({ street, street_number: number, neighbourhood: area }), town, state, country || "Brasil"]`, with blanks dropped and joined with `", "`.
  5. When that result isn't `exact`, geocode `[town, state, country || "Brasil"]` the same way.
  6. Update `companies`. Empty fields are `null`. Set `latitude` and `longitude` to the exact point, or to `null` when there isn't one. Throw on error.
  7. If the exact point exists, update the visit to it with `location_precision: "address"`. Otherwise, if the town point exists, update the visit to that point with `"city"`. In both cases set `town` to the trimmed town and `company_location_id: null`, and throw on error. If it moved, call `replanWithNext` and `touchPlan`.
  8. Always call `revalidateTrip`, then return the outcome.

  Add to `MESSAGES`:
  - `ADDRESS_NEEDS_TOWN: "Give at least the town."`
  - `ADDRESS_TOO_LONG: "One of the lines is too long. Shorten it and save again."`
- [ ] **Step 5: Run the tests and the types.** Run: `npx vitest run src/app src/lib` and `npx tsc --noEmit`. Expected: all pass, including `src/app/use-server-exports.test.ts`.
- [ ] **Step 6: Commit.** Commit with the message `feat(trips): load and save a company's address from a visit, and move the visit`.

### Task 3: The address dialog

**Files:**
- Create: `src/components/calendar/AddressDialog.tsx`, `src/components/calendar/AddressDialog.test.tsx`

**Interfaces:**
- Consumes:
  - `GET /api/company-address`, `saveVisitAddressAction`, `AddressForm`, `AddressOutcome` and `ADDRESS_LIMITS` (Task 2).
  - `useRouter().refresh()`.
- Produces: `default function AddressDialog({ itemId, companyId, visitName, onClose }: { itemId: string; companyId: string; visitName: string; onClose: () => void })`.

- [ ] **Step 1: Write the failing tests.**
  - Mock `next/navigation` and `@/app/trips/[key]/actions`, as `BlockEditDialog.test.tsx` does.
  - Stub `fetch` to answer the Task 2 route shape for COOXUPE.
  - The tests:
    - `it("loads the company's address from sys into the fields")`:
      - The dialog is named `"Address of COOXUPE"`.
      - It shows `Loading address…` until the answer arrives.
      - Then `getByLabelText("Street")` has value `"Rod. BR 146"`, `"No."` has `"100"`, `"Area"` has `"Japy"`, `"Town"` has `"Guaxupe"` and `"State"` has `"MG"`.
      - It shows `From sys. Contracts print this address too.`
      - The fetch URL is `/api/company-address?companyId=co1`.
    - `it("sits above everything, outside the visit panel")`: the dialog's backdrop is a child of `document.body`, not of the render container, and its class contains `z-[60]`.
    - `it("saves, refreshes and closes when the visit moved to the exact spot")`:
      - The action resolves `{ ok: true, value: "address" }`.
      - Clicking `Save and move` calls it with `("v1", { street: "Rod. BR 146", number: "100", area: "Japy", zip: "", town: "Guaxupe", state: "MG", country: "" })`.
      - `refresh` and `onClose` are called.
    - `it("stays open and says the visit is at the town centre")`:
      - The action resolves `"town"`.
      - The text `Saved to sys. Google couldn't find the exact spot, so the visit is at the centre of Guaxupe.` shows.
      - A `Close` button replaces `Cancel`, `onClose` isn't called, and `refresh` is.
    - `it("stays open and says the visit hasn't moved")`, for `"unchanged"`, with its exact copy.
    - `it("shows the server's message and stays open")`: `{ ok: false, error: "Give at least the town." }`.
    - `it("says so when the server can't be reached")`: the action rejects, and the copy is `Couldn't reach the server. Try again.`.
    - `it("can't be saved without a town")`: set Town to `"   "`, and `Save and move` is disabled.
    - `it("saves once when Save is pressed twice")`: the action promise is held unresolved. After two clicks it has 1 call, and the button reads `Saving…` and is disabled.
    - `it("closes on Escape and Cancel, not on a click on the dimmed page")`.
    - `it("offers to try again when the address can't be loaded")`:
      - The first fetch rejects, so `Couldn't load the address.` and `Try again` show.
      - Clicking `Try again` fetches again and fills the fields.
- [ ] **Step 2: Run them and check they fail.** Run: `npx vitest run src/components/calendar/AddressDialog.test.tsx`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `AddressDialog`.**
  - Portal it to `document.body` with `createPortal`.
  - Backdrop: `fixed inset-0 z-[60] grid place-items-center bg-black/50 p-4`, with no click handler.
  - Panel: `role="dialog" aria-modal="true"`, `w-full max-w-md rounded-xl border border-cal-border bg-cal-card p-4 text-sm shadow-xl`. Escape is handled in `onKeyDown` with `stopPropagation`, as `ConfirmDialog` does.
  - Layout:
    - Street (wide) next to No.
    - Area (wide) next to ZIP.
    - Town next to State.
    - Country.
  - Each field is a `<label>` wrapping its input, styled like `BlockEditDialog`'s `field`, with `maxLength` from `ADDRESS_LIMITS`. Street gets focus once loaded.
  - Save runs in `useTransition`. The after-save message uses `role="status"`; errors use `text-cal-error-ink`.
- [ ] **Step 4: Run the tests and the types.** Run: `npx vitest run src/components/calendar/AddressDialog.test.tsx` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** Commit with the message `feat(calendar): a dialog to add or fix a company's address from sys`.

### Task 4: Open it from the visit panel, and show the visit as it is after a save

**Files:**
- Modify: `src/components/calendar/VisitPopover.tsx` (the title block)
- Modify: `src/components/calendar/DndCalendar.tsx` (where `VisitPopover` is rendered, about line 334)
- Create: `src/components/calendar/VisitPopover.address.test.tsx` (a new file, not `VisitPopover.test.tsx`: the notes branch rewrites that file, so new tests there would clash when main is merged in. Copy the mocks from main's `VisitPopover.test.tsx`.)
- Test: `src/components/calendar/DndCalendar.test.tsx`

**Interfaces:**
- Consumes: `AddressDialog` (Task 3).
- Produces: `export function currentItem(items: PlanItem[], open: PlanItem): PlanItem` in `DndCalendar.tsx`. It returns the item in `items` with `open.id`, or `open` when there's none.

- [ ] **Step 1: Write the failing tests.**
  - `VisitPopover.address.test.tsx`: mock `./AddressDialog` with a stub that renders `<div role="dialog" aria-label={"Address of " + visitName} data-item={itemId} data-company={companyId}><button onClick={onClose}>stub close</button></div>`. Then:
    - `it("offers Add address on a visit at the town centre")`, with `locationPrecision: "city"`.
    - `it("offers Add address on a visit with no spot")`, with `place: null`.
    - `it("offers Edit address on a visit with an exact address")`, with `locationPrecision: "address"`.
    - `it("offers no address link on a visit without a company")`.
    - `it("opens the address dialog for the visit's company, and closes it")`: click the link, the stub dialog has `data-item="v1"` and `data-company="c1"`, then `stub close` removes it.
  - `DndCalendar.test.tsx`: `describe("currentItem")` with:
    - `it("gives the open visit as the plan now has it")`: same id, new `locationPrecision` and `place.town`.
    - `it("keeps the open visit when the plan no longer has it")`.
- [ ] **Step 2: Run them and check they fail.** Run: `npx vitest run src/components/calendar/VisitPopover.address.test.tsx src/components/calendar/DndCalendar.test.tsx`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement the link and the fresh item.**
  - In `VisitPopover`:
    - Under the town line, inside the title block, render the link when `item.kind === "visit" && item.companyId`. It reads `Edit address` when `item.locationPrecision === "address"`, otherwise `Add address`.
    - Class: `text-xs text-accent hover:underline [@media(hover:none)]:min-h-11`.
    - Local state opens `<AddressDialog itemId={item.id} companyId={item.companyId} visitName={item.title} onClose={…} />`.
  - In `DndCalendar`, render `VisitPopover` with `item={currentItem(trip.items, open)}`. Keep `key={open.id}`.
- [ ] **Step 4: Run the whole suite and the types.** Run: `npx vitest run` and `npx tsc --noEmit`. Expected: all pass.
- [ ] **Step 5: Commit.** Commit with the message `feat(calendar): add or edit a visit's address from its panel`.
