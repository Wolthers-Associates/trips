# Rename and delete a trip — design

Status: approved by Daniel 2026-12-04 (short design, small change).

## Why

Daniel wants to remove trips that should not exist: drafts, test trips and cancelled trips. He also wants to fix a trip's name. For example, "Goodme Brazil Dec 2027" is the name of a December 2026 trip.

## Goals

- Staff can rename a trip from the calendar header.
- Staff can delete a trip for good from the calendar header.

## Non-goals and anti-goals

- No archive and no hide-instead-of-delete. Daniel wants these trips gone.
- No delete from the dashboard cards. A stray click there is too easy.
- A delete must never fail half-way, and it must never quietly remove money records.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| Hard delete from the trip header, after typing the trip key to confirm | Final, but guarded against the wrong trip (RIC-DEC26 included) | **Chosen** |
| Soft delete (archive flag, hidden from lists) | Reversible, but leaves dead trips in the database and isn't what was asked | Rejected |
| Delete from the dashboard cards | One click from the list, but easy to hit by accident | Rejected |

- **Rename:** clicking the trip name turns it into an inline text box. This is Claude's call; the alternative was another header link. The header line is already full ("Rename key", "Itinerary view", "Email overview").

## Design

### Rename (staff only)

- Clicking the `<h1>` trip name in `CalendarHeader` swaps it for a text input holding the current name, plus "Save name" and "Cancel". Escape cancels and Enter saves.
- `renameTripAction(key, title)`:
  - calls `requireStaff()`;
  - trims the name;
  - refuses an empty name with "Give the trip a name.";
  - refuses more than 120 characters with "Keep the name under 120 characters.";
  - updates `trips.title`;
  - calls `touchPlan`, because the client sees the name, so a trip that was already sent shows "Changed since sent";
  - calls `revalidateTrip`.
- Guests see the name as plain text, as they do today.

### Delete (staff only)

- A "Delete trip" link sits next to "Rename key" and opens a dialog:
  - Text: "Delete {title} ({KEY})? This removes its plan, people and comments for good."
  - A text box: "Type {KEY} to confirm".
  - The "Delete" button is disabled until the typed text matches the key. The match ignores case and surrounding spaces.
  - The dialog has "Cancel" and "Delete" buttons.
- `deleteTripAction(key, typedKey)`:
  1. Calls `requireStaff()`.
  2. Looks up the trip with `tripForKey(key)`.
  3. Checks on the server that the typed key equals the canonical key; otherwise it fails with "Type the trip key to confirm."
  4. Refuses with "This trip has expenses or driver costs recorded. Remove them before deleting the trip." if any `expenses` or `trip_driver_costs` row has this `trip_id`. This guard is Claude's call; both tables would otherwise cascade-delete money records.
  5. Deletes this trip's `ai_itinerary_suggestions` rows first, because that foreign key is ON DELETE NO ACTION and would block the delete.
  6. Deletes the `trips` row. Every other table either cascades or sets null; see the list below.
  7. Calls `revalidatePath("/")`.
- On success the client calls `router.replace("/")`. Links already sent to clients then show the existing "trip not found" page.
- The delete works at any stage, so a cancelled trip that was already sent can still go.

### Foreign keys to `public.trips` (live database, 2026-12-04, from Daniel's query)

- **Cascade:**
  - New app: `trip_key_aliases`, `trip_clients`, `trip_people`, `trip_groups`, `trip_plan_items`, `trip_comments`.
  - Old app: `trip_participants`, `itinerary_items`, `trip_vehicles`, `driver_handovers`, `expenses`*, `trip_drafts`, `trip_access_permissions`, `trip_hotels`, `trip_flights`, `trip_meetings`, `activities`, `guest_invitations`, `notification_queue`, `trip_participant_emails`, `trip_changes`, `notification_batches`, `trip_driver_costs`*.
  - * The two starred tables are guarded: a trip with rows in either is refused.
- **Set null:** `trips.parent_trip_id`, `company_files`, `company_interactions`, `trip_requests.original_trip_id`, `vehicle_logs`, `meeting_responses`.
- **No action (blocks the delete):** `ai_itinerary_suggestions`. Those rows are deleted first.

## Constraints

- Server actions live in `src/app/trips/[key]/actions.ts`, a "use server" file. New messages go in `MESSAGES` in `action-helpers.ts`.
- Colours come only from the `cal-*` and `it-*` tokens.
- Tap targets are at least 44 px on touch screens: `[@media(hover:none)]:min-h-11`.
- No SQL is needed and the schema doesn't change.

## Left to the builder

- Component file names and placement: a `RenameTrip` and a `DeleteTrip` beside `RenameKey` in `StageControl.tsx` (or a sibling file if it grows past about 200 lines).
- Whether the delete dialog reuses `ConfirmDialog` or is its own small dialog. The typed-key box suggests its own.
