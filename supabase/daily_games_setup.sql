-- ============================================================
-- Tanaj Study Hub — the daily puzzles of Tanaj Games
-- Run this in your Supabase dashboard: SQL Editor → New query → Run
--
-- One row per day holds the four games (Shem HaYom, Degalim, Tehom, Guess
-- the sefer). A scheduled Claude agent writes them a few days ahead; see
-- scripts/games/GUIDE.md for the shape and the rules it follows.
--
-- To fix a puzzle, edit its row in the Table Editor.
-- Safe to re-run.
-- ============================================================

create table if not exists public.daily_games (
  play_date   date primary key,             -- the day it's played, wherever the player is
  puzzles     jsonb not null,
  created_at  timestamptz not null default now(),
  constraint daily_games_complete check (puzzles ?& array['shem', 'degalim', 'tehom', 'sefer'])
);

alter table public.daily_games enable row level security;

-- Each player's day starts at their own midnight, so anyone may read a day once
-- it has started somewhere in the world (Kiritimati is first, UTC+14), never
-- before. There's no policy for writing: only the
-- dashboard and the secret key can.
drop policy if exists "daily games are readable from their day on" on public.daily_games;
create policy "daily games are readable from their day on"
  on public.daily_games for select
  using (play_date <= (now() at time zone 'Pacific/Kiritimati')::date);

revoke all on public.daily_games from anon, authenticated;
grant select on public.daily_games to anon, authenticated;
