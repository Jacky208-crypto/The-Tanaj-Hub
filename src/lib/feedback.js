// Anonymous "did the site help you?" answers (supabase/feedback_setup.sql).
// Sent with the public key only, so it's never tied to an account.

const URL_BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_KEY;

export const feedbackEnabled = Boolean(URL_BASE && KEY);

export async function sendFeedback({ helped, usedFor, comment, language }) {
  const res = await fetch(`${URL_BASE}/rest/v1/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: KEY, Prefer: 'return=minimal' },
    body: JSON.stringify({ helped, used_for: usedFor, comment: comment.trim() || null, language }),
  });
  if (!res.ok) throw new Error(`Feedback failed (${res.status})`);
}
