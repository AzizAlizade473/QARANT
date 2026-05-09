import { NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase-server';
import { sendTelegramMessage } from '@/lib/telegram';

// Cluster radius: citizen reports within 100m of each other get the same cluster_id
const CLUSTER_RADIUS_DEGREES = 0.001; // ~100m

export async function POST(req: Request) {
  // Verify this is actually from Telegram
  const secret = req.headers.get('x-telegram-bot-api-secret-token');
  if (secret !== process.env.TG_WEBHOOK_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const update = await req.json();
  const message = update.message;
  if (!message) return NextResponse.json({ ok: true }); // ignore non-message updates

  const chatId = String(message.chat.id);
  const supabase = getServiceClient();

  // Step 1: extract location if shared
  let lat: number | null = null;
  let lng: number | null = null;

  if (message.location) {
    lat = message.location.latitude;
    lng = message.location.longitude;
  }

  // Step 2: extract photo URL if sent
  let photoUrl: string | null = null;
  if (message.photo?.length) {
    // Telegram sends multiple sizes; take the largest
    const fileId = message.photo[message.photo.length - 1].file_id;
    const fileRes = await fetch(
      `https://api.telegram.org/bot${process.env.TG_BOT_TOKEN}/getFile?file_id=${fileId}`
    );
    const fileData = await fileRes.json();
    if (fileData.ok) {
      photoUrl = `https://api.telegram.org/file/bot${process.env.TG_BOT_TOKEN}/${fileData.result.file_path}`;
    }
  }

  // Step 3: extract text / caption
  const text = message.text || message.caption || '';

  // If user sent /start or no useful content, send instructions
  if (message.text === '/start' || (!text && !photoUrl)) {
    await sendTelegramMessage(
      chatId,
      '👋 <b>QARANT Vətəndaş Portalı</b>\n\n' +
      'Ətrafınızda gördüyünüz problemi bildirmək üçün:\n\n' +
      '1️⃣ Problemin fotoşəklini göndərin\n' +
      '2️⃣ Yerini (Location) paylaşın\n' +
      '3️⃣ Qısa təsvir əlavə edin (isteğe bağlı)\n\n' +
      'Məlumatınız rayonun rəsmi inspektorlarına çatdırılacaq.'
    );
    return NextResponse.json({ ok: true });
  }

  // We need at least a location or a photo to be useful
  if (!lat && !photoUrl) {
    await sendTelegramMessage(
      chatId,
      '📍 Zəhmət olmasa <b>yerini (Location)</b> və ya <b>foto</b> göndərin ki, inspektorlar problemi tapa bilsin.'
    );
    return NextResponse.json({ ok: true });
  }

  // If we have a photo but no location, use Narimanov center as fallback
  // and ask the user to share location next time
  if (!lat) {
    lat = 40.4093;
    lng = 49.8671;
  }

  // Step 4: find or create a cluster for this location
  const { data: nearby } = await supabase
    .from('issues')
    .select('cluster_id, lat, lng')
    .eq('source', 'CITIZEN')
    .eq('status', 'UNVERIFIED')
    .gte('lat', lat - CLUSTER_RADIUS_DEGREES)
    .lte('lat', lat + CLUSTER_RADIUS_DEGREES)
    .gte('lng', (lng ?? 49.8671) - CLUSTER_RADIUS_DEGREES)
    .lte('lng', (lng ?? 49.8671) + CLUSTER_RADIUS_DEGREES)
    .limit(1);

  let clusterId: string | null = nearby?.[0]?.cluster_id ?? null;

  // Step 5: insert the citizen report
  const { data: newIssue, error } = await supabase
    .from('issues')
    .insert({
      source:      'CITIZEN',
      reporter_id: chatId,
      description: text || 'Vətəndaş bildirişi',
      photo_url:   photoUrl,
      lat,
      lng,
      status:      'UNVERIFIED',
      cluster_id:  clusterId,
    })
    .select()
    .single();

  if (error || !newIssue) {
    console.error('Failed to insert citizen issue:', error);
    await sendTelegramMessage(chatId, '❌ Xəta baş verdi. Zəhmət olmasa bir az sonra yenidən cəhd edin.');
    return NextResponse.json({ ok: true });
  }

  // If this report has no cluster yet, its own id becomes the cluster
  if (!clusterId) {
    clusterId = newIssue.id;
    await supabase.from('issues').update({ cluster_id: clusterId }).eq('id', newIssue.id);
  }

  // Step 6: count cluster size — if ≥ 3 reports in cluster, inject a route checkpoint
  const { count } = await supabase
    .from('issues')
    .select('*', { count: 'exact', head: true })
    .eq('cluster_id', clusterId);

  if (count && count >= 3) {
    // Find tomorrow's route for the zone nearest this location
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split('T')[0];

    const { data: route } = await supabase
      .from('inspection_routes')
      .select('id')
      .eq('date', tomorrowStr)
      .limit(1)
      .single();

    if (route) {
      // Check if a checkpoint for this cluster already exists
      const { count: existingCheck } = await supabase
        .from('route_checkpoints')
        .select('*', { count: 'exact', head: true })
        .eq('route_id', route.id)
        .eq('issue_id', newIssue.id);

      if (!existingCheck || existingCheck === 0) {
        await supabase.from('route_checkpoints').insert({
          route_id:        route.id,
          issue_id:        newIssue.id,
          lat,
          lng,
          label:           `Vətəndaş anomaliyası (${count} şikayət)`,
          checkpoint_type: 'ANOMALY',
        });
      }
    }
  }

  await sendTelegramMessage(
    chatId,
    '✅ <b>Bildirişiniz qeydə alındı.</b>\n\n' +
    'Rayonun sahə inspektoru yoxlama zamanı bu məntəqəyə baxacaq.\n' +
    'Nömrəniz: <code>' + newIssue.id.slice(0, 8).toUpperCase() + '</code>'
  );

  return NextResponse.json({ ok: true });
}

// Telegram only sends POSTs; block everything else
export async function GET() {
  return NextResponse.json({ ok: true, info: 'Telegram webhook endpoint' });
}
