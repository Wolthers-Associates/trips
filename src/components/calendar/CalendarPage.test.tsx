import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { moveItemAction } from "@/app/trips/[key]/actions";
import { addBlockAction, addMealAction, deleteItemAction, searchPlacesTextAction } from "@/app/trips/[key]/block-actions";
import { setArriveByAction } from "@/app/trips/[key]/leg-actions";
import { item, johJohTrip } from "@/test/trip-fixture";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/people-actions", () => ({ addTripPersonAction: vi.fn(), updateTripPersonAction: vi.fn(), removeTripPersonAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  addVisitAction: vi.fn(),
  addNextVisitAction: vi.fn().mockResolvedValue({ ok: true }),
  moveItemAction: vi.fn(),
  setOvernightAction: vi.fn(),
  planTripAction: vi.fn(),
  renameTripKeyAction: vi.fn(),
  setStageAction: vi.fn(),
  setVisitStatusAction: vi.fn(),
  setVisitLocationAction: vi.fn(),
  setMealPlaceAction: vi.fn(),
  suggestPlacesAction: vi.fn().mockResolvedValue({ ok: true, value: [] }),
  previewOverviewAction: vi.fn().mockResolvedValue(""),
}));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  addBlockAction: vi.fn(),
  updateBlockAction: vi.fn(),
  searchPlacesTextAction: vi.fn(),
  deleteItemAction: vi.fn().mockResolvedValue({ ok: true }),
  addMealAction: vi.fn().mockResolvedValue({ ok: true, value: { id: "new-lunch" } }),
}));
// The visit popover's Notes section imports the note actions ("use server"); nothing here saves a note.
vi.mock("@/app/trips/[key]/note-actions", () => ({
  saveVisitNoteAction: vi.fn(),
  deleteVisitNoteAction: vi.fn(),
  photoUploadsAction: vi.fn(),
  deletePhotoAction: vi.fn(),
  setTranscriptAction: vi.fn(),
}));
vi.mock("@/app/trips/[key]/leg-actions", () => ({
  addLegAction: vi.fn(),
  updateLegAction: vi.fn(),
  addEventAction: vi.fn(),
  updateEventAction: vi.fn(),
  addStopByAction: vi.fn(),
  setArriveByAction: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock("@/app/trips/[key]/recording-actions", () => ({ recordingUploadAction: vi.fn(), deleteRecordingTakeAction: vi.fn() }));
vi.mock("@/app/trips/[key]/day-actions", () => ({ changeTripDaysAction: vi.fn() }));

import CalendarPage from "./CalendarPage";
import { HOLD_MS, LIFTED_Z } from "./DndCalendar";

const bar = <nav aria-label="Main">The bar</nav>;
const headerLine = () => screen.getByRole("heading", { level: 1, name: "Joh Joh origin trip" }).closest<HTMLElement>("[data-trip-header]")!;

describe("CalendarPage", () => {
  it("links back to the trips list", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    expect(screen.getByRole("link", { name: "← Trips" })).toHaveAttribute("href", "/");
  });

  it("puts Stage and Rename key in the header line for staff, with no stage row of its own", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const line = headerLine();
    expect(within(line).getByRole("link", { name: "← Trips" })).toBeInTheDocument();
    expect(within(line).getByRole("combobox", { name: /^Stage/ })).toHaveValue("draft");
    expect(within(line).getByRole("button", { name: "Rename key" })).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: /^Rename trip/ })).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: "Delete trip" })).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: "Email overview" })).toBeInTheDocument();
    expect(screen.getAllByRole("combobox", { name: /^Stage/ })).toHaveLength(1);
    expect(screen.queryByText("Rename trip key")).toBeNull();
  });

  it("on a phone keeps the two views as even buttons and leaves Rename key and Delete trip to the ☰ menu", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const line = headerLine();
    for (const name of ["Rename key", "Delete trip"]) {
      expect(within(line).getByRole("button", { name }).closest(".max-\\[600px\\]\\:hidden")).not.toBeNull();
    }
    for (const view of [within(line).getByRole("link", { name: "Itinerary view" }), within(line).getByRole("button", { name: "Email overview" })]) {
      expect(view.className).toContain("max-[600px]:flex-1");
      expect(view.className).toContain("max-[600px]:h-9");
      expect(view.closest(".max-\\[600px\\]\\:hidden")).toBeNull();
    }
  });

  it("on a phone pins ← Trips, the name and the key, and lets the dates and the stage beside the two views scroll away until it scrolls up", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const line = headerLine();
    // The header steps aside, so the pinned row belongs to the card, which runs the whole page.
    expect(line.className).toContain("max-[600px]:contents");
    const title = line.querySelector<HTMLElement>("[data-trip-title]")!;
    expect(title).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(title).toContainElement(within(line).getByRole("link", { name: "← Trips" }));
    expect(title).toContainElement(within(line).getByText("JOH-JUL27"));
    expect(title.className).toContain("max-[600px]:sticky");
    expect(title.className).toContain("max-[600px]:top-0");
    expect(title).not.toContainElement(within(line).getByText(/^Tue 6 Jul – Fri 9 Jul/));
    const meta = line.querySelector<HTMLElement>("[data-trip-meta]")!;
    expect(meta).toContainElement(within(line).getByText(/^Tue 6 Jul – Fri 9 Jul/));
    // Off the top of the screen until the page scrolls up (useRevealBar).
    expect(meta.className).toContain("max-[600px]:top-(--pin-bar)");
    const controls = line.querySelector("[data-trip-controls]")!;
    expect(meta).toContainElement(controls as HTMLElement);
    expect(controls).toContainElement(within(line).getByRole("combobox", { name: "Stage" }));
    expect(controls).toContainElement(within(line).getByRole("link", { name: "Itinerary view" }));
    expect(controls).toContainElement(within(line).getByRole("button", { name: "Email overview" }));
    // The wrappers step aside above 600px, where everything shares the one line.
    for (const wrapper of [title, meta, controls]) expect(wrapper.className).toMatch(/^contents /);
    // The stage's name is enough: "Stage" is for screen readers only.
    expect(within(line).getByText("Stage")).toHaveClass("sr-only");
  });

  it("shows Changed since sent in the header line, but not on a phone", () => {
    render(<CalendarPage trip={{ ...johJohTrip(), changedSinceSent: true }} isStaff bar={bar} />);
    expect(within(headerLine()).getByText("Changed since sent")).toHaveClass("max-[600px]:hidden");
  });

  it("on a phone runs the calendar edge to edge, without its frame", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const card = headerLine().parentElement!;
    expect(card.className).not.toMatch(/(^| )(border|rounded-xl)( |$)/);
    expect(card.className).toContain("sm:border");
    expect(card.parentElement!.className).not.toMatch(/(^| )p-3( |$)/);
  });

  describe("on a phone, the rows that stay pinned", () => {
    const root = () => screen.getByRole("navigation", { name: "Main" }).parentElement!;
    const supplierSuggestion = (companyId: string, name: string) => ({ companyId, name, legalName: name, town: "Varginha", state: "MG", bags: 100, contracts: 1, lastVisit: null });

    it("lets the bar scroll away and leaves the card's overflow open, so nothing holds the pinned rows in", () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      expect(root().className).toContain("max-[600px]:[&>:is(nav,header)]:relative");
      expect(headerLine().parentElement!.className).toContain("max-[600px]:overflow-visible");
    });

    it("pins rows for everyone, with no Calendar | Suppliers switch", () => {
      const staff = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      expect(root()).toHaveAttribute("data-pins");
      expect(root()).not.toHaveAttribute("data-switch");
      expect(screen.queryByRole("group", { name: "View" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Calendar" })).toBeNull();
      staff.unmount();
      render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
      expect(root()).toHaveAttribute("data-pins");
    });

    it("pins the day names under the trip's name and the hotels just above the supplier sheet's peek", () => {
      const { container } = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      const days = container.querySelector<HTMLElement>("[data-day-names]")!;
      expect(days.className).toContain("max-[600px]:sticky");
      expect(days.className).toContain("max-[600px]:top-[var(--pin-days,0px)]");
      const hotels = container.querySelector<HTMLElement>("[data-hotels]")!;
      expect(hotels.className).toContain("max-[600px]:sticky");
      // At the bottom of the screen without a sheet (link visitors), above the peek with one, tucked behind its corners.
      expect(hotels.className).toContain("max-[600px]:bottom-[calc((var(--peek-h,0px)_-_var(--peek-tuck,0px))_*_var(--peek-shown,1))]");
      // The day names no longer move: nothing above them tucks away.
      expect(days.className).not.toContain("transition-[top]");
      expect(hotels.className).toContain("max-[600px]:pb-(--peek-tuck)");
      // The sheet tells the page how tall its peek is; the page leaves that much room under the legend.
      expect(root().style.getPropertyValue("--peek-tuck")).toBe("1rem");
      expect(root().style.getPropertyValue("--peek-h")).toMatch(/px$/);
      expect(root().className).toContain("max-[600px]:pb-(--peek-h)");
    });

    it("keeps the day names and the hotels over their days when the hours scroll sideways", () => {
      const { container } = render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
      const days = container.querySelector<HTMLElement>("[data-day-names]")!;
      const hotels = container.querySelector<HTMLElement>("[data-hotels]")!;
      const hours = days.nextElementSibling as HTMLElement;
      hours.scrollLeft = 180;
      fireEvent.scroll(hours);
      expect(days.scrollLeft).toBe(180);
      expect(hotels.scrollLeft).toBe(180);
    });

    it("keeps the calendar on screen, with the supplier list in a sheet over it whose line counts the ticked ones", () => {
      const trip = johJohTrip();
      trip.items = [...trip.items, item({ id: "v-minasul", kind: "visit", title: "Minasul", companyId: "c-minasul", day: trip.startDate, startMin: 600, endMin: 660 })];
      const { container } = render(<CalendarPage trip={trip} isStaff bar={bar} suggestions={[supplierSuggestion("c-minasul", "Minasul"), supplierSuggestion("c-grano", "Grano")]} />);
      const grid = screen.getAllByLabelText(/: add to this day$/)[0].closest(".select-none")!;
      expect(grid.className).not.toContain("max-[600px]:hidden");
      const sheet = container.querySelector<HTMLElement>("[data-supplier-sheet]")!;
      expect(sheet).toHaveAttribute("data-sheet-size", "peek");
      const line = within(sheet).getByRole("button", { name: /^Suggested suppliers/ });
      expect(line).toHaveAccessibleName("Suggested suppliers 1 ticked");
      // At the peek: the line, not the list; Plan route gone while the ticked one is already the plan.
      expect(sheet.querySelector("[data-scroll]")!.className).toContain("max-[600px]:hidden");
      const plan = within(sheet).getByRole("button", { name: /^Plan route with 1 supplier/ });
      expect(plan).toHaveClass("max-[600px]:hidden", "max-[600px]:top-[1.125rem]");

      fireEvent.click(line);
      expect(sheet).toHaveAttribute("data-sheet-size", "normal");
      expect(sheet.querySelector("[data-scroll]")!.className).not.toContain("max-[600px]:hidden");
      fireEvent.click(screen.getByRole("checkbox", { name: "Include Grano" }));
      expect(line).toHaveAccessibleName("Suggested suppliers 2 ticked");
      // One more ticked than the plan has: Plan route floats at the bottom of the open sheet.
      const replan = within(sheet).getByRole("button", { name: /^Plan route with 2 suppliers/ });
      expect(replan).not.toHaveClass("max-[600px]:hidden");
      expect(replan).toHaveClass("max-[600px]:absolute", "max-[600px]:bottom-[max(0.75rem,env(safe-area-inset-bottom))]");
    });

    it("drops the ranking line on a phone and floats Plan route over the sheet, out of the list", () => {
      const { container } = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} suggestions={[supplierSuggestion("c-grano", "Grano")]} />);
      expect(screen.getByText("Ranked by bags shipped to this client, from sys contracts")).toHaveClass("max-[600px]:hidden");
      const plan = screen.getByRole("button", { name: /^Plan route/ }).closest<HTMLElement>("[data-plan-route]")!;
      expect(plan.className).toContain("max-[600px]:contents");
      expect(container.querySelector("[data-scroll]")).not.toContainElement(plan);
      expect(plan.parentElement!.lastElementChild).toBe(plan);
      // Nothing ticked: no button on a phone.
      expect(within(plan).getByRole("button")).toHaveClass("max-[600px]:absolute", "max-[600px]:hidden");
    });

    it("opens the other sheets over the supplier sheet", () => {
      const { container } = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.click(screen.getByRole("button", { name: "Overnight: Hotel Guaxupé" }));
      expect(container.querySelector("[data-phone-sheet]")!.className).toContain("z-40");
      expect(container.querySelector("[data-supplier-sheet]")!.className).toContain("max-[600px]:z-[35]");
      expect(LIFTED_Z).toBeGreaterThan(35);
      expect(LIFTED_Z).toBeLessThan(40);
    });
  });

  it("shows others the stage as a label, without staff controls", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    const line = headerLine();
    expect(within(line).getByText("Draft")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /^Stage/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rename key" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Rename trip/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete trip" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Email overview" })).toBeNull();
    expect(within(line).getByRole("link", { name: "Itinerary view" })).toHaveAttribute("href", "/trips/JOH-JUL27");
  });

  it("gives staff a People list, and emails the overview to everyone travelling or copied", () => {
    const person = { companyName: null, contactId: null, fromSys: false };
    const trip = johJohTrip({
      travellers: [
        { ...person, id: "p1", name: "Thomas", email: "thomas@joh.com" },
        { ...person, id: "p2", name: "Roger", email: null },
      ],
      copied: [{ ...person, id: "p3", name: "Carla", email: "carla@joh.com" }],
    });
    render(<CalendarPage trip={trip} isStaff bar={bar} />);
    fireEvent.click(within(headerLine()).getByRole("button", { name: "People" }));
    const people = screen.getByRole("dialog", { name: "People on this trip" });
    expect(within(people).getByText("Carla")).toBeInTheDocument();
    fireEvent.click(within(people).getByRole("button", { name: "Close" }));

    fireEvent.click(within(headerLine()).getByRole("button", { name: "Email overview" }));
    const email = screen.getByRole("dialog", { name: "Email overview" });
    expect(within(email).getAllByRole("textbox")[0]).toHaveValue("thomas@joh.com, carla@joh.com");
    expect((within(email).getAllByRole("textbox")[1] as HTMLTextAreaElement).value).toContain("Hi Thomas, hi Roger.");
  });

  it("shows the legend with the four kinds", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    const legend = screen.getByRole("list", { name: "Legend" });
    for (const label of ["Visit, confirmed", "Visit, awaiting supplier", "Drive", "Meal"]) {
      expect(within(legend).getByText(label)).toBeInTheDocument();
    }
  });

  it("lets the legend wrap on narrow screens and keeps it one 24px line from 1024px", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    expect(screen.getByRole("list", { name: "Legend" })).toHaveClass("flex-wrap", "min-h-6", "lg:h-6", "lg:flex-nowrap", "lg:py-0");
  });

  it("gives the staff calendar's drag instructions a stable id, the same on server and browser", () => {
    const { container } = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const blocks = container.querySelectorAll('[aria-roledescription="draggable"]');
    expect(blocks.length).toBeGreaterThan(0);
    blocks.forEach((b) => expect(b).toHaveAttribute("aria-describedby", "trip-calendar"));
    expect(document.getElementById("trip-calendar")).not.toBeNull();
  });

  it("says 'On the flight GRU → ZRH' under a day a flight runs through, with no hotel choice", () => {
    const trip = johJohTrip();
    trip.items = [...trip.items.filter((i) => i.kind !== "overnight"), item({ kind: "flight", day: "2027-07-06", endDay: "2027-07-07", startMin: 1300, endMin: 425, title: "Flight GRU → ZRH" })];
    const { container } = render(<CalendarPage trip={trip} isStaff={false} bar={bar} />);
    expect(container.querySelector("[data-hotels]")).toHaveTextContent("On the flight GRU → ZRH");
  });

  it("renders the bar it's given", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    expect(screen.getByRole("navigation", { name: "Main" })).toHaveTextContent("The bar");
  });

  it("warns staff of a short drive and never shows it to others", () => {
    const tight = () => {
      const t = johJohTrip();
      t.items = t.items.map((i) => (i.title === "Exporter" ? { ...i, startMin: 765, endMin: 945 } : i));
      return t;
    };
    const staff = render(<CalendarPage trip={tight()} isStaff bar={bar} />);
    expect(screen.getByText("30 min short")).toBeInTheDocument();
    staff.unmount();
    render(<CalendarPage trip={tight()} isStaff={false} bar={bar} />);
    expect(screen.queryByText(/min short/)).toBeNull();
  });

  describe("drives and the blocks they run into", () => {
    const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const blockOf = (text: string) => screen.getByText(text).closest("[data-block]") as HTMLElement;

    it("paints a drive under the blocks, for staff and for others", () => {
      const staff = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      expect(before(blockOf("(Fernão Dias)"), blockOf("Farm visit"))).toBe(true);
      expect(blockOf("(Fernão Dias)").style.left).toBe("calc(0% + 3px)");
      staff.unmount();
      render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
      expect(before(screen.getByText("(Fernão Dias)"), screen.getByText("Farm visit"))).toBe(true);
    });

    it("paints a drive with a warning over the block it runs into, inset to the right", () => {
      const t = johJohTrip();
      t.items = t.items.map((i) => (i.title === "Exporter" ? { ...i, startMin: 765, endMin: 945 } : i));
      render(<CalendarPage trip={t} isStaff bar={bar} />);
      const warned = blockOf("30 min short");
      expect(before(blockOf("Exporter"), warned)).toBe(true);
      expect(warned.style.left).toBe("calc(45% + 3px)");
      expect(warned.style.width).toBe("calc(55% - 6px)");
    });
  });

  it("Choose hotel opens the hotel panel at the mouse, the suppliers staying in the drawer, and Close shuts it", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    fireEvent.click(screen.getByRole("button", { name: "Overnight: Hotel Guaxupé" }));
    const panel = screen.getByRole("dialog", { name: "Night · Tue 6 Jul" });
    expect(panel).toContainElement(screen.getByRole("heading", { name: "Hotel for this night · Tue 6 Jul" }));
    expect(screen.queryByRole("button", { name: "← Suppliers" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Suggested suppliers" }).closest("[hidden]")).toBeNull();
    fireEvent.click(within(panel).getAllByRole("button", { name: "Close" })[0]);
    expect(screen.queryByRole("heading", { name: /Hotel for this night/ })).toBeNull();
  });

  describe("the right-click menu", () => {
    afterEach(() => vi.clearAllMocks());
    const block = (title: string) => screen.getByText(title).closest("[data-block]") as HTMLElement;

    it("right-clicking an empty part of a day offers the eight slot entries", () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[0]);
      expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual([
        "Start here (pick up)…",
        "Add a stop (hotel, town or address)…",
        "Add a leg (train, flight, walk)…",
        "Add a company visit…",
        "Add an event…",
        "Breakfast here",
        "Drive to the drop-off…",
        "Hotel for this night…",
      ]);
    });

    it("Add a leg and Add an event open their sheets", () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[0]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Add a leg (train, flight, walk)…" }));
      expect(screen.getByRole("dialog", { name: "Add a leg" })).toBeInTheDocument();
      fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[0]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Add an event…" }));
      expect(screen.queryByRole("dialog", { name: "Add a leg" })).toBeNull();
      expect(screen.getByRole("dialog", { name: "Add an event" })).toBeInTheDocument();
    });

    it("clicking a flight opens it to edit, whichever day's piece is clicked", () => {
      const trip = johJohTrip();
      const flight = item({
        id: "f1", kind: "flight", day: "2027-07-08", endDay: "2027-07-09", startMin: 1300, endMin: 425, title: "Flight GRU → ZRH",
        place: { label: "GRU", lat: -23.4, lng: -46.5, town: "Guarulhos" }, toPlace: { label: "ZRH", lat: 47.4, lng: 8.5, town: "Zürich" },
      });
      render(<CalendarPage trip={{ ...trip, items: [...trip.items, flight] }} isStaff bar={bar} />);
      const pieces = screen.getAllByText("Flight GRU → ZRH").map((el) => el.closest("[data-block]") as HTMLElement);
      fireEvent.click(pieces[pieces.length - 1]);
      expect(screen.getByRole("dialog", { name: "Edit flight" })).toBeInTheDocument();
      expect((screen.getByLabelText("Leaves time") as HTMLInputElement).value).toBe("21:40");
    });

    it("a drive between two blocks can be walked instead", async () => {
      const trip = johJohTrip();
      render(<CalendarPage trip={trip} isStaff bar={bar} />);
      fireEvent.contextMenu(block("(Fernão Dias)"));
      await act(async () => {
        fireEvent.click(screen.getByRole("menuitem", { name: "Walk instead" }));
      });
      await vi.waitFor(() => expect(setArriveByAction).toHaveBeenCalledWith(trip.items.find((i) => i.title === "Exporter")!.id, "walk"));
    });

    it("right-clicking the supplier info button opens no slot menu", () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      const slot = screen.getAllByLabelText(/: add to this day$/)[0];
      const info = document.createElement("button");
      info.setAttribute("data-supplier-info", "");
      slot.appendChild(info);
      fireEvent.contextMenu(info);
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("Shift+F10 on a focused visit opens its menu", () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.keyDown(block("Cooxupé"), { key: "F10", shiftKey: true });
      expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Edit…", "Add next destination…", "Drive to the drop-off…", "Delete"]);
    });

    it("Start here (pick up)… opens Find a place in the drawer", () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[0]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Start here (pick up)…" }));
      expect(screen.getByRole("heading", { name: /^Start here \(pick up\) · Tue 6 Jul/ })).toBeInTheDocument();
    });

    it("deleting a confirmed visit asks first", async () => {
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(block("Cooxupé"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      expect(screen.getByText("Cooxupé has confirmed this visit. Delete it anyway?")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(deleteItemAction).not.toHaveBeenCalled();
      fireEvent.contextMenu(block("Cooxupé"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      });
      expect(deleteItemAction).toHaveBeenCalledWith(expect.any(String));
    });

    it("clicking a pickup opens its Edit dialog", () => {
      const t = johJohTrip();
      t.items = [...t.items, item({ day: "2027-07-08", kind: "start", startMin: 360, endMin: 375, title: "Pick up · Tivoli", place: { label: "Tivoli", lat: -23.5, lng: -46.6, town: "São Paulo" } })];
      render(<CalendarPage trip={t} isStaff bar={bar} />);
      fireEvent.click(block("Pick up · Tivoli"));
      expect(screen.getByRole("dialog", { name: "Edit Pick up · Tivoli" })).toBeInTheDocument();
      // The heading says what it is; the name is in the Title field, not again in big type on top.
      expect(within(screen.getByRole("dialog", { name: "Edit Pick up · Tivoli" })).getByText("Edit pick-up")).toBeInTheDocument();
    });

    it("dims the grid while a delete runs, and clears it when done", async () => {
      let finish = (_: { ok: true }) => {};
      vi.mocked(deleteItemAction).mockImplementationOnce(() => new Promise((r) => (finish = r)));
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(block("Farm visit"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      });
      const grid = () => screen.getAllByLabelText(/: add to this day$/)[0].closest("[aria-busy]");
      expect(grid()).toHaveAttribute("aria-busy", "true");
      expect(grid()).toHaveClass("opacity-70");
      await vi.waitFor(() => expect(deleteItemAction).toHaveBeenCalled());
      await act(async () => finish({ ok: true }));
      await waitFor(() => expect(grid()).toHaveAttribute("aria-busy", "false"));
    });

    it("shows a message when a menu action throws", async () => {
      vi.mocked(deleteItemAction).mockRejectedValueOnce(new Error("network"));
      vi.mocked(addMealAction).mockRejectedValueOnce(new Error("network"));
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(block("Farm visit"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      });
      expect(await screen.findByText("Something went wrong. Try again, or reload the page.")).toBeInTheDocument();
      fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[1]);
      await act(async () => {
        fireEvent.click(screen.getByRole("menuitem", { name: "Breakfast here" }));
      });
      await vi.waitFor(() => expect(addMealAction).toHaveBeenCalled());
      expect(screen.getByText("Something went wrong. Try again, or reload the page.")).toBeInTheDocument();
    });

    describe("below 1024px, where the drawer sits under the grid", () => {
      const stubWidth = (wide: boolean) =>
        vi.spyOn(window, "matchMedia").mockImplementation(
          (q: string) =>
            ({ matches: q.includes("min-width: 1024px") ? wide : false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
        );
      const openStart = () => {
        fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[0]);
        fireEvent.click(screen.getByRole("menuitem", { name: "Start here (pick up)…" }));
      };
      // jsdom has no matchMedia: a placeholder lets spyOn stub it, and it goes again after each
      // test, so later tests don't find a matchMedia that answers null.
      const hadMatchMedia = typeof window.matchMedia === "function";
      beforeEach(() => {
        if (!window.matchMedia) window.matchMedia = (() => null) as never;
      });
      afterEach(() => {
        vi.restoreAllMocks();
        if (!hadMatchMedia) delete (window as { matchMedia?: unknown }).matchMedia;
      });

      it("scrolls the drawer into view when the menu opens a view in it", () => {
        stubWidth(false);
        const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
        render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
        openStart();
        expect(scroll).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
        expect(scroll.mock.contexts[0]).toBe(document.querySelector("aside"));
      });

      it("on a phone opens the view in a drawer over the calendar, without scrolling to the side drawer", () => {
        if (!window.matchMedia) window.matchMedia = (() => null) as never;
        vi.spyOn(window, "matchMedia").mockImplementation(
          (q: string) =>
            ({ matches: q.includes("max-width: 639px"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList,
        );
        const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
        render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
        openStart();
        expect(scroll).not.toHaveBeenCalled();
        const sheet = screen.getByRole("heading", { name: /^Start here \(pick up\)/ }).closest("[data-phone-sheet]")!;
        expect(sheet).not.toBeNull();
        // Up from the bottom, full width, as tall as it needs up to 70% (like a tapped visit); from 640px only
        // a wrapper, the panel in the drawer.
        expect(sheet.className).toContain("inset-x-0");
        expect(sheet.className).toContain("bottom-0");
        expect(sheet.className).toContain("max-h-[var(--sheet-max,min(70dvh,");
        // 16px search field, so iOS doesn't zoom in when it takes focus.
        expect(screen.getByRole("textbox", { name: "Hotel" }).className).toMatch(/(^| )text-base( |$)/);
        expect(sheet.className).toContain("sm:contents");
      });

      it("doesn't scroll from 1024px, where the drawer is beside the grid", () => {
        stubWidth(true);
        const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
        render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
        openStart();
        expect(scroll).not.toHaveBeenCalled();
      });
    });

    it("opens the edit panel of a pick-up just added, not another search", async () => {
      const hit = { name: "GRU Airport", placeId: "p-gru", lat: -23.43, lng: -46.47, address: "Guarulhos", rating: null, town: "Guarulhos" };
      vi.mocked(searchPlacesTextAction).mockResolvedValue({ ok: true, value: [hit] } as never);
      vi.mocked(addBlockAction).mockResolvedValue({ ok: true, value: { id: "new-start", title: "Pick up · GRU Airport" } } as never);
      // A wide screen, put back as it was afterwards: other tests read the real (or missing) matchMedia.
      const before = window.matchMedia;
      window.matchMedia = ((q: string) =>
        ({ matches: q.includes("min-width: 1024px"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList) as never;
      const trip = johJohTrip();
      const { rerender } = render(<CalendarPage trip={trip} isStaff bar={bar} />);
      fireEvent.contextMenu(screen.getAllByLabelText(/: add to this day$/)[0]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Start here (pick up)…" }));
      vi.useFakeTimers();
      fireEvent.change(screen.getByRole("textbox", { name: "Hotel" }), { target: { value: "Gru" } });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      vi.useRealTimers();
      await act(async () => {
        fireEvent.click(await screen.findByText("GRU Airport"));
      });
      expect(addBlockAction).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("heading", { name: /^Next destination/ })).toBeNull();
      // The refreshed plan brings the new block; its edit panel opens.
      const added = item({ id: "new-start", kind: "start", day: trip.startDate, startMin: 615, endMin: 645, title: "Pick up · GRU Airport" });
      rerender(<CalendarPage trip={{ ...trip, items: [...trip.items, added] }} isStaff bar={bar} />);
      expect(screen.getByRole("dialog", { name: "Edit Pick up · GRU Airport" })).toBeInTheDocument();
      window.matchMedia = before;
    });

    it("a drive offers Open in Google Maps", () => {
      const open = vi.spyOn(window, "open").mockImplementation(() => null);
      render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
      fireEvent.contextMenu(block("(Imigrantes, Bandeirantes, Anhanguera)"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Open in Google Maps" }));
      expect(open).toHaveBeenCalledWith(expect.stringContaining("https://www.google.com/maps/dir/?api=1&origin="), "_blank", "noopener");
      open.mockRestore();
    });

    it("opens a company visit's popover with note times on the clock the page is given", async () => {
      const t = johJohTrip();
      const coox = t.items.find((i) => i.title === "Cooxupé")!;
      coox.companyId = "c-coox";
      const note = {
        id: "n1", kind: "visit", meeting: null, planItemId: coox.id, companyId: "c-coox", text: "Bought 300 bags", template: null, shareWithHost: false,
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Bought 300 bags" }] }] },
        authorName: "Daniel", mine: false, canEdit: false, canDelete: false, createdAt: "2027-07-07T13:05:00Z",
        updatedAt: "2027-07-07T13:05:00Z", photos: [], recordings: [], cropEstimate: null,
      };
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) =>
          url.startsWith("/api/visit-notes?")
            ? { ok: true, status: 200, json: async () => ({ notes: [note], canWrite: false }) }
            : url.startsWith("/api/company-locations?")
              ? { ok: true, status: 200, json: async () => ({ locations: [] }) }
              : { ok: false, status: 404, json: async () => ({}) },
        ),
      );
      try {
        render(<CalendarPage trip={t} isStaff bar={bar} timeZone="Europe/Amsterdam" />);
        // With a company, Cooxupé is also listed in the supplier panel: click its block in the grid.
        fireEvent.click(screen.getAllByText("Cooxupé").map((el) => el.closest("[data-block]")).find(Boolean) as HTMLElement);
        const popover = screen.getByRole("dialog", { name: "Visit Cooxupé" });
        expect(await within(popover).findByText("7 Jul 2027, 15:05")).toBeInTheDocument();
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("the drive home at the end of the trip can go: a drop-off at the last visit ends the trip there", async () => {
      vi.mocked(addBlockAction).mockResolvedValue({ ok: true, value: { id: "f", title: "Drop off · Exporter" } } as never);
      const trip = johJohTrip();
      const home = item({ day: "2027-07-07", kind: "drive", startMin: 990, endMin: 1290, title: "Depart for Santos", sort: 2, roadNames: ["Rodovia dos Bandeirantes"] });
      render(<CalendarPage trip={{ ...trip, items: [...trip.items, home] }} isStaff bar={bar} />);
      fireEvent.contextMenu(block("(Rodovia dos Bandeirantes)"));
      await act(async () => {
        fireEvent.click(screen.getByRole("menuitem", { name: "Delete (end the trip at Exporter)" }));
      });
      const exporter = trip.items.find((i) => i.title === "Exporter")!;
      await vi.waitFor(() => expect(addBlockAction).toHaveBeenCalledWith(trip.key, "finish", expect.objectContaining({ name: "Exporter", lat: exporter.place!.lat }), { afterItemId: exporter.id }, expect.any(String)));
    });

    it("Drive to the drop-off after a visit puts the drop-off where the drive from it arrives", async () => {
      const hit = { name: "GRU Airport", placeId: "p-gru", lat: -23.43, lng: -46.47, address: "Guarulhos", rating: null, town: "Guarulhos" };
      vi.mocked(searchPlacesTextAction).mockResolvedValue({ ok: true, value: [hit] } as never);
      vi.mocked(addBlockAction).mockResolvedValue({ ok: true, value: { id: "f", title: "Drop off · GRU Airport" } } as never);
      const trip = johJohTrip();
      const exporter = trip.items.find((i) => i.title === "Exporter")!;
      render(<CalendarPage trip={trip} isStaff bar={bar} />);
      fireEvent.contextMenu(block("Exporter"));
      fireEvent.click(screen.getByRole("menuitem", { name: "Drive to the drop-off…" }));
      expect(screen.getByRole("heading", { name: "Drive to the drop-off after Exporter" })).toBeInTheDocument();
      vi.useFakeTimers();
      fireEvent.change(screen.getByRole("textbox", { name: "Hotel" }), { target: { value: "Gru" } });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      vi.useRealTimers();
      await act(async () => {
        fireEvent.click(await screen.findByText("GRU Airport"));
      });
      await vi.waitFor(() => expect(addBlockAction).toHaveBeenCalledWith(trip.key, "finish", expect.objectContaining({ name: "GRU Airport" }), { afterItemId: exporter.id }, expect.any(String)));
    });

    describe("on a touch screen", () => {
      const touch = (x: number, y: number) => ({ touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] });

      it("holding a visit still and letting go opens its menu, not the popover", async () => {
        vi.useFakeTimers();
        try {
          render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
          const el = block("Cooxupé");
          fireEvent.touchStart(el, touch(10, 10));
          act(() => {
            vi.advanceTimersByTime(HOLD_MS);
          });
          fireEvent.touchEnd(el, touch(12, 11));
          await act(async () => {});
          fireEvent.click(el);
          expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Edit…", "Add next destination…", "Drive to the drop-off…", "Delete"]);
          expect(screen.queryByRole("dialog", { name: "Visit Cooxupé" })).toBeNull();
          expect(moveItemAction).not.toHaveBeenCalled();
        } finally {
          vi.useRealTimers();
        }
      });

      it("a held block follows the finger and shows the time it will land on", async () => {
        vi.useFakeTimers();
        try {
          render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
          const el = block("Cooxupé");
          fireEvent.touchStart(el, touch(10, 10));
          act(() => {
            vi.advanceTimersByTime(HOLD_MS);
          });
          fireEvent.touchMove(el, touch(10, 130));
          await act(async () => {});
          expect(el.style.transform).toBe("translate(0px, 120px)");
          expect(el.querySelector("[data-drag-time]")?.textContent).toMatch(/^\d\d:\d\d–\d\d:\d\d$/);
          // Over the supplier sheet, which slides out of the way meanwhile, so the bottom of the screen
          // (where the page scrolls on its own) is calendar.
          expect(Number(el.style.zIndex)).toBe(LIFTED_Z);
          expect(document.querySelector("[data-supplier-sheet]")).toHaveAttribute("data-away");
          fireEvent.touchEnd(el, touch(10, 130));
          await act(async () => {});
          // Moved, so no menu.
          expect(screen.queryByRole("menu")).toBeNull();
          expect(document.querySelector("[data-supplier-sheet]")).not.toHaveAttribute("data-away");
        } finally {
          vi.useRealTimers();
        }
      });

      it("a quick swipe over a block scrolls: it doesn't lift, and no menu opens", async () => {
        vi.useFakeTimers();
        try {
          render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
          const el = block("Cooxupé");
          fireEvent.touchStart(el, touch(10, 10));
          act(() => {
            vi.advanceTimersByTime(100);
          });
          fireEvent.touchMove(el, touch(10, 60));
          act(() => {
            vi.advanceTimersByTime(HOLD_MS);
          });
          fireEvent.touchMove(el, touch(10, 120));
          await act(async () => {});
          expect(el.style.transform).toBe("");
          expect(el.querySelector("[data-drag-time]")).toBeNull();
          fireEvent.touchEnd(el, touch(10, 120));
          await act(async () => {});
          expect(screen.queryByRole("menu")).toBeNull();
        } finally {
          vi.useRealTimers();
        }
      });

      it("Android's own long-press menu event is ignored while a finger is on a visit", () => {
        render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
        const el = block("Cooxupé");
        fireEvent.touchStart(el, touch(10, 10));
        fireEvent.contextMenu(el);
        expect(screen.queryByRole("menu")).toBeNull();
        fireEvent.touchEnd(el, touch(10, 10));
        // A mouse's right-click still opens it.
        fireEvent.contextMenu(el);
        expect(screen.getByRole("menu")).toBeInTheDocument();
      });

      it("a drive can't move: a long press opens its menu", () => {
        const Original = window.PointerEvent;
        class TouchPointerEvent extends MouseEvent {
          pointerType: string;
          pointerId: number;
          constructor(type: string, init: PointerEventInit = {}) {
            super(type, init);
            this.pointerType = init.pointerType ?? "";
            this.pointerId = init.pointerId ?? 1;
          }
        }
        window.PointerEvent = TouchPointerEvent as unknown as typeof PointerEvent;
        vi.useFakeTimers();
        try {
          render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
          const el = block("(Imigrantes, Bandeirantes, Anhanguera)");
          fireEvent.pointerDown(el, { pointerType: "touch", clientX: 10, clientY: 10 });
          act(() => {
            vi.advanceTimersByTime(500);
          });
          fireEvent.pointerUp(el, { pointerType: "touch", clientX: 10, clientY: 10 });
          expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toContain("Open in Google Maps");
        } finally {
          vi.useRealTimers();
          window.PointerEvent = Original;
        }
      });
    });
  });

  describe("weather", () => {
    const w = { condition: "Light rain", kind: "rain" as const, highC: 27, lowC: 18, rainPercent: 60 };
    const credit = "Source: Includes weather data from Google.";

    it("shows a day's forecast in its heading, and nothing on days without one", () => {
      const trip = johJohTrip();
      render(<CalendarPage trip={trip} isStaff={false} bar={bar} weather={{ [trip.startDate]: w }} />);
      expect(screen.getAllByText("27° / 18°")).toHaveLength(1);
      expect(screen.getAllByText("· 60% rain")).toHaveLength(1);
      expect(screen.getAllByText(/°/)).toHaveLength(1);
    });

    it("puts the forecast after the town on one line that hides, never cuts, what doesn't fit", () => {
      const trip = johJohTrip();
      render(<CalendarPage trip={trip} isStaff={false} bar={bar} weather={{ [trip.startDate]: w }} />);
      // Hover spells it all out, even when the column is too narrow to show the forecast.
      const line = screen.getByTitle("Guaxupé · Light rain · 27° / 18° · 60% rain");
      expect(line).toHaveAttribute("data-day-line");
      expect(line).toHaveTextContent(/^Guaxupé.*27° \/ 18°.*· 60% rain$/);
      // One line high: whatever wraps (rain first, then the forecast) is clipped whole.
      expect(line.className).toMatch(/flex-wrap/);
      expect(line.className).toMatch(/overflow-hidden/);
      expect(line.className).toMatch(/h-\[1lh\]/);
      expect(within(line).getByText("Guaxupé").className).toMatch(/truncate/);
      expect(within(line).getByText("27° / 18°").closest("span.flex-none")).not.toBeNull();
      expect(within(line).getByText("· 60% rain").className).toMatch(/flex-none/);
    });

    it("titles a day without weather with just its town", () => {
      const trip = johJohTrip();
      render(<CalendarPage trip={trip} isStaff={false} bar={bar} weather={{}} />);
      expect(screen.getByTitle("Guaxupé")).toHaveAttribute("data-day-line");
    });

    it("credits Google when there is any weather, and not otherwise", () => {
      const trip = johJohTrip();
      const { unmount } = render(<CalendarPage trip={trip} isStaff={false} bar={bar} weather={{ [trip.startDate]: w }} />);
      expect(within(screen.getByRole("list", { name: "Legend" })).getByText(credit)).toBeInTheDocument();
      unmount();
      render(<CalendarPage trip={trip} isStaff={false} bar={bar} weather={{}} />);
      expect(screen.queryByText(credit)).toBeNull();
    });
  });
});
