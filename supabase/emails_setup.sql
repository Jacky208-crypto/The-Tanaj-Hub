-- ============================================================
-- Tanaj Study Hub — automatic emails
-- Run this in your Supabase dashboard: SQL Editor → New query → Run
-- (Run AFTER submissions_setup.sql, feedback_setup.sql and classes_setup.sql.)
--
--   welcome    a new account's first visit, once its email is confirmed
--              (password and Google sign-ups; never no-email class accounts)
--   teacher    you add someone in /admin → Teachers
--   feedback   someone logged in sends feedback
--
-- They go out through Resend with the same three Vault secrets as the
-- "your question was added" email (see supabase/README.md). The "confirm your
-- email" and "reset your password" emails are not here: Supabase Auth sends
-- those (Dashboard → Authentication → Emails).
--
-- An email that can't be sent never blocks what triggered it.
-- Safe to re-run.
-- ============================================================

create extension if not exists pg_net;

-- ============================================================
-- 1. SENDING
-- ============================================================
-- Queues one email. `paragraphs` is HTML: escape anything a person typed.
-- Returns false if email isn't set up.
create or replace function public.send_site_email(
  recipient text, lang text, subject text, paragraphs text[],
  button_label text default null, button_path text default '/'
)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  api_key text;
  sender  text;
  site    text;
  html    text;
begin
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key';
  select decrypted_secret into sender  from vault.decrypted_secrets where name = 'email_from';
  select decrypted_secret into site    from vault.decrypted_secrets where name = 'site_url';
  if api_key is null or sender is null or recipient is null then
    return false;
  end if;
  site := rtrim(coalesce(site, ''), '/');

  html := '<div dir="' || case when lang = 'hebrew' then 'rtl' else 'ltr' end
    || '" style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#222;max-width:520px">'
    || (select string_agg('<p>' || p || '</p>', '' order by n) from unnest(paragraphs) with ordinality as x(p, n))
    || case when button_label is not null and site <> '' then
         '<p><a href="' || site || button_path || '" style="display:inline-block;background:#1f4e79;color:#fff;'
         || 'text-decoration:none;padding:10px 18px;border-radius:6px">' || button_label || '</a></p>'
       else '' end
    || '<p>— Tanaj Hub</p></div>';

  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', sender, 'to', jsonb_build_array(recipient), 'subject', subject, 'html', html)
  );
  return true;
end;
$$;

-- Only the functions below (and you, in the SQL Editor) may send email.
revoke all on function public.send_site_email(text, text, text, text[], text, text) from public, anon, authenticated;

-- ============================================================
-- 2. WELCOME
-- ============================================================
-- The site calls this after a new account logs in, passing the language it's
-- being read in (Google sign-ups carry no language of their own). Everything
-- that matters is checked here: it only ever emails the caller's own confirmed
-- address, once, in the account's first week.
create table if not exists public.welcome_emails (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  sent_at  timestamptz not null default now()
);
alter table public.welcome_emails enable row level security;   -- no policies: functions only
revoke all on public.welcome_emails from anon, authenticated;

create or replace function public.send_welcome_email(site_language text default 'english')
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  u    auth.users;
  who  text;
  sent boolean;
begin
  select * into u from auth.users where id = auth.uid();
  if u.id is null or u.is_anonymous or u.email is null or u.email_confirmed_at is null
     or u.created_at < now() - interval '7 days' then
    return false;
  end if;

  -- The primary key makes this once-only, even with two tabs open.
  insert into public.welcome_emails (user_id) values (u.id) on conflict do nothing;
  if not found then return false; end if;

  who := html_escape(left(nullif(btrim(coalesce(u.raw_user_meta_data ->> 'name', '')), ''), 80));
  who := nullif(who, '');

  if site_language = 'spanish' then
    sent := public.send_site_email(u.email, 'spanish', '¡Te damos la bienvenida a Tanaj Hub!', array[
      coalesce('¡Hola, ' || who || '!', '¡Hola!'),
      'Tu cuenta está lista. Ahora puedes guardar tus notas, ver tus resultados y sugerir preguntas.'
    ], 'Empezar a estudiar');
  elsif site_language = 'hebrew' then
    sent := public.send_site_email(u.email, 'hebrew', 'ברוכים הבאים ל-Tanaj Hub!', array[
      coalesce('שלום ' || who || ',', 'שלום,'),
      'החשבון שלך מוכן. עכשיו אפשר לשמור הערות, לראות את התוצאות בחידונים ולהציע שאלות.'
    ], 'להתחיל ללמוד');
  else
    sent := public.send_site_email(u.email, 'english', 'Welcome to Tanaj Hub!', array[
      coalesce('Hi ' || who || ',', 'Hi,'),
      'Your account is ready. You can now save notes, see your quiz results and suggest questions.'
    ], 'Start studying');
  end if;

  -- Email not set up: forget the attempt so a later visit can send it.
  if not sent then delete from public.welcome_emails where user_id = u.id; end if;
  return sent;
end;
$$;
revoke all on function public.send_welcome_email(text) from public, anon;
grant execute on function public.send_welcome_email(text) to authenticated;

-- ============================================================
-- 3. NEW TEACHER
-- ============================================================
-- Runs when an email is added to the list. Changing the school of someone
-- already on it sends nothing; to send it again, remove them and add them back.
create or replace function public.email_new_teacher()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  has_account boolean;
  addr        text := html_escape(new.email);
begin
  select exists (select 1 from auth.users where lower(email) = new.email and email_confirmed_at is not null)
    into has_account;

  if new.language = 'spanish' then
    perform public.send_site_email(new.email, 'spanish', 'Tu cuenta de docente en Tanaj Hub está lista', array[
      '¡Hola!',
      'Ya puedes crear tus clases en Tanaj Hub.',
      case when has_account then 'Inicia sesión con <b>' || addr || '</b> y abre la página de enseñanza.'
           else 'Primero crea una cuenta con este mismo correo, <b>' || addr || '</b>. Si es una cuenta de Google, también puedes entrar con Google.' end,
      'Luego ponle nombre a tu clase y comparte su código. Tus estudiantes entran con el código y un apodo, sin correo.'
    ], 'Crear mi clase', '/teach');
  elsif new.language = 'hebrew' then
    perform public.send_site_email(new.email, 'hebrew', 'חשבון המורה שלך ב-Tanaj Hub מוכן', array[
      'שלום,',
      'מעכשיו אפשר ליצור כיתות ב-Tanaj Hub.',
      case when has_account then 'יש להתחבר עם <b dir="ltr">' || addr || '</b> ולפתוח את עמוד ההוראה.'
           else 'קודם יש לפתוח חשבון עם אותה כתובת מייל, <b dir="ltr">' || addr || '</b>. אם זה חשבון Google, אפשר גם להתחבר עם Google.' end,
      'אחר כך נותנים שם לכיתה ומשתפים את הקוד שלה. התלמידים מצטרפים עם הקוד וכינוי, בלי מייל.'
    ], 'ליצירת כיתה', '/teach');
  else
    perform public.send_site_email(new.email, 'english', 'Your Tanaj Hub teacher account is ready', array[
      'Hi,',
      'You can now create classes on Tanaj Hub.',
      case when has_account then 'Log in with <b>' || addr || '</b> and open the Teach page.'
           else 'First create an account with this same email, <b>' || addr || '</b>. If it''s a Google account, you can also sign in with Google.' end,
      'Then name your class and share its code. Students join with the code and a nickname, no email needed.'
    ], 'Build my class', '/teach');
  end if;
  return null;
exception when others then
  raise warning 'email_new_teacher: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.email_new_teacher() from public, anon, authenticated;

drop trigger if exists email_new_teacher on public.teacher_emails;
create trigger email_new_teacher
  after insert on public.teacher_emails
  for each row execute function public.email_new_teacher();

-- ============================================================
-- 4. FEEDBACK THANK-YOU
-- ============================================================
-- Goes to the account's email (feedback_setup.sql fills it in), so logged-out
-- feedback gets none. At most once a day per account and 30 a day in total.
create or replace function public.email_feedback_thanks()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.feedback
              where lower(email) = lower(new.email) and id <> new.id
                and created_at > now() - interval '1 day')
     or (select count(*) from public.feedback
          where email is not null and created_at > now() - interval '1 day') > 30 then
    return null;
  end if;

  if new.language = 'spanish' then
    perform public.send_site_email(new.email, 'spanish', 'Gracias por tu opinión sobre Tanaj Hub', array[
      '¡Hola!',
      'Gracias por contarnos cómo te fue con Tanaj Hub. Leemos todas las opiniones y nos ayudan a decidir qué mejorar.'
    ], 'Volver a Tanaj Hub');
  elsif new.language = 'hebrew' then
    perform public.send_site_email(new.email, 'hebrew', 'תודה על המשוב על Tanaj Hub', array[
      'שלום,',
      'תודה שסיפרתם לנו איך הלך עם Tanaj Hub. אנחנו קוראים כל משוב, וזה עוזר לנו להחליט מה לשפר.'
    ], 'חזרה ל-Tanaj Hub');
  else
    perform public.send_site_email(new.email, 'english', 'Thank you for your Tanaj Hub feedback', array[
      'Hi,',
      'Thanks for telling us how Tanaj Hub worked for you. We read every answer, and it helps us decide what to improve.'
    ], 'Back to Tanaj Hub');
  end if;
  return null;
exception when others then
  raise warning 'email_feedback_thanks: %', sqlerrm;
  return null;
end;
$$;
revoke all on function public.email_feedback_thanks() from public, anon, authenticated;

drop trigger if exists email_feedback_thanks on public.feedback;
create trigger email_feedback_thanks
  after insert on public.feedback
  for each row when (new.email is not null)
  execute function public.email_feedback_thanks();
