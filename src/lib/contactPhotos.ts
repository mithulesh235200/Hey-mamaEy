// Contact photos (profile pictures): YOUR picture for a friend, stored on
// THIS device — the same "your view, your device" model as nicknames in
// contacts.ts. No server copy exists, so nothing syncs and nothing leaks:
// wipe the identity and they die with it. (YOUR OWN picture is the other
// way round: see profilePhotos.ts — that one lives on the server.)

import { useSyncExternalStore } from "react";
import type { ProfilePhotos } from "./profilePhotos";

const PHOTOS_KEY = "heymamaey.contactPhotos.v1";
const MAX_PHOTOS = 200;
/** 256px square JPEG ≈ 15–25 KB — plenty for an avatar circle at 2× DPR. */
const PHOTO_SIZE = 256;

/** contact id (identity code) → JPEG dataURL. */
export type ContactPhotos = Record<string, string>;

function loadPhotos(): ContactPhotos {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PHOTOS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: ContactPhotos = {};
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

function savePhotos(next: ContactPhotos) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PHOTOS_KEY, JSON.stringify(next));
  } catch {
    /* quota or storage denied — photos stay in memory for this session */
  }
}

let photos: ContactPhotos = typeof window === "undefined" ? {} : loadPhotos();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function set(next: ContactPhotos) {
  photos = next;
  savePhotos(next);
  emit();
}

export const contactPhotoStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => photos,
};

export function useContactPhotos(): ContactPhotos {
  return useSyncExternalStore(contactPhotoStore.subscribe, contactPhotoStore.get, () => ({}));
}

export function getContactPhoto(id: string): string | null {
  return photos[id] ?? null;
}

/**
 * Turn a picked image into a 256×256 cover-crop JPEG dataURL (center crop,
 * so any aspect ratio fills the circle). Rejects non-images and unreadable
 * files instead of storing a broken entry.
 */
export function fileToContactPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Pick an image file."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (!w || !h) throw new Error("empty image");
        // Cover-crop: scale up until both sides clear PHOTO_SIZE, then take
        // the centred square out of the source.
        const scale = Math.max(PHOTO_SIZE / w, PHOTO_SIZE / h);
        const cropW = PHOTO_SIZE / scale;
        const cropH = PHOTO_SIZE / scale;
        const sx = (w - cropW) / 2;
        const sy = (h - cropH) / 2;
        const canvas = document.createElement("canvas");
        canvas.width = PHOTO_SIZE;
        canvas.height = PHOTO_SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("canvas unavailable");
        ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      } catch (err) {
        reject(err instanceof Error ? err : new Error("resize failed"));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image failed to load"));
    };
    img.src = url;
  });
}

export function setContactPhoto(id: string, dataUrl: string): void {
  const key = (id ?? "").trim().toUpperCase();
  if (!key || !dataUrl.startsWith("data:image/")) return;
  const next: ContactPhotos = { ...photos, [key]: dataUrl };
  set(next);
}

export function removeContactPhoto(id: string): void {
  const key = (id ?? "").trim().toUpperCase();
  if (!(key in photos)) return;
  const next = { ...photos };
  delete next[key];
  set(next);
}

/** Drop every stored photo (fresh identity). */
export function clearContactPhotos(): void {
  if (Object.keys(photos).length === 0) return;
  set({});
}

/**
 * Photo for the friend linked to this space, else null (group rooms and
 * unlinked chats never have one). THEIR synced profile photo wins; the
 * picture you set on this device is the fallback. Structural params instead
 * of importing Contact so this module stays cycle-free against contacts.ts.
 */
export function photoForSpace(
  spaceCode: string,
  contacts: { id: string; spaceCode?: string }[],
  local: ContactPhotos,
  synced: ProfilePhotos,
): string | null {
  const code = (spaceCode ?? "").trim();
  if (!code) return null;
  const contact = contacts.find((c) => c.spaceCode === code);
  if (!contact) return null;
  return synced[contact.id] ?? local[contact.id] ?? null;
}
