-- ============================================================================
-- Complete All-In-One Supabase Setup SQL (Safe to Copy-Paste & Re-Run Anytime)
-- Covers:
--   1. player_profiles (cars, upgrades, settings, levels, short_id, verification)
--   2. Automatic updated_at trigger & auto starter row for new Google/Email users
--   3. online_friends & online_rooms tables with strict per-user RLS
--   4. Safe account-provider lookup RPC (blocks duplicate Google-email sign-ups)
--   5. Safe mark_password_verified RPC (links password + verified badge to Google accounts)
--   6. Supabase Realtime publication setup
-- Passwords & OAuth tokens are hashed and managed exclusively by Supabase Auth.
-- ============================================================================

-- 1) Player profiles table (cloud save for cars, tuning, settings, levels, verification)
create table if not exists public.player_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  short_id text,
  display_name text not null default 'Driver' check (char_length(display_name) <= 40),
  avatar_id text not null default 'driver_m1' check (char_length(avatar_id) <= 40),
  cash bigint not null default 0 check (cash >= 0),
  coins bigint not null default 0 check (coins >= 0),
  garage_state jsonb not null default '{"ownedIds":["honda_civic_type_r_fd2"],"selectedOwnedId":"honda_civic_type_r_fd2","accountStarterSeeded":true,"favoriteIds":[],"favoriteVinylIds":[],"customCars":[],"upgradeOverrides":{}}'::jsonb,
  game_settings jsonb not null default '{}'::jsonb,
  completed_levels jsonb not null default '[]'::jsonb,
  auth_provider text not null default 'email' check (auth_provider in ('google', 'email', 'both')),
  password_verified boolean not null default false,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe migrations for existing installations
alter table public.player_profiles add column if not exists short_id text;
alter table public.player_profiles add column if not exists auth_provider text not null default 'email';
alter table public.player_profiles add column if not exists password_verified boolean not null default false;
alter table public.player_profiles add column if not exists verified_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'player_profiles_auth_provider_check'
      and conrelid = 'public.player_profiles'::regclass
  ) then
    alter table public.player_profiles
      add constraint player_profiles_auth_provider_check
      check (auth_provider in ('google', 'email', 'both'));
  end if;
end;
$$;

create index if not exists idx_player_profiles_short_id
  on public.player_profiles (short_id);

-- 2) Automatic updated_at trigger helper
create or replace function public.handle_row_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_player_profiles_updated_at on public.player_profiles;
create trigger trg_player_profiles_updated_at
  before update on public.player_profiles
  for each row
  execute function public.handle_row_updated_at();

-- 3) Automatic starter profile row when any new Google or Email user signs up
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_short_id text;
  v_name text;
  v_raw_provider text;
  v_has_password boolean;
  v_provider text;
begin
  v_short_id := upper(left(regexp_replace(new.id::text, '[^a-zA-Z0-9]', '', 'g'), 8));
  if v_short_id = '' then
    v_short_id := 'PLAYER';
  end if;

  v_name := left(
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      'Driver'
    ),
    40
  );

  v_raw_provider := lower(coalesce(new.raw_app_meta_data ->> 'provider', 'email'));
  v_has_password := (new.encrypted_password is not null and length(trim(new.encrypted_password)) > 0);

  if v_raw_provider = 'google' and v_has_password then
    v_provider := 'both';
  elsif v_raw_provider = 'google' then
    v_provider := 'google';
  else
    v_provider := 'email';
  end if;

  insert into public.player_profiles (
    id,
    email,
    short_id,
    display_name,
    avatar_id,
    cash,
    coins,
    garage_state,
    game_settings,
    completed_levels,
    auth_provider,
    password_verified,
    verified_at
  )
  values (
    new.id,
    lower(new.email),
    v_short_id,
    v_name,
    'driver_m1',
    0,
    0,
    '{"ownedIds":["honda_civic_type_r_fd2"],"selectedOwnedId":"honda_civic_type_r_fd2","accountStarterSeeded":true,"favoriteIds":[],"favoriteVinylIds":[],"customCars":[],"upgradeOverrides":{}}'::jsonb,
    '{}'::jsonb,
    '[]'::jsonb,
    v_provider,
    v_has_password,
    case when v_has_password then now() else null end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_auth_user();

-- Safe backfill for any existing auth.users rows (never overwrites existing garage_state)
insert into public.player_profiles (
  id,
  email,
  short_id,
  display_name,
  auth_provider,
  password_verified,
  verified_at
)
select
  u.id,
  lower(u.email),
  upper(left(regexp_replace(u.id::text, '[^a-zA-Z0-9]', '', 'g'), 8)),
  left(
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      'Driver'
    ),
    40
  ),
  case
    when exists (
      select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google'
    ) and coalesce(length(trim(u.encrypted_password)), 0) > 0 then 'both'
    when exists (
      select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google'
    ) then 'google'
    else 'email'
  end,
  (coalesce(length(trim(u.encrypted_password)), 0) > 0),
  case when coalesce(length(trim(u.encrypted_password)), 0) > 0 then now() else null end
from auth.users u
on conflict (id) do nothing;

-- Keep short_id / auth_provider / password_verified populated on older rows without touching cars
update public.player_profiles p
set
  short_id = coalesce(
    nullif(p.short_id, ''),
    upper(left(regexp_replace(p.id::text, '[^a-zA-Z0-9]', '', 'g'), 8))
  ),
  auth_provider = case
    when exists (
      select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google'
    ) and coalesce(length(trim(u.encrypted_password)), 0) > 0 then 'both'
    when exists (
      select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google'
    ) then 'google'
    else 'email'
  end,
  password_verified = case
    when p.password_verified then true
    else (coalesce(length(trim(u.encrypted_password)), 0) > 0)
  end,
  verified_at = case
    when p.verified_at is not null then p.verified_at
    when coalesce(length(trim(u.encrypted_password)), 0) > 0 then now()
    else null
  end
from auth.users u
where u.id = p.id;

-- 4) Online Friends table (per-player saved friend IDs)
create table if not exists public.online_friends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id text not null check (char_length(friend_id) between 2 and 64),
  friend_name text not null default 'Driver' check (char_length(friend_name) <= 40),
  created_at timestamptz not null default now(),
  unique (user_id, friend_id)
);

create index if not exists idx_online_friends_user_id
  on public.online_friends (user_id);

-- 5) Online Rooms registry (country & private friend rooms)
create table if not exists public.online_rooms (
  room_code text primary key check (char_length(room_code) between 2 and 80),
  country_code text not null default 'GLOBAL' check (char_length(country_code) <= 12),
  host_user_id uuid references auth.users (id) on delete set null,
  is_private boolean not null default false,
  player_count integer not null default 1 check (player_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_online_rooms_country_private
  on public.online_rooms (country_code, is_private);

drop trigger if exists trg_online_rooms_updated_at on public.online_rooms;
create trigger trg_online_rooms_updated_at
  before update on public.online_rooms
  for each row
  execute function public.handle_row_updated_at();

-- 6) Row Level Security (strict per-user protection)
alter table public.player_profiles enable row level security;
alter table public.online_friends enable row level security;
alter table public.online_rooms enable row level security;

-- player_profiles policies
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

-- online_friends policies
drop policy if exists "Users can read own online friends" on public.online_friends;
create policy "Users can read own online friends"
  on public.online_friends
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own online friends" on public.online_friends;
create policy "Users can insert own online friends"
  on public.online_friends
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own online friends" on public.online_friends;
create policy "Users can update own online friends"
  on public.online_friends
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own online friends" on public.online_friends;
create policy "Users can delete own online friends"
  on public.online_friends
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- online_rooms policies
drop policy if exists "Anyone can read public online rooms" on public.online_rooms;
create policy "Anyone can read public online rooms"
  on public.online_rooms
  for select
  to anon, authenticated
  using (not is_private or auth.uid() = host_user_id);

drop policy if exists "Authenticated users can create own rooms" on public.online_rooms;
create policy "Authenticated users can create own rooms"
  on public.online_rooms
  for insert
  to authenticated
  with check (auth.uid() = host_user_id);

drop policy if exists "Hosts can update own rooms" on public.online_rooms;
create policy "Hosts can update own rooms"
  on public.online_rooms
  for update
  to authenticated
  using (auth.uid() = host_user_id)
  with check (auth.uid() = host_user_id);

drop policy if exists "Hosts can delete own rooms" on public.online_rooms;
create policy "Hosts can delete own rooms"
  on public.online_rooms
  for delete
  to authenticated
  using (auth.uid() = host_user_id);

-- 7) Safe RPC: check_account_provider(lookup_email)
-- Returns ONLY 'none' | 'google' | 'email' | 'both'.
-- Never exposes passwords, user IDs, names, or profile records.
create or replace function public.check_account_provider(lookup_email text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_user_id uuid;
  v_has_google boolean := false;
  v_has_password boolean := false;
begin
  v_email := lower(trim(coalesce(lookup_email, '')));
  if v_email = '' or position('@' in v_email) = 0 then
    return 'none';
  end if;

  select u.id, (u.encrypted_password is not null and length(trim(u.encrypted_password)) > 0)
    into v_user_id, v_has_password
  from auth.users u
  where lower(u.email) = v_email
  limit 1;

  if v_user_id is null then
    return 'none';
  end if;

  select exists (
    select 1
    from auth.identities i
    where i.user_id = v_user_id
      and lower(i.provider) = 'google'
  )
    into v_has_google;

  if v_has_google and v_has_password then
    return 'both';
  elsif v_has_google then
    return 'google';
  else
    return 'email';
  end if;
end;
$$;

revoke all on function public.check_account_provider(text) from public;
grant execute on function public.check_account_provider(text) to anon, authenticated;

-- 8) Safe RPC: mark_password_verified()
-- Verifies that the signed-in user actually has a hashed password stored in auth.users
-- before marking their profile as verified and enabling dual Google + Email login.
create or replace function public.mark_password_verified()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid;
  v_has_password boolean := false;
  v_has_google boolean := false;
  v_provider text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select (u.encrypted_password is not null and length(trim(u.encrypted_password)) > 0)
    into v_has_password
  from auth.users u
  where u.id = v_uid;

  if not coalesce(v_has_password, false) then
    raise exception 'Please set a password first before verifying your account.';
  end if;

  select exists (
    select 1
    from auth.identities i
    where i.user_id = v_uid
      and lower(i.provider) = 'google'
  )
    into v_has_google;

  v_provider := case when v_has_google then 'both' else 'email' end;

  update public.player_profiles
  set
    password_verified = true,
    verified_at = coalesce(verified_at, now()),
    auth_provider = v_provider,
    updated_at = now()
  where id = v_uid;

  if not found then
    insert into public.player_profiles (
      id,
      email,
      short_id,
      auth_provider,
      password_verified,
      verified_at
    )
    select
      u.id,
      lower(u.email),
      upper(left(regexp_replace(u.id::text, '[^a-zA-Z0-9]', '', 'g'), 8)),
      v_provider,
      true,
      now()
    from auth.users u
    where u.id = v_uid
    on conflict (id) do update
      set
        password_verified = true,
        verified_at = coalesce(public.player_profiles.verified_at, now()),
        auth_provider = v_provider,
        updated_at = now();
  end if;

  return jsonb_build_object(
    'password_verified', true,
    'auth_provider', v_provider
  );
end;
$$;

revoke all on function public.mark_password_verified() from public, anon;
grant execute on function public.mark_password_verified() to authenticated;

-- 8b) Safe RPCs: lookup_player_by_query & get_players_by_short_ids
-- Exposes ONLY short_id, display_name, and avatar_id (never email, UUID, or account settings).
create or replace function public.lookup_player_by_query(query_text text)
returns table(short_id text, display_name text, avatar_id text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw text;
  v_clean_id text;
begin
  v_raw := trim(coalesce(query_text, ''));
  if char_length(v_raw) < 2 then
    return;
  end if;
  v_clean_id := upper(regexp_replace(regexp_replace(v_raw, '^id[:\s]*', '', 'i'), '[^A-Z0-9]', '', 'g'));

  return query
  select p.short_id, p.display_name, p.avatar_id
  from public.player_profiles p
  where p.short_id is not null
    and (
      (char_length(v_clean_id) >= 4 and upper(p.short_id) = v_clean_id)
      or lower(p.display_name) = lower(v_raw)
      or lower(p.display_name) like lower(v_raw) || '%'
    )
  order by
    case
      when char_length(v_clean_id) >= 4 and upper(p.short_id) = v_clean_id then 0
      when lower(p.display_name) = lower(v_raw) then 1
      else 2
    end,
    p.updated_at desc
  limit 5;
end;
$$;

revoke all on function public.lookup_player_by_query(text) from public;
grant execute on function public.lookup_player_by_query(text) to anon, authenticated;

create or replace function public.get_players_by_short_ids(short_ids text[])
returns table(short_id text, display_name text, avatar_id text)
language sql
security definer
set search_path = public
as $$
  select p.short_id, p.display_name, p.avatar_id
  from public.player_profiles p
  where p.short_id = any(short_ids);
$$;

revoke all on function public.get_players_by_short_ids(text[]) from public;
grant execute on function public.get_players_by_short_ids(text[]) to anon, authenticated;

-- 9) Supabase Realtime publication (safe if already added)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'player_profiles'
    ) then
      alter publication supabase_realtime add table public.player_profiles;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'online_rooms'
    ) then
      alter publication supabase_realtime add table public.online_rooms;
    end if;
  end if;
end;
$$;
