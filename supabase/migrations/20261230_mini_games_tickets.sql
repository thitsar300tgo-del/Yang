-- Yan Yan Gaming Shop — Mini-Games Ticket & Session System Migration
-- Run this SQL once in Supabase SQL Editor to enable dedicated tables for
-- server-authoritative ticket balances, idempotent ticket purchases, and
-- one-time-claimable play sessions across the 5 new mini-games.
--
-- Exact Pricing (350 MMK / ticket, exact multiples):
--   1 ticket  = 350 MMK
--   5 tickets = 1,750 MMK
--   10 tickets = 3,500 MMK
-- Exact Universal Per-Play Reward Tiers (Hard Max: 1,000 MMK, single highest tier):
--   score < 1000  = 0 MMK (none)
--   score >= 1000 = 100 MMK (bronze)
--   score >= 5000 = 500 MMK (silver)
--   score >= 10000 = 1,000 MMK (gold)
-- Unlimited plays: no daily play cap, no daily reward cap, no per-game cap.

create table if not exists public.user_game_tickets (
  user_id text primary key,
  ticket_balance integer not null default 0 check (ticket_balance >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.game_ticket_purchases (
  id text primary key,
  user_id text not null,
  pack_id text not null check (pack_id in ('single', 'pack5', 'pack10')),
  tickets_added integer not null check (tickets_added > 0),
  cost_mmk integer not null check (cost_mmk > 0),
  previous_wallet integer not null check (previous_wallet >= 0),
  new_wallet integer not null check (new_wallet >= 0),
  previous_tickets integer not null check (previous_tickets >= 0),
  new_tickets integer not null check (new_tickets >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_game_ticket_purchases_user_created
  on public.game_ticket_purchases (user_id, created_at desc);

create table if not exists public.game_play_sessions (
  id text primary key,
  user_id text not null,
  game_id text not null check (game_id in (
    'diamondRainCatch',
    'lanternSkyRunner',
    'lethweiComboClash',
    'thingyanSplashBattle',
    'heroMemoryMatch'
  )),
  ticket_cost integer not null default 1 check (ticket_cost = 1),
  status text not null default 'active' check (status in ('active', 'completed')),
  score integer check (score is null or score >= 0),
  reward_tier text check (reward_tier is null or reward_tier in ('none', 'bronze', 'silver', 'gold')),
  reward_mmk integer not null default 0 check (reward_mmk >= 0 and reward_mmk <= 1000),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_game_play_sessions_user_created
  on public.game_play_sessions (user_id, created_at desc);

create index if not exists idx_game_play_sessions_user_status
  on public.game_play_sessions (user_id, status);

-- Enable Row Level Security (clients may only read their own rows; all writes go through server service_role)
alter table public.user_game_tickets enable row level security;
alter table public.game_ticket_purchases enable row level security;
alter table public.game_play_sessions enable row level security;

revoke insert, update, delete on public.user_game_tickets from anon, authenticated;
revoke insert, update, delete on public.game_ticket_purchases from anon, authenticated;
revoke insert, update, delete on public.game_play_sessions from anon, authenticated;

grant select on public.user_game_tickets to authenticated;
grant select on public.game_ticket_purchases to authenticated;
grant select on public.game_play_sessions to authenticated;

drop policy if exists "Users read own game tickets" on public.user_game_tickets;
create policy "Users read own game tickets"
  on public.user_game_tickets for select to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "Users read own ticket purchases" on public.game_ticket_purchases;
create policy "Users read own ticket purchases"
  on public.game_ticket_purchases for select to authenticated
  using (user_id = auth.uid()::text);

drop policy if exists "Users read own game sessions" on public.game_play_sessions;
create policy "Users read own game sessions"
  on public.game_play_sessions for select to authenticated
  using (user_id = auth.uid()::text);

-- Atomic RPC helper: safe ticket purchase (optional; server API also performs guarded atomic updates)
create or replace function public.purchase_game_tickets_atomic(
  p_purchase_id text,
  p_user_id text,
  p_pack_id text,
  p_tickets_added integer,
  p_cost_mmk integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.game_ticket_purchases%rowtype;
  v_prev_wallet integer;
  v_new_wallet integer;
  v_prev_tickets integer;
  v_new_tickets integer;
begin
  -- Verify pack pricing strictly inside SQL as well
  if not (
    (p_pack_id = 'single' and p_tickets_added = 1 and p_cost_mmk = 350) or
    (p_pack_id = 'pack5' and p_tickets_added = 5 and p_cost_mmk = 1750) or
    (p_pack_id = 'pack10' and p_tickets_added = 10 and p_cost_mmk = 3500)
  ) then
    return jsonb_build_object('ok', false, 'error', 'Invalid ticket pack');
  end if;

  select * into v_existing from public.game_ticket_purchases where id = p_purchase_id;
  if found then
    return jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'wallet_balance', v_existing.new_wallet,
      'ticket_balance', v_existing.new_tickets,
      'tickets_added', v_existing.tickets_added,
      'cost_mmk', v_existing.cost_mmk
    );
  end if;

  select coalesce(wallet_balance, 0) into v_prev_wallet
  from public.users_activity
  where user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Account not found');
  end if;

  if v_prev_wallet < p_cost_mmk then
    return jsonb_build_object(
      'ok', false,
      'error', 'MMK Wallet လက်ကျန်ငွေ မလုံလောက်ပါ။',
      'wallet_balance', v_prev_wallet
    );
  end if;

  v_new_wallet := v_prev_wallet - p_cost_mmk;
  update public.users_activity
  set wallet_balance = v_new_wallet
  where user_id = p_user_id;

  insert into public.user_game_tickets (user_id, ticket_balance, updated_at)
  values (p_user_id, 0, now())
  on conflict (user_id) do nothing;

  select ticket_balance into v_prev_tickets
  from public.user_game_tickets
  where user_id = p_user_id
  for update;

  v_new_tickets := v_prev_tickets + p_tickets_added;
  update public.user_game_tickets
  set ticket_balance = v_new_tickets, updated_at = now()
  where user_id = p_user_id;

  insert into public.game_ticket_purchases (
    id, user_id, pack_id, tickets_added, cost_mmk,
    previous_wallet, new_wallet, previous_tickets, new_tickets
  ) values (
    p_purchase_id, p_user_id, p_pack_id, p_tickets_added, p_cost_mmk,
    v_prev_wallet, v_new_wallet, v_prev_tickets, v_new_tickets
  );

  insert into public.wallet_history (id, user_id, amount_mmk, entry_type, description, reference_id)
  values (
    'wh-tkt-' || p_purchase_id,
    p_user_id,
    -p_cost_mmk,
    'game_ticket_purchase',
    'Arcade Tickets x' || p_tickets_added::text,
    p_purchase_id
  )
  on conflict (id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'wallet_balance', v_new_wallet,
    'ticket_balance', v_new_tickets,
    'tickets_added', p_tickets_added,
    'cost_mmk', p_cost_mmk
  );
end $$;

revoke execute on function public.purchase_game_tickets_atomic(text, text, text, integer, integer) from anon, authenticated;
grant execute on function public.purchase_game_tickets_atomic(text, text, text, integer, integer) to service_role;
