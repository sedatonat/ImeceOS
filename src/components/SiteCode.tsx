/** A full code as malzemekodu.com writes it: category in colour, the check digit in a box. Without a full code, the material code alone. */
export default function SiteCode({ code, full }: { code: string; full?: string | null }) {
  const m = full?.match(/^(?:([A-Z]{2}\d{2}\.\d{2})-)?(.+)-(\d)$/);
  if (!m) return <span className="code">{code}</span>;
  return (
    <span className="full-code" dir="ltr">
      {m[1] && <><span className="code-category">{m[1]}</span>-</>}{m[2]}
      <span className="check-dash">-</span><span className="check-digit">{m[3]}</span>
    </span>
  );
}
