import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { CODE_COOLDOWN_MS, takeCodeSlot } from "./code-cooldown";

describe("takeCodeSlot", () => {
  it("a second request within 30s gets no slot", () => {
    expect(takeCodeSlot("one@x.com", 1000)).toBe(true);
    expect(takeCodeSlot("one@x.com", 1000 + CODE_COOLDOWN_MS - 1)).toBe(false);
  });
  it("the same email in another case or with spaces shares the slot", () => {
    expect(takeCodeSlot("two@x.com", 1000)).toBe(true);
    expect(takeCodeSlot("  Two@X.com ", 2000)).toBe(false);
  });
  it("after 30s a new slot is given", () => {
    expect(takeCodeSlot("three@x.com", 1000)).toBe(true);
    expect(takeCodeSlot("three@x.com", 1000 + CODE_COOLDOWN_MS)).toBe(true);
  });
  it("different emails don't block each other", () => {
    expect(takeCodeSlot("four@x.com", 1000)).toBe(true);
    expect(takeCodeSlot("five@x.com", 1000)).toBe(true);
  });
});
