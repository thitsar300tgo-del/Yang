-- Yan Yan Gaming Shop — Games Hub Spin Wheel & Admin Spin Chances Migration
-- Idempotent migration (safe to re-run).
-- Note: Server endpoints include a safe server-only fallback store so Spin Wheel
-- works immediately even before this SQL migration is applied.

create table if not exists public.user_spin_chances (
  user_id text primary key,
  spin_chance_balance integer not null default 0 check (spin_chance_balance >= 0),
  updated_at timestamptz not null default now()
);

alter table public.user_spin_chances enable row level security;

drop policy if exists "Block anon all user_spin_chances" on public.user_spin_chances;
drop policy if exists "Users read own spin chances" on public.user_spin_chances;

-- No public write/read policies; accessed exclusively via server service_role.

create table if not exists public.spin_wheel_history (
  id text primary key,
  user_id text not null,
  user_name text,
  user_phone text,
  user_email text,
  entry_type text not null check (entry_type in ('spin_chance', 'ticket')),
  entry_cost integer not null default 1 check (entry_cost = 1),
  segment_id text not null,
  segment_label text not null,
  prize_type text not null check (prize_type in ('none', 'wallet', 'ticket', 'spin_chance')),
  reward_mmk integer not null default 0 check (reward_mmk >= 0 and reward_mmk <= 1000),
  tickets_awarded integer not null default 0 check (tickets_awarded >= 0),
  chances_awarded integer not null default 0 check (chances_awarded >= 0),
  previous_wallet integer not null default 0 check (previous_wallet >= 0),
  new_wallet integer not null default 0 check (new_wallet >= 0),
  previous_tickets integer not null default 0 check (previous_tickets >= 0),
  new_tickets integer not null default 0 check (new_tickets >= 0),
  previous_chances integer not null default 0 check (previous_chances >= 0),
  new_chances integer not null default 0 check (new_chances >= 0),
  request_id text unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_spin_wheel_history_user_created
  on public.spin_wheel_history (user_id, created_at desc);

create index if not exists idx_spin_wheel_history_created
  on public.spin_wheel_history (created_at desc);

alter table public.spin_wheel_history enable row level security;

create table if not exists public.spin_chance_grants (
  id text primary key,
  target_user_id text not null,
  target_name text,
  target_phone text,
  target_email text,
  delta integer not null check (delta <> 0 and delta >= -1000 and delta <= 1000),
  balance_before integer not null default 0 check (balance_before >= 0),
  balance_after integer not null default 0 check (balance_after >= 0),
  reason text,
  granted_by text not null default 'admin',
  request_id text unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_spin_chance_grants_user_created
  on public.spin_chance_grants (target_user_id, created_at desc);

create index if not exists idx_spin_chance_grants_created
  on public.spin_chance_grants (created_at desc);

alter table public.spin_chance_grants enable row level security;

revoke all on public.user_spin_chances from anon, authenticated;
revoke all on public.spin_wheel_history from anon, authenticated;
revoke all on public.spin_chance_grants from anon, authenticated;
grant all on public.user_spin_chances to service_role;
grant all on public.spin_wheel_history to service_role;
grant all on public.spin_chance_grants to service_role;
