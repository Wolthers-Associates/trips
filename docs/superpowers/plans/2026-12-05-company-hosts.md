# Hosts from every office of a company — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The staff calendar shows a company with many offices (Cooxupé) as one search result with a list of its locations, offers hosts from all its offices, and saves a newly added host as a sys contact.

**Architecture:**
- A pure, client-safe "same company" rule (`src/lib/companies/same-company.ts`) decides which companies are offices of one company.
- The company search route groups its results by that rule. The host-list route and `setVisitHostAction` use a server helper that finds a company's other offices through the existing `trip_search_companies` RPC.
- A new `HostPicker` replaces the inline host `<select>` in `VisitPopover` and adds "+ Add someone".

**Tech Stack:** Next 16.1 App Router, React 19.2, Tailwind 4 (`cal-*` tokens), Supabase service role (`createAdminClient`), vitest 4 + Testing Library, `fakeAdmin` test double.

**Spec:** `docs/superpowers/specs/2026-12-05-company-hosts-design.md`

## Global Constraints

- **Brand word:** the first word of the company's trading name (`fantasy_name ?? name`, via `companyDisplayName`), ignoring accents and capitals.
- **Same company:** another company's `name` or `fantasy_name` contains the brand word as a whole word, ignoring accents and capitals. Any character that isn't a letter or digit separates words, so "Cooxupé-Santos" contains "cooxupe".
- **Generic first words** match nothing but the company itself: Coop, Cooperativa, Fazenda, Sítio, Café, Comercial, Exportadora, and any word under 3 letters.
- Only active companies and active contacts count.
- **Host list order:** the visited office's people first, then each other office's people under a heading with that office's town (the office's name if it has no town).
- **One search row per company:** its name, the shortest trading name among its offices, and "{n} locations". Picking it lists the offices: trading name if it differs from the row's, address, town and state, sorted by town. A company with one office shows as today. Host searches return up to 50 results.
- **Add someone:** staff only. Name required (up to 200 characters); role up to 50; email optional and must match sys's check `^[^[:space:]<>@]+@[^[:space:]<>@.]+(\.[^[:space:]<>@.]+)+$` (in JS: `/^[^\s<>@]+@[^\s<>@.]+(\.[^\s<>@.]+)+$/`); phone up to 30. Saved under the **visited office** with `is_active` true and `created_by` the staff member's user id (`StaffViewer.profileId`). An email the office already has, in any letter case, reuses that contact.
- Companies always show as `fantasy_name ?? name` (`companyDisplayName`).
- Colours only from the `cal-*` tokens; tap targets `[@media(hover:none)]:min-h-11`.
- Server actions live in the "use server" `actions.ts`; failure codes get a line in `MESSAGES` (`action-helpers.ts`). Every Supabase call checks `{ error }`; a failure is never reported as success.
- No real database in tests (`fakeAdmin`). SQL goes to Daniel to paste; never run SQL against the shared database.
- The new-trip form's client search (buyers) is unchanged. The suggested-suppliers list stays one row per office.

## Review Focus

1. **Accents, case and punctuation in names:** "COOXUPÉ", "Cooxupe" and "Cooxupé-Santos" are the same company; "Ecom" and "Ecomex" are not. Pinned in Task 1.
2. **A legal name that starts with a generic word but trades under the brand** ("Cooperativa Regional de Cafeicultores em Guaxupé Ltda" / "Cooxupé") takes its brand from the trading name. Pinned in Task 1.
3. **A visit to a company with no other offices, or with a generic name** ("Fazenda Boa Vista"): the host list is exactly its own people, as today. Pinned in Task 3.
4. **Adding someone whose email the office already has,** in another letter case, or added by someone else at the same moment: no duplicate contact, and the existing one becomes host. Pinned in Task 4.
5. **A failed write while adding someone:** the person sees a message, and the host is not changed when the contact wasn't saved. Pinned in Task 4.

---

### Task 1: The same-company rule, grouped search, and hiding inactive companies

**Files:**
- Create: `src/lib/companies/same-company.ts`, `src/lib/companies/same-company.test.ts`
- Modify: `src/app/api/companies/search/route.ts` (and add `src/app/api/companies/search/route.test.ts`)
- Create: `supabase/migrations/20261206_search_active_companies.sql`

**Interfaces:**
- Consumes: `CompanyHit`, `searchCompanies(query, role, limit)` from `src/lib/companies/search.ts`; `companyDisplayName` from `src/lib/companies/display.ts`.
- Produces:
  - `brandWord(name: string, fantasyName: string | null): string | null`: normalised (no accents, lower case), or null when generic.
  - `sameCompany(brand: string | null, name: string, fantasyName: string | null): boolean`.
  - `interface CompanyGroup { key: string; label: string; offices: CompanyHit[] }`.
  - `groupHits(hits: CompanyHit[]): CompanyGroup[]`.
  - `GET /api/companies/search?q=…&grouped=1` returns `{ companies: CompanyHit[]; groups: CompanyGroup[] }`. With `grouped=1` it searches with limit 50; without it, it behaves as today and adds `groups`.

- [ ] **Step 1: Write the failing tests** in `same-company.test.ts`:

```ts
describe("brandWord", () => {
  it("takes the first word of the trading name, without accents or capitals", () => {
    expect(brandWord("Cooperativa Regional de Cafeicultores em Guaxupé Ltda", "Cooxupé")).toBe("cooxupe");
    expect(brandWord("COOXUPÉ ARMAZÉM SANTOS", null)).toBe("cooxupe");
  });
  it("is null for generic first words and words under 3 letters", () => {
    for (const n of ["Fazenda Boa Vista", "Sítio Alegre", "Café Brasil", "Coop Minas", "Cooperativa X", "Comercial Y", "Exportadora Z", "JD Coffee"]) {
      expect(brandWord(n, null)).toBeNull();
    }
  });
});
describe("sameCompany", () => {
  it("matches the brand as a whole word in the name or the fantasy name", () => {
    expect(sameCompany("cooxupe", "COOXUPE - ARMAZEM SANTOS", null)).toBe(true);
    expect(sameCompany("cooxupe", "Cooperativa Regional", "Cooxupé-Santos")).toBe(true);
    expect(sameCompany("ecom", "ECOM Agroindustrial Corp", null)).toBe(true);
    expect(sameCompany("ecom", "Ecomex Ltda", null)).toBe(false);
    expect(sameCompany(null, "Cooxupé", null)).toBe(false);
  });
});
describe("groupHits", () => {
  it("puts a company's offices in one group named by its shortest trading name, sorted by town", () => {
    const hits = [
      hit({ id: "a", name: "Cooxupé Santos", city: "Santos" }),
      hit({ id: "b", name: "Carpec", city: "Carmo de Minas" }),
      hit({ id: "c", name: "Cooperativa Regional de Cafeicultores em Guaxupé", fantasyName: "Cooxupé", city: "Guaxupé" }),
      hit({ id: "d", name: "COOXUPE ARMAZEM", city: "Alfenas" }),
    ];
    const groups = groupHits(hits);
    expect(groups.map((g) => g.label)).toEqual(["Cooxupé", "Carpec"]);
    expect(groups[0].offices.map((o) => o.id)).toEqual(["d", "c", "a"]);
  });
  it("never groups companies with generic names", () => {
    const groups = groupHits([hit({ id: "x", name: "Fazenda Boa Vista" }), hit({ id: "y", name: "Fazenda Santa Clara" })]);
    expect(groups).toHaveLength(2);
  });
});
```

(`hit()` is a local helper that fills the other `CompanyHit` fields with null.)

In `route.test.ts`, mock `@/lib/auth/viewer` and `@/lib/supabase/admin` (`fakeAdmin` with `rpc: { trip_search_companies: [...] }`). Test that `grouped=1` calls the RPC with `p_limit: 50` and that the response's `groups` hold one group for two Cooxupé offices.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/lib/companies/same-company.test.ts src/app/api/companies/search/route.test.ts`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `same-company.ts`.**
  - Normalise with `s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()`, then split on `/[^\p{L}\p{N}]+/u`.
  - `CompanyHit` is imported with `import type`, so the file stays client-safe.
  - A group's `key` is the brand word, or `id:{id}` for a company that groups with nothing.
  - Groups keep the order in which their first office appears in the hits.

- [ ] **Step 4: Change the route.** It reads `grouped`, passes limit 50 when it is `"1"`, and returns `{ companies, groups: groupHits(companies) }`.

- [ ] **Step 5: Write the SQL.** `20261206_search_active_companies.sql` is a `create or replace function public.trip_search_companies(...)`, the body copied from `supabase/migrations/20261204_calendar_redo.sql` §4 with `and c.is_active` added to the `where`. Start it with a comment saying Daniel pastes it, and that it only hides inactive companies from the trip searches.

- [ ] **Step 6: Run the tests to verify they pass.** Same command. Expected: PASS.

- [ ] **Step 7: Commit.** `git add` the four files, then `git commit -m "feat(hosts): same-company rule and grouped company search"`.

### Task 2: One row per company in the calendar's company searches

**Files:**
- Create: `src/components/calendar/CompanyGroupList.tsx`, `src/components/calendar/CompanyGroupList.test.tsx`
- Modify: `src/components/calendar/FindPlacePanel.tsx` (company tab, around lines 79 and 186–193), `src/components/calendar/SupplierPanel.tsx` (search, around lines 72 and 134–160), and their tests

**Interfaces:**
- Consumes: `CompanyGroup`, `GET /api/companies/search?…&grouped=1` from Task 1; `companyDisplayName`, `companyPlace`.
- Produces: `CompanyGroupList({ groups, onPick, disabled?, listedIds? }: { groups: CompanyGroup[]; onPick: (hit: CompanyHit) => void; disabled?: boolean; listedIds?: string[] })`.

- [ ] **Step 1: Write the failing tests** in `CompanyGroupList.test.tsx`:
  - A group with 3 offices shows "Cooxupé" and "3 locations", with no addresses until clicked. Its button has `aria-expanded="false"`, then `"true"`.
  - After the click, each office shows its address ("Rua Brasil, 100") and "Santos, SP". The office whose trading name equals the label shows no repeated name.
  - Clicking an office calls `onPick` with that office's `CompanyHit`.
  - A one-office group shows its town and calls `onPick` on the first click.
  - With `listedIds: ["c"]`, office `c` shows "in the list ↑".

  In `FindPlacePanel.test.tsx` and `SupplierPanel.test.tsx`, make the fetch mock return `{ companies, groups }` and assert the URL has `grouped=1`. Picking an office from a multi-office row then goes down the existing path: `addVisitAction` is called with that office's id, or the supplier row is added.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/components/calendar/CompanyGroupList.test.tsx src/components/calendar/FindPlacePanel.test.tsx src/components/calendar/SupplierPanel.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement `CompanyGroupList`.**
  - The offices list opens inline under its row.
  - Rows and offices are buttons with `[@media(hover:none)]:min-h-11`, styled like the panels' rows today.
  - Use both panels' `title` tooltips for the office lines (SupplierPanel's `tip`).

- [ ] **Step 4: Use it in both panels.** Add `&grouped=1` to their fetches and render `CompanyGroupList`.
  - `FindPlacePanel`: `onPick={pickCompany}`.
  - `SupplierPanel`: `onPick` runs today's click logic (`goTo` for a listed office, else add it). Pass `listedIds` from `rows`.

- [ ] **Step 5: Run the tests to verify they pass.** Run the same command, then `npx vitest run src/components/calendar`. Expected: PASS.

- [ ] **Step 6: Commit.** `git commit -m "feat(hosts): one search row per company, with its locations and addresses"`.

### Task 3: Hosts from every office

**Files:**
- Create: `src/lib/companies/offices.ts`, `src/lib/companies/offices.test.ts`, `src/components/calendar/HostPicker.tsx`, `src/components/calendar/HostPicker.test.tsx`
- Modify: `src/app/api/company-contacts/route.ts` and its `route.test.ts`; `src/app/trips/[key]/actions.ts` (`setVisitHostAction`, around line 165) and `actions.test.ts`; `src/components/calendar/VisitPopover.tsx` (host fetch around line 33 and the select around lines 67–78)

**Interfaces:**
- Consumes: `brandWord`, `sameCompany` (Task 1); `searchCompanies`.
- Produces:
  - `sameCompanyOffices(companyId: string): Promise<CompanyHit[]>` (server-only). The visited office comes first, then the others. It is `[]` when the company isn't found, and throws on a database error.
  - `GET /api/company-contacts?companyId=` returns `{ groups: { companyId: string; label: string; visited: boolean; contacts: { id: string; name: string; role: string | null }[] }[] }`.
  - `HostPicker({ itemId, companyId, value, onChange }: { itemId: string; companyId: string; value: string; onChange: (contactId: string) => void })`.

- [ ] **Step 1: Write the failing tests.**
  - **`offices.test.ts`** (`fakeAdmin`: a `companies` row for the visited office; rpc `trip_search_companies` returns three Cooxupé offices and one "Cooxupéx" company):
    - The result is the visited office first, then the other two.
    - "Cooxupéx" is left out.
    - A "Fazenda Boa Vista" visit returns only itself and makes no RPC call.
  - **The route's `route.test.ts`:**
    - Groups come back as the visited office first (`visited: true`, label its display name), then "Santos" and "Alfenas" groups sorted by label.
    - An inactive contact is absent.
    - An office with no active contacts has no group.
    - A database error gives a 500.
  - **`actions.test.ts`:**
    - `setVisitHostAction("i1", <contact of Cooxupé Santos>)` is `{ ok: true }` for a visit to Cooxupé Guaxupé.
    - A contact of Carpec gives `"That contact is no longer in sys for this company."`.
  - **`HostPicker.test.tsx`** (fetch mocked):
    - The select labelled "Hosted by" has "No host yet", the visited office's people as plain options, and an `<optgroup label="Santos">` with that office's people.
    - Choosing one calls `onChange` with its id.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/lib/companies/offices.test.ts src/app/api/company-contacts src/app/trips/[key]/actions.test.ts src/components/calendar/HostPicker.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement `sameCompanyOffices`.**
  - Load the company (`id, name, fantasy_name, city, state, address, latitude, longitude`).
  - If `brandWord` is null, return just that company.
  - Otherwise call `searchCompanies(brand, "any", 50)` and keep the hits that pass `sameCompany`. The RPC's `unaccent` makes "cooxupe" find "Cooxupé".

- [ ] **Step 4: Rewrite the route.**
  - It fetches the offices, then `contacts.select("id, name, role, company_id").in("company_id", ids).eq("is_active", true)`, checks `error`, and groups.
  - Label: the visited office's display name, else the office's town, else its display name.
  - Contacts within a group are sorted by name. The route stays staff-only and never returns email or phone.

- [ ] **Step 5: Update `setVisitHostAction`.**
  - Read the contact by id (`id, company_id`).
  - Accept it when its company is the item's or among `sameCompanyOffices(item.company_id)`; else throw `CONTACT_NOT_FOUND`.
  - Check `{ error }` on its reads and update.

- [ ] **Step 6: Implement `HostPicker` and use it in `VisitPopover`.** It replaces the popover's own contacts fetch and `<select>`. The popover keeps saving the host on its Save button, as today.

- [ ] **Step 7: Run the tests to verify they pass.** Same command, then `npx vitest run`. Expected: PASS.

- [ ] **Step 8: Commit.** `git commit -m "feat(hosts): pick a host from any office of the company"`.

### Task 4: "+ Add someone" saves a new host as a sys contact

**Files:**
- Modify: `src/app/trips/[key]/actions.ts` (new action), `src/app/trips/[key]/action-helpers.ts` (`MESSAGES`), `src/app/trips/[key]/actions.test.ts`, `src/components/calendar/HostPicker.tsx`, `src/components/calendar/HostPicker.test.tsx`

**Interfaces:**
- Consumes: `HostPicker` (Task 3), `requireStaff` (`StaffViewer.profileId`), `touchPlan`, `revalidateTrip`.
- Produces: `addVisitHostAction(itemId: string, person: { name: string; role?: string; email?: string; phone?: string }): Promise<ActionResult<{ contactId: string; existing: boolean }>>`.

- [ ] **Step 1: Write the failing tests** in `actions.test.ts`:
  - **New person:** with `{ name: "  Ana Souza ", role: "Trader", email: "Ana@Coop.com.br", phone: "+55 35 9999" }` on a visit to company `co1`:
    - One `contacts` insert with exactly `{ company_id: "co1", name: "Ana Souza", role: "Trader", email: "Ana@Coop.com.br", phone: "+55 35 9999", is_active: true, created_by: <staff profileId> }`.
    - The item's `host_contact_id` is updated to the new id.
    - The result is `{ ok: true, value: { contactId, existing: false } }`.
  - **Email already in the office:** the office has `ana@coop.com.br` → no insert, the host is that contact, `existing: true`.
  - **Two people adding at once:** the insert fails with `duplicate key value violates unique constraint "contacts_company_email_unique"` (fakeAdmin `failures`). The existing contact is re-read and becomes host, `existing: true`.
  - **Bad input:**
    - An empty name gives `"Give the host a name."`.
    - `email: "Ana <ana@x.com>"` gives `"That email address doesn't look right."`.
    - A 51-character role gives `"Keep the role under 50 characters."`.
    - A 31-character phone gives `"Keep the phone number under 30 characters."`.
  - **A failed insert for another reason** (`failures: { "contacts:insert": "boom" }`): `ok: false`, and no `trip_plan_items` update was called.

  In `HostPicker.test.tsx`:
  - Choosing "+ Add someone" shows Name, Role, Email and Phone fields and a Save button.
  - Save calls `addVisitHostAction` with the trimmed values.
  - On `existing: true` it shows "Already in sys — picked them." and calls `onChange` with the returned id.
  - An error result shows the error text.

- [ ] **Step 2: Run them to verify they fail.** Run `npx vitest run src/app/trips/[key]/actions.test.ts src/components/calendar/HostPicker.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement `addVisitHostAction`.**
  - **Validate first** (trim everything; empty optional fields become null), throwing:
    - `HOST_NAME`: "Give the host a name." (empty, or over 200 characters);
    - `BAD_EMAIL`: "That email address doesn't look right.";
    - `HOST_ROLE_LONG`: "Keep the role under 50 characters.";
    - `HOST_PHONE_LONG`: "Keep the phone number under 30 characters."
  - **Then:**
    1. `requireStaff()`.
    2. Load the item (`trip_id, company_id`); no company means `ITEM_NOT_FOUND`.
    3. If there's an email, look for the office's contact with `.ilike("email", <email with % _ \ escaped>)`.
    4. If there's none, insert. A unique-violation error (`code === "23505"` or the message names `contacts_company_email_unique`) re-reads and reuses; any other error throws.
    5. Update the item's `host_contact_id`, then `touchPlan` and `revalidateTrip`.

- [ ] **Step 4: Add "+ Add someone" to `HostPicker`.**
  - It's the last option. Choosing it opens the inline form below the select instead of changing the value.
  - Save is disabled while pending and until a name is typed. Cancel closes the form.
  - On success, refetch the list, call `onChange(contactId)` and `router.refresh()`.
  - The message reads "Saved to {office display name} in sys.", or the existing-contact line.

- [ ] **Step 5: Run the tests to verify they pass.** Same command, then `npx vitest run`, `npx tsc --noEmit`, `npx next build`. Expected: all pass.

- [ ] **Step 6: Commit.** `git commit -m "feat(hosts): add a new host and save them as a sys contact"`.
