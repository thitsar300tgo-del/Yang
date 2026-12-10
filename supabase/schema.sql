-- ============================================================================
-- Yan Yan Gaming Shop — Complete Supabase PostgreSQL Schema, RLS & Storage
-- Currency: MMK (Ks) | Payments: KPay (KBZ Pay), WavePay & Custom Channels
-- Supports: Storefront Products, Sequential Orders & Recharges, Wallet Sync,
--           Shop Settings, Storage Receipt Slips & Telegram Bot Approvals
--
-- Copy & paste this entire script into Supabase -> SQL Editor -> Run.
-- It is idempotent (safe to re-run on an existing project).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SEQUENCES & SEQUENTIAL CODE GENERATORS (#0001, RC-0001)
-- ----------------------------------------------------------------------------
create sequence if not exists public.order_code_seq start 1 increment 1;
create sequence if not exists public.recharge_code_seq start 1 increment 1;

create or replace function public.next_order_code()
returns text
language sql
volatile
security definer
set search_path = public
as $$
  select '#' || lpad(nextval('public.order_code_seq')::text, 4, '0');
$$;

create or replace function public.next_recharge_code()
returns text
language sql
volatile
security definer
set search_path = public
as $$
  select 'RC-' || lpad(nextval('public.recharge_code_seq')::text, 4, '0');
$$;

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. PRODUCTS TABLE (Game Top-Ups & Digital Subscriptions priced in Ks)
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id text primary key,
  game_id text not null,
  game_title text not null,
  product_type text not null default 'game_topup'
    check (product_type in ('game_topup', 'digital_subscription')),
  server_region text not null default 'Global',
  name text not null,
  category text not null default 'packs'
    check (category in ('packs', 'small_diamond', 'subscription')),
  price_ks integer not null check (price_ks >= 0),
  currency text not null default 'Ks',
  sub_label text default 'Instant Delivery',
  badge_text text,
  image_url text,
  icon_badge text,
  instant_delivery boolean not null default true,
  enabled boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_game_server
  on public.products (game_id, server_region, sort_order);

create index if not exists idx_products_enabled
  on public.products (enabled);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- Initial starter products (priced in Ks)
insert into public.products (
  id, game_id, game_title, product_type, server_region, name, category,
  price_ks, sub_label, badge_text, icon_badge, sort_order
)
values
  ('mlbb-wdp-global', 'mobile-legends', 'Mobile Legends', 'game_topup', 'Global', 'Weekly Diamond Pass', 'packs', 7400, 'Instant Delivery', 'Hot', '💎', 1),
  ('mlbb-86-global', 'mobile-legends', 'Mobile Legends', 'game_topup', 'Global', '86 Diamonds', 'small_diamond', 5800, 'Instant Delivery', null, '💎', 2),
  ('pubg-60uc-global', 'pubg-mobile', 'PUBG Mobile', 'game_topup', 'Global', '60 UC', 'small_diamond', 4300, 'Instant Delivery', null, '🎮', 3),
  ('sub-discord-nitro', 'digital-subscriptions', 'Digital Subscriptions', 'digital_subscription', 'Global', 'Discord Nitro (1 Month)', 'subscription', 18500, 'Official Activation', 'Popular', '⚡', 4)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 3. USERS ACTIVITY & WALLET BALANCES (Salted PBKDF2 hash only — no plain passwords)
-- ----------------------------------------------------------------------------
create table if not exists public.users_activity (
  user_id text primary key,
  account_name text not null,
  phone_number text not null unique,
  email text,
  password_hash text not null,
  wallet_balance integer not null default 0 check (wallet_balance >= 0),
  last_login_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_users_activity_phone
  on public.users_activity (phone_number);

create unique index if not exists idx_users_activity_email_unique
  on public.users_activity (lower(email))
  where email is not null;

create index if not exists idx_users_activity_last_login
  on public.users_activity (last_login_at desc);

-- ----------------------------------------------------------------------------
-- 3B. AUTH PROFILES TABLE (Normalized Phone + Unique Email tied to auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  phone_number text not null unique,
  email text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_phone
  on public.profiles (phone_number);

create unique index if not exists idx_profiles_email_lower
  on public.profiles (lower(email));

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Helper RPC: Check if normalized phone or email already exists (Sign Up duplicate guard)
create or replace function public.check_account_exists(
  p_phone text,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_phone text := trim(coalesce(p_phone, ''));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_phone_exists boolean := false;
  v_email_exists boolean := false;
begin
  if length(v_phone) > 0 then
    select (
      exists (select 1 from public.profiles where phone_number = v_phone)
      or exists (select 1 from public.users_activity where phone_number = v_phone)
      or exists (
        select 1
        from auth.users
        where (
          raw_user_meta_data->>'normalized_phone' = v_phone
          or raw_user_meta_data->>'phone_number' = v_phone
        )
        and email_confirmed_at is not null
      )
    )
    into v_phone_exists;
  end if;

  if length(v_email) > 0 then
    select (
      exists (select 1 from public.profiles where lower(email) = v_email)
      or exists (select 1 from public.users_activity where lower(email) = v_email)
      or exists (
        select 1
        from auth.users
        where lower(email) = v_email
          and email_confirmed_at is not null
      )
    )
    into v_email_exists;
  end if;

  return jsonb_build_object(
    'exists', (v_phone_exists or v_email_exists),
    'phone_exists', v_phone_exists,
    'email_exists', v_email_exists
  );
end;
$$;

-- Helper RPC: Resolve verified email by normalized phone for Sign In (signInWithPassword)
create or replace function public.resolve_email_by_phone(
  p_phone text
)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_phone text := trim(coalesce(p_phone, ''));
  v_email text;
begin
  if length(v_phone) = 0 then
    return null;
  end if;

  select lower(email) into v_email
  from public.profiles
  where phone_number = v_phone
  limit 1;

  if v_email is not null and length(trim(v_email)) > 0 then
    return v_email;
  end if;

  select lower(email) into v_email
  from public.users_activity
  where phone_number = v_phone
    and email is not null
  limit 1;

  if v_email is not null and length(trim(v_email)) > 0 then
    return v_email;
  end if;

  select lower(email) into v_email
  from auth.users
  where (
    raw_user_meta_data->>'normalized_phone' = v_phone
    or raw_user_meta_data->>'phone_number' = v_phone
  )
    and email is not null
  order by created_at desc
  limit 1;

  return v_email;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. ORDERS TABLE (Supports Wallet/KPay/WavePay tracking & Telegram Bot Review)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id text primary key,
  order_code text not null unique default public.next_order_code(),
  user_id text,
  user_name text,
  user_phone text,
  user_email text,
  game_id text not null,
  game_title text not null,
  pack_id text not null,
  pack_name text not null,
  server_region text not null default 'Global',
  game_id_value text not null,
  server_id_value text,
  quantity integer not null default 1 check (quantity > 0),
  unit_amount integer not null default 0 check (unit_amount >= 0),
  original_amount integer,
  discount_percent numeric(5,2) not null default 0 check (discount_percent >= 0),
  discount_amount integer not null default 0 check (discount_amount >= 0),
  vip_level text,
  total_amount integer not null check (total_amount >= 0),
  payment_method text not null default 'Wallet',
  receipt_url text,
  status text not null default 'စစ်ဆေးဆဲ'
    check (status in ('စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'အတည်ပြုပြီး', 'ပယ်ဖျက်ပြီး', 'pending', 'processing', 'approved', 'rejected')),
  admin_note text,
  telegram_chat_id text,
  telegram_message_id bigint,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Upgrade existing projects' status check constraint safely to allow 'လုပ်ဆောင်နေပါသည်' & 'processing'
do $$
declare
  v_constraint text;
begin
  select con.conname into v_constraint
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace nsp on nsp.oid = rel.relnamespace
  where nsp.nspname = 'public'
    and rel.relname = 'orders'
    and con.contype = 'c'
    and pg_get_constraintdef(con.oid) ilike '%status%';

  if v_constraint is not null then
    execute format('alter table public.orders drop constraint if exists %I', v_constraint);
  end if;

  alter table public.orders
    add constraint orders_status_check
    check (status in ('စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'အတည်ပြုပြီး', 'ပယ်ဖျက်ပြီး', 'pending', 'processing', 'approved', 'rejected'));
end $$;

-- Safe column upgrades for existing projects
alter table public.orders add column if not exists original_amount integer;
alter table public.orders add column if not exists discount_percent numeric(5,2) not null default 0;
alter table public.orders add column if not exists discount_amount integer not null default 0;
alter table public.orders add column if not exists vip_level text;
alter table public.orders add column if not exists payment_method text not null default 'Wallet';
alter table public.orders add column if not exists receipt_url text;
alter table public.orders add column if not exists telegram_chat_id text;
alter table public.orders add column if not exists telegram_message_id bigint;
alter table public.orders add column if not exists reviewed_by text;
alter table public.orders add column if not exists reviewed_at timestamptz;
alter table public.orders add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_orders_created_at
  on public.orders (created_at desc);

create index if not exists idx_orders_status
  on public.orders (status);

create index if not exists idx_orders_user_id
  on public.orders (user_id);

create index if not exists idx_orders_telegram_msg
  on public.orders (telegram_chat_id, telegram_message_id);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. RECHARGES TABLE (KPay / WavePay Payment Slips & Wallet Top-Up Requests)
-- ----------------------------------------------------------------------------
create table if not exists public.recharges (
  id text primary key,
  recharge_code text not null unique default public.next_recharge_code(),
  user_id text,
  user_name text,
  user_phone text,
  user_email text,
  payment_method text not null, -- e.g. 'KPay', 'KBZ Pay', 'WavePay', 'WAVEPAY'
  account_number text not null,
  amount integer not null check (amount > 0),
  receipt_url text,
  receipt_name text,
  status text not null default 'စစ်ဆေးဆဲ'
    check (status in ('စစ်ဆေးဆဲ', 'အတည်ပြုပြီး', 'ပယ်ဖျက်ပြီး', 'pending', 'approved', 'rejected')),
  admin_note text,
  telegram_chat_id text,
  telegram_message_id bigint,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.recharges add column if not exists telegram_chat_id text;
alter table public.recharges add column if not exists telegram_message_id bigint;
alter table public.recharges add column if not exists reviewed_by text;
alter table public.recharges add column if not exists reviewed_at timestamptz;
alter table public.recharges add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_recharges_created_at
  on public.recharges (created_at desc);

create index if not exists idx_recharges_status
  on public.recharges (status);

create index if not exists idx_recharges_user_id
  on public.recharges (user_id);

create index if not exists idx_recharges_telegram_msg
  on public.recharges (telegram_chat_id, telegram_message_id);

drop trigger if exists trg_recharges_updated_at on public.recharges;
create trigger trg_recharges_updated_at
  before update on public.recharges
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. SHOP SETTINGS TABLE (Singleton row id = 'default')
--    Note: Store Telegram Bot Token ONLY in Edge Function/Server env secrets!
-- ----------------------------------------------------------------------------
create table if not exists public.shop_settings (
  id text primary key default 'default',
  shop_name text not null default 'Yan Yan Gaming Shop',
  shop_tagline text not null default 'Game Top-Up Store',
  shop_bio text not null default 'Instant Delivery · 24/7 MMK Top-Up',
  logo_url text,
  bg_theme text not null default '#fdf8ee',
  admin_pin_hash text,
  support_contact jsonb not null default '{}'::jsonb,
  vip_levels jsonb not null default '[]'::jsonb,
  spin_wheel jsonb not null default '{}'::jsonb,
  telegram_admin_chat_id text,
  custom_items jsonb not null default '[]'::jsonb,
  payment_methods jsonb not null default '[]'::jsonb,
  promotions jsonb not null default '[]'::jsonb,
  giveaways jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.shop_settings
  add column if not exists support_contact jsonb not null default '{}'::jsonb;

alter table public.shop_settings
  add column if not exists vip_levels jsonb not null default '[]'::jsonb;

alter table public.shop_settings
  add column if not exists spin_wheel jsonb not null default '{}'::jsonb;

alter table public.shop_settings
  add column if not exists telegram_admin_chat_id text;

insert into public.shop_settings (id)
values ('default')
on conflict (id) do nothing;

drop trigger if exists trg_shop_settings_updated_at on public.shop_settings;
create trigger trg_shop_settings_updated_at
  before update on public.shop_settings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6B. VIP CLAIMS TABLE (Tracks claimed VIP tier bonuses per user)
-- ----------------------------------------------------------------------------
create table if not exists public.vip_claims (
  id text primary key,
  user_id text not null,
  user_name text,
  user_phone text,
  user_email text,
  tier_id text not null,
  tier_name text not null,
  bonus_amount integer not null check (bonus_amount >= 0),
  claimed_at timestamptz not null default now(),
  unique (user_id, tier_id)
);

create index if not exists idx_vip_claims_user_id
  on public.vip_claims (user_id);

create index if not exists idx_vip_claims_claimed_at
  on public.vip_claims (claimed_at desc);

-- ----------------------------------------------------------------------------
-- 7. ATOMIC WALLET, ORDER, RECHARGE & TELEGRAM BOT APPROVAL FUNCTIONS
-- ----------------------------------------------------------------------------

-- Place an order and deduct wallet balance atomically (always starts pending)
drop function if exists public.place_order_atomic(
  text, text, text, text, text, text, text, text, text, text, text, text, integer, integer, integer
);
create or replace function public.place_order_atomic(
  p_id text,
  p_user_id text,
  p_user_name text,
  p_user_phone text,
  p_user_email text,
  p_game_id text,
  p_game_title text,
  p_pack_id text,
  p_pack_name text,
  p_server_region text,
  p_game_id_value text,
  p_server_id_value text,
  p_quantity integer,
  p_unit_amount integer,
  p_total_amount integer,
  p_original_amount integer default null,
  p_discount_percent numeric default 0,
  p_discount_amount integer default 0,
  p_vip_level text default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_balance integer;
  v_order public.orders;
begin
  if p_total_amount < 0 or p_quantity <= 0 then
    raise exception 'Invalid order quantity or amount';
  end if;

  if p_user_id is not null and length(trim(p_user_id)) > 0 then
    update public.users_activity
    set wallet_balance = wallet_balance - p_total_amount
    where user_id = p_user_id
      and wallet_balance >= p_total_amount
    returning wallet_balance into v_updated_balance;

    if not found then
      raise exception 'Insufficient wallet balance or user record not found';
    end if;
  end if;

  insert into public.orders (
    id, user_id, user_name, user_phone, user_email,
    game_id, game_title, pack_id, pack_name, server_region,
    game_id_value, server_id_value, quantity, unit_amount,
    original_amount, discount_percent, discount_amount, vip_level,
    total_amount, status
  )
  values (
    p_id, p_user_id, p_user_name, p_user_phone, p_user_email,
    p_game_id, p_game_title, p_pack_id, p_pack_name, p_server_region,
    p_game_id_value, p_server_id_value, p_quantity, p_unit_amount,
    p_original_amount, greatest(0, coalesce(p_discount_percent, 0)), greatest(0, coalesce(p_discount_amount, 0)), nullif(trim(coalesce(p_vip_level, '')), ''),
    p_total_amount, 'စစ်ဆေးဆဲ'
  )
  returning * into v_order;

  return v_order;
end;
$$;

-- Approve a pending recharge once and credit user wallet balance atomically
create or replace function public.admin_approve_recharge_atomic(p_recharge_id text)
returns public.recharges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recharge public.recharges;
begin
  update public.recharges
  set status = 'အတည်ပြုပြီး',
      reviewed_by = coalesce(reviewed_by, 'admin_panel'),
      reviewed_at = now()
  where (id = p_recharge_id or recharge_code = p_recharge_id)
    and status in ('စစ်ဆေးဆဲ', 'pending')
  returning * into v_recharge;

  if not found then
    return null;
  end if;

  if v_recharge.user_id is not null and length(trim(v_recharge.user_id)) > 0 then
    update public.users_activity
    set wallet_balance = wallet_balance + v_recharge.amount
    where user_id = v_recharge.user_id;
  end if;

  return v_recharge;
end;
$$;

-- VIP Bonus Atomic Claim: verifies completed orders total_spent against VIP tier threshold,
-- prevents duplicate claiming per (user_id, tier_id), and credits user wallet atomically
create or replace function public.claim_vip_bonus_atomic(
  p_user_id text,
  p_user_name text default null,
  p_user_phone text default null,
  p_user_email text default null,
  p_tier_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text := trim(coalesce(p_user_id, ''));
  v_tier_id text := trim(coalesce(p_tier_id, ''));
  v_vip_levels jsonb := '[]'::jsonb;
  v_tier_obj jsonb;
  v_required integer;
  v_bonus integer;
  v_tier_name text;
  v_enabled boolean := true;
  v_total_spent integer := 0;
  v_claim_id text;
  v_claim public.vip_claims;
  v_new_balance integer;
begin
  if length(v_user_id) = 0 or length(v_tier_id) = 0 then
    raise exception 'Missing user or VIP tier ID';
  end if;

  select
    case
      when jsonb_typeof(vip_levels) = 'array' and jsonb_array_length(vip_levels) > 0 then vip_levels
      when jsonb_typeof(support_contact->'vipLevelsFallback') = 'array' then support_contact->'vipLevelsFallback'
      else '[]'::jsonb
    end
  into v_vip_levels
  from public.shop_settings
  where id = 'default'
  limit 1;

  select elem into v_tier_obj
  from jsonb_array_elements(coalesce(v_vip_levels, '[]'::jsonb)) as elem
  where elem->>'id' = v_tier_id
  limit 1;

  if v_tier_obj is null and v_tier_id = 'vip-1' then
    v_tier_obj := jsonb_build_object(
      'id', 'vip-1',
      'name', 'VIP 1',
      'requiredAmountMmk', 30000,
      'discountPercent', 1,
      'bonusAmountMmk', 5,
      'enabled', true
    );
  end if;

  if v_tier_obj is null then
    raise exception 'VIP level not found';
  end if;

  v_enabled := coalesce((v_tier_obj->>'enabled')::boolean, true);
  if not v_enabled then
    raise exception 'This VIP level is currently paused';
  end if;

  v_tier_name := coalesce(nullif(trim(v_tier_obj->>'name'), ''), v_tier_id);
  v_required := greatest(0, coalesce((v_tier_obj->>'requiredAmountMmk')::integer, 0));
  v_bonus := greatest(0, coalesce((v_tier_obj->>'bonusAmountMmk')::integer, 0));

  if v_bonus <= 0 then
    raise exception 'No bonus configured for this VIP level';
  end if;

  -- Strictly sum COMPLETED ('အတည်ပြုပြီး' / 'approved' / 'completed') orders only
  select coalesce(sum(total_amount), 0)::integer
  into v_total_spent
  from public.orders
  where status in ('အတည်ပြုပြီး', 'approved', 'completed')
    and (
      user_id = v_user_id
      or (p_user_phone is not null and length(trim(p_user_phone)) > 0 and user_phone = trim(p_user_phone))
      or (p_user_email is not null and length(trim(p_user_email)) > 0 and lower(user_email) = lower(trim(p_user_email)))
    );

  if v_total_spent < v_required then
    raise exception 'Completed order spend (%) has not reached required threshold (%)', v_total_spent, v_required;
  end if;

  v_claim_id := v_user_id || '::' || v_tier_id;

  insert into public.vip_claims (
    id, user_id, user_name, user_phone, user_email, tier_id, tier_name, bonus_amount
  )
  values (
    v_claim_id,
    v_user_id,
    nullif(trim(coalesce(p_user_name, '')), ''),
    nullif(trim(coalesce(p_user_phone, '')), ''),
    nullif(trim(coalesce(p_user_email, '')), ''),
    v_tier_id,
    v_tier_name,
    v_bonus
  )
  on conflict (user_id, tier_id) do nothing
  returning * into v_claim;

  if not found then
    raise exception 'Already claimed this VIP bonus';
  end if;

  update public.users_activity
  set wallet_balance = wallet_balance + v_bonus
  where user_id = v_user_id
  returning wallet_balance into v_new_balance;

  return jsonb_build_object(
    'claim', to_jsonb(v_claim),
    'bonus_amount', v_bonus,
    'wallet_balance', v_new_balance
  );
end;
$$;

-- Reject a pending order once, save admin note, and refund wallet atomically
create or replace function public.admin_reject_order_atomic(
  p_order_id text,
  p_admin_note text
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  update public.orders
  set status = 'ပယ်ဖျက်ပြီး',
      admin_note = coalesce(nullif(trim(p_admin_note), ''), 'Order ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။'),
      reviewed_by = coalesce(reviewed_by, 'admin_panel'),
      reviewed_at = now()
  where (id = p_order_id or order_code = p_order_id)
    and status in ('စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing')
  returning * into v_order;

  if not found then
    return null;
  end if;

  if v_order.user_id is not null and length(trim(v_order.user_id)) > 0 then
    update public.users_activity
    set wallet_balance = wallet_balance + v_order.total_amount
    where user_id = v_order.user_id;
  end if;

  return v_order;
end;
$$;

-- Telegram Bot Helper: Move Pending Order into Processing ('လုပ်ဆောင်နေပါသည်')
create or replace function public.telegram_process_order(
  p_order_identifier text,
  p_reviewer text default 'telegram_bot',
  p_chat_id text default null,
  p_message_id bigint default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  update public.orders
  set status = 'လုပ်ဆောင်နေပါသည်',
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = now(),
      telegram_chat_id = coalesce(nullif(trim(p_chat_id), ''), telegram_chat_id),
      telegram_message_id = coalesce(p_message_id, telegram_message_id)
  where (id = p_order_identifier or order_code = p_order_identifier)
    and status in ('စစ်ဆေးဆဲ', 'pending')
  returning * into v_order;

  return v_order;
end;
$$;

-- Telegram Bot Helper: Approve Order by id or order_code ('#0001') from pending or processing
create or replace function public.telegram_approve_order(
  p_order_identifier text,
  p_reviewer text default 'telegram_bot',
  p_admin_note text default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  update public.orders
  set status = 'အတည်ပြုပြီး',
      admin_note = coalesce(nullif(trim(p_admin_note), ''), admin_note),
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = now()
  where (id = p_order_identifier or order_code = p_order_identifier)
    and status in ('စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing')
  returning * into v_order;

  return v_order;
end;
$$;

-- Telegram Bot Helper: Reject & Refund Order by id or order_code ('#0001') from pending or processing
create or replace function public.telegram_reject_order(
  p_order_identifier text,
  p_admin_note text default null,
  p_reviewer text default 'telegram_bot'
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  update public.orders
  set status = 'ပယ်ဖျက်ပြီး',
      admin_note = coalesce(nullif(trim(p_admin_note), ''), 'Order ပယ်ဖျက်ပြီး Wallet ထဲသို့ ငွေပြန်အမ်းပြီးပါပြီ။'),
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = now()
  where (id = p_order_identifier or order_code = p_order_identifier)
    and status in ('စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing')
  returning * into v_order;

  if not found then
    return null;
  end if;

  if v_order.user_id is not null and length(trim(v_order.user_id)) > 0 then
    update public.users_activity
    set wallet_balance = wallet_balance + v_order.total_amount
    where user_id = v_order.user_id;
  end if;

  return v_order;
end;
$$;

-- Telegram Bot Helper: Save Telegram Chat & Message ID on Recharge row
create or replace function public.telegram_set_recharge_message(
  p_recharge_id text,
  p_chat_id text,
  p_message_id bigint
)
returns public.recharges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recharge public.recharges;
begin
  update public.recharges
  set telegram_chat_id = nullif(trim(p_chat_id), ''),
      telegram_message_id = p_message_id
  where id = p_recharge_id or recharge_code = p_recharge_id
  returning * into v_recharge;

  return v_recharge;
end;
$$;

-- Telegram Bot Helper: Approve Recharge by id or recharge_code ('RC-0001')
drop function if exists public.telegram_approve_recharge(text, text);
create or replace function public.telegram_approve_recharge(
  p_recharge_identifier text,
  p_reviewer text default 'telegram_bot',
  p_chat_id text default null,
  p_message_id bigint default null
)
returns public.recharges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recharge public.recharges;
begin
  update public.recharges
  set status = 'အတည်ပြုပြီး',
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = now(),
      telegram_chat_id = coalesce(nullif(trim(p_chat_id), ''), telegram_chat_id),
      telegram_message_id = coalesce(p_message_id, telegram_message_id)
  where (id = p_recharge_identifier or recharge_code = p_recharge_identifier)
    and status in ('စစ်ဆေးဆဲ', 'pending')
  returning * into v_recharge;

  if not found then
    return null;
  end if;

  if v_recharge.user_id is not null and length(trim(v_recharge.user_id)) > 0 then
    update public.users_activity
    set wallet_balance = wallet_balance + v_recharge.amount
    where user_id = v_recharge.user_id;
  end if;

  return v_recharge;
end;
$$;

-- Telegram Bot Helper: Reject Recharge by id or recharge_code ('RC-0001')
drop function if exists public.telegram_reject_recharge(text, text, text);
create or replace function public.telegram_reject_recharge(
  p_recharge_identifier text,
  p_admin_note text default null,
  p_reviewer text default 'telegram_bot',
  p_chat_id text default null,
  p_message_id bigint default null
)
returns public.recharges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recharge public.recharges;
begin
  update public.recharges
  set status = 'ပယ်ဖျက်ပြီး',
      admin_note = coalesce(nullif(trim(p_admin_note), ''), 'ငွေဖြည့်သွင်းမှု အချက်အလက် မကိုက်ညီပါသဖြင့် ပယ်ဖျက်ထားပါသည်။'),
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = now(),
      telegram_chat_id = coalesce(nullif(trim(p_chat_id), ''), telegram_chat_id),
      telegram_message_id = coalesce(p_message_id, telegram_message_id)
  where (id = p_recharge_identifier or recharge_code = p_recharge_identifier)
    and status in ('စစ်ဆေးဆဲ', 'pending')
  returning * into v_recharge;

  return v_recharge;
end;
$$;

-- Telegram Bot Helper: Update Admin Note via Reply to Bot Message (matches id, recharge_code, or telegram_message_id)
create or replace function public.telegram_update_recharge_note(
  p_recharge_identifier text default null,
  p_admin_note text default null,
  p_reviewer text default 'telegram_bot',
  p_reply_to_message_id bigint default null
)
returns public.recharges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recharge public.recharges;
  v_note text := nullif(trim(coalesce(p_admin_note, '')), '');
begin
  if v_note is null then
    return null;
  end if;

  update public.recharges
  set status = case
        when status in ('စစ်ဆေးဆဲ', 'pending') then 'ပယ်ဖျက်ပြီး'
        else status
      end,
      admin_note = v_note,
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = coalesce(reviewed_at, now())
  where (
    (p_recharge_identifier is not null and (id = p_recharge_identifier or recharge_code = p_recharge_identifier))
    or (p_reply_to_message_id is not null and telegram_message_id = p_reply_to_message_id)
  )
  returning * into v_recharge;

  return v_recharge;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. ROW LEVEL SECURITY (RLS) POLICIES
--    Initial anon-key-compatible policies for direct frontend access.
--    Telegram bots using SUPABASE_SERVICE_ROLE_KEY bypass RLS automatically.
-- ----------------------------------------------------------------------------

alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.users_activity enable row level security;
alter table public.orders enable row level security;
alter table public.recharges enable row level security;
alter table public.shop_settings enable row level security;
alter table public.vip_claims enable row level security;

-- Table & Function Grants for Supabase PostgREST roles
grant usage on schema public to anon, authenticated;
grant usage, select on sequence public.order_code_seq, public.recharge_code_seq to anon, authenticated;
grant select, insert, update, delete on public.products to anon, authenticated;
grant select, insert, update on public.profiles to anon, authenticated;
grant select, insert, update on public.users_activity to anon, authenticated;
grant select, insert, update on public.orders to anon, authenticated;
grant select, insert, update on public.recharges to anon, authenticated;
grant select, insert, update on public.shop_settings to anon, authenticated;
grant select, insert, delete on public.vip_claims to anon, authenticated;
grant execute on function public.next_order_code() to anon, authenticated;
grant execute on function public.next_recharge_code() to anon, authenticated;
grant execute on function public.check_account_exists(text, text) to anon, authenticated;
grant execute on function public.resolve_email_by_phone(text) to anon, authenticated;
grant execute on function public.claim_vip_bonus_atomic(text, text, text, text, text) to anon, authenticated;
grant execute on function public.telegram_set_recharge_message(text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_approve_recharge(text, text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_reject_recharge(text, text, text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_update_recharge_note(text, text, text, bigint) to anon, authenticated;

-- PRODUCTS: Public read + anon/authenticated admin writes
drop policy if exists "Public read products" on public.products;
create policy "Public read products"
  on public.products for select to anon, authenticated using (true);

drop policy if exists "Anon insert products" on public.products;
create policy "Anon insert products"
  on public.products for insert to anon, authenticated with check (true);

drop policy if exists "Anon update products" on public.products;
create policy "Anon update products"
  on public.products for update to anon, authenticated using (true) with check (true);

drop policy if exists "Anon delete products" on public.products;
create policy "Anon delete products"
  on public.products for delete to anon, authenticated using (true);

-- PROFILES: Authenticated users manage their own profile row
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select to authenticated using (auth.uid() = id);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
  on public.profiles for insert to authenticated with check (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- USERS ACTIVITY
drop policy if exists "Allow anon read users_activity" on public.users_activity;
create policy "Allow anon read users_activity"
  on public.users_activity for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert users_activity" on public.users_activity;
create policy "Allow anon insert users_activity"
  on public.users_activity for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update users_activity" on public.users_activity;
create policy "Allow anon update users_activity"
  on public.users_activity for update to anon, authenticated using (true) with check (true);

-- ORDERS
drop policy if exists "Allow anon read orders" on public.orders;
create policy "Allow anon read orders"
  on public.orders for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert orders" on public.orders;
create policy "Allow anon insert orders"
  on public.orders for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update orders" on public.orders;
create policy "Allow anon update orders"
  on public.orders for update to anon, authenticated using (true) with check (true);

-- RECHARGES
drop policy if exists "Allow anon read recharges" on public.recharges;
create policy "Allow anon read recharges"
  on public.recharges for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert recharges" on public.recharges;
create policy "Allow anon insert recharges"
  on public.recharges for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update recharges" on public.recharges;
create policy "Allow anon update recharges"
  on public.recharges for update to anon, authenticated using (true) with check (true);

-- SHOP SETTINGS
drop policy if exists "Allow anon read shop_settings" on public.shop_settings;
create policy "Allow anon read shop_settings"
  on public.shop_settings for select to anon, authenticated using (true);

drop policy if exists "Allow anon upsert shop_settings" on public.shop_settings;
create policy "Allow anon upsert shop_settings"
  on public.shop_settings for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update shop_settings" on public.shop_settings;
create policy "Allow anon update shop_settings"
  on public.shop_settings for update to anon, authenticated using (true) with check (true);

-- VIP CLAIMS
drop policy if exists "Allow anon read vip_claims" on public.vip_claims;
create policy "Allow anon read vip_claims"
  on public.vip_claims for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert vip_claims" on public.vip_claims;
create policy "Allow anon insert vip_claims"
  on public.vip_claims for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon delete vip_claims" on public.vip_claims;
create policy "Allow anon delete vip_claims"
  on public.vip_claims for delete to anon, authenticated using (true);

-- ----------------------------------------------------------------------------
-- 9. SUPABASE STORAGE BUCKET ('receipts') & POLICIES
--    Allows customers to upload KPay / WavePay payment slip images and view them.
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  true,
  10485760, -- 10 MB max per upload
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

drop policy if exists "Public read receipts bucket" on storage.objects;
create policy "Public read receipts bucket"
  on storage.objects for select to public
  using (bucket_id = 'receipts');

drop policy if exists "Anon upload receipts bucket" on storage.objects;
create policy "Anon upload receipts bucket"
  on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'receipts');

drop policy if exists "Anon update receipts bucket" on storage.objects;
create policy "Anon update receipts bucket"
  on storage.objects for update to anon, authenticated
  using (bucket_id = 'receipts') with check (bucket_id = 'receipts');

-- ----------------------------------------------------------------------------
-- 10. ENABLE SUPABASE REALTIME FOR ORDERS & RECHARGES
-- ----------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object or undefined_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.recharges;
exception when duplicate_object or undefined_object then
  null;
end $$;
