# Handoff: a visit's address, read from sys and fixed in a dialog (2026-12-06)

**Resume point:** BUILD Tasks 1–4 of [`../plans/2026-12-06-visit-address.md`](../plans/2026-12-06-visit-address.md) on branch **`feat/visit-address`**, using `superpowers:subagent-driven-development` in a **new** SDD workspace for that plan. Daniel asked for a fresh session to build it, which is his go on the plan. No app code has been written yet.

**Deadline:** live on trips.wolthers.com, and checked by Daniel, by **Sat 12 Dec 2026**; aim for Thu 10. RIC-DEC26 runs Sun 13 – Fri 18 Dec, and **nothing deploys 13–18 Dec**. Meeting notes phase 1 (branch `feat/trip-planner`) also has to go live in the same window, so keep this build tight.

## The work

On the staff calendar, the COOXUPE visit on RIC-DEC26 reads "Guaxupe (town centre, no exact address)", so drive times start and end at the town centre. Daniel's request: "if no address, go to edit/add address, opening a centered display dialogue pulling the info from our database, so we can edit or add the address correctly."

The main cause is in trips, not in sys. sys's company form keeps the address in `street`, `street_number`, `neighbourhood` and `zip_code` (plus `city`, `state` and `country`). Trips only reads the old one-line `companies.address` column, which is empty for every Cooxupé office.

The build:
1. Trips reads the street fields everywhere it reads a company address.
2. A company visit's panel gets **Add address** / **Edit address**.
3. That link opens a centered dialog filled from sys.
4. **Save and move** writes the address to the company in sys, geocodes it, moves the visit and redoes the drives.

Full design: [`../specs/2026-12-06-visit-address-design.md`](../specs/2026-12-06-visit-address-design.md). The plan has the exact names, copy, tests and commands.

## Repo state right now

- **trips** `~/Documents/GitHub/trips` (GitHub `Wolthers-Associates/trips`). Current branch: **`feat/visit-address` at `85fa398`**, made from main. It has **no upstream**: nothing is pushed, and that's expected.
- **`main` = `origin/main` = `9e0f562`, which is what's live.** It has the actions hotfix, the empty office row fix and the host picker in the card beside the visit.
- **`feat/trip-planner` at `fec71a4`** holds meeting notes phase 1, built and reviewed but **not pushed**. main is already merged into it. Its `origin/feat/trip-planner` is stale, "ahead 44"; ignore it.
- **Only main gets pushed**, and only with Daniel's explicit OK each time.
- **Working tree:** clean apart from the untracked `.impeccable/`. Never commit it.
- **SDD workspaces** in `.superpowers/sdd/` (git-ignored): `2026-12-05-meeting-notes-phase-1` belongs to the notes plan. Don't read or write it. Make a new one for this plan.

## What's done

| SHA | What |
|---|---|
| `85fa398` | `docs(plan)`: the short design (approved by Daniel, "that's it, yes") and the 4-task plan |

There's also an uncommitted edit to the plan, made while writing this handoff and committed with it. Task 4's popover tests go in a new file, `VisitPopover.address.test.tsx`, not in `VisitPopover.test.tsx`, so the later merge into the notes branch is cleaner.

No app code written. Main's suite was green at `9e0f562`, with vitest, tsc and `next build` run before that push.

## Locked decisions (do NOT relitigate)

1. **A save goes to the company in sys:** the seven fields on `companies`. It doesn't stay on the visit only. Daniel accepted that contracts and sample labels print this address too; the dialog says so ("From sys. Contracts print this address too.").
2. **The old `companies.address` column is never written.** It's only read, as a fallback when `street` is empty, both for the address line and for the dialog's Street field.
3. **A number of "S/N", "SN", "s/n" or "S.N." is left out** of the address line.
4. **When Google can't find the exact spot,** the visit goes to the **centre of the town given**, not to Google's rough guess. The company's stored `latitude`/`longitude` is cleared, so a stale point from an old address isn't used again. When Google finds neither the address nor the town, the address is still saved and the visit stays where it is.
5. **Saving clears the visit's `company_location_id`.** A visit moved to "another site" goes to the saved address.
6. **The dialog:**
   - It's portaled to `<body>` at `z-[60]`, above the pinned supplier card, which is `fixed z-50` at body level. The visit panel is `z-40`, and a dialog inside it would sit under the card.
   - A click on the dimmed page doesn't close it. Escape and Cancel do.
   - It stays open after a "town" or "unchanged" save, with a message and a **Close** button.
7. **No SQL and no migrations.** The street fields are read with a plain select beside the `trip_search_companies` RPC.
8. **It's built off main,** so it can go live without waiting for the notes. After the push, main is merged into `feat/trip-planner`.
9. **The design's own non-goals:**
   - other visits to the same company don't move on their own;
   - company sites are unchanged;
   - no backfill of old trips.

## Files the plan touches

- **New:**
  - `src/lib/companies/address.ts`, with `streetLine`, `STREET_COLUMNS`, `AddressForm`, `AddressOutcome`, `ADDRESS_LIMITS` and `addressFormOf`.
  - `src/app/api/company-address/route.ts`, the staff-only GET.
  - `src/components/calendar/AddressDialog.tsx`.
  - The tests for each, plus `VisitPopover.address.test.tsx`.
- **Modify:**
  - `src/lib/companies/search.ts`, `src/lib/companies/offices.ts`, `src/lib/planner/plan-trip.ts`: read the street columns.
  - `src/app/trips/[key]/actions.ts`: `addVisit`'s select, and the new `saveVisitAddressAction`.
  - `src/app/trips/[key]/action-helpers.ts`: two `MESSAGES` entries.
  - `src/components/calendar/VisitPopover.tsx`: the link.
  - `src/components/calendar/DndCalendar.tsx`: `currentItem`, so the panel shows the refreshed visit.

## Codebase anchors (on main / `feat/visit-address`)

- [`src/lib/geo/locate.ts`](../../../src/lib/geo/locate.ts):
  - `geocode()`: `exact` is ROOFTOP or RANGE_INTERPOLATED without `partial_match`, with `region=br`.
  - `locateCompany()`: an HQ site first, then the stored point, then the geocoded `address`, then the town centre.
- [`src/app/trips/[key]/actions.ts:117`](../../../src/app/trips/%5Bkey%5D/actions.ts#L117) `addVisit`: select and `locateCompany` call. Line 74 is `replanWithNext` (not exported, so the new action lives in this file). Line 335 is `setVisitLocationAction`: the new action goes after it and follows its pattern.
- [`src/app/trips/[key]/action-helpers.ts`](../../../src/app/trips/%5Bkey%5D/action-helpers.ts): `ActionResult`, `MESSAGES`, `attempt`, `touchPlan`, `revalidateTrip`.
- [`src/lib/companies/search.ts`](../../../src/lib/companies/search.ts): the second read after the RPC, today `id, person_type`.
- [`src/lib/companies/offices.ts:12`](../../../src/lib/companies/offices.ts#L12): the visited office's select.
- [`src/lib/planner/plan-trip.ts`](../../../src/lib/planner/plan-trip.ts): `toHit` (about line 28) and the `companies` select (about line 135).
- [`src/components/calendar/VisitPopover.tsx`](../../../src/components/calendar/VisitPopover.tsx): the title block with the "(town centre, no exact address)" line.
- [`src/components/calendar/DndCalendar.tsx:334`](../../../src/components/calendar/DndCalendar.tsx#L334): `{open && <VisitPopover key={open.id} item={open} …/>}`. `open` is a snapshot taken at click time, which is why `currentItem` is needed.
- [`src/components/calendar/ConfirmDialog.tsx`](../../../src/components/calendar/ConfirmDialog.tsx) (backdrop and Escape pattern) and [`BlockEditDialog.tsx`](../../../src/components/calendar/BlockEditDialog.tsx) (`field` class, tests).
- [`src/test/fake-admin.ts`](../../../src/test/fake-admin.ts): the in-memory Supabase stand-in. It records `calls`, and `failures` is keyed `"table:op"`.
- Test patterns:
  - [`src/app/trips/[key]/actions.test.ts`](../../../src/app/trips/%5Bkey%5D/actions.test.ts) (staff mock, `replanDay` mock);
  - [`src/app/api/company-contacts/route.test.ts`](../../../src/app/api/company-contacts/route.test.ts);
  - [`src/lib/geo/locate.test.ts`](../../../src/lib/geo/locate.test.ts) (geocode fetch stubs).

**Real data for the tests' values:** the COOXUPE office on RIC-DEC26 is company `ab8d801b-7b2d-4ce7-9a9b-647857a2027d`. It has `street` "Rod. BR 146", `street_number` "100", `neighbourhood` "Japy", `city` "Guaxupe", `state` "MG", and no zip, `address` or lat/lng. Another office, "COOP. REG. DE CAFEIC.EM GUAXUPÉ LTDA" (São José do Rio Pardo), has `street_number` "S/N".

## Gotchas

- **A `"use server"` file may only export `async function` declarations.** On 2026-12-06, an `export type { ActionResult }` in `actions.ts` broke every calendar action in production ("ActionResult is not defined"). `src/app/use-server-exports.test.ts` now guards it. Put `AddressForm` and `AddressOutcome` in `src/lib/companies/address.ts`, never re-export them from `actions.ts`.
- **Insert the new `MESSAGES` entries right after `LOCATION_HAS_NO_COORDINATES`, not at the end.** The notes branch appends its own at the end, so this avoids a merge conflict.
- **Git:**
  - Stage only your own paths; never `git add -A` or `git add .`.
  - Never `git stash`. Never commit `.impeccable/`.
  - If `index.lock` blocks a commit, wait and retry.
- **Never run SQL against the shared Supabase DB** (sys shares it). Give Daniel SQL to paste; this build needs none.
- **Don't read or grep `.env*`.**
- **Never touch RIC-DEC26 data without Daniel's OK.** The dialog writes real sys `companies` rows, so leave the live Save to Daniel. Ask before creating a `TEST-` trip.
- **Files:** keep each under about 2,000 lines; tell Daniel if one grows past that.
- **Before asking Daniel to push:**
  1. Run `npx vitest run`, `npx tsc --noEmit` and `next build`.
  2. Run the build in a scratch worktree, copying `node_modules` with `cp -cR` (APFS clone).
  3. Check the built chunk for `registerServerReference` of anything that isn't an async function.
- **To push** (with his OK): fast-forward main to `feat/visit-address`, then `git push origin main`.
- **Screenshots go through a claude.ai artifact,** never localhost links: Daniel is often on SSH.
  - Use the dev server, plus puppeteer from `~/.claude/skills/chrome-devtools/scripts/node_modules/puppeteer` with the system Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
  - Mock `/api/company-address` and the action with request interception. Saves fail on the dev page without a sign-in, and that's expected.
- **Merging main into `feat/trip-planner` after the push.** These conflicts are expected:
  - `VisitPopover.tsx`: notes has an `<h2>` title, a `timeZone` prop and `VisitNotes` below.
  - The `VisitPopover` line in `DndCalendar.tsx`: notes passes `timeZone={timeZone}`. Keep both, plus `currentItem`.
  - Possibly `action-helpers.ts`.
  - `VisitPopover.address.test.tsx` will need the notes branch's extra mocks, as `VisitPopover.host.test.tsx` there has:
    - a `/api/visit-notes` fetch reply;
    - `@/app/trips/[key]/note-actions`, `@/lib/notes/resize` and `@/lib/notes/upload` mocks;
    - the panel's button is named "Save status" there.

  Run the notes branch's full suite after the merge.

## Shelved / NOT in this build

- **Driver login:** routes only, the next stop and the one after, with Google Maps/Waze links. Also a **WhatsApp bot** sending the day's plan and changes to the driver, and optionally guests and staff. Both were raised by Daniel on 2026-12-06 and saved to memory as roadmap. Not designed. Assumed after the trip unless he says otherwise.

## Next, after this build is live

1. **Merge main into `feat/trip-planner`** (see the gotcha above), then finish notes phase 1:
   - Daniel's decision on the bad-signal fix: a note can't be started at a visit with no signal today.
   - Phone screenshots via an artifact.
   - `next build`.
   - Daniel pastes `supabase/migrations/20261206_company_visit_notes.sql` and adds `ANTHROPIC_API_KEY` on Vercel.
   - The push OK, by Thu 10 / Sat 12 Dec.
2. **Open questions for Daniel:**
   - Crop estimates for staff with sys's business_intelligence module only?
   - The GRU/Guarulhos search failure (needs the Vercel "Places" log or the key's restrictions).
   - The P4 client smoke test.
   - The Santos→Guaxupé route 27 minutes slower.
   - The RIC-DEC26 title says "Dec 2027".
3. **After 18 Dec:**
   - notes phase 2;
   - receipts into sys Finance;
   - the driver view and the WhatsApp bot;
   - the restyle with the old app's look.

## Things Daniel said that shape this

- "if no address, go to edit/add address, opening a centered display dialogue pulling the info from our database, so we can edit or add the address correctly."
- He approved the short design ("that's it, yes"), with the dialog sketch: Street + No., Area + ZIP, Town + State, Country, [Cancel] [Save and move].
- "we will want a driver login too … eventually a whatsapp bot …": roadmap, not this build.
- Standing:
  - "I prefer pasting the SQL at all times."
  - Companies always show as `fantasy_name ?? name`.
  - No backfill SQL for old trips.

## Manual smoke test (Daniel, on the live site after the push)

1. Open RIC-DEC26's calendar and click the COOXUPE visit on Mon 14. The panel shows "Guaxupe (town centre, no exact address)" and **Add address**.
2. Click **Add address**. A centered dialog, above the card beside the visit, shows Street "Rod. BR 146", No. "100", Area "Japy", Town "Guaxupe", State "MG".
3. Press **Save and move**:
   - If Google finds the spot, the dialog closes, the panel reads "Guaxupe" with **Edit address**, and the drive into the visit changes.
   - If not, the dialog says the visit is at the centre of Guaxupe.
4. In "Add a company visit", search "cooxupe". The office rows show their street lines, for example "AV. DOS CAFEICULTORES, 151, CENTRO", instead of "No address or town in sys".
