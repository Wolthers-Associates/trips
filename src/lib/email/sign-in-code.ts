import { Resend } from "resend";

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function renderSignInCodeEmail(code: string): { subject: string; html: string; text: string } {
  const sentence = "It works once and expires soon. If you didn't ask for it, you can ignore this email.";
  const safe = escapeHtml(code);
  return {
    subject: `Your Wolthers Trips code: ${code}`,
    html:
      `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1c1c1c;max-width:480px">` +
      `<p style="font-size:15px;line-height:1.5">Your sign-in code is:</p>` +
      `<p style="font-size:34px;font-weight:700;letter-spacing:6px;margin:8px 0 16px">${safe}</p>` +
      `<p style="font-size:14px;line-height:1.5;color:#555">${escapeHtml(sentence)}</p></div>`,
    text: `Your sign-in code is ${code}. ${sentence}`,
  };
}

export async function sendSignInCodeEmail(to: string, code: string): Promise<void> {
  const { subject, html, text } = renderSignInCodeEmail(code);
  const { error } = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: process.env.EMAIL_FROM ?? "Wolthers Trips <trips@wolthers.com>",
    to,
    subject,
    html,
    text,
  });
  if (error) throw new Error(`Email not sent: ${error.message}`);
}
