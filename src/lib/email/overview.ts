import { shortMealDriveIds } from "@/lib/planner/drives";
import { driveDetail, driveHeadline, eventRange, isWalk, legDayText, visitDuration } from "@/lib/trips/describe";
import { formatClock, formatDayHeading, formatKm, formatShortDate, tripDays } from "@/lib/trips/format";
import { formatWeather, WEATHER_CREDIT, type DayWeather } from "@/lib/weather/format";
import { itemsOnDay } from "@/lib/trips/segments";
import { programmeRows } from "@/lib/trips/programme";
import type { PlanItem, TripView } from "@/lib/trips/types";

// The client overview email agreed with Daniel (mockup email-overview-v2 plus
// the trip key on top): no emojis, a day-by-day timeline, departures with
// road names in brackets. The full route map sits on top, under the opening (Daniel, 2026-12-10).
// Internal notes never appear.

const TAIL = "Here's a first proposal. Tell us what you'd like to change before we confirm with the suppliers.";
const GREEN = "#2D5A47";

export function makeDefaultIntro(firstNames: string[]): string {
  if (firstNames.length === 0) return `Hi all. ${TAIL}`;
  return `Hi ${firstNames.join(", hi ")}. ${TAIL}`;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function dateRange(start: string, end: string): string {
  const a = formatShortDate(start);
  const b = formatShortDate(end);
  return a.split(" ")[2] === b.split(" ")[2] ? `${a.split(" ").slice(0, 2).join(" ")} – ${b}` : `${a} – ${b}`;
}

function sendable(items: PlanItem[]): PlanItem[] {
  return items.filter((i) => !(i.kind === "visit" && i.status === "declined"));
}

function byTime(a: PlanItem, b: PlanItem) {
  const night = (i: PlanItem) => (i.kind === "overnight" ? 1 : 0);
  return night(a) - night(b) || (a.startMin ?? 9999) - (b.startMin ?? 9999) || a.sort - b.sort;
}

type Line = { time: string; text: string; strong?: string; muted?: boolean };

function lines(item: PlanItem, whole: PlanItem = item): Line[] {
  const time = item.startMin != null ? formatClock(item.startMin) : "";
  switch (item.kind) {
    case "drive":
      return [
        { time, text: driveHeadline(item) },
        { time: "", text: driveDetail(item), muted: true },
      ];
    case "visit": {
      const duration = visitDuration(item);
      const detail = [[item.subtitle, duration && `(${duration})`].filter(Boolean).join(" "), item.hostName && `Hosted by ${item.hostName}`]
        .filter(Boolean)
        .join(" · ");
      // The suggested programme, one muted line a part.
      const parts = programmeRows(item.programme, item.startMin, item.endMin).map((r) => ({
        time: "",
        text: `${formatClock(r.startMin)}–${formatClock(r.endMin)} ${r.label}${r.person ? `, with ${r.person}` : ""}`,
        muted: true,
      }));
      return [{ time, strong: item.title, text: detail ? ` · ${detail}` : "" }, ...parts];
    }
    case "flight":
    case "train": {
      const { title, detail } = legDayText(item, whole);
      const first = item.piece !== "last" && item.piece !== "middle";
      const t = item.piece === "last" ? (item.endMin != null ? formatClock(item.endMin) : "") : item.piece === "middle" ? "" : time;
      return first && detail ? [{ time: t, strong: title, text: ` · ${detail}` }] : [{ time: t, text: title }];
    }
    case "event": {
      const detail = [item.subtitle, eventRange(item)].filter(Boolean).join(" · ");
      return [{ time, strong: item.title, text: detail ? ` · ${detail}` : "" }];
    }
    case "start":
    case "stop":
    case "finish":
    case "overnight": {
      const town = item.place?.town;
      return [{ time, text: town && !item.title.includes(town) ? `${item.title}, ${town}` : item.title }];
    }
    default:
      return [{ time, text: item.title }];
  }
}

/** A day of the overview: its heading, the forecast, and the rows of each group (one unnamed group unless split). */
export type OverviewDay = { heading: string; forecast: string; groups: { name: string | null; rows: Line[] }[] };
export type { Line as OverviewLine };

/** What the email and the PDF both show: one model, so they never disagree. */
export function overviewModel(trip: TripView, weather?: Record<string, DayWeather>) {
  const items = sendable(trip.items);
  const drives = items.filter((i) => i.kind === "drive" && !isWalk(i));
  const flights = items.filter((i) => i.kind === "flight").length;
  const trains = items.filter((i) => i.kind === "train").length;
  const totalM = drives.reduce((s, i) => s + (i.distanceM ?? 0), 0);
  const totalH = drives.reduce((s, i) => s + (i.durationS ?? 0), 0) / 3600;
  const visits = items.filter((i) => i.kind === "visit").length;
  const days = tripDays(trip.startDate, trip.endDate);
  const summary = `${dateRange(trip.startDate, trip.endDate)} · ${days.length} ${days.length === 1 ? "day" : "days"} · ${visits} ${visits === 1 ? "visit" : "visits"} · ~${formatKm(totalM)} by road${flights ? ` · ${flights} ${flights === 1 ? "flight" : "flights"}` : ""}${trains ? ` · ${trains} ${trains === 1 ? "train" : "trains"}` : ""}`;
  const planDays = [...new Set(items.flatMap((i) => (i.endDay ? tripDays(i.day, i.endDay) : [i.day])))].sort();
  const split = trip.groups.length > 1;

  const out: OverviewDay[] = planDays.map((day, index) => {
    const heading = formatDayHeading(day, days.indexOf(day) >= 0 ? days.indexOf(day) : index);
    const w = weather?.[day];
    const quiet = shortMealDriveIds(itemsOnDay(trip.items, day));
    const dayItems = itemsOnDay(items, day).filter((i) => !quiet.has(i.id)).sort(byTime);
    const groups = split ? trip.groups.filter((g) => dayItems.some((i) => i.groupId === g.id)) : [null];
    return {
      heading,
      forecast: w ? `${w.condition} · ${formatWeather(w)}` : "",
      groups: groups.map((group) => ({
        name: group && groups.length > 1 ? group.name : null,
        rows: dayItems.filter((i) => !group || i.groupId === group.id).flatMap((i) => lines(i, items.find((x) => x.id === i.id) ?? i)),
      })),
    };
  });

  return {
    subject: `${trip.title} · draft itinerary`,
    summary,
    days: out,
    hasWeather: out.some((d) => d.forecast),
    mapCaption: `Full route · ${formatKm(totalM)} · about ${Math.round(totalH)}h driving`,
  };
}

export function renderOverviewEmail(
  trip: TripView,
  opts: { intro: string; onlineUrl: string; mapUrl: string; logoUrl?: string; pdfAttached?: boolean; weather?: Record<string, DayWeather> },
): { subject: string; html: string; text: string } {
  const { subject, summary, days, hasWeather, mapCaption } = overviewModel(trip, opts.weather);

  const text: string[] = ["WOLTHERS ASSOCIATES", trip.title, `Trip key ${trip.key}: ${opts.onlineUrl}`, summary, "", opts.intro, ""];
  if (opts.pdfAttached) text.splice(text.length - 1, 0, "", "The itinerary is attached as a PDF, to save or print.");
  text.push(`Route map: ${opts.mapUrl}`, mapCaption, "");
  const html: string[] = [];

  for (const day of days) {
    text.push(day.forecast ? `${day.heading} · ${day.forecast}` : day.heading);
    const forecastHtml = day.forecast ? ` <span style="font-weight:400;color:#555">· ${esc(day.forecast)}</span>` : "";
    html.push(
      `<tr><td style="border-top:1px solid #e6e6e6;padding:14px 0 4px;font-weight:600;font-size:14px;color:#1a1a1a">${esc(day.heading)}${forecastHtml}</td></tr>`,
    );
    for (const group of day.groups) {
      if (group.name) {
        text.push(`  ${group.name}`);
        html.push(`<tr><td style="padding:6px 0 2px;font-size:12px;font-weight:600;color:${GREEN}">${esc(group.name)}</td></tr>`);
      }
      const cells = group.rows
        .map((r) => {
          text.push(`  ${r.time.padEnd(6)}${r.strong ?? ""}${r.text}`);
          const body = `${r.strong ? `<b>${esc(r.strong)}</b>` : ""}${esc(r.text)}`;
          return `<tr><td style="width:52px;color:#666;vertical-align:top;padding:2px 0">${esc(r.time)}</td><td style="padding:2px 0;${r.muted ? "color:#666;font-size:12px" : ""}">${body}</td></tr>`;
        })
        .join("");
      html.push(`<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;line-height:1.5;color:#1a1a1a">${cells}</table></td></tr>`);
    }
    text.push("");
  }

  if (hasWeather) {
    text.push(WEATHER_CREDIT, "");
    html.push(`<tr><td style="padding:10px 0 0;font-size:11px;color:#888">${esc(WEATHER_CREDIT)}</td></tr>`);
  }

  // The logo, centred on top (Daniel, 2026-12-09); the green line of text stands in when there's no logo.
  const brand = opts.logoUrl
    ? `<div style="text-align:center;padding:0 0 14px;border-bottom:1px solid #e6e6e6;margin-bottom:16px"><img src="${esc(opts.logoUrl)}" width="160" height="44" alt="Wolthers &amp; Associates" style="display:inline-block;width:160px;height:44px;border:0"></div>`
    : `<div style="font-size:11px;letter-spacing:.08em;color:${GREEN};font-weight:600">WOLTHERS ASSOCIATES</div>`;
  const attached = opts.pdfAttached
    ? `<p style="font-size:12px;color:#666;margin:0 0 14px">The itinerary is attached as a PDF, to save or print.</p>`
    : "";

  const document = `<!doctype html><html><body style="margin:0;background:#f4f4f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1a1a">
<tr><td style="padding:24px 24px 0">
${brand}
<div style="font-size:20px;font-weight:600;margin:6px 0 2px">${esc(trip.title)}</div>
<div style="font-size:13px;margin:4px 0">Trip key <a href="${esc(opts.onlineUrl)}" style="color:${GREEN};font-family:Menlo,monospace;font-weight:600">${esc(trip.key)}</a> · <a href="${esc(opts.onlineUrl)}" style="color:${GREEN}">view the trip online</a></div>
<div style="color:#666;font-size:13px">${esc(summary)}</div>
<p style="font-size:14px;line-height:1.5;margin:14px 0">${esc(opts.intro)}</p>
${attached}
</td></tr>
<tr><td style="padding:0 24px 14px">
<div style="border:1px solid #e6e6e6;border-radius:8px;overflow:hidden">
<img src="${esc(opts.mapUrl)}" width="552" alt="Route map" style="display:block;width:100%;height:auto;border:0">
<div style="padding:6px 10px;font-size:12px;color:#666">${esc(mapCaption)}</div>
</div>
</td></tr>
<tr><td style="padding:0 24px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${html.join("")}</table></td></tr>
</table>
</td></tr></table>
</body></html>`;

  return { subject, html: document, text: text.join("\n") };
}
