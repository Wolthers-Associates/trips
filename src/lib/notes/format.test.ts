import { describe, expect, it } from "vitest";
import { closeRefusedPrompt, deletePrompt, formatNoteTime } from "./format";

describe("formatNoteTime", () => {
  it("prints the trip's clock", () => {
    expect(formatNoteTime("2027-07-08T09:30:00Z", "America/Sao_Paulo")).toBe("8 Jul 2027, 06:30");
    expect(formatNoteTime("2027-07-07T13:05:00Z", "Europe/Amsterdam")).toBe("7 Jul 2027, 15:05");
  });

  it("falls back to São Paulo for a zone it doesn't know, and says nothing for a bad date", () => {
    expect(formatNoteTime("2027-07-08T09:30:00Z", "Not/AZone")).toBe("8 Jul 2027, 06:30");
    expect(formatNoteTime("not a date", "America/Sao_Paulo")).toBe("");
  });
});

describe("deletePrompt", () => {
  it("names what goes with the note", () => {
    expect(deletePrompt(false, false)).toBe("Delete this note?");
    expect(deletePrompt(true, false)).toBe("Delete this note and its photos?");
    expect(deletePrompt(false, true)).toBe("Delete this note and its recordings?");
    expect(deletePrompt(true, true)).toBe("Delete this note, its photos and recordings?");
  });
});

describe("closeRefusedPrompt", () => {
  it("gives the refusal's own reason, and says the note stays on this device", () => {
    expect(closeRefusedPrompt("Sign in to write notes.")).toBe("Sign in to write notes. Your note is kept on this device. Close it anyway?");
  });
});
