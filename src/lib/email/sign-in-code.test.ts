import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: h.send };
  },
}));

import { renderSignInCodeEmail, sendSignInCodeEmail } from "./sign-in-code";

describe("sign-in code email", () => {
  it("puts the code in the subject and both bodies", () => {
    const { subject, html, text } = renderSignInCodeEmail("123456");
    expect(subject).toBe("Your Wolthers Trips code: 123456");
    expect(html).toContain("123456");
    expect(text).toContain("Your sign-in code is 123456.");
  });

  it("escapes the code in the HTML", () => {
    expect(renderSignInCodeEmail("<b>1").html).not.toContain("<b>1");
  });

  it("sends through Resend and throws on error", async () => {
    h.send.mockResolvedValueOnce({ data: { id: "e" }, error: null });
    await sendSignInCodeEmail("a@b.com", "123456");
    expect(h.send.mock.calls[0][0]).toMatchObject({ to: "a@b.com", subject: "Your Wolthers Trips code: 123456" });
    h.send.mockResolvedValueOnce({ data: null, error: { message: "nope" } });
    await expect(sendSignInCodeEmail("a@b.com", "1")).rejects.toThrow("nope");
  });
});
