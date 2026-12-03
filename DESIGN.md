---
name: Wolthers Trips
description: Every trip carries a shipping mark, stenciled like the mark on an export coffee sack.
colors:
  green: "#1F6B3A"
  green-deep: "#16502B"
  green-tint: "#DCE8DE"
  red: "#B3261E"
  red-tint: "#F5E0DC"
  blue: "#1D4E89"
  blue-tint: "#DCE4EF"
  jute: "#B08F5A"
  jute-deep: "#7E643A"
  jute-light: "#D9C6A0"
  kraft: "#E3D2AC"
  ground: "#ECEEEE"
  panel: "#F7F8F8"
  field: "#FFFFFF"
  ink: "#191917"
  ink-2: "#424646"
  ink-3: "#5D6262"
  rule: "#D2D5D5"
  rule-strong: "#B2B6B6"
  rail: "#191917"
  rail-ink: "#ECE9DF"
  rail-muted: "#A19E92"
typography:
  display:
    fontFamily: "Big Shoulders Stencil Display, Arial Narrow, sans-serif"
    fontSize: "clamp(56px, 8vw, 104px)"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "0.015em"
  daymark:
    fontFamily: "Big Shoulders Stencil Display, Arial Narrow, sans-serif"
    fontSize: "40px"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "0.015em"
  stencil-tag:
    fontFamily: "Big Shoulders Stencil Display, Arial Narrow, sans-serif"
    fontSize: "22px"
    fontWeight: 800
    lineHeight: 0.9
    letterSpacing: "0.015em"
  route:
    fontFamily: "Big Shoulders Stencil Display, Arial Narrow, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    letterSpacing: "0.04em"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
    letterSpacing: "-0.015em"
  section:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"ss01\""
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  mark-field:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.06em"
  figures:
    fontFamily: "Geist Mono, ui-monospace, SF Mono, monospace"
    fontSize: "13px"
    fontWeight: 500
    letterSpacing: "-0.01em"
    fontFeature: "\"tnum\""
  figures-road:
    fontFamily: "Geist Mono, ui-monospace, SF Mono, monospace"
    fontSize: "46px"
    fontWeight: 600
    lineHeight: 0.9
    letterSpacing: "-0.04em"
rounded:
  hairline: "3px"
  sm: "4px"
  md: "7px"
  phone: "14px"
  pill: "99px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "16px"
  lg: "28px"
  xl: "40px"
components:
  button:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 14px"
  button-hover:
    backgroundColor: "{colors.field}"
  button-primary:
    backgroundColor: "{colors.green}"
    textColor: "{colors.field}"
    rounded: "{rounded.md}"
    height: "36px"
    padding: "0 14px"
  button-primary-hover:
    backgroundColor: "{colors.green-deep}"
  button-danger:
    textColor: "{colors.red}"
    rounded: "{rounded.md}"
    height: "28px"
    padding: "0 10px"
  button-danger-hover:
    backgroundColor: "{colors.red-tint}"
  button-sm:
    rounded: "{rounded.md}"
    height: "28px"
    padding: "0 10px"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    height: "38px"
    padding: "0 11px"
  chip:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    height: "24px"
    padding: "0 8px"
  chip-attention:
    backgroundColor: "{colors.red-tint}"
    textColor: "{colors.red}"
    rounded: "{rounded.pill}"
    height: "24px"
  chip-convention:
    backgroundColor: "{colors.blue-tint}"
    textColor: "{colors.blue}"
    rounded: "{rounded.pill}"
    height: "24px"
  chip-done:
    backgroundColor: "{colors.green-tint}"
    textColor: "{colors.green-deep}"
    rounded: "{rounded.pill}"
    height: "24px"
  shipping-mark:
    backgroundColor: "{colors.jute}"
    textColor: "{colors.ink}"
    typography: "{typography.display}"
    rounded: "{rounded.md}"
    padding: "26px 28px 22px"
  trip-tag:
    backgroundColor: "{colors.jute}"
    textColor: "{colors.ink}"
    typography: "{typography.stencil-tag}"
    rounded: "{rounded.sm}"
    padding: "7px 10px 6px"
  host-tag:
    backgroundColor: "{colors.kraft}"
    textColor: "{colors.ink}"
    height: "24px"
    padding: "0 10px 0 19px"
  host-tag-hover:
    backgroundColor: "{colors.jute-light}"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "12px 16px 16px"
  rail:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.rail-muted}"
    width: "224px"
  rail-link-active:
    textColor: "{colors.rail-ink}"
    rounded: "{rounded.md}"
    padding: "9px 10px"
  day-cell:
    backgroundColor: "{colors.jute-light}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "28px"
---

# Design System: Wolthers Trips

## Overview

**Creative North Star: "The Sack Stencil"**

Every trip is a lot of coffee leaving origin, and it carries a shipping mark: a short code, the route, the dates, the counts, sprayed through a stencil onto jute. The interface is the warehouse ledger around that mark. A warm charcoal rail holds the navigation, a cool cotton-white ground holds the work, and on each screen one field of woven jute carries the stenciled code. Everything else is plain, ruled, and tabular, so the mark stays the loudest thing on the page.

The world is dense at the desk and blunt on the road. The trip workspace reads like a lot sheet: stenciled day marks down the left, ruled schedule rows (ink rule on top, hairlines between), and a persistent dock of readiness, costs, fleet and people on the right. On a phone the same mark shrinks to the top bar and the next stop takes over at 46px Geist Mono. The three stencil inks do jobs, never decoration: green acts, red flags what is missing, blue marks convention trips and non-default assignments.

Geist and Geist Mono are kept deliberately for the family tie with sys.wolthers.com, and the rail's warm charcoal is the shared surface between the two apps. The ground ramp is cool and must not drift toward cream; the jute is the only warm field. The previous trips colour scheme is rejected and nothing from the legacy PHP styles carries over.

**Key Characteristics:**
- One large jute field per screen carries the stenciled shipping mark; small jute tags carry trip codes in lists.
- Stencil lettering on jute is printed, not placed: multiply blend, a raster ink-take-up mask, a soft ink bleed.
- Cool, near-neutral grounds (hue ~197) against a warm charcoal rail and warm jute.
- Ruled lot rows instead of stacked cards for schedule content; tabular mono figures everywhere a number lines up.
- Ink colours carry meaning: green = act, red = missing or attention, blue = convention or exception.

## Colors

Three stencil inks on cotton-white and jute, framed by a warm charcoal rail.

### Primary
- **Stencil Green** (`green`): primary actions (New trip, Create draft, Share itinerary, Navigate), the focus ring, the caret, the staff avatar, the active phone tab icon and visit-kind icons. `green-deep` is its hover and the text colour on `green-tint`; `green-tint` washes a schedule row that was just fixed and backs "done" chips.

### Secondary
- **Stencil Red** (`red`): anything missing or needing attention: open readiness items, "No driver" chips, empty driver-day cells (dashed red outline), the readiness count, destructive text. `red-tint` backs attention chips and the danger button hover.

### Tertiary
- **Stencil Blue** (`blue`): convention trips (the code colour in the completed ledger), hotel items, and assignments that differ from the trip default ("Petter drives", a partly assigned day cell). `blue-tint` is its chip and cell wash.

### Neutral
- **Jute** (`jute`): the sack field. Never flat in use: it is the base colour under the `jute.png` woven raster with a 42% jute veil on top so ink stays legible. Also the active mockup-strip pill and the default avatar.
- **Jute Deep** (`jute-deep`): stencil codes for in-land trips in the completed ledger.
- **Jute Light** (`jute-light`): assigned driver-day cells, driver avatars, the active rail icon, text selection, the host-tag hover, and the stenciled code in the phone's top bar.
- **Kraft** (`kraft`): the sample-bag tag that names a host company on a schedule row.
- **Cotton Ground** (`ground`): page background; cool, barely tinted.
- **Panel** (`panel`): dock panels, trip rows, the completed ledger, secondary buttons, phone cards.
- **Field White** (`field`): inputs, selects, and the hover lift of buttons and ledger rows.
- **Ink** (`ink`): body text, the 1.5px top rule of a schedule block and cost total, stencil lettering.
- **Ink 2 / Ink 3** (`ink-2`, `ink-3`): secondary text and quiet buttons; labels, meta lines, sub-lines.
- **Rule / Rule Strong** (`rule`, `rule-strong`): hairlines between rows and around panels; input and button borders, and the bottom rule of a schedule block.
- **Rail** (`rail`): the warm charcoal navigation rail and phone top bar; same value as `ink`.
- **Rail Ink / Rail Muted** (`rail-ink`, `rail-muted`): active and resting text on the rail.

### Named Rules
**The Inks Do Jobs Rule.** Green, red and blue each carry one meaning (act, missing, convention/exception). Never use one of them as a decorative accent or swap their roles.

**The One Warm Field Rule.** Jute is the only warm surface on the cool ground. The ground, panel and rule ramp stay at hue ~197 with near-zero chroma; do not warm them toward cream.

## Typography

**Display Font:** Big Shoulders Stencil Display (with Arial Narrow)
**Body Font:** Geist (with ui-sans-serif, system-ui)
**Label/Mono Font:** Geist Mono (with ui-monospace, SF Mono)

**Character:** A condensed, bridged stencil face for the marks a sack would actually carry, set against Geist's calm UI voice; Geist Mono keeps every time, date, plate and amount on a tabular grid.

### Hierarchy
- **Display** (`display`): the stenciled trip code in the shipping mark, uppercase, with a 1.1s left-to-right spray reveal on load. The share view uses the same face at clamp(44px, 9vw, 72px).
- **Day mark** (`daymark`): the stenciled day number beside each schedule day (32px on mobile), with the weekday above it in the stencil face at 700, 17px, 0.06em.
- **Stencil tag** (`stencil-tag`): trip codes on jute tags; 34px on the dashboard trip row and in the composer preview. The completed ledger sets codes at 18px.
- **Route** (`route`): the stenciled place names under the mark (16px on mobile), joined by dashed ink separators.
- **Headline** (`headline`): page titles ("Trips"); 26px on mobile.
- **Title** (`title`): trip names in rows, the Schedule heading; 18px for the trip title inside the mark.
- **Section** (`section`): section headings on the dashboard; dock panel titles sit at 14px/600.
- **Body** (`body`): all running UI text, Geist with the ss01 stylistic set. Meta lines drop to 13px; long prose caps at 62-70ch.
- **Label** (`label`): field labels and table headers in `ink-3`, sentence case.
- **Mark field** (`mark-field`): uppercase, tracked field names inside the shipping mark only (DATES, DAYS, HOSTS, ROAD, SEATS) and the type line under a trip tag. These are the stencil-sheet fields of the mark, paired with their values.
- **Figures** (`figures`): times, dates, plates, distances and money, tabular. The phone's next-stop time uses `figures-road`.

### Named Rules
**The Stencil Is For Marks Rule.** Big Shoulders Stencil sets only what a sack would carry: trip codes, day numbers and weekdays, and route place names. Never headings, buttons, labels or body copy.

**The Tabular Figures Rule.** Any number a user compares (time, date, amount, plate, count) is Geist Mono with tabular figures.

## Layout

The desk layout is a 224px sticky rail plus a fluid page (34px top, 40px sides, max 1320px). The trip workspace stacks the full-width shipping mark, then a two-column grid: the schedule (fluid) and a 360px sticky dock, 28px apart. Each schedule day is a 76px day-mark column plus its ruled block of rows; day marks stick at 16px while the day scrolls. Dashboard trip rows use a four-column grid (tag, title and dates, route, people and status).

Spacing runs on small, slightly irregular steps: 6, 12, 16, 28 and 40px do most of the work, with 18 and 22px for gaps inside the mark and rows. Density is high at the desk; tap targets grow on the phone (46px action buttons, 46px call button).

At 1180px the dock drops below the schedule as an auto-fit grid of 300px panels and the trip row hides its route column. At 860px the rail becomes a fixed bottom bar of icon-over-label links, the dock moves above the schedule, day marks go inline beside their weekday, the item kind icon is dropped, and the completed ledger turns each row into a two-column card with the code spanning two lines.

## Elevation & Depth

Flat by default. Depth comes from the material contrast between jute and cotton, from hairline rules, and from a 1px inset ink ring on the shipping mark. Shadows are soft, low and ink-tinted, and only appear for a raised state: a hovered trip row, the opened composer, a pressed segment. There are no hard offset shadows.

### Shadow Vocabulary
- **Row lift** (`0 10px 26px -18px rgb(25 25 23 / .45)`): hovered dashboard trip row.
- **Composer** (`0 8px 24px -14px rgb(25 25 23 / .3)`): the inline new-trip composer when open.
- **Segment pressed** (`0 1px 2px rgb(25 25 23 / .14)`): the selected button in a segmented control.
- **Mark ring** (`inset 0 0 0 1px rgb(25 25 23 / .12)`): edge of the jute shipping mark.
- **Focus glow** (`0 0 0 3px rgb(31 107 58 / .16)`): focused input or select, with a green border.

### Named Rules
**The Printed Ink Rule.** Stencil lettering on jute is printed into the weave: `mix-blend-mode: multiply`, masked by the jute ink-take-up raster (256px tile), with a soft bleed (`0 0 1px` at 50% and `0 0 6px` at 22% ink). Stencil text on any other surface is plain.

## Shapes

Gentle, workmanlike corners: 7px (`md`) on buttons, inputs, panels, rows and the mark; 4px (`sm`) on jute tags and driver-day cells; 3px on number plates and focus outlines; pills (99px) for chips; circles for avatars and the call button. Phone cards and the next-stop field use 14px.

Two recurring silhouettes come from the coffee trade. The **host tag** is a kraft sample-bag tag: clipped to a pointed left end with a punched 5px hole showing the ground. **Dashed lines** are stencil and lot language: dashed ink between route stops, a 1.5px dashed rule above the mark's facts, a dashed red outline on an empty driver-day cell, and a dashed underline on editable cost values.

## Components

### Buttons
- **Shape:** 7px corners, 36px tall, 14px horizontal padding; small buttons are 28px with 10px padding; phone actions are 46px with 10px corners.
- **Primary:** Stencil Green fill, white text; hover to Green Deep. One primary per region.
- **Default:** Panel fill, `rule-strong` border, ink text; hover lifts to white with an `ink-3` border; press nudges 1px down.
- **Quiet:** transparent, `ink-2` text, faint ink wash on hover.
- **Danger:** transparent with red text and a neutral border; hover gains a red border and `red-tint` fill. Isolated in its own danger zone at the foot of the dock with a line explaining the consequence.
- **On jute:** non-primary buttons on the mark or next-stop field become translucent cotton (55-70%) with a 20-22% ink border.

### Chips
- **Style:** 24px pills, 12px/500 text, neutral ink wash by default. Red, blue and green variants follow the ink roles; an ink chip is reserved for inverse emphasis. A 7px dot leads status chips.
- **On jute:** chips inside the mark use a 12% ink wash with ink text.

### Cards / Containers
- **Panel:** Panel fill, 1px `rule` border, 7px corners, header 13px 16px 0 and body 12px 16px 16px. Used for the dock, the completed ledger and the share contact.
- **Trip row:** a panel-styled row on the dashboard with the jute tag at left; hover strengthens the border and adds the row lift.

### Inputs / Fields
- **Style:** white field, 1px `rule-strong` border, 7px corners, 38px tall; selects use a drawn chevron and 30px right padding; small selects are 30px.
- **Focus:** border turns green with the 3px green focus glow; elsewhere, keyboard focus is a 2px green outline at 2px offset.

### Navigation
- **Rail:** 224px warm charcoal column with the off-white wordmark, links at 9px 10px with 18px stroke icons in `rail-muted`; hover brightens to `rail-ink` over a 5% white wash; the current page gets a 22% jute wash and a jute-light icon. Links that leave for sys carry a small "sys" suffix. On mobile it becomes a bottom bar.
- **Segmented control:** a 7% ink trough with 30px buttons; the pressed one sits on Panel with the segment shadow.

### Shipping Mark (signature)
The full-width jute header of a trip: the stenciled code (display, printed ink), trip title with status chips, the subject line, actions at top right, the stenciled route with dashed separators (each stop is a button that highlights its schedule days), and a dashed-ruled fact line of uppercase field names with mono values. The same field shrinks to the trip tag on the dashboard, the composer's live code preview, and the share view's mark.

### Schedule Lot Rows (signature)
Each day's items sit in a ruled block: 1.5px ink rule on top, `rule` hairlines between rows, `rule-strong` at the bottom. A row is time (mono) / kind icon / what (title, host tag, meta) / side chips. Rows wash red-tint for a missing item, jute at 20% when highlighted from the route, and green-tint when just fixed, fading back over 0.5s.

### Driver Day Strip
A nine-column strip per vehicle: jute-light cells for the default driver, blue-tint for a different driver, a transparent cell with a dashed red outline and "?" for no driver, and a faint ink wash for idle days.

## Do's and Don'ts

### Do:
- **Do** give every screen exactly one large jute field carrying the stenciled code (the shipping mark, the share mark, or the phone's next-stop field); lists may repeat small jute tags per trip code.
- **Do** render jute with the woven raster (`jute.png`, 256px tile) under a 42% jute veil, with `jute` as the flat fallback colour.
- **Do** print stencil lettering on jute with the multiply blend, ink mask and soft bleed (The Printed Ink Rule).
- **Do** set every comparable number in Geist Mono with tabular figures.
- **Do** use red for what is missing and green for what to do next, and say what is missing in words next to the colour.
- **Do** lay schedule content out as ruled rows under a 1.5px ink rule.
- **Do** keep destructive actions isolated at the foot of the dock, styled as danger, with the consequence written beside them.

### Don't:
- **Don't** set headings, buttons or body text in Big Shoulders Stencil; it is for codes, day marks and route names only.
- **Don't** warm the ground, panel or rule colours toward cream; the jute is the only warm field.
- **Don't** use green, red or blue as decoration, or swap their meanings.
- **Don't** fill a jute field flat, or put more than one large jute field on a screen.
- **Don't** add hard offset shadows; elevation is soft, ink-tinted and state-driven.
- **Don't** carry the previous trips colour scheme or any legacy PHP styles forward.
