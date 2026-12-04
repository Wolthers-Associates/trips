"use client";

import { useEffect, useRef } from "react";

// Staff only: a small modal that asks before something is deleted. Cancel has focus first.
export default function ConfirmDialog({
  text,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  text: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={text}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          }
        }}
        className="w-full max-w-sm rounded-xl border border-cal-border bg-cal-card p-4 shadow-xl"
      >
        <p className="text-sm text-cal-ink">{text}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            ref={cancel}
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-cal-border bg-cal-card px-3 py-2 text-sm text-cal-ink [@media(hover:none)]:min-h-11"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-brand px-3 py-2 text-sm text-white [@media(hover:none)]:min-h-11"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
