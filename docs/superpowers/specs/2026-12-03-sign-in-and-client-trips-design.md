# Sign-in page and client trips — design

**Date:** 2026-12-03 · **Status:** approved by Daniel 2026-12-03, pending open question 1 (the login trigger) · **Repo:** trips (trips.wolthers.com)

## Why

trips.wolthers.com is for everyone who doesn't use sys.wolthers.com: clients without a sys portal, their guests, and a client's own clients. Today only Wolthers staff can sign in, and everyone else sees a trip through its link. Daniel wants two ways in besides Microsoft:

- **A trip code** for anyone who just wants to see one trip, before or during it, without giving an email: the itinerary, and later the files Wolthers uploads there (files stay downloadable for at least a month; that belongs to the Files piece).
- **Email and password** for people who want all their trips in one place: current, upcoming and past.

Clients who do have the sys portal will see the same trips layout inside sys, so they never sign in twice. That is a separate piece in sys.

## The pieces, in order

1. **This design:** the sign-in page, email accounts for people on trips, and a client's main page.
2. Writing on a trip's page as yourself: comments, suggestions, testimonials, and opting a testimonial onto wolthers.com.
3. A client's trips inside sys's portal (sys repo).
4. Files on a trip.

The RIC-DEC26 calendar fixes still have to land before 13 Dec; piece 1 is sized to fit in front of them.

## Who sees what

| Visitor | How they get in | What they see |
|---|---|---|
| Anyone with a trip code or link | Types the code, or opens the link | That one trip's itinerary, and its files once Files exists. Nothing else: not the calendar, not comments (Daniel: "see only that trip's page - the itinerary, and here they will be able to access the files too, but that's it") |
| Someone whose email is on a trip | Email and password | Their main page: every trip they or anyone from their company took part in, drafts included, then each trip as today |
| Wolthers staff | Microsoft | Everything, as today |

**"Took part in"** means listed on the trip as a traveller (`trip_people.role = 'traveller'`). Staff rows never count.

**A person's email on a trip** is the first of: their sys account's email (`user_profiles.email` via `user_profile_id`), their contact card's email (`contacts.email` via `contact_id`), or the guest email typed on the trip (`guest_email`). Matching is case-insensitive and ignores surrounding spaces.

**A person's company on a trip** is the first of: `trip_people.company_id`, their contact card's `company_id`, their sys account's `linked_company_id`.

**A signed-in client's trips** are the trips where a traveller has their email, plus the trips where a traveller belongs to one of their companies (the companies of their own traveller rows). A guest with no company sees only their own trips. If their company is the client on a trip but none of its people went, the trip doesn't show.

Example: Thomas (Joh Joh) was on 2 trips; his colleagues were on 4 others. He sees all 6, drafts included.

**Today a link also opens the calendar view and lets anyone comment.** Taking those away from code and link visitors changes the itinerary and calendar, which stay untouched during RIC-DEC26 (13–18 Dec). So that change lands after 18 Dec, alongside piece 2 (writing as yourself), unless Daniel wants it sooner. Signed-in clients and staff keep the calendar view and comments.

## Goals

- The sign-in page from the agreed sketch, clean and tight, in Light and Dark.
- Microsoft's official "Sign in with Microsoft" button, in its light and dark versions.
- One box for an email or a trip code.
- Email accounts for people on trips, with an emailed code only the first time and after a forgotten password.
- A client's main page: the existing cards and table, their trips only.

## Non-goals

- Writing on trips (piece 2), trips in sys (piece 3), files (piece 4).
- Letting staff give a trip a custom code. Codes a trip already has (its key and its old keys) work in the box; an editor for new ones comes later.
- Limiting wrong trip-code guesses. Daniel: guessable codes are fine.
- Changing how the itinerary or calendar look or work. They stay as they are until after 18 Dec; only the door in front of an ended trip is new.

## Anti-goals (a failure even if it works)

- A client seeing a trip none of their people took part in. That would show who else Wolthers travels with.
- The sign-in page telling a stranger whether an email is on any trip, or has an account.
- A trips account showing anything in sys. trips never writes sys profiles or grants itself; see "What the shared login database does" for what a trips login looks like to sys.
- Staff Microsoft sign-in breaking, especially during RIC-DEC26 (13–18 Dec).

## Approaches considered

**How email people get a password**

- *A. Set it in sys:* "No password yet?" links to sys's sign-in. Dropped: these people don't use sys.
- *B. Staff invite each person:* nobody gets in until staff press "Invite". Dropped: double work, and forgotten guests are locked out.
- **1. Being on a trip is the invitation (picked):** anyone whose email is on a trip can ask for a code, by email, to set a password. Picked because Wolthers already decides who is on a trip.

**What the trip code is for**

- Per-person codes, and a trip code that could also set a password, were considered and dropped. Daniel: the trip code is only a view of the trip; nothing about accounts.

## The sign-in page (`/login`)

Converted to the theme: it follows Light, Dark and Auto like the main page, and loses `data-pinned`. Logo first: green on Light, off-white on Dark (copy `wolthers-logo-green.svg` from sys's `public/logos/` into `public/images/logos/`).

```
          [ Wolthers logo ]

   ┌─────────────────────────────┐
   │ ■■ Sign in with Microsoft   │
   └─────────────────────────────┘
   ───────────── or ─────────────
   [ Email or trip code          ]
   [          Continue           ]
```

**Microsoft's button.** Use Microsoft's published values:
- Light version: white fill, 1px border `#8C8C8C`, text `#5E5E5E`.
- Dark version: fill `#2F2F2F`, white text, no border.
- Both: 41px tall, square corners, 12px padding, the 21×21 four-square logo with 12px before the text, Segoe UI Semibold 15px (falling back to the system font).
- Wording: "Sign in with Microsoft".

The builder checks these values against Microsoft's current branding page before building.

**The box decides by what's typed:**

- **Contains `@`: an email.**
  - A `@wolthers.com` address goes straight to Microsoft, pre-filled, as sys does (staff sign in through Microsoft, where the company's two-step check applies).
  - Any other email moves to the password step.
- **Anything else: a trip code.**
  - It is checked on the server, the same way a trip link is (key or old key, any case).
  - A match opens the trip page. Otherwise: "No trip with that code."

**Password step:**
- The email is shown with "Change".
- Then a password box and "Sign in".
- Under it, one link: "First time, or forgot your password? Email me a code."

**Code step:**
- Wording: "If your email is on one of our trips, a code is on its way."
- A 6-digit box and "Continue".
- "Send a new code", with a 30-second wait between sends.

**Choose a password:**
- After a correct code: "Choose a password" (at least 8 characters), then "Save and continue", which goes to the main page.
- There is no way to skip this: once someone has signed in once, they never need a code again (Daniel: "if they already have logged in once, no need to request a code to access"). After that it's email and password, or nothing at all on a device where they're still signed in (sessions last until they sign out).

Wrong password, wrong code and unknown email all get wording that gives nothing away:
- "That didn't work. Check your password, or email yourself a code."
- "That code didn't work. Check the latest email, or send a new one."

## Codes by email

- **Who can get a code:**
  - an email that belongs to a traveller on at least one trip (as defined above);
  - and is not `@wolthers.com`.
- **What the visitor is told:** the same answer in the same time (a fixed ~600ms, as sys does), whether or not a code was sent.
- **How it is sent:**
  - Use Supabase's admin `generateLink` (magic-link type) to mint the code, creating the auth user first if the email has none.
  - Send it with the existing Resend setup from "Wolthers Trips <trips@wolthers.com>": a short email with the code in large type, valid for as long as Supabase keeps it.
  - The page verifies it with `verifyOtp`.
- **Accounts that already exist:** the auth user may already exist, from sys or WAQC. Reusing it is fine. The code proves the person owns the email, which is exactly what sys's own codes prove, and nothing in trips grants sys access.
- **Choosing a password** uses `updateUser({ password })` on the signed-in session.
- **New accounts are created already confirmed**, with no password. Someone who asks for a code and never types it in leaves an account behind. If it were unconfirmed, sys would later refuse to invite that address ("unconfirmed login"); a confirmed one with no password is treated by sys as an existing user, and it still can't be signed into without a code. This depends on open question 1. *(My call.)*

## Signed-in people (`getViewer`)

Three kinds:

- **staff** — unchanged.
- **client** — signed in, and their email is on at least one trip as a traveller. Carries:
  - their email;
  - a display name (from their traveller row: sys account name, then contact name, then guest name; falling back to the email);
  - the set of trip ids they can see.
- **public** — everyone else, as today.

Someone signed in whose email is on no trip, e.g. a sys or WAQC account, sees a short "You're not on any trips yet" page with Sign out.

A client counts as a client however they signed in, including Microsoft.

## After the trip: sign-in only

A trip's code and link work until **one month after its last day** (Daniel: "at least for a month… after that, the trip goes login only, request access for past trips").

**After that, signed-in people who can see the trip** open it as before:
- staff;
- clients whose list includes it.

**Everyone else** reaching the trip by its code, its link, its calendar or day pages, or its map image sees a short page:
- the trip's title and dates, and the words "This trip has ended";
- "Sign in" (to `/login`, coming back to the trip afterwards);
- "Request access".

**"Request access":**
- Asks for a name, an email and an optional note.
- Emails the trip's Wolthers staff from trips@wolthers.com, with reply-to set to the requester.
- What approving a request gives the person is open question 2 below.
- If the trip has no Wolthers staff on it (likely for older trips), the request goes to Daniel. *(My call.)*

**What this covers and doesn't:**
- It covers every trip that ended more than a month ago, including old ones, from the day it ships.
- RIC-DEC26 (ends 18 Dec) stays open until 18 Jan 2027.
- The itinerary and calendar themselves don't change. Only the door in front of them does.

## A client's main page (`/`)

The same page as staff, filtered to the client's trips, and with these left out:
- the "+" bar;
- the phone "+" button;
- "+ New trip";
- "Plan route";
- Fleet, Companies and Files in the menu. The bar reads "wolthers | Trips".

A card or row opens the trip page (`/trips/KEY`), not the calendar.

The user panel shows:
- their name and email, where staff see "Wolthers staff";
- Light / Dark / Auto;
- Sign out.

There is no Profile link (that is sys).

Search, sorting, the Cards/Table switch and the countdowns work as for staff.

## Testing that matters most

- **Trip list:**
  - a client never receives a trip with none of their people on it;
  - staff rows never widen a client's companies;
  - a guest with no company sees only their own trips.
- **Codes:** the request answers identically for an email on a trip, one on no trip, and a `@wolthers.com` one, and sends only for the first.
- **The box:**
  - `@` → email;
  - `@wolthers.com` → Microsoft;
  - a code → trip page;
  - an unknown code → "No trip with that code".
- **Sign-in look:** in Light and Dark, with screenshots, before Daniel's review.

## Left to the builder

- File and component layout.
- How the client's trip ids are queried, provided the rules above hold and reads page past 1,000 rows like the main page's loader.
- The exact wording of the code email, within the tone above.
- Whether trip-code lookup happens in a server action or a route.

## Open questions for Daniel

All three are settled: 2 and 3 by Daniel ("ok"), 1 by the query's result (below).

1. **What the shared login database does when trips creates an account.**
   - **What we know:**
     - WAQC's migrations add a "new account" trigger that gives every new login a QC profile.
     - An older sys design extended that trigger to also create an *active internal* sys profile. sys's current code suggests that part was removed, but nothing in the repos proves it.
   - **Why it matters:** if it's still live, every client who asks trips for a code would become active Wolthers staff: they'd see every trip, and they'd get into sys.
   - **What to do:** paste this in the Supabase SQL editor and send back the result. If the trigger needs changing, that change ships before piece 1.
   ```sql
   select t.tgname, p.proname, pg_get_functiondef(p.oid)
   from pg_trigger t join pg_proc p on p.oid = t.tgfoid
   where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal;
   ```
2. **What approving a "Request access" gives the person.** *Decided:* for now the request is just an email to the trip's team, who reply by hand. A proper "Approve" step comes with Files. (Adding them as a traveller would open the trip to their colleagues, and their colleagues' trips to them.)
3. **One release or two, given RIC-DEC26.** *Decided:* two.
   - **Release 1, before 13 Dec**, after the RIC calendar fixes: the sign-in page and the client's main page.
   - **13–18 Dec:** nothing deploys.
   - **Release 2, after 18 Dec:**
     - the after-trip "sign-in only" rule and "Request access";
     - trip-code visitors losing the calendar view and comments.

## What the shared login database does (answer to question 1)

Daniel ran the query on 2026-12-03. Two triggers sit on `auth.users`.

**`on_auth_user_created` → `handle_new_user()`**
- **WAQC:** it makes a QC profile only for a pending staff invitation (QC roles other than client, supplier or buyer). A trips client gets none.
- **sys:** it always inserts a sys `user_profiles` row, the "default-deny row":
  - `status 'pending'`, empty permissions and departments;
  - `user_type 'internal'` for `@wolthers.com`, `'external'` for everyone else;
  - no `linked_company_id`.

**`on_auth_user_login` → `update_last_login()`**
- On every sign-in it sets that row's `status = 'active'`.

**What this means for trips:**
- **No client becomes staff.** trips' staff test needs `user_type = 'internal'`, and only `@wolthers.com` addresses get that. trips never sends those a code; they go to Microsoft.
- **Today a trips client could also sign into sys.wolthers.com** with the same email and password. sys lets in anyone with an existing profile, the trigger gives every login one, and sys's portal would show them an empty shell (no data: its rules limit the portal to granted companies).
- **Daniel's rule:** "if they try to sign in to sys.wolthers.com, they can if they have a portal access, like Blaser, Douqué, Mitsui - but their portal, not the one we use, not wolthers staff. if someone outside, a client of a client, tries to access, they just get a rejection on sign in."
- **So release 1 includes one change in sys** (the sys repo; it ships before trips release 1 goes live):
  - At sys sign-in (`provisionUser`, used by `/auth/callback` and `/api/auth/provision`), an existing *external* profile is turned away when all three hold:
    - it has no portal access: no row in `external_user_company_grants` and no `linked_company_id`;
    - it wasn't invited by Wolthers staff (`invited_by` is not an internal user);
    - it is not a field or Nespresso profile.
  - What they see is sys's existing "You need an invitation to sign in…" message.
  - Portal clients and staff are unaffected.
  - The sys plan task confirms the exact test against sys's code, including how invited people get their grants on first sign-in.
- **sys's "Invite" refuses an address that already has a profile** ("This person already has an account"). Inviting a trips client into the sys portal therefore needs piece 3 to upgrade that existing default-deny row, rather than insert a new one.
- **Creating new trips accounts already confirmed** (see Codes by email) stays right: sys's invite refuses existing profiles whether or not the login is confirmed.

**Seen in passing, not changed here:** because `update_last_login()` activates every profile at sign-in, a brand-new `@wolthers.com` Microsoft login is active internal staff from its first sign-in. Only Wolthers can create `@wolthers.com` Microsoft accounts.

