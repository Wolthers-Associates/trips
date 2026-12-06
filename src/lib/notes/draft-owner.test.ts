import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { draftOwnerOf } from "./draft-owner";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("draftOwnerOf", () => {
  it("is a short, opaque id: 16 hex characters of a SHA-256 of who is reading", () => {
    expect(draftOwnerOf({ kind: "staff", profileId: "u1", name: "Daniel" })).toBe(sha("staff:u1").slice(0, 16));
    const client = draftOwnerOf({ kind: "client", email: "ann@x.com", name: "Ann", tripIds: ["t1"], companyIds: [] });
    expect(client).toBe(sha("client:ann@x.com").slice(0, 16));
    expect(client).toMatch(/^[0-9a-f]{16}$/);
    expect(client).not.toContain("ann");
  });

  it("differs from one person to the next, and stays the same for one person", () => {
    const ann = { kind: "client" as const, email: "ann@x.com", name: "Ann", tripIds: [], companyIds: [] };
    expect(draftOwnerOf(ann)).toBe(draftOwnerOf({ ...ann, name: "Ann B", tripIds: ["t9"] }));
    expect(draftOwnerOf(ann)).not.toBe(draftOwnerOf({ ...ann, email: "bob@x.com" }));
    expect(draftOwnerOf({ kind: "staff", profileId: "u1", name: "D" })).not.toBe(draftOwnerOf({ kind: "staff", profileId: "u2", name: "D" }));
  });
});
