import {
  Suspense,
  lazy,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  Hash,
  LockKeyhole,
  LogOut,
  Mail,
  MailOpen,
  MessageCircle,
  Megaphone,
  Pin,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  StickyNote,
  Star,
  UserRound,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { usePendingJoins, removePendingJoin, requestApproval } from "@/lib/joinApproval";
import {
  createSpace,
  getUnreadCount,
  isChatMuted,
  isUserBlocked,
  REPORT_PREFIX,
  joinSpace,
  leaveSpace,
  markAllSpacesAsRead,
  markSpaceAsRead,
  pruneExpiredMutes,
  setActiveSpace,
  setDisplayName,
  toggleArchive,
  toggleFavorite,
  togglePin,
  toggleUnreadMark,
  useChatState,
  useOnline,
  type Message,
  type Space,
} from "@/lib/heymama";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import { openSelfSpace, useSelfSpaceId } from "@/lib/selfSpace";
import { livePreviewLabel } from "@/lib/liveLocation";
import { gamePreviewLabel, isGameControl } from "@/lib/games";
import { stickerPreviewLabel } from "@/lib/stickers";
import { watchPreviewLabel } from "@/lib/watchTogether";
import { drawGuessPreviewLabel, isDrawGuessControl } from "@/lib/drawGuess";
import { POLL_VOTE_PREFIX } from "@/lib/polls";
import { photoForSpace, useContactPhotos } from "@/lib/contactPhotos";
import { fetchProfilePhotos, useProfilePhoto, useProfilePhotos } from "@/lib/profilePhotos";
import { useDrafts } from "@/lib/drafts";
import { confirmAction } from "@/lib/confirm";
import { textMentions, textMentionsEveryone } from "@/lib/mentions";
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
import type { BroadcastRecord } from "@/lib/broadcastLists";
import { FilterChips } from "./FilterChips";
import { KeyBackupNudge } from "./KeyBackupNudge";
import { People } from "./People";

// Mounted only from a tap (unlock, broadcast, meet, broadcast-info) — kept
// dynamic so these modals never ride along in the first-paint graph. Mirrors
// the desktop sidebar.
const ChatLockDialog = lazy(() =>
  import("./ChatLockDialog").then((m) => ({ default: m.ChatLockDialog })),
);
const BroadcastDialog = lazy(() =>
  import("./BroadcastDialog").then((m) => ({ default: m.BroadcastDialog })),
);
const BroadcastInfoDialog = lazy(() =>
  import("./BroadcastInfoDialog").then((m) => ({ default: m.BroadcastInfoDialog })),
);
const MeetDialog = lazy(() => import("./MeetDialog").then((m) => ({ default: m.MeetDialog })));

type MobileHomeProps = {
  userId: string;
  displayName: string;
  spaces: Space[];
  messages: Message[];
  activeSpaceId: string | null;
  readTimestamps: Record<string, number>;
  showBottomNav: boolean;
  tab: MobileTab;
  onTabChange: (tab: MobileTab) => void;
  onOpenSettings: () => void;
  onOpenSearch: () => void;
  onClose?: () => void;
};

export type MobileTab = "spaces" | "people" | "profile";

export function MobileHome({
  userId,
  displayName,
  spaces,
  messages,
  activeSpaceId,
  readTimestamps,
  showBottomNav,
  tab,
  onTabChange,
  onOpenSettings,
  onOpenSearch,
  onClose,
}: MobileHomeProps) {
  const [editingName, setEditingName] = useState(displayName === "You" ? "" : displayName);
  // Keep the profile editor in sync when the name changes elsewhere (Settings,
  // restore) — previously the field stayed stale until the tab remounted.
  useEffect(() => {
    setEditingName(displayName === "You" ? "" : displayName);
  }, [displayName]);
  const [spaceName, setSpaceName] = useState("");
  const [spacePassword, setSpacePassword] = useState("");
  const [spaceMode, setSpaceMode] = useState<"quick" | "private">("private");
  const [joinCode, setJoinCode] = useState("");
  const [joinPassword, setJoinPassword] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [showLockDialog, setShowLockDialog] = useState(false);
  const [showBroadcast, setShowBroadcast] = useState(false);
  const [showMeet, setShowMeet] = useState(false);
  // Which sent broadcast the info screen is showing (null = closed).
  const [broadcastInfo, setBroadcastInfo] = useState<BroadcastRecord | null>(null);

  // MY ROOMS parity on mobile: favourite then pinned rooms float to the
  // top of the list (stable sort keeps the normal recent order within each
  // group — same order as the desktop sidebar and Alt+↑/↓).
  const { pinnedCodes, favoriteCodes, archivedCodes, mutedUntil, unreadMarked } = useChatState();
  // Amber "offline" strip on the mobile chat list (mirrors the in-chat banner).
  const online = useOnline();
  const drafts = useDrafts();
  const pinnedSet = useMemo(() => new Set(pinnedCodes), [pinnedCodes]);
  const favoriteSet = useMemo(() => new Set(favoriteCodes), [favoriteCodes]);
  const archivedSet = useMemo(() => new Set(archivedCodes), [archivedCodes]);
  // Archived row (WhatsApp-style): collapsed until tapped.
  const [showArchived, setShowArchived] = useState(false);
  // Long-press action sheet target (pin / archive / leave).
  const [sheetFor, setSheetFor] = useState<Space | null>(null);
  // Mutes expire on their own — tick so a lapsed mute clears the 🔕 badge
  // (and its storage) without waiting for an unrelated re-render.
  useEffect(() => {
    const id = window.setInterval(() => pruneExpiredMutes(), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const contacts = useContacts();
  const photos = useContactPhotos();
  // THEIR synced profile photo wins over the picture set on this device;
  // ask the server once for everyone in the list (plus our own).
  const profilePhotos = useProfilePhotos();
  useEffect(() => {
    void fetchProfilePhotos([userId, ...contacts.map((c) => c.id)]);
  }, [contacts, userId]);
  // OUR picture — shows in the profile hero and the identity summary.
  const myPhoto = useProfilePhoto(userId);
  // Avatar for the open chat-actions sheet, when it's a linked 1:1 room.
  const sheetPhoto = sheetFor
    ? photoForSpace(sheetFor.code, contacts, photos, profilePhotos)
    : null;

  // Chat Lock: rooms still awaiting a passcode this session never appear in
  // search or the list — only behind the "Locked chats" row.
  const chatLockState = useChatLock();
  const pendingJoins = usePendingJoins();
  const hiddenCodes = useMemo(() => new Set(pendingLocks(chatLockState)), [chatLockState]);
  const pendingHere = useMemo(
    () => spaces.filter((space) => hiddenCodes.has(space.code)).map((space) => space.code),
    [spaces, hiddenCodes],
  );

  // Chat list filter (All / Unread / Photos / Links) — same choice and
  // storage as the desktop sidebar, so switching layouts keeps it.
  const [chatFilter, setChatFilter] = useState<ChatFilterId>(() =>
    typeof window === "undefined" ? "all" : loadChatFilter(),
  );
  const handleFilterChange = (filter: ChatFilterId) => {
    setChatFilter(filter);
    saveChatFilter(filter);
  };
  // Pointer to the Note to self space — null until the first create.
  const selfSpaceId = useSelfSpaceId();
  const filterIndex = useMemo(
    () => buildFilterIndex(messages, userId, readTimestamps),
    [messages, userId, readTimestamps],
  );
  const visibleSpaces = useMemo(
    () => spaces.filter((space) => !hiddenCodes.has(space.code) && !archivedSet.has(space.code)),
    [spaces, hiddenCodes, archivedSet],
  );
  const archivedSpaces = useMemo(
    () => spaces.filter((space) => !hiddenCodes.has(space.code) && archivedSet.has(space.code)),
    [spaces, hiddenCodes, archivedSet],
  );
  const chipCounts = useMemo(
    () => filterCounts(visibleSpaces, filterIndex),
    [visibleSpaces, filterIndex],
  );

  const filteredSpaces = useMemo(() => {
    const value = query.trim().toLocaleLowerCase();
    const matches = value
      ? visibleSpaces.filter((space) =>
          `${chatTitleFor(space, contacts)} ${space.name} ${space.code}`
            .toLocaleLowerCase()
            .includes(value),
        )
      : visibleSpaces;
    return matches
      .filter((space) => spacePassesFilter(space.id, chatFilter, filterIndex))
      .sort(
        (a, b) =>
          Number(favoriteSet.has(b.code)) - Number(favoriteSet.has(a.code)) ||
          Number(pinnedSet.has(b.code)) - Number(pinnedSet.has(a.code)),
      );
  }, [query, visibleSpaces, pinnedSet, favoriteSet, contacts, chatFilter, filterIndex]);

  const saveName = () => {
    const value = editingName.trim();
    if (!value) {
      toast.error("Enter a name to continue");
      return false;
    }
    setDisplayName(value);
    toast.success("Name saved");
    return true;
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      toast.success("Your ID was copied");
    } catch {
      toast.error("Couldn’t copy the ID");
    }
  };

  const handleCreate = async () => {
    if ((!displayName || displayName === "You") && !saveName()) return;
    if (spacePassword.trim() && spacePassword.trim().length < 4) {
      toast.error("Password too short", { description: "Use 4+ characters or leave it empty." });
      return;
    }
    setBusy("create");
    try {
      await createSpace(spaceName.trim() || `Space of ${userId.slice(0, 9)}`, {
        ...(spacePassword.trim() && { password: spacePassword.trim() }),
        mode: spaceMode,
      });
      setSpaceName("");
      setSpacePassword("");
      toast.success(spaceMode === "quick" ? "Quick Space created" : "Private Space created");
      onClose?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Please try again.";
      toast.error("Couldn’t create the Space", { description: message });
    } finally {
      setBusy(null);
    }
  };

  const handleJoin = async () => {
    if ((!displayName || displayName === "You") && !saveName()) return;
    const cleanCode = joinCode.trim();
    if (!cleanCode) {
      toast.error("Invalid Space Code", {
        description: "Enter a room token (legacy 6/8-digit or new XXXX-XXXX-XXXX).",
      });
      return;
    }
    setBusy("join");
    try {
      const space = await joinSpace(cleanCode, joinPassword.trim());
      if (!space || !space.id || !space.code) {
        toast.error("Invalid Space Code", {
          description: "No Space exists with that code. Please check the code and try again.",
        });
        return;
      }
      markSpaceAsRead(space.id);
      setJoinCode("");
      setJoinPassword("");
      toast.success(`Joined ${chatTitleFor(space, contacts)}`);
      onClose?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("SPACE_PASSWORD_REQUIRED")) {
        toast.error("Password required", { description: "This room needs its password." });
      } else if (msg.includes("SPACE_PASSWORD_INVALID")) {
        toast.error("Wrong password", { description: "The room password is incorrect." });
      } else if (msg.includes("SPACE_LOCKED")) {
        toast.error("Room is locked", {
          description: "The host locked this room — no new guests right now.",
        });
      } else if (msg.includes("SPACE_USER_BANNED")) {
        toast.error("You were removed", {
          description: "The host removed this ID from the Space.",
        });
      } else if (msg.includes("SPACE_JOIN_PENDING")) {
        const outcome = await requestApproval(cleanCode, displayName, joinPassword.trim());
        if (outcome === "approved") {
          // Approval wasn't needed after all (host just said yes / switch off).
          const sp = await joinSpace(cleanCode, joinPassword.trim()).catch(() => null);
          if (sp?.id) {
            setJoinCode("");
            setJoinPassword("");
            markSpaceAsRead(sp.id);
            toast.success(`Joined ${chatTitleFor(sp, contacts)}`);
            onClose?.();
          } else {
            toast.error(t("ap.requestFailed"));
          }
        } else if (outcome === "failed") {
          toast.error(t("ap.requestFailed"));
        } else {
          setJoinCode("");
          setJoinPassword("");
          toast.info(t("ap.sent"), { description: cleanCode });
        }
      } else {
        toast.error("Couldn’t join the Space", {
          description: "Check your connection and try again.",
        });
      }
    } finally {
      setBusy(null);
    }
  };

  const lastMessage = (spaceId: string) => {
    // Hidden control messages (poll votes, game moves, round results) are
    // not chat content — the preview walks back past them.
    const last = messages
      .filter(
        (message) =>
          message.spaceId === spaceId &&
          !message.text?.startsWith(POLL_VOTE_PREFIX) &&
          !message.text?.startsWith(REPORT_PREFIX) &&
          !isUserBlocked(message.authorId) &&
          !isGameControl(message.text) &&
          !isDrawGuessControl(message.text),
      )
      .at(-1);
    if (!last) return "No messages yet";
    const dngLabel = drawGuessPreviewLabel(last.text);
    if (dngLabel) return dngLabel;
    const watchLabel = watchPreviewLabel(last.text);
    if (watchLabel) return watchLabel;
    const gameLabel = gamePreviewLabel(last.text);
    if (gameLabel) return gameLabel;
    const stickerLabel = stickerPreviewLabel(last.fileName);
    if (stickerLabel) return stickerLabel;
    if (last.kind === "text") return last.text || "Message";
    if (last.kind === "location") return livePreviewLabel(last) ?? "📍 Location shared";
    if (last.kind === "p2p_file")
      return `⚡ P2P: ${last.p2pFileName || last.fileName || "file shared"}`;
    return `${last.kind === "file" ? "Document" : last.kind} shared`;
  };

  const selectSpace = (space: Space) => {
    markSpaceAsRead(space.id);
    setActiveSpace(space.id);
    onClose?.();
  };

  // Long-press a chat card → action sheet (pin / archive / leave), the
  // WhatsApp gesture. Moving more than 10px cancels it (that's a scroll);
  // a completed press swallows the click that follows so the chat doesn't
  // open behind the sheet.
  const pressRef = useRef<{ timer: number; x: number; y: number } | null>(null);
  const longPressFired = useRef(false);
  const cancelLongPress = () => {
    if (pressRef.current) {
      window.clearTimeout(pressRef.current.timer);
      pressRef.current = null;
    }
  };
  useEffect(
    () => () => {
      if (pressRef.current) window.clearTimeout(pressRef.current.timer);
    },
    [],
  );
  const startLongPress = (space: Space) => (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    longPressFired.current = false;
    const { clientX, clientY } = event;
    pressRef.current = {
      x: clientX,
      y: clientY,
      timer: window.setTimeout(() => {
        pressRef.current = null;
        longPressFired.current = true;
        setSheetFor(space);
        if (typeof navigator !== "undefined") navigator.vibrate?.(15);
      }, 500),
    };
  };
  const moveLongPress = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const press = pressRef.current;
    if (!press) return;
    if (Math.abs(event.clientX - press.x) > 10 || Math.abs(event.clientY - press.y) > 10) {
      cancelLongPress();
    }
  };

  // Note to self shortcut: shows above every chat until the space exists
  // (then its own row takes over). Hidden while searching or filtering.
  const showSelfRow = chatFilter === "all" && query.trim() === "" && selfSpaceId === null;

  const renderSpaceCard = (space: Space) => {
    const unread = getUnreadCount(space.id, messages, userId, readTimestamps);
    // THEIR synced photo for the friend linked to this room, else the one
    // set on this device, else none.
    const photo = photoForSpace(space.code, contacts, photos, profilePhotos);
    // "@ You" tag: the newest message names you and it's still unread.
    const lastMsg = messages.filter((m) => m.spaceId === space.id).at(-1);
    const mentionsYou =
      unread > 0 &&
      !!lastMsg &&
      lastMsg.authorId !== userId &&
      (textMentions(lastMsg.text, displayName) ||
        // "@everyone" pings the whole group — never in a linked 1:1.
        (!contacts.some((c) => c.spaceCode === space.code) && textMentionsEveryone(lastMsg.text)));
    return (
      <button
        type="button"
        key={space.id}
        onClick={() => {
          if (longPressFired.current) {
            longPressFired.current = false;
            return;
          }
          selectSpace(space);
        }}
        onPointerDown={startLongPress(space)}
        onPointerMove={moveLongPress}
        onPointerUp={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onContextMenu={(event) => event.preventDefault()}
        className={`mobile-space-card ${space.id === activeSpaceId ? "is-active" : ""}`}
      >
        <span className="mobile-space-avatar">
          {photo ? (
            <img src={photo} alt="" className="size-full rounded-[inherit] object-cover" />
          ) : (
            <Hash className="size-5" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0 flex-1 text-left">
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">
              {favoriteSet.has(space.code) ? "⭐ " : ""}
              {pinnedSet.has(space.code) ? "📌 " : ""}
              {archivedSet.has(space.code) ? "📦 " : ""}
              {isChatMuted(mutedUntil, space.code) ? "🔕 " : ""}
              {chatTitleFor(space, contacts)}
            </span>
            <span className="shrink-0 text-[0.6875rem] font-mono text-primary">
              {`${space.hasPassword ? "🔒 " : ""}${space.isLocked ? "🚫 " : ""}${space.isReadonly ? "📖 " : ""}${space.code}`}
            </span>
          </span>
          <span className="mt-1 block truncate text-xs text-muted-foreground">
            {mentionsYou && (
              <span className="mr-1 rounded bg-primary/20 px-1 py-px text-[0.5625rem] font-bold text-primary">
                @ You
              </span>
            )}
            {drafts[space.code] ? (
              <span className="text-destructive">📝 {drafts[space.code]}</span>
            ) : (
              lastMessage(space.id)
            )}
          </span>
        </span>
        {unread > 0 ? (
          <span className="mobile-unread-badge">{unread > 99 ? "99+" : unread}</span>
        ) : (
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </button>
    );
  };

  // Shown only while something is actually unread.
  const totalUnread = spaces.reduce(
    (total, s) => total + getUnreadCount(s.id, messages, userId, readTimestamps),
    0,
  );

  // A back arrow means we're inside a sub-view. On a small phone the logo
  // would push the header buttons off-screen there, so the logo only shows
  // on the root screen (the "HeyMamaEy" label above the title always stays).
  const showBack = tab !== "spaces" || Boolean(onClose);

  return (
    <main className="mobile-home md:hidden">
      <header className="mobile-home-header">
        <div className="flex min-w-0 items-center gap-2">
          {/* One back button only: step down to Spaces, or return to the
              open chat when we're already on the Spaces tab. */}
          {showBack ? (
            <button
              type="button"
              onClick={() => (tab !== "spaces" ? onTabChange("spaces") : onClose?.())}
              aria-label={tab !== "spaces" ? "Back to spaces" : "Return to chat"}
              title={tab !== "spaces" ? "Back to spaces" : "Return to chat"}
              className="mobile-icon-button !size-9"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </button>
          ) : (
            <img
              src="/heymama.jpeg"
              srcSet="/heymama-160.webp 160w, /heymama.jpeg 512w"
              sizes="36px"
              width={36}
              height={36}
              alt="HeyMamaEy logo"
              className="size-9 shrink-0 rounded-xl object-cover shadow-sm"
            />
          )}
          <div className="min-w-0">
            <p className="truncate text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              HeyMamaEy
            </p>
            <h1 className="truncate text-lg font-bold leading-tight">
              {tab === "spaces"
                ? t("mob.yourSpaces")
                : tab === "people"
                  ? t("mob.people")
                  : t("mob.yourProfile")}
            </h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search all chats"
            title="Search all chats"
            className="mobile-icon-button !size-9"
          >
            <Search className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowBroadcast(true)}
            aria-label="New broadcast"
            title="New broadcast"
            className="mobile-icon-button !size-9"
          >
            <Megaphone className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowMeet(true)}
            aria-label="Meet someone"
            title="Meet someone"
            className="mobile-icon-button !size-9"
          >
            <span className="text-base leading-none" aria-hidden="true">
              🤝
            </span>
          </button>
          {totalUnread > 0 && (
            <button
              type="button"
              onClick={() => {
                markAllSpacesAsRead();
                toast.success("All chats marked as read");
              }}
              aria-label="Mark all chats as read"
              title="Mark all as read"
              className="mobile-icon-button !size-9"
            >
              <CheckCheck className="size-5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            className="mobile-icon-button !size-9"
          >
            <Settings className="size-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="mobile-home-scroll">
        {tab === "spaces" ? (
          <div className="mobile-home-content">
            {!online && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[0.6875rem] font-semibold text-amber-300"
              >
                <WifiOff className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t("common.offline")}</span>
              </div>
            )}
            <section className="mobile-profile-summary" aria-label="Your identity">
              <div className="flex min-w-0 items-center gap-3">
                <div className="mobile-avatar overflow-hidden">
                  {myPhoto ? (
                    <img src={myPhoto} alt="" className="size-full object-cover" />
                  ) : (
                    <UserRound className="size-5" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {displayName === "You" ? t("mob.setName") : displayName}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t("mob.identity")}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onTabChange("profile")}
                className="mobile-subtle-button"
              >
                {t("mob.profile")} <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </section>

            <KeyBackupNudge onOpenSettings={onOpenSettings} />

            <section className="mobile-action-section" aria-labelledby="mobile-start-title">
              <div className="mobile-section-heading">
                <div className="mobile-section-icon bg-primary/12 text-primary">
                  <Plus className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="mobile-start-title">{t("mob.start")}</h2>
                  <p>{t("mob.startSub")}</p>
                </div>
              </div>

              <div className="mobile-form-card">
                <label htmlFor="mobile-space-name" className="mobile-field-label">
                  {t("mob.createSpaceLabel")}
                </label>
                <div className="mb-2 grid grid-cols-2 gap-1 rounded-lg bg-background p-1 ring-1 ring-input">
                  <button
                    type="button"
                    onClick={() => setSpaceMode("quick")}
                    className={`rounded-md px-2 py-1.5 text-[0.6875rem] font-semibold ${spaceMode === "quick" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {t("mob.quickFull")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpaceMode("private")}
                    className={`rounded-md px-2 py-1.5 text-[0.6875rem] font-semibold ${spaceMode === "private" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                  >
                    {t("mob.privateFull")}
                  </button>
                </div>
                <div className="mobile-field-row">
                  <input
                    id="mobile-space-name"
                    value={spaceName}
                    onChange={(event) => setSpaceName(event.target.value)}
                    onKeyDown={(event) => event.key === "Enter" && void handleCreate()}
                    placeholder={t("form.spaceName")}
                    maxLength={40}
                    className="mobile-input"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreate()}
                    disabled={busy !== null}
                    className="mobile-primary-button"
                  >
                    {busy === "create" ? t("mob.creating") : t("mob.create")}
                  </button>
                </div>
                <input
                  value={spacePassword}
                  onChange={(event) => setSpacePassword(event.target.value)}
                  placeholder={t("form.roomPw")}
                  type="password"
                  autoComplete="new-password"
                  maxLength={64}
                  className="mobile-input mt-2"
                />
              </div>

              <div className="mobile-form-card">
                <label htmlFor="mobile-join-code" className="mobile-field-label">
                  {t("mob.joinSpaceLabel")}
                </label>
                <div className="mobile-field-row">
                  <input
                    id="mobile-join-code"
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value)}
                    onKeyDown={(event) => event.key === "Enter" && void handleJoin()}
                    placeholder={t("mob.joinCodePh")}
                    autoComplete="off"
                    className="mobile-input font-mono tracking-wider"
                  />
                  <button
                    type="button"
                    onClick={() => void handleJoin()}
                    disabled={busy !== null}
                    className="mobile-secondary-button"
                  >
                    {busy === "join" ? t("mob.joining") : t("mob.join")}
                  </button>
                </div>
                <input
                  value={joinPassword}
                  onChange={(event) => setJoinPassword(event.target.value)}
                  placeholder={t("form.roomPwIf")}
                  type="password"
                  autoComplete="off"
                  maxLength={64}
                  className="mobile-input mt-2"
                />
              </div>
            </section>

            <section className="mobile-spaces-section" aria-labelledby="mobile-spaces-title">
              <div className="mobile-spaces-heading">
                <div className="min-w-0 flex-1">
                  <h2 id="mobile-spaces-title" className="truncate">
                    {t("mob.recentSpaces")}
                  </h2>
                  <p>
                    {spaces.length === 1
                      ? t("mob.spaceOne")
                      : t("mob.spacesMany").replace("{n}", String(spaces.length))}
                  </p>
                </div>
                {spaces.length > 0 && (
                  <label className="mobile-search">
                    <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <input
                      aria-label="Search spaces"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={t("common.search")}
                    />
                    {query && (
                      <button
                        type="button"
                        aria-label="Clear search"
                        onClick={() => setQuery("")}
                        className="flex min-h-10 min-w-10 items-center justify-center -m-2 p-2"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                    )}
                  </label>
                )}
              </div>

              {spaces.length > 0 && (
                <FilterChips
                  value={chatFilter}
                  onChange={handleFilterChange}
                  counts={chipCounts}
                  className="mb-3"
                />
              )}

              {archivedSpaces.length > 0 && (
                <div className="mb-3">
                  <button
                    type="button"
                    onClick={() => setShowArchived((v) => !v)}
                    aria-expanded={showArchived}
                    className="mobile-space-card"
                  >
                    <span className="mobile-space-avatar">
                      <Archive className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-left text-sm font-semibold">
                      {t("side.archived")}
                    </span>
                    <span className="text-[0.6875rem] font-mono text-muted-foreground">
                      {archivedSpaces.length}
                    </span>
                    <ChevronRight
                      className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${showArchived ? "rotate-90" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                  {showArchived && (
                    <div className="mobile-space-list mt-2">
                      {archivedSpaces.map(renderSpaceCard)}
                    </div>
                  )}
                </div>
              )}

              {showSelfRow && (
                <div className="mobile-space-list">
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
                    className="mobile-space-card"
                  >
                    <span className="mobile-space-avatar">
                      <StickyNote className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-semibold">
                        {t("common.noteSelf")}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {t("common.noteSelfSub")}
                      </span>
                    </span>
                  </button>
                </div>
              )}

              {/* Approval-to-join: rooms I asked the host about. */}
              {pendingJoins.length > 0 && (
                <div className="mobile-space-list mb-3">
                  {pendingJoins.map((p) => (
                    <div key={p.code} className="mobile-space-card">
                      <span className="mobile-space-avatar">⏳</span>
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-sm font-semibold">{p.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {p.state === "pending" ? t("ap.waiting") : t("ap.declined")}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => removePendingJoin(p.code)}
                        className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-[0.625rem] font-semibold text-muted-foreground"
                      >
                        {p.state === "pending" ? t("ap.cancel") : t("ap.dismiss")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {filteredSpaces.length || pendingHere.length ? (
                <div className="mobile-space-list">
                  {pendingHere.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowLockDialog(true)}
                      className="mobile-space-card"
                    >
                      <span className="mobile-space-avatar">
                        <LockKeyhole className="size-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-left text-sm font-semibold">
                        {t("side.lockedChats")}
                      </span>
                      <span className="mobile-unread-badge">{pendingHere.length}</span>
                    </button>
                  )}
                  {filteredSpaces.map(renderSpaceCard)}
                </div>
              ) : archivedSpaces.length > 0 ? null : (
                <div className="mobile-empty-state">
                  <div className="mobile-empty-icon">
                    <MessageCircle className="size-6" aria-hidden="true" />
                  </div>
                  <h3>
                    {query
                      ? t("mob.emptyNoMatch")
                      : chatFilter !== "all"
                        ? t("mob.noFilterChats").replace("{filter}", chatFilterLabel(chatFilter))
                        : t("mob.emptySpaces")}
                  </h3>
                  <p>
                    {query
                      ? t("mob.emptyTry")
                      : chatFilter !== "all"
                        ? t("mob.emptyFilter")
                        : t("mob.emptyCreate")}
                  </p>
                </div>
              )}

              {showLockDialog && (
                <Suspense fallback={null}>
                  <ChatLockDialog
                    mode="reveal"
                    codes={pendingHere}
                    onClose={() => setShowLockDialog(false)}
                  />
                </Suspense>
              )}
            </section>
          </div>
        ) : tab === "people" ? (
          <People userId={userId} variant="mobile" onDone={onClose} />
        ) : (
          <div className="mobile-profile-page">
            <div className="mobile-profile-hero">
              <div className="mobile-avatar size-16 overflow-hidden rounded-3xl">
                {myPhoto ? (
                  <img src={myPhoto} alt="" className="size-full object-cover" />
                ) : (
                  <UserRound className="size-7" aria-hidden="true" />
                )}
              </div>
              <h2>{displayName === "You" ? t("mob.yourProfile") : displayName}</h2>
              <p>{t("mob.profileNote")}</p>
            </div>

            <section className="mobile-profile-card">
              <label htmlFor="mobile-profile-name" className="mobile-field-label">
                {t("mob.displayName")}
              </label>
              <div className="mobile-field-row">
                <input
                  id="mobile-profile-name"
                  value={editingName}
                  onChange={(event) => setEditingName(event.target.value)}
                  maxLength={40}
                  placeholder={t("mob.enterName")}
                  className="mobile-input"
                />
                <button type="button" onClick={saveName} className="mobile-primary-button">
                  <Check className="size-4" aria-hidden="true" /> {t("mob.save")}
                </button>
              </div>
            </section>

            <section className="mobile-identity-card">
              <div className="mobile-identity-heading">
                <div className="mobile-section-icon bg-emerald-500/12 text-emerald-400">
                  <ShieldCheck className="size-5" aria-hidden="true" />
                </div>
                <div>
                  <h3>{t("mob.privateId")}</h3>
                  <p>{t("mob.idShare")}</p>
                </div>
              </div>
              <div className="mobile-id-code">{userId}</div>
              <button type="button" onClick={() => void copyId()} className="mobile-copy-button">
                <Copy className="size-4" aria-hidden="true" /> {t("mob.copyId")}
              </button>
            </section>

            <button type="button" onClick={onOpenSettings} className="mobile-settings-link">
              <Settings className="size-5 text-primary" aria-hidden="true" />
              <span className="flex-1 text-left">
                <span className="block text-sm font-semibold">{t("mob.appearance")}</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t("mob.appearanceSub")}
                </span>
              </span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <nav
        aria-label="Main navigation"
        className={`mobile-bottom-nav ${showBottomNav ? "" : "hidden"}`}
      >
        <button
          type="button"
          aria-current={tab === "spaces" ? "page" : undefined}
          onClick={() => onTabChange("spaces")}
          className={`mobile-nav-item ${tab === "spaces" ? "is-active" : ""}`}
        >
          <Hash className="size-5" aria-hidden="true" />
          <span>{t("mob.spaces")}</span>
        </button>
        <button
          type="button"
          aria-current={tab === "people" ? "page" : undefined}
          onClick={() => onTabChange("people")}
          className={`mobile-nav-item ${tab === "people" ? "is-active" : ""}`}
        >
          <Users className="size-5" aria-hidden="true" />
          <span>{t("mob.people")}</span>
        </button>
        <button
          type="button"
          aria-current={tab === "profile" ? "page" : undefined}
          onClick={() => onTabChange("profile")}
          className={`mobile-nav-item ${tab === "profile" ? "is-active" : ""}`}
        >
          <UserRound className="size-5" aria-hidden="true" />
          <span>{t("mob.profile")}</span>
        </button>
        <button type="button" onClick={onOpenSettings} className="mobile-nav-item">
          <Settings className="size-5" aria-hidden="true" />
          <span>{t("common.settings")}</span>
        </button>
      </nav>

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

      {/* Long-press action sheet: backdrop (dismiss) → dialog card, the same
          a11y pattern as the other modals. */}
      {sheetFor && (
        <div
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setSheetFor(null);
          }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 pb-[env(safe-area-inset-bottom)] sm:items-center sm:pb-0"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Chat actions for ${chatTitleFor(sheetFor, contacts)}`}
            className="w-full max-w-sm rounded-t-3xl border border-border bg-card p-4 shadow-2xl sm:rounded-3xl"
          >
            <div className="mb-3 flex min-w-0 items-center gap-3">
              <span className="mobile-space-avatar">
                {sheetPhoto ? (
                  <img
                    src={sheetPhoto}
                    alt=""
                    className="size-full rounded-[inherit] object-cover"
                  />
                ) : (
                  <Hash className="size-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{chatTitleFor(sheetFor, contacts)}</p>
                <p className="truncate font-mono text-[0.6875rem] text-primary">{sheetFor.code}</p>
              </div>
            </div>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  const pinned = togglePin(sheetFor.code);
                  toast.success(pinned ? "Pinned to My Rooms" : "Unpinned from My Rooms");
                  setSheetFor(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-secondary"
              >
                <Pin className="size-4 text-muted-foreground" aria-hidden="true" />
                {pinnedSet.has(sheetFor.code) ? "Unpin from My Rooms" : "Pin to My Rooms"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const favorite = toggleFavorite(sheetFor.code);
                  toast.success(favorite ? "Added to Favourites" : "Removed from Favourites");
                  setSheetFor(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-secondary"
              >
                <Star
                  className={
                    "size-4 " +
                    (favoriteSet.has(sheetFor.code)
                      ? "fill-current text-amber-400"
                      : "text-muted-foreground")
                  }
                  aria-hidden="true"
                />
                {favoriteSet.has(sheetFor.code) ? "Remove from Favourites" : "Add to Favourites"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const marked = toggleUnreadMark(sheetFor.code);
                  toast.success(marked ? "Marked as unread" : "Marked as read");
                  setSheetFor(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-secondary"
              >
                {unreadMarked.includes(sheetFor.code) ? (
                  <MailOpen className="size-4 text-primary" aria-hidden="true" />
                ) : (
                  <Mail className="size-4 text-muted-foreground" aria-hidden="true" />
                )}
                {unreadMarked.includes(sheetFor.code) ? "Mark as read" : "Mark as unread"}
              </button>
              <button
                type="button"
                onClick={() => {
                  const archived = toggleArchive(sheetFor.code);
                  toast.success(archived ? "Chat archived" : "Chat unarchived");
                  setSheetFor(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-secondary"
              >
                {archivedSet.has(sheetFor.code) ? (
                  <ArchiveRestore className="size-4 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <Archive className="size-4 text-muted-foreground" aria-hidden="true" />
                )}
                {archivedSet.has(sheetFor.code) ? "Unarchive chat" : "Archive chat"}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const space = sheetFor;
                  const ok = await confirmAction({
                    title: `Leave "${chatTitleFor(space, contacts)}"?`,
                    message: "You'll need a new invite link or code to come back.",
                    confirmLabel: "Leave",
                    destructive: true,
                  });
                  if (!ok) return;
                  const left = await leaveSpace(space.id);
                  toast[left ? "success" : "error"](
                    left ? `Left ${chatTitleFor(space, contacts)}` : "Couldn’t leave the chat",
                  );
                  setSheetFor(null);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
              >
                <LogOut className="size-4" aria-hidden="true" />
                Leave chat
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
