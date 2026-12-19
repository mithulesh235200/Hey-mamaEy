// Background push notifications.
// - Native (Capacitor + FCM): full registration flow, below.
// - Web (PWA/desktop): Web Push via the service worker + VAPID. The
//   subscription JSON is stored as the "token" with platform='web', so the
//   same register_push_token / flushPushToken path uploads it and the edge
//   function (push-on-message) routes it through web-push instead of FCM.
//
// Server fan-out lives in supabase/functions/push-on-message.
import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { getBlockedUsers, getMutedUntil, store } from "./heymama";
import { getMentionOnlyCodes } from "./mentionOnly";
import { quietPayload } from "./quietHours";

const TOKEN_KEY = "heymamaey.pushToken";

// Public VAPID key (P-256). Pair private half is a Supabase secret
// (VAPID_PRIVATE_KEY) used only by the edge function. Regenerating the pair
// requires updating both.
const VAPID_PUBLIC_KEY =
  "BOPyW6q5hHfbKyNru3u5Eh3-XEz6CRmq74VdRhdLKG8dTUc5ueuuRJ5ziM7e_5Mmce4-3HOc1KKuAXYvihAAzRw";

export type PushHandlers = {
  /** Current anonymous user id (may be empty before hydrate). */
  getUserId: () => string;
  /** Open a space from a tapped notification (space code like 5509-1234). */
  onOpenSpace: (spaceCode: string) => void;
  /** Foreground message in a non-active space (app already chimes otherwise). */
  onForegroundMessage?: (spaceCode: string, title: string, body: string) => void;
};

function loadToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

function saveToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

/** Mirror this device's chat-mute map AND quiet-hours window onto its
 *  push token row. Push senders skip rows whose mute for the incoming
 *  space is still active, and skip rows whose quiet window is on right
 *  now — that's what makes 🔕 and 🌙 mean it in the background. */
async function syncPushMutes(userId: string, token: string): Promise<void> {
  const active: Record<string, number> = {};
  const now = Date.now();
  for (const [code, until] of Object.entries(getMutedUntil())) {
    if (until > now) active[code] = until;
  }
  try {
    await supabase.rpc("set_push_mutes", {
      p_user_id: userId,
      p_token: token,
      p_muted_until: active,
      // Quiet hours ride along with a fresh UTC offset, so the server
      // evaluates this device's nightly window in ITS local time.
      p_quiet_hours: quietPayload(),
    });
  } catch {
    /* best-effort — the next flush retries */
  }
}

/** Mirror this device's BLOCKLIST onto its push token row (user ID ->
 *  blocked-at ms). Push senders drop tokens whose owner blocked the
 *  author/sender — a blocked person can never buzz you in the background. */
async function syncPushBlocklist(userId: string, token: string): Promise<void> {
  try {
    await supabase.rpc("set_push_blocklist", {
      p_user_id: userId,
      p_token: token,
      p_blocked: getBlockedUsers(),
    });
  } catch {
    /* best-effort — the next flush retries */
  }
}

/** Mirror this device's MENTION-ONLY rooms (and my display name, which the
 *  edge function needs to spot "@Name") onto its push token row. A room on
 *  this list only ever buzzes for a message that pings the owner. */
async function syncPushMentionOnly(userId: string, token: string): Promise<void> {
  try {
    const name = (store.get().displayName ?? "").slice(0, 40);
    await supabase.rpc("set_push_mention_only", {
      p_user_id: userId,
      p_token: token,
      p_codes: getMentionOnlyCodes(),
      p_name: name,
    });
  } catch {
    /* best-effort — the next flush retries */
  }
}

/** Mirror this device's ARCHIVED rooms onto its push token row. An
 *  archived chat must stay silent while the app is closed (gap E) — the
 *  edge function drops tokens whose archive list holds the incoming room. */
async function syncPushArchived(userId: string, token: string): Promise<void> {
  try {
    await supabase.rpc("set_push_archived", {
      p_user_id: userId,
      p_token: token,
      p_codes: store.get().archivedCodes ?? [],
    });
  } catch {
    /* best-effort — the next flush retries */
  }
}

/** Uploads the stored token (FCM or web subscription) for this identity. */ export async function flushPushToken(
  userId: string,
): Promise<boolean> {
  const token = loadToken();
  if (!token || !userId) return false;
  try {
    const { error } = await supabase.rpc("register_push_token", {
      p_user_id: userId,
      p_token: token,
      p_platform: Capacitor.getPlatform(),
    });
    if (error) return false;
    // A (re)registered row starts with empty preference maps — ride this
    // device's mutes, quiet window, blocklist and archive list along so
    // they hold while the app is closed. Best-effort: the next flush
    // repairs a missed sync.
    await syncPushMutes(userId, token);
    await syncPushBlocklist(userId, token);
    await syncPushMentionOnly(userId, token);
    await syncPushArchived(userId, token);
    return true;
  } catch {
    return false;
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

function isWebPushSupported(): boolean {
  return (
    !Capacitor.isNativePlatform() &&
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/**
 * Subscribes this browser to Web Push and stores the subscription as the
 * push token. Returns false when unsupported, denied, or registration fails.
 * Safe to call repeatedly (an existing subscription is reused).
 */
export async function subscribeWebPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  try {
    const permission =
      Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") return false;

    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      }));
    saveToken(JSON.stringify(subscription.toJSON()));
    return true;
  } catch {
    return false;
  }
}

/**
 * User-gesture entry point (Settings toggle): subscribe + upload now.
 * On native this is a no-op — the Capacitor flow registers on launch.
 */
export async function enablePushForUser(userId: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return true;
  if (!(await subscribeWebPush())) return false;
  return flushPushToken(userId);
}

/** Settings toggle OFF: unsubscribe so the push service stops delivering.
 *  The next fan-out gets 410 and the edge function deletes the token row. */
export async function disableWebPush(): Promise<void> {
  if (!isWebPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  } catch {
    /* ignore */
  }
}

/**
 * App-lock screen is up: pause background push so a notification preview
 * can't reveal real messages over a locked (or duress) app. Web: drop the
 * browser subscription — the push service stops delivering, so the service
 * worker shows nothing. Native: unregister from FCM (the stored token key
 * is untouched; the normal init path re-registers after unlock).
 */
export async function suppressPushForLock(): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      await PushNotifications.unregister();
    } catch {
      /* plugin missing — nothing registered in the first place */
    }
    return;
  }
  if (!isWebPushSupported()) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) await subscription.unsubscribe();
  } catch {
    /* ignore */
  }
}

/** Registers for push. Native: full FCM flow. Web: re-subscribes silently
 *  when permission was already granted AND the user hasn't opted out. */
export async function initPushNotifications(handlers: PushHandlers): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    if (!isWebPushSupported() || Notification.permission !== "granted") return;
    // Respect the Settings toggle: never re-subscribe after an opt-out.
    let optedIn = false;
    try {
      optedIn = localStorage.getItem("heymamaey.notifications") === "true";
    } catch {
      optedIn = false;
    }
    if (!optedIn) return;
    // Silent path: permission already granted from a previous visit — no
    // prompt, just make sure a live subscription exists and is uploaded.
    const ok = await subscribeWebPush();
    if (ok) void flushPushToken(handlers.getUserId());
    return;
  }
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");

    const perm = await PushNotifications.checkPermissions();
    if (perm.receive !== "granted") {
      const req = await PushNotifications.requestPermissions();
      if (req.receive !== "granted") return;
    }

    await PushNotifications.register();

    PushNotifications.addListener("registration", ({ value }) => {
      if (!value) return;
      saveToken(value);
      void flushPushToken(handlers.getUserId());
    });

    PushNotifications.addListener("registrationError", () => {
      /* push stays unavailable; in-app sounds still work */
    });

    PushNotifications.addListener("pushNotificationReceived", (notification) => {
      const spaceCode = (notification.data?.space_code as string | undefined) || "";
      if (spaceCode) {
        handlers.onForegroundMessage?.(
          spaceCode,
          notification.title || "New message",
          notification.body || "",
        );
      }
    });

    PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      const spaceCode = (notification.data?.space_code as string | undefined) || "";
      if (spaceCode) handlers.onOpenSpace(spaceCode);
    });
  } catch {
    /* plugin missing (web/PWA) — notifications simply stay in-app */
  }
}
