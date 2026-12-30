// Lightweight Supabase Auth client using the GoTrue REST API.
// No external dependency required — works as long as the .env keys are set.

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

const AUTH_URL = `${SUPABASE_URL}/auth/v1`;
const STORAGE_KEY = 'tanaj.session';

function headers() {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_KEY,
  };
}

// ---- Session persistence (localStorage = "saved forever" on this device) ----
export function loadSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Ends the name of anything saved in this browser that belongs to one person, so
// accounts sharing a computer don't see each other's. Empty when signed out.
export function accountSuffix() {
  const userId = loadSession()?.user?.id;
  return userId ? `:${userId}` : '';
}

export function saveSession(session) {
  if (session) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

// Compute an absolute expiry timestamp (seconds) from the token response.
function withExpiry(session) {
  if (!session) return null;
  const expiresIn = session.expires_in ?? 3600;
  return { ...session, expires_at: Math.floor(Date.now() / 1000) + expiresIn };
}

async function parse(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg =
      body?.error_description ||
      body?.msg ||
      body?.error ||
      body?.message ||
      `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return body;
}

// When Supabase's CAPTCHA protection is on, sign-up / log-in / reset calls
// must carry a Cloudflare Turnstile token (see src/components/Captcha.jsx).
function security(captchaToken) {
  return captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {};
}

// ---- Auth actions ----
export async function signUp(email, password, name, captchaToken) {
  const res = await fetch(`${AUTH_URL}/signup`, {
    method: 'POST',
    headers: headers(),
    // `data` is stored as user_metadata on the Supabase user record.
    body: JSON.stringify({ email, password, data: { name }, ...security(captchaToken) }),
  });
  const data = await parse(res);
  // If email confirmation is OFF, signup returns a session with access_token.
  if (data?.access_token) {
    const session = withExpiry(data);
    saveSession(session);
    return { session, user: data.user, needsConfirmation: false };
  }
  // Email confirmation required — no token yet.
  return { session: null, user: data?.user ?? data, needsConfirmation: true };
}

// Redirect the browser to Google via Supabase's OAuth endpoint.
// Supabase sends the user back to `redirect_to` with the token in the URL hash.
export function signInWithGoogle() {
  const redirectTo = window.location.origin;
  const url =
    `${AUTH_URL}/authorize?provider=google` +
    `&redirect_to=${encodeURIComponent(redirectTo)}`;
  window.location.href = url;
}

// Fetch the user record for an access token (used after OAuth redirect).
export async function getUser(accessToken) {
  const res = await fetch(`${AUTH_URL}/user`, {
    headers: { ...headers(), Authorization: `Bearer ${accessToken}` },
  });
  return parse(res);
}

// After returning from Google, the token arrives in the URL hash. Parse it,
// save the session, and clean the hash out of the address bar.
export async function handleOAuthCallback() {
  if (!window.location.hash) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = params.get('access_token');
  if (!accessToken) return null;
  const isRecovery = params.get('type') === 'recovery';

  const session = withExpiry({
    access_token: accessToken,
    refresh_token: params.get('refresh_token'),
    expires_in: Number(params.get('expires_in')) || 3600,
    token_type: params.get('token_type'),
  });
  try {
    session.user = await getUser(accessToken);
  } catch {
    // If the user lookup fails, we still keep the token.
  }
  saveSession(session);
  // A password-reset link always ends on the new-password form, even if
  // Supabase fell back to the Site URL because the redirect isn't allow-listed.
  if (isRecovery && window.location.pathname !== '/reset-password') {
    window.location.replace('/reset-password');
    return session;
  }
  window.history.replaceState(
    null,
    '',
    window.location.pathname + window.location.search
  );
  return session;
}

export async function signIn(email, password, captchaToken) {
  const res = await fetch(`${AUTH_URL}/token?grant_type=password`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, password, ...security(captchaToken) }),
  });
  const data = await parse(res);
  const session = withExpiry(data);
  saveSession(session);
  return { session, user: data.user };
}

// Emails a password-reset link. Supabase answers the same way whether or not
// the email has an account, so this can't reveal who is signed up.
export async function requestPasswordReset(email, captchaToken) {
  const redirectTo = `${window.location.origin}/reset-password`;
  const res = await fetch(`${AUTH_URL}/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ email, ...security(captchaToken) }),
  });
  await parse(res);
}

// A class account: no email or password (supabase/classes_setup.sql). Needs
// "Allow anonymous sign-ins" switched on in Supabase. The nickname goes in
// user_metadata.name so the home page can greet the student.
export async function signInAnonymously(name, captchaToken) {
  const res = await fetch(`${AUTH_URL}/signup`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ data: name ? { name } : {}, ...security(captchaToken) }),
  });
  const data = await parse(res);
  const session = withExpiry(data);
  saveSession(session);
  return session;
}

export async function refresh(refreshToken) {
  const res = await fetch(`${AUTH_URL}/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const data = await parse(res);
  const session = withExpiry(data);
  saveSession(session);
  return session;
}

export async function signOut(accessToken) {
  try {
    if (accessToken) {
      await fetch(`${AUTH_URL}/logout`, {
        method: 'POST',
        headers: { ...headers(), Authorization: `Bearer ${accessToken}` },
      });
    }
  } catch {
    // Ignore network errors on logout — we clear the local session regardless.
  }
  saveSession(null);
}

// ---- Data layer (PostgREST REST API) ----
// These read/write per-user rows. Row-Level Security on the tables guarantees
// each account only ever sees its own data, so we just attach the user's token.

const REST_URL = `${SUPABASE_URL}/rest/v1`;

// The saved session, refreshed first if its token has expired or is about to
// (tokens last an hour, and a tab can stay open much longer than that).
// Returns null if not logged in or the session can no longer be refreshed.
let refreshing = null;
export async function getFreshSession() {
  const session = loadSession();
  if (!session?.access_token) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!session.expires_at || session.expires_at - now > 60) return session;
  if (!session.refresh_token) return null;
  // Several requests may notice at once; share one refresh between them.
  refreshing ??= refresh(session.refresh_token)
    .then((fresh) => {
      const merged = { ...fresh, user: fresh.user ?? session.user };
      saveSession(merged);
      return merged;
    })
    .catch(() => null)
    .finally(() => { refreshing = null; });
  return refreshing;
}

// Returns { token, userId } for the signed-in user, or null if not logged in.
async function currentAuth() {
  const session = await getFreshSession();
  if (!session?.access_token || !session?.user?.id) return null;
  return { token: session.access_token, userId: session.user.id };
}

// Whether the signed-in account is in public.admins (see content_setup.sql).
export async function checkIsAdmin() {
  const me = await currentAuth();
  if (!me) return false;
  const res = await fetch(`${REST_URL}/rpc/is_admin`, {
    method: 'POST',
    headers: dataHeaders(me.token),
    body: '{}',
  });
  return (await parse(res)) === true;
}

// Asks for the one-time welcome email (supabase/emails_setup.sql). The database
// decides whether it's due; this only avoids asking for older accounts.
const WELCOME_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
let welcomeAskedFor = null; // one request per account per page load
export async function requestWelcomeEmail(user, language) {
  if (user.is_anonymous || !user.email) return;
  if (!(Date.now() - Date.parse(user.created_at) < WELCOME_WINDOW_MS)) return;
  if (welcomeAskedFor === user.id) return;
  welcomeAskedFor = user.id;
  const me = await currentAuth();
  if (!me) return;
  const res = await fetch(`${REST_URL}/rpc/send_welcome_email`, {
    method: 'POST',
    headers: dataHeaders(me.token),
    body: JSON.stringify({ site_language: language }),
  });
  await parse(res);
}

function dataHeaders(token, extra = {}) {
  return {
    'Content-Type': 'application/json',
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

// ---- Quiz attempts ----
// `details` is the per-question report (see QuizReport.jsx) and `mode` is
// 'choice' or 'free'. Both need the columns added in user_data_setup.sql
// section 1b — if they're missing, the score alone is saved instead.
export async function saveQuizAttempt({ quizLabel, score, total, mode, details, assignmentId }) {
  const me = await currentAuth();
  if (!me) return null; // not logged in — nothing to save
  const post = async (body) => {
    const res = await fetch(`${REST_URL}/quiz_attempts`, {
      method: 'POST',
      headers: dataHeaders(me.token, { Prefer: 'return=representation' }),
      body: JSON.stringify({
        user_id: me.userId,
        quiz_label: quizLabel,
        total,
        ...(assignmentId ? { assignment_id: assignmentId } : {}),
        ...body,
      }),
    });
    const data = await parse(res);
    return Array.isArray(data) ? data[0] : data;
  };
  try {
    return await post({ score, mode: mode || 'choice', details: details || null });
  } catch (e) {
    if (!details) throw e;
    // Older database without the report columns (or score still an integer).
    return post({ score: Math.floor(score) });
  }
}

export async function getQuizAttempts() {
  const me = await currentAuth();
  if (!me) return [];
  const res = await fetch(
    `${REST_URL}/quiz_attempts?user_id=eq.${me.userId}&order=created_at.desc`,
    { headers: dataHeaders(me.token) }
  );
  return (await parse(res)) || [];
}

// ---- Personal notes ----
export async function getUserNotes() {
  const me = await currentAuth();
  if (!me) return [];
  const res = await fetch(
    `${REST_URL}/user_notes?user_id=eq.${me.userId}&order=updated_at.desc`,
    { headers: dataHeaders(me.token) }
  );
  return (await parse(res)) || [];
}

// Notes anchored to one chapter (perek notes and pasuk notes), for the reader.
export async function getUserNotesForChapter(bookId, chapter) {
  const me = await currentAuth();
  if (!me) return [];
  const res = await fetch(
    `${REST_URL}/user_notes?user_id=eq.${me.userId}&book_id=eq.${encodeURIComponent(bookId)}&chapter=eq.${chapter}&order=updated_at.desc`,
    { headers: dataHeaders(me.token) }
  );
  return (await parse(res)) || [];
}

// `anchor` is optional: { book_id, chapter, verse_from, verse_to } (see user_data_setup.sql).
export async function createUserNote({ title, body, anchor }) {
  const me = await currentAuth();
  if (!me) throw new Error('Please log in to save notes.');
  const res = await fetch(`${REST_URL}/user_notes`, {
    method: 'POST',
    headers: dataHeaders(me.token, { Prefer: 'return=representation' }),
    body: JSON.stringify({ user_id: me.userId, title, body, ...anchor }),
  });
  const data = await parse(res);
  return Array.isArray(data) ? data[0] : data;
}

// Thrown when someone else saved the note first. `latest` is what's saved now.
export class NoteConflictError extends Error {
  constructor(latest) {
    super('This note was changed by someone else.');
    this.name = 'NoteConflictError';
    this.latest = latest;
  }
}

// Only the fields passed are changed (e.g. just `body`, or an anchor's verse_to).
// `revision` is the version the edit started from: if the saved note has moved
// on since (someone it's shared with edited it), nothing is overwritten and a
// NoteConflictError is thrown. See supabase/note_sharing_setup.sql.
export async function updateUserNote(id, fields, revision) {
  const me = await currentAuth();
  if (!me) throw new Error('Please log in to save notes.');
  const onlyIf = revision == null ? '' : `&revision=eq.${revision}`;
  const res = await fetch(`${REST_URL}/user_notes?id=eq.${id}${onlyIf}`, {
    method: 'PATCH',
    headers: dataHeaders(me.token, { Prefer: 'return=representation' }),
    body: JSON.stringify({ ...fields, updated_at: new Date().toISOString() }),
  });
  const [saved] = (await parse(res)) || [];
  if (saved) return saved;
  const check = await fetch(`${REST_URL}/user_notes?id=eq.${id}`, { headers: dataHeaders(me.token) });
  const [latest] = (await parse(check)) || [];
  if (latest) throw new NoteConflictError(latest);
  throw new Error('This note no longer exists.');
}

export async function deleteUserNote(id) {
  const me = await currentAuth();
  if (!me) throw new Error('Please log in to manage notes.');
  const res = await fetch(`${REST_URL}/user_notes?id=eq.${id}`, {
    method: 'DELETE',
    headers: dataHeaders(me.token),
  });
  if (!res.ok) await parse(res); // throws with a useful message
  return true;
}

// ---- Suggested quiz questions (see supabase/submissions_setup.sql) ----
// The database fills in the account's email and keeps the suggestion
// "pending" until an admin reviews it.
export async function submitQuestion({ language, quizKey, question, options, correctIndex, source }) {
  const me = await currentAuth();
  if (!me) throw new Error('Please log in to suggest a question.');
  const res = await fetch(`${REST_URL}/question_submissions`, {
    method: 'POST',
    headers: dataHeaders(me.token, { Prefer: 'return=minimal' }),
    body: JSON.stringify({
      user_id: me.userId,
      language,
      quiz_key: quizKey,
      question,
      options,
      correct_index: correctIndex,
      source: source || null,
    }),
  });
  await parse(res);
}

export async function getMySubmissions() {
  const me = await currentAuth();
  if (!me) return [];
  const res = await fetch(
    `${REST_URL}/question_submissions?user_id=eq.${me.userId}&select=id,quiz_key,question,status,created_at&order=created_at.desc`,
    { headers: dataHeaders(me.token) }
  );
  return (await parse(res)) || [];
}

// ---- Classes (supabase/classes_setup.sql) ----
// Row-Level Security decides what each account sees: teachers their own
// classes, students the classes they joined.

async function authed(path, init = {}) {
  const me = await currentAuth();
  if (!me) throw new Error('Not logged in.');
  const res = await fetch(`${REST_URL}/${path}`, {
    ...init,
    headers: dataHeaders(me.token, init.headers),
  });
  return { me, data: await parse(res) };
}

export async function rpc(name, args = {}) {
  const { data } = await authed(`rpc/${name}`, { method: 'POST', body: JSON.stringify(args) });
  return data;
}

// Same, for functions logged-out visitors may call too.
export async function publicRpc(name, args = {}) {
  const me = await currentAuth();
  const res = await fetch(`${REST_URL}/rpc/${name}`, {
    method: 'POST',
    headers: me ? dataHeaders(me.token) : headers(),
    body: JSON.stringify(args),
  });
  return parse(res);
}

// Whether the signed-in account is in public.teachers.
export async function checkIsTeacher() {
  const me = await currentAuth();
  if (!me) return false;
  return (await rpc('is_teacher')) === true;
}

export function createClass(name) {
  return rpc('create_class', { class_name: name });
}

// Checked before creating a class account, so a mistyped code doesn't leave an
// unused anonymous account behind. Works logged out. Returns null (unknown)
// if the check isn't installed yet (supabase/classes_setup.sql section 4).
export async function classCodeExists(code) {
  try {
    const res = await fetch(`${REST_URL}/rpc/class_code_exists`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ code }),
    });
    if (!res.ok) return null;
    return (await res.json()) === true;
  } catch {
    return null;
  }
}

// Returns the class id. Throws "No class has that code." for a wrong code.
export function joinClass(code, nickname) {
  return rpc('join_class', { code, nick: nickname });
}

// Student: the classes I'm in, each with its assignments.
export async function getStudentClasses() {
  const me = await currentAuth();
  if (!me) return [];
  const { data } = await authed(
    `class_members?user_id=eq.${me.userId}` +
    '&select=nickname,joined_at,classes(id,name,archived,language,show_leaderboard,class_posts(id,body,created_at),assignments(id,quiz_key,due_at,created_at,question_count,chapters,book,mode,allow_retries,kind,prompt,place_ids,test_slug,set_id,teacher_sets(id,kind,title,language,draw,minutes,format)))' +
    '&order=joined_at.desc'
  );
  return (data || []).filter((m) => m.classes && !m.classes.archived);
}

// Student: my attempts on assignments, newest first.
export async function getMyAssignmentAttempts() {
  const me = await currentAuth();
  if (!me) return [];
  const { data } = await authed(
    `quiz_attempts?user_id=eq.${me.userId}&assignment_id=not.is.null` +
    '&select=assignment_id,score,total,created_at&order=created_at.desc'
  );
  return data || [];
}

export async function leaveClass(classId) {
  const me = await currentAuth();
  if (!me) throw new Error('Not logged in.');
  await authed(`class_members?class_id=eq.${classId}&user_id=eq.${me.userId}`, { method: 'DELETE' });
}

// Teacher: my (not archived) classes with their students and assignments.
export async function getTeacherClasses() {
  const me = await currentAuth();
  if (!me) return [];
  // Row-Level Security returns classes I created, co-teach, or am a student
  // in; keep the ones I teach.
  const { data } = await authed(
    'classes?archived=is.false' +
    '&select=id,name,join_code,created_at,teacher_id,language,show_leaderboard,class_teachers(user_id),class_members(user_id,nickname,joined_at),class_posts(id,body,created_at),class_questions(id,question,options,correct_index,created_at),assignments(id,quiz_key,due_at,created_at,question_count,chapters,book,mode,allow_retries,kind,prompt,place_ids,test_slug,set_id,teacher_sets(id,kind,title,language,draw,minutes,format))' +
    '&order=created_at.desc'
  );
  return (data || []).filter((c) => teachesIt(c, me.userId));
}

function teachesIt(cls, userId) {
  return cls.teacher_id === userId || (cls.class_teachers || []).some((t) => t.user_id === userId);
}

// Class settings a teacher can change (Row-Level Security + column grants:
// name, language, show_leaderboard; archiving only by the class's creator).
export async function updateClass(id, fields) {
  await authed(`classes?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(fields) });
}

// ---- Co-teachers (section 15) ----
export function listClassTeachers(classId) {
  return rpc('list_class_teachers', { cid: classId });
}

// Throws "No teacher account uses that email." when there's no approved teacher.
export function addCoTeacher(classId, email) {
  return rpc('add_co_teacher', { cid: classId, teacher_email: email });
}

export function removeCoTeacher(classId, userId) {
  return rpc('remove_co_teacher', { cid: classId, uid: userId });
}

// ---- Live games (section 17) ----
// questions: [{ id, question_en/_es/_he, options_en/_es/_he, correct_index }]
export function startLiveGame(classId, { title, questions, seconds, teams = 0 }) {
  const args = { cid: classId, game_title: title, qs: questions, secs: seconds };
  if (teams > 0) args.team_count = teams;
  return rpc('live_start', args);
}
export const liveState = (gameId) => rpc('live_game_state', { gid: gameId });
export const liveJoin = (gameId) => rpc('live_join', { gid: gameId });
export const liveAnswer = (gameId, option) => rpc('live_answer', { gid: gameId, opt: option });
export const liveNext = (gameId) => rpc('live_next', { gid: gameId });
export const liveReveal = (gameId) => rpc('live_reveal', { gid: gameId });
export const liveEnd = (gameId) => rpc('live_end', { gid: gameId });
export const livePause = (gameId, paused) => rpc('live_pause', { gid: gameId, on_off: paused });
export const liveAddTime = (gameId, secs) => rpc('live_add_time', { gid: gameId, secs });
export const liveKick = (gameId, userId) => rpc('live_kick', { gid: gameId, uid: userId });
// Teacher: per-question and per-student results of a game.
export const liveReport = (gameId) => rpc('live_report', { gid: gameId });
// The class's game in progress, or null.
export const activeLiveGame = (classId) => rpc('active_live_game', { cid: classId });

// Games in progress for many classes at once: { [classId]: gameId | null }.
// One request instead of one per class (supabase/performance_setup.sql); until
// that file has been run it falls back to asking class by class.
let batchRpcMissing = false;
async function batched(name, args, classIds, one, fold, empty) {
  const out = Object.fromEntries(classIds.map((id) => [id, empty()]));
  if (!classIds.length) return out;
  if (!batchRpcMissing) {
    try {
      fold(out, await rpc(name, args));
      return out;
    } catch (e) {
      if (!/could not find the function|does not exist/i.test(e.message)) throw e;
      batchRpcMissing = true;
    }
  }
  const each = await Promise.all(classIds.map((id) => one(id).catch(() => empty())));
  classIds.forEach((id, i) => { out[id] = each[i]; });
  return out;
}

export function activeLiveGames(classIds) {
  return batched(
    'active_live_games', { cids: classIds }, classIds, activeLiveGame,
    (out, rows) => { for (const r of rows || []) out[r.class_id] = r.game_id; },
    () => null,
  );
}

// ---- Points (section 16) ----
// [{ nickname, points, is_me }], best first. Empty for students unless the
// teacher turned the leaderboard on.
export function getLeaderboard(classId) {
  return rpc('class_leaderboard', { cid: classId });
}

// Several classes' tables at once: { [classId]: rows }.
export function getLeaderboards(classIds) {
  return batched(
    'class_leaderboards', { cids: classIds }, classIds, getLeaderboard,
    (out, rows) => { for (const r of rows || []) out[r.class_id].push({ nickname: r.nickname, points: r.points, is_me: r.is_me }); },
    () => [],
  );
}

// Dates I did something (quizzes, readings, answers), newest first, for streaks.
export async function getMyActivityDates() {
  const me = await currentAuth();
  if (!me) return [];
  const [{ data: attempts }, { data: responses }] = await Promise.all([
    authed(`quiz_attempts?user_id=eq.${me.userId}&select=created_at&order=created_at.desc&limit=500`),
    authed(`assignment_responses?user_id=eq.${me.userId}&select=updated_at&order=updated_at.desc&limit=500`),
  ]);
  return [...(attempts || []).map((a) => a.created_at), ...(responses || []).map((r) => r.updated_at)];
}

// One assignments row. Every row has the same keys, which PostgREST requires
// when several are inserted at once.
function assignmentRow({
  classId, kind = 'quiz', quizKey, dueAt, questionCount, chapters, book, mode, allowRetries, prompt, placeIds, testSlug, setId,
}) {
  return {
    class_id: classId,
    kind,
    quiz_key: kind === 'quiz' && !setId ? quizKey : null,
    set_id: setId || null,
    test_slug: kind === 'test' && !setId ? testSlug : null,
    prompt: kind === 'discussion' || (kind === 'map' && prompt) ? prompt : null,
    place_ids: kind === 'map' ? placeIds : null,
    due_at: dueAt || null,
    question_count: questionCount || 10,
    chapters: chapters || null,
    book: book || null,
    mode: mode || null,
    allow_retries: allowRetries !== false,
  };
}

// Creates several assignments in one request: all of them, or none if one is
// refused. Returns the new rows.
export async function addAssignments(list) {
  const { data } = await authed('assignments', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(list.map(assignmentRow)),
  });
  return data || [];
}

export async function addAssignment(assignment) {
  return (await addAssignments([assignment]))[0];
}

// Changes an assignment already given: { due_at, allow_retries, prompt, … }.
export async function updateAssignment(id, fields) {
  await authed(`assignments?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(fields) });
}

// Every row for a list of assignments. Supabase returns at most 1000 rows per
// request (a class of 30 passes that in one year), so this pages through them;
// the ids go in groups to keep the address short.
async function allForAssignments(ids, query) {
  const PAGE = 1000;
  const GROUP = 80;
  const groups = [];
  for (let i = 0; i < ids.length; i += GROUP) groups.push(ids.slice(i, i + GROUP));
  const parts = await Promise.all(groups.map(async (group) => {
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data } = await authed(`${query(`assignment_id=in.(${group.join(',')})`)}&limit=${PAGE}&offset=${offset}`);
      rows.push(...(data || []));
      if ((data || []).length < PAGE) return rows;
    }
  }));
  return parts.flat();
}

// Teacher: one class with its students, teachers, posts, question bank,
// assignments and every attempt made on those assignments (Row-Level
// Security only returns those).
export async function getClassResults(classId) {
  const { data: rows } = await authed(
    `classes?id=eq.${classId}` +
    '&select=id,name,join_code,created_at,teacher_id,language,show_leaderboard,class_teachers(user_id),class_members(user_id,nickname,joined_at),class_posts(id,body,created_at),class_questions(id,question,options,correct_index,created_at),assignments(id,quiz_key,due_at,created_at,question_count,chapters,book,mode,allow_retries,kind,prompt,place_ids,test_slug,set_id,teacher_sets(id,kind,title,language,draw,minutes,format))'
  );
  const cls = rows?.[0];
  if (!cls) return null;
  const ids = (cls.assignments || []).map((a) => a.id);
  if (!ids.length) return { cls, attempts: [], responses: [] };
  // Both depend only on the assignment ids, so they go out together.
  const [attempts, responses] = await Promise.all([
    allForAssignments(ids, (f) => `quiz_attempts?${f}&select=id,user_id,assignment_id,score,total,mode,details,created_at&order=created_at.asc,id.asc`),
    allForAssignments(ids, (f) => `assignment_responses?${f}&select=assignment_id,user_id,answer,done_at,updated_at&order=assignment_id,user_id`),
  ]);
  return { cls, attempts, responses };
}

// ---- Reading / discussion responses (supabase/classes_setup.sql section 10) ----
export async function getMyResponses() {
  const me = await currentAuth();
  if (!me) return [];
  const { data } = await authed(
    `assignment_responses?user_id=eq.${me.userId}&select=assignment_id,answer,done_at,updated_at`
  );
  return data || [];
}

// Marks a reading done, or saves (and replaces) a discussion answer.
export async function saveResponse(assignmentId, answer = null) {
  const me = await currentAuth();
  if (!me) throw new Error('Not logged in.');
  const { data } = await authed('assignment_responses?on_conflict=assignment_id,user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ assignment_id: assignmentId, user_id: me.userId, answer }),
  });
  return Array.isArray(data) ? data[0] : data;
}

export async function removeResponse(assignmentId) {
  const me = await currentAuth();
  if (!me) throw new Error('Not logged in.');
  await authed(`assignment_responses?assignment_id=eq.${assignmentId}&user_id=eq.${me.userId}`, { method: 'DELETE' });
}

// ---- Class questions (section 13) ----
export async function getClassQuestions(classId) {
  const { data } = await authed(`class_questions?class_id=eq.${classId}&select=id,question,options,correct_index,created_at&order=created_at.asc`);
  return data || [];
}

export async function addClassQuestion({ classId, question, options, correctIndex }) {
  await authed('class_questions', {
    method: 'POST',
    body: JSON.stringify({ class_id: classId, question, options, correct_index: correctIndex }),
  });
}

export async function deleteClassQuestion(id) {
  await authed(`class_questions?id=eq.${id}`, { method: 'DELETE' });
}

// One assignment (a map activity opened from Your classes). Row-Level Security
// only returns it to that class's teacher and students.
export async function getAssignment(id) {
  const { data } = await authed(
    `assignments?id=eq.${id}&select=id,class_id,kind,prompt,place_ids,test_slug,set_id,teacher_sets(id,kind,title,language,draw,minutes,format),due_at,quiz_key,question_count,chapters,book,mode,allow_retries,classes(name,language)`
  );
  return data?.[0] ?? null;
}

// ---- Teacher library (section 20) ----
const SET_FIELDS = 'id,owner_id,kind,title,language,draw,format,minutes,sources,own_questions,items,created_at,updated_at';

// My sets and my co-teachers' (Row-Level Security decides), newest first.
export async function listSets() {
  const { data } = await authed(`teacher_sets?select=${SET_FIELDS}&order=updated_at.desc`);
  return data || [];
}

export async function getSet(id) {
  const { data } = await authed(`teacher_sets?id=eq.${id}&select=${SET_FIELDS}`);
  return data?.[0] ?? null;
}

const SET_COLUMNS = ['kind', 'title', 'language', 'draw', 'format', 'minutes', 'sources', 'own_questions', 'items'];
const setBody = (set) => Object.fromEntries(SET_COLUMNS.filter((k) => k in set).map((k) => [k, set[k]]));

// Creates the set (no id) or saves changes to it; returns the saved row.
export async function saveSet(set) {
  const { data } = set.id
    ? await authed(`teacher_sets?id=eq.${set.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ ...setBody(set), updated_at: new Date().toISOString() }),
    })
    : await authed('teacher_sets', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(setBody(set)),
    });
  return Array.isArray(data) ? data[0] : data;
}

export async function deleteSet(id) {
  await authed(`teacher_sets?id=eq.${id}`, { method: 'DELETE' });
}

// How many assignments use a set (deleting the set removes them).
export async function countSetAssignments(id) {
  const { data } = await authed(`assignments?set_id=eq.${id}&select=id`);
  return (data || []).length;
}

// ---- Lessons (section 21) ----
// My lessons and my co-teachers' (Row-Level Security decides), newest first.
export async function listLessons() {
  const { data } = await authed('teacher_lessons?select=id,owner_id,title,language,blocks,updated_at&order=updated_at.desc');
  return data || [];
}

export async function getLesson(id) {
  const { data } = await authed(`teacher_lessons?id=eq.${id}&select=id,owner_id,title,language,blocks,updated_at`);
  return data?.[0] ?? null;
}

// Creates the lesson (no id) or saves changes to it; returns the saved row.
export async function saveLesson({ id, title, language, blocks }) {
  const fields = { title, language, blocks };
  const { data } = await authed(id ? `teacher_lessons?id=eq.${id}` : 'teacher_lessons', {
    method: id ? 'PATCH' : 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(id ? { ...fields, updated_at: new Date().toISOString() } : fields),
  });
  if (!data?.[0]) throw new Error('The lesson was not saved.');
  return data[0];
}

export async function deleteLesson(id) {
  await authed(`teacher_lessons?id=eq.${id}`, { method: 'DELETE' });
}

// ---- Announcements (section 11) ----
export async function addClassPost(classId, body) {
  await authed('class_posts', { method: 'POST', body: JSON.stringify({ class_id: classId, body }) });
}

export async function deleteClassPost(id) {
  await authed(`class_posts?id=eq.${id}`, { method: 'DELETE' });
}

// ---- Class notes on pesukim (section 12) ----
// Notes from every class this account teaches or is in, for one perek.
export async function getClassNotes(bookId, chapter) {
  const me = await currentAuth();
  if (!me) return [];
  const { data } = await authed(
    `class_notes?book_id=eq.${encodeURIComponent(bookId)}&chapter=eq.${chapter}` +
    '&select=id,class_id,verse,body,created_at,classes(name,teacher_id)&order=created_at.asc'
  );
  return data || [];
}

export async function addClassNote({ classId, bookId, chapter, verse, body }) {
  const { data } = await authed('class_notes', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ class_id: classId, book_id: bookId, chapter, verse: verse || null, body }),
  });
  return Array.isArray(data) ? data[0] : data;
}

export async function deleteClassNote(id) {
  await authed(`class_notes?id=eq.${id}`, { method: 'DELETE' });
}

// The classes I teach (id + name only), for picking where a note goes.
export async function getMyTeachingClasses() {
  const me = await currentAuth();
  if (!me) return [];
  const { data } = await authed('classes?archived=is.false&select=id,name,teacher_id,class_teachers(user_id)&order=created_at.desc');
  return (data || []).filter((c) => teachesIt(c, me.userId));
}

export async function deleteAssignment(id) {
  await authed(`assignments?id=eq.${id}`, { method: 'DELETE' });
}

export async function deleteAssignments(ids) {
  await authed(`assignments?id=in.(${ids.join(',')})`, { method: 'DELETE' });
}

export async function removeStudent(classId, userId) {
  await authed(`class_members?class_id=eq.${classId}&user_id=eq.${userId}`, { method: 'DELETE' });
}

export async function archiveClass(id) {
  await authed(`classes?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ archived: true }) });
}

// The classes I created and archived (only the creator can bring one back).
export async function getArchivedClasses() {
  const me = await currentAuth();
  if (!me) return [];
  const { data } = await authed(`classes?archived=is.true&teacher_id=eq.${me.userId}&select=id,name,created_at&order=created_at.desc`);
  return data || [];
}

export async function restoreClass(id) {
  await authed(`classes?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ archived: false }) });
}

// ---- Account ----
export async function updatePassword(password) {
  const session = await getFreshSession();
  if (!session?.access_token) throw new Error('Not logged in.');
  const res = await fetch(`${AUTH_URL}/user`, {
    method: 'PUT',
    headers: dataHeaders(session.access_token),
    body: JSON.stringify({ password }),
  });
  return parse(res);
}

// ---- Tanaj Games (supabase/game_progress_setup.sql) ----

// { userId, data }: `data` is null until this account has played.
export async function getGameProgress() {
  const { me, data } = await authed('game_progress?select=data');
  return { userId: me.userId, data: data?.[0]?.data ?? null };
}

export async function saveGameProgress(userId, data) {
  await authed('game_progress?on_conflict=user_id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, data }),
  });
}

// Everything stored for this account, for the "Download my data" button.
export async function exportMyData() {
  const me = await currentAuth();
  if (!me) throw new Error('Not logged in.');
  const read = async (table) => {
    const res = await fetch(`${REST_URL}/${table}?user_id=eq.${me.userId}&select=*`, {
      headers: dataHeaders(me.token),
    });
    if (res.status === 404) return []; // the table hasn't been created yet
    return (await parse(res)) || [];
  };
  const [user, quizAttempts, notes, suggestions, games] = await Promise.all([
    getUser(me.token),
    read('quiz_attempts'),
    read('user_notes'),
    read('question_submissions'),
    read('game_progress'),
  ]);
  return {
    account: {
      name: user.user_metadata?.name ?? null,
      email: user.email,
      createdAt: user.created_at,
    },
    quizAttempts,
    notes,
    suggestions,
    games,
  };
}

// Permanently deletes the signed-in account (see api/delete-account.js).
export async function deleteAccount() {
  const session = await getFreshSession();
  if (!session?.access_token) throw new Error('Not logged in.');
  const res = await fetch('/api/delete-account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  await parse(res);
  saveSession(null);
}

// Restore a valid session on app load, refreshing the token if it's expired.
export async function restoreSession() {
  // If we just came back from a Google sign-in, adopt that session first.
  const oauth = await handleOAuthCallback();
  if (oauth) return oauth;

  const session = loadSession();
  if (!session?.access_token) return null;

  const now = Math.floor(Date.now() / 1000);
  // Refresh if expired or within 60s of expiring.
  if (session.expires_at && session.expires_at - now < 60) {
    if (!session.refresh_token) {
      saveSession(null);
      return null;
    }
    try {
      return await refresh(session.refresh_token);
    } catch {
      saveSession(null);
      return null;
    }
  }
  return session;
}
