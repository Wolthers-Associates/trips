import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { item, johJohTrip } from "@/test/trip-fixture";

vi.mock("./RouteMap", () => ({ default: () => <div data-testid="route-map" /> }));
// VisitNotes' server actions and browser helpers: nothing here saves a note.
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: vi.fn(),
  deleteVisitNoteAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
  addCropEstimateAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/lib/notes/resize", () => ({ resizeToJpeg: vi.fn() }));
vi.mock("@/lib/notes/upload", () => ({ uploadNotePhoto: vi.fn() }));

import type { VisitNote } from "@/lib/notes/types";
import ItineraryPage from "./ItineraryPage";


const gruZrh = () => item({
  id: "fl1", kind: "flight", day: "2026-09-14", startMin: 21 * 60 + 40, endDay: "2026-09-15", endMin: 13 * 60 + 5,
  title: "Flight GRU → ZRH", subtitle: "LX 93", bookingRef: "XK4P2L", zone: "America/Sao_Paulo", toZone: "Europe/Zurich",
  place: { label: "GRU", lat: -23.4356, lng: -46.4731, town: "Guarulhos" }, toPlace: { label: "ZRH", lat: 47.4582, lng: 8.5555, town: "Kloten" },
});
const LINE = "Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 10h 25";
const overseas = (over = {}) => johJohTrip({ startDate: "2026-09-14", endDate: "2026-09-15", items: [gruZrh()], ...over });

describe("ItineraryPage", () => {
  it("shows drives with road names, drive detail, overnights and the closing line", () => {
    render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
    expect(screen.getByText("Depart Santos (Imigrantes, Bandeirantes, Anhanguera)")).toBeInTheDocument();
    expect(screen.getByText("Drive 5h 30 · 440 km")).toBeInTheDocument();
    expect(screen.getByText("Overnight · Hotel Guaxupé")).toBeInTheDocument();
    expect(screen.getByText("End of Coffee Trip")).toBeInTheDocument();
    expect(screen.getByText("JOH-JUL27")).toBeInTheDocument();
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
  });

  it("follows the theme", () => {
    const { container } = render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
    expect(container.firstElementChild).not.toHaveAttribute("data-pinned");
  });

  it("takes every colour from the theme tokens, in the page, the comments and the map", () => {
    const hex = /#[0-9a-fA-F]{3,8}\b/;
    const palette =
      /\b(?:bg|text|border|ring|divide|placeholder|fill|stroke|from|to|via|outline|shadow|accent|caret|decoration)-(?:gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black)\b/;
    for (const f of ["ItineraryPage.tsx", "CommentsSection.tsx", "RouteMap.tsx", "TripHeader.tsx", "SubscribeMenu.tsx"]) {
      const src = readFileSync(path.join(__dirname, f), "utf8");
      expect(src.match(hex), `${f} has a hex colour`).toBeNull();
      expect(src.match(palette), `${f} has a palette colour class`).toBeNull();
    }
  });

  it("shows notes to staff only", () => {
    const withNote = johJohTrip();
    withNote.items[2].notes = "call João";
    render(<ItineraryPage trip={withNote} isStaff={true} />);
    expect(screen.getByText("call João")).toBeInTheDocument();
  });

  it("renders an old trip without coordinates, hiding the map", () => {
    const old = johJohTrip({
      items: [item({ kind: "other", startMin: 1080, title: "Daniel's Flight to Frankfurt", status: "confirmed", day: "2025-09-30" })],
      startPlace: null,
    });
    render(<ItineraryPage trip={old} isStaff={false} />);
    expect(screen.getByText("Daniel's Flight to Frankfurt")).toBeInTheDocument();
    expect(screen.queryByTestId("route-map")).toBeNull();
    expect(screen.queryByText(/note/i)).toBeNull();
  });

  it("marks today by the clock where the trip is", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-27T01:30:00Z")); // 22:30 on the 26th in Brazil, 02:30 on the 27th in Amsterdam
    try {
      const day = item({ day: "2026-10-27", kind: "visit", title: "Host Visit", startMin: 600, endMin: 720 });
      const at = (startPlace: { label: string; lat: number; lng: number }) =>
        johJohTrip({ startDate: "2026-10-27", endDate: "2026-10-27", startPlace, items: [day] });

      const { unmount } = render(<ItineraryPage trip={at({ label: "Amsterdam", lat: 52.37, lng: 4.9 })} isStaff={false} />);
      expect(screen.getByText("Today").closest(".bg-it-today")).not.toBeNull();
      unmount();

      render(<ItineraryPage trip={at({ label: "Santos", lat: -23.96, lng: -46.33 })} isStaff={false} />);
      expect(screen.getByText("Day 1").closest(".bg-it-today")).toBeNull();
      expect(screen.queryByText("Today")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("numbers days by their place in the trip, like the email", () => {
    const trip = johJohTrip();
    trip.items = trip.items.filter((i) => i.day !== "2027-07-06").concat(item({ day: "2027-07-08", kind: "visit", title: "Late visit", startMin: 600, endMin: 720 }));
    render(<ItineraryPage trip={trip} isStaff={false} />);
    expect(screen.getByText("Day 2")).toBeInTheDocument();
    expect(screen.getByText("Day 3")).toBeInTheDocument();
    expect(screen.queryByText("Day 1")).toBeNull();
  });

  it("gives each day a one-line header with its visits and drive time", () => {
    const trip = johJohTrip();
    const { container } = render(<ItineraryPage trip={trip} isStaff={false} />);
    expect(container.querySelector('[data-day="2027-07-06"] h3')?.textContent).toBe("Tue, 6 Jul · 1 visit · 5h 30 drive");
    expect(screen.queryByText(/activit/i)).toBeNull();
    const link = screen.getAllByLabelText("Add this day to your calendar")[0];
    expect(link).toHaveAttribute("href", "/trips/JOH-JUL27/day/2027-07-06");
    const card = container.querySelector('[data-day="2027-07-06"]');
    expect(card).not.toBeNull();
    expect(card).toHaveClass("scroll-mt-11");
  });

  it("shows the host after the town and duration", () => {
    const trip = johJohTrip();
    trip.items[2].hostName = "João Silva";
    render(<ItineraryPage trip={trip} isStaff={false} />);
    expect(screen.getByText("cupping and warehouse (2h 30) · Hosted by João Silva")).toBeInTheDocument();
    const bare = johJohTrip({ items: [item({ kind: "visit", title: "V", hostName: "Ana" })] });
    render(<ItineraryPage trip={bare} isStaff={false} />);
    expect(screen.getByText("Hosted by Ana")).toBeInTheDocument();
  });

  it("shows everyone a visit's suggested programme, as time ranges", () => {
    const trip = johJohTrip();
    Object.assign(trip.items[2], { startMin: 540, endMin: 1080, programme: [{ at: 0, label: "Quality department", person: "Paulo Souza" }, { at: 180, label: "Lunch", person: null }, { at: 270, label: "Presentations", person: null }] });
    render(<ItineraryPage trip={trip} isStaff={false} />);
    expect(screen.getByText("Suggested programme")).toBeInTheDocument();
    expect(screen.getByText("09:00–12:00")).toBeInTheDocument();
    expect(screen.getByText("with Paulo Souza")).toBeInTheDocument();
    expect(screen.getByText("13:30–18:00")).toBeInTheDocument();
  });

  it("colours earlier days as past with dimmed rows, and today with the Today pill", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-07-07T15:00:00Z"));
    try {
      const { container } = render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
      const past = container.querySelector('[data-day="2027-07-06"]')!;
      expect(past.querySelector(".bg-it-past")).not.toBeNull();
      expect(past.querySelector(".opacity-60")).not.toBeNull();
      const now = container.querySelector('[data-day="2027-07-07"]')!;
      expect(now.querySelector(".bg-it-today")).not.toBeNull();
      expect(now.textContent).toContain("Today");
    } finally {
      vi.useRealTimers();
    }
  });

  describe("one list of days", () => {
    const days = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-day]")];
    const headerOf = (d: HTMLElement) => d.firstElementChild as HTMLElement;
    const threeDays = () => {
      const t = johJohTrip();
      t.items.push(item({ day: "2027-07-08", kind: "visit", startMin: 540, title: "Third day visit" }));
      return t;
    };

    it("puts every day in one parent with no gap or space between them, and no rings", () => {
      const { container } = render(<ItineraryPage trip={threeDays()} isStaff={false} />);
      const all = days(container);
      expect(all.length).toBe(3);
      const parent = all[0].parentElement!;
      for (const d of all) {
        expect(d.parentElement).toBe(parent);
        expect(d.className).not.toContain("ring-");
      }
      expect(parent.className).not.toMatch(/space-y-/);
      expect(parent.className).not.toMatch(/(^|\s)gap-/);
    });

    it("rounds the top corners of the first day's header only", () => {
      const { container } = render(<ItineraryPage trip={threeDays()} isStaff={false} />);
      const all = days(container);
      const rounded = all.map((d) => headerOf(d).className.split(/\s+/).includes("md:rounded-t-lg"));
      expect(rounded).toEqual([true, false, false]);
      const bottom = all.map((d) => d.innerHTML.includes("md:rounded-b-lg"));
      expect(bottom).toEqual([false, false, true]);
    });

    it("does not clip any ancestor of a day header (sticky needs that)", () => {
      const { container } = render(<ItineraryPage trip={threeDays()} isStaff={false} />);
      const all = days(container);
      const list = all[0].parentElement!;
      for (const d of all) {
        for (let el: HTMLElement | null = headerOf(d); el && el !== list.parentElement; el = el.parentElement) {
          expect(el.className, el.className).not.toMatch(/overflow-/);
        }
      }
    });

    it("drops the box around the trip details below md", () => {
      render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
      const block = screen.getByText("Trip Key:").parentElement!.parentElement!.parentElement!;
      const cls = block.className.split(/\s+/);
      for (const c of ["md:border", "md:rounded-lg", "md:bg-it-card", "md:shadow-sm"]) expect(cls).toContain(c);
      for (const c of ["border", "rounded-lg", "bg-it-card", "shadow-sm"]) expect(cls).not.toContain(c);
    });
  });

  describe("header", () => {
    it("gives a link visitor the theme switch and no way back", () => {
      render(<ItineraryPage trip={johJohTrip()} isStaff={false} account={null} theme="auto" />);
      const group = screen.getByRole("group", { name: "Theme" });
      expect(within(group).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Light", "Dark", "Auto"]);
      expect(screen.queryByText("← All trips")).toBeNull();
    });

    it("gives a signed-in client their name, the account menu and a way back, over the same content", () => {
      const visitor = render(<ItineraryPage trip={johJohTrip()} isStaff={false} account={null} theme="auto" />);
      const visitorMain = visitor.container.querySelector("[data-day]")!.parentElement!.innerHTML;
      visitor.unmount();
      const client = render(
        <ItineraryPage trip={johJohTrip()} isStaff={false} account={{ name: "Thomas Johansson", audience: "client", email: "thomas@johjoh.com" }} theme="auto" />,
      );
      expect(screen.getByRole("button", { name: /Thomas/ })).toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Theme" })).toBeNull();
      expect(screen.getByRole("link", { name: "← All trips" })).toHaveAttribute("href", "/");
      expect(client.container.querySelector("[data-day]")!.parentElement!.innerHTML).toBe(visitorMain);
    });
  });

  it("shows a pickup, a stop and a drop-off as rows with their town", () => {
    const place = (town: string) => ({ label: town, lat: -23, lng: -46, town });
    const trip = johJohTrip({
      items: [
        item({ kind: "finish", startMin: 900, endMin: 915, title: "Drop off · Guarulhos airport (GRU)", place: place("Guarulhos") }),
        item({ kind: "start", startMin: 300, endMin: 315, title: "Pick up · Tivoli São Paulo", place: place("São Paulo") }),
        item({ kind: "stop", startMin: 600, endMin: 630, title: "Varginha", place: place("Varginha") }),
      ],
    });
    const { container } = render(<ItineraryPage trip={trip} isStaff={false} />);
    const text = container.textContent ?? "";
    const titles = ["Pick up · Tivoli São Paulo", "Varginha", "Drop off · Guarulhos airport (GRU)"];
    const at = titles.map((t) => text.indexOf(t));
    expect(at[0]).toBeGreaterThan(-1);
    expect(at[0]).toBeLessThan(at[1]);
    expect(at[1]).toBeLessThan(at[2]);
    expect(screen.getByText("São Paulo")).toBeInTheDocument();
    expect(screen.getByText("Guarulhos")).toBeInTheDocument();
    expect(screen.getAllByText("Varginha")).toHaveLength(2);
    expect(screen.getByText(/No visits/)).toBeInTheDocument();
  });

  it("never shows a stop's notes to a visitor", () => {
    const trip = johJohTrip({
      items: [item({ kind: "stop", startMin: 600, endMin: 630, title: "Varginha", notes: "gate code 1234", place: { label: "V", lat: 0, lng: 0, town: "Varginha" } })],
    });
    render(<ItineraryPage trip={trip} isStaff={false} />);
    expect(screen.queryByText("gate code 1234")).toBeNull();
  });

  describe("visit notes", () => {
    const visitNote = (id: string, text: string, extra: Partial<VisitNote> = {}): VisitNote => ({
      id,
      kind: "visit",
      meeting: null,
      planItemId: null,
      companyId: "c-coox",
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
      text,
      template: null,
      shareWithHost: false,
      authorName: "Thomas",
      mine: false,
      canEdit: false,
      canDelete: false,
      createdAt: "2027-07-07T13:05:00Z",
      updatedAt: "2027-07-07T13:05:00Z",
      photos: [],
      recordings: [],
      cropEstimate: null,
      ...extra,
    });
    // Cooxupé and the Exporter are company visits; the Farm visit is free text.
    const companyTrip = (overrides: Parameters<typeof johJohTrip>[0] = {}) => {
      const trip = johJohTrip(overrides);
      trip.items[2].companyId = "c-coox";
      trip.items[6].companyId = "c-exp";
      return trip;
    };
    const sections = () => screen.queryAllByRole("region", { name: "Notes" });
    /** The title of the visit row a Notes section sits under. */
    const visitOf = (section: HTMLElement) => section.parentElement!.parentElement!.querySelector("h4")?.textContent;

    it("puts a Notes section under each company visit, with that visit's notes", () => {
      const trip = companyTrip();
      const coox = trip.items[2];
      render(<ItineraryPage trip={trip} isStaff={false} notes={{ [coox.id]: [visitNote("n1", "Bought 300 bags")] }} noteWriter />);
      const all = sections();
      expect(all.map(visitOf)).toEqual(["Cooxupé", "Exporter"]);
      expect(within(all[0]).getByText("Bought 300 bags")).toBeInTheDocument();
      expect(within(all[1]).queryByText("Bought 300 bags")).toBeNull();
      expect(within(all[1]).getByRole("button", { name: "Add a note" })).toBeInTheDocument();
    });

    it("prints a note's time on its visit's own clock", () => {
      const trip = companyTrip();
      const coox = trip.items[2];
      coox.zone = "Europe/Zurich";
      render(<ItineraryPage trip={trip} isStaff={false} notes={{ [coox.id]: [visitNote("n1", "Bought 300 bags")] }} noteWriter />);
      // 13:05 UTC is 15:05 in Zürich in July (10:05 on the trip's Brazil clock).
      expect(within(sections()[0]).getByText("7 Jul 2027, 15:05")).toBeInTheDocument();
    });

    it("opens a note on the note screen, named for its visit, with the visit's day and time", async () => {
      const trip = companyTrip();
      render(<ItineraryPage trip={trip} isStaff={false} notes={{}} noteWriter />);
      fireEvent.click(within(sections()[0]).getByRole("button", { name: "Add a note" }));
      const dialog = await screen.findByRole("dialog", { name: "Note on Cooxupé" });
      expect(within(dialog).getByText("Tue 6 Jul · 14:00–16:30")).toBeInTheDocument();
      expect(dialog.className).toContain("bg-it-card");
    });

    it("heads each Notes section one level under its visit's title", () => {
      const trip = companyTrip();
      render(<ItineraryPage trip={trip} isStaff={false} notes={{ [trip.items[2].id]: [visitNote("n1", "Bought 300 bags")] }} noteWriter />);
      for (const section of sections()) {
        const visit = section.parentElement!.parentElement!.querySelector("h4")!;
        expect(visit).toBeInTheDocument();
        expect(within(section).getByRole("heading", { name: "Notes" }).tagName).toBe("H5");
      }
    });

    it("leaves nothing between a note and its day that would stop the editor's toolbar sticking", () => {
      // overflow hidden, auto or scroll makes a scroll box, and position: sticky then sticks to that box.
      const trip = companyTrip();
      const { container } = render(<ItineraryPage trip={trip} isStaff={false} notes={{}} noteWriter />);
      const all = sections();
      expect(all.length).toBeGreaterThan(0);
      for (const section of all) {
        const day = section.closest("[data-day]")!;
        for (let el: HTMLElement | null = section; el && el !== day; el = el.parentElement) {
          expect(el.className, el.className).not.toMatch(/overflow-(hidden|auto|scroll)/);
        }
      }
      // The last day's rounded bottom still clips its rows on wide screens.
      const last = [...container.querySelectorAll<HTMLElement>("[data-day]")].at(-1)!;
      expect(last.querySelector(".md\\:rounded-b-lg")!.className).toContain("md:overflow-clip");
    });

    it("offers staff, and only staff, to send a note's crop estimate to sys", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-07-06T18:00:00Z")); // the Cooxupé visit's day
      try {
        const trip = companyTrip();
        const notes = { [trip.items[2].id]: [visitNote("n1", "Bought 300 bags")] };
        const staffView = render(<ItineraryPage trip={trip} isStaff={true} notes={notes} noteWriter />);
        const [coox] = sections();
        // The note is opened to read from its row, and the box is in a panel from More.
        fireEvent.click(within(coox).getByRole("button", { name: /^Note by Thomas/ }));
        fireEvent.click(screen.getByRole("button", { name: "More" }));
        fireEvent.click(screen.getByRole("menuitem", { name: "Crop estimate" }));
        expect(screen.getByRole("region", { name: "Crop estimate from Cooxupé" })).toBeInTheDocument();
        // The visit (6 Jul 2027) decides the crops offered.
        expect(screen.getByRole("group", { name: "Crop" })).toHaveTextContent("27/2828/29");
        staffView.unmount();
        render(<ItineraryPage trip={trip} isStaff={false} notes={notes} noteWriter />);
        fireEvent.click(within(sections()[0]).getByRole("button", { name: /^Note by Thomas/ }));
        expect(screen.getByRole("dialog", { name: /Note on/ })).toBeInTheDocument();
        // Whatever More holds for them, Crop estimate is not in it.
        const more = screen.queryByRole("button", { name: "More" });
        if (more) fireEvent.click(more);
        expect(screen.queryByRole("menuitem", { name: "Crop estimate" })).toBeNull();
        expect(screen.queryByRole("region", { name: /Crop estimate/ })).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows no Notes section without notes (link-only visitors)", () => {
      render(<ItineraryPage trip={companyTrip()} isStaff={false} />);
      expect(sections()).toHaveLength(0);
      expect(screen.queryByText("Notes")).toBeNull();
    });

    it("offers no way to add a note to someone who can't write on the trip", () => {
      render(<ItineraryPage trip={companyTrip()} isStaff={false} notes={{}} />);
      expect(sections()).toHaveLength(2);
      expect(screen.queryByRole("button", { name: "Add a note" })).toBeNull();
    });

    it("shows note times on the trip's clock", () => {
      const trip = companyTrip({ startPlace: { label: "Amsterdam", lat: 52.37, lng: 4.9 } });
      render(<ItineraryPage trip={trip} isStaff={false} notes={{ [trip.items[2].id]: [visitNote("n1", "Fair stand")] }} />);
      expect(screen.getByText("7 Jul 2027, 15:05")).toBeInTheDocument();
    });

    it("dims a past day's rows but not its notes", () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2027-07-20T12:00:00Z"));
      try {
        const trip = companyTrip();
        render(<ItineraryPage trip={trip} isStaff={false} notes={{ [trip.items[2].id]: [visitNote("n1", "Bought 300 bags")] }} noteWriter />);
        const [section] = sections();
        expect(section.closest(".opacity-60")).toBeNull();
        expect(screen.getByText("Cooxupé").closest(".opacity-60")).not.toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("weather", () => {
    const w = { condition: "Light rain", kind: "rain" as const, highC: 27, lowC: 18, rainPercent: 60 };
    const credit = "Source: Includes weather data from Google.";

    it("shows the forecast in the day's bar and the credit once", () => {
      const trip = johJohTrip();
      const day = trip.items[0].day;
      const { container } = render(<ItineraryPage trip={trip} isStaff={false} weather={{ [day]: w }} />);
      const bar = container.querySelector(`[data-day="${day}"] .sticky`) as HTMLElement;
      expect(within(bar).getByText("27° / 18° · 60% rain")).toBeInTheDocument();
      expect(screen.getAllByText(credit)).toHaveLength(1);
    });

    it("keeps the credit inside the day-card box, as its last row", () => {
      const trip = johJohTrip();
      const day = trip.items[0].day;
      const { container } = render(<ItineraryPage trip={trip} isStaff={false} weather={{ [day]: w }} />);
      const box = screen.getByText(credit).closest("div.shadow-lg") as HTMLElement;
      expect(box).not.toBeNull();
      expect(box.querySelector("[data-day]")).not.toBeNull();
      expect(box.lastElementChild).toBe(screen.getByText(credit));
      expect(container.querySelectorAll(`[data-day="${day}"]`)).toHaveLength(1);
    });

    it("lets the weather shrink with an ellipsis instead of pushing the calendar link off a phone", () => {
      const trip = johJohTrip();
      const day = trip.items[0].day;
      const { container } = render(<ItineraryPage trip={trip} isStaff={false} weather={{ [day]: w }} />);
      const text = within(container.querySelector(`[data-day="${day}"] .sticky`) as HTMLElement).getByText("27° / 18° · 60% rain");
      expect(text.className).toContain("truncate");
      expect(text.className).toContain("min-w-0");
      const wrapper = text.parentElement!.parentElement!;
      expect(wrapper.className).toContain("min-w-0");
      expect(wrapper.className).not.toContain("flex-none");
      expect(text.parentElement!.className).toContain("min-w-0");
    });

    it("hides the day count on phones only on days that show weather", () => {
      const trip = johJohTrip();
      const days = [...new Set(trip.items.map((i) => i.day))].sort();
      expect(days.length).toBeGreaterThan(1);
      const { container } = render(<ItineraryPage trip={trip} isStaff={false} weather={{ [days[0]]: w }} />);
      const count = (d: string) => container.querySelector(`[data-day="${d}"] .sticky h3 span`) as HTMLElement;
      expect(count(days[0]).className).toContain("hidden");
      expect(count(days[0]).className).toContain("sm:inline");
      expect(count(days[1]).className).not.toContain("hidden");
    });

    it("shows neither the line nor the credit without weather", () => {
      render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
      expect(screen.queryByText(/°/)).toBeNull();
      expect(screen.queryByText(credit)).toBeNull();
    });
  });

  it("lists an overnight flight on the day it leaves and the day it lands", () => {
    render(<ItineraryPage trip={overseas()} isStaff={false} />);
    expect(screen.getByText("Flight GRU → ZRH")).toBeInTheDocument();
    expect(screen.getByText(new RegExp(LINE))).toBeInTheDocument();
    expect(screen.getByText("Lands 13:05 at ZRH (flight from GRU)")).toBeInTheDocument();
  });

  it("shows the booking code only when the viewer has it", () => {
    const { unmount } = render(<ItineraryPage trip={overseas()} isStaff={true} />);
    expect(screen.getByText(/· XK4P2L/)).toBeInTheDocument();
    unmount();
    const hidden = overseas();
    hidden.items[0].bookingRef = null;
    render(<ItineraryPage trip={hidden} isStaff={false} />);
    expect(screen.queryByText(/XK4P2L/)).toBeNull();
  });

  it("shows an event's title, organiser and hours", () => {
    const ev = item({ kind: "event", day: "2026-09-14", startMin: 540, endMin: 1020, title: "Expo", subtitle: "SCA" });
    render(<ItineraryPage trip={overseas({ items: [ev] })} isStaff={false} />);
    expect(screen.getByText("Expo")).toBeInTheDocument();
    expect(screen.getByText(/SCA/)).toBeInTheDocument();
    expect(screen.getByText(/09:00–17:00/)).toBeInTheDocument();
  });
});
