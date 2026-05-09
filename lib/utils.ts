/** Haversine distance in metres between two GPS coordinates. */
export function getDistanceMeters(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const R = 6371e3;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Returns a UTC ISO string offset by `hours` from now. */
export function hoursFromNow(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

/** Formats an ISO date string as HH:MM in Baku time. */
export function bakuTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('az-AZ', {
    hour: '2-digit', minute: '2-digit',
    timeZone: 'Asia/Baku',
  });
}
