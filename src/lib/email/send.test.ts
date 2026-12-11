import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";
import { johJohTrip } from "@/test/trip-fixture";

const h = vi.hoisted(() => ({ admin: null as unknown, send: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: h.send };
  },
}));

vi.mock("@/lib/weather/trip-weather", () => ({ tripWeather: async () => ({}) }));

import { pdfFileName, sendOverview } from "./send";

// The route map for the PDF: Google isn't reached in tests, so the PDF goes without it.
vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));

describe("sendOverview", () => {
  it("sends from the Wolthers address with replies to the sender, then marks the trip sent", async () => {
    const fake = fakeAdmin({ trips: [{ id: "t1", stage: "draft", last_sent_at: null }] });
    h.admin = fake.client;
    h.send.mockResolvedValue({ data: { id: "e1" }, error: null });
    process.env.EMAIL_FROM = "Wolthers Trips <trips@wolthers.com>";
    await sendOverview({ trip: johJohTrip(), to: ["roger@johjoh.com"], intro: "Hi Roger.", sender: { name: "Daniel", email: "daniel@wolthers.com" } });
    expect(h.send.mock.calls[0][0]).toMatchObject({
      from: "Wolthers Trips <trips@wolthers.com>",
      to: ["roger@johjoh.com"],
      replyTo: "daniel@wolthers.com",
      subject: "Joh Joh origin trip · draft itinerary",
    });
    expect(fake.tables.trips[0].stage).toBe("sent");
    expect(fake.tables.trips[0].last_sent_at).toBeTruthy();
  });

  it("attaches the itinerary as a PDF and says so; the logo sits on top", async () => {
    h.admin = fakeAdmin({ trips: [{ id: "t1", stage: "draft", last_sent_at: null }] }).client;
    h.send.mockResolvedValue({ data: { id: "e3" }, error: null });
    await sendOverview({ trip: johJohTrip(), to: ["roger@johjoh.com"], intro: "Hi Roger.", sender: { name: "Daniel", email: "daniel@wolthers.com" } });
    const sent = h.send.mock.calls.at(-1)![0];
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0].filename).toBe("JOH-JUL27 Joh Joh origin trip.pdf");
    expect((sent.attachments[0].content as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    expect(sent.html).toContain("attached as a PDF");
    expect(sent.html).toContain("/images/logos/wolthers-logo-green.png");
  });

  it("blind-copies trading@ and the sender, leaving out whoever is already a recipient", async () => {
    h.admin = fakeAdmin({ trips: [{ id: "t1", stage: "sent", last_sent_at: null }] }).client;
    h.send.mockResolvedValue({ data: { id: "e4" }, error: null });
    const bccFor = async (to: string[], email = "daniel@wolthers.com") => {
      await sendOverview({ trip: johJohTrip(), to, intro: "", sender: { name: "Daniel", email } });
      return h.send.mock.calls.at(-1)![0].bcc;
    };
    expect(await bccFor(["roger@johjoh.com"])).toEqual(["trading@wolthers.com", "daniel@wolthers.com"]);
    expect(await bccFor(["roger@johjoh.com", "Daniel@Wolthers.com"])).toEqual(["trading@wolthers.com"]);
    expect(await bccFor(["Trading@wolthers.com"])).toEqual(["daniel@wolthers.com"]);
    expect(await bccFor(["trading@wolthers.com", "daniel@wolthers.com"])).toBeUndefined();
    // Sent by trading@ itself, or from a profile without an email: one copy, to trading@.
    expect(await bccFor(["roger@johjoh.com"], "Trading@wolthers.com")).toEqual(["trading@wolthers.com"]);
    expect(await bccFor(["roger@johjoh.com"], "")).toEqual(["trading@wolthers.com"]);
  });

  it("names the PDF without what a file name can't hold", () => {
    expect(pdfFileName(johJohTrip({ title: "Brazil / Colombia: 2027?" }))).toBe("JOH-JUL27 Brazil Colombia 2027.pdf");
  });

  it("keeps a later stage and reports Resend errors", async () => {
    const fake = fakeAdmin({ trips: [{ id: "t1", stage: "approved", last_sent_at: null }] });
    h.admin = fake.client;
    h.send.mockResolvedValueOnce({ data: { id: "e2" }, error: null });
    await sendOverview({ trip: johJohTrip({ stage: "approved" }), to: ["a@b.com"], intro: "", sender: { name: "D", email: "d@w.com" } });
    expect(fake.tables.trips[0].stage).toBe("approved");
    h.send.mockResolvedValueOnce({ data: null, error: { message: "domain not verified" } });
    await expect(sendOverview({ trip: johJohTrip(), to: ["a@b.com"], intro: "", sender: { name: "D", email: "d@w.com" } })).rejects.toThrow("domain not verified");
  });
});
