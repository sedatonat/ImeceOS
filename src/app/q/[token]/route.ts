import { tx } from '@/lib/tx';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Short address of a QR label: /q/<code>, for a room, a paper copy of a drawing (0142) or a piece from the shop (0163).
 *  If the app is installed, iOS Universal Link / Android App Link opens this address in the app (/.well-known files);
 *  otherwise this page runs: it counts the scan and redirects to the NCR location page. Without a session it returns here after sign-in. */
export async function GET(req: Request, props: { params: Promise<{ token: string }> }) {
 const params = await props.params;
  const origin = new URL(req.url).origin;
  const token = params.token.replace(/[^\w-]/g, '');
  const s = createClient();
  const { data: l } = await s.from('site_locations').select('id, qr_scans').eq('qr_token', token).maybeSingle();
  if (!l && (await s.from('dc_prints').select('id').eq('token', token).maybeSingle()).data) return NextResponse.redirect(`${origin}/app/site/print/${token}`);
  const piece = l ? null : (await s.from('fb_pieces').select('id, project_id').eq('token', token).maybeSingle()).data; // a steel, precast or pipe piece (0163)
  if (piece) return NextResponse.redirect(`${origin}/app/fabrication/pieces?p=${piece.project_id}&id=${piece.id}`);
  if (!l) return NextResponse.redirect(`${origin}/app/site/ncr/scan?hata=${encodeURIComponent(tx('This QR is invalid or has been renewed. Scan the new label or search for the location.'))}`);
  await s.from('site_locations').update({ qr_scans: (l.qr_scans ?? 0) + 1, qr_last_scan_at: new Date().toISOString() }).eq('id', l.id);
  return NextResponse.redirect(`${origin}/app/site/ncr/loc/${token}`);
}
