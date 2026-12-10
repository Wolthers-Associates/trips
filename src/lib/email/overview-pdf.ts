import PDFDocument from "pdfkit";
import type { TripView } from "@/lib/trips/types";
import { WEATHER_CREDIT, type DayWeather } from "@/lib/weather/format";
import { LOGO_COLOR, LOGO_PATHS, LOGO_VIEWBOX } from "./logo-paths";
import { overviewModel, type OverviewLine } from "./overview";

// The client overview as a PDF, attached to the email for those who'd rather not open the website, or want to
// save or print it (Daniel, 2026-12-09). The same days and rows as the email (overviewModel), the logo on top,
// the route map under the opening, before the days (Daniel, 2026-12-10). Server-only.

const A4 = { w: 595.28, h: 841.89 };
const M = 48;
const TIME_W = 44;
const INK = "#1A1A1A";
const MUTED = "#666666";
const LINE = "#E6E6E6";

// pdfkit's built-in Helvetica writes WinAnsi only: an arrow or anything past it would come out as junk.
const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function pdfSafe(s: string): string {
  return s
    .replace(/\s*[→⟶➔]\s*/g, " to ")
    .replace(/[   ]/g, " ")
    .replace(/./gu, (c) => (c.charCodeAt(0) <= 0xff || WIN_ANSI_EXTRA.includes(c) ? c : ""));
}

function drawLogo(doc: PDFKit.PDFDocument, width: number, y: number) {
  const scale = width / LOGO_VIEWBOX.width;
  doc.save();
  doc.translate((A4.w - width) / 2, y).scale(scale);
  for (const d of LOGO_PATHS) doc.path(d).fill(LOGO_COLOR);
  doc.restore();
  return LOGO_VIEWBOX.height * scale;
}

export async function renderOverviewPdf(
  trip: TripView,
  opts: { intro: string; onlineUrl: string; weather?: Record<string, DayWeather>; map?: Buffer | null },
): Promise<Buffer> {
  const { summary, days, hasWeather, mapCaption } = overviewModel(trip, opts.weather);
  const doc = new PDFDocument({ size: "A4", margins: { top: M, bottom: M, left: M, right: M }, info: { Title: pdfSafe(`${trip.title} · itinerary`), Author: "Wolthers & Associates" } });
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const width = A4.w - 2 * M;
  const bottom = A4.h - M;
  const room = (h: number) => {
    if (doc.y + h > bottom) doc.addPage();
  };

  // Header: the logo centred, a line, then the trip.
  const logoH = drawLogo(doc, 150, M);
  doc.y = M + logoH + 12;
  doc.moveTo(M, doc.y).lineTo(A4.w - M, doc.y).lineWidth(0.75).strokeColor(LINE).stroke();
  doc.y += 14;
  doc.font("Helvetica-Bold").fontSize(18).fillColor(INK).text(pdfSafe(trip.title), M, doc.y, { width });
  doc.moveDown(0.2);
  doc.font("Helvetica").fontSize(10).fillColor(INK).text("Trip key ", { continued: true });
  doc.font("Courier-Bold").fillColor(LOGO_COLOR).text(pdfSafe(trip.key), { continued: true, link: opts.onlineUrl });
  doc.font("Helvetica").fillColor(MUTED).text("  ·  ", { continued: true, link: null, underline: false });
  doc.fillColor(LOGO_COLOR).text("view the trip online", { link: opts.onlineUrl, underline: true });
  doc.fillColor(MUTED).fontSize(10).text(pdfSafe(summary), { width });
  doc.moveDown(0.8);
  doc.fillColor(INK).fontSize(11).text(pdfSafe(opts.intro), { width, lineGap: 2 });
  doc.moveDown(0.6);

  // The route map, as wide as the page, under the opening.
  if (opts.map) {
    const mapH = width * (360 / 640);
    room(mapH + 30);
    const y = doc.y;
    try {
      doc.image(opts.map, M, y, { width, height: mapH });
      doc.rect(M, y, width, mapH).lineWidth(0.75).strokeColor(LINE).stroke();
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(pdfSafe(mapCaption), M, y + mapH + 6, { width });
      doc.y = y + mapH + 24;
    } catch {
      // Not an image pdfkit can read: the PDF goes without the map.
      doc.y = y;
    }
  }

  const row = (r: OverviewLine) => {
    const size = r.muted ? 9 : 10;
    const bodyW = width - TIME_W;
    doc.fontSize(size);
    const strong = r.strong ? pdfSafe(r.strong) : "";
    const rest = pdfSafe(r.text);
    const h = doc.font(strong ? "Helvetica-Bold" : "Helvetica").heightOfString(strong + rest, { width: bodyW, lineGap: 1.5 });
    room(h + 2);
    const y = doc.y;
    if (r.time) doc.font("Helvetica").fontSize(10).fillColor(MUTED).text(r.time, M, y, { width: TIME_W });
    doc.fontSize(size).fillColor(r.muted ? MUTED : INK);
    if (strong) {
      doc.font("Helvetica-Bold").text(strong, M + TIME_W, y, { width: bodyW, continued: !!rest, lineGap: 1.5 });
      if (rest) doc.font("Helvetica").text(rest, { lineGap: 1.5 });
    } else {
      doc.font("Helvetica").text(rest, M + TIME_W, y, { width: bodyW, lineGap: 1.5 });
    }
    doc.y = Math.max(doc.y, y + h) + 2;
  };

  for (const day of days) {
    // A day's heading never sits alone at the foot of a page.
    room(48);
    doc.y += 6;
    doc.moveTo(M, doc.y).lineTo(A4.w - M, doc.y).lineWidth(0.75).strokeColor(LINE).stroke();
    doc.y += 8;
    doc.font("Helvetica-Bold").fontSize(11).fillColor(INK).text(pdfSafe(day.heading), M, doc.y, { width, continued: !!day.forecast });
    if (day.forecast) doc.font("Helvetica").fillColor(MUTED).text(pdfSafe(`  ·  ${day.forecast}`));
    doc.y += 4;
    for (const group of day.groups) {
      if (group.name) {
        room(16);
        doc.font("Helvetica-Bold").fontSize(9).fillColor(LOGO_COLOR).text(pdfSafe(group.name), M, doc.y, { width });
        doc.y += 2;
      }
      for (const r of group.rows) row(r);
    }
  }

  if (hasWeather) {
    room(16);
    doc.y += 8;
    doc.font("Helvetica").fontSize(8).fillColor("#888888").text(pdfSafe(WEATHER_CREDIT), M, doc.y, { width });
  }

  doc.end();
  return done;
}
