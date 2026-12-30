-- Instant Per-Member Referral Bonus Claiming Migration
-- 1 friend = claimable immediately, no milestone wait.
-- Run this SQL manually in the Supabase SQL Editor.

-- 1) Update status CHECK constraint on public.referrals to allow 'claimable'
do $$
declare
  v_constraint text;
begin
  for v_constraint in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'referrals'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%status%'
  loop
    execute format('alter table public.referrals drop constraint if exists %I', v_constraint);
  end loop;
end $$;

alter table public.referrals
  add constraint referrals_status_check
  check (status in ('pending', 'claimable', 'credited'));

-- 2) Track exact timestamp when a referral qualified for instant claiming
alter table public.referrals
  add column if not exists qualified_at timestamptz;

-- 3) Fast lookup for claimable / pending referrals per referrer
create index if not exists idx_referrals_referrer_status
  on public.referrals (referrer_id, status, created_at desc);

-- 4) Promote any already-qualified pending referrals (from prior runs or pre-migration state)
--    so they become immediately claimable with zero milestone wait.
update public.referrals
set
  status = 'claimable',
  qualified_at = coalesce(qualified_at, now())
where status = 'pending'
  and qualifying_ref is not null
  and coalesce(qualifying_amount, 0) > 0
  and coalesce(reward_amount, 0) > 0;
