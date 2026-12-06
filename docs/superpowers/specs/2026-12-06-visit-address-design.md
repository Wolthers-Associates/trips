# A visit's address, read from sys and fixed in a dialog: design (short)

Approved by Daniel on 2026-12-06 ("that's it, yes").

## Intent

On the staff calendar, the COOXUPE visit on RIC-DEC26 reads "Guaxupe (town centre, no exact address)", so its drive times are worked out from the town centre. Daniel wants to add or correct the address there and then: a link opens a dialog in the middle of the screen, filled with what sys holds for the company, and saving puts the visit at the right spot.

Daniel's query of sys showed the main cause. sys's company form keeps the address in `street`, `street_number`, `neighbourhood` and `zip_code`, plus `city`, `state` and `country`. The trips app only reads the older one-line `address` column, which is empty for every Cooxupé office. The COOXUPE office on the trip (`ab8d801b…`) holds "Rod. BR 146", "100", "Japy", Guaxupe, MG. Trips never reads it.

## Approaches

1. **Read sys's address fields, and add a dialog that edits them in sys (chosen).** One fix serves this trip, every later trip and sys.
2. Keep an address on the visit only. Contracts stay untouched, but the next trip to the same company starts again from the town centre. Rejected.
3. Add a dialog only, without reading the existing fields. Every company that already has an address would have to be retyped. Rejected.

## Design

1. **Trips reads the address sys has.** A company's street line is built from `street` and `street_number`, then `neighbourhood`, joined with ", ". For example: "Rod. BR 146, 100, Japy". A number of "S/N" (no number, also written "SN" or "s/n") is left out. When `street` is empty, the old `address` column is used. This line is used everywhere trips uses a company's address today:
   - finding a visit's spot (`locateCompany`), for new visits and for planning;
   - the office rows in "Add a company visit";
   - the office list behind the host picker.

   No SQL is needed: the street fields are read with a plain select beside the existing search RPC.
2. **A link in the visit panel.** Under a company visit's title and town line, the panel shows a small **Add address** link when the visit has no exact address (town centre, or no spot at all). It shows **Edit address** when the visit already has one. Touch screens get the same panel.
3. **The dialog.** It sits in the middle of the screen over a dimmed page, and is full width on a phone. Its title is "Address of {visit name}", with the line "From sys. Contracts print this address too." under it. Its fields are Street, No., Area (neighbourhood), ZIP, Town, State and Country, filled from the visit's company in sys. When `street` is empty, Street is filled from the old `address` column. Town is required. **Cancel** and Escape close it without saving. **Save and move** saves.
4. **Saving** writes the seven fields to the company in sys (an empty field is saved as empty), then looks the address up on Google:
   - **Google finds the exact spot:** the company's stored map point is updated to it. The visit moves there and reads as an exact address. The drive times are worked out again, and the dialog closes.
   - **Google doesn't find the exact spot:** the company's stored map point is cleared, so the old one isn't used again. The visit moves to the centre of the town given. The dialog stays open with "Saved to sys. Google couldn't find the exact spot, so the visit is at the centre of {town}."
   - **Google finds neither:** the address is still saved, and the visit doesn't move. The dialog says so.
5. The visit panel shows the visit as it is after the save (its new town, and the right link), without being closed and opened again.

## Non-goals

- Other visits to the same company keep their spot until someone opens the dialog on them.
- Company sites ("Visit another site…") are unchanged.
- The old `address` column in sys is never written.
- No backfill for old trips.
- No SQL.

## Calls made by Claude (Daniel can overrule)

- When Google can't find the exact spot, the visit goes to the town centre rather than to Google's rough guess, which can be far off.
- A click on the dimmed page doesn't close the dialog, so typed changes aren't lost by a stray click.
- Built on a branch off main (`feat/visit-address`), so it can go live without waiting for the notes. main is then merged into the notes branch.
