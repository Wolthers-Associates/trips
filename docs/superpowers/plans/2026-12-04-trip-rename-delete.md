# Rename and Delete a Trip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff can rename a trip by clicking its name in the calendar header, and can delete a trip for good after typing its key.

**Architecture:** There are two new server actions in `src/app/trips/[key]/actions.ts`, with their messages in `MESSAGES` (`action-helpers.ts`). There are two client controls in a new `src/components/calendar/TripControls.tsx`, which `CalendarHeader` renders for staff only. No schema change.

**Tech Stack:** Next 16 server actions, React 19, Tailwind 4 (`cal-*` tokens), Supabase service role (`createAdminClient`), vitest 4 + Testing Library, `fakeAdmin` (`src/test/fake-admin.ts`, supports `.delete()`, `.limit()`).

**Spec:** `docs/superpowers/specs/2026-12-04-trip-rename-delete-design.md`

## Global Constraints

- **Staff only.** Both actions call `requireStaff()` first. The rename button and the "Delete trip" link render only when `isStaff`.
- **Copy, exactly:**
  - "Rename trip": the accessible name of the title button.
  - "Save name" and "Cancel".
  - "Give the trip a name." and "Keep the name under 120 characters."
  - "Delete trip".
  - "Delete {title} ({KEY})? This removes its plan, people and comments for good."
  - "Type {KEY} to confirm".
  - "Cancel" and "Delete".
  - "Type the trip key to confirm."
  - "This trip has expenses or driver costs recorded. Remove them before deleting the trip."
- **Key match:** the typed key matches when `typed.trim().toUpperCase() === KEY`. The client applies it to enable the button, and the server applies it again.
- **Delete order on the server:**
  1. `requireStaff`
  2. `tripForKey(key)`
  3. Check the key match. If it fails, throw `KEY_MISMATCH`.
  4. Check `expenses` and then `trip_driver_costs` for any row with this `trip_id`. If either has one, throw `TRIP_HAS_MONEY`.
  5. Delete `ai_itinerary_suggestions` where `trip_id`.
  6. Delete `trips` where `id`.
  7. `revalidatePath("/")`.
- **Rename:** trim the name. An empty name throws `EMPTY_TITLE`. More than 120 characters throws `LONG_TITLE`. Then update `trips.title`, `touchPlan(tripId)` and `revalidateTrip(tripId)`.
- **Colours:** use `cal-*`/`it-*` tokens only; `globals.test.ts` pins the token count at 23. Reuse `ErrorText` from `StageControl.tsx` (export it).
- **Tap targets:** the dialog buttons and the input get `[@media(hover:none)]:min-h-11`.
- **Git:** stage only your own paths (`git add <paths>`, never `-A` or `.`). Never `git stash`. Never commit `.impeccable/`. One commit per task on `feat/trip-planner`.
- **Live DB:** it is shared with sys. Never run SQL, and never delete or rename a real trip while testing. In particular, never touch RIC-DEC26.

## Review Focus

1. A typed key with other case or spaces (" ric-dec26 ") enables Delete and passes the server. Pinned in Task 2.
2. A trip with an expense or a driver-cost row is refused, and nothing is deleted: the trip row and its AI-suggestion rows remain. Pinned in Task 2.
3. A name of only spaces is refused, and the title is unchanged. Pinned in Task 1.
4. A guest or client sees no rename button and no "Delete trip" link, and both actions refuse a non-staff viewer. Pinned in Tasks 1 and 2.
5. A double click on Delete calls the action once: the button is disabled while pending. Pinned in Task 2.

---

### Task 1: Rename a trip

**Files:**
- Modify: `src/app/trips/[key]/actions.ts` (add `renameTripAction`) and `actions.test.ts`
- Modify: `src/app/trips/[key]/action-helpers.ts` (`MESSAGES`: `EMPTY_TITLE`, `LONG_TITLE`)
- Create: `src/components/calendar/TripControls.tsx` (`RenameTrip`) and `TripControls.test.tsx`
- Modify: `src/components/calendar/StageControl.tsx` (export `ErrorText`)
- Modify: `src/components/calendar/CalendarHeader.tsx:26` (staff: `<RenameTrip>` inside the `<h1>`; others: plain text, as today)

**Interfaces:**
- Produces:
  - `renameTripAction(key: string, title: string): Promise<ActionResult>`
  - `RenameTrip({ tripKey, title }: { tripKey: string; title: string })`
  - `export function ErrorText({ text }: { text: string })`
- `RenameTrip` behaviour:
  - It shows a button with `aria-label="Rename trip"` and `title={title}`. The visible text is the title, keeping the h1's `lg:min-w-0 lg:truncate`.
  - A click swaps the button for a form: an input `aria-label="Trip name"`, autofocused and holding the title, plus "Save name" and "Cancel".
  - Enter submits and Escape cancels.
  - On `ok` it calls `router.refresh()` and closes the form. On an error it shows `<ErrorText>`.
  - The form is a `<form>`, so the header's existing `lg:has-[form]:flex-wrap` lets it wrap.

- [ ] **Step 1: Write the failing tests**
  - `actions.test.ts` (same `seed()`; add `title: "Old"` to trip t1):
    - `"renames a trip and marks it changed"`: `renameTripAction("JOH-JUL27", "  New name  ")` → `{ ok: true }`, `trips[0].title === "New name"`, and `trips[0].plan_updated_at` is set.
    - `"refuses an empty or too long name"`: `"   "` → `{ ok: false, error: "Give the trip a name." }`; `"x".repeat(121)` → `"Keep the name under 120 characters."`; title still `"Old"`.
    - `"rename is staff only"`: `h.staff = false` → `"Only signed-in Wolthers staff can change the plan."`
  - `TripControls.test.tsx` (mock `next/navigation` and `@/app/trips/[key]/actions` as `StageControl.test.tsx` does):
    - `"RenameTrip saves the new name"`: click `Rename trip`, change `Trip name` to `"Brazil Dec 2026"`, click `Save name`, then expect `renameTripAction` called with `("RIC-DEC26", "Brazil Dec 2026")`.
    - `"RenameTrip shows the error"`: resolve `{ ok: false, error: "Give the trip a name." }`, then `findByText` that text.
    - `"Escape cancels"`: the form closes, the `Rename trip` button is back, and the action is not called.
  - `CalendarPage.test.tsx`: extend `"puts Stage and Rename key in the header line for staff…"` to expect a `Rename trip` button. Extend `"shows others the stage as a label…"` to expect `queryByRole("button", { name: "Rename trip" })` to be null.
- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run src/app/trips src/components/calendar/TripControls.test.tsx src/components/calendar/CalendarPage.test.tsx`. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces and Global Constraints.**
- [ ] **Step 4: Run them to see them pass.** Run the same command (PASS), then `npx vitest run` and `npx tsc --noEmit`.
- [ ] **Step 5: Commit.** `feat(trips): rename a trip by clicking its name`

### Task 2: Delete a trip

**Files:**
- Modify: `src/app/trips/[key]/actions.ts` (add `deleteTripAction`) and `actions.test.ts`
- Modify: `src/app/trips/[key]/action-helpers.ts` (`MESSAGES`: `KEY_MISMATCH`, `TRIP_HAS_MONEY`)
- Modify: `src/components/calendar/TripControls.tsx` (`DeleteTrip`) and `TripControls.test.tsx`
- Modify: `src/components/calendar/CalendarHeader.tsx:40` (staff: `<DeleteTrip>` before `<RenameKey>`)

**Interfaces:**
- Consumes: `ErrorText` and `TripControls.tsx` from Task 1.
- Produces:
  - `deleteTripAction(key: string, typedKey: string): Promise<ActionResult>`
  - `DeleteTrip({ tripKey, title }: { tripKey: string; title: string })`
- `DeleteTrip` behaviour:
  - A "Delete trip" text button (same style as "Rename key") opens a dialog through `createPortal(…, document.body)`.
  - The dialog has `role="alertdialog"`, `aria-modal`, and an overlay `fixed inset-0 z-50 … bg-black/50`, as `ConfirmDialog` does.
  - Text: the spec's text.
  - An input, `aria-label` and placeholder `Type {KEY} to confirm`, autofocused.
  - "Cancel", and "Delete" disabled until the key matches and while pending.
  - Escape or an overlay click cancels.
  - On `ok` it calls `router.replace("/")`. On an error the dialog stays open and shows `<ErrorText>`.

- [ ] **Step 1: Write the failing tests**
  - `actions.test.ts`:
    - Seed `expenses: []`, `trip_driver_costs: []`, and `ai_itinerary_suggestions: [{ id: "s1", trip_id: "t1" }, { id: "s2", trip_id: "t2" }]`.
    - `"deletes a trip after the key is typed"`:
      - `deleteTripAction("JOH-JUL27", " joh-jul27 ")` → `{ ok: true }`.
      - `trips` no longer has `t1` and still has `t2`.
      - `ai_itinerary_suggestions` is `[{ id: "s2", … }]`.
      - `revalidatePath` was called with `"/"`.
    - `"refuses a wrong key"`: `deleteTripAction("JOH-JUL27", "JOH")` → `"Type the trip key to confirm."`, and `t1` is still there.
    - `"refuses a trip with expenses"`: seed `expenses: [{ id: "e1", trip_id: "t1" }]` → `"This trip has expenses or driver costs recorded. Remove them before deleting the trip."`. `t1` and `s1` are still there.
    - The same check with `trip_driver_costs: [{ id: "d1", trip_id: "t1" }]`.
    - `"delete is staff only"`: refused with the STAFF_ONLY message, and `t1` is still there.
  - `TripControls.test.tsx`:
    - `"Delete stays off until the key is typed"`: open `Delete trip`, then `getByText("Delete Goodme Brazil (RIC-DEC26)? This removes its plan, people and comments for good.")`. `Delete` is disabled. Typing `"ric-dec26 "` enables it.
    - `"deletes once and goes to the dashboard"`: with the action pending, click Delete twice → one call with `("RIC-DEC26", "ric-dec26 ")`. After it resolves `{ ok: true }`, `replace` was called with `"/"`.
    - `"shows the server's refusal"`: resolve `{ ok: false, error: "This trip has expenses…" }`. The dialog stays open and the text shows.
  - `CalendarPage.test.tsx`: staff see `Delete trip`, and others don't.
- [ ] **Step 2: Run them to see them fail.** Same command as in Task 1. Expect FAIL.
- [ ] **Step 3: Implement as in Interfaces and Global Constraints.** For the money check, use `select("id").eq("trip_id", tripId).limit(1)` on each table, and refuse if either returns a row.
- [ ] **Step 4: Run them to see them pass.** Run the same command (PASS), then `npx vitest run`, `npx tsc --noEmit` and `npx next build`.
- [ ] **Step 5: Commit.** `feat(trips): delete a trip for good after typing its key`
