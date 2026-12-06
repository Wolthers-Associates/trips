// On a phone: a sheet over the whole screen but a strip at the top, over a dimmed calendar; the extra bottom
// padding lets the last button scroll clear of Safari's floating address bar.
const SHEET = "fixed inset-x-0 bottom-0 top-3 z-40 overflow-y-auto rounded-t-2xl border border-cal-border p-4 pb-16 shadow-xl";
const BACKDROP = "fixed inset-0 z-40 bg-black/50 sm:hidden";

// The panel a clicked visit or block opens in: the phone sheet, and from `sm` up a panel in the bottom-right
// corner, the calendar still usable beside it.
export default function SelectionPanel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden className={BACKDROP} />
      <div
        role="dialog"
        aria-label={label}
        className={`${SHEET} bg-cal-card text-sm sm:left-auto sm:right-4 sm:top-auto sm:bottom-4 sm:max-h-[calc(100dvh-5rem)] sm:w-80 sm:rounded-xl sm:pb-4 lg:bottom-10`}
      >
        {children}
      </div>
    </>
  );
}

// The drawer's search and lunch panels (Add a stop, Lunch, Hotel for this night, Change place): on a phone, the same
// sheet, full width with the search box at the top, where the keyboard can't cover it. From `sm` up the wrapper is
// display: contents, and the panel stays in the drawer. The panel drops its own frame on a phone: the sheet is it.
export function PhoneSheet({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden className={BACKDROP} />
      <div data-phone-sheet="" className={`${SHEET} bg-cal-panel sm:contents`}>
        {children}
      </div>
    </>
  );
}
