-- Yan Yan Gaming Shop — Mini-Games Economy Rework Migration
-- Run manually in Supabase SQL Editor (idempotent; safe to re-run).
--
-- New rules:
--   Ticket price: 350 MMK / ticket (exact multiples)
--     single = 1 ticket  =>   350 MMK
--     pack5  = 5 tickets => 1,750 MMK
--     pack10 = 10 tickets => 3,500 MMK
--   Universal score rewards (single highest tier, max 1,000 MMK):
--     score < 1000   =>     0 MMK (none)
--     score >= 1000  =>   100 MMK (bronze)
--     score >= 5000  =>   500 MMK (silver)
--     score >= 10000 => 1,000 MMK (gold)

alter table public.game_play_sessions
  drop constraint if exists game_play_sessions_reward_mmk_check;

alter table public.game_play_sessions
  add constraint game_play_sessions_reward_mmk_check
  check (reward_mmk >= 0 and reward_mmk <= 1000) not valid;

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
  -- Verify pack pricing strictly inside SQL (350 MMK/ticket, exact multiples)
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
