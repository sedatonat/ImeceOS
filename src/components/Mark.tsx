/**
 * ImeceOS mark (Board 48 · brand): a square derived from a drawing title block — title block bottom right,
 * WPS branch on the left. The mark stays even if the product name changes; colour is currentColor (follows the palette).
 */
export default function Mark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden className={className}>
      <rect x="2.5" y="2.5" width="27" height="27" rx="6" stroke="currentColor" strokeWidth="2" />
      <path d="M17 19.5h10M17 19.5v7.5M22 19.5v7.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 8v11M8 12h5M8 17h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="14.5" cy="12" r="1.6" fill="currentColor" /><circle cx="14.5" cy="17" r="1.6" fill="currentColor" />
    </svg>
  );
}
