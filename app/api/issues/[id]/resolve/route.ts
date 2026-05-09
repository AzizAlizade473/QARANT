import { NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase-server';

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const { token, photo_url } = await req.json();
  if (!token) {
    return NextResponse.json({ error: 'token required' }, { status: 400 });
  }

  const supabase = getServiceClient();

  // Validate the one-time token
  const { data: agencyToken, error: tokenErr } = await supabase
    .from('agency_tokens')
    .select('*')
    .eq('token', token)
    .eq('issue_id', params.id)
    .eq('used', false)
    .gt('expires_at', new Date().toISOString())
    .single();

  if (tokenErr || !agencyToken) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 403 });
  }

  // Mark issue as pending verification (not closed — inspector must verify)
  const { error: updateErr } = await supabase
    .from('issues')
    .update({
      status:      'PENDING_VERIFICATION',
      resolved_at: new Date().toISOString(),
      photo_url:   photo_url ?? undefined, // agency can attach their own resolution photo
    })
    .eq('id', params.id);

  if (updateErr) {
    return NextResponse.json({ error: 'Update failed' }, { status: 500 });
  }

  // Burn the token
  await supabase
    .from('agency_tokens')
    .update({ used: true })
    .eq('token', token);

  return NextResponse.json({ ok: true, message: 'Marked as resolved. Awaiting field verification.' });
}
