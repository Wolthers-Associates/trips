// The panel a clicked visit or block opens in. On a phone: a sheet over the whole screen but a strip at the
// top, over a dimmed calendar; the extra bottom padding lets the last button scroll clear of Safari's
// floating address bar. From `sm` up: a panel in the bottom-right corner, the calendar still usable beside it.
export default function SelectionPanel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-40 bg-black/50 sm:hidden" />
      <div
        role="dialog"
        aria-label={label}
        className="fixed inset-x-0 bottom-0 top-3 z-40 overflow-y-auto rounded-t-2xl border border-cal-border bg-cal-card p-4 pb-16 text-sm shadow-xl sm:left-auto sm:right-4 sm:top-auto sm:bottom-4 sm:max-h-[calc(100dvh-5rem)] sm:w-80 sm:rounded-xl sm:pb-4 lg:bottom-10"
      >
        {children}
      </div>
    </>
  );
}
