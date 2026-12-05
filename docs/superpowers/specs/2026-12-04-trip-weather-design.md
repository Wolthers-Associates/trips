# Weather for each trip day — design

Status: approved by Daniel 2026-12-04 (short design, small change).

## Why

Staff and clients want to know what to pack: will it rain, do we need umbrellas, how hot or cold will it be. The weather shows next to each day of the plan.

## Goals

- Each trip day shows the forecast for the town where that day ends.
- Staff see it on the calendar. Clients see it on the trip page and in the email overview.

## Non-goals and anti-goals

- No typical or average weather for days that are far ahead (option B, rejected 2026-12-04). Those days simply show nothing.
- No hourly forecast, and no weather per visit.
- Weather must never slow down or break a page. If Google doesn't answer, the day shows no weather and nothing else changes.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| A. Google Weather API daily forecast, on the existing Maps key and billing | Up to 10 days ahead only; one vendor, no new account | **Chosen by Daniel** |
| B. Typical weather first, then the forecast once close | Useful weeks ahead, but needs a second, paid data source and more build time | Rejected |
| Cache in a new database table | Survives everything, but needs SQL and a table on the shared DB | Rejected (Claude's call): Next's fetch cache is enough |

## Design

- **Source:** Google Weather API, `forecast/days:lookup` (up to 10 days, starting today, local dates). It uses the server key `GOOGLE_MAPS_SERVER_KEY`. Daniel enables "Weather API" in the Google Cloud project and adds it to the key's allowed APIs.
- **Which town:** the day's overnight hotel if it has one. Otherwise, the last block of the day that has a place (a visit, pick-up, stop or drop-off). This is the last town in the calendar's day heading ("Guaxupé" or "Guaxupé → Varginha" → Varginha). A day with no place shows no weather.
- **What it shows:** a condition icon, the high and low in °C, and the chance of rain. For example: "☁ 27° / 18° · 60% rain". The chance of rain shows only when it is 20% or more.
- **Where:**
  - Staff calendar: in the day heading, under the town.
  - Trip page (clients and visitors): in each day's bar.
  - Email overview: next to each day's heading. It is the forecast at the time of sending, so it is only on days within 10 days of sending.
- **Which days:** only days that Google returns, so today up to 9 days ahead. Past days and days further out show nothing, with no placeholder.
- **Caching:** one request per place, with the coordinates rounded to 2 decimals (about 1 km). Next's fetch cache keeps it for 3 hours, so a trip costs a handful of calls a day. If Google takes longer than 3 seconds, the page renders without weather.
- **No SQL, and no schema change.**

## Constraints

- Colours come only from the `cal-*` and `it-*` tokens. Icons are our own minimalist line icons (inline SVG, drawn in the text colour), with no new packages (Daniel, 2026-12-05: "icons, minimalistic lines"). The email shows the condition in words instead, because email apps strip SVG.
- The key stays on the server: the browser never calls Google.
- The days are dates in the trip's local time zone, and they match Google's local dates.

## Left to the builder

- Whether Google's terms require a small "Weather: Google" credit, and where it goes.
- The component split between the three places it appears.
