-- Yan Yan Gaming Shop — Lucky Spin Restoration & Recharge Daily Cap Constraints
-- Idempotent migration (safe to re-run).
-- Note: Server code ALSO falls back cleanly into __sys_spin_wheel_store__ if
-- old check constraints (23514) or un-migrated tables are encountered live.

create table if not exists public.spin_wheel_history (
  id text primary key,
  user_id text not null,
  user_name text,
  user_phone text,
  user_email text,
  entry_type text not null,
  entry_cost integer not null default 1 check (entry_cost >= 0),
  segment_id text not null,
  segment_label text not null,
  prize_type text not null check (prize_type in ('none', 'wallet', 'ticket', 'spin_chance')),
  reward_mmk integer not null default 0 check (reward_mmk >= 0 and reward_mmk <= 10000000),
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

do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'spin_wheel_history'
      and con.contype = 'c'
      and (
        pg_get_constraintdef(con.oid) ilike '%reward_mmk%'
        or pg_get_constraintdef(con.oid) ilike '%entry_type%'
        or pg_get_constraintdef(con.oid) ilike '%entry_cost%'
      )
  loop
    execute format('alter table public.spin_wheel_history drop constraint if exists %I', c_name);
  end loop;
end $$;

alter table public.spin_wheel_history
  add constraint spin_wheel_history_entry_type_chk
    check (entry_type in ('lucky_spin', 'recharge_spin', 'admin_spin', 'spin_chance', 'ticket')),
  add constraint spin_wheel_history_entry_cost_chk
    check (entry_cost >= 0),
  add constraint spin_wheel_history_reward_mmk_chk
    check (reward_mmk >= 0 and reward_mmk <= 10000000);

create index if not exists idx_spin_wheel_history_user_created
  on public.spin_wheel_history (user_id, created_at desc);

create index if not exists idx_spin_wheel_history_created
  on public.spin_wheel_history (created_at desc);

alter table public.spin_wheel_history enable row level security;

revoke all on public.spin_wheel_history from anon, authenticated;
grant all on public.spin_wheel_history to service_role;

-- Restore Lucky Spin rules & 6 MMK prize tiers in shop_settings (idempotent).
-- Safe to re-run; clears any legacy guaranteedSegmentId override.
update public.shop_settings
set spin_wheel = jsonb_build_object(
  'schemaVersion', 2,
  'enabled', true,
  'title', 'Lucky Spin Wheel',
  'subtitle', 'ကံစမ်းမဲဘီးလှည့်ပြီး Wallet Bonus ရယူပါ',
  'dailyLimitPerUser', 0,
  'depositRulesEnabled', true,
  'maxSpinsPerDay', 5,
  'guaranteedSegmentId', null,
  'depositRules', jsonb_build_array(
    jsonb_build_object('id', 'spin-rule-10k', 'minDailyDepositMmk', 10000, 'spinCount', 1, 'enabled', true),
    jsonb_build_object('id', 'spin-rule-30k', 'minDailyDepositMmk', 30000, 'spinCount', 3, 'enabled', true),
    jsonb_build_object('id', 'spin-rule-50k', 'minDailyDepositMmk', 50000, 'spinCount', 5, 'enabled', true)
  ),
  'segments', jsonb_build_array(
    jsonb_build_object('id', 'spin-seg-100', 'label', '100 MMK', 'bonusAmountMmk', 100, 'weight', 55, 'color', '#7e22ce', 'enabled', true),
    jsonb_build_object('id', 'spin-seg-500', 'label', '500 MMK', 'bonusAmountMmk', 500, 'weight', 25, 'color', '#6d28d9', 'enabled', true),
    jsonb_build_object('id', 'spin-seg-1000', 'label', '1,000 MMK', 'bonusAmountMmk', 1000, 'weight', 12, 'color', '#4f46e5', 'enabled', true),
    jsonb_build_object('id', 'spin-seg-5000', 'label', '5,000 MMK', 'bonusAmountMmk', 5000, 'weight', 5, 'color', '#9333ea', 'enabled', true),
    jsonb_build_object('id', 'spin-seg-10000', 'label', '10,000 MMK', 'bonusAmountMmk', 10000, 'weight', 2.5, 'color', '#a21caf', 'enabled', true),
    jsonb_build_object('id', 'spin-seg-50000', 'label', '50,000 MMK', 'bonusAmountMmk', 50000, 'weight', 0.5, 'color', '#d97706', 'enabled', true)
  )
)
where id = 'default';

