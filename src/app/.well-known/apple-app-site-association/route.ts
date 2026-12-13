export const dynamic = 'force-dynamic';
// iOS Universal Link: once the app is published, set IOS_APP_IDS (e.g. "TEAMID.com.company.sops008xa");
// from then on /q/* addresses open in the app on phones that have it installed. Printed QR labels do not change.
export function GET() {
  const ids = (process.env.IOS_APP_IDS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!ids.length) return new Response('Not configured', { status: 404 });
  return Response.json({ applinks: { details: [{ appIDs: ids, components: [{ '/': '/q/*' }, { '/': '/app/site/ncr/*' }] }] } });
}
