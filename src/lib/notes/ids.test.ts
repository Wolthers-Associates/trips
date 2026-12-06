import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { newNoteId, UUID_RE } from "./ids";

afterEach(() => vi.unstubAllGlobals());

describe("newNoteId", () => {
  it("uses crypto.randomUUID when the page has it", () => {
    const randomUUID = vi.fn(() => "0b6c1f0e-8d1a-4c7e-9f3a-2d5b8e9c1a47");
    vi.stubGlobal("crypto", { randomUUID, getRandomValues: vi.fn() });
    expect(newNoteId()).toBe("0b6c1f0e-8d1a-4c7e-9f3a-2d5b8e9c1a47");
    expect(randomUUID).toHaveBeenCalledTimes(1);
  });

  it("builds a v4 UUID from getRandomValues where randomUUID is missing (a plain-http page)", () => {
    vi.stubGlobal("crypto", { getRandomValues: <T extends ArrayBufferView>(a: T) => webcrypto.getRandomValues(a as unknown as Uint8Array) as unknown as T });
    const ids = Array.from({ length: 50 }, () => newNoteId());
    for (const id of ids) {
      expect(id).toMatch(UUID_RE);
      // Version 4, RFC 4122 variant.
      expect(id[14]).toBe("4");
      expect("89ab").toContain(id[19]);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sets the version and variant bits whatever the random bytes are", () => {
    vi.stubGlobal("crypto", { getRandomValues: <T extends ArrayBufferView>(a: T) => ((a as unknown as Uint8Array).fill(0xff), a) });
    expect(newNoteId()).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    vi.stubGlobal("crypto", { getRandomValues: <T extends ArrayBufferView>(a: T) => ((a as unknown as Uint8Array).fill(0), a) });
    expect(newNoteId()).toBe("00000000-0000-4000-8000-000000000000");
  });
});
