// Background-tab call notifications, shared by the app-wide ring overlay
// (GlobalCallRing) and the in-chat call UI (InAppCall): while the tab is
// hidden, an incoming call surfaces as a system notification — reusing the
// message-push service worker, so a tap focuses the app and deep-links into
// the chat (sw.js notificationclick reads data.space_code). Shown only when
// the tab is hidden; when it's visible the full-screen ring is the alert.
// English by design — the call screens are English-only.

export type CallNotifyInfo = {
  callId: string;
  mode: "voice" | "video";
  spaceName: string;
  spaceCode: string;
};

export async function showCallNotification(info: CallNotifyInfo): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return;
    // `renotify`/`vibrate` are in the Notification spec but missing from
    // this lib's NotificationOptions — widen the type, don't drop them.
    const options: NotificationOptions & {
      renotify?: boolean;
      vibrate?: VibratePattern;
    } = {
      body: info.spaceName,
      tag: `call-${info.callId}`,
      renotify: true,
      icon: "/heymama.jpeg",
      badge: "/favicon.ico",
      vibrate: [150, 80, 150],
      data: { space_code: info.spaceCode },
    };
    await registration.showNotification(`Incoming ${info.mode} call`, options);
  } catch {
    /* notification refused — the in-app ring still works */
  }
}

/** Drop the call notification for this callId: answered, declined, the ring
 *  timed out, or the tab came back to the front (the full-screen ring is
 *  showing there anyway). */
export async function closeCallNotification(callId: string): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return;
    const notifications = await registration.getNotifications({ tag: `call-${callId}` });
    for (const notification of notifications) notification.close();
  } catch {
    /* ignore */
  }
}
