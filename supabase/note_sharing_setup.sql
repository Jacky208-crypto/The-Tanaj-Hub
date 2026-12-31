-- ============================================================
-- Tanaj Study Hub — sharing personal notes
-- Run this in your Supabase dashboard: SQL Editor → New query → Run
-- (Run AFTER user_data_setup.sql, content_setup.sql and emails_setup.sql.)
--
-- A note's owner can share it three ways:
--   1. By link    — anyone with the link can read it. Commenting and editing
--                   (if the link allows them) need a login.
--   2. By email   — the account with that email sees it in "Shared with me"
--                   and gets an email about it.
--   3. Publicly   — in the Community tab, after an admin approves it. Later
--                   edits wait for approval too; visitors keep seeing the
--                   approved version. The admin can correct a note before or
--                   after publishing it. Logged-in accounts can comment; an admin
--                   can delete any comment.
--
-- HOW ACCESS WORKS
--   user_notes keeps its owner-only policies: nobody else can read or write
--   that table directly. The tables below have Row-Level Security on and NO
--   policies, so the API can't touch them either. Everything goes through the
--   functions in this file, and each one checks who is asking.
--
-- Safe to re-run.
-- ============================================================

-- ============================================================
-- 1. NOTICING WHEN TWO PEOPLE SAVE THE SAME NOTE
-- ============================================================
-- `revision` goes up by one each time the title or text changes. The site
-- sends the revision it started from; if it is no longer the current one,
-- someone else saved first and the site asks what to do.
alter table public.user_notes add column if not exists revision integer not null default 1;
alter table public.user_notes add column if not exists last_editor uuid references auth.users (id) on delete set null;

create or replace function public.bump_note_revision()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    -- Never taken from the browser: last_editor decides whose name is shown.
    new.revision := 1;
    new.last_editor := null;
    return new;
  end if;
  if new.title is distinct from old.title or new.body is distinct from old.body then
    new.revision := old.revision + 1;
    new.last_editor := coalesce(auth.uid(), old.last_editor);
  else
    new.revision := old.revision;
    -- Still allowed to become null, when the editor's account is deleted.
    if new.last_editor is not null then new.last_editor := old.last_editor; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists bump_note_revision on public.user_notes;
create trigger bump_note_revision
  before insert or update on public.user_notes
  for each row execute function public.bump_note_revision();

-- ============================================================
-- 2. TABLES
-- ============================================================
-- One link per note. Turning it off deletes the row; turning it on again
-- makes a new token, so the old link stays dead.
create table if not exists public.note_links (
  note_id     uuid primary key references public.user_notes (id) on delete cascade,
  token       uuid not null unique default gen_random_uuid(),
  permission  text not null check (permission in ('read', 'comment', 'edit')),
  created_at  timestamptz not null default now()
);

-- People invited by email. Stored as typed (lowercase) whether or not an
-- account exists, so sharing can't be used to find out who has one.
create table if not exists public.note_people (
  note_id     uuid not null references public.user_notes (id) on delete cascade,
  email       text not null,
  permission  text not null check (permission in ('read', 'comment', 'edit')),
  created_at  timestamptz not null default now(),
  primary key (note_id, email)
);
create index if not exists note_people_email_idx on public.note_people (email);

create table if not exists public.note_comments (
  id          uuid primary key default gen_random_uuid(),
  note_id     uuid not null references public.user_notes (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists note_comments_note_idx on public.note_comments (note_id, created_at);
create index if not exists note_comments_user_idx on public.note_comments (user_id, created_at);

-- A note offered to the whole site. live_* is what visitors see; pending_* is
-- what waits for an admin (null when nothing does). An empty author = Anonymous.
create table if not exists public.note_publications (
  id               uuid primary key default gen_random_uuid(),
  note_id          uuid not null unique references public.user_notes (id) on delete cascade,
  author           text,
  live_title       text,
  live_body        text,
  live_author      text,
  live_book_id     text,
  live_chapter     integer,
  live_verse_from  integer,
  live_verse_to    integer,
  live_at          timestamptz,
  pending_title    text,
  pending_body     text,
  pending_version  integer not null default 0,   -- what the admin saw = what gets approved
  pending_at       timestamptz,
  rejected_at      timestamptz,
  reject_reason    text
);
-- True when the admin changed the text, before or after publishing it.
alter table public.note_publications add column if not exists live_edited boolean not null default false;
create index if not exists note_publications_live_idx on public.note_publications (live_at desc) where live_at is not null;
create index if not exists note_publications_pending_idx on public.note_publications (pending_at) where pending_at is not null;

-- Comments on published notes. Kept apart from note_comments, which only the
-- people a note is shared with may read. An empty author = Anonymous.
create table if not exists public.public_note_comments (
  id              uuid primary key default gen_random_uuid(),
  publication_id  uuid not null references public.note_publications (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  author          text,
  body            text not null check (char_length(body) between 1 and 2000),
  created_at      timestamptz not null default now()
);
create index if not exists public_note_comments_note_idx on public.public_note_comments (publication_id, created_at);
create index if not exists public_note_comments_user_idx on public.public_note_comments (user_id, created_at);
create index if not exists public_note_comments_new_idx  on public.public_note_comments (created_at desc);

-- "Someone shared a note with you" emails already sent, for the limits in
-- email_note_shared(). No foreign key on note_id: deleting a note must not
-- reset the limits.
create table if not exists public.note_share_emails (
  note_id  uuid not null,
  email    text not null,
  sender   uuid references auth.users (id) on delete set null,
  sent_at  timestamptz not null default now(),
  primary key (note_id, email)
);
create index if not exists note_share_emails_sent_idx on public.note_share_emails (sent_at);
create index if not exists note_share_emails_sender_idx on public.note_share_emails (sender);

alter table public.note_share_emails enable row level security;
alter table public.note_links        enable row level security;
alter table public.note_people       enable row level security;
alter table public.note_comments     enable row level security;
alter table public.note_publications enable row level security;
alter table public.public_note_comments enable row level security;
revoke all on public.note_links, public.note_people, public.note_comments, public.note_publications,
              public.note_share_emails, public.public_note_comments
  from anon, authenticated;

-- ============================================================
-- 3. HELPERS  (used by the functions below, not callable from the site)
-- ============================================================
create or replace function public.note_person_name(uid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
                       nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '')), 80)
    from auth.users u where u.id = uid;
$$;

-- The name to show in public. author_mode: 'account' (the account's name),
-- 'pen' (pen_name) or 'anonymous', which is null.
create or replace function public.note_author_label(author_mode text, pen_name text)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  label text;
begin
  if author_mode = 'account' then
    return public.note_person_name(auth.uid());
  elsif author_mode = 'pen' then
    label := left(nullif(btrim(coalesce(pen_name, '')), ''), 40);
    if label is null then raise exception 'share_pen_name'; end if;
    return label;
  elsif author_mode is distinct from 'anonymous' then
    raise exception 'share_pen_name';
  end if;
  return null;
end;
$$;

-- What the current visitor may do with a note:
-- 'owner', 'edit', 'comment', 'read', or null for no access. With both an
-- invitation and a link, the more generous one counts.
create or replace function public.note_access(nid uuid, link_token uuid)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  me     uuid := auth.uid();
  best   text;
begin
  if exists (select 1 from public.user_notes where id = nid and user_id = me) then
    return 'owner';
  end if;
  select p.permission into best from (
    select l.permission from public.note_links l
     where l.note_id = nid and l.token = link_token
    union all
    select np.permission from public.note_people np
      join auth.users u on lower(u.email) = np.email
     where np.note_id = nid and u.id = me and u.email_confirmed_at is not null
  ) p
  order by array_position(array['edit', 'comment', 'read'], p.permission)
  limit 1;
  if best is not null and me is null then
    return 'read';   -- commenting and editing need a login
  end if;
  return best;
end;
$$;

-- Stops unless the current account owns the note. Class accounts (no email)
-- can use what is shared with them but not share.
create or replace function public.require_note_owner(nid uuid)
returns void
language plpgsql stable security definer set search_path = public
as $$
begin
  if auth.uid() is null
     or not exists (select 1 from public.user_notes where id = nid and user_id = auth.uid()) then
    raise exception 'share_not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from auth.users where id = auth.uid() and coalesce(is_anonymous, false)) then
    raise exception 'share_needs_account' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.bump_note_revision() from public, anon, authenticated;
revoke all on function public.note_person_name(uuid) from public, anon, authenticated;
revoke all on function public.note_author_label(text, text) from public, anon, authenticated;
revoke all on function public.note_access(uuid, uuid) from public, anon, authenticated;
revoke all on function public.require_note_owner(uuid) from public, anon, authenticated;

-- ============================================================
-- 4. FOR THE OWNER: THE SHARE WINDOW
-- ============================================================
create or replace function public.get_note_sharing(nid uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
begin
  perform public.require_note_owner(nid);
  return jsonb_build_object(
    'link', (select jsonb_build_object('token', token, 'permission', permission)
               from public.note_links where note_id = nid),
    'people', coalesce((select jsonb_agg(jsonb_build_object('email', email, 'permission', permission) order by created_at)
                          from public.note_people where note_id = nid), '[]'::jsonb),
    'publication', (select jsonb_build_object(
                             'id', id, 'author', author,
                             'live', live_at is not null, 'pending', pending_at is not null,
                             'rejected', rejected_at is not null, 'reason', reject_reason,
                             'edited', live_edited)
                      from public.note_publications where note_id = nid),
    'my_name', public.note_person_name(auth.uid())
  );
end;
$$;

-- new_permission null turns the link off.
create or replace function public.set_note_link(nid uuid, new_permission text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  perform public.require_note_owner(nid);
  if new_permission is null then
    delete from public.note_links where note_id = nid;
  else
    insert into public.note_links (note_id, permission) values (nid, new_permission)
    on conflict (note_id) do update set permission = excluded.permission;
  end if;
  return public.get_note_sharing(nid);
end;
$$;

-- Tells someone a note was shared with them, through send_site_email()
-- (emails_setup.sql), in the language the sharer uses the site in.
--   * Only confirmed accounts are emailed, and the site never says whether one was.
--   * Once per note and person. At most 20 a day from one account, 5 a day to
--     one person and 60 a day in total; past that the note is shared silently.
--   * The note's title is left out, and a name that looks like a web address
--     is not shown: strangers could use either to send ads or scams.
--   * A failed email never stops the sharing.
create or replace function public.email_note_shared(nid uuid, recipient text, site_language text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  who   text := public.note_person_name(auth.uid());
  safe  text;
  path  text := '/shared/note/' || nid;
  sent  boolean;
begin
  if not exists (select 1 from auth.users where lower(email) = recipient and email_confirmed_at is not null) then
    return;
  end if;
  -- One at a time: otherwise many shares sent at once would all count the same
  -- number of earlier emails and slip past the limits.
  perform pg_advisory_xact_lock(hashtext('email_note_shared'));
  delete from public.note_share_emails where sent_at < now() - interval '30 days';
  if (select count(*) from public.note_share_emails where sender = auth.uid() and sent_at > now() - interval '1 day') >= 20
     or (select count(*) from public.note_share_emails where email = recipient and sent_at > now() - interval '1 day') >= 5
     or (select count(*) from public.note_share_emails where sent_at > now() - interval '1 day') >= 60 then
    return;
  end if;
  insert into public.note_share_emails (note_id, email, sender) values (nid, recipient, auth.uid())
  on conflict do nothing;
  if not found then return; end if;

  if who ~* '(://|www|@|\.[a-z]{2,}|[[:cntrl:]])' then who := null; end if;
  who := left(who, 40);
  if who is not null then   -- html_escape(null) is '', not null
    safe := '<b>' || html_escape(who) || '</b>';
  end if;

  if site_language = 'spanish' then
    sent := public.send_site_email(recipient, 'spanish', coalesce(who, 'Alguien') || ' compartió un apunte contigo en Tanaj Hub', array[
      '¡Hola!',
      coalesce(safe, 'Alguien') || ' compartió un apunte contigo en Tanaj Hub.',
      'Inicia sesión con este correo para abrirlo. También está en Apuntes, en «Compartidos conmigo».'
    ], 'Abrir el apunte', path);
  elsif site_language = 'hebrew' then
    sent := public.send_site_email(recipient, 'hebrew', 'שיתפו איתך הערה ב-Tanaj Hub', array[
      'שלום,',
      coalesce('התקבלה הערה משותפת מאת ' || safe || ' ב-Tanaj Hub.', 'שיתפו איתך הערה ב-Tanaj Hub.'),
      'כדי לפתוח אותה יש להתחבר עם כתובת המייל הזאת. היא נמצאת גם בעמוד ההערות, תחת "שותפו איתי".'
    ], 'לפתיחת ההערה', path);
  else
    sent := public.send_site_email(recipient, 'english', coalesce(who, 'Someone') || ' shared a note with you on Tanaj Hub', array[
      'Hi,',
      coalesce(safe, 'Someone') || ' shared a note with you on Tanaj Hub.',
      'Log in with this email address to open it. It''s also on the Notes page, under “Shared with me”.'
    ], 'Open the note', path);
  end if;
  if not sent then   -- email isn't set up
    delete from public.note_share_emails where note_id = nid and email = recipient;
  end if;
exception when others then
  raise warning 'email_note_shared: %', sqlerrm;
end;
$$;
revoke all on function public.email_note_shared(uuid, text, text) from public, anon, authenticated;

-- Adds a person (and emails them), or changes what they can do. Answers the
-- same whether or not the email has an account.
create or replace function public.share_note_with(
  nid uuid, person_email text, new_permission text, site_language text default 'english')
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  clean text := lower(btrim(coalesce(person_email, '')));
begin
  perform public.require_note_owner(nid);
  if clean !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(clean) > 254 then
    raise exception 'share_bad_email';
  end if;
  if exists (select 1 from auth.users where id = auth.uid() and lower(email) = clean) then
    raise exception 'share_own_email';
  end if;
  if (select count(*) from public.note_people where note_id = nid and email <> clean) >= 50 then
    raise exception 'share_too_many';
  end if;
  insert into public.note_people (note_id, email, permission) values (nid, clean, new_permission)
  on conflict (note_id, email) do update set permission = excluded.permission;
  perform public.email_note_shared(nid, clean, site_language);
  return public.get_note_sharing(nid);
end;
$$;

create or replace function public.unshare_note_with(nid uuid, person_email text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  perform public.require_note_owner(nid);
  delete from public.note_people where note_id = nid and email = lower(btrim(person_email));
  return public.get_note_sharing(nid);
end;
$$;

-- ============================================================
-- 5. FOR THE PEOPLE IT'S SHARED WITH
-- ============================================================
-- A note by its link token or, for people invited by email, by its id.
-- Returns null when there is nothing the visitor may see.
create or replace function public.get_shared_note(nid uuid default null, link_token uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  n       public.user_notes;
  access  text;
begin
  select * into n from public.user_notes
   where id = coalesce((select note_id from public.note_links where token = link_token), nid);
  if n.id is null then return null; end if;
  access := public.note_access(n.id, link_token);
  if access is null then return null; end if;
  return jsonb_build_object(
    'id', n.id, 'title', n.title, 'body', n.body, 'revision', n.revision,
    'book_id', n.book_id, 'chapter', n.chapter, 'verse_from', n.verse_from, 'verse_to', n.verse_to,
    'updated_at', n.updated_at,
    'owner_name', public.note_person_name(n.user_id),
    'last_editor_name', case when n.last_editor is distinct from n.user_id then public.note_person_name(n.last_editor) end,
    'access', access,
    -- So a logged-out visitor can be told what logging in would allow.
    'link_permission', (select permission from public.note_links where note_id = n.id and token = link_token),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'body', c.body, 'created_at', c.created_at,
               'name', public.note_person_name(c.user_id),
               'can_delete', coalesce(c.user_id = auth.uid(), false) or access = 'owner') order by c.created_at)
        from public.note_comments c where c.note_id = n.id), '[]'::jsonb)
  );
end;
$$;

-- Saves only if the note is still at the revision the editor started from.
-- { saved: false, … } carries the current version so the site can offer both.
create or replace function public.save_shared_note(
  nid uuid, link_token uuid, new_title text, new_body text, expected_revision integer)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  n      public.user_notes;
  saved  boolean := false;
begin
  if auth.uid() is null or coalesce(public.note_access(nid, link_token), '') not in ('owner', 'edit') then
    raise exception 'share_not_allowed' using errcode = '42501';
  end if;
  if char_length(coalesce(new_title, '')) > 300 or char_length(coalesce(new_body, '')) > 500000 then
    raise exception 'share_too_long';
  end if;
  update public.user_notes
     set title = coalesce(new_title, ''), body = coalesce(new_body, ''), updated_at = now()
   where id = nid and revision = expected_revision
  returning * into n;
  if found then
    saved := true;
  else
    select * into n from public.user_notes where id = nid;
  end if;
  return jsonb_build_object('saved', saved, 'title', n.title, 'body', n.body,
                            'revision', n.revision, 'updated_at', n.updated_at);
end;
$$;

-- The pasuk panel removes a note whose text was all deleted. One that is
-- shared, published or commented on is kept, so its link doesn't die because
-- someone cleared the text to rewrite it. Returns whether it was removed.
create or replace function public.discard_empty_note(nid uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  delete from public.user_notes n
   where n.id = nid and n.user_id = auth.uid() and n.body = '' and n.title = ''
     and not exists (select 1 from public.note_links where note_id = nid)
     and not exists (select 1 from public.note_people where note_id = nid)
     and not exists (select 1 from public.note_publications where note_id = nid)
     and not exists (select 1 from public.note_comments where note_id = nid);
  return found;
end;
$$;

create or replace function public.add_note_comment(nid uuid, link_token uuid, comment_body text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c      public.note_comments;
  clean  text := btrim(coalesce(comment_body, ''));
begin
  if auth.uid() is null or coalesce(public.note_access(nid, link_token), '') not in ('owner', 'edit', 'comment') then
    raise exception 'share_not_allowed' using errcode = '42501';
  end if;
  if char_length(clean) not between 1 and 2000 then
    raise exception 'share_too_long';
  end if;
  if (select count(*) from public.note_comments
       where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 40 then
    raise exception 'share_slow_down';
  end if;
  insert into public.note_comments (note_id, user_id, body) values (nid, auth.uid(), clean) returning * into c;
  return jsonb_build_object('id', c.id, 'body', c.body, 'created_at', c.created_at,
                            'name', public.note_person_name(c.user_id), 'can_delete', true);
end;
$$;

-- The comment's writer or the note's owner.
create or replace function public.delete_note_comment(comment_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  delete from public.note_comments c
   where c.id = comment_id
     and (c.user_id = auth.uid()
          or exists (select 1 from public.user_notes n where n.id = c.note_id and n.user_id = auth.uid()));
  if not found then
    raise exception 'share_not_allowed' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.list_notes_shared_with_me()
returns table (id uuid, title text, book_id text, chapter integer, verse_from integer, verse_to integer,
               updated_at timestamptz, owner_name text, permission text)
language sql stable security definer set search_path = public
as $$
  select n.id, n.title, n.book_id, n.chapter, n.verse_from, n.verse_to, n.updated_at,
         public.note_person_name(n.user_id), p.permission
    from auth.users u
    join public.note_people p on p.email = lower(u.email)
    join public.user_notes n on n.id = p.note_id
   where u.id = auth.uid() and u.email_confirmed_at is not null
     and n.user_id <> u.id
   order by n.updated_at desc
   limit 500;
$$;

-- Takes a note someone shared with me off my list.
create or replace function public.leave_shared_note(nid uuid)
returns void
language sql security definer set search_path = public
as $$
  delete from public.note_people p using auth.users u
   where p.note_id = nid and u.id = auth.uid() and p.email = lower(u.email)
     and u.email_confirmed_at is not null;
$$;

-- ============================================================
-- 6. THE COMMUNITY TAB
-- ============================================================
-- author_mode and pen_name: see note_author_label().
create or replace function public.submit_note_publication(nid uuid, author_mode text, pen_name text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  n      public.user_notes;
  label  text;
begin
  perform public.require_note_owner(nid);
  select * into n from public.user_notes where id = nid;
  label := public.note_author_label(author_mode, pen_name);
  if btrim(n.title) = '' and btrim(n.body) = '' then
    raise exception 'share_empty';
  end if;
  if char_length(n.body) > 500000 then
    raise exception 'share_too_long';
  end if;
  if (select count(*) from public.note_publications p join public.user_notes un on un.id = p.note_id
       where un.user_id = auth.uid() and p.pending_at is not null and p.note_id <> nid) >= 20 then
    raise exception 'share_too_many_pending';
  end if;
  insert into public.note_publications (note_id, author, pending_title, pending_body, pending_version, pending_at)
  values (nid, label, n.title, n.body, 1, now())
  on conflict (note_id) do update
    set author = excluded.author, pending_title = excluded.pending_title, pending_body = excluded.pending_body,
        pending_version = note_publications.pending_version + 1, pending_at = now(),
        rejected_at = null, reject_reason = null;
  return public.get_note_sharing(nid);
end;
$$;

-- Takes the note off the site, or out of the approval queue.
create or replace function public.withdraw_note_publication(nid uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
begin
  perform public.require_note_owner(nid);
  delete from public.note_publications where note_id = nid;
  return public.get_note_sharing(nid);
end;
$$;

-- When a published (or waiting) note is edited, the new text goes to the
-- queue. A rejected note that was never live waits for the owner to resubmit.
create or replace function public.queue_note_publication()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.note_publications p
     set pending_title = new.title, pending_body = new.body,
         pending_version = p.pending_version + 1, pending_at = now(),
         rejected_at = null, reject_reason = null
   where p.note_id = new.id and (p.live_at is not null or p.pending_at is not null);
  return null;
end;
$$;

drop trigger if exists queue_note_publication on public.user_notes;
create trigger queue_note_publication
  after update on public.user_notes
  for each row
  when (old.title is distinct from new.title or old.body is distinct from new.body
        or old.verse_from is distinct from new.verse_from or old.verse_to is distinct from new.verse_to)
  execute function public.queue_note_publication();

-- What visitors get: never an account, an email or the private note's id.
create or replace function public.list_public_notes(skip integer default 0)
returns table (id uuid, title text, author text, book_id text, chapter integer,
               verse_from integer, verse_to integer, published_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select p.id, p.live_title, p.live_author, p.live_book_id, p.live_chapter,
         p.live_verse_from, p.live_verse_to, p.live_at
    from public.note_publications p
   where p.live_at is not null
   order by p.live_at desc, p.id
   limit 50 offset greatest(skip, 0);
$$;

create or replace function public.get_public_note(pid uuid)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('id', p.id, 'title', p.live_title, 'body', p.live_body, 'author', p.live_author,
           'book_id', p.live_book_id, 'chapter', p.live_chapter,
           'verse_from', p.live_verse_from, 'verse_to', p.live_verse_to, 'published_at', p.live_at,
           -- The visitor's own name, to offer it when they comment.
           'my_name', public.note_person_name(auth.uid()),
           'comments', coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', c.id, 'body', c.body, 'created_at', c.created_at, 'name', c.author,
                      'can_delete', coalesce(c.user_id = auth.uid(), false) or public.is_admin()) order by c.created_at)
               from public.public_note_comments c where c.publication_id = p.id), '[]'::jsonb))
    from public.note_publications p
   where p.id = pid and p.live_at is not null;
$$;

-- Shows right away. Class accounts (no email) can read but not write here.
create or replace function public.add_public_note_comment(
  pid uuid, comment_body text, author_mode text, pen_name text default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  c      public.public_note_comments;
  clean  text := btrim(coalesce(comment_body, ''));
begin
  if auth.uid() is null
     or not exists (select 1 from public.note_publications where id = pid and live_at is not null) then
    raise exception 'share_not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from auth.users where id = auth.uid() and coalesce(is_anonymous, false)) then
    raise exception 'share_comment_account' using errcode = '42501';
  end if;
  if char_length(clean) not between 1 and 2000 then
    raise exception 'share_too_long';
  end if;
  if (select count(*) from public.public_note_comments
       where user_id = auth.uid() and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'share_slow_down';
  end if;
  insert into public.public_note_comments (publication_id, user_id, author, body)
  values (pid, auth.uid(), public.note_author_label(author_mode, pen_name), clean)
  returning * into c;
  return jsonb_build_object('id', c.id, 'body', c.body, 'created_at', c.created_at,
                            'name', c.author, 'can_delete', true);
end;
$$;

-- The comment's writer, or an admin.
create or replace function public.delete_public_note_comment(comment_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  delete from public.public_note_comments c
   where c.id = comment_id and (c.user_id = auth.uid() or public.is_admin());
  if not found then
    raise exception 'share_not_allowed' using errcode = '42501';
  end if;
end;
$$;

-- ============================================================
-- 7. FOR ADMINS: /admin → Community notes
-- ============================================================
-- Dropped first: "create or replace" can't add a returned column.
drop function if exists public.admin_list_note_publications();
create or replace function public.admin_list_note_publications()
returns table (id uuid, owner_name text, owner_email text, author text, live_author text,
               live_title text, live_body text, live_at timestamptz,
               pending_title text, pending_body text, pending_version integer, pending_at timestamptz,
               rejected_at timestamptz, reject_reason text,
               book_id text, chapter integer, verse_from integer, verse_to integer,
               live_edited boolean,
               last_editor_name text)   -- set when someone other than the owner edited last
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  return query
    select p.id, public.note_person_name(n.user_id), u.email::text, p.author, p.live_author,
           p.live_title, p.live_body, p.live_at,
           p.pending_title, p.pending_body, p.pending_version, p.pending_at,
           p.rejected_at, p.reject_reason,
           n.book_id, n.chapter, n.verse_from, n.verse_to, p.live_edited,
           case when n.last_editor <> n.user_id then public.note_person_name(n.last_editor) end
      from public.note_publications p
      join public.user_notes n on n.id = p.note_id
      join auth.users u on u.id = n.user_id
     order by p.pending_at nulls last, p.live_at desc;
end;
$$;

-- Approves exactly the version the admin was looking at: if the note was
-- edited in the meantime, nothing is published and the admin is told.
-- new_title and new_body are the admin's corrections (null = as written). Only
-- the published copy gets them; the owner's own note is never touched.
drop function if exists public.admin_approve_note(uuid, integer);
create or replace function public.admin_approve_note(
  pid uuid, seen_version integer, new_title text default null, new_body text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if char_length(coalesce(new_title, '')) > 300 or char_length(coalesce(new_body, '')) > 500000 then
    raise exception 'That’s too long to save.';
  end if;
  update public.note_publications p
     set live_title = coalesce(new_title, p.pending_title), live_body = coalesce(new_body, p.pending_body),
         live_edited = coalesce(new_title, p.pending_title) is distinct from p.pending_title
                    or coalesce(new_body, p.pending_body) is distinct from p.pending_body,
         live_author = p.author,
         live_book_id = n.book_id, live_chapter = n.chapter,
         live_verse_from = n.verse_from, live_verse_to = n.verse_to, live_at = now(),
         pending_title = null, pending_body = null, pending_at = null,
         rejected_at = null, reject_reason = null
    from public.user_notes n
   where p.id = pid and n.id = p.note_id
     and p.pending_at is not null and p.pending_version = seen_version;
  if not found then
    raise exception 'This note was edited or withdrawn while you were reading it. Go back and open it again.';
  end if;
end;
$$;

-- Corrects a note that is already on the site. The writer's own note, anything
-- waiting for approval and the note's place in the list stay as they are.
-- seen_live_at is when the version the admin opened was published: if another
-- one has replaced it since, nothing is saved.
create or replace function public.admin_edit_live_note(
  pid uuid, seen_live_at timestamptz, new_title text, new_body text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if char_length(coalesce(new_title, '')) > 300 or char_length(coalesce(new_body, '')) > 500000 then
    raise exception 'That’s too long to save.';
  end if;
  update public.note_publications p
     set live_title = coalesce(new_title, p.live_title), live_body = coalesce(new_body, p.live_body),
         live_edited = true
   where p.id = pid and p.live_at = seen_live_at;
  if not found then
    raise exception 'This note was changed or taken off the site while you were editing it. Go back and open it again.';
  end if;
end;
$$;

-- Turns down what's waiting. A version that is already live stays live.
create or replace function public.admin_reject_note(pid uuid, seen_version integer, reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  update public.note_publications p
     set pending_title = null, pending_body = null, pending_at = null,
         rejected_at = now(), reject_reason = left(nullif(btrim(coalesce(reason, '')), ''), 500)
   where p.id = pid and p.pending_at is not null and p.pending_version = seen_version;
  if not found then
    raise exception 'This note was edited or withdrawn while you were reading it. Go back and open it again.';
  end if;
end;
$$;

-- Takes a live note off the site (and out of the queue). The owner keeps the
-- note itself, and can submit it again.
create or replace function public.admin_take_down_note(pid uuid, reason text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  update public.note_publications p
     set live_title = null, live_body = null, live_author = null, live_at = null,
         live_edited = false,
         pending_title = null, pending_body = null, pending_at = null,
         rejected_at = now(), reject_reason = left(nullif(btrim(coalesce(reason, '')), ''), 500)
   where p.id = pid;
end;
$$;

-- The newest comments on published notes, with who really wrote them.
create or replace function public.admin_list_public_note_comments()
returns table (id uuid, publication_id uuid, note_title text, body text, author text,
               writer_name text, writer_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  return query
    select c.id, c.publication_id, p.live_title, c.body, c.author,
           public.note_person_name(c.user_id), u.email::text, c.created_at
      from public.public_note_comments c
      join public.note_publications p on p.id = c.publication_id and p.live_at is not null
      join auth.users u on u.id = c.user_id
     order by c.created_at desc
     limit 200;
end;
$$;

-- ============================================================
-- 8. WHO MAY CALL WHAT
-- ============================================================
revoke all on function public.queue_note_publication() from public, anon, authenticated;

do $$
declare
  f text;
begin
  -- Logged-in accounts only.
  foreach f in array array[
    'get_note_sharing(uuid)', 'set_note_link(uuid, text)', 'share_note_with(uuid, text, text, text)',
    'unshare_note_with(uuid, text)', 'save_shared_note(uuid, uuid, text, text, integer)',
    'add_note_comment(uuid, uuid, text)', 'delete_note_comment(uuid)', 'list_notes_shared_with_me()',
    'leave_shared_note(uuid)', 'discard_empty_note(uuid)', 'submit_note_publication(uuid, text, text)', 'withdraw_note_publication(uuid)',
    'admin_list_note_publications()', 'admin_approve_note(uuid, integer, text, text)',
    'admin_reject_note(uuid, integer, text)', 'admin_take_down_note(uuid, text)',
    'add_public_note_comment(uuid, text, text, text)', 'delete_public_note_comment(uuid)',
    'admin_list_public_note_comments()', 'admin_edit_live_note(uuid, timestamptz, text, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Visitors too.
  foreach f in array array['get_shared_note(uuid, uuid)', 'list_public_notes(integer)', 'get_public_note(uuid)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end;
$$;

-- Tell the API about the new column and functions.
notify pgrst, 'reload schema';
