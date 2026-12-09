-- Run this once in Supabase: SQL Editor -> New query -> paste -> Run
create table if not exists teams (
  id text primary key, name text not null, purse_lakh int not null,
  auction_slots int not null, overseas_slots int not null, retained jsonb not null
);
create table if not exists players (
  id int primary key, name text not null, country text not null, role text not null,
  set_no int not null, set_code text not null, base_lakh int not null, capped boolean not null
);
create table if not exists player_profiles (
  player_id int primary key references players(id) on delete cascade,
  player_name text not null, country text not null,
  image_url text, image_attribution jsonb, bio text, wikipedia_url text,
  batting jsonb, bowling jsonb,
  cricinfo jsonb,
  stats_source text not null, bio_source text not null,
  source_updated_at timestamptz not null default now()
);
alter table player_profiles add column if not exists cricinfo jsonb;
alter table player_profiles add column if not exists image_attribution jsonb;
create table if not exists rooms (
  code text primary key, status text not null default 'lobby',
  state jsonb not null default '{}'::jsonb,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table if not exists sales (
  id bigserial primary key, room_code text references rooms(code) on delete cascade,
  lot_no int, player_id int, player_name text, team_id text, price_lakh int,
  sold_at timestamptz default now()
);
create index if not exists sales_room_idx on sales(room_code);
-- The Node server uses the service-role key, so lock the tables from anon access:
alter table teams enable row level security;
alter table players enable row level security;
alter table player_profiles enable row level security;
alter table rooms enable row level security;
alter table sales enable row level security;
