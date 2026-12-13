export const dynamic = 'force-dynamic';
// Android App Link: enabled once ANDROID_PACKAGE and ANDROID_SHA256 (signing fingerprints, comma-separated) are set.
export function GET() {
  const pkg = process.env.ANDROID_PACKAGE, sha = (process.env.ANDROID_SHA256 ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (!pkg || !sha.length) return new Response('Not configured', { status: 404 });
  return Response.json([{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: sha } }]);
}
