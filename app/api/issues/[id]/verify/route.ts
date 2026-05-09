import { NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase-server';
import { getDistanceMeters } from '@/lib/utils';
import { VERIFY_RADIUS_M } from '@/lib/constants';

export async function POST(
  req: Request,
  { params }: { params: { id: string } }
) {
  const { inspector_id, lat, lng, photo_url } = await req.json();

  if (!inspector_id || lat === undefined || lng === undefined || !photo_url) {
    return NextResponse.json(
      { error: 'inspector_id, lat, lng, photo_url are all required' },
      { status: 400 }
    );
  }

  const supabase = getServiceClient();

  const { data: issue, error } = await supabase
    .from('issues')
    .select('lat, lng, status')
    .eq('id', params.id)
    .single();

  if (error || !issue) {
    return NextResponse.json({ error: 'Issue not found' }, { status: 404 });
  }

  if (issue.status !== 'PENDING_VERIFICATION') {
    return NextResponse.json(
      { error: `Issue status is '${issue.status}', expected PENDING_VERIFICATION` },
      { status: 409 }
    );
  }

  // Enforce geo-radius
  const dist = getDistanceMeters(lat, lng, issue.lat, issue.lng);
  if (dist > VERIFY_RADIUS_M) {
    return NextResponse.json(
      { error: `Too far from issue location: ${Math.round(dist)}m (max ${VERIFY_RADIUS_M}m)` },
      { status: 422 }
    );
  }

  // Close the issue
  await supabase
    .from('issues')
    .update({
      status:          'CLOSED',
      verify_photo_url: photo_url,
      verify_lat:       lat,
      verify_lng:       lng,
      verified_at:      new Date().toISOString(),
      verified_by:      inspector_id,
    })
    .eq('id', params.id);

  return NextResponse.json({ ok: true, message: 'Issue closed with field verification.' });
}
