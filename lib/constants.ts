export const AGENCIES = [
  { id: 'azersu',    label: 'Azərsu',                  emoji: '💧' },
  { id: 'azerishig', label: 'Azərişıq',                emoji: '⚡' },
  { id: 'azergaz',   label: 'Azərqaz',                 emoji: '🔥' },
  { id: 'rayon',     label: 'İcra Hakimiyyəti',        emoji: '🏛️' },
] as const;

export type AgencyId = typeof AGENCIES[number]['id'];

// SLA in hours by severity
export const SLA_HOURS: Record<string, number> = {
  high:   4,
  medium: 24,
  low:    72,
};

// How many hours overdue before each escalation tier fires
export const ESCALATION_THRESHOLDS = {
  COORDINATOR: 2,
  DEPT_HEAD:   6,
  EXEC_POWER:  24,
};

// Verification radius in metres
export const VERIFY_RADIUS_M = 50;

// Precipitation threshold (mm) for weather pre-emption
export const RAIN_THRESHOLD_MM = 15;

// Narimanov district centroid
export const NARIMANOV_CENTER: [number, number] = [49.8671, 40.4093]; // [lng, lat]
