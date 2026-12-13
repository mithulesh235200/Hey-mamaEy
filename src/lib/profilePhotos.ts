// My profile photo: YOUR picture for YOUR identity, saved on the server so
// every friend sees it in their chat list — the opposite of contactPhotos
// (device-local, never syncs). The synced copy always wins; a device-local
// photo stays as the fallback until the friend sets their own.

import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

const CACHE_KEY = "heymamaey.profilePhotos.v1";
const MAX_PHOTOS = 200;

/** user id (identity code, uppercased) → JPEG dataURL. */
export type ProfilePhotos = Record<string, string>;

function loadPhotos(): ProfilePhotos {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ProfilePhotos = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (id && typeof value === "string" && value.startsWith("data:image/")) {
        out[id] = value;
      }
      if (Object.keys(out).length >= MAX_PHOTOS) break;
    }
    return out;
  } catch {
    return {};
  }
}

function savePhotos(next: ProfilePhotos) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(next));
  } catch {
    /* quota or storage denied — photos stay in memory for this session */
  }
}

let photos: ProfilePhotos = typeof window === "undefined" ? {} : loadPhotos();
const listeners = new Set<() => void>();

function commit(next: ProfilePhotos) {
  photos = next;
  savePhotos(next);
  listeners.forEach((l) => l());
}

export const profilePhotoStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => photos,
};

/** Reactive view of every synced photo we know about. */
export function useProfilePhotos(): ProfilePhotos {
  return useSyncExternalStore(profilePhotoStore.subscribe, profilePhotoStore.get, () => ({}));
}

/** Trim + uppercase — the identity-code key every map is keyed by. */
function keyOf(id: string | null | undefined): string {
  return (id ?? "").trim().toUpperCase();
}

/** OUR photo: reactive, so the avatar updates the moment it is saved. */
export function useProfilePhoto(userId: string): string | null {
  const all = useProfilePhotos();
  const key = keyOf(userId);
  return key ? (all[key] ?? null) : null;
}

/** Ids already asked for this session — a list must not refetch per render. */
const asked = new Set<string>();

/**
 * Pull profile photos for a batch of identity codes. Ids already fetched
 * this session are skipped unless `fresh` — a chat opening re-asks for its
 * friend, so their newest picture shows even if they changed it while we
 * were away. Offline: whatever we have stays, and the ids are un-asked so
 * the next call retries them.
 */
export async function fetchProfilePhotos(ids: string[], opts?: { fresh?: boolean }): Promise<void> {
  const want = [...new Set(ids.map(keyOf).filter(Boolean))].filter(
    (id) => opts?.fresh || !asked.has(id),
  );
  if (want.length === 0) return;
  for (const id of want) asked.add(id);
  try {
    const { data, error } = await supabase.rpc("get_user_profile_photos", { p_user_ids: want });
    if (error) throw error;
    const rows = data ?? [];
    const found = new Set(rows.map((row) => keyOf(row.user_id)));
    const next: ProfilePhotos = { ...photos };
    // A fresh read must be able to ERASE: anyone we asked about whose photo
    // is gone (they removed it) loses their cached entry.
    for (const id of want) if (!found.has(id)) delete next[id];
    for (const row of rows) {
      const key = keyOf(row.user_id);
      if (key && typeof row.photo === "string" && row.photo.startsWith("data:image/")) {
        next[key] = row.photo;
      }
    }
    const changed =
      Object.keys(next).length !== Object.keys(photos).length ||
      Object.keys(next).some((key) => next[key] !== photos[key]);
    if (changed) commit(next);
  } catch {
    for (const id of want) asked.delete(id);
  }
}

/** Save OUR photo to the server — friends pick it up on their next load. */
export async function saveProfilePhoto(userId: string, dataUrl: string): Promise<boolean> {
  const uid = keyOf(userId);
  if (!uid || !dataUrl.startsWith("data:image/")) return false;
  try {
    const { error } = await supabase.rpc("set_user_profile_photo", {
      p_photo: dataUrl,
      p_user_id: uid,
    });
    if (error) throw error;
    asked.add(uid);
    commit({ ...photos, [uid]: dataUrl });
    return true;
  } catch {
    return false;
  }
}

/** Clear OUR photo (server first, then the local mirror). */
export async function removeProfilePhoto(userId: string): Promise<boolean> {
  const uid = keyOf(userId);
  if (!uid) return false;
  try {
    const { error } = await supabase.rpc("set_user_profile_photo", {
      p_photo: null,
      p_user_id: uid,
    });
    if (error) throw error;
    asked.add(uid);
    if (!(uid in photos)) return true;
    const next = { ...photos };
    delete next[uid];
    commit(next);
    return true;
  } catch {
    return false;
  }
}

/** Drop every cached photo (fresh identity). */
export function clearProfilePhotos(): void {
  asked.clear();
  if (Object.keys(photos).length === 0) return;
  commit({});
}
