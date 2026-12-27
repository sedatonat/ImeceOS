/** Where to report a security hole (RFC 9116). Drawn again every day, so that its last day never passes. */
export const revalidate = 86400;

export function GET() {
  const until = new Date(Date.now() + 180 * 86_400_000).toISOString();
  return new Response([
    'Contact: https://github.com/sedatonat/ImeceOS/security/advisories/new',
    `Expires: ${until}`,
    'Preferred-Languages: tr, en',
    '',
  ].join('\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
