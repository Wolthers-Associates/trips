# Sign-in and client trips, release 1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People listed on trips can sign in to trips.wolthers.com with email and password (an emailed code the first time) and see their company's trips. Anyone can open a trip by typing its code. sys turns away logins that have no portal access.

**Architecture:**
- **sys:** one new rule in its single sign-in decision point (`provisionUser`).
- **trips, the viewer:** `getViewer` gains a `client` kind. Pure code works out a client's trips from traveller rows. The main page's loader filters to those trips.
- **trips, the sign-in page:** a themed client component that talks to Supabase auth directly (password, code check, new password). Two server actions open a trip by code and send a code by email (Resend, as the trip overview already does).

**Tech Stack:** Next 16 app router, React 19, Tailwind 4, Supabase (`@supabase/ssr`, service-role admin client), Resend, vitest + Testing Library. The sys repo uses the same stack.

**Spec:** [docs/superpowers/specs/2026-12-03-sign-in-and-client-trips-design.md](../specs/2026-12-03-sign-in-and-client-trips-design.md). Release 1 only. Release 2 is out of scope: the after-trip "sign-in only" rule, "Request access", and code visitors losing the calendar and comments.

## Global Constraints

**Pushing and deploying**
- Never push either repo's `main` without Daniel's OK. Pushing trips `main` deploys trips.wolthers.com; pushing sys `main` deploys sys.wolthers.com.
- Release 1 goes live after the RIC-DEC26 calendar fixes, and nothing deploys 13–18 Dec 2026.
- sys's change must be live before or with trips release 1.
- Before any push run `npx vitest run`, `npx tsc --noEmit` and `npm run build` in the repo being pushed.

**What must not change**
- The trip pages look and work exactly as today. That covers `/trips/[key]` and its calendar, day pages, map and error page.
- A signed-in client sees a trip page exactly as a link visitor does: `isStaff` stays `viewer.kind === "staff"`.
- trips never writes sys tables (`user_profiles`, `external_user_company_grants`). It only reads them.
- No SQL and no migrations in this release.

**Naming and wording**
- Company names show as `fantasy_name ?? name` wherever a company is named.
- Copy is fixed, word for word:
  - "Sign in with Microsoft"
  - "Email or trip code"
  - "Continue"
  - "Have a trip code? It opens that trip straight away."
  - "No trip with that code."
  - "Change"
  - "Sign in"
  - "First time, or forgot your password?"
  - "Email me a code"
  - "If your email is on one of our trips, a code is on its way."
  - "Send a new code"
  - "Send a new code in {n}s"
  - "Choose a password"
  - "Next time, sign in with your email and this."
  - "At least 8 characters"
  - "Save and continue"
  - "Use at least 8 characters."
  - "That didn't work. Check your password, or email yourself a code."
  - "That code didn't work. Check the latest email, or send a new one."
  - "You're not on any trips yet"

**Microsoft's button**
- Light: fill `#FFFFFF`, 1px border `#8C8C8C`, text `#5E5E5E`.
- Dark: fill `#2F2F2F`, white text, no visible border (border `#2F2F2F`).
- 41px tall, square corners, 12px side padding, 21×21 four-square logo, 12px gap, Segoe UI Semibold 15px with a system fallback.
- Check these values against Microsoft's current branding page before building Task 6. Rule on any difference.

**Housekeeping**
- Don't commit `.impeccable/`. Keep every file under ~2000 lines.

## Review Focus

1. **An email typed with capitals or spaces** (" Thomas@JohJoh.com ") matches the same email stored on a trip in another case. *Test: Task 2.*
2. **The same person on two trips under different companies** sees both companies' trips. *Test: Task 2.*
3. **Staff rows** never qualify an email for a code and never widen a client's companies, even when a Wolthers person's personal address is on a trip as staff. *Test: Task 2.*
4. **A trip code typed in lower case, with spaces, or as an old key** opens the trip under its current key. *Test: Task 5.*
5. **A signed-in client opening a trip page** gets no staff-only fields (notes, status notes, people's emails). *Test: Task 3.*

---

### Task 1: sys turns away logins without portal access

**Where:**
- Repo `/Users/danielwolthers/Documents/GitHub/Wolthers-system/wolthers-app`.
- Its main checkout has someone else's uncommitted work, so don't touch it. Work in a new git worktree on branch `fix/reject-logins-without-portal-access`, made from `origin/main` (see superpowers:using-git-worktrees).
- Read that repo's CLAUDE.md first.

**Files:**
- Modify: `src/lib/auth/provision-user.ts`, the `if (existing)` branch of `provisionUser`.
- Test: `src/lib/auth/provision-user.test.ts`.

**Interfaces:**
- **Consumes:** `invitedByStaff(admin, userId)`, already in the file.
- **Produces:** `provisionUser` can now return `{ kind: "rejected", reason: "unknown" }` for an existing profile. The callers' existing `rejected` branches already sign the person out and show sys's "You need an invitation to sign in…" copy.

**The rule:** an existing profile is turned away when all of these hold:
- `user_type === "external"`;
- `linked_company_id` is null;
- it has no `external_user_company_grants` row;
- `invitedByStaff` is false.

Two things never happen for an existing profile:
- the auth user is never deleted, because the login may belong to trips;
- nothing goes to `access_attempts`, and no staff notice is sent.

Internal, field, Nespresso and every other `user_type` are unaffected.

- [ ] **Step 1:** Extend the test file's `fakeAdmin` options:
  - `profile` takes `linked_company_id?: string | null` and `invited_by?: string | null`;
  - new `grants?: string[]` (company ids in `external_user_company_grants` for this user);
  - new `inviterType?: string` (the `user_type` of the `invited_by` profile).

  Then write these tests in a new `describe("provisionUser — existing logins need portal access")`:
  - `"turns away an existing external login with no portal access, keeping the login"`:
    - expect `{ kind: "rejected", reason: "unknown" }`;
    - `deleteUser` not called;
    - no `access_attempts` insert;
    - `sendAccessRejectNotification` not called.
  - `"lets in an existing external login with a company grant"`: `kind: "existing"`.
  - `"lets in an existing external login with a linked company"`: `kind: "existing"`.
  - `"lets in an existing external login invited by Wolthers staff (grants come at activation)"`: `invited_by` set, `inviterType: "internal"`; expect `kind: "existing"`.
  - `"still turns away an external login invited by another external user with no grant"`: `inviterType: "external"`; expect rejected.
  - `"lets in existing internal, field and nespresso profiles untouched"`: `kind: "existing"` for each.

  The existing test `"leaves an existing profile alone (invited users get grants at activation)"` needs its fixture changed to a staff-invited external profile. Its assertions stay the same.
- [ ] **Step 2:** Run `npx vitest run src/lib/auth/provision-user.test.ts`. Expected: the new "turns away" tests FAIL (they get `existing`); the rest pass.
- [ ] **Step 3:** In the `if (existing)` branch:
  - select `"id, user_type, linked_company_id, invited_by"`;
  - apply the rule before `syncUserKindMetadata`;
  - query grants as `.from("external_user_company_grants").select("company_id").eq("user_id", user.id).limit(1)`;
  - a lookup error throws, i.e. fails closed, like the profile lookup.
- [ ] **Step 4:** Run `npx vitest run` and `npx tsc --noEmit`. Expected: all pass.
- [ ] **Step 5:** Commit in the worktree: `fix(auth): turn away existing logins that have no portal access`. Don't push.

### Task 2: Which trips a client sees (pure, plus loader)

**Files:**
- Create: `src/lib/auth/client-access.ts`.
- Modify: `src/lib/trips/dashboard.ts` (export `readAll`).
- Test: `src/lib/auth/client-access.test.ts`.

**Interfaces:**
- **Consumes:**
  - `readAll` from `src/lib/trips/dashboard.ts`, exported as is (it pages by 1,000 and throws `DASHBOARD_READ_FAILED`);
  - `createAdminClient`.
- **Produces:**
  ```ts
  export interface TravellerRow {
    trip_id: string; company_id: string | null; guest_name: string | null; guest_email: string | null;
    user_profiles: { full_name: string | null; email: string | null; linked_company_id: string | null } | null;
    contacts: { name: string | null; email: string | null; company_id: string | null } | null;
  }
  export interface ClientAccess { tripIds: string[]; name: string }
  export function normaliseEmail(email: string): string;            // trim + lower-case
  export function accessFor(email: string, rows: TravellerRow[]): ClientAccess | null;
  export async function loadTravellers(): Promise<TravellerRow[]>;  // trip_people, role = 'traveller', paged
  export async function clientAccess(email: string): Promise<ClientAccess | null>;
  ```

**How a row reads** (per the spec):
- **Email:** first non-empty of `user_profiles.email`, `contacts.email`, `guest_email`, normalised.
- **Company:** first non-null of `company_id`, `contacts.company_id`, `user_profiles.linked_company_id`.
- **Name:** first non-empty of `user_profiles.full_name`, `contacts.name`, `guest_name`. Fall back to the email.

**What `accessFor` returns:**
- `null` when no row has the email.
- Otherwise `tripIds`: the trips of their own rows, plus the trips of any row whose company is one of their own rows' companies. Deduplicated and sorted.

- [ ] **Step 1:** Write these tests:
  - `"matches an email whatever its case and spaces"`: rows hold `thomas@johjoh.com`; `accessFor(" Thomas@JohJoh.com ", rows)` is not null.
  - `"returns null for an email on no trip"`.
  - `"adds every trip a colleague from the same company took part in"`:
    - Thomas is on t1 under company `joh`; Roger is on t2 and t3 under `joh`; Ola is on t4 under `nrd`;
    - expect `tripIds` `["t1","t2","t3"]`.
  - `"a guest with no company sees only their own trips"`.
  - `"one person under two companies sees both companies' trips"`.
  - `"reads the company from the contact card, then the sys account, when the row has none"`.
  - `"names the person from their sys account, then contact card, then guest name"`.
  - `"loadTravellers reads only travellers, past 1,000 rows"`: uses `fakeAdmin` with 1,205 trip_people rows, some with role `staff`; expect 1,205 minus the staff rows. Calls `loadTravellers` through a mocked `createAdminClient`, the same way dashboard.test.ts does.
  - `"staff rows never count"`:
    - the fake holds one `staff` row with Thomas's email on t9, and one `staff` row under company `joh` on t8;
    - `clientAccess("thomas@johjoh.com")` (through the same mock) has neither t8 nor t9;
    - an email that appears only on a staff row gets `null`.
- [ ] **Step 2:** Run `npx vitest run src/lib/auth/client-access.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement. `loadTravellers` selects `"trip_id, company_id, guest_name, guest_email, user_profiles(full_name, email, linked_company_id), contacts(name, email, company_id)"` with `.eq("role", "traveller").order("id")`.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(auth): work out a client's trips from who took part`.

### Task 3: The `client` viewer and a filtered main-page loader

**Files:**
- Modify: `src/lib/auth/viewer.ts`, `src/lib/trips/dashboard.ts`.
- Test: `src/lib/auth/viewer.test.ts`, `src/lib/trips/dashboard.test.ts`, `src/lib/trips/load.test.ts` (or the file that already tests `loadTripView`).

**Interfaces:**
- **Produces:**
  - `Viewer = staff (unchanged) | { kind: "client"; userId: string; email: string } | { kind: "public" }`.
  - `getViewer` returns `client` for anyone signed in who isn't staff, with `email` normalised. A signed-in person on no trip is still `client`; the main page sorts that out.
  - `loadDashboard(only?: string[]): Promise<DashboardTrip[]>`:
    - with `only`, every query is limited to those trips (`.in("id", only)` on trips, `.in("trip_id", only)` on the rest);
    - `only` empty returns `[]` without querying.

- [ ] **Step 1:** Write these tests:
  - viewer: `"a signed-in non-staff person is a client, with their email lower-cased"`.
    - The existing tests that expected `public` for a signed-in non-staff person change to `client`.
    - Signed out stays `public`.
  - dashboard: `"loads only the given trips"`: two trips in the fake; `loadDashboard(["t1"])` returns only t1, and its people and items.
  - dashboard: `"loads nothing for an empty list"`: no `from` calls recorded.
  - load: `"a signed-in client gets no staff-only fields"`: `loadTripView(id, { kind: "client", userId: "u", email: "thomas@johjoh.com" })` has null `notes`, null `statusNote` and null people emails.
- [ ] **Step 2:** Run `npx vitest run src/lib/auth src/lib/trips`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement. `requireStaff` is unchanged.
- [ ] **Step 4:** Run `npx vitest run` and `npx tsc --noEmit`. Expected: all pass. The type check finds any `switch` on `viewer.kind` that needs the new case.
- [ ] **Step 5:** Commit: `feat(auth): signed-in clients, and a main-page loader limited to their trips`.

### Task 4: Sign-in codes by email

**Files:**
- Create: `src/lib/auth/sign-in-code.ts`, `src/lib/email/sign-in-code.ts`.
- Test: `src/lib/auth/sign-in-code.test.ts`, `src/lib/email/sign-in-code.test.ts`.

**Interfaces:**
- **Consumes:** `loadTravellers`, `accessFor`, `normaliseEmail` (Task 2).
- **Produces:**
  ```ts
  // src/lib/email/sign-in-code.ts
  export function renderSignInCodeEmail(code: string): { subject: string; html: string; text: string };
  export async function sendSignInCodeEmail(to: string, code: string): Promise<void>;
  // src/lib/auth/sign-in-code.ts
  export interface CodeDeps {
    travellers: () => Promise<TravellerRow[]>;
    ensureUser: (email: string) => Promise<void>;   // admin.createUser({ email, email_confirm: true }); "already registered" is fine
    mintCode: (email: string) => Promise<string>;   // admin.generateLink({ type: "magiclink", email }) → properties.email_otp
    send: (to: string, code: string) => Promise<void>;
  }
  export async function sendSignInCodeIfOnATrip(email: string, deps?: CodeDeps): Promise<boolean>;
  ```

**The email:**
- From `process.env.EMAIL_FROM ?? "Wolthers Trips <trips@wolthers.com>"`, using the same Resend call as `src/lib/email/send.ts`.
- Subject: `Your Wolthers Trips code: {code}`.
- Body: one short paragraph, "Your sign-in code is {code}. It works once and expires soon. If you didn't ask for it, you can ignore this email.", with the code in large type in the HTML.

**When a code is sent:** only when all of these hold:
- the email is valid-looking (contains `@`);
- it isn't `@wolthers.com`;
- `accessFor` finds it.

Then `ensureUser`, then `mintCode`, then `send`, in that order. The function returns whether it sent.

- [ ] **Step 1:** Write these tests, with fake `CodeDeps`:
  - `"sends a code to an email on a trip"`: `send` is called once with the normalised email and the minted code.
  - `"sends nothing for an email on no trip"`: no `ensureUser`, `mintCode` or `send` call; returns false.
  - `"sends nothing for a wolthers.com address"`, even one that is on a trip.
  - `"creates the login before minting the code"`: the call order is `ensureUser` before `mintCode`.
  - email: `"puts the code in the subject and both bodies"`.
- [ ] **Step 2:** Run `npx vitest run src/lib/auth/sign-in-code.test.ts src/lib/email/sign-in-code.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. The default `deps` use `createAdminClient().auth.admin` and `sendSignInCodeEmail`.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(auth): email a sign-in code to people on trips`.

### Task 5: Sign-in server actions

**Files:**
- Create: `src/app/login/actions.ts` (`"use server"`).
- Test: `src/app/login/actions.test.ts`.

**Interfaces:**
- **Consumes:** `resolveTripKey` (`src/lib/trips/keys.ts`), `sendSignInCodeIfOnATrip` (Task 4).
- **Produces:**
  ```ts
  export const MIN_ANSWER_MS = 600;
  export async function openTrip(code: string): Promise<{ key: string } | null>;   // trims; resolveTripKey; canonical key
  export async function requestSignInCode(email: string): Promise<void>;           // never throws, never says whether it sent
  ```

`requestSignInCode` waits until at least `MIN_ANSWER_MS` have passed, whatever happened. It catches and logs any error from sending.

- [ ] **Step 1:** Write these tests, with `resolveTripKey` and `sendSignInCodeIfOnATrip` mocked:
  - `"opens a trip by a code typed in lower case with spaces"`: `openTrip("  ric-dec26 ")` → `{ key: "RIC-DEC26" }`, and the mock was called with `"ric-dec26"`.
  - `"opens a trip by an old key, under its current key"`: the mock returns `{ canonicalKey: "RIC-DEC26", isAlias: true }` → `{ key: "RIC-DEC26" }`.
  - `"returns null for an unknown code"`.
  - `"takes at least 600ms whether or not a code was sent"`: with fake timers, both a `true` and a `false` mock resolve only after `MIN_ANSWER_MS`.
  - `"swallows a sending error"`: the mock rejects; `requestSignInCode` still resolves.
- [ ] **Step 2:** Run `npx vitest run src/app/login/actions.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`. Expected: all pass.
- [ ] **Step 5:** Commit: `feat(login): open a trip by code; ask for a sign-in code`.

### Task 6: The sign-in page

**Files:**
- Modify:
  - `src/app/globals.css`, adding tokens. Light and dark values, in all three blocks:
    - `--t-ms-bg` `#FFFFFF` / `#2F2F2F`
    - `--t-ms-ink` `#5E5E5E` / `#FFFFFF`
    - `--t-ms-line` `#8C8C8C` / `#2F2F2F`
    - `--t-show-light` `block` / `none`
    - `--t-show-dark` `none` / `block`

    `@theme inline` gains `--color-ms`, `--color-ms-ink`, `--color-ms-line`.
  - `src/app/login/page.tsx`, rewritten: a server component without `data-pinned`.
- Copy: `public/images/logos/wolthers-logo-green.svg`, from sys's `public/logos/wolthers-logo-green.svg`.
- Create: `src/app/login/MicrosoftButton.tsx`, `src/app/login/SignInForm.tsx` (`"use client"`).
- Test: `src/app/login/SignInForm.test.tsx`. `src/app/globals.test.ts` already checks that every light token has a dark one.

**Interfaces:**
- **Consumes:** `openTrip`, `requestSignInCode` (Task 5); `createClient` from `src/lib/supabase/client.ts`.
- **Produces:**
  - `MicrosoftButton({ onClick, busy, loginHint? })`.
  - `SignInForm()`, holding the step `"start" | "password" | "code" | "choose"`.

**Layout:** as the mockup (https://claude.ai/artifact/EZNAvjwuQSssC3VR6PAQE2).
- A 380px column, centred on `bg-page`, in a `bg-card` box with a `border-line` border and 14px corners.
- The logo lockup: green logo (shown via `display: var(--t-show-light)`) and off-white logo (`var(--t-show-dark)`), 30px tall, then a thin rule, then "Trips".
- Inputs and the green button are 44px tall with 10px corners.

**Behaviour:**
- **Start, an email:** a typed value containing `@` is an email.
  - `@wolthers.com` (case-insensitive): `signInWithOAuth({ provider: "azure", options: { redirectTo: origin + "/auth/callback", scopes: "openid profile email", queryParams: { login_hint } } })`.
  - Otherwise: the password step.
- **Start, a code:** anything else goes to `openTrip`. A hit does `router.push("/trips/" + key)`; a miss shows "No trip with that code."
- **Password:** `signInWithPassword` → `router.replace("/")`. On failure: "That didn't work. Check your password, or email yourself a code."
- **"Email me a code":** `requestSignInCode`, then the code step, starting a 30-second wait.
- **Code:** `verifyOtp({ email, token, type: "magiclink" })` → the choose step. On failure: "That code didn't work. Check the latest email, or send a new one."
- **Choose:**
  - fewer than 8 characters: "Use at least 8 characters.";
  - otherwise `updateUser({ password })` → `router.replace("/")`.
  - There is no way to skip this step.
- **"Change"** returns to start, keeping the typed email.

**Steps:**
- [ ] **Step 1:** Write these tests, with `@/lib/supabase/client`, `./actions` and `next/navigation` mocked:
  - `"a trip code opens the trip"`: type `ric-dec26`, Continue → `openTrip("ric-dec26")`, then `push("/trips/RIC-DEC26")`.
  - `"an unknown code says so"` → "No trip with that code." is shown.
  - `"a wolthers.com email goes to Microsoft with the address filled in"` → `signInWithOAuth` gets `queryParams.login_hint` `"daniel@wolthers.com"`.
  - `"another email moves to the password step"` → a password field shows, and the email is shown with "Change".
  - `"a wrong password gets the neutral message"`.
  - `"asking for a code shows the code step and waits 30s to resend"` → "If your email is on one of our trips, a code is on its way." and "Send a new code in 30s".
  - `"a good code moves to Choose a password, with no way to skip"`: `verifyOtp` is called with `type: "magiclink"`; there's no "Not now".
  - `"a short password is refused"` → "Use at least 8 characters.", and `updateUser` is not called.
  - `"Change goes back to the start with the email kept"`.
- [ ] **Step 2:** Run `npx vitest run src/app/login`. Expected: FAIL.
- [ ] **Step 3:** Implement, and copy the logo.
- [ ] **Step 4:** Run `npx vitest run`, `npx tsc --noEmit` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** Take screenshots with headless Chrome of `/login` in Light (`--blink-settings=preferredColorScheme=1`) and Dark (`=0`), at 1440 and at 390 wide. Compare them with the mockup.
- [ ] **Step 6:** Commit: `feat(login): Microsoft's button, one box for email or trip code, passwords with a first-time code`.

### Task 7: The client's main page

**Files:**
- Modify:
  - `src/components/shell/menu.ts`
  - `src/components/shell/AppBar.tsx`
  - `src/components/shell/UserPanel.tsx`
  - `src/components/dashboard/bits.tsx`
  - `src/components/dashboard/Dashboard.tsx`
  - `src/components/dashboard/CardsView.tsx`
  - `src/components/dashboard/TripCardView.tsx`
  - `src/components/dashboard/TripTable.tsx`
  - `src/app/page.tsx`
  - `src/app/dev/dashboard/page.tsx`
- Create: `src/components/dashboard/NoTrips.tsx`.
- Test: `src/components/shell/AppBar.test.tsx`, `src/components/dashboard/Dashboard.test.tsx`, `src/components/dashboard/TripTable.test.tsx`.

**Interfaces:**
- **Consumes:** `Viewer` `client` (Task 3), `clientAccess` (Task 2), `loadDashboard(only)` (Task 3).
- **Produces:**
  - `export type Audience = "staff" | "client"` and `export function menuFor(audience: Audience)` in `menu.ts`. A client's menu is Trips only.
  - `export function tripHref(key: string, audience: Audience): string` in `bits.tsx`: `/trips/{key}` for a client, `/trips/{key}/calendar` for staff.
  - `AppBar({ current, name, theme, audience = "staff", email })`. `UserPanel` takes the same two additions.
    - For a client, the panel's second line is `email` (instead of "Wolthers staff"), and there is no Profile link.
  - `Dashboard`, `CardsView`, `TripCardView` and `TripTable` take `audience?: Audience` (default `"staff"`). For a client they leave out:
    - `AddTripBar`;
    - `NewTripFab`;
    - the table view's "+ New trip";
    - "Plan route": the unplanned box keeps "Route not planned yet" without the link.

    Cards and rows open `tripHref`.
  - `NoTrips()`: the line "You're not on any trips yet" and a Sign out form (`POST /auth/signout`), under the AppBar.
- **`page.tsx`:**
  - staff: as now;
  - client: `access = await clientAccess(viewer.email)`.
    - `null` → AppBar + `NoTrips`.
    - Otherwise → AppBar (`name = access.name`, `email = viewer.email`, `audience = "client"`) + Dashboard of `loadDashboard(access.tripIds)` with `audience = "client"`.
  - public: `redirect("/login")`.
- **Dev preview:** `/dev/dashboard?audience=client` shows the client version.

**Steps:**
- [ ] **Step 1:** Write these tests:
  - AppBar: `"a client sees only Trips in the menu, their email in the panel, and no Profile link"`.
  - Dashboard: `"a client gets no + bar, no + New trip and no Plan route"`, checked in both views.
  - Dashboard: `"a client's card opens the trip page, staff's opens the calendar"`, checking the `href` values.
  - TripTable: `"a client's row opens the trip page"`, checking `push("/trips/JOH-DEC26")`.
- [ ] **Step 2:** Run `npx vitest run src/components`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx vitest run`, `npx tsc --noEmit` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** Take screenshots of `/dev/dashboard?audience=client` and `/dev/dashboard?audience=client&view=table`, at 1440 and 390, in Light and Dark.
- [ ] **Step 6:** Commit: `feat(dashboard): a client's main page, their trips only`.

---

## Before handing over

- Publish the screenshots from Tasks 6 and 7 as a claude.ai artifact for Daniel. He works over SSH, so never give localhost links.
- Ask Daniel before pushing either repo. sys first, or both together. Never between 13 and 18 Dec.
