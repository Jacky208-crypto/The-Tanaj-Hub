-- ============================================================
-- Tanaj Study Hub — each account's progress in Tanaj Games
-- Run this in your Supabase dashboard: SQL Editor → New query → Run
--
-- One row per account: today's games, statistics and streaks, so a phone and
-- a computer logged in to the same account show the same thing. The site
-- writes it (src/lib/games/progress.js). Safe to re-run.
-- ============================================================

create table if not exists public.game_progress (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  data     jsonb not null,
  constraint game_progress_is_small check (jsonb_typeof(data) = 'object' and length(data::text) < 50000)
);

alter table public.game_progress enable row level security;

-- Only the account itself can see or change its row.
drop policy if exists "Users read own game progress" on public.game_progress;
create policy "Users read own game progress"
  on public.game_progress for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users insert own game progress" on public.game_progress;
create policy "Users insert own game progress"
  on public.game_progress for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users update own game progress" on public.game_progress;
create policy "Users update own game progress"
  on public.game_progress for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.game_progress from anon, authenticated;
grant select, insert, update on public.game_progress to authenticated;
