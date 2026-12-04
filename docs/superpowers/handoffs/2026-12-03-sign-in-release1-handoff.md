# Handoff: sign-in for clients, release 1 (2026-12-03)

This picks up where [`2026-12-03-dashboard-and-themes-handoff.md`](2026-12-03-dashboard-and-themes-handoff.md) left off. Step 1 of that work, the new main page, is built and live. That handoff's locked decisions about the theme, app bar and cards still stand, so read them there. Its queue of next work is carried over below.

**Resume point: EXECUTE [`../plans/2026-12-03-sign-in-release1.md`](../plans/2026-12-03-sign-in-release1.md) with `superpowers:subagent-driven-development`: a fresh implementer and a fresh reviewer per task. Daniel approved the plan and the method ("handoff for a fresh session to do as per this plan, yes"). Start at Task 1, which is in the sys repo, in a new worktree. No app code for this is written yet. Before starting, remind Daniel in one line that the RIC-DEC26 calendar fixes must land before 13 Dec (see Next).**

## The work (one paragraph)

trips.wolthers.com is for everyone who doesn't use sys.wolthers.com. Release 1 lets three kinds of people in:

- **Anyone with a trip code**, e.g. a client's client, types it on the sign-in page and sees that one trip.
- **Anyone whose email is listed on a trip** signs in with email and password. They get an emailed 6-digit code only the first time and after a forgotten password, and then must choose a password. They see a main page of every trip they or anyone from their company took part in, drafts included.
- **Wolthers staff** sign in with Microsoft and see everything, as today.

The sign-in page gets Microsoft's official button, one box for "Email or trip code", and the Wolthers logo, in Light and Dark.

sys gets one change: a sign-in from someone with no portal access is turned away. Portal clients such as Blaser, Douqué and Mitsui still get into their own portal.

Release 2 comes after 18 Dec and is **out of scope here**:
- a trip's code and link stop working a month after it ends, and visitors get "Request access";
- trip-code visitors lose the calendar view and comments.

## Repo state right now

**trips: `~/Documents/GitHub/trips`** (GitHub `Wolthers-Associates/trips`)
- Branch `feat/trip-planner`, tracking `origin/feat/trip-planner`.
- **4 docs commits are local only, not pushed**: `a734207`, `beb79cb`, `f618b49`, `977ae88`. Check with `git log --oneline origin/feat/trip-planner..HEAD`.
- `origin/main` = `00de5a1`: step 1 (the new main page), which is live.
- Untracked on purpose: `.impeccable/`. Never commit it.
- Pushing `main` deploys trips.wolthers.com (Vercel project `danwoltrs-projects/wolthers-travel-app`).

**sys: `~/Documents/GitHub/Wolthers-system/wolthers-app`**
- The main checkout is on `main` with **someone else's uncommitted work** (contracts files, `deno.lock`, …). Don't touch it, stash it or commit it.
- Do Task 1 in a new worktree, following sys's convention of `.claude/worktrees/<name>`. For example: `git worktree add .claude/worktrees/reject-no-portal -b fix/reject-logins-without-portal-access origin/main`, then `npm ci` there.
- Pushing sys `main` deploys sys.wolthers.com.

**Stashes:** none made in this work. Check `git stash list` in both repos anyway.

## What's done

| SHA / link | What |
|---|---|
| `00de5a1` on trips `main`, live | Step 1: new main page (cards and table), green app bar, Light/Dark/Auto. Verified live: signed-out `/` → 307 to `/login`; `/login` 200; `/dev/dashboard` 404 |
| `a734207` | `docs(sign-in)`: the design, [`../specs/2026-12-03-sign-in-and-client-trips-design.md`](../specs/2026-12-03-sign-in-and-client-trips-design.md) |
| `beb79cb` | `docs(sign-in)`: the live login triggers, and what they mean for clients |
| `f618b49` | `docs(sign-in)`: sys turns away logins without portal access |
| `977ae88` | `docs(sign-in)`: the release 1 plan (7 tasks) |
| Mockup (Daniel works over SSH; always show him artifacts, never localhost) | https://claude.ai/artifact/EZNAvjwuQSssC3VR6PAQE2. It shows sign-in in Light and Dark, every step, a trip that ended over a month ago (release 2), and Thomas's main page as a client. "Not now" was removed from the choose-a-password step. |
| Step 1 review page | https://claude.ai/artifact/RRiRbPz37BDjcXyVEbgin7 |

**Verification:** last run on `00de5a1` before the push: `npx vitest run` 43 files / 186 tests passing, `npx tsc --noEmit` clean, `npm run build` OK. Nothing was re-run since; only docs changed.

**The design was checked by a builder subagent.** Its questions were answered by Daniel or by the live database (see Locked decisions 11–12).

## Locked decisions (do NOT relitigate)

1. **Three kinds of visitor:**
   - **Trip code:** that trip's itinerary, and its files once Files exists, *nothing else*.
   - **Email and password:** a client's own trips, plus every trip anyone from their company took part in, **drafts included**. "Took part" means a `trip_people` row with `role = 'traveller'`; staff rows never count.
   - **Microsoft:** staff, unchanged.
2. **Being on a trip is the invitation.** Anyone whose email is on a traveller row can ask for a code. There are no staff invites.
3. **Codes only the first time and after a forgotten password.** After a code, choosing a password is required, with no "Not now". Daniel: "if they already have logged in once, no need to request a code to access."
4. **The trip code is only a view of the trip.** It has nothing to do with accounts: no claiming, no personal codes, no rate limit. Daniel: "trip codes can be guessed - that's fine"; "same code for the trip, so it's easily sharable". The box accepts a trip's key and its old keys (`resolveTripKey`). An editor for custom codes comes later.
5. **`@wolthers.com` emails go to Microsoft** with `login_hint`, and never get a code.
6. **The code request answers the same way, in the same ~600ms**, whether or not it sent anything. Wrong password and wrong code get neutral wording.
7. **Accounts are shared with sys and WAQC**, in the same Supabase auth. trips creates new logins **already confirmed** and without a password, and **never writes sys tables**.
8. **sys rule, Daniel's words:** "if they try to sign in to sys.wolthers.com, they can if they have a portal access, like Blaser, Douqué, Mitsui - but their portal, not the one we use, not wolthers staff. if someone outside, a client of a client, tries to access, they just get a rejection on sign in." This is plan Task 1.
9. **What a client sees:**
   - the same main page as staff, without the "+" bar, the phone "+", "+ New trip" or "Plan route";
   - the menu is just "wolthers | Trips";
   - the panel shows their email instead of "Wolthers staff", and has no Profile link;
   - cards and rows open `/trips/KEY` (the itinerary), not the calendar.

   A signed-in client sees trip pages exactly as a link visitor does. Signed in with no trips: "You're not on any trips yet".
10. **The sign-in page** follows the mockup: "clean and tight", Microsoft's own button (light and dark versions), green logo on Light and off-white on Dark, following the theme rather than pinned dark.
11. **Two releases.**
    - Release 1 (this plan) goes live **after the RIC calendar fixes, and before 13 Dec or after 18 Dec**. Nothing deploys 13–18 Dec.
    - Release 2 (after-trip rule, "Request access" as an email only, code visitors limited) comes after 18 Dec.
    - sys's change ships before or with trips release 1.
12. **Live login triggers** (from Daniel's query, 2026-12-03):
    - `on_auth_user_created` → `handle_new_user()` makes a WAQC profile only for a pending *staff* invitation. It **always** inserts a sys `user_profiles` row: `status 'pending'`, `user_type` internal for `@wolthers.com` and external otherwise, no company.
    - `on_auth_user_login` → `update_last_login()` sets `status = 'active'` at every sign-in.
    - So no client becomes staff, because trips' staff test needs `internal`. But sys's "turn away a first sign-in with no profile" never fires, which is why Task 1 exists.
    - The full text is in the design's last section.

## Files the plan creates / modifies

**sys:** modify `src/lib/auth/provision-user.ts` (the `if (existing)` branch) and its test.

**trips, new:**
- `src/lib/auth/client-access.ts`
- `src/lib/auth/sign-in-code.ts`
- `src/lib/email/sign-in-code.ts`
- `src/app/login/actions.ts`
- `src/app/login/SignInForm.tsx`
- `src/app/login/MicrosoftButton.tsx`
- `src/components/dashboard/NoTrips.tsx`
- `public/images/logos/wolthers-logo-green.svg`, copied from sys `public/logos/`
- plus tests

**trips, modified:**
- `src/lib/auth/viewer.ts`: adds the `client` kind.
- `src/lib/trips/dashboard.ts`: exports `readAll`; `loadDashboard(only?)`.
- `src/app/globals.css`: Microsoft-button and show-light/show-dark tokens.
- `src/app/login/page.tsx`: rewritten; loses `data-pinned`.
- Gain an `audience` prop:
  - `src/components/shell/menu.ts`
  - `AppBar.tsx`
  - `UserPanel.tsx`
  - `src/components/dashboard/bits.tsx` (`tripHref`)
  - `Dashboard.tsx`
  - `CardsView.tsx`
  - `TripCardView.tsx`
  - `TripTable.tsx`
- `src/app/page.tsx`
- `src/app/dev/dashboard/page.tsx` (`?audience=client`)

## Codebase anchors

**sys**
- [`provision-user.ts` ~L301–312](../../../../Wolthers-system/wolthers-app/src/lib/auth/provision-user.ts): the profile lookup and the `if (existing)` early return. The new rule goes here, before `syncUserKindMetadata`.
- `provision-user.ts` ~L249: `invitedByStaff(admin, userId)`, reused by the rule.
- `src/app/auth/callback/route.ts:54` and `src/app/api/auth/provision/route.ts:24`: the existing `rejected` branches. They sign out and go to `/auth/signout?error=<reason>`. `unknown` shows "You need an invitation to sign in…".
- `provision-user.test.ts` ~L27: the test file's own `fakeAdmin` (options `profile`, `contacts`, `companies`, `qcProfile`). The test at ~L170 needs its fixture changed (plan Task 1).

**trips**
- [`src/app/login/page.tsx`](../../../src/app/login/page.tsx): today's Microsoft-only page, the `signInWithOAuth` call to reuse.
- [`src/lib/auth/viewer.ts`](../../../src/lib/auth/viewer.ts): `getViewer`, `requireStaff`.
- [`src/lib/trips/dashboard.ts:34`](../../../src/lib/trips/dashboard.ts#L34): `loadDashboard`; `readAll` is just above it.
- [`src/lib/trips/keys.ts:31`](../../../src/lib/trips/keys.ts#L31): `resolveTripKey` (any case, old keys via `trip_key_aliases`).
- [`src/lib/trips/load.ts:54`](../../../src/lib/trips/load.ts#L54): `isStaff = viewer.kind === "staff"` strips staff-only fields.
- [`src/lib/email/send.ts`](../../../src/lib/email/send.ts): the Resend call and `EMAIL_FROM` to copy.
- [`src/test/fake-admin.ts`](../../../src/test/fake-admin.ts): the fake supports select, insert, upsert, update, delete, eq, neq, in, ilike, order, limit, range, single and maybeSingle. It caps reads at 1,000 rows like PostgREST. It has **no `.or` and no `auth.admin`**, so inject deps (`CodeDeps`) for auth calls.
- `src/components/dashboard/TripCardView.tsx:63,93` and `TripTable.tsx:124,134`: the `/calendar` links that become `tripHref`.

## Gotchas

- **Supabase codes:** mint them with `admin.auth.admin.generateLink({ type: "magiclink", email })` → `properties.email_otp`, and check them with `verifyOtp({ email, token, type: "magiclink" })`. That's what sys does and it works on this project.
- **Max Rows:** PostgREST caps reads at 1,000 rows; always page with `readAll`. Daniel was asked to confirm Supabase "Max Rows" = 1000 and hasn't answered.
- **Screenshots:** headless Chrome follows macOS dark mode. Use `--blink-settings=preferredColorScheme=1` for Light and `0` for Dark. In zsh loops never name a variable `path` (it clobbers `PATH`).
- **Live database:** a read-only check through `node --env-file=.env.local` was refused by the permission classifier. Don't work around it; give Daniel SQL to paste (he prefers that and runs it himself).
- **Shell commands:** long `&&` chains with pipes sometimes get refused; use simpler commands.
- **RIC-DEC26 has two oddities** in Daniel's own screenshot, both raised with him and not yet answered:
  - its title says "Goodme Brazil **Dec 2027**" while its dates are 13–18 Dec 2026;
  - its itinerary shows "No activities scheduled yet".
- **Files** stay under ~2000 lines (Daniel's rule). The calendar and itinerary must not change in look or behaviour until after 18 Dec.

## Next (in order)

1. **Execute this plan** (resume point). After Tasks 6 and 7, publish the screenshots as an artifact for Daniel. Push nothing without his OK.
2. **RIC-DEC26 calendar fixes, before 13 Dec.** Ask Daniel when; carried from the previous handoffs:
   - fantasy names on the calendar screen (a migration for the `trip_supplier_suggestions` and `trip_search_companies` RPCs, plus display);
   - the "+ Add a supplier" search ("carpec" found nothing; find out why first);
   - the staff-only supplier hover card (confirm its contents);
   - the routing-rule question (Santos → Guaxupé took 27 minutes more for 3 points more highway);
   - confirm the Vercel variables;
   - plan RIC-DEC26's route with him.
3. **Ship release 1:**
   - sys `fix/reject-logins-without-portal-access` → sys `main`;
   - `feat/trip-planner` → trips `main`;
   - both with Daniel's OK, after step 2, and never 13–18 Dec.
4. **After 18 Dec:**
   - a release 2 plan, from the spec sections "After the trip: sign-in only" and the code-visitor limits;
   - then steps 3 and 4 of the theme work (itinerary, calendar), each with a mockup first.
5. **Later pieces, each with its own brainstorm:**
   - **Piece 2:** writing on a trip as yourself: comments, suggestions, testimonials, and opting a testimonial onto wolthers.com.
   - **Piece 3:** a client's trips inside the sys portal. This also needs sys's Invite to upgrade an existing default-deny profile, because sys's invite refuses addresses that already have a profile.
   - **Piece 4:** Files. Exporters' PDFs, PowerPoints and meeting notes, downloadable by code visitors for at least a month.
   - Step 1b weather (OpenWeatherMap key; test it first) and step 2 New trip in both themes.
6. **Deferred minors from step 1**, still open:
   - the time-zone lookup (~36 KB) ships to the browser;
   - Table view has no "no matches" state;
   - Back after switching Cards/Table can show the earlier view;
   - root error copy shows on other screens;
   - small tidy-ups.

## Things Daniel said that should shape future work

- "trips page is for our clients too, they dont necessarily need to sign in. Can also be for a client of a client, who doesnt need to share their email address, but wants to see the trip before hand, or during the trip, with access to the files"
- "someone who signs in with their email can see all current, past, and ongoing trips - and if they access sys.wolthers.com, they can see the trips from that page too"
- "people with emails can write stuff too, on the trip's page, with comments, suggestions, testimonials, etc - testimonials can be opted to go on the public page of wolthers.com"
- "Thomas sees all trips he took part in, but also all trips his staff took part in"
- "trips.wolthers.com for everyone who doesnt use sys.wolthers, this is why I want to split it"
- "those who access with trip codes, see only that trip's page - the itinerary, and here they will be able to access the files too, but that's it"
- "after that [a month], the trip goes login only, request access for past trips"
- "sys has nothing to do with trips". He followed this with the sys rule in Locked decision 8.
- "yes, but clean and tight" (the sign-in page)

## Manual smoke test (after build, on a preview or locally)

1. **`/login` in Light, then Dark.** Check:
   - the logo swaps colour;
   - Microsoft's button is white with a grey border on Light, and dark grey on Dark.
2. **Trip codes:** type `ric-dec26`, then Continue → the RIC-DEC26 itinerary. Type `ABC-JAN27` → "No trip with that code."
3. **Staff:** type `daniel@wolthers.com` → Microsoft opens with the address filled in.
4. **A client, first time:** type the email of a traveller on a test trip → password step → "Email me a code".
   - The code arrives from trips@wolthers.com.
   - Enter it, choose a password → the main page shows only that company's trips, with no "+" bar, and cards open the itinerary.
5. **Signing in again:** sign out, then sign in with email and password, with no code.
6. **A stranger's email:** an email on no trip → the same "a code is on its way" wording, and no email arrives.
7. **sys, with the sys change deployed:** sign in at sys.wolthers.com with that client's email and password → "You need an invitation to sign in…". A Blaser portal user still gets in.
