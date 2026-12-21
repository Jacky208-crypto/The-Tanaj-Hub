// "Did the site help you?" answers (supabase/feedback_setup.sql).
// Includes the name the person typed. Sent with the public key only, so it's
// not linked to their account.

const URL_BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_KEY;

export const feedbackEnabled = Boolean(URL_BASE && KEY);

export async function sendFeedback({ name, helped, usedFor, comment, language }) {
  const res = await fetch(`${URL_BASE}/rest/v1/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: KEY, Prefer: 'return=minimal' },
    body: JSON.stringify({ name: name.trim(), helped, used_for: usedFor, comment: comment.trim(), language }),
  });
  if (!res.ok) throw new Error(`Feedback failed (${res.status})`);
}
