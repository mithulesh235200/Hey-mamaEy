/**
 * Client side of message translation: the target-language preference, a
 * session cache (a translation survives scrolling and chat switches) and
 * in-flight dedupe so a double tap only ever sends one request.
 */
import { translateTextFn, type Translation } from "./translateServer";

export type { Translation };

export type Language = { code: string; label: string };

/** Targets offered in the "Translate to" picker (the app UI is English). */
export const LANGUAGES: Language[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिन्दी" },
  { code: "bn", label: "বাংলা" },
  { code: "ta", label: "தமிழ்" },
  { code: "te", label: "తెలుగు" },
  { code: "mr", label: "मराठी" },
  { code: "ur", label: "اردو" },
  { code: "ar", label: "العربية" },
  { code: "es", label: "Español" },
  { code: "pt", label: "Português" },
  { code: "fr", label: "Français" },
  { code: "de", label: "Deutsch" },
  { code: "it", label: "Italiano" },
  { code: "tr", label: "Türkçe" },
  { code: "ru", label: "Русский" },
  { code: "id", label: "Bahasa Indonesia" },
  { code: "vi", label: "Tiếng Việt" },
  { code: "ja", label: "日本語" },
  { code: "zh-CN", label: "中文" },
  { code: "ko", label: "한국어" },
];

const TARGET_KEY = "heymamaey.translateTarget";

function safeGet(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") localStorage.setItem(key, value);
  } catch {
    /* private mode / quota — the default still works */
  }
}

/** The language messages are translated into. Default: English. */
export function getTargetLang(): string {
  const saved = safeGet(TARGET_KEY);
  return saved && LANGUAGES.some((l) => l.code === saved) ? saved : "en";
}

/** True once the user has picked a language at least once. */
export function hasChosenTarget(): boolean {
  return safeGet(TARGET_KEY) !== null;
}

export function setTargetLang(code: string): void {
  safeSet(TARGET_KEY, code);
}

/** Display name for a language code (falls back to the code itself). */
export function languageLabel(code: string): string {
  return LANGUAGES.find((l) => l.code.toLowerCase() === code.toLowerCase())?.label ?? code;
}

/** A translation already shown this session for this message + target. */
export type ShownTranslation = Translation & { target: string };

const shown = new Map<string, ShownTranslation>();

export function peekTranslation(messageId: string, target: string): ShownTranslation | null {
  const hit = shown.get(messageId);
  return hit && hit.target === target ? hit : null;
}

export function rememberTranslation(messageId: string, value: ShownTranslation): void {
  if (shown.size >= 300) {
    // Map iteration follows insertion order → oldest entry goes first.
    const oldest = shown.keys().next().value;
    if (oldest !== undefined) shown.delete(oldest);
  }
  shown.set(messageId, value);
}

const inflight = new Map<string, Promise<Translation | null>>();

/** Translate (or recall) a message. Never rejects; null = couldn't. */
export function translateMessage(text: string, target: string): Promise<Translation | null> {
  const key = `${target}\u0000${text}`;
  const running = inflight.get(key);
  if (running) return running;
  const task = translateTextFn({ data: { text, target } })
    .then((result) => result ?? null)
    .catch(() => null)
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, task);
  return task;
}
