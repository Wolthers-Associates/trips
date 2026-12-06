# Pick a visit's host beside the visit — design (short)

Approved by Daniel on 2026-12-06 ("that's it").

## Intent

On the staff calendar, clicking a company visit opens the visit panel in the bottom-right corner, and the host dropdown sits in that panel, far from the visit. The supplier card that shows beside the visit (on hover) already has a host line ("No host chosen yet" / "Hosted by …"). Daniel wants to pick the host right there, next to the company, when he clicks the visit.

## Approaches

1. **Pin the supplier card on click, host line becomes the picker (chosen).** The card is already beside the visit and already shows the host; it only needs to stay open and accept clicks while the visit is open.
2. Move the whole visit panel beside the visit. It's tall (status, note, notes on the notes branch), so it would cover the week; rejected.
3. Keep both pickers in sync (card and panel). Two places for one value; rejected.

## Design

1. Clicking a company visit (which opens the visit panel) **pins** the supplier card beside that visit, on devices that can hover: it shows at once (no 200 ms wait), stays open when the pointer leaves the visit or presses outside, and can be clicked. It closes when the visit panel closes, or moves when another visit is opened. It's hidden while anything is being dragged, as now, and keeps its place beside the visit when the window is resized or the page scrolls.
2. In the pinned card, the host line becomes the **host picker**, under a "Hosted by" label: the same list, office groups and "+ Add someone" as today (`HostPicker`, unchanged).
3. **Picking saves at once** (`setVisitHostAction`), with "Saving…" while it runs. On failure the picker goes back to the saved host and shows the error; on success the calendar refreshes.
4. The visit panel **loses its own host dropdown**; "Save status" saves status and note only.
5. **Touch screens** (`hover: none`): the card already shows at the top of the visit panel; that card holds the host picker. The beside-the-visit pinned card isn't shown on touch screens.
6. The hover card on other visits and on supplier rows in the side panel is unchanged.

## Non-goals

No change to who can be picked, to "+ Add someone", to the server actions, or to SQL.

## Calls made by Claude (Daniel can overrule)

- Save on pick rather than with "Save status": the picker sits in a different box from the Save button.
- After "+ Add someone", `HostPicker` already saved the host on the server and then reports the new contact; saving the same host a second time is accepted (it changes nothing).
- Built on main (after the actions hotfix), so it can go live before the notes work; main is then merged into the notes branch.
