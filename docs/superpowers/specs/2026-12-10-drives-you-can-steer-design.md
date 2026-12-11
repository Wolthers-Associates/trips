# Drives you can see and steer, and guests at a meal: design (short)

Approved by Daniel on 2026-12-10 ("approved").

## Intent

On the staff calendar a drive only follows the blocks around it. While a block is dragged its drives stay behind, so it's easy to drop something onto the road. A drive's menu can't change where it goes. Moving an evening from Guaxupé to Varginha meant finding and deleting the check-in, the dinner and the hotel one by one, because any one left behind pulled the route back. Anything typed in a panel is lost when the panel closes.

Daniel's answers (2026-12-10): the evening moves together, and the old town is cleared; what is typed is saved so it never has to be typed again.

Added the same day: one or more people, from one or more companies, can join a dinner.

It has to be live by Sat 12 Dec. Nothing deploys 13–18 Dec.

## Approaches

| Part | Chosen | Not chosen |
|---|---|---|
| Drives while dragging | Run the app's own drive layout in the browser on the plan as it would be | Slide the existing drives along with the block: wrong as soon as the order or day changes |
| Change where a drive goes | One panel, saved in one action | Separate edits in a row: stopping halfway leaves the plan in two towns |
| Guests at a meal | A list of people on the meal itself (one new column) | A table of guests: more to build, and only worth it once guests answer invitations |
| Keep what is typed | In the browser, like note drafts | In the database: follows you between devices, but needs SQL and a save on every pause |

## Design

### 1. Drives move with the block

- While a block is carried, the calendar draws the drives as they would be if it were dropped there: on the day it left, the day it's over, and the morning after each.
- A pair of places the plan already drives between keeps its real time and distance. A new pair uses the existing estimate (straight line x 1.35 at 70 km/h) and reads "~1h 20 · ~95 km".
- A gap too short for the drive shows the red "N min short" during the drag, not only after the drop.
- After the drop the preview stays until the server's real drives replace it.
- A supplier dragged in from the list gets the same preview. The list doesn't hold positions, so the server is asked for one when the drag starts; until it answers, only the name follows the pointer, as today.
- Blocks without a place (a plain "Dinner") have no drive, as today.

### 2. A drive's menu

Right-click, long press, and now also a plain click on a drive:

- **Change where this goes…**
- **Add a stop after this drive…**
- **Add a company visit after this drive…**
- **Breakfast / Lunch / Dinner after this drive**, named by the arrival time
- Open in Google Maps, Walk / Drive instead, and Delete (end the trip at …), as today

What is added starts when the drive arrives, and searches look near where it arrives. On the day's first drive, which arrives just as the first block starts, the new block goes in before that block and the drive leaves earlier. Elsewhere nothing else is moved: if the next block now starts too soon, its drive shows "N min short".

### 3. Change where this goes

1. A search opens: hotel, or town or address. Pick Varginha.
2. The panel lists what is still in the old town, all ticked:

       Move to Varginha
       [x] Checkin at Ibis Guaxupé   17:00   becomes Varginha
       [x] Dinner · Dom na Brasa     19:00   becomes Dinner
       [x] Night · Ibis Guaxupé              becomes Varginha, hotel to choose
       Stays: COOXUPE, Tue 09:00
       [ Move to Varginha ]

3. One click saves it all. The panel then offers **Choose hotel** and **Choose restaurant**, both searching in Varginha.

Rules:

- The list covers blocks within 15 km of where the drive goes now: from its arrival until the group leaves that town, that night, and the next morning's breakfast or stop before the first drive.
- A stop takes the new place and its name, and keeps its time and notes. A meal loses its restaurant and keeps its time. A night becomes the town, shown as "Overnight: Varginha · choose hotel". If a hotel was picked in step 1, the night is that hotel.
- An unticked line stays as it is.
- Supplier visits never move. They are only listed, so the drive that results is no surprise.
- If the drive goes to a supplier, flight, train or event, the entry opens that block's own panel instead, where its address or airport is changed.
- The drive home at the end of the trip: the new place becomes the drop-off.
- A drop-off or pick-up that moves also moves the trip's end or start, as it does today.

Hotel suggestions also change: they search near the night's own town once it has one, instead of always near the day's last stop.

### 4. What you type is kept

- Typed text and times survive closing the panel, clicking elsewhere and reloading. They go once saved, or with **Discard**.
- Where: place, hotel, restaurant and company searches; a block's edit panel; the visit panel (times, note, programme); leg and event sheets; new company; address; a person being added; the overview email's recipients and message; the new trip form.
- A panel that brings text back says "Not saved yet · Discard".
- If the plan changed meanwhile (the block was dragged, or a colleague edited it), the plan's value wins for that field.
- Place searches also list the last eight places picked on this trip, so a place removed by mistake is one click away.
- Kept in this browser only, per person, and cleared on sign-out, like note drafts.

### 5. Guests at a meal

The meal's panel gets a **Joining us** part above the restaurants:

       Dinner · Mon 14 Dec
       Joining us
         Felipe Souza · COOXUPE        x
         Ana Lima · Expocacer          x
       [ Add a person or company ]

- For breakfast, lunch and dinner, with or without a restaurant chosen.
- The search takes a company name. Picking one lists its people in sys, every office included; tick as many as you want, then search another company for more. The companies visited that day, the day before and the day after are offered first.
- Someone not in sys: **+ Add someone** under the company saves them to sys and adds them, as the visit host picker does. A name can also be typed with no company; then it stays on this meal only.
- Each tick is saved at once. The travellers and our staff are at the meal anyway, so they aren't listed.
- The calendar block, the itinerary, the overview email and its PDF show "with Felipe Souza (COOXUPE), Ana Lima (Expocacer)". Clients see names and companies, as they do a visit's host, never an email or phone number.
- Nobody is emailed or invited by being added.
- Guests stay when the meal moves to another time, day or restaurant, and when the evening moves to another town (the list in part 3 says "2 guests"). Plan route replaces meals today; a meal with guests is kept, and no second meal of the same name is planned that day.
- Storage: a `guests` column on `trip_plan_items`, a list of {contactId, name, company}. Apply the SQL before the code ships.

## Non-goals

- No change to how Plan route orders suppliers.
- Nights other than the one being changed stay as they are, even in the same hotel.
- No syncing of unsaved text between devices.
- No invitations to guests, and no yes or no from them.
- No SQL beyond the `guests` column. No backfill for old trips.

## Calls made by Claude (Daniel can overrule)

- The 15 km radius for "still in the old town".
- A stop's typed name is replaced when it moves, since "Checkin at Ibis Guaxupé" would be wrong in Varginha.
- Build order, so the most useful part is safe for Saturday: 3, then 2, 5, 1, 4. Anything not checked by Saturday waits until after 18 Dec.
