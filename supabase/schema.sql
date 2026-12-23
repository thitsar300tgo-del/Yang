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
  player_name text,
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
alter table public.orders add column if not exists player_name text;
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
-- 6C. BANNED USERS TABLE (Account Ban Enforcement by User ID, Email, or Phone)
-- ----------------------------------------------------------------------------
create table if not exists public.banned_users (
  id text primary key,
  user_id text,
  email text,
  phone text,
  user_name text,
  reason text not null default 'Suspicious activity detected',
  banned_by text not null default 'admin',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_banned_users_active_user_id
  on public.banned_users (user_id)
  where is_active = true and user_id is not null;

create index if not exists idx_banned_users_active_phone
  on public.banned_users (phone)
  where is_active = true and phone is not null;

create index if not exists idx_banned_users_active_email_lower
  on public.banned_users (lower(email))
  where is_active = true and email is not null;

drop trigger if exists trg_banned_users_updated_at on public.banned_users;
create trigger trg_banned_users_updated_at
  before update on public.banned_users
  for each row execute function public.set_updated_at();

create or replace function public.check_my_ban_status(
  p_user_id text default null,
  p_phone text default null,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text := nullif(trim(coalesce(p_user_id, '')), '');
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_jwt_email text := nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '');
  v_jwt_phone text := nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), '');
  v_ban public.banned_users;
begin
  if v_user_id is null and v_phone is null and v_email is null and v_jwt_email is null and v_jwt_phone is null then
    return jsonb_build_object('banned', false, 'ban', null);
  end if;

  select *
  into v_ban
  from public.banned_users b
  where b.is_active = true
    and (
      (v_user_id is not null and b.user_id = v_user_id)
      or (v_phone is not null and b.phone = v_phone)
      or (v_jwt_phone is not null and b.phone = v_jwt_phone)
      or (v_email is not null and lower(b.email) = v_email)
      or (v_jwt_email is not null and lower(b.email) = v_jwt_email)
    )
  order by b.created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('banned', false, 'ban', null);
  end if;

  return jsonb_build_object(
    'banned', true,
    'ban', jsonb_build_object(
      'id', v_ban.id,
      'user_id', v_ban.user_id,
      'email', v_ban.email,
      'phone', v_ban.phone,
      'user_name', v_ban.user_name,
      'reason', v_ban.reason,
      'banned_by', v_ban.banned_by,
      'is_active', v_ban.is_active,
      'created_at', v_ban.created_at,
      'updated_at', v_ban.updated_at
    )
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 6D. USER WARNINGS TABLE (Customer 1st / 2nd Final Warning System)
-- ----------------------------------------------------------------------------
create table if not exists public.user_warnings (
  id text primary key,
  user_id text,
  email text,
  phone text,
  user_name text,
  warning_level integer not null default 1 check (warning_level in (1, 2)),
  reason text not null default 'ပြေစာမှားယွင်းတင်ခြင်း / မသမာမှု သံသယရှိခြင်း',
  custom_message text,
  sent_by text not null default 'admin_panel',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_warnings_active_user_id
  on public.user_warnings (user_id)
  where is_active = true and user_id is not null;

create index if not exists idx_user_warnings_active_phone
  on public.user_warnings (phone)
  where is_active = true and phone is not null;

create index if not exists idx_user_warnings_active_email_lower
  on public.user_warnings (lower(email))
  where is_active = true and email is not null;

drop trigger if exists trg_user_warnings_updated_at on public.user_warnings;
create trigger trg_user_warnings_updated_at
  before update on public.user_warnings
  for each row execute function public.set_updated_at();

create or replace function public.get_my_warnings(
  p_user_id text default null,
  p_phone text default null,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id text := nullif(trim(coalesce(p_user_id, '')), '');
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_jwt_email text := nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '');
  v_jwt_phone text := nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), '');
  v_rows jsonb := '[]'::jsonb;
begin
  if v_user_id is null and v_phone is null and v_email is null and v_jwt_email is null and v_jwt_phone is null then
    return jsonb_build_object('warnings', '[]'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', w.id,
        'user_id', w.user_id,
        'email', w.email,
        'phone', w.phone,
        'user_name', w.user_name,
        'warning_level', w.warning_level,
        'reason', w.reason,
        'custom_message', w.custom_message,
        'sent_by', w.sent_by,
        'is_active', w.is_active,
        'created_at', w.created_at,
        'updated_at', w.updated_at
      )
      order by w.warning_level desc, w.created_at desc
    ),
    '[]'::jsonb
  )
  into v_rows
  from public.user_warnings w
  where w.is_active = true
    and (
      (v_user_id is not null and w.user_id = v_user_id)
      or (v_phone is not null and w.phone = v_phone)
      or (v_jwt_phone is not null and w.phone = v_jwt_phone)
      or (v_email is not null and lower(w.email) = v_email)
      or (v_jwt_email is not null and lower(w.email) = v_jwt_email)
    );

  return jsonb_build_object('warnings', v_rows);
end;
$$;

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
  v_ban_reason text;
  v_clean_uid text := nullif(trim(coalesce(p_user_id, '')), '');
  v_clean_phone text := nullif(trim(coalesce(p_user_phone, '')), '');
  v_clean_email text := nullif(lower(trim(coalesce(p_user_email, ''))), '');
  v_jwt_email text := nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '');
begin
  if p_total_amount < 0 or p_quantity <= 0 then
    raise exception 'Invalid order quantity or amount';
  end if;

  select b.reason into v_ban_reason
  from public.banned_users b
  where b.is_active = true
    and (
      (v_clean_uid is not null and b.user_id = v_clean_uid)
      or (v_clean_phone is not null and b.phone = v_clean_phone)
      or (v_clean_email is not null and lower(b.email) = v_clean_email)
      or (v_jwt_email is not null and lower(b.email) = v_jwt_email)
    )
  limit 1;

  if found then
    raise exception 'ACCOUNT_BANNED: %', coalesce(nullif(trim(v_ban_reason), ''), 'Suspicious activity detected');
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

-- Submit a pending recharge request safely (returns generated recharge_code)
create or replace function public.submit_recharge_request(
  p_id text,
  p_user_id text default null,
  p_user_name text default null,
  p_user_phone text default null,
  p_user_email text default null,
  p_payment_method text default '',
  p_account_number text default '',
  p_amount integer default 0,
  p_receipt_url text default null,
  p_receipt_name text default null
)
returns public.recharges
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recharge public.recharges;
  v_clean_id text := trim(coalesce(p_id, ''));
  v_clean_method text := trim(coalesce(p_payment_method, ''));
  v_clean_account text := trim(coalesce(p_account_number, ''));
  v_clean_uid text := nullif(trim(coalesce(p_user_id, '')), '');
  v_clean_phone text := nullif(trim(coalesce(p_user_phone, '')), '');
  v_clean_email text := nullif(lower(trim(coalesce(p_user_email, ''))), '');
  v_auth_email text := nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '');
  v_ban_reason text;
begin
  if length(v_clean_id) = 0 then
    raise exception 'Missing recharge ID';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Recharge amount must be positive';
  end if;
  if length(v_clean_method) = 0 or length(v_clean_account) = 0 then
    raise exception 'Payment method and account number are required';
  end if;

  select b.reason into v_ban_reason
  from public.banned_users b
  where b.is_active = true
    and (
      (v_clean_uid is not null and b.user_id = v_clean_uid)
      or (v_clean_phone is not null and b.phone = v_clean_phone)
      or (v_clean_email is not null and lower(b.email) = v_clean_email)
      or (v_auth_email is not null and lower(b.email) = v_auth_email)
    )
  limit 1;

  if found then
    raise exception 'ACCOUNT_BANNED: %', coalesce(nullif(trim(v_ban_reason), ''), 'Suspicious activity detected');
  end if;

  insert into public.recharges (
    id, user_id, user_name, user_phone, user_email,
    payment_method, account_number, amount,
    receipt_url, receipt_name, status
  )
  values (
    v_clean_id,
    nullif(trim(coalesce(p_user_id, '')), ''),
    nullif(trim(coalesce(p_user_name, '')), ''),
    nullif(trim(coalesce(p_user_phone, '')), ''),
    coalesce(v_auth_email, nullif(lower(trim(coalesce(p_user_email, ''))), '')),
    v_clean_method,
    v_clean_account,
    p_amount,
    nullif(trim(coalesce(p_receipt_url, '')), ''),
    nullif(trim(coalesce(p_receipt_name, '')), ''),
    'စစ်ဆေးဆဲ'
  )
  returning * into v_recharge;

  return v_recharge;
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

  if (
    (v_recharge.user_id is not null and length(trim(v_recharge.user_id)) > 0)
    or (v_recharge.user_phone is not null and length(trim(v_recharge.user_phone)) > 0)
    or (v_recharge.user_email is not null and length(trim(v_recharge.user_email)) > 0)
  ) then
    update public.users_activity
    set wallet_balance = wallet_balance + v_recharge.amount
    where (v_recharge.user_id is not null and length(trim(v_recharge.user_id)) > 0 and user_id = trim(v_recharge.user_id))
       or (v_recharge.user_phone is not null and length(trim(v_recharge.user_phone)) > 0 and (
         phone_number = regexp_replace(trim(v_recharge.user_phone), '[^0-9]', '', 'g')
         or user_id = 'usr_' || regexp_replace(trim(v_recharge.user_phone), '[^0-9]', '', 'g')
       ))
       or (v_recharge.user_email is not null and length(trim(v_recharge.user_email)) > 0 and lower(email) = lower(trim(v_recharge.user_email)));
  end if;

  return v_recharge;
end;
$$;

-- Reject a pending recharge once with admin note
create or replace function public.admin_reject_recharge_atomic(
  p_recharge_id text,
  p_admin_note text default null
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
      reviewed_by = coalesce(reviewed_by, 'admin_panel'),
      reviewed_at = now()
  where (id = p_recharge_id or recharge_code = p_recharge_id)
    and status in ('စစ်ဆေးဆဲ', 'pending')
  returning * into v_recharge;

  return v_recharge;
end;
$$;

-- Approve a pending/processing order cleanly
create or replace function public.admin_approve_order_atomic(p_order_id text)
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
      reviewed_by = 'admin_panel',
      reviewed_at = now()
  where (id = p_order_id or order_code = p_order_id)
    and status in ('စစ်ဆေးဆဲ', 'လုပ်ဆောင်နေပါသည်', 'pending', 'processing')
  returning * into v_order;

  return v_order;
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
  v_ban_reason text;
  v_clean_phone text := nullif(trim(coalesce(p_user_phone, '')), '');
  v_clean_email text := nullif(lower(trim(coalesce(p_user_email, ''))), '');
  v_jwt_email text := nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '');
begin
  if length(v_user_id) = 0 or length(v_tier_id) = 0 then
    raise exception 'Missing user or VIP tier ID';
  end if;

  select b.reason into v_ban_reason
  from public.banned_users b
  where b.is_active = true
    and (
      b.user_id = v_user_id
      or (v_clean_phone is not null and b.phone = v_clean_phone)
      or (v_clean_email is not null and lower(b.email) = v_clean_email)
      or (v_jwt_email is not null and lower(b.email) = v_jwt_email)
    )
  limit 1;

  if found then
    raise exception 'ACCOUNT_BANNED: %', coalesce(nullif(trim(v_ban_reason), ''), 'Suspicious activity detected');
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

  if (
    (v_order.user_id is not null and length(trim(v_order.user_id)) > 0)
    or (v_order.user_phone is not null and length(trim(v_order.user_phone)) > 0)
    or (v_order.user_email is not null and length(trim(v_order.user_email)) > 0)
  ) then
    update public.users_activity
    set wallet_balance = wallet_balance + v_order.total_amount
    where (v_order.user_id is not null and length(trim(v_order.user_id)) > 0 and user_id = trim(v_order.user_id))
       or (v_order.user_phone is not null and length(trim(v_order.user_phone)) > 0 and (
         phone_number = regexp_replace(trim(v_order.user_phone), '[^0-9]', '', 'g')
         or user_id = 'usr_' || regexp_replace(trim(v_order.user_phone), '[^0-9]', '', 'g')
       ))
       or (v_order.user_email is not null and length(trim(v_order.user_email)) > 0 and lower(email) = lower(trim(v_order.user_email)));
  end if;

  return v_order;
end;
$$;

-- Telegram Bot Helper: Save Telegram Chat & Message ID on Order row
create or replace function public.telegram_set_order_message(
  p_order_id text,
  p_chat_id text,
  p_message_id bigint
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
  set telegram_chat_id = nullif(trim(p_chat_id), ''),
      telegram_message_id = p_message_id
  where id = p_order_id or order_code = p_order_id
  returning * into v_order;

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

-- Telegram Bot Helper: Update Admin Note via Reply to Order Bot Message
create or replace function public.telegram_update_order_note(
  p_order_identifier text default null,
  p_admin_note text default null,
  p_reviewer text default 'telegram_bot',
  p_reply_to_message_id bigint default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_note text := nullif(trim(coalesce(p_admin_note, '')), '');
begin
  if v_note is null then
    return null;
  end if;

  update public.orders
  set admin_note = v_note,
      reviewed_by = coalesce(nullif(trim(p_reviewer), ''), 'telegram_bot'),
      reviewed_at = coalesce(reviewed_at, now())
  where (
    (p_order_identifier is not null and (id = p_order_identifier or order_code = p_order_identifier))
    or (p_reply_to_message_id is not null and telegram_message_id = p_reply_to_message_id)
  )
  returning * into v_order;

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
-- 8. ROW LEVEL SECURITY (RLS) POLICIES (Per-User Isolation & Admin Service Role)
--    Customers only read/create their own orders & recharges.
--    Admin Panel & Telegram Bot routes use SUPABASE_SERVICE_ROLE_KEY or SECURITY DEFINER RPCs.
-- ----------------------------------------------------------------------------

alter table public.products enable row level security;
alter table public.profiles enable row level security;
alter table public.users_activity enable row level security;
alter table public.orders enable row level security;
alter table public.recharges enable row level security;
alter table public.shop_settings enable row level security;
alter table public.vip_claims enable row level security;
alter table public.banned_users enable row level security;
alter table public.user_warnings enable row level security;

-- Table & Function Grants for Supabase PostgREST roles
grant usage on schema public to anon, authenticated;
grant usage, select on sequence public.order_code_seq, public.recharge_code_seq to anon, authenticated;
grant select, insert, update, delete on public.products to anon, authenticated;
grant select, insert, update on public.profiles to anon, authenticated;
grant select, insert, update on public.users_activity to anon, authenticated;
grant select, insert on public.orders to anon, authenticated;
grant select, insert on public.recharges to anon, authenticated;
grant select, insert, update on public.shop_settings to anon, authenticated;
grant select, insert on public.vip_claims to authenticated;
grant select on public.banned_users to authenticated;
grant select on public.user_warnings to authenticated;

grant execute on function public.next_order_code() to anon, authenticated;
grant execute on function public.next_recharge_code() to anon, authenticated;
grant execute on function public.check_account_exists(text, text) to anon, authenticated;
grant execute on function public.resolve_email_by_phone(text) to anon, authenticated;
grant execute on function public.check_my_ban_status(text, text, text) to anon, authenticated;
grant execute on function public.get_my_warnings(text, text, text) to anon, authenticated;
grant execute on function public.place_order_atomic(
  text, text, text, text, text, text, text, text, text, text, text, text,
  integer, integer, integer, integer, numeric, integer, text
) to anon, authenticated;
grant execute on function public.submit_recharge_request(
  text, text, text, text, text, text, text, integer, text, text
) to anon, authenticated;
grant execute on function public.admin_approve_recharge_atomic(text) to anon, authenticated;
grant execute on function public.admin_reject_recharge_atomic(text, text) to anon, authenticated;
grant execute on function public.admin_approve_order_atomic(text) to anon, authenticated;
grant execute on function public.admin_reject_order_atomic(text, text) to anon, authenticated;
grant execute on function public.claim_vip_bonus_atomic(text, text, text, text, text) to anon, authenticated;
grant execute on function public.telegram_set_order_message(text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_process_order(text, text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_approve_order(text, text, text) to anon, authenticated;
grant execute on function public.telegram_reject_order(text, text, text) to anon, authenticated;
grant execute on function public.telegram_update_order_note(text, text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_set_recharge_message(text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_approve_recharge(text, text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_reject_recharge(text, text, text, text, bigint) to anon, authenticated;
grant execute on function public.telegram_update_recharge_note(text, text, text, bigint) to anon, authenticated;

-- PRODUCTS: Public read + admin writes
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

-- PROFILES: Authenticated users manage only their own profile row
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles for select to authenticated using (auth.uid() = id);

drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users insert own profile"
  on public.profiles for insert to authenticated with check (auth.uid() = id);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- USERS ACTIVITY: Authenticated users access only their own wallet/activity row
drop policy if exists "Allow anon read users_activity" on public.users_activity;
drop policy if exists "Users read own activity" on public.users_activity;
create policy "Users read own activity"
  on public.users_activity for select to authenticated
  using (
    nullif(lower(trim(coalesce(email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(phone_number, '')), '') is not null
      and nullif(trim(coalesce(phone_number, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
    or (
      nullif(trim(coalesce(user_id, '')), '') is not null
      and (
        trim(user_id) = auth.uid()::text
        or (
          coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          ) is not null
          and trim(user_id) = 'usr_' || coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          )
        )
      )
    )
  );

drop policy if exists "Allow anon insert users_activity" on public.users_activity;
drop policy if exists "Users insert own activity" on public.users_activity;
create policy "Users insert own activity"
  on public.users_activity for insert to authenticated
  with check (
    nullif(lower(trim(coalesce(email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(phone_number, '')), '') is not null
      and nullif(trim(coalesce(phone_number, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
  );

drop policy if exists "Allow anon update users_activity" on public.users_activity;
drop policy if exists "Users update own activity" on public.users_activity;
create policy "Users update own activity"
  on public.users_activity for update to authenticated
  using (
    nullif(lower(trim(coalesce(email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(phone_number, '')), '') is not null
      and nullif(trim(coalesce(phone_number, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
  )
  with check (
    nullif(lower(trim(coalesce(email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(phone_number, '')), '') is not null
      and nullif(trim(coalesce(phone_number, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
  );

-- ORDERS: Strict per-customer isolation (customers ONLY view their own orders across ALL statuses & insert pending orders)
drop policy if exists "Allow anon read orders" on public.orders;
drop policy if exists "Users read own orders" on public.orders;
create policy "Users read own orders"
  on public.orders for select to authenticated
  using (
    nullif(lower(trim(coalesce(user_email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(user_phone, '')), '') is not null
      and nullif(trim(coalesce(user_phone, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
    or (
      nullif(trim(coalesce(user_id, '')), '') is not null
      and (
        trim(user_id) = auth.uid()::text
        or (
          coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          ) is not null
          and trim(user_id) = 'usr_' || coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          )
        )
      )
    )
  );

drop policy if exists "Allow anon insert orders" on public.orders;
drop policy if exists "Customers insert own pending orders" on public.orders;
create policy "Customers insert own pending orders"
  on public.orders for insert to anon, authenticated
  with check (
    id is not null
    and length(trim(id)) > 0
    and quantity > 0
    and total_amount >= 0
    and status in ('စစ်ဆေးဆဲ', 'pending')
    and (
      auth.role() <> 'authenticated'
      or nullif(trim(coalesce(user_email, '')), '') is null
      or lower(trim(user_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    )
    and not exists (
      select 1
      from public.banned_users b
      where b.is_active = true
        and (
          (nullif(trim(coalesce(orders.user_id, '')), '') is not null and b.user_id = trim(orders.user_id))
          or (nullif(trim(coalesce(orders.user_phone, '')), '') is not null and b.phone = trim(orders.user_phone))
          or (nullif(lower(trim(coalesce(orders.user_email, ''))), '') is not null and lower(b.email) = lower(trim(orders.user_email)))
          or (nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '') is not null and lower(b.email) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
        )
    )
  );

drop policy if exists "Allow anon update orders" on public.orders;

-- RECHARGES: Strict per-customer isolation (customers ONLY view their own recharges across ALL statuses & submit pending deposits)
drop policy if exists "Allow anon read recharges" on public.recharges;
drop policy if exists "Users read own recharges" on public.recharges;
create policy "Users read own recharges"
  on public.recharges for select to authenticated
  using (
    nullif(lower(trim(coalesce(user_email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(user_phone, '')), '') is not null
      and nullif(trim(coalesce(user_phone, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
    or (
      nullif(trim(coalesce(user_id, '')), '') is not null
      and (
        trim(user_id) = auth.uid()::text
        or (
          coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          ) is not null
          and trim(user_id) = 'usr_' || coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          )
        )
      )
    )
  );

drop policy if exists "Allow anon insert recharges" on public.recharges;
drop policy if exists "Customers submit pending recharges" on public.recharges;
create policy "Customers submit pending recharges"
  on public.recharges for insert to anon, authenticated
  with check (
    id is not null
    and length(trim(id)) > 0
    and amount > 0
    and length(trim(payment_method)) > 0
    and length(trim(account_number)) > 0
    and status in ('စစ်ဆေးဆဲ', 'pending')
    and (
      auth.role() <> 'authenticated'
      or nullif(trim(coalesce(user_email, '')), '') is null
      or lower(trim(user_email)) = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
    )
    and not exists (
      select 1
      from public.banned_users b
      where b.is_active = true
        and (
          (nullif(trim(coalesce(recharges.user_id, '')), '') is not null and b.user_id = trim(recharges.user_id))
          or (nullif(trim(coalesce(recharges.user_phone, '')), '') is not null and b.phone = trim(recharges.user_phone))
          or (nullif(lower(trim(coalesce(recharges.user_email, ''))), '') is not null and lower(b.email) = lower(trim(recharges.user_email)))
          or (nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '') is not null and lower(b.email) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
        )
    )
  );

drop policy if exists "Allow anon update recharges" on public.recharges;

-- SHOP SETTINGS: Storefront read + admin settings sync
drop policy if exists "Allow anon read shop_settings" on public.shop_settings;
create policy "Allow anon read shop_settings"
  on public.shop_settings for select to anon, authenticated using (true);

drop policy if exists "Allow anon upsert shop_settings" on public.shop_settings;
create policy "Allow anon upsert shop_settings"
  on public.shop_settings for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update shop_settings" on public.shop_settings;
create policy "Allow anon update shop_settings"
  on public.shop_settings for update to anon, authenticated using (true) with check (true);

-- VIP CLAIMS: Authenticated users read/insert only their own VIP bonus claims
drop policy if exists "Allow anon read vip_claims" on public.vip_claims;
drop policy if exists "Users read own vip_claims" on public.vip_claims;
create policy "Users read own vip_claims"
  on public.vip_claims for select to authenticated
  using (
    nullif(lower(trim(coalesce(user_email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(user_phone, '')), '') is not null
      and nullif(trim(coalesce(user_phone, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
    or (
      nullif(trim(coalesce(user_id, '')), '') is not null
      and (
        trim(user_id) = auth.uid()::text
        or (
          coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          ) is not null
          and trim(user_id) = 'usr_' || coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          )
        )
      )
    )
  );

drop policy if exists "Allow anon insert vip_claims" on public.vip_claims;
drop policy if exists "Users insert own vip_claims" on public.vip_claims;
create policy "Users insert own vip_claims"
  on public.vip_claims for insert to authenticated
  with check (
    nullif(lower(trim(coalesce(user_email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(user_phone, '')), '') is not null
      and nullif(trim(coalesce(user_phone, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
  );

drop policy if exists "Allow anon delete vip_claims" on public.vip_claims;

-- BANNED USERS: Authenticated users can read ONLY their own ban record; Admin reads/writes via service role
drop policy if exists "Users read own ban status" on public.banned_users;
create policy "Users read own ban status"
  on public.banned_users for select to authenticated
  using (
    nullif(lower(trim(coalesce(email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(phone, '')), '') is not null
      and nullif(trim(coalesce(phone, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
    or (
      nullif(trim(coalesce(user_id, '')), '') is not null
      and (
        trim(user_id) = auth.uid()::text
        or (
          coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          ) is not null
          and trim(user_id) = 'usr_' || coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          )
        )
      )
    )
  );

-- USER WARNINGS: Authenticated users can read ONLY their own warnings; Admin reads/writes via service role
drop policy if exists "Users read own warnings" on public.user_warnings;
create policy "Users read own warnings"
  on public.user_warnings for select to authenticated
  using (
    nullif(lower(trim(coalesce(email, ''))), '') = nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    or (
      nullif(trim(coalesce(phone, '')), '') is not null
      and nullif(trim(coalesce(phone, '')), '') = coalesce(
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
        nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
      )
    )
    or (
      nullif(trim(coalesce(user_id, '')), '') is not null
      and (
        trim(user_id) = auth.uid()::text
        or (
          coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          ) is not null
          and trim(user_id) = 'usr_' || coalesce(
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'normalized_phone', '')), ''),
            nullif(trim(coalesce(auth.jwt() -> 'user_metadata' ->> 'phone_number', '')), '')
          )
        )
      )
    )
  );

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
-- 10. ENABLE SUPABASE REALTIME FOR ORDERS, RECHARGES, WARNINGS, BANS & VIP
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

do $$
begin
  alter publication supabase_realtime add table public.user_warnings;
exception when duplicate_object or undefined_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.banned_users;
exception when duplicate_object or undefined_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.vip_claims;
exception when duplicate_object or undefined_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.users_activity;
exception when duplicate_object or undefined_object then
  null;
end $$;

-- ----------------------------------------------------------------------------
-- 11. REFERRAL CODE & LINK SYSTEM (သူငယ်ချင်း မိတ်ဆက်ကုတ်)
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists referral_code text,
  add column if not exists referred_by text;

alter table public.users_activity
  add column if not exists referral_code text,
  add column if not exists referred_by text;

alter table public.shop_settings
  add column if not exists referral_reward_mmk integer not null default 1000,
  add column if not exists referral_min_order_mmk integer not null default 5000;

create or replace function public.generate_unique_referral_code()
returns text
language plpgsql
as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_i integer;
  v_tries integer := 0;
begin
  loop
    v_tries := v_tries + 1;
    v_code := 'YY-';
    for v_i in 1..4 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    end loop;
    if not exists (
      select 1 from public.profiles where referral_code = v_code
    ) and not exists (
      select 1 from public.users_activity where referral_code = v_code
    ) then
      return v_code;
    end if;
    if v_tries >= 40 then
      return 'YY-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    end if;
  end loop;
end $$;

-- Backfill existing rows with unique YY-XXXX codes
do $$
declare
  r record;
  v_code text;
begin
  for r in select id from public.profiles where referral_code is null or trim(referral_code) = '' loop
    v_code := public.generate_unique_referral_code();
    update public.profiles set referral_code = v_code where id = r.id;
  end loop;

  for r in select user_id, email, phone_number from public.users_activity where referral_code is null or trim(referral_code) = '' loop
    select p.referral_code into v_code
    from public.profiles p
    where (r.email is not null and lower(p.email) = lower(r.email))
       or (r.phone_number is not null and p.phone_number = r.phone_number)
    limit 1;
    if v_code is null or trim(v_code) = '' then
      v_code := public.generate_unique_referral_code();
    end if;
    update public.users_activity set referral_code = v_code where user_id = r.user_id;
  end loop;
end $$;

create unique index if not exists idx_profiles_referral_code_unique
  on public.profiles (referral_code)
  where referral_code is not null;

create unique index if not exists idx_users_activity_referral_code_unique
  on public.users_activity (referral_code)
  where referral_code is not null;

create table if not exists public.referrals (
  id text primary key,
  referrer_id text not null,
  referrer_name text,
  referrer_code text,
  referred_user_id text not null unique,
  referred_user_name text,
  referred_user_phone text,
  reward_amount integer not null default 0 check (reward_amount >= 0),
  status text not null default 'pending' check (status in ('pending', 'credited')),
  qualifying_type text,
  qualifying_ref text,
  qualifying_amount integer,
  created_at timestamptz not null default now(),
  credited_at timestamptz
);

create index if not exists idx_referrals_referrer_id
  on public.referrals (referrer_id, created_at desc);

create index if not exists idx_referrals_status
  on public.referrals (status, created_at desc);

create table if not exists public.wallet_history (
  id text primary key,
  user_id text not null,
  amount_mmk integer not null,
  entry_type text not null,
  description text not null,
  reference_id text,
  created_at timestamptz not null default now()
);

create index if not exists idx_wallet_history_user_id
  on public.wallet_history (user_id, created_at desc);

alter table public.referrals enable row level security;
alter table public.wallet_history enable row level security;

grant select on public.referrals to authenticated;
grant select on public.wallet_history to authenticated;

drop policy if exists "Users read own referrals" on public.referrals;
create policy "Users read own referrals"
  on public.referrals for select to authenticated
  using (referrer_id = auth.uid()::text or referred_user_id = auth.uid()::text);

drop policy if exists "Users read own wallet history" on public.wallet_history;
create policy "Users read own wallet history"
  on public.wallet_history for select to authenticated
  using (user_id = auth.uid()::text);

-- Atomic helper RPC: Credit referral bonus when a referred user completes first qualifying order/recharge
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

    insert into public.wallet_history (id, user_id, amount_mmk, entry_type, description, reference_id)
    values (
      'wh-ref-' || v_ref.id,
      v_ref.referrer_id,
      v_ref.reward_amount,
      'referral_bonus',
      'Referral Bonus (' || coalesce(v_ref.referred_user_name, 'Friend') || ')',
      v_ref.id
    )
    on conflict (id) do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'referral_id', v_ref.id,
    'referrer_id', v_ref.referrer_id,
    'reward_amount', v_ref.reward_amount
  );
end $$;

do $$
begin
  alter publication supabase_realtime add table public.referrals;
exception when duplicate_object or undefined_object then
  null;
end $$;

