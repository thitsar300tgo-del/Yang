-- Yan Yan Gaming Shop — Corrective Migration: Use existing wallet credit tables
-- Safe, idempotent migration to run ONCE in Supabase SQL Editor on live DB.
--
-- Root cause fixed:
--   Live database uses `public.recharges` + `public.gift_code_redemptions` + `public.referrals`
--   for wallet credits and history (the separate ledger table does not exist on live DB).
--   This migration updates SQL RPCs to record gift code wallet credits into `public.recharges`
--   (matching Admin Added wallet credits with `[WALLET_OK]`) and `public.gift_code_redemptions`,
--   and cleans up legacy inserts from ticket purchase & referral bonus RPCs.
--   NO live gift codes are seeded.

-- Ensure optional review columns exist on public.recharges (matches schema.sql)
alter table public.recharges add column if not exists reviewed_by text;
alter table public.recharges add column if not exists reviewed_at timestamptz;

create or replace function public.redeem_gift_code_atomic(
  p_code text,
  p_user_id text,
  p_user_name text default null,
  p_user_phone text default null,
  p_user_email text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_request_id text;
  v_code_row public.gift_codes%rowtype;
  v_existing public.gift_code_redemptions%rowtype;
  v_user_redemptions integer;
  v_prev_wallet integer;
  v_new_wallet integer;
  v_redemption_id text;
  v_recharge_code text;
begin
  v_code := upper(btrim(coalesce(p_code, '')));
  v_request_id := nullif(btrim(coalesce(p_request_id, '')), '');

  if p_user_id is null or btrim(p_user_id) = '' then
    return jsonb_build_object('ok', false, 'error_code', 'UNAUTHORIZED');
  end if;

  if v_code = '' or v_code !~ '^[A-Z0-9-]{4,32}$' then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_CODE');
  end if;

  -- Idempotency fast-path: if client retried the exact same request_id
  if v_request_id is not null then
    select * into v_existing
    from public.gift_code_redemptions
    where request_id = v_request_id;

    if found then
      if v_existing.user_id <> p_user_id then
        return jsonb_build_object('ok', false, 'error_code', 'INVALID_REQUEST');
      end if;
      select coalesce(wallet_balance, v_existing.new_wallet) into v_new_wallet
      from public.users_activity
      where user_id = p_user_id;

      return jsonb_build_object(
        'ok', true,
        'duplicate', true,
        'redemption_id', v_existing.id,
        'code', v_existing.code,
        'amount_mmk', v_existing.amount_mmk,
        'wallet_balance', coalesce(v_new_wallet, v_existing.new_wallet)
      );
    end if;
  end if;

  -- Lock the gift_codes row first so concurrent redemptions serialize cleanly
  select * into v_code_row
  from public.gift_codes
  where code = v_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_CODE');
  end if;

  if not v_code_row.is_active then
    return jsonb_build_object('ok', false, 'error_code', 'DISABLED');
  end if;

  if v_code_row.expires_at is not null and v_code_row.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error_code', 'EXPIRED');
  end if;

  if v_code_row.used_count >= v_code_row.max_uses then
    return jsonb_build_object('ok', false, 'error_code', 'EXHAUSTED');
  end if;

  -- Check per-user redemption limit (serialized by the gift_codes row lock above)
  select count(*)::integer into v_user_redemptions
  from public.gift_code_redemptions
  where gift_code_id = v_code_row.id
    and user_id = p_user_id;

  if v_user_redemptions >= v_code_row.per_user_limit then
    return jsonb_build_object('ok', false, 'error_code', 'ALREADY_REDEEMED');
  end if;

  -- Lock the customer's wallet row
  select coalesce(wallet_balance, 0) into v_prev_wallet
  from public.users_activity
  where user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'ACCOUNT_NOT_FOUND');
  end if;

  v_new_wallet := v_prev_wallet + v_code_row.amount_mmk;
  v_redemption_id := 'gcr-' || replace(gen_random_uuid()::text, '-', '');
  v_recharge_code := 'GFT-' || upper(substr(replace(v_redemption_id, 'gcr-', ''), 1, 16));

  -- Atomically increment usage, credit wallet, log redemption & recharge credit history
  update public.gift_codes
  set
    used_count = used_count + 1,
    updated_at = now()
  where id = v_code_row.id;

  update public.users_activity
  set wallet_balance = v_new_wallet
  where user_id = p_user_id;

  insert into public.gift_code_redemptions (
    id,
    gift_code_id,
    code,
    user_id,
    user_name,
    user_phone,
    user_email,
    amount_mmk,
    previous_wallet,
    new_wallet,
    request_id
  ) values (
    v_redemption_id,
    v_code_row.id,
    v_code_row.code,
    p_user_id,
    nullif(btrim(coalesce(p_user_name, '')), ''),
    nullif(btrim(coalesce(p_user_phone, '')), ''),
    nullif(btrim(coalesce(p_user_email, '')), ''),
    v_code_row.amount_mmk,
    v_prev_wallet,
    v_new_wallet,
    v_request_id
  );

  -- Record credit in the existing `public.recharges` wallet-credit history table
  -- (marked with `[WALLET_OK]` & `Gift Code` so deposit approvals never double-credit it)
  begin
    insert into public.recharges (
      id,
      recharge_code,
      user_id,
      user_name,
      user_phone,
      user_email,
      payment_method,
      account_number,
      amount,
      receipt_url,
      receipt_name,
      status,
      admin_note,
      reviewed_by,
      reviewed_at
    ) values (
      'rec-gc-' || v_redemption_id,
      v_recharge_code,
      p_user_id,
      nullif(btrim(coalesce(p_user_name, '')), ''),
      nullif(btrim(coalesce(p_user_phone, '')), ''),
      nullif(btrim(coalesce(p_user_email, '')), ''),
      'Gift Code',
      v_code_row.code,
      v_code_row.amount_mmk,
      null,
      'Gift Code',
      'အတည်ပြုပြီး',
      'Gift Code Redeemed: ' || v_code_row.code,
      'gift_code [WALLET_OK]',
      now()
    )
    on conflict (id) do nothing;
  exception
    when check_violation then
      insert into public.recharges (
        id,
        recharge_code,
        user_id,
        user_name,
        user_phone,
        user_email,
        payment_method,
        account_number,
        amount,
        receipt_url,
        receipt_name,
        status,
        admin_note,
        reviewed_by,
        reviewed_at
      ) values (
        'rec-gc-' || v_redemption_id,
        v_recharge_code,
        p_user_id,
        nullif(btrim(coalesce(p_user_name, '')), ''),
        nullif(btrim(coalesce(p_user_phone, '')), ''),
        nullif(btrim(coalesce(p_user_email, '')), ''),
        'Gift Code',
        v_code_row.code,
        v_code_row.amount_mmk,
        null,
        'Gift Code',
        'approved',
        'Gift Code Redeemed: ' || v_code_row.code,
        'gift_code [WALLET_OK]',
        now()
      )
      on conflict (id) do nothing;
  end;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'redemption_id', v_redemption_id,
    'code', v_code_row.code,
    'amount_mmk', v_code_row.amount_mmk,
    'previous_wallet', v_prev_wallet,
    'wallet_balance', v_new_wallet
  );
exception
  when unique_violation then
    if v_request_id is not null then
      select * into v_existing
      from public.gift_code_redemptions
      where request_id = v_request_id;
      if found and v_existing.user_id = p_user_id then
        return jsonb_build_object(
          'ok', true,
          'duplicate', true,
          'redemption_id', v_existing.id,
          'code', v_existing.code,
          'amount_mmk', v_existing.amount_mmk,
          'wallet_balance', v_existing.new_wallet
        );
      end if;
    end if;
    return jsonb_build_object('ok', false, 'error_code', 'CONFLICT');
end $$;

revoke execute on function public.redeem_gift_code_atomic(text, text, text, text, text, text) from anon, authenticated;
grant execute on function public.redeem_gift_code_atomic(text, text, text, text, text, text) to service_role;

-- Also update `purchase_game_tickets_atomic` to omit non-existent ledger table insert (preserves 350/1750/3500 MMK pricing)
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

-- Also update `credit_referral_bonus` to omit non-existent ledger table insert if present
create or replace function public.credit_referral_bonus(
  p_referred_user_id text,
  p_qualifying_type text,
  p_qualifying_ref text,
  p_amount_mmk integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ref public.referrals%rowtype;
  v_reward integer;
  v_min_order integer;
begin
  select
    coalesce(referral_reward_mmk, 1000),
    coalesce(referral_min_order_mmk, 5000)
  into v_reward, v_min_order
  from public.shop_settings
  where id = 'default';

  if p_amount_mmk < v_min_order then
    return jsonb_build_object('ok', false, 'reason', 'below_min_order');
  end if;

  update public.referrals
  set
    status = 'credited',
    reward_amount = greatest(0, v_reward),
    qualifying_type = p_qualifying_type,
    qualifying_ref = p_qualifying_ref,
    qualifying_amount = p_amount_mmk,
    credited_at = now()
  where referred_user_id = p_referred_user_id
    and status = 'pending'
  returning * into v_ref;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_pending_referral');
  end if;

  if v_ref.reward_amount > 0 then
    update public.users_activity
    set wallet_balance = wallet_balance + v_ref.reward_amount
    where user_id = v_ref.referrer_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'referral_id', v_ref.id,
    'referrer_id', v_ref.referrer_id,
    'reward_amount', v_ref.reward_amount
  );
end $$;
