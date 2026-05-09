import { NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase-server';
import { RAIN_THRESHOLD_MM } from '@/lib/constants';

export async function GET(req: Request) {
  // Vercel sends the CRON_SECRET in Authorization header
  if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceClient();

  // Fetch tomorrow's precipitation for Narimanov (lat 40.4093, lng 49.8671)
  const weatherRes = await fetch(
    'https://api.open-meteo.com/v1/forecast' +
    '?latitude=40.4093&longitude=49.8671' +
    '&daily=precipitation_sum' +
    '&timezone=Asia%2FBaku' +
    '&forecast_days=2'
  );
  const weatherData = await weatherRes.json();

  // Index 0 = today, index 1 = tomorrow
  const tomorrowPrecip: number = weatherData?.daily?.precipitation_sum?.[1] ?? 0;

  if (tomorrowPrecip <= RAIN_THRESHOLD_MM) {
    return NextResponse.json({ triggered: false, precipitation_mm: tomorrowPrecip });
  }

  // Fetch historically flood-prone locations from DB
  let { data: floodZones } = await supabase
    .from('flood_zones')
    .select('lat, lng, label');

  // Fallback: if table is somehow empty, use hardcoded Narimanov flood spots
  if (!floodZones || floodZones.length === 0) {
    floodZones = [
      { lat: 40.4031, lng: 49.8612, label: 'Hüseyn Cavid pr. 49-51' },
      { lat: 40.4098, lng: 49.8654, label: 'Atatürk pr. tuneli girişi' },
      { lat: 40.3981, lng: 49.8701, label: 'Əhməd Cavad küç. kəsişməsi' },
      { lat: 40.4153, lng: 49.8669, label: 'Gənclik metro yaxınlığı' },
      { lat: 40.4072, lng: 49.8583, label: 'Nəriman Nərimanov küç. 12' },
    ];
  }

  // Find tomorrow's inspection routes to inject checkpoints into
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];

  const { data: routes } = await supabase
    .from('inspection_routes')
    .select('id, zone')
    .eq('date', tomorrowStr);

  let checkpointsAdded = 0;

  for (const zone of floodZones) {
    // Create a preemptive issue record tagged as WEATHER_CRON
    const { data: issue } = await supabase
      .from('issues')
      .insert({
        source:      'WEATHER_CRON',
        category:    'preventive_flood_inspection',
        agency_id:   'azersu',
        description: `Profilaktik yoxlama: Sabah ${tomorrowPrecip}mm yağış gözlənilir. Sel-risk zonası: ${zone.label}`,
        lat:         zone.lat,
        lng:         zone.lng,
        status:      'ASSIGNED',
        severity:    'medium',
        sla_deadline: tomorrowStr + 'T14:00:00+04:00', // due by 2pm tomorrow
      })
      .select()
      .single();

    if (!issue) continue;

    // Attach to the first available tomorrow route (or all routes if multiple zones)
    if (routes?.length) {
      const targetRoute = routes[checkpointsAdded % routes.length];
      await supabase.from('route_checkpoints').insert({
        route_id:        targetRoute.id,
        issue_id:        issue.id,
        lat:             zone.lat,
        lng:             zone.lng,
        label:           `🌧️ Sel-risk yoxlaması: ${zone.label}`,
        checkpoint_type: 'WEATHER',
      });
    }

    checkpointsAdded++;
  }

  return NextResponse.json({
    triggered:          true,
    precipitation_mm:   tomorrowPrecip,
    checkpoints_added:  checkpointsAdded,
    date:               tomorrowStr,
  });
}
