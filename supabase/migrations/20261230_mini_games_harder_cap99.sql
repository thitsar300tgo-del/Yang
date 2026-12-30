-- Enforce strict <100 (max 99) per-play reward cap on public.game_play_sessions
-- Run manually in Supabase SQL Editor (idempotent; uses NOT VALID so historical
-- completed sessions remain intact while every new insert/update must be <= 99).

alter table public.game_play_sessions
  drop constraint if exists game_play_sessions_reward_mmk_check;

alter table public.game_play_sessions
  add constraint game_play_sessions_reward_mmk_check
  check (reward_mmk >= 0 and reward_mmk <= 99) not valid;
