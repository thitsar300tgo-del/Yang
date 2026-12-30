-- Performance indexes for fast order & recharge submission and history loading
-- Apply manually in Supabase SQL Editor (idempotent; safe to re-run).

create index if not exists idx_orders_user_created
  on public.orders (user_id, created_at desc);

create index if not exists idx_recharges_user_created
  on public.recharges (user_id, created_at desc);

create index if not exists idx_orders_order_code
  on public.orders (order_code);

create index if not exists idx_recharges_recharge_code
  on public.recharges (recharge_code);
