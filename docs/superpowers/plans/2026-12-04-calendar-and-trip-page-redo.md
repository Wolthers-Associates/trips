# Calendar and trip page redo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Piece 1 of the RIC-DEC26 work: the calendar fills the window and shows fantasy names, a fixed supplier search, Hosted by, a staff hover card, Hotels.com links and Light/Dark/Auto; the trip page gets Light/Dark/Auto, a slim bar, one-line sticky day headers and a trip-in-progress view.

**Architecture:** Display names are read live from sys `companies` when the trip view is built (`loadTripView`), so every screen and the email follow. The calendar measures its hours area and passes a measured `pxPerHour` to the grid and the drag maths. Colours move to named tokens in `globals.css` (`--t-cal-*` for the calendar, `--t-it-*` for the trip page) whose Light (calendar) and Dark (trip page) values are today's exact hex. Commercial numbers are fetched on hover through a staff-only route, never sent with the page.

**Tech Stack:** Next 16.1 (App Router, server actions), React 19.2, Tailwind 4 (`@theme inline` in `src/app/globals.css`), @dnd-kit/core, Supabase (service role via `createAdminClient`), vitest + @testing-library/react (jsdom).

**Spec:** [`../specs/2026-12-04-calendar-and-trip-page-redo-design.md`](../specs/2026-12-04-calendar-and-trip-page-redo-design.md) — read it with this plan. Mockup sources: [`design/calendar-redo/`](../../../design/calendar-redo/) (live canvas https://claude.ai/artifact/H3RzvwB5hkfvgzC96Hetz7).

## Global Constraints

- **The migration is applied.** Daniel ran `supabase/migrations/20261204_calendar_redo.sql` on 2026-12-04: `trip_plan_items.host_contact_id`, `trip_country_key(text)`, `trip_supplier_suggestions(p_client_ids, p_since, p_country)` returning `fantasy_name`, `trip_search_companies` ordered by display name, `trip_supplier_stats(p_company_id, p_client_ids)`. Never run SQL against the database; any further SQL goes to Daniel as text.
- A company's display name is `fantasy_name` trimmed if not empty, else `name`. Everywhere.
- Bags, contracts and rankings never reach a client or a link visitor, including the page's data. A host's email and phone never reach them; a host's **name** does (Daniel, 2026-12-04). A host's role is staff only.
- The calendar's **Light** look keeps today's exact hex values. The trip page's **Dark** look keeps today's exact look.
- Copy, exactly: "visits" (never "activities" on the trip page), "Hosted by {name}", "No host yet" (popover select), "No host chosen yet" (hover card), "in the list ↑", "+ New company in sys ↗", "+ Add a supplier", "← Trips" (calendar), "← All trips" (trip page), "Add this day to your calendar" (aria-label), "Staff only · from sys contracts", "Hotels.com ↗".
- Whole-window calendar from **1024px** wide (Tailwind `lg`); below that, today's scrolling layout at 48px per hour.
- "Today" for a trip is `todayIn(tripTimeZone(trip))` (`src/lib/trips/time-zone.ts`). "This year" for the hover card is the calendar year in São Paulo.
- Files stay under ~2,000 lines. Server code uses `createAdminClient()`; staff checks via `getViewer()` / `requireStaff()`.
- Work on branch `feat/trip-planner`, one commit per task. Before any push to `main`: `npx vitest run`, `npx tsc --noEmit`, `npm run build`, all clean. Push `main` only, and only after Daniel says go. Nothing deploys Sun 13 – Fri 18 Dec.
- Test baseline on `c054816`: 51 files / 261 tests, `tsc` clean.

## Review Focus

1. **Drag after the resize.** With a measured scale of, say, 40px per hour, dragging a visit down 40px moves it exactly 60 minutes, and a supplier dropped 80px below the column top lands at 08:00. Pinned in Task 4.
2. **A blank fantasy name.** `fantasy_name = "   "` shows the legal name, never an empty title. Pinned in Task 1.
3. **A visit whose company was deleted in sys** (`company_id` set null): it keeps its stored title. Pinned in Task 1.
4. **A link visitor's page data:** no host role, host contact id, bags or contracts in `loadTripView` for `{ kind: "public" }`, and the stats route answers 403 to clients and visitors. Pinned in Tasks 6 and 7.
5. **Today has nothing planned** during the trip: the page opens at the next day that has a card, not at the top; on the last day with nothing after it, at the last card. Pinned in Task 14.

---

# Slice A — calendar (staff screens)

### Task 1: Display names in the trip view

**Files:**
- Create: `src/lib/companies/display.ts`, `src/lib/companies/display.test.ts`
- Modify: `src/lib/trips/load.ts:8-9,24-50,58-61,92-98`, `src/lib/trips/load.test.ts`
- Modify: `src/app/trips/[key]/actions.ts:168,177` (`addVisit`), `src/lib/planner/plan-trip.ts:~123` (stop `label`, `unlocated` names)

**Interfaces:**
- Produces: `companyDisplayName(name: string | null | undefined, fantasyName: string | null | undefined): string` and `countryKey(country: string | null | undefined): string | null` in `src/lib/companies/display.ts`. `countryKey` mirrors SQL `trip_country_key`: lower-case, accents stripped (`normalize("NFD")` + drop combining marks), trimmed; `""` → `null`; `"brasil"` and `"br"` → `"brazil"`.
- Produces: `TripView` visit titles, `clients[].name` and `travellers[].companyName` are display names.

- [ ] **Step 1: Write the failing tests**

```ts
// display.test.ts
expect(companyDisplayName("Cooperativa Agropecuária de Carmo do Paranaíba", "CARPEC")).toBe("CARPEC");
expect(companyDisplayName("Legal Name Ltda", "   ")).toBe("Legal Name Ltda");
expect(companyDisplayName("Legal Name Ltda", null)).toBe("Legal Name Ltda");
expect(companyDisplayName(null, null)).toBe("");
expect(countryKey(" Brasil ")).toBe("brazil");
expect(countryKey("BR")).toBe("brazil");
expect(countryKey("Colômbia")).toBe("colombia");
expect(countryKey("  ")).toBeNull();
```

In `load.test.ts`, with the fake admin returning a visit row `{ title: "Cooperativa Agropecuária…", company_id: "c1", companies: { name: "Cooperativa Agropecuária…", fantasy_name: "CARPEC" } }`, a visit row `{ title: "Old Farm", company_id: null, companies: null }`, a client `{ company_id: "k", companies: { name: "Goodme Coffee Ltd", fantasy_name: "Goodme" } }`:

```ts
expect(trip.items.find((i) => i.companyId === "c1")!.title).toBe("CARPEC");
expect(trip.items.find((i) => i.companyId === null)!.title).toBe("Old Farm"); // Review Focus 3
expect(trip.clients[0].name).toBe("Goodme");
```

- [ ] **Step 2: Run them to see them fail** — `npx vitest run src/lib/companies src/lib/trips/load.test.ts` → FAIL (module not found / titles unchanged).
- [ ] **Step 3: Implement.** `display.ts` as above. In `load.ts` add `companies(name, fantasy_name)` to the plan-item select (keep the explicit column list; nothing else from `companies`), change the `trip_clients` and `trip_people` embeds to `companies(name, fantasy_name)`, and set a visit's `title` to the display name when the embed is present, else the stored `title`. `addVisit` stores `companyDisplayName(c.name, c.fantasy_name)` as `title` and uses it in its "has no address" message. In `plan-trip.ts` the stop `label` and the `unlocated` names use the display name (`toHit` already carries `fantasyName`).
- [ ] **Step 4: Run the tests** — same command → PASS. Then `npx vitest run` → all pass.
- [ ] **Step 5: Commit** — `git commit -m "feat(names): companies show their fantasy name across the trip view"`

### Task 2: Suggestions in the trip's country, with display names

**Files:**
- Modify: `src/lib/suppliers/suggest.ts`, `src/lib/suppliers/suggest.test.ts`
- Modify: `src/app/trips/[key]/calendar/page.tsx:23`

**Interfaces:**
- Consumes: `companyDisplayName`, `countryKey` (Task 1).
- Produces: `suggestSuppliers(clientIds: string[], country: string | null): Promise<SupplierSuggestion[]>` (RPC args `{ p_client_ids, p_country }`; `name` is the display name; new field `legalName: string`). `pickCountry(countries: (string | null)[]): string` returns the most common non-null `countryKey`, first seen wins a tie, `"brazil"` when none. `tripCountry(companyIds: string[]): Promise<string>` reads `companies.country` for those ids and returns `pickCountry(...)`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(pickCountry(["Brazil", "Brasil", "Colombia"])).toBe("brazil");
expect(pickCountry([null, " "])).toBe("brazil");
expect(pickCountry(["Colombia", "Colombia", "Brazil"])).toBe("colombia");
expect(pickCountry([])).toBe("brazil");
// suggestSuppliers with a fake rpc returning { company_id: "a", name: "Exportadora X Ltda", fantasy_name: "XPORT", city: "Patrocínio", state: "MG", bags: 100, contracts: 2, last_visit: null }
expect(rpc).toHaveBeenCalledWith("trip_supplier_suggestions", { p_client_ids: ["k"], p_country: "brazil" });
expect(result[0]).toMatchObject({ name: "XPORT", legalName: "Exportadora X Ltda", town: "Patrocínio, MG" });
```

- [ ] **Step 2: Run to fail** — `npx vitest run src/lib/suppliers` → FAIL.
- [ ] **Step 3: Implement** as in Interfaces. In the calendar page, staff only: `suggestSuppliers(clientIds, await tripCountry(visitCompanyIds))`, where `visitCompanyIds` are the trip's visit items' `companyId`s.
- [ ] **Step 4: Run** → PASS; `npx vitest run` → all pass.
- [ ] **Step 5: Commit** — `feat(suggestions): only suppliers in the trip's country, by display name`

### Task 3: The supplier search

**Files:**
- Modify: `src/components/calendar/SupplierPanel.tsx`, `src/components/calendar/SupplierPanel.test.tsx`
- Modify: `src/components/shell/menu.ts` (add `SYS_COMPANIES_URL = "https://sys.wolthers.com/companies"`)

**Interfaces:**
- Consumes: `companyDisplayName` (Task 1); `CompanyHit` from `src/lib/companies/search.ts` (already has `fantasyName`).
- Produces: each supplier row has DOM id `supplier-row-{companyId}` (Task 8 anchors on it).

- [ ] **Step 1: Write the failing tests** (mock `fetch` to answer `{ companies: [...] }`; use fake timers for the 250 ms pause)
  - `"shows a match that is already in the list, and takes you to it"`: suggestions contain `a` ("CARPEC"); search "carp" returns `{ id: "a", name: "Cooperativa Agropecuária…", fantasyName: "CARPEC" }`. Expect a result showing "CARPEC" and "in the list ↑"; clicking it does not add a second row (`getAllByLabelText("Include CARPEC")` has length 1) and calls `scrollIntoView` on `#supplier-row-a`.
  - `"searches every sys company"`: the fetch URL has no `role=host`.
  - `"shows the legal name under a different display name"`: hit `{ name: "Exportadora X Ltda", fantasyName: "XPORT" }` shows "XPORT" and "Exportadora X Ltda".
  - `"offers a new company in sys, also when nothing matches"`: empty result → a link named "+ New company in sys ↗" with `href` `SYS_COMPANIES_URL` and `target="_blank"`.
- [ ] **Step 2: Run to fail** — `npx vitest run src/components/calendar/SupplierPanel.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** Placeholder "+ Add a supplier". Fetch `/api/companies/search?q=…` (the route defaults to role `any`). Keep `hits: CompanyHit[] | null` so "searched, nothing found" differs from "not searched". A hit already in `rows` renders "in the list ↑" and on click scrolls that row into view (`block: "nearest"`), highlights it with `bg-brand-tint` for 1.5 s and clears the query. Added rows use the display name. The results end with the sys link whenever a search has returned. Check whether sys Companies opens its "new company" form from a URL (look at `~/Documents/GitHub/Wolthers-system/wolthers-app/src/app/(dashboard)/companies/page.tsx`); if a query parameter does it, put it in `SYS_COMPANIES_URL`.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `fix(search): matches already listed show "in the list"; any sys company; + New company in sys`

### Task 4: A measured hour scale

**Files:**
- Modify: `src/lib/planner/layout.ts`, add tests to `src/lib/planner/layout.test.ts` (create if absent)
- Create: `src/components/calendar/useHourScale.ts`
- Modify: `src/components/calendar/WeekGrid.tsx`, `src/components/calendar/DndCalendar.tsx:17,85,88-89`
- Test: `src/components/calendar/DndCalendar.test.tsx` (create)

**Interfaces:**
- Produces: `fitPxPerHour(available: number): number` = `Math.max(28, available / (GRID.toHour - GRID.fromHour))`.
- Produces: `useHourScale(): [React.RefObject<HTMLDivElement | null>, number]` — observes the ref'd element with `ResizeObserver` while `matchMedia("(min-width: 1024px)")` matches and returns `fitPxPerHour(clientHeight)`; otherwise, before the first measurement, or where `ResizeObserver`/`matchMedia` don't exist (jsdom), returns `GRID.pxPerHour` (48).
- Produces: `WeekGrid` props gain `pxPerHour?: number` (default `GRID.pxPerHour`) and `bodyRef?: React.Ref<HTMLDivElement>`. `WeekGrid` renders three stacked parts sharing one column template inside one horizontal scroller: day names, the hours body (the `bodyRef` element: `lg:min-h-0 lg:flex-1 lg:overflow-y-auto`), and the hotel row with a bed icon in the hour column. Its root is `flex h-full min-h-0 flex-col`. Hour labels, hour lines (the gradient), column heights and `blockBox(…, { pxPerHour })` all use the prop.
- `DndCalendar` calls `useHourScale()`, passes both to `WeekGrid`, and does all drag maths with the measured value.

- [ ] **Step 1: Write the failing tests**

```ts
expect(fitPxPerHour(900)).toBe(60);
expect(fitPxPerHour(300)).toBe(28);
expect(blockBox(480, 540, { pxPerHour: 40 })).toEqual({ top: 80, height: 40 });
expect(minutesAt(80, { pxPerHour: 40 })).toBe(480);
```

`DndCalendar.test.tsx` (Review Focus 1): export the drop maths as `dropMinutes(kind: "item" | "supplier", args: { startMin?: number; deltaY?: number; offsetTop?: number }, pxPerHour: number): number` from `DndCalendar.tsx` and test `dropMinutes("item", { startMin: 600, deltaY: 40 }, 40) === 660` and `dropMinutes("supplier", { offsetTop: 80 }, 40) === 480`.

- [ ] **Step 2: Run to fail** — `npx vitest run src/lib/planner src/components/calendar` → FAIL.
- [ ] **Step 3: Implement** as in Interfaces. Delete the module-level `PX_PER_MIN`; `onDragEnd` uses `dropMinutes`. Blocks keep their 18px minimum.
- [ ] **Step 4: Run** → PASS; full suite → pass (existing WeekGrid/PlanBlock tests unchanged).
- [ ] **Step 5: Commit** — `feat(calendar): hours scale to the space they have`

### Task 5: The whole-window calendar page

**Files:**
- Modify: `src/components/calendar/CalendarPage.tsx`, `CalendarHeader.tsx`, `StageControl.tsx`, `VisitPopover.tsx:30`
- Modify: `src/components/shell/ThemeSwitch.tsx` (export `THEME_OPTIONS`, the existing `OPTIONS`)
- Create: `src/components/shell/VisitorThemeSwitch.tsx`, `src/components/shell/VisitorBar.tsx`
- Modify: `src/app/trips/[key]/calendar/page.tsx`
- Test: `src/components/calendar/CalendarPage.test.tsx` (create), `src/components/shell/VisitorThemeSwitch.test.tsx` (create)

**Interfaces:**
- Consumes: `useHourScale`, `WeekGrid` props (Task 4); `AppBar` (unchanged), `applyTheme`, `clientAccess`, `parseTheme`/`THEME_COOKIE`.
- Produces: `VisitorThemeSwitch({ initial }: { initial: ThemePref })` — three icon-only buttons, each at least 44×44px, `aria-label` "Light" / "Dark" / "Auto", `aria-pressed` on the current one, `applyTheme` on click. Task 14 reuses it.
- Produces: `VisitorBar({ theme }: { theme: ThemePref })` — the green bar for link visitors: logo (links to nothing) and `VisitorThemeSwitch`.
- Produces: `CalendarPage({ trip, isStaff, suggestions, bar }: { …; bar: React.ReactNode })`. `StageControl.tsx` exports `StageSelect({ tripKey, stage })` and `RenameKey({ tripKey })` instead of the combined row. `CalendarHeader({ trip, isStaff, actions })`.

- [ ] **Step 1: Write the failing tests**
  - `CalendarPage`: renders a "← Trips" link to `/`; for staff renders the Stage select and "Rename key" in the header line (no separate stage row); renders the legend with the four labels; it renders the `bar` it's given. (`data-pinned` stays until Task 10 converts the colours.)
  - `VisitorThemeSwitch`: clicking "Dark" adds class `dark` to `<html>` and sets `aria-pressed` on Dark.
- [ ] **Step 2: Run to fail** — `npx vitest run src/components/calendar/CalendarPage.test.tsx src/components/shell/VisitorThemeSwitch.test.tsx` → FAIL.
- [ ] **Step 3: Implement** (spec section 1, mockup artboards "Calendar · laptop" and "Calendar · iPad"):
  - `CalendarPage` root: `flex min-h-screen flex-col lg:h-dvh lg:min-h-0 lg:overflow-hidden`; then `bar`; the header line; a `flex-1 min-h-0` body; the 24px legend bar at the bottom (swatches with a thin border).
  - Header line, one line from 1024px: "← Trips", title, key chip, `StageSelect` (staff; pill for others), "Changed since sent" chip, dates · km · driving; right side "Rename key" (staff, opens the existing inline form), "Itinerary view", "Email overview" (staff).
  - `DndCalendar`'s side panel is 268px (`lg:w-[268px]`) and scrolls on its own (`lg:overflow-y-auto`); the read-only branch uses `useHourScale` the same way, without the side panel.
  - `VisitPopover`: `bottom-10` from `lg`, so it clears the legend.
  - Calendar page (server): read the theme cookie; `bar` = `AppBar current="trips"` for staff (`viewer.name`) and clients (name from `clientAccess(viewer.email)?.name ?? viewer.email`, `audience="client"`, `email`), else `VisitorBar`.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(calendar): fills the window; header line with back link and stage; legend bar`

### Task 6: Hosted by — data and choosing

**Files:**
- Modify: `src/lib/trips/types.ts` (PlanItem), `src/lib/trips/load.ts`, `src/test/trip-fixture.ts`, `src/lib/trips/load.test.ts`
- Create: `src/app/api/company-contacts/route.ts` (+ `route.test.ts`)
- Modify: `src/app/trips/[key]/actions.ts` (new action + message), `src/app/trips/[key]/actions.test.ts`
- Modify: `src/components/calendar/VisitPopover.tsx`
- Modify: `src/lib/planner/plan-trip.ts:~84-99` (carry the host), `src/lib/planner/plan-trip.test.ts`
- Modify: `src/lib/email/overview.ts:45-48`, `src/lib/email/overview.test.ts`

**Interfaces:**
- Produces on `PlanItem`: `hostContactId: string | null` (staff only, else null), `hostName: string | null` (everyone), `hostRole: string | null` (staff only). `load.ts` selects `host_contact_id, contacts(name, role)` — never the contact's email or phone.
- Produces: `GET /api/company-contacts?companyId=…` → 403 `{ error: "Staff only" }` for non-staff; else `{ contacts: { id: string; name: string; role: string | null }[] }`, that company's `is_active` contacts ordered by name.
- Produces: `setVisitHostAction(itemId: string, contactId: string | null): Promise<ActionResult>` — staff only; the contact must belong to the visit's company, else error code `CONTACT_NOT_FOUND` → "That contact is no longer in sys for this company."; touches the plan and revalidates like `setVisitStatusAction`.

- [ ] **Step 1: Write the failing tests**
  - load (Review Focus 4): a visit with `host_contact_id: "h"`, `contacts: { name: "João Silva", role: "Quality" }` gives staff `{ hostContactId: "h", hostName: "João Silva", hostRole: "Quality" }` and public `{ hostContactId: null, hostName: "João Silva", hostRole: null }`; the public item has no key mentioning email or phone.
  - route: client viewer → 403; staff → only active contacts, by name.
  - action: a contact of another company → `{ ok: false, error: "That contact is no longer in sys for this company." }`; `null` clears the host.
  - plan-trip: re-planning with `replace` keeps `host_contact_id` on the new visit row for the same company, also when its status is still "proposed".
  - overview email: a visit with `subtitle: "Patrocínio"` and `hostName: "João Silva"` renders "Patrocínio (2h) · Hosted by João Silva" in text and HTML.
- [ ] **Step 2: Run to fail** — `npx vitest run src/lib/trips src/app src/lib/planner src/lib/email` → FAIL.
- [ ] **Step 3: Implement.** The fixture's `item()` defaults the three fields to `null`. `VisitPopover` gets a "Hosted by" select under the status buttons: "No host yet", then the contacts as "Name (Role)" when the role is set; Save calls `setVisitStatusAction`, then `setVisitHostAction` only if the choice changed. In `plan-trip.ts`, read `host_contact_id` with the previous rows and carry it per company with the answers, independent of status.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(visits): choose who hosts a visit; shown in the overview email`

### Task 7: Supplier numbers for the hover card (data)

**Files:**
- Create: `src/lib/suppliers/stats.ts`, `src/lib/suppliers/stats.test.ts`
- Create: `src/app/api/suppliers/[id]/stats/route.ts`, `route.test.ts`

**Interfaces:**
- Produces:

```ts
export interface SupplierStats {
  name: string;            // display name
  legalName: string;
  town: string | null;     // "City, ST"
  bagsYearAll: number; contractsYearAll: number;
  bagsYearClients: number; contractsYearClients: number;
  bags3yClients: number;
  lastVisit: string | null; // YYYY-MM-DD
}
export async function loadSupplierStats(companyId: string, clientIds: string[]): Promise<SupplierStats | null>;
```

  It reads the company (`name, fantasy_name, city, state`; `null` if missing) and calls `trip_supplier_stats` with `{ p_company_id, p_client_ids }`.
- Produces: `GET /api/suppliers/[id]/stats?trip=KEY` → 403 `{ error: "Staff only" }` unless staff; 404 when the trip key doesn't resolve (`resolveTripKey`) or the company is missing; else 200 `{ stats: SupplierStats }`. Client ids come from the trip's `trip_clients` on the server, never from the query.

- [ ] **Step 1: Write the failing tests** — mapping of an RPC row `{ bags_year_all: "12400", contracts_year_all: 9, bags_year_clients: 3200, contracts_year_clients: 2, bags_3y_clients: 8800, last_visit: "2025-03-11" }` to numbers; the route's 403 for client and public viewers (Review Focus 4), 404 for an unknown key, and that the RPC receives the trip's client ids.
- [ ] **Step 2: Run to fail** — `npx vitest run src/lib/suppliers src/app/api/suppliers` → FAIL.
- [ ] **Step 3: Implement** as in Interfaces.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(suppliers): staff-only numbers for one supplier on a trip`

### Task 8: The hover card

**Files:**
- Create: `src/components/calendar/SupplierCard.tsx`, `src/components/calendar/SupplierHover.tsx`, `src/components/calendar/SupplierCard.test.tsx`
- Modify: `SupplierPanel.tsx` (rows), `DndCalendar.tsx` (blocks, hosts map), `VisitPopover.tsx` (card on touch)

**Interfaces:**
- Consumes: `SupplierStats` and the route (Task 7); `PlanItem.hostName/hostRole` (Task 6); row ids (Task 3).
- Produces: `useSupplierStats(companyId: string, tripKey: string): SupplierStats | null | "loading" | "error"` with a module-level `Map` cache for the life of the page. `SupplierCard({ companyId, tripKey, host }: { companyId: string; tripKey: string; host: { name: string; role: string | null } | null })`. `SupplierHover({ companyId, tripKey, host, touchButton, children })` — opens the card ~200 ms after pointer enter or focus, closes on leave, blur or Escape, placed beside the anchor (`getBoundingClientRect`, flips left near the right edge); with `touchButton` it also renders an ⓘ button (`aria-label="Supplier details"`, visible only under `@media (hover: none)`) that toggles the card and closes on a tap outside.

- [ ] **Step 1: Write the failing tests** (mock `fetch`)
  - Card order and copy: display name; "Legal Name Ltda · Patrocínio, MG"; "Hosted by" with "João Silva (Quality)", or "No host chosen yet" when `host` is null; "{year}, all clients" "12,400 bags · 9 contracts"; "{year}, this client" "3,200 bags · 2 contracts"; "3 years, this client" "8,800 bags"; "Last visit" "Mar 2025" (or "Never"); footer "Staff only · from sys contracts". `{year}` is the current year in `America/Sao_Paulo`.
  - Two cards for the same company fetch once.
- [ ] **Step 2: Run to fail** — `npx vitest run src/components/calendar/SupplierCard.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** Mockup: the card beside the side panel in "Calendar · laptop". Supplier rows: wrap in `SupplierHover` with `touchButton`; host = the host of that company's visit on this trip (`DndCalendar` builds `hosts: Record<companyId, { name; role }>` from `trip.items` and passes it to `SupplierPanel`). Visit blocks: wrap in `SupplierHover` without `touchButton`, host from the item. `VisitPopover` shows `SupplierCard` at its top only under `@media (hover: none)`. Staff only: these components exist only inside `DndCalendar`, which only staff get.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(calendar): staff hover card with Hosted by and sales numbers`

### Task 9: Hotels.com link on hotel suggestions

**Files:**
- Create: `src/lib/places/hotels-com.ts`, `src/lib/places/hotels-com.test.ts`
- Modify: `src/components/calendar/PlacesPanel.tsx`, `DndCalendar.tsx:117`

**Interfaces:**
- Produces: `hotelsComUrl(args: { name: string; town: string | null; checkIn: string; adults: number }): string` → `https://www.hotels.com/Hotel-Search?destination={name, town}&startDate={checkIn}&endDate={checkIn + 1 day}&adults={max(1, adults)}` (URL-encoded). This format is the starting point; open one in a browser and adjust to what Hotels.com actually honours (the spec leaves it to you).
- `PlacesPanel` gains props `town: string | null` and `adults: number`. `DndCalendar` passes the night's town (the last item with a town that day, as `setOvernightAction` works it out) and `trip.travellers.length + trip.staff.length`.

- [ ] **Step 1: Write the failing tests** — `hotelsComUrl({ name: "Hotel Dona Beja", town: "Patrocínio", checkIn: "2026-12-13", adults: 4 })` contains `startDate=2026-12-13`, `endDate=2026-12-14`, `adults=4` and the encoded destination; month and year rollover (`2026-12-31` → `2027-01-01`); `adults: 0` → `adults=1`.
- [ ] **Step 2: Run to fail** → FAIL.
- [ ] **Step 3: Implement.** `PlaceRow` becomes a draggable `div` holding the pick `button` and, for hotels only, an `a` "Hotels.com ↗" (`target="_blank" rel="noreferrer"`, `onPointerDown` stops propagation so it never starts a drag). No `a` inside a `button`. Clicking the link doesn't choose the hotel.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(hotels): Hotels.com link on each hotel suggestion`

### Task 10: Calendar colours, Light and Dark

**Files:**
- Modify: `src/app/globals.css` (three token blocks + `@theme inline`), `src/app/globals.test.ts`
- Modify: every file in `src/components/calendar/` that has a hex value or `bg-white`, and `src/components/shell/VisitorBar.tsx`

**Interfaces:**
- Produces these tokens (`--t-cal-*` in `:root`, `:root.dark` and the media block; `--color-cal-*` in `@theme inline`). Light = today's hex, exactly; Dark = the mockup's `c` / `look` in `design/calendar-redo/Main.dc.html`:

| token | light | dark | replaces |
|---|---|---|---|
| `cal-page` | `#f6f7f5` | `#161716` | page background |
| `cal-card` | `#ffffff` | `#1f2120` | `bg-white`, proposed-visit fill |
| `cal-panel` | `#fafafa` | `#1a1c1b` | side panels |
| `cal-border` | `#e3e3e3` | `#2c2f2d` | card borders |
| `cal-line` | `#eeeeee` | `#2c2f2d` | grid and row lines (`#eee`) |
| `cal-field-line` | `#dddddd` | `#3a3e3b` | inputs, selects (`#ddd`) |
| `cal-hour` | `#f2f2f2` | `#262927` | hour lines |
| `cal-ink` | `#1a1a1a` | `#eef0ee` | text |
| `cal-ink-2` | `#555555` | `#b9bfbb` | drive text, night text |
| `cal-ink-3` | `#777777` | `#8f9692` | details |
| `cal-muted` | `#666666` | `#8f9692` | legend, dialog labels |
| `cal-faint` | `#999999` | `#8f9692` | hour labels |
| `cal-chip` | `#f2f4f1` | `#22352d` | key chip, hover rows |
| `cal-visit` | `#e3eee8` | `#20342b` | confirmed visit, night drop |
| `cal-visit-ink` | `#1a1a1a` | `#dfeee6` | |
| `cal-drive` | `#f1f1f1` | `#2a2d2b` | |
| `cal-meal` | `#fdf3e1` | `#33291a` | meal, "Changed since sent" |
| `cal-meal-ink` | `#6b5320` | `#e2c48a` | |
| `cal-error` | `#f4e4e2` | `#3a2422` | declined visit, errors |
| `cal-error-ink` | `#7a2f29` | `#e6a69f` | |
| `cal-drop` | `#f2f7f4` | `#22352d` | column drop highlight |
| `cal-swatch-line` | `#c9cfcb` | `#3a3e3b` | legend swatch borders |

  Green buttons stay `bg-brand` (`#2D5A47` in both). Green text, links and the proposed dashed border use `accent` (`#2D5A47` light, `#8cc5a9` dark). `EmailOverviewDialog`'s chrome converts; its iframe keeps `#f4f4f4`, the email's own background.

- [ ] **Step 1: Write the failing test** in `globals.test.ts`: every `--t-cal-*` name appears in all three blocks (the existing pairing tests cover values), and no file in `src/components/calendar/` matches `/#[0-9a-fA-F]{3,6}\b|bg-white/` (read the files with `fs`; allow the iframe's `#f4f4f4` in `EmailOverviewDialog.tsx`), and `CalendarPage` renders no `data-pinned`.
- [ ] **Step 2: Run to fail** — `npx vitest run src/app/globals.test.ts` → FAIL.
- [ ] **Step 3: Implement** the tokens and convert the files; remove `data-pinned` from `CalendarPage`. `PlanBlock.blockClass` keeps its class names' meaning (`border-dashed` stays; `PlanBlock.test.tsx` must still pass).
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(calendar): Light/Dark/Auto on the calendar`

### Task 11: Ship slice A

- [ ] **Step 1:** `npx vitest run` (expect ≥ 261 + the new tests, 0 failed), `npx tsc --noEmit` (clean), `npm run build` (OK). Quote the counts.
- [ ] **Step 2: Screenshots** of `/trips/RIC-DEC26/calendar` as a link visitor (`npm run dev`), Light and Dark, at 1440×900, 1180×820 (iPad sideways) and 390×844. Headless Chrome follows macOS dark mode: pass `--blink-settings=preferredColorScheme=1` for Light; it won't go below 500px, so put the 390px page in an iframe on a 500px canvas. Publish them as a claude.ai artifact for Daniel (he works over SSH; no localhost links).
- [ ] **Step 3:** Ask Daniel to push. On his go: `git checkout main && git merge --ff-only feat/trip-planner && git push origin main && git checkout feat/trip-planner`. Push `main` only.
- [ ] **Step 4:** Daniel checks the staff calendar on trips.wolthers.com (drag a visit; search "carpec"; hover a supplier; pick a host; Hotels.com link; Light/Dark). Fix what he reports before Slice B.

---

# Slice B — trip page (guests see it; must be live and checked by Thu 10 Dec)

### Task 12: Trip page colours

**Files:**
- Modify: `src/app/globals.css`, `src/app/globals.test.ts`
- Modify: `src/components/itinerary/ItineraryPage.tsx`, `CommentsSection.tsx`, `RouteMap.tsx`, `ItineraryPage.test.tsx:21-24`

**Interfaces:**
- Produces `--t-it-*` tokens (and `--color-it-*`). **Dark = today's exact colours**; Light = palette `p` in `design/calendar-redo/TripPage.dc.html` (`theme="light"`):

| token | light | dark (today) |
|---|---|---|
| `it-page` | `#f4f5f4` | `#212121` |
| `it-card` | `#ffffff` | `#1a1a1a` |
| `it-line` | `#e4e6e4` | `#2a2a2a` |
| `it-night` | `#f4f5f4` | `#111111` |
| `it-head` | `#2D5A47` | `#064e3b` (emerald-900) |
| `it-head-line` | `#234a3a` | `rgb(6 95 70 / .6)` |
| `it-sub` | `#e3ede8` | `#1E293B` |
| `it-sub-line` | `#cfdcd5` | `#2a3530` |
| `it-sub-ink` | `#1b3a2e` | `#fbbf24` (amber-400) |
| `it-sub-dim` | `#3f5f51` | `rgb(252 211 77 / .8)` |
| `it-ink` | `#1b1d1c` | `#ffffff` |
| `it-ink-2` | `#4a4f4c` | `#d1d5db` (gray-300) |
| `it-dim` | `#6b716d` | `#9ca3af` (gray-400) |
| `it-faint` | `#6b716d` | `#6b7280` (gray-500) |
| `it-time` / `it-link` / `it-ok` | `#2D5A47` / `#2D5A47` / `#2f7a55` | `#34d399` (emerald-400) |
| `it-no` | `#b3413a` | `#f87171` (red-400) |
| `it-chip` / `it-chip-ink` | `#eceeed` / `#1b1d1c` | `#2a2a2a` / `#e5e7eb` |
| `it-day` | `#2D5A47` | `#059669` (emerald-600) |
| `it-today` | `#b45309` | `#d97706` (amber-600) |
| `it-past` | `#6b716d` | `#6b7280` (gray-500) |
| `it-gold` | `#7a5a1c` | `#fbbf24` (group names, "End of Coffee Trip") |

  Any other colour in these three files (the comments' `#0f1f19`, `emerald-900/60`, `emerald-300`, …) gets its own `it-` token whose dark value is exactly today's and whose light value is the nearest light token above.

- [ ] **Step 1: Write the failing tests** — `globals.test.ts`: every `--t-it-*` name is in all three blocks. `ItineraryPage.test.tsx`: replace "keeps its current look … data-pinned" with "follows the theme" (`not.toHaveAttribute("data-pinned")`); add a file scan that the three files contain no `#hex`, `gray-`, `emerald-`, `amber-` or `red-` classes.
- [ ] **Step 2: Run to fail** → FAIL.
- [ ] **Step 3: Implement** the tokens and the conversion; remove `data-pinned` from `ItineraryPage`.
- [ ] **Step 4: Run** → PASS. Screenshot `/trips/RIC-DEC26` in Dark before and after at 390 and 1440 wide and compare: no visible difference is allowed.
- [ ] **Step 5: Commit** — `feat(trip page): Light/Dark/Auto; Dark keeps today's look`

### Task 13: Day headers

**Files:**
- Modify: `src/lib/trips/describe.ts` (+ test), `src/lib/trips/format.ts` (+ test)
- Modify: `src/components/itinerary/ItineraryPage.tsx` (`DayCard`, `Row`), `ItineraryPage.test.tsx`

**Interfaces:**
- Produces: `dayCountLine(items: PlanItem[]): string` — visits are `kind === "visit"`; "No visits" | "1 visit" | "{n} visits", then " · {formatDuration(drive minutes)} drive" when the day's drives' `durationS` sum is above 0. `formatDayDate(day: string): string` → "Mon, 14 Dec".
- Produces: each day card has `data-day="{YYYY-MM-DD}"` and `scroll-mt-11` (Task 14 relies on both).

- [ ] **Step 1: Write the failing tests**
  - `dayCountLine`: one visit, a meal and drives of 3600 s and 1800 s → "1 visit · 1h 30 drive"; three visits, no drives → "3 visits"; only a drive of 19800 s → "No visits · 5h 30 drive".
  - `formatDayDate("2026-12-14")` → "Mon, 14 Dec".
  - Page: the header reads "Mon, 14 Dec · 1 visit · 5h 30 drive" on one element; no text matches /activit/i; a link with `aria-label="Add this day to your calendar"` to `/trips/{key}/day/{day}`; a visit with `hostName` shows "· Hosted by João Silva" in its subline; with the clock on the trip's middle day, the earlier day's header has the past colour and its rows are dimmed, today's header shows the pill "Today" with the today colour.
- [ ] **Step 2: Run to fail** → FAIL.
- [ ] **Step 3: Implement** (mockup "Trip page · during the trip"): one line — pill ("Day N" or "Today"), date, count line, then the 44px calendar icon link on the right. The header is `sticky top-11 z-30` (under the 44px slim bar); the card drops `overflow-hidden` (sticky needs it gone) and the header takes the top rounding. Past days: `it-past` header and the rows at `opacity-60`; today: `it-today`; future: `it-day`. Leave the bottom-right corner free (piece 2's receipt button).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(trip page): one-line sticky day headers with visits and drive time`

### Task 14: Trip page header, slim bar, open at today

**Files:**
- Create: `src/components/shell/AccountMenu.tsx` (extracted from `AppBar.tsx:27-46,89-121`)
- Modify: `src/components/shell/AppBar.tsx` (uses `AccountMenu`; `AppBar.test.tsx` must still pass unchanged)
- Create: `src/components/itinerary/TripHeader.tsx`, `src/components/itinerary/ScrollToToday.tsx`, `src/lib/trips/scroll-target.ts` (+ tests)
- Modify: `src/components/itinerary/ItineraryPage.tsx`, `src/app/trips/[key]/page.tsx`

**Interfaces:**
- Consumes: `VisitorThemeSwitch` (Task 5), `UserPanel`, `data-day` (Task 13).
- Produces: `AccountMenu({ current, name, theme, audience, email })` — the initials button (☰ on phones), `UserPanel`, Escape and outside-click closing, exactly as `AppBar` does today.
- Produces: `ItineraryPage({ trip, isStaff, account, theme, children })` with `account: { name: string; audience: Audience; email?: string } | null` (`null` = link visitor) and `theme: ThemePref`.
- Produces: `scrollTarget(days: string[], today: string, startDate: string, endDate: string): string | null` — `null` unless `startDate <= today <= endDate`; else today if it's in `days`, else the first day after today, else the last day. `days` are the days that have a card.
- Produces: `ScrollToToday({ day }: { day: string | null })` — once on mount, unless the navigation was a reload or back/forward (`performance.getEntriesByType("navigation")[0]?.type`), scrolls `[data-day="{day}"]` into view.

- [ ] **Step 1: Write the failing tests**
  - `scrollTarget` (Review Focus 5): `(["2026-12-13","2026-12-15"], "2026-12-14", "2026-12-13", "2026-12-18")` → `"2026-12-15"`; today in days → today; `("…", "2026-12-17", …)` with no later day → `"2026-12-15"`; before or after the trip → `null`.
  - Page: a link visitor (`account: null`) gets three buttons labelled Light / Dark / Auto and no "← All trips"; a signed-in client gets their first name in the header, the account menu, and "← All trips" linking to `/`; the content (days, rows, key card) is identical for the two.
  - `AccountMenu`: opens on click, closes on Escape.
- [ ] **Step 2: Run to fail** → FAIL.
- [ ] **Step 3: Implement** (spec section 9; mockups "Trip page · link visitor", "· signed in", "· during the trip"):
  - `TripHeader` (client): the full header scrolls with the page (no longer sticky): green bar with logo, "Trip Itinerary" centred from `md`, on the right `AccountMenu` or `VisitorThemeSwitch`; under it the sub-bar "dates | title". An `IntersectionObserver` on a sentinel after the full header shows a fixed 44px slim bar (`it-sub`, only "dates | title", z-40) once the header is out of view, and hides it again at the top.
  - "← All trips" above the trip key card when `account` isn't null.
  - `ItineraryPage` renders `<ScrollToToday day={scrollTarget(...)} />`.
  - `page.tsx`: theme from the cookie; `account` from the viewer — staff `{ name: viewer.name, audience: "staff" }`, client `{ name: clientAccess(viewer.email)?.name ?? viewer.email, audience: "client", email }`, public `null`.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(trip page): name and menu or theme switch; slim bar; opens at today`

### Task 15: Ship slice B

- [ ] **Step 1:** vitest / tsc / build, counts quoted.
- [ ] **Step 2: Screenshots** of `/trips/RIC-DEC26` as a link visitor, Light and Dark, at 390×844 and 1440×900, scrolled to the top and mid-page (slim bar and a stuck day header visible). Publish as an artifact for Daniel. The during-trip look (grey past days, Today, opening at today) can't be seen on RIC-DEC26 before 13 Dec, and nothing deploys from then: ask Daniel whether to make a short test trip running this week through New trip (he deletes it afterwards) and screenshot that. Don't add a date override to the code.
- [ ] **Step 3:** Ask Daniel to push; on his go, fast-forward `main` and push it, as in Task 11.
- [ ] **Step 4:** Daniel checks on his phone, signed out and signed in, by **Thu 10 Dec**.

---

# Slice C — New trip and the error page (first to wait if time runs short)

### Task 16: New trip in Light/Dark with the app bar

**Files:**
- Modify: `src/app/trips/new/page.tsx`, `src/components/create/CreateTripForm.tsx` (+ its test if present)

- [ ] **Step 1: Write the failing test** — `CreateTripForm`'s file has no `#hex`, `white/` or `[#` colour classes; the page has no `data-pinned`.
- [ ] **Step 2: Run to fail** → FAIL.
- [ ] **Step 3: Implement** — `AppBar current="trips"` with the staff name and theme cookie, as on `src/app/page.tsx`; convert the form to the app tokens (`bg-card`, `text-ink`, `text-ink-3`, `border-line`, `bg-brand`, `text-no` for errors). Remove `data-pinned`.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(new trip): app bar and Light/Dark/Auto`

### Task 17: Trip error page, and retire `data-pinned`

**Files:**
- Modify: `src/app/trips/[key]/error.tsx`, `src/app/globals.css:175-188`, `src/app/globals.test.ts:36-41`

- [ ] **Step 1: Write the failing test** — replace the `data-pinned` test with: no file under `src/` contains `data-pinned`, and `globals.css` has no `:root:has([data-pinned])` rule.
- [ ] **Step 2: Run to fail** → FAIL.
- [ ] **Step 3: Implement** — error page on `bg-page text-ink`, muted line `text-ink-3`, button `bg-brand text-white`; delete the rule and its comment.
- [ ] **Step 4: Run** → PASS; full suite → pass.
- [ ] **Step 5: Commit** — `feat(error page): follows the theme; data-pinned retired`

### Task 18: Ship slice C

- [ ] vitest / tsc / build; screenshots of New trip and the error page in Light and Dark; Daniel's go; fast-forward `main` and push. If this isn't done by Thu 10 Dec, it waits until Sat 19 Dec.
