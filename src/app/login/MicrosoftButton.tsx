type Props = { onClick: () => void; busy?: boolean; loginHint?: string };

/**
 * Microsoft's own sign-in button: 41px tall, square corners, 21x21 four-square mark, Segoe UI Semibold 15px.
 * 11px side padding plus the 1px border puts the squares 13px from the edge, as in Microsoft's artwork.
 * Light: white with a grey border. Dark: #2F2F2F with white text. Colours come from the --t-ms-* tokens.
 */
export function MicrosoftButton({ onClick, busy = false }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="flex h-[41px] w-full cursor-pointer items-center justify-center gap-3 border border-ms-line bg-ms px-[11px] text-[15px] font-semibold text-ms-ink disabled:opacity-60"
      style={{ fontFamily: '"Segoe UI Semibold", "Segoe UI", system-ui, sans-serif', fontWeight: 600 }}
    >
      <svg width="21" height="21" viewBox="0 0 21 21" aria-hidden="true">
        <rect x="1" y="1" width="9" height="9" fill="#F25022" />
        <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
        <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
        <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
      </svg>
      Sign in with Microsoft
    </button>
  );
}
