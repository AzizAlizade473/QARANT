-- Enable PostGIS for clustering/distance queries
create extension if not exists postgis;

create type issue_status as enum (
  'UNVERIFIED',
  'ASSIGNED',
  'ICRADA',
  'PENDING_VERIFICATION',
  'CLOSED'
);

create type escalation_tier as enum (
  'NONE',
  'COORDINATOR',
  'DEPT_HEAD',
  'EXEC_POWER'
);

-- Agencies table
create table agencies (
  id text primary key,
  name text not null,
  coordinator_chat_id text,
  dept_head_chat_id text
);

insert into agencies (id, name) values
  ('azersu',    'Azərsu'),
  ('azerishig', 'Azərişıq'),
  ('azergaz',   'Azərqaz'),
  ('rayon',     'Rayon İcra Hakimiyyəti');

-- Core issues table
create table issues (
  id                  uuid default gen_random_uuid() primary key,
  source              text not null check (source in ('CITIZEN','INSPECTOR','WEATHER_CRON')),
  reporter_id         text,
  category            text,
  agency_id           text references agencies(id),
  description         text,
  photo_url           text,
  lat                 double precision not null,
  lng                 double precision not null,
  status              issue_status default 'UNVERIFIED',
  sla_deadline        timestamptz,
  escalation          escalation_tier default 'NONE',
  severity            text check (severity in ('high','medium','low')),
  -- Verification fields
  verify_photo_url    text,
  verify_lat          double precision,
  verify_lng          double precision,
  verified_at         timestamptz,
  verified_by         text,
  created_at          timestamptz default now(),
  resolved_at         timestamptz,
  cluster_id          uuid  -- groups nearby citizen reports
);

-- Inspection routes
create table inspection_routes (
  id           uuid default gen_random_uuid() primary key,
  inspector_id text not null,
  date         date not null,
  zone         text not null,
  created_at   timestamptz default now()
);

-- Route checkpoints (planned + anomaly-injected)
create table route_checkpoints (
  id          uuid default gen_random_uuid() primary key,
  route_id    uuid references inspection_routes(id) on delete cascade,
  issue_id    uuid references issues(id),
  lat         double precision not null,
  lng         double precision not null,
  label       text,
  checkpoint_type text default 'PLANNED' check (checkpoint_type in ('PLANNED','ANOMALY','WEATHER','VERIFY')),
  verified    boolean default false,
  created_at  timestamptz default now()
);

-- One-time secure tokens for agency portal access (sent via Telegram link)
create table agency_tokens (
  token       text primary key default gen_random_uuid()::text,
  issue_id    uuid references issues(id) on delete cascade,
  agency_id   text references agencies(id),
  used        boolean default false,
  expires_at  timestamptz default (now() + interval '72 hours'),
  created_at  timestamptz default now()
);

-- Known flood-prone locations in Narimanov (seed data)
-- These seed tomorrow's route when precipitation > 15mm
create table flood_zones (
  id    serial primary key,
  label text not null,
  lat   double precision not null,
  lng   double precision not null
);

insert into flood_zones (label, lat, lng) values
  ('Hüseyn Cavid pr., 49-51 yaxınlığı',   40.4031, 49.8612),
  ('Atatürk pr. tuneli girişi',            40.4098, 49.8654),
  ('Əhməd Cavad küç. kəsişməsi',           40.3981, 49.8701),
  ('Gənclik metro yaxınlığı, alt keçid',   40.4153, 49.8669),
  ('Nəriman Nərimanov küç. 12 nömrəli',    40.4072, 49.8583);

-- Performance indexes
create index on issues(status);
create index on issues(agency_id);
create index on issues(sla_deadline) where status in ('ASSIGNED','ICRADA');
create index on issues(created_at desc);
create index on issues(cluster_id) where cluster_id is not null;
create index on route_checkpoints(route_id);
create index on route_checkpoints(verified) where verified = false;

-- Row Level Security
alter table issues enable row level security;
alter table inspection_routes enable row level security;
alter table route_checkpoints enable row level security;
alter table agency_tokens enable row level security;

-- Service-role bypass (cron jobs use service key)
create policy "service_role_all" on issues for all using (true);
create policy "service_role_all" on inspection_routes for all using (true);
create policy "service_role_all" on route_checkpoints for all using (true);
create policy "service_role_all" on agency_tokens for all using (true);
