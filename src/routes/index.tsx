import { createFileRoute } from "@tanstack/react-router";
import { Menu, MessageCircle, Search } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { MobileHome, type MobileTab } from "@/components/chat/MobileHome";
import { LockScreen } from "@/components/chat/LockScreen";
import { ChatLockGate } from "@/components/chat/ChatLockGate";
import { ConfirmHost } from "@/components/chat/ConfirmHost";
import { GlobalCallRing } from "@/components/chat/GlobalCallRing";
import { Sidebar } from "@/components/chat/Sidebar";
import {
  filterRetained,
  getUnreadCount,
  hydrate,
  isChatMuted,
  isUserBlocked,
  joinSpace,
  markSpaceAsRead,
  markSpaceMessagesDelivered,
  REPORT_PREFIX,
  requestMessageJump,
  setActiveSpace,
  useChatState,
  withoutHidden,
  type Message,
} from "@/lib/heymama";
import { needsAppLock } from "@/lib/appLock";
import { isHiddenByLock, pendingLocks, useChatLock } from "@/lib/chatLock";
import { orderChatList } from "@/lib/chatOrder";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import { getChatTone, playChatTone } from "@/lib/chatTones";
import { showDesktopNotification } from "@/lib/desktopNotifications";
import { drawGuessPreviewLabel, isDrawGuessControl } from "@/lib/drawGuess";
import { gamePreviewLabel, isGameControl } from "@/lib/games";
import { POLL_VOTE_PREFIX } from "@/lib/polls";
import { flushPushToken, initPushNotifications, suppressPushForLock } from "@/lib/push";
import { isQuietNow } from "@/lib/quietHours";
import { dmRequestStore, refreshDmRequests } from "@/lib/dmRequests";
import { useLinkedDeviceRevocation } from "@/lib/linkedDevices";
import { startStorageHealthMonitor } from "@/lib/storageHealth";
import { announce, useGlobalFocusTrap, useLayeredEscape } from "@/lib/a11y";
import { startJoinApprovalPoll, requestApproval } from "@/lib/joinApproval";
import { isMentionOnly, messagePingsMe } from "@/lib/mentionOnly";
import { watchPreviewLabel } from "@/lib/watchTogether";

const ChatPanel = lazy(() =>
  import("@/components/chat/ChatPanel").then((m) => ({ default: m.ChatPanel })),
);
const ForwardDialog = lazy(() =>
  import("@/components/chat/ForwardDialog").then((m) => ({ default: m.ForwardDialog })),
);
const SettingsModal = lazy(() =>
  import("@/components/chat/SettingsModal").then((m) => ({ default: m.SettingsModal })),
);
// Search only ever opens on Ctrl+K / the magnifier, so its module (and its
// deps) stay out of the first-paint graph — same treatment as Settings.
const SearchOverlay = lazy(() =>
  import("@/components/chat/SearchOverlay").then((m) => ({ default: m.SearchOverlay })),
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "HeyMamaEy — Anonymous Code-Based Chat & File Sharing" },
      {
        name: "description",
        content:
          "Private chat and file sharing with random ID codes. No phone number, no email — create a Space, share the code, send text, photos, video, voice notes and documents.",
      },
      {
        property: "og:title",
        content: "HeyMamaEy — Anonymous Code-Based Chat & File Sharing",
      },
      {
        property: "og:description",
        content:
          "Zero-credential messaging. Generate an ID, create a Space, share the number, chat with media.",
      },
    ],
  }),
  component: Index,
});

function Index() {
  const state = useChatState();
  // NOTE: hydrate() is intentionally NOT called during render — it schedules
  // timers and writes localStorage. The [lockState] effect below is its only
  // caller, and only once the lock screen (if any) has been satisfied.
  // A forward target is a LIST: single ⋯ → Forward passes one message,
  // bulk select passes the whole selection.
  const [forwarding, setForwarding] = useState<Message[] | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  // One trap for every modal in the app (Tab stays inside, focus returns
  // to the opener on close) — see src/lib/a11y.ts.
  useGlobalFocusTrap();
  useLayeredEscape();
  // Auto-join the moment a host approves my pending join request (gap #9);
  // also flips local cards to "declined" while we're waiting.
  useEffect(() => startJoinApprovalPoll(), []);
  const [mobileTab, setMobileTab] = useState<MobileTab>("spaces");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileQuickBar, setMobileQuickBar] = useState(true);
  // QR-linked computers heartbeat every 30s; when the phone logs one out,
  // the next tick wipes this device's identity (see linkedDevices.ts).
  useLinkedDeviceRevocation(state.userId);
  // App lock: "unknown" until the first client effect decides (the server
  // can't know, and the first client render must match the SSR HTML — both
  // show the generic splash), then "locked" (passcode screen) or
  // "unlocked" (normal boot → hydrate).
  const [lockState, setLockState] = useState<"unknown" | "locked" | "unlocked">("unknown");
  const lockRef = useRef(lockState);
  lockRef.current = lockState;
  const backState = useRef({
    activeSpace: false,
    mobileOpen: false,
    mobileTab: "spaces" as MobileTab,
    settingsOpen: false,
  });
  const activeSpace = useMemo(
    () => state.spaces.find((s) => s.id === state.activeSpaceId) ?? null,
    [state.spaces, state.activeSpaceId],
  );
  // Chat Lock: a locked, unauthenticated Space renders the passcode gate
  // instead of the chat — this covers every way a chat can open (list tap,
  // search jump, contact DM, deep link), not just the sidebar.
  const chatLockState = useChatLock();
  const activeSpaceLocked = activeSpace !== null && isHiddenByLock(chatLockState, activeSpace.code);
  // Messages the user deleted for themselves never render anywhere, and
  // messages past their Space's auto-destruct window are hidden everywhere
  // (client-side mirror of the server-side prune).
  const visibleMessages = useMemo(
    () => filterRetained(withoutHidden(state.messages, state.hiddenMessageIds, state.clearedChats)),
    [state.messages, state.hiddenMessageIds, state.clearedChats],
  );
  const activeMessages = useMemo(() => {
    if (!activeSpace) return [];
    return visibleMessages.filter((m) => m.spaceId === activeSpace.id);
  }, [visibleMessages, activeSpace]);

  // Browser tab: WhatsApp-style "(3) HeyMamaEy" — total unread across all
  // chats. The plain route title is captured once (it comes from the route
  // head) and restored whenever the count drops to zero / on unmount.
  const baseTitleRef = useRef<string | null>(null);
  useEffect(() => {
    if (baseTitleRef.current === null) {
      baseTitleRef.current = document.title || "HeyMamaEy";
    }
    const base = baseTitleRef.current;
    let total = 0;
    for (const s of state.spaces) {
      total += getUnreadCount(s.id, visibleMessages, state.userId, state.readTimestamps);
    }
    document.title = total > 0 ? `(${total}) ${base}` : base;
    return () => {
      document.title = base;
    };
  }, [state.spaces, visibleMessages, state.userId, state.readTimestamps]);

  // Keep the back-button shim's snapshot fresh after every commit instead of
  // mutating the ref during render (a render-phase side effect).
  useEffect(() => {
    backState.current = {
      activeSpace: Boolean(activeSpace),
      mobileOpen,
      mobileTab,
      settingsOpen,
    };
  });

  // Decide the lock state once on the client (see SSR note above).
  useEffect(() => {
    setLockState(needsAppLock() ? "locked" : "unlocked");
  }, []);

  // The only hydrate() call in the app: fires when there is no lock, or as
  // soon as the lock screen is satisfied. Never before — hydrate() loads
  // the real identity, which the lock screen must not reveal.
  useEffect(() => {
    if (lockState !== "unlocked") return;
    hydrate();
  }, [lockState]);

  useEffect(() => {
    // Warm the Settings chunk on first USER INTENT, never on a timer. The
    // old idle preload still fetched 70 kB on every single visit — including
    // visits that never open Settings — which is exactly what Lighthouse
    // counts as unused JavaScript. Any real pointer/key/touch input always
    // precedes a click on Settings, so the chunk is just as warm for anyone
    // who opens it and costs nothing for everyone else.
    const preloadSettings = () => void import("@/components/chat/SettingsModal");
    const INTENT_EVENTS = [
      "pointermove",
      "pointerdown",
      "touchstart",
      "keydown",
      "focusin",
    ] as const;
    const onIntent = () => {
      for (const ev of INTENT_EVENTS) window.removeEventListener(ev, onIntent);
      preloadSettings();
    };
    for (const ev of INTENT_EVENTS) {
      window.addEventListener(ev, onIntent, { once: true, passive: true });
    }
    const syncPreferences = () => {
      setMobileQuickBar(localStorage.getItem("heymamaey.mobileBar") !== "false");
      const density = localStorage.getItem("heymamaey.density") || "comfortable";
      document.documentElement.setAttribute("data-density", density);
      // Text size: the root font size everything rem-based scales from.
      // An unknown/absent value falls back to Medium (16px).
      const textSize = localStorage.getItem("heymamaey.textSize");
      document.documentElement.setAttribute(
        "data-text-size",
        textSize === "sm" || textSize === "lg" || textSize === "xl" ? textSize : "md",
      );
    };
    syncPreferences();
    window.addEventListener("heymamaey:preferences-updated", syncPreferences);
    return () => {
      for (const ev of INTENT_EVENTS) window.removeEventListener(ev, onIntent);
      window.removeEventListener("heymamaey:preferences-updated", syncPreferences);
    };
  }, []);

  // Storage health: warn (once, dismissibly) when the device is so full
  // that drafts/schedules/offline queues start failing silently. Only
  // after unlock — no toasts over the lock screen.
  useEffect(() => {
    if (lockState !== "unlocked") return;
    return startStorageHealthMonitor();
  }, [lockState]);

  // Global search shortcut: Ctrl/Cmd+K toggles the search overlay.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const userIdRef = useRef(state.userId);
  userIdRef.current = state.userId;
  const stateRef = useRef(state);
  stateRef.current = state;

  // Gap M: delivered receipts (✓✓). Whenever an incoming message sitting in
  // memory isn't stamped with this identity yet, tell the server the device
  // received it — batched per room, idempotent server-side. Runs here (app
  // shell, always mounted) so delivery registers even when the chat is
  // closed; the session ref stops re-renders and window refreshes from
  // re-firing for rows we already acknowledged this session. A FAILED flush
  // schedules its own retry (5 s) below instead of waiting for some
  // unrelated state change to re-run this effect — otherwise one network
  // blip could leave the sender stuck on a single ✓ forever.
  const deliveredRef = useRef<Set<string>>(new Set());
  const [deliveryRetry, setDeliveryRetry] = useState(0);
  const [deliveryRetryDue, setDeliveryRetryDue] = useState(false);
  useEffect(() => {
    const uid = state.userId;
    if (!uid) return;
    const codeById = new Map(state.spaces.map((s) => [s.id, s.code]));
    const pending = new Map<string, { code: string; ids: string[] }>();
    for (const m of state.messages) {
      if (m.queued || m.imported || !m.authorId || m.authorId === uid) continue;
      if ((m.deliveredBy ?? []).includes(uid)) continue;
      if (deliveredRef.current.has(m.id)) continue;
      const code = codeById.get(m.spaceId);
      if (!code) continue;
      let entry = pending.get(m.spaceId);
      if (!entry) {
        entry = { code, ids: [] };
        pending.set(m.spaceId, entry);
      }
      entry.ids.push(m.id);
    }
    if (pending.size === 0) return;
    const attempts = [...pending.values()].map((entry) =>
      markSpaceMessagesDelivered(entry.code, uid).then((ok) => {
        if (ok) for (const id of entry.ids) deliveredRef.current.add(id);
        return ok;
      }),
    );
    // Any room that failed keeps its ids unstamped — arm the retry. A full
    // success disarms it, cancelling a pending timer from an earlier blip.
    void Promise.all(attempts).then((oks) => {
      setDeliveryRetryDue(oks.some((ok) => !ok));
    });
  }, [state.messages, state.userId, state.spaces, deliveryRetry]);

  // The 5-second retry loop: fires only after a failure, then clears its
  // own flag and re-runs the flush above. Cleanup cancels the timer on
  // unmount or when a newer result settles the flag first.
  useEffect(() => {
    if (!deliveryRetryDue) return;
    const timer = window.setTimeout(() => {
      setDeliveryRetryDue(false);
      setDeliveryRetry((n) => n + 1);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [deliveryRetryDue]);

  // Background chats: the store now refreshes rooms that aren't open, so
  // badges and previews update on their own — this effect is the ALERT half.
  // Same rules as ChatPanel's incoming-message effect, applied to every room
  // EXCEPT the one on screen (ChatPanel still owns that one): a message in
  // another chat chimes, is announced to screen readers, and raises a
  // desktop notification when the tab is hidden.
  const contacts = useContacts();
  const bgKnownRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!state.ready || !state.userId) return;
    const known = bgKnownRef.current;
    if (known === null) {
      // First run after boot: everything already loaded is history, not news.
      bgKnownRef.current = new Set(visibleMessages.map((m) => m.id));
      return;
    }
    const fresh = visibleMessages.filter(
      (m) =>
        !known.has(m.id) &&
        m.spaceId !== state.activeSpaceId &&
        !m.imported &&
        m.authorId !== state.userId &&
        !m.text?.startsWith(POLL_VOTE_PREFIX) &&
        !m.text?.startsWith(REPORT_PREFIX) &&
        !isUserBlocked(m.authorId) &&
        !isGameControl(m.text) &&
        !isDrawGuessControl(m.text) &&
        // History that surfaces late (room adoption, chat import, snapshot
        // restore) isn't news — only genuinely recent messages alert.
        Date.now() - m.createdAt < 10 * 60_000,
    );
    for (const m of visibleMessages) known.add(m.id);
    if (known.size > 2000) {
      // Bound the set, same trick as ChatPanel: rebuild from what's on screen.
      bgKnownRef.current = new Set(visibleMessages.map((m) => m.id));
    }
    const last = fresh.at(-1);
    if (!last) return;
    const room = state.spaces.find((s) => s.id === last.spaceId);
    if (!room) return;
    const muted = isChatMuted(state.mutedUntil, room.code);
    const archived = state.archivedCodes.includes(room.code);
    // Mention-only rooms only alert when the message actually pings me.
    const mentionOnly = isMentionOnly(room.code);
    const heldBack = mentionOnly && !messagePingsMe(last.text, state.displayName);
    const quiet = isQuietNow();
    const soundsOff = localStorage.getItem("heymamaey.sounds") === "false";
    const silenced = soundsOff || muted || archived || quiet || heldBack;
    // A chat with a custom tone plays it; everything else gets the classic
    // receive chime (chatTones' "default" tone is that same shape).
    playChatTone(getChatTone(room.code), silenced);
    const isEncrypted = Boolean(last.locked || last.text?.startsWith("__enc1__"));
    const bodyText = isEncrypted
      ? ""
      : (drawGuessPreviewLabel(last.text) ??
        watchPreviewLabel(last.text) ??
        gamePreviewLabel(last.text) ??
        last.text ??
        "");
    const title = chatTitleFor(room, contacts);
    // Screen readers hear it through the polite live region — independent of
    // sound, visibility and notification permission. Encrypted content is
    // never spoken, same rule as ChatPanel.
    announce(
      `New message in ${title} from ${last.authorName}: ${
        isEncrypted
          ? "an encrypted message"
          : bodyText || (last.fileName ? "shared media" : "a message")
      }`,
    );
    const notificationsOn = localStorage.getItem("heymamaey.notifications") === "true";
    if (document.hidden && notificationsOn && !muted && !archived && !quiet && !heldBack) {
      // Never leak encrypted content in the preview; clicking the alert
      // opens the chat that the message actually landed in.
      showDesktopNotification({
        title: `New message in ${title}`,
        body: `${last.authorName}: ${bodyText || last.fileName || "Shared media"}`,
        tag: `space-${last.spaceId}`,
        onClick: () => {
          setActiveSpace(last.spaceId);
          markSpaceAsRead(last.spaceId);
        },
      });
    }
  }, [
    visibleMessages,
    state.ready,
    state.userId,
    state.activeSpaceId,
    state.spaces,
    state.mutedUntil,
    state.archivedCodes,
    state.displayName,
    contacts,
  ]);

  // Alt+↑ / Alt+↓ walks the chat list in the sidebar's own order (pinned →
  // recent → rest), so desktop users can flip conversations mouse-free.
  // Skipped while the caret sits in a field or any modal is open, so it
  // never fights text editing, search results, or dialog navigation.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const current = stateRef.current;
      const list = orderChatList(current.spaces, current, pendingLocks(chatLockState));
      if (list.length === 0) return;
      e.preventDefault();
      const down = e.key === "ArrowDown";
      const index = list.findIndex((s) => s.id === current.activeSpaceId);
      // Nothing open yet: ↓ starts at the top, ↑ at the bottom. Both ends
      // wrap around so the list loops like a ring.
      const next =
        index === -1
          ? down
            ? 0
            : list.length - 1
          : (((down ? index + 1 : index - 1) % list.length) + list.length) % list.length;
      const space = list[next];
      if (!space || space.id === current.activeSpaceId) return;
      setActiveSpace(space.id);
      // Mirror a list tap on mobile: leave the chat list so the opened chat
      // is what's on screen (harmless on desktop, where this stays put).
      setMobileOpen(false);
      setMobileTab("spaces");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chatLockState]);

  // Background push notifications: native FCM flow, or silent Web Push
  // re-subscribe on web/PWA (no-op until the user enables them in Settings).
  // While the lock screen is up we go the other way and PAUSE push, so a
  // notification preview can never reveal real messages over a locked (or
  // duress) app; the normal path resumes it right after unlock.
  useEffect(() => {
    if (lockState === "unknown") return;
    if (lockState === "locked") {
      void suppressPushForLock();
      return;
    }
    void initPushNotifications({
      getUserId: () => userIdRef.current,
      onOpenSpace: (code) => {
        void (async () => {
          let joined: Awaited<ReturnType<typeof joinSpace>> = null;
          let approvalNoted = false;
          try {
            joined = await joinSpace(code);
          } catch (e) {
            const msg = e instanceof Error ? e.message : "";
            if (msg.includes("SPACE_JOIN_PENDING")) {
              // Host gates this room: send a request instead of failing.
              const outcome = await requestApproval(code, userIdRef.current || "You");
              approvalNoted = true; // requestApproval path already toasted
              if (outcome === "pending") toast.info(t("ap.sent"), { description: code });
              else if (outcome === "approved") joined = await joinSpace(code).catch(() => null);
              else toast.error(t("ap.requestFailed"));
            }
          }
          if (!joined) {
            // requestApproval already toasted for the pending case; only
            // plain "no such space" needs the expired message.
            if (!approvalNoted) {
              toast.error("Invite expired", {
                description: "No Space exists with that code anymore.",
              });
            }
            return;
          }
          markSpaceAsRead(joined.id);
          setMobileTab("spaces");
          setMobileOpen(false);
        })();
      },
      onForegroundMessage: (code, title, body) => {
        const current = stateRef.current;
        const space = current.spaces.find((s) => s.code === code);
        // Already viewing it: the in-app chime already fired.
        if (space && space.id === current.activeSpaceId) return;
        // Muted chat — the chime and the desktop notification both honour
        // this; the toast must not be the one that betrays the mute.
        if (isChatMuted(current.mutedUntil, code)) return;
        // Archived chat: hidden means hidden — no toast for a room the
        // user filed away (gap E, same silence as mute).
        if (current.archivedCodes.includes(code)) return;
        // Mention-only room: the body is the message snippet, so a message
        // that doesn't ping me stays as quiet as the chime keeps it.
        if (isMentionOnly(code) && !messagePingsMe(body, current.displayName)) return;
        // Night window: quiet hours silence every alert, toast included.
        if (isQuietNow()) return;
        toast.info(title, { description: body || code });
      },
    });
  }, [lockState]);

  useEffect(() => {
    // Mutes, quiet hours, the blocklist and the archive list all live on
    // the token row, so every change re-flushes — a fresh row starts empty
    // and would buzz for muted/archived chats / blocked people otherwise.
    if (state.userId && state.mutedUntil && state.blockedUsers) {
      void flushPushToken(state.userId);
    }
  }, [state.userId, state.mutedUntil, state.blockedUsers, state.archivedCodes]);

  // Stranger message requests: poll the inbox (and on reconnect) so the
  // People → Requests queue stays live, and announce genuinely new arrivals.
  // Requests from saved contacts are auto-accepted inside refreshDmRequests
  // before we see them, so they never toast here. Skipped while the lock
  // screen is up — no network chatter, no request toasts over the lock.
  useEffect(() => {
    if (lockState !== "unlocked") return;
    const known = new Set(dmRequestStore.get().map((r) => r.requester));
    const poll = () => {
      // Hidden tabs don't poll — one catch-up run fires on return below.
      if (document.hidden) return;
      void refreshDmRequests(true).then((list) => {
        const fresh = list.filter((r) => !known.has(r.requester));
        known.clear();
        for (const r of list) known.add(r.requester);
        const first = fresh[0];
        if (first) {
          toast.info(first.name ? `Message request from ${first.name}` : "New message request", {
            description: "Open People to accept or decline.",
            duration: 6000,
          });
        }
      });
    };
    const onVisible = () => {
      if (!document.hidden) poll();
    };
    poll();
    const timer = window.setInterval(poll, 20000);
    window.addEventListener("online", poll);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [lockState]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let active = true;
    let removeListener: (() => void) | undefined;

    void App.addListener("backButton", () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return;
      }

      // In a chat (list hidden) -> system Back opens the Spaces list, never Profile.
      if (activeSpace && !mobileOpen) {
        setMobileTab("spaces");
        setMobileOpen(true);
        return;
      }

      // On the mobile list overlay: Profile tab -> Spaces tab, Spaces tab -> exit app.
      if (mobileOpen && mobileTab !== "spaces") {
        setMobileTab("spaces");
        return;
      }

      void App.minimizeApp();
    }).then((listener) => {
      if (active) removeListener = () => void listener.remove();
      else void listener.remove();
    });

    return () => {
      active = false;
      removeListener?.();
    };
  }, [activeSpace, mobileOpen, mobileTab, settingsOpen]);

  // Android browsers do not emit Capacitor's backButton event. Keep a same-page
  // history entry so the browser's Back action returns to the Spaces list.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;

    // Only mobile has an overlay for Back to dismiss — there the Spaces list is
    // a full-screen sheet, whereas on desktop the sidebar is permanently
    // visible. Pushing a duplicate entry unconditionally made the first TWO
    // desktop Back presses do nothing at all, and the handler set `mobileOpen`,
    // which was invisible at the time but later dropped the mobile list over an
    // open chat after a resize. Settings still closes on Escape, backdrop click
    // and its own button, so desktop needs no shim entry of its own.
    if (!window.matchMedia("(max-width: 767px)").matches) return;

    const backEntry = { heyMamaEyBackEntry: true };
    window.history.pushState(backEntry, "", window.location.href);

    const handleBrowserBack = () => {
      const current = backState.current;
      // Re-check per event: the shim outlives orientation/resize changes, and
      // opening the mobile overlay from a desktop-sized window is a no-op.
      const mobileViewport = window.matchMedia("(max-width: 767px)").matches;
      if (current.settingsOpen) {
        setSettingsOpen(false);
      } else if (mobileViewport && current.activeSpace && !current.mobileOpen) {
        // In a chat -> browser Back opens the Spaces list, never Profile.
        setMobileTab("spaces");
        setMobileOpen(true);
      } else if (mobileViewport && current.mobileOpen && current.mobileTab !== "spaces") {
        // On the mobile list overlay on Profile -> go to Spaces.
        setMobileTab("spaces");
        setMobileOpen(true);
      } else {
        // Already on the Spaces list / welcome screen: let the browser
        // navigate normally instead of trapping the user.
        return;
      }

      window.history.pushState(backEntry, "", window.location.href);
    };

    window.addEventListener("popstate", handleBrowserBack);
    return () => {
      window.removeEventListener("popstate", handleBrowserBack);
      // Drop the shim entry we pushed so repeated mounts don't stack
      // duplicates. Only when it is still the current entry — navigating
      // away via the router replaces history state, keeping this a no-op.
      if (window.history.state?.heyMamaEyBackEntry) {
        window.history.go(-1);
      }
    };
  }, []);

  // Global-search result click: arm the jump FIRST (so the chat reveals the
  // message as soon as its messages load), then open the space. On mobile,
  // close the list overlay so the opened chat is what's on screen.
  const navigateFromSearch = (spaceId: string, messageId?: string) => {
    if (messageId) requestMessageJump(messageId);
    setActiveSpace(spaceId);
    setMobileOpen(false);
    setMobileTab("spaces");
    setSearchOpen(false);
  };

  // Gap C: while a passcode is set, the lock screen owns the whole app —
  // no sidebar, chats or names render behind it. This also means a leftover
  // lock config can no longer strand the boot on the splash forever.
  if (lockState === "locked") {
    return <LockScreen onUnlocked={() => setLockState("unlocked")} />;
  }

  if (!state.ready) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6 text-foreground">
        <div className="flex max-w-xs flex-col items-center text-center">
          <img
            src="/heymama.jpeg"
            srcSet="/heymama-160.webp 160w, /heymama-320.webp 320w, /heymama.jpeg 512w"
            sizes="80px"
            width={80}
            height={80}
            alt="Hey Mama"
            className="size-20 rounded-3xl object-cover shadow-lg glow-ring"
          />
          <p className="mt-4 text-sm font-medium">Getting your Spaces ready...</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Your local identity stays on this device.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-[100dvh] max-w-[1920px] overflow-hidden bg-background text-foreground">
      <div className="hidden w-72 shrink-0 md:block border-r border-border lg:w-80">
        <Sidebar
          userId={state.userId}
          displayName={state.displayName}
          spaces={state.spaces}
          activeSpaceId={state.activeSpaceId}
          messages={visibleMessages}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />
      </div>

      {activeSpace ? (
        activeSpaceLocked ? (
          <ChatLockGate
            space={activeSpace}
            onOpenSidebar={() => {
              setMobileTab("spaces");
              setMobileOpen(true);
            }}
          />
        ) : (
          <Suspense fallback={<main className="flex-1 bg-background" aria-label="Loading chat" />}>
            <ChatPanel
              space={activeSpace}
              messages={activeMessages}
              userId={state.userId}
              displayName={state.displayName}
              onForward={(m) => setForwarding([m])}
              onForwardMany={setForwarding}
              onOpenSidebar={() => {
                setMobileTab("spaces");
                setMobileOpen(true);
              }}
              mobileQuickBar={false}
              jumpMessageId={state.jumpToMessageId}
            />
          </Suspense>
        )
      ) : (
        <WelcomePanel
          onOpenSidebar={() => {
            setMobileTab("spaces");
            setMobileOpen(true);
          }}
          mobileQuickBar={mobileQuickBar}
        />
      )}

      {(!activeSpace || mobileOpen) && (
        <div
          className={`fixed inset-0 z-40 md:hidden ${activeSpace && !mobileOpen ? "hidden" : ""}`}
        >
          <MobileHome
            userId={state.userId}
            displayName={state.displayName}
            spaces={state.spaces}
            messages={visibleMessages}
            activeSpaceId={state.activeSpaceId}
            readTimestamps={state.readTimestamps}
            showBottomNav={mobileQuickBar}
            tab={mobileTab}
            onTabChange={setMobileTab}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            {...(activeSpace ? { onClose: () => setMobileOpen(false) } : {})}
          />
        </div>
      )}

      {forwarding && (
        <Suspense fallback={null}>
          <ForwardDialog
            messages={forwarding}
            spaces={state.spaces}
            onClose={() => setForwarding(null)}
          />
        </Suspense>
      )}
      {settingsOpen && (
        <Suspense fallback={<SettingsLoading />}>
          <SettingsModal
            open
            onClose={() => setSettingsOpen(false)}
            userId={state.userId}
            displayName={state.displayName}
          />
        </Suspense>
      )}
      {searchOpen && (
        <Suspense fallback={null}>
          <SearchOverlay
            onClose={() => setSearchOpen(false)}
            spaces={state.spaces}
            onNavigate={navigateFromSearch}
          />
        </Suspense>
      )}
      {/* App-wide ring: an incoming call rings on EVERY screen (Home, other
          chats). Answer jumps to the called chat, whose call UI consumes the
          armed callId and accepts with no second prompt. Mounted after the
          dialogs above so the ring paints over them. */}
      <GlobalCallRing
        userId={state.userId}
        onAnswer={(spaceId) => {
          setActiveSpace(spaceId);
          setMobileOpen(false);
          setMobileTab("spaces");
        }}
      />
      {/* Gap: unified confirm dialog — mounted LAST so the focus trap and
          paint order treat it as the top of the dialog stack. */}
      <ConfirmHost />
    </main>
  );
}

function SettingsLoading() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/75 p-4 backdrop-blur-sm">
      <div
        role="status"
        className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-sm font-medium shadow-xl"
      >
        <span className="size-5 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
        {t("common.openingSettings")}
      </div>
    </div>
  );
}

function WelcomePanel({
  onOpenSidebar,
  mobileQuickBar,
}: {
  onOpenSidebar: () => void;
  mobileQuickBar: boolean;
}) {
  return (
    <section
      className={`chat-canvas relative flex h-full min-w-0 flex-1 flex-col items-center justify-center px-6 text-center ${mobileQuickBar ? "pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0" : ""}`}
    >
      <button
        type="button"
        onClick={onOpenSidebar}
        aria-label={t("welcome.openMenu")}
        className="absolute left-4 top-4 flex size-10 items-center justify-center rounded-xl bg-card text-muted-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <img
        src="/heymama.jpeg"
        srcSet="/heymama-160.webp 160w, /heymama-320.webp 320w, /heymama.jpeg 512w"
        sizes="80px"
        width={80}
        height={80}
        alt=""
        className="size-20 rounded-3xl object-cover shadow-lg glow-ring"
      />
      {/* Glass card so the empty state reads as an object on the canvas —
          same border/radius/tint language as the sidebar cards, with a
          gentle lift on hover so the desktop surface feels alive. */}
      <div className="glass-card mt-5 w-full max-w-md rounded-3xl px-8 py-7 shadow-xl transition-transform duration-300 hover:-translate-y-1">
        <h2 className="text-base font-bold">{t("welcome.title")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("welcome.body")}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3 py-1 text-[0.6875rem] font-medium text-muted-foreground">
            <MessageCircle className="size-3.5 text-primary" aria-hidden="true" />
            {t("welcome.pick")}
          </span>
          <span className="hidden items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3 py-1 text-[0.6875rem] font-medium text-muted-foreground sm:inline-flex">
            <Search className="size-3.5 text-primary" aria-hidden="true" />
            {t("welcome.kSearch")}
          </span>
        </div>
      </div>
    </section>
  );
}
