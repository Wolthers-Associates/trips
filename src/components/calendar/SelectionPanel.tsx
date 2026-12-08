"use client";

import { SheetHandle, useKeyboardInset, useSheetDrag } from "./PhoneSheet";
import { useOpenAtPointer } from "./useOpenAtPointer";

// The panel a clicked visit or block opens in. On a phone: a drawer up from the bottom, as tall as it needs up
// to 70% of the screen, over the dimmed calendar, with a handle to pull it up to the full height or down and
// away (useSheetDrag); a tap on the
// calendar above closes it too. It rides above the keyboard when that's up. From `sm` up: a panel beside the
// click that opened it (useOpenAtPointer), else in the bottom-right corner, the calendar still usable beside it. `actions` (Save and the like) sit under the part that
// scrolls, so they never need a scroll to reach, however long the panel gets.
export default function SelectionPanel({
  label,
  onClose,
  actions,
  children,
}: {
  label: string;
  onClose: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const keyboard = useKeyboardInset();
  const drag = useSheetDrag({ onClose });
  const atPointer = useOpenAtPointer(drag.ref);

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-40 bg-black/40 sm:hidden" />
      <div
        ref={drag.ref}
        role="dialog"
        aria-label={label}
        data-sheet-size={drag.size}
        style={{ "--kb": `${keyboard}px`, ...drag.drawer, ...atPointer } as React.CSSProperties}
        className="fixed inset-x-0 bottom-(--kb) z-40 flex max-h-[var(--sheet-max,min(70dvh,calc(100dvh_-_var(--kb)_-_0.75rem)))] flex-col max-sm:h-(--sheet-h) rounded-t-2xl border border-b-0 border-cal-border bg-cal-card text-base shadow-xl sm:left-auto sm:right-4 sm:bottom-4 sm:max-h-[calc(100dvh-5rem)] sm:w-80 sm:rounded-xl sm:border-b sm:text-sm lg:bottom-10"
      >
        <SheetHandle {...drag.handle} />
        <div
          className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:p-4 ${actions ? "pb-3 sm:pb-3" : "pb-[max(2rem,env(safe-area-inset-bottom))]"}`}
        >
          {children}
        </div>
        {actions && (
          <div data-panel-actions="" className="flex-none border-t border-cal-line px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:pb-4">
            {actions}
          </div>
        )}
      </div>
    </>
  );
}
