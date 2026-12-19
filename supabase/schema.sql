-- Run once in your Supabase Dashboard -> SQL Editor.
-- Stores each player's selected character, garage cars, upgrades, settings, and progress.
-- Passwords and emails are stored and hashed securely by Supabase Auth (auth.users).

create table if not exists public.player_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text not null default 'Driver' check (char_length(display_name) <= 40),
  avatar_id text not null default 'driver_m1' check (char_length(avatar_id) <= 40),
  cash bigint not null default 0 check (cash >= 0),
  coins bigint not null default 0 check (coins >= 0),
  garage_state jsonb not null default '{}'::jsonb,
  game_settings jsonb not null default '{}'::jsonb,
  completed_levels jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.player_profiles enable row level security;

drop policy if exists "Users can read own player profile" on public.player_profiles;
create policy "Users can read own player profile"
  on public.player_profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can insert own player profile" on public.player_profiles;
create policy "Users can insert own player profile"
  on public.player_profiles
  for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update own player profile" on public.player_profiles;
create policy "Users can update own player profile"
  on public.player_profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can delete own player profile" on public.player_profiles;
create policy "Users can delete own player profile"
  on public.player_profiles
  for delete
  to authenticated
  using (auth.uid() = id);
