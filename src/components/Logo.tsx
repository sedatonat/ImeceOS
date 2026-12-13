/** İmece halkası (sekiz kişi): zeminsiz; rengi bulunduğu yerin yazı rengidir (koyu zeminde beyaz, açıkta siyah). */
export default function Logo({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="currentColor" aria-hidden="true" className={className}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <g key={a} transform={`rotate(${a} 50 50)`}><circle cx="50" cy="9" r="8" /><path d="M43 21H57L54 37Q50 41 46 37Z" /></g>
      ))}
    </svg>
  );
}
