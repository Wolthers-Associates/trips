import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { UNEXPECTED } from "@/lib/plan-edits/messages";
import { runPlanEdit } from "@/lib/plan-edits/run";
import { resetOutbox } from "@/lib/plan-edits/outbox";

afterEach(() => cleanup());

// Plan edits go straight to the actions (mocked by the tests that save), not over fetch; nothing is left from the last test.
beforeEach(() => {
  if (typeof window !== "undefined") for (const k of Object.keys(window.localStorage)) if (k.startsWith("plan-edit:")) window.localStorage.removeItem(k);
  // A throw is what /api/plan-edits answers with a 500.
  resetOutbox((edit) => runPlanEdit(edit).catch(() => ({ ok: false, error: UNEXPECTED, code: "UNEXPECTED" })));
});

// jsdom has no layout, so no scrollIntoView; tests that care replace it with a spy.
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

// jsdom's Range has no layout either: ProseMirror asks it for rectangles when it scrolls the cursor into view (undo does).
if (typeof Range !== "undefined" && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: function* () {} }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
}
