-- Yan Yan Gaming Shop — Gift Codes Random Split Pool Migration
-- Safe, idempotent migration to run in Supabase SQL Editor.
--
-- Features added:
--   1. `public.gift_codes` columns: `code_type` ('fixed' | 'random_split'),
--      `total_pool_mmk`, `paid_out_mmk`.
--   2. `public.gift_code_slices`: service_role-only pre-generated slices for random split codes.
--   3. `public.gift_code_redemptions.slice_index`: optional audit column recording which slice was claimed.
--   4. Migrates any pre-migration `gcsplit_*` server-fallback companion rows into `public.gift_code_slices`.
--   5. Updates `public.redeem_gift_code_atomic` to atomically handle both 'fixed' and 'random_split'.

alter table public.gift_codes
  add column if not exists code_type text not null default 'fixed';

alter table public.gift_codes
  add column if not exists total_pool_mmk integer;

alter table public.gift_codes
  add column if not exists paid_out_mmk integer not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'gift_codes_code_type_check'
      and conrelid = 'public.gift_codes'::regclass
  ) then
    alter table public.gift_codes
      add constraint gift_codes_code_type_check
      check (code_type in ('fixed', 'random_split'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'gift_codes_paid_out_nonnegative_check'
      and conrelid = 'public.gift_codes'::regclass
  ) then
    alter table public.gift_codes
      add constraint gift_codes_paid_out_nonnegative_check
      check (paid_out_mmk >= 0);
  end if;
end $$;

alter table public.gift_code_redemptions
  add column if not exists slice_index integer;

create table if not exists public.gift_code_slices (
  id text primary key,
  gift_code_id text not null references public.gift_codes(id) on delete cascade,
  slice_index integer not null check (slice_index >= 0),
  amount_mmk integer not null check (amount_mmk >= 10),
  claimed_by_user_id text,
  redemption_id text,
  claimed_at timestamptz,
  unique (gift_code_id, slice_index)
);

create index if not exists idx_gift_code_slices_unclaimed
  on public.gift_code_slices (gift_code_id, slice_index)
  where claimed_by_user_id is null;

create index if not exists idx_gift_code_slices_claimed_user
  on public.gift_code_slices (gift_code_id, claimed_by_user_id)
  where claimed_by_user_id is not null;

alter table public.gift_code_slices enable row level security;
revoke all on public.gift_code_slices from anon, authenticated;
drop policy if exists "Deny all gift_code_slices" on public.gift_code_slices;

-- Migrate any pre-migration fallback `gcsplit_*` metadata rows seamlessly into native tables
do $$
declare
  v_meta_row public.gift_codes%rowtype;
  v_meta jsonb;
  v_parent_id text;
  v_total_pool integer;
  v_paid_out integer;
  v_slices jsonb;
  v_claims jsonb;
  v_idx integer;
  v_slice_val integer;
  v_claim_obj jsonb;
begin
  for v_meta_row in
    select * from public.gift_codes
    where id like 'gcsplit\_%' escape '\'
  loop
    begin
      v_meta := v_meta_row.note::jsonb;
    exception when others then
      v_meta := null;
    end;

    if v_meta is not null and coalesce(v_meta->>'_kind', '') = 'random_split_meta' then
      v_parent_id := coalesce(v_meta->>'parentId', replace(v_meta_row.id, 'gcsplit_', ''));
      v_total_pool := greatest(0, coalesce((v_meta->>'totalPoolMmk')::integer, v_meta_row.amount_mmk));
      v_paid_out := greatest(0, coalesce((v_meta->>'paidOutMmk')::integer, 0));
      v_slices := coalesce(v_meta->'slices', '[]'::jsonb);
      v_claims := coalesce(v_meta->'claims', '{}'::jsonb);

      if exists (select 1 from public.gift_codes where id = v_parent_id) then
        update public.gift_codes
        set
          code_type = 'random_split',
          total_pool_mmk = v_total_pool,
          paid_out_mmk = v_paid_out,
          per_user_limit = 1
        where id = v_parent_id;

        if jsonb_typeof(v_slices) = 'array' then
          for v_idx in 0..(jsonb_array_length(v_slices) - 1) loop
            v_slice_val := (v_slices->>v_idx)::integer;
            v_claim_obj := v_claims->(v_idx::text);
            insert into public.gift_code_slices (
              id,
              gift_code_id,
              slice_index,
              amount_mmk,
              claimed_by_user_id,
              redemption_id,
              claimed_at
            ) values (
              v_parent_id || '_s' || v_idx::text,
              v_parent_id,
              v_idx,
              v_slice_val,
              case when v_claim_obj is not null then v_claim_obj->>'userId' else null end,
              case when v_claim_obj is not null then v_claim_obj->>'redemptionId' else null end,
              case
                when v_claim_obj is not null and (v_claim_obj->>'claimedAt') is not null
                  then (v_claim_obj->>'claimedAt')::timestamptz
                else null
              end
            )
            on conflict (gift_code_id, slice_index) do nothing;
          end loop;
        end if;

        delete from public.gift_codes where id = v_meta_row.id;
      end if;
    end if;
  end loop;
end $$;

-- Backfill total_pool_mmk / paid_out_mmk on existing fixed codes if null
update public.gift_codes
set
  total_pool_mmk = amount_mmk * max_uses,
  paid_out_mmk = amount_mmk * used_count
where code_type = 'fixed'
  and total_pool_mmk is null;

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
  v_slice_row public.gift_code_slices%rowtype;
  v_existing public.gift_code_redemptions%rowtype;
  v_user_redemptions integer;
  v_prev_wallet integer;
  v_new_wallet integer;
  v_payout integer;
  v_slice_index integer;
  v_effective_limit integer;
  v_pool_limit integer;
  v_redemption_id text;
  v_recharge_code text;
begin
  v_code := upper(btrim(coalesce(p_code, '')));
  v_request_id := nullif(btrim(coalesce(p_request_id, '')), '');

  if p_user_id is null or btrim(p_user_id) = '' then
    return jsonb_build_object('ok', false, 'error_code', 'UNAUTHORIZED');
  end if;

  if v_code = '' or v_code !~ '^[A-Z0-9-]{4,32}$' or v_code like 'SYS-%' then
    return jsonb_build_object('ok', false, 'error_code', 'INVALID_CODE');
  end if;

  -- Idempotency fast-path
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

  if not found or v_code_row.id like 'gcsplit\_%' escape '\' then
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

  v_effective_limit := case
    when v_code_row.code_type = 'random_split' then 1
    else greatest(1, v_code_row.per_user_limit)
  end;

  select count(*)::integer into v_user_redemptions
  from public.gift_code_redemptions
  where gift_code_id = v_code_row.id
    and user_id = p_user_id;

  if v_user_redemptions >= v_effective_limit then
    return jsonb_build_object('ok', false, 'error_code', 'ALREADY_REDEEMED');
  end if;

  v_slice_index := null;
  if v_code_row.code_type = 'random_split' then
    select * into v_slice_row
    from public.gift_code_slices
    where gift_code_id = v_code_row.id
      and claimed_by_user_id is null
    order by slice_index asc
    limit 1
    for update;

    if not found then
      return jsonb_build_object('ok', false, 'error_code', 'EXHAUSTED');
    end if;

    v_payout := v_slice_row.amount_mmk;
    v_slice_index := v_slice_row.slice_index;
    v_pool_limit := coalesce(v_code_row.total_pool_mmk, v_code_row.amount_mmk);

    if v_payout <= 0 or coalesce(v_code_row.paid_out_mmk, 0) + v_payout > v_pool_limit then
      return jsonb_build_object('ok', false, 'error_code', 'EXHAUSTED');
    end if;
  else
    v_payout := v_code_row.amount_mmk;
  end if;

  -- Lock the customer's wallet row
  select coalesce(wallet_balance, 0) into v_prev_wallet
  from public.users_activity
  where user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error_code', 'ACCOUNT_NOT_FOUND');
  end if;

  v_new_wallet := v_prev_wallet + v_payout;
  v_redemption_id := 'gcr-' || replace(gen_random_uuid()::text, '-', '');
  v_recharge_code := 'GFT-' || upper(substr(replace(v_redemption_id, 'gcr-', ''), 1, 16));

  if v_code_row.code_type = 'random_split' then
    update public.gift_code_slices
    set
      claimed_by_user_id = p_user_id,
      redemption_id = v_redemption_id,
      claimed_at = now()
    where id = v_slice_row.id
      and claimed_by_user_id is null;

    if not found then
      return jsonb_build_object('ok', false, 'error_code', 'CONFLICT');
    end if;
  end if;

  update public.gift_codes
  set
    used_count = used_count + 1,
    paid_out_mmk = coalesce(paid_out_mmk, 0) + v_payout,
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
    slice_index,
    request_id
  ) values (
    v_redemption_id,
    v_code_row.id,
    v_code_row.code,
    p_user_id,
    nullif(btrim(coalesce(p_user_name, '')), ''),
    nullif(btrim(coalesce(p_user_phone, '')), ''),
    nullif(btrim(coalesce(p_user_email, '')), ''),
    v_payout,
    v_prev_wallet,
    v_new_wallet,
    v_slice_index,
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
      v_payout,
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
        v_payout,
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
    'code_type', v_code_row.code_type,
    'redemption_id', v_redemption_id,
    'code', v_code_row.code,
    'amount_mmk', v_payout,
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
