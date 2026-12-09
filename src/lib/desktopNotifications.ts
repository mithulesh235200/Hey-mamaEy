/**
 * Desktop (system) notifications — the WhatsApp-web style alert that pops
 * up while the app sits in another tab or window.
 *
 * The on/off preference reuses the same key the Settings toggle and the
 * web-push opt-in already read (`heymamaey.notifications`), so all three
 * stay in sync. Permission is only ever requested from a real user tap.
 */

export type DesktopNotifState = "unsupported" | "default" | "granted" | "denied";

const PREF_KEY = "heymamaey.notifications";

export function desktopNotificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationPermission(): DesktopNotifState {
  if (!desktopNotificationsSupported()) return "unsupported";
  return Notification.permission as DesktopNotifState;
}

/** Is the preference currently on? */
export function desktopNotificationsOn(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === "true";
  } catch {
    return false;
  }
}

function persist(on: boolean) {
  try {
    if (on) localStorage.setItem(PREF_KEY, "true");
    else localStorage.removeItem(PREF_KEY);
  } catch {
    /* storage denied — preference just won't stick */
  }
  window.dispatchEvent(new Event("heymamaey:preferences-updated"));
}

/**
 * Turn notifications ON: ask the browser for permission the first time
 * (must be called from a click handler), then record the preference.
 * Returns how it ended up so the caller can toast accordingly.
 */
export async function enableDesktopNotifications(): Promise<"on" | "denied" | "unsupported"> {
  if (!desktopNotificationsSupported()) return "unsupported";
  try {
    if (Notification.permission === "default") {
      const answer = await Notification.requestPermission();
      if (answer !== "granted") {
        persist(false);
        return "denied";
      }
    }
    if (Notification.permission !== "granted") {
      persist(false);
      return "denied";
    }
    persist(true);
    return "on";
  } catch {
    return "denied";
  }
}

/** Turn notifications OFF (permission stays, only the preference flips). */
export function disableDesktopNotifications(): void {
  persist(false);
}

/**
 * Fire one notification — silently does nothing when the preference is
 * off, permission is missing or the API is unavailable. `onClick` runs
 * after focusing the window (open the chat that pinged you).
 */
export function showDesktopNotification(options: {
  title: string;
  body: string;
  /** Collapses repeats for the same chat instead of stacking. */
  tag?: string;
  onClick?: () => void;
}): void {
  if (!desktopNotificationsOn() || !desktopNotificationsSupported()) return;
  if (Notification.permission !== "granted") return;
  try {
    const notification = new Notification(options.title, {
      body: options.body,
      icon: "/heymama.jpeg",
      ...(options.tag !== undefined ? { tag: options.tag } : {}),
    });
    notification.onclick = () => {
      window.focus();
      try {
        notification.close();
      } catch {
        /* already closed */
      }
      options.onClick?.();
    };
  } catch {
    /* some browsers throw on Notification() in insecure contexts */
  }
}
