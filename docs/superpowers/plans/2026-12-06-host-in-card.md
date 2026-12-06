# Host picker beside the visit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clicking a company visit on the staff calendar pins the supplier card beside it, and that card's host line becomes the host picker, saving on pick.

**Architecture:** `SupplierHover` gains a controlled `pinned` mode and a `hostSlot`; `SupplierCard` renders the slot in place of its host line; a new `VisitHostPicker` wraps the existing `HostPicker` and saves on change; `DndCalendar` pins the card of the open visit; `VisitPopover` drops its host dropdown and, on touch screens only, puts the picker in the card it already shows.

**Tech Stack:** Next 16 App Router, React 19, Tailwind 4 (`cal-*` tokens), vitest 4 + Testing Library + jsdom.

**Spec:** `docs/superpowers/specs/2026-12-06-host-in-card-design.md`

## Global Constraints

- Companies always show as `fantasy_name ?? name` (unchanged here; don't add new company labels).
- Touch targets on touch screens keep `[@media(hover:none)]:min-h-11` where the existing controls have it.
- No new packages, no SQL, no server-action changes. `HostPicker`'s list and "+ Add someone" behaviour stay as they are.
- Files stay under ~2000 lines.
- Copy: label "Hosted by"; pending text "Saving…"; the visit panel's button stays "Save status".

## Review Focus

1. The pinned card must not close on pointer leave, outside pointer-down, Escape or blur — only when `pinned` turns false (else the select closes the moment the pointer moves to it).
2. A native `<select>` inside the portaled card must receive clicks: the pinned card's wrapper may not carry `pointer-events-none`.
3. A failed save must put the picker back on the saved host, not leave the failed choice showing.
4. On touch screens there must be exactly one host picker (in the visit panel's card), and on hover screens exactly one (in the pinned card) — never two mounted at once.
5. The pinned card follows its visit when the calendar or window scrolls or resizes, and never runs off the bottom of the window (it scrolls inside itself if taller).

---

### Task 1: Host picker in the pinned supplier card

**Files:**
- Create: `src/components/calendar/useCanHover.ts`
- Create: `src/components/calendar/VisitHostPicker.tsx`
- Create: `src/components/calendar/VisitHostPicker.test.tsx`
- Create: `src/components/calendar/VisitPopover.test.tsx`
- Modify: `src/components/calendar/SupplierCard.tsx` (host line → slot)
- Modify: `src/components/calendar/SupplierHover.tsx` (pinned mode)
- Modify: `src/components/calendar/SupplierCard.test.tsx` (new cases for card slot and pinned hover)
- Modify: `src/components/calendar/DndCalendar.tsx` (~line 275: pin the open visit's card)
- Modify: `src/components/calendar/VisitPopover.tsx` (drop host dropdown; picker in the touch-screen card)

**Interfaces:**
- Consumes: `HostPicker({ itemId, companyId, value, onChange })` (unchanged); `setVisitHostAction(itemId: string, contactId: string | null): Promise<ActionResult>` and `setVisitStatusAction(itemId, status, note)` from `@/app/trips/[key]/actions`; `PlanItem` from `@/lib/trips/types` (`id`, `companyId`, `hostContactId`).
- Produces:
  - `useCanHover(): boolean` — `true` when `matchMedia("(hover: hover)")` matches, follows its `change` events (`useSyncExternalStore`); `true` on the server and where `matchMedia` doesn't exist.
  - `SupplierCard` prop `hostPicker?: React.ReactNode` — when given, the host line shows a "Hosted by" label and this node instead of the static host / "No host chosen yet".
  - `SupplierHover` props `pinned?: boolean`, `hostSlot?: React.ReactNode`.
  - `VisitHostPicker({ item }: { item: PlanItem })` — default export.

- [ ] **Step 1: Write the failing tests**

`SupplierCard.test.tsx`, in `describe("SupplierCard")`:
- `"shows the host picker in place of the host line when given one"`: render with `host={null}` and `hostPicker={<select aria-label="Hosted by" />}` → `getByText("Hosted by")` present, `getByRole("combobox", { name: "Hosted by" })` present, `queryByText("No host chosen yet")` null.

In `describe("SupplierHover")` (wrap in `<DndContext>` as the existing cases do; stub `window.matchMedia` to return `{ matches: true, addEventListener() {}, removeEventListener() {} }` for `(hover: hover)` unless the case says otherwise):
- `"pinned shows the card at once, with the host slot, and it takes clicks"`: render `pinned` with `hostSlot={<button>pick</button>}` → card text "Staff only · from sys contracts" present without advancing timers; `getByRole("button", { name: "pick" })` present; no ancestor of that button has class `pointer-events-none`.
- `"pinned stays open on pointer leave, outside pointer-down and Escape"`: fire `pointerLeave` on the child (mouse), `pointerDown` on `document.body`, `keyDown` Escape on `document` → card still present.
- `"un-pinning closes the card"`: `rerender` with `pinned={false}` → card gone.
- `"pinned does nothing on a touch screen"`: matchMedia returns `matches: false` → card absent after render with `pinned`.
- `"a pinned card moves with the page on scroll and resize"`: mock `getBoundingClientRect` on the anchor to `{ top: 200, right: 100, left: 10, … }`, render pinned, read the card container's `style.top`; change the mock to `top: 120`, fire `scroll` on `window` (and on a nested element, captured) → `style.top` is `120px`; change to `top: 150`, fire `resize` on `window` → `150px`.
- `"the hover card is still not clickable"`: open by hover as the first existing case does → the card's wrapper has `pointer-events-none`.

`VisitHostPicker.test.tsx` (mock `@/app/trips/[key]/actions` with `setVisitHostAction: vi.fn()`, `addVisitHostAction: vi.fn()`; mock `next/navigation` `useRouter` → `{ refresh }`; stub `fetch` for `/api/company-contacts` → `{ groups: [{ companyId: "c1", label: "Guaxupé", visited: true, contacts: [{ id: "p1", name: "Paulo", role: null }, { id: "p2", name: "Rita", role: null }] }] }`; item `{ id: "i1", companyId: "c1", hostContactId: "p1", … }`):
- `"saves the picked host at once and refreshes"`: select `p2` → `setVisitHostAction` called with `("i1", "p2")`; after it resolves `{ ok: true }`, `refresh` called once; select shows `p2`.
- `"'No host yet' saves no host"`: select `""` → called with `("i1", null)`.
- `"says Saving… while the save runs"`: unresolved promise → `getByText("Saving…")`.
- `"a failed save goes back to the saved host and shows why"`: resolves `{ ok: false, error: "Could not set host: x" }` → select value back to `p1`, text `"Could not set host: x"` shown, `refresh` not called.
- `"a network failure goes back too"`: rejects → value `p1`, a message `"Couldn't reach the server. Try again."` shown.
- `"picking the saved host again does nothing"`: select `p1` → action not called.

`VisitPopover.test.tsx` (mock actions and `next/navigation` as above; stub `fetch` for `/api/company-locations` → `{ locations: [] }`, `/api/company-contacts` → groups as above, `/api/suppliers/…` → 404):
- `"has no host dropdown on a screen that can hover"`: matchMedia `(hover: hover)` true → `queryByRole("combobox", { name: "Hosted by" })` null.
- `"Save status saves status and note only"`: click "Confirmed", type a note, click "Save status" → `setVisitStatusAction` called with `(item.id, "confirmed", "<note>")`; `setVisitHostAction` not called.
- `"on a touch screen the card in the panel holds the host picker"`: matchMedia `(hover: hover)` false → exactly one `combobox` named "Hosted by".

`useCanHover` gets its coverage through the cases above (true / false); add one case in `VisitHostPicker.test.tsx` or a tiny `useCanHover.test.ts`: `"is true where matchMedia doesn't exist"`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/components/calendar/SupplierCard.test.tsx src/components/calendar/VisitHostPicker.test.tsx src/components/calendar/VisitPopover.test.tsx`
Expected: FAIL (missing modules / props).

- [ ] **Step 3: Implement**

- `useCanHover.ts`: as in Interfaces.
- `SupplierCard.tsx`: add `hostPicker`; when present, the highlighted host box holds a small "Hosted by" label (`text-[11px] text-cal-ink-3`) above the node; otherwise unchanged.
- `SupplierHover.tsx`: `pinned` applies only when `useCanHover()` is true. While pinned: place the card at once (existing `place()`), skip the 200 ms timer, ignore every close path (pointer leave, outside pointer-down, Escape, blur), re-place on `window` `resize` and on `scroll` with `capture: true`, render the portal wrapper without `pointer-events-none`, give the card `max-h-[calc(100dvh-16px)] overflow-y-auto`, and pass `hostSlot` to `SupplierCard` as `hostPicker`. When `pinned` turns false, close. Hidden while dragging, as now. Hover behaviour when not pinned is unchanged.
- `VisitHostPicker.tsx`: `"use client"`; keeps `value` (initial `item.hostContactId ?? ""`) and the last saved value; `onChange(id)`: if `id === saved` do nothing; else set `value`, set pending, `await setVisitHostAction(item.id, id || null)`; ok → `saved = id`, `router.refresh()`; not ok → back to `saved`, show `result.error`; throw → back to `saved`, show "Couldn't reach the server. Try again.". Renders `<HostPicker itemId companyId value onChange />` plus a `text-xs` status line ("Saving…" or the error in `text-cal-error-ink`). Returns `null` when `item.companyId` is null.
- `DndCalendar.tsx`: in `renderBlock`, give the visit's `SupplierHover` `pinned={open?.id === item.id}` and `hostSlot={<VisitHostPicker key={item.id} item={item} />}`.
- `VisitPopover.tsx`: remove the `host` state, the `HostPicker` line and the `setVisitHostAction` call from Save; Save calls `setVisitStatusAction` only. The touch-screen `SupplierCard` at the top gets `hostPicker={canHover ? undefined : <VisitHostPicker item={item} />}` (`const canHover = useCanHover()`). Remove now-unused imports.

- [ ] **Step 4: Run the tests and see them pass**

Run: `npx vitest run src/components/calendar` → PASS. Then `npx vitest run` (whole suite) and `npx tsc --noEmit -p .` → PASS / exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/components/calendar/useCanHover.ts src/components/calendar/VisitHostPicker.tsx src/components/calendar/VisitHostPicker.test.tsx src/components/calendar/VisitPopover.test.tsx src/components/calendar/SupplierCard.tsx src/components/calendar/SupplierHover.tsx src/components/calendar/SupplierCard.test.tsx src/components/calendar/DndCalendar.tsx src/components/calendar/VisitPopover.tsx
git commit -m "feat(calendar): pick a visit's host in the card beside it"
```
