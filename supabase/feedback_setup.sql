-- ============================================================
-- Tanaj Study Hub — "Did Tanaj Hub help you?" feedback
-- Run this in your Supabase dashboard: SQL Editor → New query → Run
-- (Run AFTER content_setup.sql, which defines is_admin().)
--
-- Anyone can send an answer; only admins can read or delete them
-- (/admin → Feedback). Each answer carries the name the sender typed
-- (not checked) and, if they were logged in, their account's email.
--
-- Safe to re-run.
-- ============================================================

create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  helped      text not null check (helped in ('yes', 'somewhat', 'no')),
  used_for    text[] not null default '{}'
                check (used_for <@ array['olami', 'personal', 'school', 'other'] and cardinality(used_for) <= 4),
  comment     text check (char_length(comment) <= 1000),
  language    text not null default 'english'
                check (language in ('english', 'spanish', 'hebrew')),
  created_at  timestamptz not null default now()
);

-- The comment is required (older rows without one are left alone).
alter table public.feedback drop constraint if exists feedback_comment_required;
alter table public.feedback add constraint feedback_comment_required
  check (char_length(btrim(coalesce(comment, ''))) >= 3) not valid;

-- The sender's name is required too (added after the first version).
alter table public.feedback add column if not exists name text;
alter table public.feedback drop constraint if exists feedback_name_required;
alter table public.feedback add constraint feedback_name_required
  check (char_length(btrim(coalesce(name, ''))) between 2 and 80) not valid;

-- The account's email if the sender was logged in, for the thank-you
-- (emails_setup.sql). Filled in by the trigger below, never by the browser.
alter table public.feedback add column if not exists email text;

create index if not exists feedback_created_idx on public.feedback (created_at desc);

-- Sets the date and email, and caps the site so nobody can flood the table.
create or replace function public.limit_feedback()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  new.created_at := now();
  new.email := (select u.email from auth.users u
                 where u.id = auth.uid() and u.email_confirmed_at is not null);
  if (select count(*) from public.feedback where created_at > now() - interval '1 hour') >= 100 then
    raise exception 'feedback_busy';
  end if;
  return new;
end;
$$;

drop trigger if exists limit_feedback on public.feedback;
create trigger limit_feedback
  before insert on public.feedback
  for each row execute function public.limit_feedback();

alter table public.feedback enable row level security;

drop policy if exists "Anyone sends feedback" on public.feedback;
create policy "Anyone sends feedback" on public.feedback for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Admins read feedback" on public.feedback;
create policy "Admins read feedback" on public.feedback for select
  to authenticated
  using (public.is_admin());

drop policy if exists "Admins delete feedback" on public.feedback;
create policy "Admins delete feedback" on public.feedback for delete
  to authenticated
  using (public.is_admin());

revoke all on public.feedback from anon, authenticated;
grant insert on public.feedback to anon, authenticated;
grant select, delete on public.feedback to authenticated;
