import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Hash,
  Mail,
  MailOpen,
  LogOut,
  LockKeyhole,
  Megaphone,
  MessageCircle,
  Palette,
  Pin,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Smile,
  Star,
  Users,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Settings,
  Sliders,
  StickyNote,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { usePendingJoins, removePendingJoin, requestApproval } from "@/lib/joinApproval";
import {
  createSpace,
  joinSpace,
  leaveSpace,
  regenerateId,
  restoreFromPermanentKey,
  setDisplayName,
  setActiveSpace,
  signInWithId,
  isChatMuted,
  isUserBlocked,
  REPORT_PREFIX,
  pruneExpiredMutes,
  toggleArchive,
  toggleFavorite,
  togglePin,
  toggleUnreadMark,
  useChatState,
  useOnline,
  getUnreadCount,
  markAllSpacesAsRead,
  markSpaceAsRead,
  type Message,
  type Space,
} from "@/lib/heymama";
import { isBackupToken, validatePermanentAccessKey } from "@/lib/accessKey";
import { splitPinnedRecent } from "@/lib/chatOrder";
import { KeyBackupNudge } from "./KeyBackupNudge";
import { livePreviewLabel } from "@/lib/liveLocation";
import { gamePreviewLabel, isGameControl } from "@/lib/games";
import { stickerPreviewLabel } from "@/lib/stickers";
import { watchPreviewLabel } from "@/lib/watchTogether";
import { drawGuessPreviewLabel, isDrawGuessControl } from "@/lib/drawGuess";
import { POLL_VOTE_PREFIX } from "@/lib/polls";
import { pendingLocks, useChatLock } from "@/lib/chatLock";
import {
  buildFilterIndex,
  chatFilterLabel,
  filterCounts,
  loadChatFilter,
  saveChatFilter,
  spacePassesFilter,
  type ChatFilterId,
} from "@/lib/chatFilters";
import { FilterChips } from "./FilterChips";
import type { BroadcastRecord } from "@/lib/broadcastLists";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import { openSelfSpace, useSelfSpaceId } from "@/lib/selfSpace";
import { photoForSpace, useContactPhotos } from "@/lib/contactPhotos";
import { fetchProfilePhotos, useProfilePhotos } from "@/lib/profilePhotos";
import { useDrafts } from "@/lib/drafts";
import { confirmAction } from "@/lib/confirm";
import { textMentions, textMentionsEveryone } from "@/lib/mentions";
import {
  ACCENTS,
  PREFERENCES_EVENT,
  THEMES,
  applyAccent,
  applyTheme,
  loadAccent,
  loadTheme,
  type Accent,
  type Theme,
} from "@/lib/theme";
import { People } from "./People";

// These five are only ever mounted from a click (unlock, link-QR, broadcast,
// meet, broadcast-info). Keeping them dynamic drops ~60 KB of modal code out
// of the first-paint graph — the desktop sidebar IS the boot path.
const ChatLockDialog = lazy(() =>
  import("./ChatLockDialog").then((m) => ({ default: m.ChatLockDialog })),
);
const DeviceLinkModal = lazy(() =>
  import("./DeviceLinkModal").then((m) => ({ default: m.DeviceLinkModal })),
);
const BroadcastDialog = lazy(() =>
  import("./BroadcastDialog").then((m) => ({ default: m.BroadcastDialog })),
);
const BroadcastInfoDialog = lazy(() =>
  import("./BroadcastInfoDialog").then((m) => ({ default: m.BroadcastInfoDialog })),
);
const MeetDialog = lazy(() => import("./MeetDialog").then((m) => ({ default: m.MeetDialog })));

const USER_STATUSES = ["🚀 Coding", "🎧 Music", "☕ Break", "💤 Away", "✨ Online"];

/**
 * A sidebar block that starts as one labelled row and expands in place.
 *
 * The desktop column stacked brand → theme → identity → key backup →
 * create/join → people → chats, putting the first chat row ~1239px down the
 * page: below the fold at BOTH 1280x800 and 1920x1080, so the chat list —
 * the actual point of the app — was never on screen. Every block keeps its
 * content, order and styling; it simply starts compact.
 */
function CollapsibleSection({
  title,
  icon,
  className,
  defaultOpen = false,
  trailing,
  children,
}: {
  title: string;
  icon: ReactNode;
  className?: string | undefined;
  defaultOpen?: boolean;
  /**
   * Controls that stay reachable while folded (accent swatches, status
   * picker). Folding must hide content, not capability.
   */
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-secondary/50"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {icon}
            <span className="truncate text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
              {title}
            </span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={
              "ml-auto size-3.5 shrink-0 text-muted-foreground transition-transform " +
              (open ? "rotate-180" : "")
            }
          />
        </button>
        {trailing}
      </div>
      {open && children}
    </div>
  );
}

export function Sidebar({
  userId,
  displayName,
  spaces,
  activeSpaceId,
  messages,
  onNavigate,
  onOpenSettings,
  onOpenSearch,
}: {
  userId: string;
  displayName: string;
  spaces: Space[];
  activeSpaceId: string | null;
  messages: Message[];
  onNavigate?: () => void;
  onOpenSettings?: () => void;
  onOpenSearch?: () => void;
}) {
  const chatState = useChatState();
  const drafts = useDrafts();
  // Amber "offline" strip on the chat list (mirrors the in-chat banner).
  const online = useOnline();
  // Pointer to the Note to self space — null until the first create.
  const selfSpaceId = useSelfSpaceId();
  const contacts = useContacts();
  const photos = useContactPhotos();
  // THEIR synced profile photo wins over the picture set on this device;
  // ask the server once for everyone in the list (plus our own).
  const profilePhotos = useProfilePhotos();
  useEffect(() => {
    void fetchProfilePhotos([userId, ...contacts.map((c) => c.id)]);
  }, [contacts, userId]);
  const [joinCode, setJoinCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newMode, setNewMode] = useState<"quick" | "private">("private");
  const [restoreId, setRestoreId] = useState("");
  const [restoreToken, setRestoreToken] = useState("");
  const [showRestore, setShowRestore] = useState(false);
  const [userStatus, setUserStatus] = useState<string>(() => {
    if (typeof window === "undefined") return "✨ Online";
    try {
      return localStorage.getItem("heymamaey.userStatus") || "✨ Online";
    } catch {
      return "✨ Online";
    }
  });
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [showLockDialog, setShowLockDialog] = useState(false);
  const [showLinkQr, setShowLinkQr] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [showMeet, setShowMeet] = useState(false);
  // Which sent broadcast the info screen is showing (null = closed).
  const [broadcastInfo, setBroadcastInfo] = useState<BroadcastRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const [theme, setTheme] = useState<Theme>(() => loadTheme());

  const [accent, setAccent] = useState<Accent>(() => loadAccent());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    applyAccent(accent);
  }, [accent]);

  // The status pill only toggled itself open, so once shown the menu sat over
  // the name input and identity card until the pill was clicked again. Desktop
  // has no tap-outside affordance, so wire the two standard dismissals.
  useEffect(() => {
    if (!showStatusMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-status-menu]")) return;
      setShowStatusMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowStatusMenu(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showStatusMenu]);

  useEffect(() => {
    const syncAppearance = () => {
      setTheme(loadTheme());
      setAccent(loadAccent());
    };
    window.addEventListener(PREFERENCES_EVENT, syncAppearance);
    return () => window.removeEventListener(PREFERENCES_EVENT, syncAppearance);
  }, []);

  const selectStatus = (st: string) => {
    setUserStatus(st);
    localStorage.setItem("heymamaey.userStatus", st);
    setShowStatusMenu(false);
    toast.success(`Status updated to ${st}`);
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      toast.success("ID copied", { description: userId });
    } catch {
      toast.error("Couldn't copy — select it manually");
    }
  };

  const handleCreate = async () => {
    if (busy) return;
    if (!displayName.trim() || displayName === "You") {
      toast.error("Add your name first", { description: "Your name is shown in the Space." });
      return;
    }
    if (newPassword.trim() && newPassword.trim().length < 4) {
      toast.error("Password too short", {
        description: "Room password must be 4+ characters, or empty for an open room.",
      });
      return;
    }
    setBusy(true);
    try {
      const space = await createSpace(newName || `Space of ${userId.slice(0, 9)}`, {
        ...(newPassword.trim() && { password: newPassword.trim() }),
        mode: newMode,
      });
      if (!space) return;
      setNewName("");
      setNewPassword("");
      toast.success(
        newMode === "quick"
          ? `Quick Space created — code ${space.code}`
          : `Private Space created — code ${space.code}`,
        {
          description:
            newMode === "quick"
              ? "8-digit code: fast to share, easier to guess. Add a password for extra safety."
              : "Text messages are end-to-end encrypted in your browser before upload.",
        },
      );
      onNavigate?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown Supabase error";
      toast.error("Couldn't create the Space", {
        description:
          message.includes("PGRST202") || message.includes("schema cache")
            ? "Supabase migrations are not applied to this project yet."
            : message,
      });
      return;
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (busy) return;
    if (!displayName.trim() || displayName === "You") {
      toast.error("Add your name first", { description: "Your name is shown in the Space." });
      return;
    }
    const cleanCode = joinCode.trim();
    if (!cleanCode) {
      toast.error("Enter a Space Code", { description: "Type a Space Code to join." });
      return;
    }
    setBusy(true);
    try {
      const space = await joinSpace(cleanCode, joinPassword.trim());
      if (!space || !space.id || !space.code) {
        toast.error("Invalid Space Code", {
          description:
            "No Space exists with that code. Check the code (legacy 6/8-digit or new XXXX-XXXX-XXXX token) and try again.",
        });
        return;
      }
      setJoinCode("");
      setJoinPassword("");
      markSpaceAsRead(space.id);
      toast.success(`Joined ${chatTitleFor(space, contacts)}`);
      onNavigate?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("SPACE_PASSWORD_REQUIRED")) {
        toast.error("Password required", {
          description: "This room is password-protected — enter its password.",
        });
        return;
      }
      if (msg.includes("SPACE_PASSWORD_INVALID")) {
        toast.error("Wrong password", { description: "The room password is incorrect." });
        return;
      }
      if (msg.includes("SPACE_LOCKED")) {
        toast.error("Room is locked", {
          description: "The host locked this room — no new guests right now.",
        });
        return;
      }
      if (msg.includes("SPACE_USER_BANNED")) {
        toast.error("You were removed", {
          description: "The host removed this ID from the Space.",
        });
        return;
      }
      if (msg.includes("SPACE_JOIN_PENDING")) {
        const outcome = await requestApproval(cleanCode, displayName, joinPassword.trim());
        if (outcome === "approved") {
          // Approval wasn't needed after all (host just said yes / switch off).
          const sp = await joinSpace(cleanCode, joinPassword.trim()).catch(() => null);
          if (sp?.id) {
            setJoinCode("");
            setJoinPassword("");
            markSpaceAsRead(sp.id);
            toast.success(`Joined ${chatTitleFor(sp, contacts)}`);
            onNavigate?.();
          } else {
            toast.error(t("ap.requestFailed"));
          }
          return;
        }
        if (outcome === "failed") {
          toast.error(t("ap.requestFailed"));
          return;
        }
        setJoinCode("");
        setJoinPassword("");
        toast.info(t("ap.sent"), { description: cleanCode });
        return;
      }
      toast.error("Invalid Space Code", {
        description: "No Space exists with that code. Please check the code and try again.",
      });
    } finally {
      setBusy(false);
    }
  };

  const lastOf = (spaceId: string) => {
    // Hidden control messages (poll votes, game moves, round results) are
    // not chat content — the preview walks back past them.
    const list = messages.filter(
      (m) =>
        m.spaceId === spaceId &&
        !m.text?.startsWith(POLL_VOTE_PREFIX) &&
        !m.text?.startsWith(REPORT_PREFIX) &&
        !isUserBlocked(m.authorId) &&
        !isGameControl(m.text) &&
        !isDrawGuessControl(m.text),
    );
    const last = list[list.length - 1];
    if (!last) return "No messages yet";
    if (last.locked) return "🔒 Encrypted message";
    if (last.text?.startsWith("__enc1__.")) return "🔒 Encrypted message";
    const dngLabel = drawGuessPreviewLabel(last.text);
    if (dngLabel) return dngLabel;
    const watchLabel = watchPreviewLabel(last.text);
    if (watchLabel) return watchLabel;
    const gameLabel = gamePreviewLabel(last.text);
    if (gameLabel) return gameLabel;
    const stickerLabel = stickerPreviewLabel(last.fileName);
    if (stickerLabel) return stickerLabel;
    if (last.kind === "text") return last.text ?? "";
    if (last.kind === "location") return livePreviewLabel(last) ?? "📍 Location shared";
    if (last.kind === "p2p_file") return "⚡ P2P file shared";
    return `${last.kind === "file" ? "Document" : last.kind} shared`;
  };

  // MY ROOMS: pinned rooms first, then the most recently opened ones. Both
  // lists live in localStorage keyed by space CODE, so they survive reloads,
  // tab closes and even a cleared spaces list (the code is a re-join handle).
  // Chat Lock: rooms still awaiting a passcode this session are hidden from
  // every group below and offered only through the "Locked chats" row.
  const chatLockState = useChatLock();
  const pendingJoins = usePendingJoins();
  const pendingCodes = pendingLocks(chatLockState);
  const hiddenCodes = new Set(pendingCodes);
  // Chat list filter (All / Unread / Photos / Links) — persists across reloads.
  const [chatFilter, setChatFilter] = useState<ChatFilterId>(() =>
    typeof window === "undefined" ? "all" : loadChatFilter(),
  );
  const handleFilterChange = (filter: ChatFilterId) => {
    setChatFilter(filter);
    saveChatFilter(filter);
  };
  // Archived row — collapsed by default so the list stays scannable.
  const [showArchived, setShowArchived] = useState(false);
  // Mutes expire on their own — tick so a lapsed mute clears the 🔕 badge
  // (and its storage) without waiting for an unrelated re-render.
  useEffect(() => {
    const id = window.setInterval(() => pruneExpiredMutes(), 30_000);
    return () => window.clearInterval(id);
  }, []);
  // One pass over messages → space id sets; recomputed only when the message
  // list or read markers actually change.
  const filterIndex = useMemo(
    () => buildFilterIndex(messages, userId, chatState.readTimestamps),
    [messages, userId, chatState.readTimestamps],
  );
  const baseSpaces = spaces.filter((s) => !hiddenCodes.has(s.code));
  // Archived chats leave BOTH the chip counts and the list — they only live
  // behind the "Archived" row (rendered above My Rooms).
  const archivedSet = new Set(chatState.archivedCodes);
  const archivedSpaces = baseSpaces.filter((s) => archivedSet.has(s.code));
  const activeSpaces = baseSpaces.filter((s) => !archivedSet.has(s.code));
  const chipCounts = filterCounts(activeSpaces, filterIndex);
  const visibleSpaces = activeSpaces.filter((s) =>
    spacePassesFilter(s.id, chatFilter, filterIndex),
  );
  const archivedUnread = archivedSpaces.reduce(
    (total, s) => total + getUnreadCount(s.id, messages, userId, chatState.readTimestamps),
    0,
  );
  const activeUnread = activeSpaces.reduce(
    (total, s) => total + getUnreadCount(s.id, messages, userId, chatState.readTimestamps),
    0,
  );
  const pinnedSet = new Set(chatState.pinnedCodes);
  const favoriteSet = new Set(chatState.favoriteCodes);
  // Favourite → pin → recent → rest is chatOrder's job so the Alt+↑/↓
  // switcher walks the very same list this sidebar renders.
  const {
    favorite: favoriteSpaces,
    pinned: pinnedSpaces,
    recent: recentSpaces,
    rest: otherSpaces,
  } = splitPinnedRecent(visibleSpaces, chatState);
  // Pending locks that still belong to a room we actually have (codes can
  // go stale after leaving a Space).
  const spaceCodes = new Set(spaces.map((s) => s.code));
  const pendingHere = pendingCodes.filter((c) => spaceCodes.has(c));

  const handleTogglePin = (s: Space) => {
    const pinned = togglePin(s.code);
    const title = chatTitleFor(s, contacts);
    toast.success(pinned ? `Pinned “${title}” to My Rooms` : `Unpinned “${title}”`);
  };

  const handleToggleFavorite = (s: Space) => {
    const favorite = toggleFavorite(s.code);
    const title = chatTitleFor(s, contacts);
    toast.success(
      favorite ? `Added “${title}” to Favourites` : `Removed “${title}” from Favourites`,
    );
  };

  const handleToggleArchive = (s: Space) => {
    const archived = toggleArchive(s.code);
    const title = chatTitleFor(s, contacts);
    toast.success(archived ? `Archived “${title}”` : `Unarchived “${title}”`);
  };

  const handleToggleUnread = (s: Space) => {
    const marked = toggleUnreadMark(s.code);
    const title = chatTitleFor(s, contacts);
    toast.success(marked ? `Marked “${title}” as unread` : `“${title}” marked as read`);
  };

  const handleMarkAllRead = () => {
    markAllSpacesAsRead();
    toast.success("All chats marked as read");
  };

  const renderSpaceRow = (s: Space) => {
    const unread = getUnreadCount(s.id, messages, userId, chatState.readTimestamps);
    const pinned = pinnedSet.has(s.code);
    const favorite = favoriteSet.has(s.code);
    const archived = archivedSet.has(s.code);
    const muted = isChatMuted(chatState.mutedUntil, s.code);
    const markedUnread = chatState.unreadMarked.includes(s.code);
    const title = chatTitleFor(s, contacts);
    // THEIR synced photo for the friend linked to this room, else the one
    // set on this device, else none.
    const photo = photoForSpace(s.code, contacts, photos, profilePhotos);
    // Locked but authenticated this session: visible, and marked as such.
    const chatLocked = chatLockState.lockedCodes.includes(s.code);
    // "@ You" tag: the newest message names you and it's still unread.
    const lastMsg = messages.filter((m) => m.spaceId === s.id).at(-1);
    const mentionsYou =
      unread > 0 &&
      !!lastMsg &&
      lastMsg.authorId !== userId &&
      (textMentions(lastMsg.text, displayName) ||
        // "@everyone" pings the whole group — never in a linked 1:1.
        (!contacts.some((c) => c.spaceCode === s.code) && textMentionsEveryone(lastMsg.text)));

    return (
      <div
        key={s.id}
        className={
          "side-chat-card group relative mb-1.5 " + (s.id === activeSpaceId ? "is-active" : "")
        }
      >
        <button
          type="button"
          onClick={() => {
            setActiveSpace(s.id);
            markSpaceAsRead(s.id);
            onNavigate?.();
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
        >
          <span className="side-chat-avatar">
            {photo ? (
              <img src={photo} alt="" className="size-full rounded-[inherit] object-cover" />
            ) : (
              <Hash className="size-5" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center justify-between gap-1">
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                {favorite ? "⭐ " : ""}
                {pinned ? "📌 " : ""}
                {archived ? "📦 " : ""}
                {muted ? "🔕 " : ""}
                {chatLocked ? "🔒 " : ""}
                {title}
              </span>
              <span className="shrink-0 font-mono text-[0.625rem] text-primary">
                {`${s.hasPassword ? "🔒 " : ""}${s.isLocked ? "🚫 " : ""}${s.isReadonly ? "📖 " : ""}${s.code}`}
              </span>
            </span>
            <span className="mt-0.5 block truncate text-[0.6875rem] text-muted-foreground">
              {mentionsYou && (
                <span className="mr-1 rounded bg-primary/20 px-1 py-px text-[0.5625rem] font-bold text-primary">
                  @ You
                </span>
              )}
              {drafts[s.code] ? (
                <span className="text-destructive">📝 {drafts[s.code]}</span>
              ) : (
                lastOf(s.id)
              )}
            </span>
          </span>
          {unread > 0 && (
            <span className="side-badge shrink-0">{unread > 99 ? "99+" : unread}</span>
          )}
        </button>
        {/* Row actions live OUTSIDE the flow. `md:opacity-0` used to hide them
            visually only — as flex siblings each still claimed its `min-w-9`
            (5 × 36px + gaps), which left the main button ~8px and crushed the
            chat title to 0px on every desktop row. They now overlay the right
            edge and only intercept clicks while the row is hovered/focused. */}
        <div className="pointer-events-none absolute right-2 top-1/2 z-10 flex -translate-y-1/2 items-center gap-1 group-hover:pointer-events-auto group-focus-within:pointer-events-auto">
          {!archived && (
            <>
              <button
                type="button"
                onClick={() => handleToggleFavorite(s)}
                aria-label={
                  favorite ? `Remove ${title} from Favourites` : `Add ${title} to Favourites`
                }
                title={favorite ? "Remove from Favourites" : "Add to Favourites"}
                className={
                  "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg p-1.5 transition-opacity focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 " +
                  (favorite
                    ? "text-amber-400 opacity-100 hover:bg-amber-400/10"
                    : "text-muted-foreground hover:bg-card hover:text-foreground")
                }
              >
                <Star className={"size-3.5 " + (favorite ? "fill-current" : "")} />
              </button>
              <button
                type="button"
                onClick={() => handleTogglePin(s)}
                aria-label={pinned ? `Unpin ${title}` : `Pin ${title}`}
                title={pinned ? "Unpin from My Rooms" : "Pin to My Rooms"}
                className={
                  "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg p-1.5 transition-opacity focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 " +
                  (pinned
                    ? "text-primary opacity-100 hover:bg-primary/10"
                    : "text-muted-foreground hover:bg-card hover:text-foreground")
                }
              >
                <Pin className={"size-3.5 " + (pinned ? "fill-current" : "")} />
              </button>
              <button
                type="button"
                onClick={() => handleToggleUnread(s)}
                aria-label={markedUnread ? `Mark ${title} as read` : `Mark ${title} as unread`}
                title={markedUnread ? "Mark as read" : "Mark as unread"}
                className={
                  "inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg p-1.5 transition-opacity focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 " +
                  (markedUnread
                    ? "text-primary opacity-100 hover:bg-primary/10"
                    : "text-muted-foreground hover:bg-card hover:text-foreground")
                }
              >
                {markedUnread ? <MailOpen className="size-3.5" /> : <Mail className="size-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => handleToggleArchive(s)}
                aria-label={`Archive ${title}`}
                title="Archive chat"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg p-1.5 text-muted-foreground transition-opacity hover:bg-card hover:text-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
              >
                <Archive className="size-3.5" />
              </button>
            </>
          )}
          {archived && (
            <button
              type="button"
              onClick={() => handleToggleArchive(s)}
              aria-label={`Unarchive ${title}`}
              title="Unarchive chat"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg p-1.5 text-primary opacity-100 transition-opacity hover:bg-primary/10 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            >
              <ArchiveRestore className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={async () => {
              const ok = await confirmAction({
                title: `Leave "${title}"?`,
                message: "You'll need a new invite link or code to come back.",
                confirmLabel: "Leave",
                destructive: true,
              });
              if (!ok) return;
              const left = await leaveSpace(s.id);
              toast[left ? "success" : "error"](left ? `Left ${title}` : "Couldn't leave Space");
            }}
            aria-label={`Leave ${title}`}
            className="opacity-100 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 rounded-lg p-1.5 text-muted-foreground transition-opacity hover:bg-destructive/10 hover:text-destructive min-h-9 min-w-9 inline-flex items-center justify-center"
          >
            <LogOut className="size-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    // The fixed furniture above the list (header + nudge + create + people)
    // measures ~1165px, which exceeds a 1080p viewport once browser chrome is
    // counted. With `main` clipping overflow, the list used to get 0px and the
    // chats were unreachable with no scroll path. The aside is therefore the
    // scroll container; the brand/search/settings header stays pinned.
    <aside className="thin-scroll flex h-full w-full flex-col overflow-y-auto overflow-x-hidden border-r border-border bg-sidebar">
      <div className="sticky top-0 z-20 border-b border-border bg-sidebar p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/heymama.jpeg"
              srcSet="/heymama-160.webp 160w, /heymama-320.webp 320w, /heymama.jpeg 512w"
              sizes="40px"
              width={40}
              height={40}
              alt="Hey Mama"
              className="size-10 shrink-0 rounded-xl object-cover shadow-sm"
            />
            <div>
              <h1 className="text-lg font-bold tracking-tight leading-tight">
                Hey<span className="text-primary">Mama</span>Ey
              </h1>
              <p className="text-[0.625rem] text-muted-foreground">{t("side.tagline")}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label={t("side.searchChats")}
              title={`${t("side.searchChats")} (Ctrl+K)`}
              className="icon-button flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Search className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowBroadcast(true)}
              aria-label={t("side.newBroadcast")}
              title={t("side.newBroadcast")}
              className="icon-button flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Megaphone className="size-4" />
            </button>
            {/* markAllSpacesAsRead() stamps EVERY space, archived included,
                so the gate must count archived too — otherwise badges on
                archived rooms were visible but had no way to clear them. */}
            {activeUnread + archivedUnread > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                aria-label={t("side.markAllRead")}
                title={t("side.markAllRead")}
                className="icon-button flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <CheckCheck className="size-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={t("common.settings")}
              title={t("common.settings")}
              className="icon-button flex size-9 shrink-0 items-center justify-center rounded-xl bg-card text-muted-foreground transition-colors hover:bg-secondary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Settings className="size-4" />
            </button>
          </div>
        </div>

        {/* Theme & Accent Customizer */}
        {!online && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[0.6875rem] font-semibold text-amber-300"
          >
            <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t("common.offline")}</span>
          </div>
        )}
      </div>

      {/* Theme/accent and identity are ordinary flow — and fold like the
          blocks below. Only the brand, search and settings row above is
          pinned, so scrolling down to the chat list leaves the whole
          viewport for chats instead of losing ~455px to a docked panel. */}
      <div className="px-4 pb-4">
        <CollapsibleSection
          title={t("side.themeAccent")}
          icon={<Palette className="size-3" />}
          className="side-card mt-3 space-y-2 p-2.5"
          trailing={
            <div className="flex items-center gap-1">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAccent(a.id)}
                  title={t("side.accentTip").replace("{name}", t(`accent.${a.id}`))}
                  className={
                    // size-6: Lighthouse/WCAG want a 24px target — the old
                    // size-4 (16px) swatch in gap-1 had its 24px safety
                    // circle intersecting the neighbour, failing target-size.
                    "size-6 rounded-full transition-transform " +
                    (accent === a.id
                      ? "scale-125 ring-2 ring-primary ring-offset-1 ring-offset-background"
                      : "hover:scale-110 opacity-75")
                  }
                  style={{ backgroundColor: a.color }}
                />
              ))}
            </div>
          }
        >
          {/* Six themes now: 3 per row keeps the emoji + label readable. */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1 border border-border">
            {THEMES.map((themeDef) => (
              <button
                key={themeDef.id}
                type="button"
                onClick={() => setTheme(themeDef.id)}
                className={
                  "flex min-h-10 items-center justify-center gap-1 rounded-lg py-1.5 text-[0.6875rem] font-medium transition-all " +
                  (theme === themeDef.id
                    ? "bg-primary text-primary-foreground font-semibold shadow-sm scale-102"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary/50")
                }
                title={t(`theme.${themeDef.id}.short`)}
              >
                <span>{themeDef.emoji}</span>
                <span className="hidden sm:inline text-[0.625rem]">
                  {t(`theme.${themeDef.id}.short`)}
                </span>
              </button>
            ))}
          </div>
        </CollapsibleSection>

        <CollapsibleSection
          title={t("side.yourName")}
          icon={<Smile className="size-3" />}
          className="side-card mt-3 p-3.5 glow-ring"
          trailing={
            <div className="relative">
              <button
                type="button"
                data-status-menu=""
                onClick={() => setShowStatusMenu((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full bg-secondary/80 px-2 py-0.5 text-[0.625rem] font-semibold text-primary transition-colors hover:bg-secondary"
              >
                <Smile className="size-3" />
                <span>{userStatus}</span>
              </button>
              {showStatusMenu && (
                <div
                  data-status-menu=""
                  className="absolute right-0 top-6 z-30 w-32 rounded-xl border border-border bg-card p-1 shadow-2xl animate-in zoom-in-95 duration-150"
                >
                  {USER_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => selectStatus(st)}
                      className="flex w-full items-center rounded-lg px-2 py-1 text-[0.6875rem] text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>
          }
        >
          <input
            id="display-name"
            aria-label={t("side.yourName")}
            value={displayName === "You" ? "" : displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder={t("side.namePh")}
            maxLength={40}
            className="mt-1 w-full rounded-lg bg-background px-2.5 py-2 text-sm outline-none ring-1 ring-input focus:ring-primary"
          />
          <p className="mt-2 text-[0.625rem] uppercase tracking-wider text-muted-foreground">
            {t("side.yourId")}
          </p>
          <p
            className="mt-0.5 truncate font-mono text-sm font-semibold text-primary"
            title={userId}
          >
            {userId}
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={copyId}
              className="btn-press inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-2 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Copy className="size-3.5" /> {t("side.copyId")}
            </button>
            <button
              type="button"
              onClick={async () => {
                // Gap A: one stray tap used to replace the identity (and the
                // backup key) instantly — confirm first, like Settings does.
                const ok = await confirmAction({
                  title: "Generate a new identity?",
                  message:
                    "Your current identity code and backup key will no longer match this account.",
                  confirmLabel: "Regenerate",
                  destructive: true,
                });
                if (!ok) return;
                regenerateId();
                toast.success("New identity generated");
              }}
              aria-label="Generate a new ID"
              className="flex size-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground transition-colors hover:text-foreground"
            >
              <RefreshCw className="size-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowRestore((v) => !v)}
            className="mt-2 text-[0.6875rem] text-muted-foreground underline-offset-2 hover:text-accent hover:underline"
          >
            {t("side.restore")}
          </button>
          {showRestore && (
            <div className="mt-2 space-y-1.5">
              <input
                value={restoreId}
                onChange={(e) => setRestoreId(e.target.value)}
                placeholder={t("side.restorePh")}
                aria-label="Permanent access key or identity code"
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-lg bg-background px-2 py-1.5 font-mono text-xs outline-none ring-1 ring-input focus:ring-primary"
              />
              <div className="flex gap-2">
                <input
                  value={restoreToken}
                  onChange={(e) => setRestoreToken(e.target.value)}
                  placeholder={t("side.backupToken")}
                  aria-label="Backup token"
                  autoComplete="off"
                  spellCheck={false}
                  className="min-w-0 flex-1 rounded-lg bg-background px-2 py-1.5 font-mono text-xs outline-none ring-1 ring-input focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={() => {
                    const value = restoreId.trim();
                    const tokenValue = restoreToken.trim();
                    if (!value && !tokenValue) return;
                    void (async () => {
                      // Backup tokens & valid access keys restore identity + spaces;
                      // legacy MAMA- IDs just switch the local identity. Encrypted
                      // (HEYMAMA_KEY2_) tokens need the access key in the first field.
                      const tokenPasted = isBackupToken(value) || isBackupToken(tokenValue);
                      const keyPasted = validatePermanentAccessKey(value).valid;
                      if (tokenPasted || keyPasted) {
                        const result = await restoreFromPermanentKey(value, tokenValue);
                        toast[result.success ? "success" : "error"](
                          result.success ? "Identity restored" : "Restore failed",
                          { description: result.message },
                        );
                        if (!result.success) return;
                      } else {
                        signInWithId(value);
                        toast.success("Identity restored");
                      }
                      setRestoreId("");
                      setRestoreToken("");
                      setShowRestore(false);
                    })();
                  }}
                  className="btn-press rounded-lg bg-accent px-2.5 text-xs font-semibold text-accent-foreground"
                >
                  {t("common.use")}
                </button>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <span className="h-px flex-1 bg-border" />
                <span className="text-[0.625rem] text-muted-foreground">{t("common.or")}</span>
                <span className="h-px flex-1 bg-border" />
              </div>
              <button
                type="button"
                onClick={() => setShowLinkQr(true)}
                className="btn-press flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:text-primary"
              >
                <QrCode className="size-3.5" />
                {t("side.showQr")}
              </button>
            </div>
          )}
        </CollapsibleSection>
      </div>

      <KeyBackupNudge
        onOpenSettings={onOpenSettings}
        className="border-b border-border p-3"
        collapsible
      />

      <CollapsibleSection
        title={t("side.createSpace")}
        icon={<Plus className="size-3" />}
        className="space-y-3 border-b border-border p-3"
        // With no spaces yet this form is the only thing the user can do,
        // so it stays open; everyone else gets the chat list first.
        defaultOpen={spaces.length === 0}
      >
        <div className="side-card p-3">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-background p-1 ring-1 ring-input">
            <button
              type="button"
              onClick={() => setNewMode("quick")}
              title="8-digit numeric code — fast to dictate and type, easier to guess"
              className={
                "rounded-md px-2 py-1.5 text-[0.6875rem] font-semibold transition-colors " +
                (newMode === "quick"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              {t("side.quick")} <span className="font-normal">{t("side.quickSub")}</span>
            </button>
            <button
              type="button"
              onClick={() => setNewMode("private")}
              title="12-char token + E2E encryption — best for private chats"
              className={
                "rounded-md px-2 py-1.5 text-[0.6875rem] font-semibold transition-colors " +
                (newMode === "private"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              {t("side.private")} <span className="font-normal">{t("side.privateSub")}</span>
            </button>
          </div>
          <div className="mt-1.5 flex gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("form.spaceName")}
              aria-label="New space name"
              className="min-w-0 flex-1 rounded-lg bg-background px-2.5 py-2 text-xs outline-none ring-1 ring-input focus:ring-primary"
            />
            <button
              type="button"
              onClick={handleCreate}
              className="btn-press inline-flex items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="size-3.5" /> {t("common.new")}
            </button>
          </div>
          <input
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            placeholder={t("form.roomPw")}
            aria-label="New space password"
            type="password"
            autoComplete="new-password"
            maxLength={64}
            className="mt-1.5 w-full rounded-lg bg-background px-2.5 py-2 text-xs outline-none ring-1 ring-input focus:ring-primary"
          />
        </div>
        <div className="side-card p-3">
          <p className="text-[0.625rem] uppercase tracking-wider text-muted-foreground">
            {t("side.joinExisting")}
          </p>
          <div className="mt-1.5 flex gap-2">
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleJoin()}
              aria-label="Code of the space to join"
              placeholder={t("form.joinCode")}
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg bg-background px-2.5 py-2 font-mono text-xs tracking-widest outline-none ring-1 ring-input focus:ring-accent"
            />
            <button
              type="button"
              onClick={handleJoin}
              className="btn-press inline-flex items-center gap-1 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-foreground hover:opacity-90"
            >
              <Users className="size-3.5" /> {t("common.join")}
            </button>
          </div>
          <input
            value={joinPassword}
            onChange={(e) => setJoinPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleJoin()}
            placeholder={t("form.roomPwIf")}
            type="password"
            autoComplete="off"
            maxLength={64}
            className="mt-1.5 w-full rounded-lg bg-background px-2.5 py-2 text-xs outline-none ring-1 ring-input focus:ring-accent"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowMeet(true)}
          className="side-card flex w-full items-center gap-2.5 p-3 text-left transition-colors hover:bg-secondary/50"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-lg">
            🤝
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-foreground">
              {t("side.meetSomeone")}
            </span>
            <span className="block text-[0.625rem] text-muted-foreground">{t("side.meetSub")}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </CollapsibleSection>

      <People userId={userId} variant="desktop" onDone={onNavigate} collapsible />

      <div className="p-2">
        {spaces.length > 0 && (
          <FilterChips
            value={chatFilter}
            onChange={handleFilterChange}
            counts={chipCounts}
            className="mb-2 px-1"
          />
        )}
        {/* Note to self: a create-once shortcut sitting above every chat.
            Once the space exists its own pinned row takes over and this
            one disappears (reacts to the pointer via useSelfSpaceId). */}
        {chatFilter === "all" && selfSpaceId === null && (
          <button
            type="button"
            onClick={() => {
              void openSelfSpace().then((id) => {
                if (!id)
                  toast.error("Couldn't open Note to self", {
                    description: "Check your connection and try again.",
                  });
              });
            }}
            className="side-chat-card group mb-1.5 w-full"
          >
            <span className="side-chat-avatar">
              <StickyNote className="size-5" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block truncate text-xs font-semibold text-foreground">
                {t("common.noteSelf")}
              </span>
              <span className="block truncate text-[0.625rem] text-muted-foreground">
                {t("common.noteSelfSub")}
              </span>
            </span>
          </button>
        )}
        {/* Approval-to-join: rooms I asked the host about (auto-join lands
            here the moment they approve). */}
        {pendingJoins.length > 0 && (
          <div className="mb-1">
            {pendingJoins.map((p) => (
              <div key={p.code} className="side-chat-card mb-1.5 flex w-full items-center gap-2.5">
                <span className="side-chat-avatar">⏳</span>
                <span className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-xs font-semibold text-foreground">
                    {p.name}
                  </span>
                  <span className="block truncate text-[0.625rem] text-muted-foreground">
                    {p.state === "pending" ? t("ap.waiting") : t("ap.declined")}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => removePendingJoin(p.code)}
                  className="shrink-0 rounded-full bg-secondary px-2 py-1 text-[0.625rem] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  {p.state === "pending" ? t("ap.cancel") : t("ap.dismiss")}
                </button>
              </div>
            ))}
          </div>
        )}
        {spaces.length === 0 && (
          <div className="side-empty">
            <span className="side-empty-icon">
              <MessageCircle className="size-6" />
            </span>
            <strong>{t("side.noChats")}</strong>
            <p>{t("side.emptyBody")}</p>
            <button
              type="button"
              onClick={() => setShowMeet(true)}
              className="btn-press mt-1.5 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              🤝 {t("side.meetSomeone")}
            </button>
          </div>
        )}
        {spaces.length > 0 &&
          visibleSpaces.length === 0 &&
          pendingHere.length === 0 &&
          archivedSpaces.length === 0 && (
            <div className="side-empty">
              <span className="side-empty-icon">
                <Hash className="size-6" />
              </span>
              <strong>{t("side.noChatsMatch")}</strong>
              <p>{t("side.noMatchFilter").replace("{filter}", chatFilterLabel(chatFilter))}</p>
            </div>
          )}
        {spaces.length > 0 &&
          visibleSpaces.length === 0 &&
          pendingHere.length === 0 &&
          archivedSpaces.length > 0 && (
            <div className="side-empty">
              <span className="side-empty-icon">
                <Archive className="size-6" />
              </span>
              <strong>{t("side.everyArchived")}</strong>
              <p>{t("side.archivedHint")}</p>
            </div>
          )}
        {pendingHere.length > 0 && (
          <div className="mb-1">
            <div className="side-heading">
              <span className="side-heading-icon">
                <LockKeyhole className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h2>{t("side.lockedChats")}</h2>
                <p>{pendingHere.length} waiting for your passcode</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowLockDialog(true)}
              className="side-chat-card group mb-1.5 w-full"
            >
              <span className="side-chat-avatar">
                <LockKeyhole className="size-5" />
              </span>
              <span className="min-w-0 flex-1 text-left text-xs font-semibold text-foreground">
                {t("side.unlock")}
              </span>
              <span className="side-badge">{pendingHere.length}</span>
            </button>
          </div>
        )}

        {archivedSpaces.length > 0 && (
          <div className="mb-1">
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              aria-expanded={showArchived}
              className="side-chat-card group mb-1.5 w-full"
            >
              <span className="side-chat-avatar">
                <Archive className="size-5" />
              </span>
              <span className="min-w-0 flex-1 text-left text-xs font-semibold text-foreground">
                {t("side.archived")}
              </span>
              <span className="shrink-0 font-mono text-[0.625rem] text-muted-foreground">
                {archivedSpaces.length}
              </span>
              {archivedUnread > 0 && (
                <span className="side-badge shrink-0">
                  {archivedUnread > 99 ? "99+" : archivedUnread}
                </span>
              )}
              <ChevronDown
                className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${showArchived ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {showArchived && archivedSpaces.map(renderSpaceRow)}
          </div>
        )}
        {(favoriteSpaces.length > 0 || pinnedSpaces.length > 0 || recentSpaces.length > 0) && (
          <div className="mb-1">
            <div className="side-heading">
              <span className="side-heading-icon">
                <Pin className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h2>{t("side.myRooms")}</h2>
                <p>{t("side.myRoomsSub")}</p>
              </div>
            </div>
            {[...favoriteSpaces, ...pinnedSpaces, ...recentSpaces].map(renderSpaceRow)}
          </div>
        )}
        {otherSpaces.length > 0 && (
          <div className="mb-1">
            <div className="side-heading">
              <span className="side-heading-icon">
                <Hash className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <h2>{t("side.allChats")}</h2>
                <p>
                  {otherSpaces.length} {otherSpaces.length === 1 ? t("side.chat") : t("side.chats")}
                </p>
              </div>
            </div>
            {otherSpaces.map(renderSpaceRow)}
          </div>
        )}
      </div>

      {showLockDialog && (
        <Suspense fallback={null}>
          <ChatLockDialog
            mode="reveal"
            codes={pendingHere}
            onClose={() => setShowLockDialog(false)}
          />
        </Suspense>
      )}

      {showLinkQr && (
        <Suspense fallback={null}>
          <DeviceLinkModal
            onClose={() => {
              setShowLinkQr(false);
              setShowRestore(false);
            }}
          />
        </Suspense>
      )}

      {showBroadcast && (
        <Suspense fallback={null}>
          <BroadcastDialog
            spaces={spaces}
            onClose={() => setShowBroadcast(false)}
            onOpenInfo={(record) => {
              setShowBroadcast(false);
              setBroadcastInfo(record);
            }}
          />
        </Suspense>
      )}
      {showMeet && (
        <Suspense fallback={null}>
          <MeetDialog onClose={() => setShowMeet(false)} userId={userId} />
        </Suspense>
      )}
      {broadcastInfo && (
        <Suspense fallback={null}>
          <BroadcastInfoDialog
            record={broadcastInfo}
            spaces={spaces}
            onClose={() => setBroadcastInfo(null)}
          />
        </Suspense>
      )}
    </aside>
  );
}
