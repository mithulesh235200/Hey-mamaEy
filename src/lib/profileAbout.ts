// My About line: YOUR short status for YOUR identity, saved on the server
// so every friend sees it on your chat's info screen — the same sync model
// as profilePhotos.ts (and unlike contactPhotos, which never leave the
// device). Cached locally so the line shows even offline.

import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

const CACHE_KEY = "heymamaey.profileAbouts.v1";
/** Same cap the server enforces (WhatsApp's About limit). */
export const ABOUT_MAX = 140;

/** user id (identity code, uppercased) → About line. */
export type ProfileAbouts = Record<string, string>;

function loadAbouts(): ProfileAbouts {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ProfileAbouts = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (id && typeof value === "string" && value.trim()) out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function saveAbouts(next: ProfileAbouts) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    /* quota or storage denied — lines stay in memory for this session */
  }
}

let abouts: ProfileAbouts = typeof window === "undefined" ? {} : loadAbouts();
const listeners = new Set<() => void>();

function commit(next: ProfileAbouts) {
  abouts = next;
  saveAbouts(next);
  listeners.forEach((l) => l());
}

const profileAboutStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => abouts,
};

/** Reactive view of every About line we know about. */
export function useProfileAbouts(): ProfileAbouts {
  return useSyncExternalStore(profileAboutStore.subscribe, profileAboutStore.get, () => ({}));
}

/** Trim + uppercase — the identity-code key every map is keyed by. */
function keyOf(id: string | null | undefined): string {
  return (id ?? "").trim().toUpperCase();
}

/** OUR line: reactive, so the editor updates the moment it is saved. */
export function useProfileAbout(userId: string): string | null {
  const all = useProfileAbouts();
  const key = keyOf(userId);
  return key ? (all[key] ?? null) : null;
}

/** Ids already asked for this session — a list must not refetch per render. */
const asked = new Set<string>();

/**
 * Pull About lines for a batch of identity codes. Ids already fetched this
 * session are skipped unless `fresh` — opening a chat re-asks for its
 * friend, so their newest line shows even if they changed it while we were
 * away. Offline: whatever we have stays, and the ids are un-asked so the
 * next call retries them.
 */
export async function fetchProfileAbouts(ids: string[], opts?: { fresh?: boolean }): Promise<void> {
  const want = [...new Set(ids.map(keyOf).filter(Boolean))].filter(
    (id) => opts?.fresh || !asked.has(id),
  );
  if (want.length === 0) return;
  for (const id of want) asked.add(id);
  try {
    const { data, error } = await supabase.rpc("get_user_profile_abouts", { p_user_ids: want });
    if (error) throw error;
    const rows = data ?? [];
    const found = new Set(rows.map((row) => keyOf(row.user_id)));
    const next: ProfileAbouts = { ...abouts };
    // A fresh read must be able to ERASE: anyone we asked about whose line
    // is gone (they cleared it) loses their cached entry.
    for (const id of want) if (!found.has(id)) delete next[id];
    for (const row of rows) {
      const key = keyOf(row.user_id);
      if (key && typeof row.about === "string" && row.about.trim()) next[key] = row.about;
    }
    const changed =
      Object.keys(next).length !== Object.keys(abouts).length ||
      Object.keys(next).some((key) => next[key] !== abouts[key]);
    if (changed) commit(next);
  } catch {
    for (const id of want) asked.delete(id);
  }
}

/** Save OUR line to the server — trimmed and capped to ABOUT_MAX. */
export async function saveProfileAbout(userId: string, about: string): Promise<boolean> {
  const uid = keyOf(userId);
  const text = about.trim().slice(0, ABOUT_MAX);
  if (!uid) return false;
  try {
    const { error } = await supabase.rpc("set_user_profile_about", {
      p_about: text || null,
      p_user_id: uid,
    });
    if (error) throw error;
    asked.add(uid);
    const next = { ...abouts };
    if (text) next[uid] = text;
    else delete next[uid];
    commit(next);
    return true;
  } catch {
    return false;
  }
}

/** Clear OUR line (server first, then the local mirror). */
export async function removeProfileAbout(userId: string): Promise<boolean> {
  return saveProfileAbout(userId, "");
}

/** Drop every cached line (fresh identity). */
export function clearProfileAbouts(): void {
  asked.clear();
  if (Object.keys(abouts).length === 0) return;
  commit({});
}
