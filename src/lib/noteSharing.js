// Sharing personal notes: by link, by email, and on the Community tab
// (supabase/note_sharing_setup.sql). The database functions decide who may do
// what; nothing here is a security check.

import { NoteConflictError, publicRpc, rpc } from './supabaseClient';

export const PERMISSIONS = ['read', 'comment', 'edit'];

// ---- For the owner. Each returns { link, people, publication, my_name }. ----
export const getNoteSharing = (noteId) => rpc('get_note_sharing', { nid: noteId });
export const setNoteLink = (noteId, permission) => rpc('set_note_link', { nid: noteId, new_permission: permission });
export const shareNoteWith = (noteId, email, permission, language) =>
  rpc('share_note_with', { nid: noteId, person_email: email, new_permission: permission, site_language: language });
export const unshareNoteWith = (noteId, email) => rpc('unshare_note_with', { nid: noteId, person_email: email });
// authorMode: 'account' | 'pen' | 'anonymous'
export const submitNotePublication = (noteId, authorMode, penName) =>
  rpc('submit_note_publication', { nid: noteId, author_mode: authorMode, pen_name: penName || null });
export const withdrawNotePublication = (noteId) => rpc('withdraw_note_publication', { nid: noteId });

export const shareUrl = (token) => `${window.location.origin}/shared/${token}`;

// ---- For the people it's shared with ----
// `at` is { token } for a link or { noteId } for an email invitation.
export const getSharedNote = ({ token, noteId }) =>
  publicRpc('get_shared_note', { nid: noteId || null, link_token: token || null });
export const listSharedWithMe = () => rpc('list_notes_shared_with_me');
export const leaveSharedNote = (noteId) => rpc('leave_shared_note', { nid: noteId });

// Returns the saved { title, body, revision, updated_at }, or throws a
// NoteConflictError if someone else saved since `revision`.
export async function saveSharedNote(noteId, token, { title, body, revision }) {
  const { saved, ...note } = await rpc('save_shared_note', {
    nid: noteId, link_token: token || null, new_title: title, new_body: body, expected_revision: revision,
  });
  if (!saved) throw new NoteConflictError(note);
  return note;
}

export const addNoteComment = (noteId, token, body) =>
  rpc('add_note_comment', { nid: noteId, link_token: token || null, comment_body: body });
export const deleteNoteComment = (commentId) => rpc('delete_note_comment', { comment_id: commentId });

// Removes a note of mine with no text left, unless it's shared. → true if removed
export const discardEmptyNote = (noteId) => rpc('discard_empty_note', { nid: noteId });

// ---- Community tab ----
export const COMMUNITY_PAGE = 50; // rows per call, set in list_public_notes()
export const listCommunityNotes = (skip = 0) => publicRpc('list_public_notes', { skip });
export const getCommunityNote = (id) => publicRpc('get_public_note', { pid: id });

// authorMode as in submitNotePublication. Returns the new comment.
export const addCommunityComment = (id, body, authorMode, penName) =>
  rpc('add_public_note_comment', { pid: id, comment_body: body, author_mode: authorMode, pen_name: penName || null });
// My own comment, or any comment for an admin.
export const deleteCommunityComment = (commentId) => rpc('delete_public_note_comment', { comment_id: commentId });
