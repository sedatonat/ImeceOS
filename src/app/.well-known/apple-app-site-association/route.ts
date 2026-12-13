export const dynamic = 'force-dynamic';
// iOS Universal Link: uygulama yayınlanınca IOS_APP_IDS (örn. "TEAMID.com.firma.sops008xa") tanımlanır;
// o andan itibaren /q/* adresleri uygulama yüklü telefonda uygulamada açılır. Basılı QR etiketleri değişmez.
export function GET() {
  const ids = (process.env.IOS_APP_IDS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!ids.length) return new Response('Not configured', { status: 404 });
  return Response.json({ applinks: { details: [{ appIDs: ids, components: [{ '/': '/q/*' }, { '/': '/app/site/ncr/*' }] }] } });
}
