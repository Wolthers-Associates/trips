import { describe, expect, it } from "vitest";
import { inflateSync } from "node:zlib";
import { item, johJohTrip } from "@/test/trip-fixture";
import { pdfSafe, renderOverviewPdf } from "./overview-pdf";
import { renderOverviewEmail } from "./overview";

const onlineUrl = "https://trips.wolthers.com/trips/JOH-JUL27";

// The text pdfkit wrote, from the page streams (deflated), as one string.
function pdfText(pdf: Buffer): string {
  const raw = pdf.toString("latin1");
  const out: string[] = [];
  for (const m of raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      const body = inflateSync(Buffer.from(m[1], "latin1")).toString("latin1");
      for (const t of body.matchAll(/<([0-9a-f]+)> -?\d*\.?\d*/gi)) out.push(Buffer.from(t[1], "hex").toString("latin1"));
      for (const t of body.matchAll(/\[(.*?)\] TJ/g)) for (const h of t[1].matchAll(/<([0-9a-f]+)>/gi)) out.push(Buffer.from(h[1], "hex").toString("latin1"));
    } catch {
      /* an image */
    }
  }
  return out.join("");
}

describe("renderOverviewPdf", () => {
  it("is a PDF with the trip, its key and each day's rows", async () => {
    const pdf = await renderOverviewPdf(johJohTrip(), { intro: "Hi Thomas", onlineUrl });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const text = pdfText(pdf);
    expect(text).toContain("Joh Joh origin trip");
    expect(text).toContain("JOH-JUL27");
    expect(text).toContain("Hi Thomas");
    expect(text).toContain("Day 1");
    expect(text).toContain("Overnight");
  });

  it("writes an arrow as 'to', which the PDF's font can show", async () => {
    expect(pdfSafe("Flight UDI → CGH")).toBe("Flight UDI to CGH");
    expect(pdfSafe("São Paulo – Zürich · 29°")).toBe("São Paulo – Zürich · 29°");
    const trip = johJohTrip({ items: [item({ id: "f", kind: "flight", day: "2026-07-06", startMin: 750, endMin: 830, title: "Flight UDI → CGH" })] });
    expect(pdfText(await renderOverviewPdf(trip, { intro: "", onlineUrl }))).toContain("Flight UDI to CGH");
  });

  it("goes without the map when it isn't an image", async () => {
    const pdf = await renderOverviewPdf(johJohTrip(), { intro: "", onlineUrl, map: Buffer.from("not a png") });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("renderOverviewEmail: logo and PDF", () => {
  const opts = { intro: "Hi", onlineUrl, mapUrl: `${onlineUrl}/map.png` };
  it("puts the logo centred on top when given one", () => {
    const { html } = renderOverviewEmail(johJohTrip(), { ...opts, logoUrl: "https://trips.wolthers.com/images/logos/wolthers-logo-green.png" });
    expect(html).toMatch(/<div style="text-align:center[^"]*"><img src="https:\/\/trips\.wolthers\.com\/images\/logos\/wolthers-logo-green\.png"/);
    expect(html.indexOf("wolthers-logo-green.png")).toBeLessThan(html.indexOf("Joh Joh origin trip"));
  });
  it("says the PDF is attached", () => {
    const { html, text } = renderOverviewEmail(johJohTrip(), { ...opts, pdfAttached: true });
    expect(html).toContain("attached as a PDF");
    expect(text).toContain("attached as a PDF");
  });
});
