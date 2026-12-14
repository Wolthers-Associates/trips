import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { VisitNote } from "@/lib/notes/types";
import NoteRow from "./NoteRow";

const note = (extra: Partial<VisitNote> = {}): VisitNote => ({
  id: "n1",
  kind: "visit",
  meeting: null,
  planItemId: "i1",
  companyId: "c1",
  content: { type: "doc", content: [] },
  text: "Strengths\nGood harvest",
  template: null,
  shareWithHost: false,
  authorName: "Ann",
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
const photo = (id: string) => ({ id, url: null, thumbUrl: null, width: 1, height: 1, transcript: null, status: "done" as const });
const recording = (id: string) => ({ id, takeId: "t", part: 1, url: null, mimeType: "audio/mp4", durationMs: 1000, recordedAt: "2027-07-07T13:05:00Z", transcript: null, status: "done" as const });

describe("NoteRow", () => {
  it("NoteRow shows author, time, first line, counts and the shared tag", () => {
    const onOpen = vi.fn();
    render(
      <NoteRow
        note={note({ text: "\n  \nStrengths\nGood harvest", shareWithHost: true, photos: [photo("p1"), photo("p2"), photo("p3")], recordings: [recording("r1")] })}
        surface="calendar"
        timeZone="America/Sao_Paulo"
        waitingHere={false}
        onOpen={onOpen}
      />,
    );
    // One button, named by who and when.
    const row = screen.getByRole("button", { name: "Note by Ann, 7 Jul 2027, 10:05" });
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(row).toHaveTextContent("Ann");
    expect(row).toHaveTextContent("7 Jul 2027, 10:05");
    // The first line with something on it, and no more.
    expect(row).toHaveTextContent("Strengths");
    expect(row).not.toHaveTextContent("Good harvest");
    expect(row).toHaveTextContent("3 photos · 1 recording");
    expect(row).toHaveTextContent("Shared with host");
    expect(row).not.toHaveTextContent("Waiting to upload");
    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('a note with no text reads "Photos and recordings only"', () => {
    render(<NoteRow note={note({ text: "  ", recordings: [recording("r1"), recording("r2")] })} surface="trip" timeZone="America/Sao_Paulo" waitingHere onOpen={() => {}} />);
    const row = screen.getByRole("button", { name: /^Note by Ann/ });
    expect(row).toHaveTextContent("Photos and recordings only");
    expect(row).toHaveTextContent("2 recordings");
    expect(row).not.toHaveTextContent("photo");
    expect(row).not.toHaveTextContent("Shared with host");
    expect(row).toHaveTextContent("Waiting to upload");
    expect(row.outerHTML).toContain("it-");
    expect(row.outerHTML).not.toContain("cal-");
  });
});

describe("NoteRow: a meeting note", () => {
  const meeting = (extra: Partial<VisitNote> = {}) =>
    note({ kind: "meeting", planItemId: null, companyId: null, meeting: { title: "Car to Varginha", companyId: null, companyName: null }, ...extra });

  it("leads with its title, and says Wolthers only unless everyone on the trip may read it", () => {
    const { rerender } = render(<NoteRow note={meeting()} surface="trip" timeZone="America/Sao_Paulo" waitingHere={false} onOpen={() => {}} />);
    const button = screen.getByRole("button", { name: "Car to Varginha meeting note by Ann, 7 Jul 2027, 10:05" });
    expect(button).toHaveTextContent("Car to Varginha");
    expect(button).toHaveTextContent("Wolthers only");
    expect(button).not.toHaveTextContent("Shared with host");
    rerender(<NoteRow note={meeting({ shareWithHost: true })} surface="trip" timeZone="America/Sao_Paulo" waitingHere={false} onOpen={() => {}} />);
    expect(screen.getByRole("button")).not.toHaveTextContent("Wolthers only");
    expect(screen.getByRole("button")).not.toHaveTextContent("Shared with host");
  });

  it("names the company it was with, and is called Meeting with no title", () => {
    render(
      <NoteRow
        note={meeting({ companyId: "c9", meeting: { title: "  ", companyId: "c9", companyName: "Nordic" } })}
        surface="trip"
        timeZone="America/Sao_Paulo"
        waitingHere={false}
        onOpen={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: /^Meeting note by Ann/ })).toHaveTextContent("Meeting · with Nordic");
  });
});
