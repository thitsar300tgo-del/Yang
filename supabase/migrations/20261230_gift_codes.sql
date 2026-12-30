-- Yan Yan Gaming Shop — Gift Code Redeem Feature Migration
-- Idempotent migration. Run once manually in Supabase SQL Editor.
--
-- Security model:
--   * Zero direct anon/authenticated access to gift_codes or gift_code_redemptions.
--   * All redemptions and admin CRUD execute exclusively server-side via service_role.
--   * Atomic, race-proof redemption runs inside public.redeem_gift_code_atomic()
--     with row-level FOR UPDATE locking and idempotency via request_id.
--   * NO live/active gift codes are seeded by this migration.

create table if not exists public.gift_codes (
  id text primary key,
  code text not null,
  amount_mmk integer not null check (amount_mmk > 0),
  max_uses integer not null check (max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0 and used_count <= max_uses),
  per_user_limit integer not null default 1 check (per_user_limit >= 1),
  expires_at timestamptz,
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gift_codes_code_format_check check (
    code = upper(btrim(code))
    and code ~ '^[A-Z0-9-]{4,32}$'
  )
);

-- Case-insensitive normalized uniqueness
create unique index if not exists idx_gift_codes_code_unique
  on public.gift_codes (code);

create index if not exists idx_gift_codes_active_created
  on public.gift_codes (is_active, created_at desc);

create table if not exists public.gift_code_redemptions (
  id text primary key,
  gift_code_id text not null references public.gift_codes(id) on delete restrict,
  code text not null,
  user_id text not null,
  user_name text,
  user_phone text,
  user_email text,
  amount_mmk integer not null check (amount_mmk > 0),
  previous_wallet integer not null check (previous_wallet >= 0),
  new_wallet integer not null check (new_wallet >= 0),
  request_id text,
  created_at timestamptz not null default now()
);

-- Idempotency key uniqueness (allows null if omitted)
create unique index if not exists idx_gift_code_redemptions_request_id_unique
  on public.gift_code_redemptions (request_id)
  where request_id is not null;

create index if not exists idx_gift_code_redemptions_code_created
  on public.gift_code_redemptions (gift_code_id, created_at desc);

create index if not exists idx_gift_code_redemptions_user_code
  on public.gift_code_redemptions (user_id, gift_code_id);

create index if not exists idx_gift_code_redemptions_user_created
  on public.gift_code_redemptions (user_id, created_at desc);

-- Lock down RLS: NO direct client read/write access at all
alter table public.gift_codes enable row level security;
alter table public.gift_code_redemptions enable row level security;

revoke all on public.gift_codes from anon, authenticated;
revoke all on public.gift_code_redemptions from anon, authenticated;

drop policy if exists "Deny all gift_codes" on public.gift_codes;
drop policy if exists "Deny all gift_code_redemptions" on public.gift_code_redemptions;

-- Atomic, race-proof redemption RPC (service_role only)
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
