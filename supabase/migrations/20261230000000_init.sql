-- Initial schema. Every table holding health data is protected by row level security:
-- a user can only read and write their own rows. No images are stored in the database.

create type meal_type as enum ('colazione', 'spuntino', 'pranzo', 'merenda', 'cena');
create type estimate_source as enum ('vision', 'voice', 'manual');

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  country text,
  terms_version text not null,
  no_numbers_mode boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('health_data', 'save_photos', 'cloud_ai', 'notifications')),
  text_version text not null,
  granted boolean not null,
  recorded_at timestamptz not null default now()
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  objective text not null check (objective in ('lose', 'maintain', 'gain')),
  daily_target_kcal integer not null check (daily_target_kcal between 800 and 6000),
  valid_from date not null default current_date
);

create table public.meal_slots (
  user_id uuid not null references auth.users (id) on delete cascade,
  meal meal_type not null,
  start_minute smallint not null check (start_minute between 0 and 1439),
  end_minute smallint not null check (end_minute between 1 and 1440),
  primary key (user_id, meal)
);

create table public.meals (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  meal meal_type not null,
  eaten_at timestamptz not null,
  time_zone text not null,
  planned_kcal integer check (planned_kcal >= 0),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.dishes (
  id uuid primary key,
  meal_id uuid not null references public.meals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kcal_min integer not null check (kcal_min >= 0),
  kcal_max integer not null check (kcal_max >= kcal_min),
  confidence real check (confidence between 0 and 1),
  source estimate_source not null,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.reconciliations (
  id uuid primary key default gen_random_uuid(),
  dish_id uuid not null references public.dishes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  residual_fraction real not null check (residual_fraction between 0 and 1),
  confidence real check (confidence between 0 and 1),
  confirmed_by_user boolean not null default false,
  created_at timestamptz not null default now()
);

create index meals_user_eaten_at_idx on public.meals (user_id, eaten_at desc);
create index dishes_meal_idx on public.dishes (meal_id);

-- Row level security: owner-only access on every user table.
alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.goals enable row level security;
alter table public.meal_slots enable row level security;
alter table public.meals enable row level security;
alter table public.dishes enable row level security;
alter table public.reconciliations enable row level security;

create policy "owner access" on public.profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner access" on public.consents for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner access" on public.goals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner access" on public.meal_slots for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner access" on public.meals for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner access" on public.dishes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "owner access" on public.reconciliations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
