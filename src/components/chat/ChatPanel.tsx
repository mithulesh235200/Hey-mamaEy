import {
  Fragment,
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Capacitor } from "@capacitor/core";
import { QRCodeSVG } from "qrcode.react";
import {
  Image as ImageIcon,
  Menu,
  ChevronLeft,
  Captions,
  Paintbrush,
  Mic,
  Paperclip,
  Pencil,
  PenLine,
  Gamepad2,
  Type,
  Clapperboard,
  Phone,
  Send,
  Share2,
  Loader2,
  Square,
  UserPlus,
  AudioLines,
  Video,
  X,
  Eraser,
  Download,
  Search,
  ArrowDown,
  Pin,
  BarChart2,
  Star,
  QrCode,
  Copy,
  Check,
  AtSign,
  Palette,
  Volume2,
  VolumeX,
  Sparkles,
  Sliders,
  FolderOpen,
  FileText,
  FileDown,
  FileUp,
  Clock,
  Zap,
  Lock,
  LockKeyhole,
  Unlock,
  KeyRound,
  MapPin,
  Navigation,
  MessageSquare,
  Music,
  Sticker,
  HardDrive,
  MoreHorizontal,
  Plus,
  Smile,
  Reply,
  Trash2,
  Forward,
  Bell,
  BellOff,
  BellRing,
  CalendarDays,
  EyeOff,
  WifiOff,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { t } from "@/lib/i18n";
import { listJoinRequests, respondJoinRequest, type JoinRequestRow } from "@/lib/joinApproval";
import { supabase } from "@/integrations/supabase/client";
import {
  formatBytes,
  readFileAsDataUrl,
  deleteSpaceForEveryone,
  deleteMessage,
  editMessage,
  hideMessageForMe,
  unhideMessage,
  unhideMessages,
  clearChatForMe,
  undoClearChat,
  sendMessage,
  getLastSendError,
  consumeViewOnce,
  leaveSpace,
  markSpaceMessagesRead,
  markSpaceAsRead,
  importChatMessages,
  isChatMuted,
  isOffline,
  isPhotoHd,
  setPhotoHd,
  useOnline,
  useSyncError,
  useChatState,
  MUTE_FOREVER,
  MUTE_PRESETS,
  setChatMute,
  getSpaceBans,
  unlockSpaceMessages,
  setSpacePassword,
  setSpaceJoinApproval,
  setSpaceLock,
  setSpaceReadonly,
  setSpaceSlowMode,
  getLastSendSlowWait,
  isUserBlocked,
  withoutHidden,
  filterRetained,
  blockUser,
  unblockUser,
  REPORT_PREFIX,
  kickSpaceUser,
  unbanSpaceUser,
  toggleSpaceReaction,
  setSpacePinnedMessage,
  setSpaceRetention,
  loadOlderMessages,
  requestMessageJump,
  setActiveSpace,
  searchSpaceMessages,
  THREAD_MARKER,
  type MediaKind,
  type Message,
  type Space,
  type SpaceRetention,
} from "@/lib/heymama";
import { EmojiPicker } from "./EmojiPicker";
import { QuickRepliesModal } from "./QuickRepliesModal";
import { useQuickReplies } from "@/lib/quickReplies";
import { stickerFile } from "@/lib/stickers";
import {
  CHAT_TONES,
  getChatTone,
  playChatTone,
  setChatTone,
  useChatTones,
  type ChatTone,
} from "@/lib/chatTones";
import { isMentionOnly, messagePingsMe, setMentionOnly, useMentionOnly } from "@/lib/mentionOnly";
import { buildChatExport, parseChatExport } from "@/lib/chatExport";
import {
  CHAT_COLORS,
  resolveChatColor,
  setChatColor,
  useChatColors,
  type ChatColorId,
} from "@/lib/chatColors";
import { MessageBubble } from "./MessageBubble";
import { MediaFallback, SafeImg } from "./SafeImg";
import { createP2PSender } from "@/lib/p2p-file";
import {
  dataUrlMimeType,
  dataUrlToBlob,
  saveAttachmentToDevice,
  uploadAttachment,
  uploadPercent,
} from "@/lib/attachments";
import { chatTitleFor, useContacts } from "@/lib/contacts";
import {
  disableDesktopNotifications,
  enableDesktopNotifications,
  showDesktopNotification,
} from "@/lib/desktopNotifications";
import { disableWebPush, enablePushForUser } from "@/lib/push";
import { isQuietNow } from "@/lib/quietHours";
import { announce } from "@/lib/a11y";
import { createDictation, dictationSupported, type DictationSession } from "@/lib/dictation";
import {
  ACCEPT_AUDIO,
  ACCEPT_DOCUMENT,
  ACCEPT_IMAGE_VIDEO,
  validateUserFile,
  withMimeExtension,
} from "@/lib/fileValidation";
import { hasChatLockCredential, lockChat, relockChat, useChatLock } from "@/lib/chatLock";
import {
  EVENT_MARKER,
  POLL_ANONYMOUS_MARKER,
  POLL_CLOSED_MARKER,
  POLL_MULTIPLE_MARKER,
  POLL_VOTE_PREFIX,
  parseVoteIndices,
  quizMarker,
  readPoll,
} from "@/lib/polls";
import { EVENT_RSVP_OPTIONS } from "@/lib/rsvp";
import {
  gameCardText,
  gamePreviewLabel,
  isGameControl,
  joinMessageText,
  moveMessageText,
  readGame,
} from "@/lib/games";
import { guessMessageText, readWordBattle, wordCardText } from "@/lib/wordBattle";
import { findWatchUrl, readWatch, watchCardText, watchPreviewLabel } from "@/lib/watchTogether";
import {
  drawGuessCardText,
  drawGuessPreviewLabel,
  isDrawGuessCard,
  isDrawGuessControl,
  lastDrawGuessRound,
} from "@/lib/drawGuess";
import { CALL_LOG_PREFIX, formatCallLog, parseCallLog } from "@/lib/callLog";
import { encodeContactCard, parseContactCard } from "@/lib/contactCards";
import {
  encodeFunResult,
  formatFunResult,
  FUN_COMMAND_SUGGESTIONS,
  parseFunCommandInput,
  parseFunResult,
} from "@/lib/funCommands";
import {
  cancelScheduled,
  REPEAT_OPTIONS,
  repeatLabel,
  scheduleMessage,
  useScheduled,
  type RepeatId,
} from "@/lib/scheduled";
import {
  formatClockTime,
  LIVE_DURATION_OPTIONS,
  liveViewFor,
  startLiveLocation,
  stopLiveShare,
  useLiveShares,
} from "@/lib/liveLocation";
import { getDraft, setDraft } from "@/lib/drafts";
import { confirmAction } from "@/lib/confirm";
import { buildAwaySummary, type AwaySummary } from "@/lib/awaySummary";
import { ChatLockDialog } from "./ChatLockDialog";
import { MessageInfoDialog } from "./MessageInfoDialog";
import { ChatInfoDialog } from "./ChatInfoDialog";
import { PollVotesDialog } from "./PollVotesDialog";
import { DoodleModal } from "./DoodleModal";
import { StickerTray } from "./StickerTray";
import { DrawTogetherModal } from "./DrawTogetherModal";
import { WatchTogetherModal } from "./WatchTogetherModal";
import { DrawGuessModal } from "./DrawGuessModal";
import { ShareContactModal } from "./ShareContactModal";
import { useContactPhotos } from "@/lib/contactPhotos";
import { fetchProfilePhotos, useProfilePhotos } from "@/lib/profilePhotos";
import { fetchProfileAbouts, useProfileAbouts } from "@/lib/profileAbout";
import { fetchLastSeen, lastSeenLabel, touchLastSeen } from "@/lib/lastSeen";

const InAppCall = lazy(() =>
  import("./InAppCall").then((module) => ({ default: module.InAppCall })),
);

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB server-upload limit (larger files: use P2P Direct Share)
/**
 * Ceiling for ANY payload that travels INLINE inside the message row instead
 * of through the storage bucket: view-once media (which by design never
 * leaves the row) and the offline fallback when Storage is unreachable.
 * Every `data_url` is sealed with AES-GCM before it reaches Supabase, the
 * server refuses a sealed payload over 18.1M characters, and sealing adds
 * ~60 — so 18M of plaintext is the safe line. Refuse BEFORE sending rather
 * than failing after encryption.
 */
const MAX_INLINE_DATA_URL_CHARS = 18_000_000;
const QUOTE_PREFIX = "> Replying to @";

/** Editable body: drop the quote line (reply) so Edit never shows raw quote syntax. */
function stripForEdit(text: string): string {
  if (!text.startsWith(QUOTE_PREFIX)) return text;
  const newline = text.indexOf("\n");
  return newline === -1 ? "" : text.slice(newline + 1);
}

/**
 * Label for view-once media in previews (pins, threads, quotes): the kind
 * only — never the filename, and never the payload itself.
 */
function viewOnceLabel(m: Message): string {
  return m.kind === "video" ? "Video" : m.kind === "image" ? "Photo" : "Attachment";
}

// Reuse one AudioContext: creating a new one per chime leaks contexts and
// browsers cap them (sound stops after a handful of messages).
let sharedAudioCtx: AudioContext | null = null;
function getSharedAudioCtx(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") void sharedAudioCtx.resume();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function formatMuteRemaining(ms: number): string {
  const hours = Math.ceil(ms / 3_600_000);
  if (hours < 24) return `${Math.max(1, hours)}h left`;
  const days = Math.ceil(hours / 24);
  if (days < 60) return `${days}d left`;
  return `${Math.ceil(days / 30)}mo left`;
}

function playChime(type: "send" | "receive", muted: boolean) {
  if (muted) return;
  try {
    const ctx = getSharedAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "send") {
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.15);
    } else {
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch {
    // ignore audio autoplay restriction
  }
}

type WallpaperStyle = "default" | "dots" | "grid" | "cosmic";
type PhotoFilter = "none" | "grayscale" | "sepia" | "vintage" | "neon";
type MediaTab = "all" | "image" | "video" | "audio" | "file";
type DisappearingTimer = SpaceRetention;

const QUICK_EMOJIS = ["🔥", "👍", "❤️", "🎉", "😂", "💯", "🚀", "👏"];
const DRAFT_TEMPLATES = [
  "👋 Hey there! How are you doing?",
  "📍 I'm on my way now!",
  "📞 Call me when you get a chance.",
  "📁 I've shared the files in this space.",
  "⏳ Give me 5 minutes to check.",
  "✅ Got it, thanks!",
];

// Quick chips under the search input — narrow results by content type
// (WhatsApp-style search filter). "all" keeps the plain text search.
type SearchFilterId = "all" | "photos" | "videos" | "links" | "docs";
const SEARCH_FILTERS: { id: SearchFilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "photos", label: "Photos" },
  { id: "videos", label: "Videos" },
  { id: "links", label: "Links" },
  { id: "docs", label: "Docs" },
];

function matchesSearchFilter(m: Message, filter: SearchFilterId): boolean {
  switch (filter) {
    case "photos":
      return m.kind === "image";
    case "videos":
      return m.kind === "video";
    case "links":
      return m.kind === "text" && /https?:\/\//.test(m.text ?? "");
    case "docs":
      return m.kind === "file" || m.kind === "p2p_file";
    default:
      return true;
  }
}

// Per-chat scroll memory: where the reader last was in each Space, so
// switching away and back lands on the same message instead of the bottom.
// Module scope so it survives panel remounts (lock gate, mobile↔desktop).
const scrollMemory = new Map<string, number>();

export function ChatPanel({
  space,
  messages,
  userId,
  displayName,
  onForward,
  onForwardMany,
  onOpenSidebar,
  mobileQuickBar,
  jumpMessageId,
}: {
  space: Space | null;
  messages: Message[];
  userId: string;
  displayName: string;
  onForward: (m: Message) => void;
  /** Bulk select → Forward: hands the whole selection to the dialog. */
  onForwardMany: (messages: Message[]) => void;
  onOpenSidebar: () => void;
  mobileQuickBar: boolean;
  /** Global-search jump target: reveal + flash this message id. */
  jumpMessageId?: string | null;
}) {
  const [text, setText] = useState("");
  const contacts = useContacts();
  // Device-local contact photos: the map powers every avatar on screen.
  const photos = useContactPhotos();
  // THEIR synced profile photo wins over the local one — every avatar on
  // screen re-renders the moment a photo arrives.
  const profilePhotos = useProfilePhotos();
  // THEIR synced About line, shown on the chat info screen — same store,
  // same re-render the moment a new line arrives.
  const profileAbouts = useProfileAbouts();
  // True for a linked 1:1 room — @everyone is a group-only concept.
  const isDirectRoom = !!space && contacts.some((c) => c.spaceCode === space.code);
  // Each time this chat opens, re-ask for the friend's synced photo — their
  // newest picture, even if they changed it while we were away.
  const openSpaceCode = space?.code ?? null;
  useEffect(() => {
    if (!openSpaceCode) return;
    const friend = contacts.find((c) => c.spaceCode === openSpaceCode);
    if (friend) {
      void fetchProfilePhotos([friend.id], { fresh: true });
      void fetchProfileAbouts([friend.id], { fresh: true });
    }
  }, [openSpaceCode, contacts]);
  // WhatsApp-style title: OUR saved nickname for this chat's person — each
  // side shows its own name for the other; legacy "Chat with X" rooms
  // display as a bare "X".
  const chatTitle = space ? chatTitleFor(space, contacts) : "";
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [searchFilter, setSearchFilter] = useState<SearchFilterId>("all");
  // "Search by date" (WhatsApp-style): a picked calendar day narrows the
  // in-chat search to messages sent that day — with or without a query.
  const [searchDay, setSearchDay] = useState<number | null>(null);
  const [showDayPicker, setShowDayPicker] = useState(false);
  // @mention picker: null = closed, otherwise the text typed after "@".
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  // Quick replies: the "/shortcut" popup in the composer + its manager.
  const [qrQuery, setQrQuery] = useState<string | null>(null);
  const [qrIndex, setQrIndex] = useState(0);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  // "Send later" popover: datetime-local value while open.
  const [showScheduleMenu, setShowScheduleMenu] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  // "Send later" repeat: "once" = a single message, anything else = a series
  // that re-arms itself after every send (see scheduled.ts).
  const [scheduleRepeat, setScheduleRepeat] = useState<"once" | RepeatId>("once");
  // "While you were away" strip: what was missed, captured once per chat
  // open (see the capture effect below) until dismissed with ✕.
  const [awaySummary, setAwaySummary] = useState<AwaySummary | null>(null);
  const awayCapturedRef = useRef<string | null>(null);

  // Bulk select (⋯ → Select on a bubble): a sticky action bar then offers
  // Forward / Delete for the whole selection. Mode is simply "something is
  // selected", so an empty selection always exits the mode.
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectMode = selectedIds.size > 0;
  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedIds.has(m.id)),
    [messages, selectedIds],
  );
  const [showBulkDeleteMenu, setShowBulkDeleteMenu] = useState(false);

  // Global-search / reply-quote jump: reveal + flash the message a result
  // points at. Retries across message loads (the target space may still be
  // hydrating), pages older history when the target predates the loaded
  // window, drops any in-chat search filter that could hide it, and
  // self-clears after 8s when the message never appears (e.g. pruned).
  const jumpLoadRef = useRef(false);
  const jumpPagesRef = useRef({ id: "", pages: 0 });
  useEffect(() => {
    if (!jumpMessageId) {
      jumpPagesRef.current = { id: "", pages: 0 };
      return;
    }
    setSearchQuery("");
    setSearchFilter("all");
    // A picked day could hide the jump target — drop it too.
    setSearchDay(null);
    setShowDayPicker(false);
    if (jumpPagesRef.current.id !== jumpMessageId) {
      jumpPagesRef.current = { id: jumpMessageId, pages: 0 };
    }
    const safety = window.setTimeout(() => requestMessageJump(null), 8000);
    const el = document.querySelector(`[data-message-id="${CSS.escape(jumpMessageId)}"]`);
    if (el) {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.setAttribute("data-flash", "true");
      window.setTimeout(() => el.removeAttribute("data-flash"), 2600);
      requestMessageJump(null);
      window.clearTimeout(safety);
    } else if (space?.id && !jumpLoadRef.current) {
      // Old reply quotes can point far back: fetch one older page — this
      // effect re-runs when `messages` arrives — bounded so a deleted
      // target can never scan the whole history.
      if (jumpPagesRef.current.pages >= 10) {
        requestMessageJump(null);
        window.clearTimeout(safety);
      } else {
        jumpPagesRef.current.pages += 1;
        jumpLoadRef.current = true;
        void loadOlderMessages(space.id)
          .then((loaded) => {
            if (loaded <= 0) requestMessageJump(null); // nowhere older to look
          })
          .finally(() => {
            jumpLoadRef.current = false;
          });
      }
    }
    return () => window.clearTimeout(safety);
  }, [jumpMessageId, messages, space?.id]);
  const [showMobileActions, setShowMobileActions] = useState(false);
  // Desktop keeps the header to ONE row (like mobile): the space tools live
  // in a dropdown under the ⋯ button — the same grid mobile expands inline.
  // The refs drive its outside-press / Escape close.
  const spaceActionsRef = useRef<HTMLDivElement>(null);
  const spaceMoreRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!showMobileActions) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (spaceActionsRef.current?.contains(target)) return;
      if (spaceMoreRef.current?.contains(target)) return;
      setShowMobileActions(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowMobileActions(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showMobileActions]);
  const [showMobileAttachments, setShowMobileAttachments] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  // True while `lightbox` shows view-once media: no download button, no
  // filters — that single viewing IS the feature.
  const [lightboxViewOnce, setLightboxViewOnce] = useState(false);
  // The lightbox also plays view-once videos (normal videos stay inline).
  const [lightboxIsVideo, setLightboxIsVideo] = useState(false);
  // Set when the opened media's URL fails to load (expired Storage object,
  // offline): the lightbox used to show a silent black box with no hint.
  const [lightboxFailed, setLightboxFailed] = useState(false);
  // Photo zoom in the lightbox: 1 = fit, double-tap/pinch go up to 5, and a
  // drag pans while zoomed. Videos never zoom (no handlers on that branch).
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [lightboxPan, setLightboxPan] = useState({ x: 0, y: 0 });
  // While zoomed the filter/Edit/Download row steps aside so it can't block
  // the picture; a single tap brings it back (the X never hides).
  const [lightboxShowControls, setLightboxShowControls] = useState(true);
  // True between pointerdown and the last pointerup: the transform stops
  // animating so a pan/pinch tracks the finger instead of lagging behind.
  const [lightboxGesturing, setLightboxGesturing] = useState(false);
  const lightboxZoomRef = useRef<HTMLDivElement>(null);
  // Live gesture bookkeeping (ref, not state: it changes many times per
  // second and only the derived scale/pan need a render).
  const zoomGestureRef = useRef({
    pointers: new Map<number, { x: number; y: number }>(),
    panStart: null as { x: number; y: number; panX: number; panY: number } | null,
    pinchStart: null as {
      dist: number;
      midX: number;
      midY: number;
      scale: number;
      panX: number;
      panY: number;
    } | null,
    tapStart: null as { x: number; y: number; at: number } | null,
  });
  const lastTapRef = useRef(0);
  const [activePhotoFilter, setActivePhotoFilter] = useState<PhotoFilter>("none");
  // Arms the NEXT photo/video send as view-once (cleared once it goes out).
  const [viewOnce, setViewOnce] = useState(false);
  // Gap G: photo quality choice (device pref; setter name avoids the
  // clash with heymama's setPhotoHd util).
  const [photoHd, setPhotoHdState] = useState(() => isPhotoHd());
  // One consume at a time, so a double tap can't race two open attempts.
  const [openingViewOnce, setOpeningViewOnce] = useState(false);
  // Every open/close starts from fit: a zoomed previous photo must not
  // carry its scale or pan into the next one.
  const resetLightboxZoom = () => {
    setLightboxZoom(1);
    setLightboxPan({ x: 0, y: 0 });
    setLightboxShowControls(true);
    setLightboxGesturing(false);
    const g = zoomGestureRef.current;
    g.pointers.clear();
    g.panStart = null;
    g.pinchStart = null;
    g.tapStart = null;
    lastTapRef.current = 0;
  };
  const openLightbox = (url: string, isViewOnce = false, isVideo = false) => {
    setLightbox(url);
    setLightboxViewOnce(isViewOnce);
    setLightboxIsVideo(isVideo);
    // Every opening starts clean — a previous dead URL must not paint this
    // one as failed before it has even tried to load.
    setLightboxFailed(false);
    resetLightboxZoom();
  };
  const closeLightbox = () => {
    setLightbox(null);
    setLightboxViewOnce(false);
    setLightboxIsVideo(false);
    setLightboxFailed(false);
    setActivePhotoFilter("none");
    // Inlined (not a helper call): exhaustive-deps can only prove this
    // function stable for the Escape effect when it captures nothing but
    // setters and refs — a nested component-scope call breaks that proof.
    setLightboxZoom(1);
    setLightboxPan({ x: 0, y: 0 });
    setLightboxShowControls(true);
    setLightboxGesturing(false);
    const g = zoomGestureRef.current;
    g.pointers.clear();
    g.panStart = null;
    g.pinchStart = null;
    g.tapStart = null;
    lastTapRef.current = 0;
  };

  const ZOOM_MIN = 1;
  const ZOOM_MAX = 5;

  /** Keep the photo from being dragged completely off screen. */
  const clampZoomPan = (x: number, y: number, scale: number) => {
    const img = lightboxZoomRef.current?.querySelector("img");
    // offsetWidth/Height are the UNSCALED layout size — the overflow at
    // `scale` is exactly base × (scale − 1) / 2 on every side.
    const maxX = Math.max(0, ((img?.offsetWidth ?? 0) * (scale - 1)) / 2);
    const maxY = Math.max(0, ((img?.offsetHeight ?? 0) * (scale - 1)) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const toggleLightboxZoom = () => {
    if (lightboxZoom > 1) {
      setLightboxZoom(1);
      setLightboxPan({ x: 0, y: 0 });
      setLightboxShowControls(true);
    } else {
      setLightboxZoom(2);
      setLightboxPan({ x: 0, y: 0 });
      setLightboxShowControls(false);
    }
  };

  const onZoomPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = zoomGestureRef.current;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety — without it moves still bubble to us */
    }
    setLightboxGesturing(true);
    if (g.pointers.size === 1) {
      g.panStart = { x: e.clientX, y: e.clientY, panX: lightboxPan.x, panY: lightboxPan.y };
      g.tapStart = { x: e.clientX, y: e.clientY, at: Date.now() };
    } else if (g.pointers.size >= 2) {
      // Second finger down: switch from pan/tap to pinch.
      const pts = [...g.pointers.values()];
      const a = pts[0];
      const b = pts[1];
      if (a && b) {
        g.pinchStart = {
          dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
          scale: lightboxZoom,
          panX: lightboxPan.x,
          panY: lightboxPan.y,
        };
      }
      g.panStart = null;
      g.tapStart = null;
      setLightboxShowControls(false);
    }
  };

  const onZoomPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = zoomGestureRef.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...g.pointers.values()];

    const pinch = g.pinchStart;
    if (pinch && pts.length >= 2) {
      const a = pts[0];
      const b = pts[1];
      if (!a || !b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (pinch.scale * dist) / pinch.dist));
      setLightboxZoom(next);
      setLightboxPan(
        clampZoomPan(pinch.panX + (midX - pinch.midX), pinch.panY + (midY - pinch.midY), next),
      );
      return;
    }

    const pan = g.panStart;
    if (pan && lightboxZoom > 1 && pts.length === 1) {
      setLightboxShowControls(false);
      setLightboxPan(
        clampZoomPan(pan.panX + (e.clientX - pan.x), pan.panY + (e.clientY - pan.y), lightboxZoom),
      );
    }
  };

  const onZoomPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = zoomGestureRef.current;
    const tap = g.tapStart;
    g.pointers.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (g.pointers.size > 0) {
      // One finger left after a pinch: re-seed panning from its position.
      if (g.pinchStart) {
        const remaining = [...g.pointers.values()][0];
        g.pinchStart = null;
        g.tapStart = null;
        g.panStart = remaining
          ? { x: remaining.x, y: remaining.y, panX: lightboxPan.x, panY: lightboxPan.y }
          : null;
      }
      return;
    }
    setLightboxGesturing(false);
    g.panStart = null;
    g.pinchStart = null;
    g.tapStart = null;
    // A quick, still tap: double-tap toggles zoom (touch AND mouse — one
    // code path, so a dblclick can never fire the toggle a second time).
    if (!tap) return;
    const moved = Math.hypot(e.clientX - tap.x, e.clientY - tap.y);
    if (moved > 12 || Date.now() - tap.at > 350) return;
    if (lightboxZoom > 1) {
      // Single tap while zoomed: bring the buttons back (or zoom out below).
      setLightboxShowControls(true);
    }
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      lastTapRef.current = 0;
      toggleLightboxZoom();
    } else {
      lastTapRef.current = now;
    }
  };
  // Single-flight text send: the ref trips synchronously (a second Enter in
  // the SAME tick must be rejected before React re-renders) and the state
  // drives the spinner on the send button.
  const sendBusyRef = useRef(false);
  const [sending, setSending] = useState(false);
  // Gap #13: slow mode — when MY next send unlocks in the open room (a
  // per-space epoch, seeded after each accepted send and on SLOW_MODE
  // rejects). nowTick exists only to re-render while a countdown runs.
  const [slowUntil, setSlowUntil] = useState<{ spaceId: string; until: number } | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // Gap D: ONE self-rescheduling timer per countdown — the old version tore
  // the interval down and rebuilt it on every tick (and on every space
  // object refresh). It stops by itself when the window closes, after one
  // last tick that clears the countdown UI.
  useEffect(() => {
    if (!slowUntil || slowUntil.spaceId !== space?.id) return;
    let id = 0;
    const schedule = () => {
      id = window.setTimeout(() => {
        setNowTick(Date.now());
        if (slowUntil.until > Date.now()) schedule();
      }, 400);
    };
    if (slowUntil.until > Date.now()) schedule();
    return () => window.clearTimeout(id);
  }, [slowUntil, space?.id]);
  // While a batch of attachments uploads: which file is going out now, and
  // (once bytes start moving) how much of THAT file has gone up.
  const [attachProgress, setAttachProgress] = useState<{
    current: number;
    total: number;
    label: string;
    loaded?: number;
    size?: number;
  } | null>(null);
  // Re-entry guard for handleFiles — a second pick mid-upload would
  // interleave the two batches.
  const filesBusyRef = useRef(false);
  const [recording, setRecording] = useState(false);
  // Voice typing: the mic button that writes your speech into the composer.
  const [dictating, setDictating] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [editing, setEditing] = useState<Message | null>(null);
  // Inline reply-quote target: shown as a preview chip above the composer
  // instead of raw `> Replying to...` text inside the input.
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [pinnedMessage, setPinnedMessage] = useState<Message | null>(null);
  const [mutedSound, setMutedSound] = useState(false);
  const [soundEffectsEnabled, setSoundEffectsEnabled] = useState(true);
  const [typingIndicatorsEnabled, setTypingIndicatorsEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    () => localStorage.getItem("heymamaey.notifications") === "true",
  );
  // Chat mute (8h / 1w / 1y / until turned off) — read straight from the
  // store so menu, bell state, chime and notifications never drift apart.
  const {
    mutedUntil,
    spaces: allSpaces,
    readTimestamps,
    archivedCodes,
    blockedUsers,
    hiddenMessageIds,
    clearedChats,
  } = useChatState();
  const [showMuteMenu, setShowMuteMenu] = useState(false);
  // Mention-only rooms (gap #10): codes held back for everything but an
  // @mention — drives the checkmark in the bell menu.
  const mentionOnlyCodes = useMentionOnly();
  // Per-chat notification tone: the 🔊 menu next to mute.
  const [showToneMenu, setShowToneMenu] = useState(false);
  const chatTones = useChatTones();
  const spaceTone: ChatTone = space ? (chatTones[space.code] ?? "default") : "default";
  // Per-chat bubble color: the 🎨 menu next to the tone picker.
  const [showColorMenu, setShowColorMenu] = useState(false);
  const chatColors = useChatColors();
  const spaceColorId: ChatColorId = space ? (chatColors[space.code] ?? "default") : "default";
  const spaceAccent = resolveChatColor(spaceColorId);
  const muteUntilMs = space ? mutedUntil[space.code] : undefined;
  const spaceMuted = typeof muteUntilMs === "number" && muteUntilMs > Date.now();
  const muteRemainingLabel =
    typeof muteUntilMs !== "number" || !spaceMuted
      ? null
      : muteUntilMs === MUTE_FOREVER
        ? "Until you turn it off"
        : formatMuteRemaining(muteUntilMs - Date.now());
  const [globalWallpaper, setGlobalWallpaper] = useState<WallpaperStyle>(() => {
    return (localStorage.getItem("heymamaey.wallpaper") as WallpaperStyle) || "default";
  });
  // Per-chat theme: space code → style (WhatsApp-style: the wallpaper
  // belongs to the conversation). The derived `wallpaper` below prefers the
  // chat's own theme, so switching chats repaints with no extra plumbing.
  const [chatWallpapers, setChatWallpapers] = useState<Record<string, WallpaperStyle>>(() => {
    try {
      const raw = localStorage.getItem("heymamaey.chatWallpapers.v1");
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const out: Record<string, WallpaperStyle> = {};
      for (const [code, style] of Object.entries(parsed as Record<string, unknown>)) {
        if (style === "default" || style === "dots" || style === "grid" || style === "cosmic") {
          out[code] = style;
        }
      }
      return out;
    } catch {
      return {};
    }
  });
  const wallpaper: WallpaperStyle =
    (space ? chatWallpapers[space.code] : undefined) ?? globalWallpaper;
  // Per-chat custom picture (JPEG dataURL, downscaled on pick). It overrides
  // the style above for this conversation only.
  const [customWallpapers, setCustomWallpapers] = useState<Record<string, string>>(() => {
    try {
      const raw = localStorage.getItem("heymamaey.customWallpapers.v1");
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const out: Record<string, string> = {};
      for (const [code, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof value === "string" && value.startsWith("data:image/")) out[code] = value;
      }
      return out;
    } catch {
      return {};
    }
  });
  const customWallpaper = space ? customWallpapers[space.code] : undefined;
  // Auto-destruct policy lives on the Space row (spaces.retention) so every
  // member's device enforces the same window — derived, never a local copy.
  const disappearingTimer: DisappearingTimer = space?.retention ?? "off";
  const [showDisappearingMenu, setShowDisappearingMenu] = useState(false);
  const [showWallpaperMenu, setShowWallpaperMenu] = useState(false);
  const [showSnippetsMenu, setShowSnippetsMenu] = useState(false);
  const [showGifsMenu, setShowGifsMenu] = useState(false);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [showChatInfo, setShowChatInfo] = useState(false);
  const [activeMediaTab, setActiveMediaTab] = useState<MediaTab>("all");

  // Thread Drawer State
  const [activeThreadMessage, setActiveThreadMessage] = useState<Message | null>(null);
  const [threadText, setThreadText] = useState("");

  // Soundboard FX State
  const [showSoundboard, setShowSoundboard] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showGamesPanel, setShowGamesPanel] = useState(false);

  // Storage Manager State
  const [showStorageManager, setShowStorageManager] = useState(false);
  const [storageCategory, setStorageCategory] = useState<
    "all" | "image" | "video" | "audio" | "file"
  >("all");
  const [storageSearch, setStorageSearch] = useState("");

  // Space PIN Lock state
  const [spacePin, setSpacePin] = useState<string>(() => {
    return space?.id ? localStorage.getItem(`heymamaey.pin.${space.id}`) || "" : "";
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    return space?.id ? Boolean(localStorage.getItem(`heymamaey.pin.${space.id}`)) : false;
  });
  const [pinInput, setPinInput] = useState("");
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [newPinInput, setNewPinInput] = useState("");
  // Chat Lock: which chats are hidden + which were authenticated this
  // session (memory only — a reload locks everything again).
  const [showChatLockSetup, setShowChatLockSetup] = useState(false);
  const chatLockState = useChatLock();
  const spaceChatLocked = space ? chatLockState.lockedCodes.includes(space.code) : false;
  const [roomPasswordInput, setRoomPasswordInput] = useState("");
  // Owner's "add/change room password" box uses its own input so it never
  // clobbers the "enter password to unlock" field (they shared state before).
  const [roomPasswordSettingInput, setRoomPasswordSettingInput] = useState("");
  const [showRoomPasswordBox, setShowRoomPasswordBox] = useState(false);
  const [showAccessBox, setShowAccessBox] = useState(false);
  const [bans, setBans] = useState<{ userId: string; bannedAt: number }[]>([]);
  const [bansLoading, setBansLoading] = useState(false);
  const [joinRequests, setJoinRequests] = useState<JoinRequestRow[]>([]);
  const isOwner = space?.ownerId === userId;
  const ownerCode = isOwner && space ? space.code : null;
  // Owner: keep pending join requests live for the header badge and the
  // Room access box (faster tick while the box is open). All hooks must sit
  // above the `if (!space)` return below.
  useEffect(() => {
    if (!ownerCode || !userId) return;
    let cancelled = false;
    const load = async () => {
      // Hidden tab: skip the request poll — one catch-up run fires on return.
      if (document.hidden) return;
      const rows = await listJoinRequests(ownerCode, userId);
      if (!cancelled) setJoinRequests(rows);
    };
    void load();
    const timer = window.setInterval(() => void load(), showAccessBox ? 4000 : 8000);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ownerCode, userId, showAccessBox]);
  const readOnlyForMe = Boolean(space?.isReadonly && !isOwner);
  // Gap #13: seconds left before I may send again (the owner never waits).
  const slowRemaining =
    !isOwner && space && slowUntil && slowUntil.spaceId === space.id && slowUntil.until > Date.now()
      ? Math.ceil((slowUntil.until - Date.now()) / 1000)
      : 0;
  const slowModeSeconds = space?.slowModeSeconds ?? 0;
  const slowModeLabel =
    slowModeSeconds >= 60 ? `${Math.round(slowModeSeconds / 60)}m` : `${slowModeSeconds}s`;
  // Owner picker values (0 = off). Seconds, not minutes, for the short end.
  const slowModeOptions = [0, 5, 10, 30, 60];
  const lockedCount = messages.filter((m) => m.locked).length;
  // True when the last sync failed: shows a retry banner instead of letting a
  // network failure masquerade as an empty chat.
  const syncError = useSyncError();

  const [starredIds, setStarredIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem("heymamaey.starred");
      return saved ? new Set(JSON.parse(saved)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [showStarredModal, setShowStarredModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  // Message Info (read receipts) — the message whose "Read by" list is open.
  const [infoMessage, setInfoMessage] = useState<Message | null>(null);
  // Poll "View votes" — the poll whose voter list is open.
  const [pollVotesFor, setPollVotesFor] = useState<Message | null>(null);
  const [showDeleteSpaceModal, setShowDeleteSpaceModal] = useState(false);
  const [deleteSpaceMode, setDeleteSpaceMode] = useState<"me" | "everyone">("me");
  const [deletingSpace, setDeletingSpace] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  // Clear the pending "Copied!" reset if the panel unmounts mid-timer.
  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);
  const [callMode, setCallMode] = useState<"voice" | "video" | null>(null);
  const [activeMembers, setActiveMembers] = useState<Array<{ userId: string; name: string }>>([]);
  // Presence is authoritative for "am I alone?" — only trust it after the
  // channel reports SUBSCRIBED so a busy room never flashes the solo tip.
  const [membersReady, setMembersReady] = useState(false);
  // Solo tip ("You're alone here"): per-space dismissals, stored by CODE so
  // they survive reloads, re-joins and id churn.
  const [soloTipDismissed, setSoloTipDismissed] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("heymamaey.soloTipHidden") || "[]");
      return Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
    } catch {
      return [];
    }
  });
  // Typing state keyed by userId (names can collide, e.g. two "Anonymous").
  const [typingUsers, setTypingUsers] = useState<Map<string, string>>(new Map());
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  // Arrivals seen while scrolled up → "N new messages" pill (cleared on
  // scroll-to-bottom / space switch).
  const [newCount, setNewCount] = useState(0);

  // Poll creation modal state
  const [showPollModal, setShowPollModal] = useState(false);
  const [showDoodle, setShowDoodle] = useState(false);
  const [showDrawTogether, setShowDrawTogether] = useState(false);
  /** Video id of the watch-together card whose shared player is open. */
  const [watchVideoId, setWatchVideoId] = useState<string | null>(null);
  /** The draw-and-guess card whose game modal is open. */
  const [drawGuessCard, setDrawGuessCard] = useState<Message | null>(null);
  const [showShareContact, setShowShareContact] = useState(false);
  // "Share live location": duration picker shown above the composer.
  const [showLivePicker, setShowLivePicker] = useState(false);
  // Live shares this device is responsible for updating (see liveLocation.ts).
  const liveShares = useLiveShares();
  useEffect(() => {
    setShowLivePicker(false);
  }, [space?.id]);
  // "Edit photo": object URL of the picture to annotate (picked from the
  // attach menu, or fetched out of the open lightbox).
  const [annotateSrc, setAnnotateSrc] = useState<string | null>(null);
  const editPhotoInputRef = useRef<HTMLInputElement>(null);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollMultiple, setPollMultiple] = useState(false);
  const [pollAnonymous, setPollAnonymous] = useState(false);
  // Quiz mode: one right answer, revealed once the viewer has voted (or the
  // poll closes). `pollCorrect` is the RAW pollOptions index — it is mapped
  // to the sent option's rank at creation, since empty rows never ship.
  const [pollQuiz, setPollQuiz] = useState(false);
  const [pollCorrect, setPollCorrect] = useState<number | null>(null);
  // Event mode: the poll modal doubles as an event creator (title, date,
  // time, place → a flagged poll with fixed RSVP options). The fields are
  // reset every time the event form opens so nothing leaks between drafts.
  const [eventMode, setEventMode] = useState(false);
  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("");
  const [eventPlace, setEventPlace] = useState("");

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  // Scroll-up pagination: guard against re-entry and remember the list height
  // so prepending older messages keeps the viewport visually anchored.
  const loadingOlderRef = useRef(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [prependComp, setPrependComp] = useState<number | null>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // Drag & drop overlay state: depth-counted so crossing a child element
  // doesn't flicker the highlight off.
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);
  const nearBottomRef = useRef(true);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const dictationRef = useRef<DictationSession | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const p2pFileInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const wallpaperFileRef = useRef<HTMLInputElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingExpiryRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const presenceChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  // True while the presence channel is subscribed — guards re-track calls.
  const presenceSubscribedRef = useRef(false);
  // Latest display name for the subscribe-time track() (avoids re-joining the
  // channel every time the name changes).
  const presenceNameRef = useRef(displayName);
  presenceNameRef.current = displayName;
  // Throttle for typing-start broadcasts (one per second max).
  const typingStartSentRef = useRef(0);
  const knownMessageIdsRef = useRef(new Set(messages.map((message) => message.id)));
  // Newest timestamp already recorded. Scroll-up pagination PREPENDS older rows
  // (and jump-to-message does the same through a separate call site), so id
  // tracking alone was never enough: every history page introduced ids the set
  // had not seen and was therefore treated as a live arrival — firing the
  // receive chime and the screen-reader announcement for hours-old messages.
  const latestKnownAtRef = useRef(
    messages.reduce((max, message) => Math.max(max, message.createdAt), 0),
  );
  const notificationSpaceIdRef = useRef(space?.id);

  useEffect(() => {
    const syncPreferences = () => {
      setSoundEffectsEnabled(localStorage.getItem("heymamaey.sounds") !== "false");
      const typingEnabled = localStorage.getItem("heymamaey.typing") !== "false";
      setTypingIndicatorsEnabled(typingEnabled);
      setNotificationsEnabled(localStorage.getItem("heymamaey.notifications") === "true");
      if (!typingEnabled) {
        if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
        void presenceChannelRef.current?.send({
          type: "broadcast",
          event: "typing-stop",
          payload: { name: displayName.trim() || "Anonymous", userId },
        });
      }
    };
    syncPreferences();
    window.addEventListener("heymamaey:preferences-updated", syncPreferences);
    return () => window.removeEventListener("heymamaey:preferences-updated", syncPreferences);
  }, [displayName, userId]);

  useEffect(() => {
    if (space?.id) {
      const savedPin = localStorage.getItem(`heymamaey.pin.${space.id}`) || "";
      setSpacePin(savedPin);
      setIsLocked(Boolean(savedPin));
      setPinInput("");
    }
  }, [space?.id]);

  // "While you were away": snapshot what was missed BEFORE the read
  // timestamp moves. This effect is declared before the markRead effect on
  // purpose — effects run in declaration order, so on the chat-open commit
  // it still reads the OLD timestamp (markSpaceAsRead lands after it).
  useEffect(() => {
    if (!space) {
      awayCapturedRef.current = null;
      setAwaySummary(null);
      return;
    }
    if (awayCapturedRef.current === space.id) return;
    const lastRead = readTimestamps[space.id] ?? 0;
    if (lastRead <= 0) {
      // First visit ever: there is no "away" to compare against.
      awayCapturedRef.current = space.id;
      setAwaySummary(null);
      return;
    }
    // Messages for every space are already in memory (the chat-list badges
    // count from the same store), so an empty list here means "keep waiting"
    // for a chat that genuinely has nothing loaded yet.
    if (messages.length === 0) return;
    awayCapturedRef.current = space.id;
    setAwaySummary(buildAwaySummary(messages, userId, lastRead));
  }, [space, messages, userId, readTimestamps]);

  useEffect(() => {
    if (!space || !userId) return;
    let cancelled = false;
    const markRead = async () => {
      // Read-receipt privacy: with the toggle OFF this device never stamps
      // read_by server-side, so other people's Message Info shows only
      // "Sent" for you. The local badge clears either way — it is
      // device-local state, not a receipt.
      const sendReceipts = localStorage.getItem("heymamaey.readReceipts") !== "false";
      if (sendReceipts) {
        const ok = await markSpaceMessagesRead(space.code, userId);
        if (ok && !cancelled) markSpaceAsRead(space.id);
        return;
      }
      if (!cancelled) markSpaceAsRead(space.id);
    };
    // Only stamp read while the chat is actually on screen — but the
    // visibility listener must register in EITHER state. Returning early
    // when the tab is hidden used to drop it: a message arriving in the
    // background re-ran this effect, cleaned up the old listener and
    // registered nothing, so coming back never cleared the badge (the chat
    // stayed "unread" until yet another message arrived).
    if (!document.hidden) void markRead();
    const onVisibilityChange = () => {
      if (!document.hidden) void markRead();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [space, userId, messages.length]);

  useEffect(() => {
    if (notificationSpaceIdRef.current !== space?.id) {
      notificationSpaceIdRef.current = space?.id;
      knownMessageIdsRef.current = new Set(messages.map((message) => message.id));
      latestKnownAtRef.current = messages.reduce(
        (max, message) => Math.max(max, message.createdAt),
        0,
      );
      return;
    }
    const newlyReceived = messages.filter(
      (message) =>
        !knownMessageIdsRef.current.has(message.id) &&
        // Strictly newer than anything already recorded — a row older than the
        // newest known message is a page of history being scrolled into view,
        // never something that just arrived.
        message.createdAt > latestKnownAtRef.current &&
        message.authorId !== userId &&
        !message.text?.startsWith(POLL_VOTE_PREFIX) &&
        !message.text?.startsWith(REPORT_PREFIX) &&
        !isUserBlocked(message.authorId) &&
        !isGameControl(message.text) &&
        !isDrawGuessControl(message.text),
    );
    // Record every id (history included) so a later live arrival cannot
    // re-announce rows that were already on screen.
    messages.forEach((message) => {
      knownMessageIdsRef.current.add(message.id);
      if (message.createdAt > latestKnownAtRef.current) {
        latestKnownAtRef.current = message.createdAt;
      }
    });
    if (knownMessageIdsRef.current.size > 1000) {
      knownMessageIdsRef.current = new Set(messages.map((message) => message.id));
    }
    const last = newlyReceived.at(-1);
    if (last) {
      // A muted chat stays silent: no chime, no desktop notification.
      const lastSpace =
        last.spaceId === space?.id ? space : allSpaces.find((s) => s.id === last.spaceId);
      const lastMuted = lastSpace ? isChatMuted(mutedUntil, lastSpace.code) : false;
      // Archived chat: hidden means hidden — no chime, no desktop
      // notification for a room the user filed away (gap E).
      const lastArchived = lastSpace ? archivedCodes.includes(lastSpace.code) : false;
      // Mention-only room: everything except a message that pings ME
      // (@YourName / @everyone) is held back — same spots as mute.
      const lastMentionOnly = lastSpace ? isMentionOnly(lastSpace.code) : false;
      const pingsMe = lastMentionOnly ? messagePingsMe(last.text, displayName) : false;
      const heldBack = lastMentionOnly && !pingsMe;
      // Quiet hours: the nightly window silences this device entirely.
      const quiet = isQuietNow();
      const silenced =
        mutedSound || !soundEffectsEnabled || lastMuted || lastArchived || quiet || heldBack;
      // A chat with a custom tone plays it; everything else keeps the
      // classic receive chime. Muted chats stay silent either way.
      const customTone = lastSpace ? getChatTone(lastSpace.code) : "default";
      if (customTone !== "default") playChatTone(customTone, silenced);
      else playChime("receive", silenced);
      // Screen readers hear the message through the polite live region —
      // independent of sound, visibility and notification permission.
      // Encrypted content is never spoken, same rule as the toast.
      const spoken =
        last.locked || last.text?.startsWith("__enc1__")
          ? "an encrypted message"
          : (drawGuessPreviewLabel(last.text) ??
            watchPreviewLabel(last.text) ??
            gamePreviewLabel(last.text) ??
            last.text ??
            (last.fileName ? "shared media" : "a message"));
      const spokenWhere =
        last.spaceId === space?.id
          ? ""
          : ` in ${lastSpace ? chatTitleFor(lastSpace, contacts) : "another chat"}`;
      announce(`New message${spokenWhere} from ${last.authorName}: ${spoken}`);
      if (
        document.hidden &&
        notificationsEnabled &&
        !lastMuted &&
        !lastArchived &&
        !quiet &&
        !heldBack
      ) {
        // Name the chat the message actually landed in (it may not be the
        // one on screen), and never leak encrypted content in a preview.
        const lastTitle = lastSpace ? chatTitleFor(lastSpace, contacts) : chatTitle || "Space";
        const leaked =
          last.locked || last.text?.startsWith("__enc1__")
            ? ""
            : (drawGuessPreviewLabel(last.text) ??
              watchPreviewLabel(last.text) ??
              gamePreviewLabel(last.text) ??
              last.text ??
              "");
        const preview = leaked || last.fileName || "Shared media";
        showDesktopNotification({
          title: `New message in ${lastTitle}`,
          body: `${last.authorName}: ${preview}`,
          tag: `space-${last.spaceId}`,
          onClick: () => {
            setActiveSpace(last.spaceId);
            markSpaceAsRead(last.spaceId);
          },
        });
      }
    }
  }, [
    messages,
    userId,
    displayName,
    mutedSound,
    soundEffectsEnabled,
    notificationsEnabled,
    space,
    chatTitle,
    mutedUntil,
    archivedCodes,
    allSpaces,
    contacts,
  ]);

  /** Header bell: turn desktop notifications on (asks browser permission
   *  once, from the click) or back off. Same preference Settings uses. */
  const toggleDesktopNotifications = async () => {
    if (notificationsEnabled) {
      disableDesktopNotifications();
      setNotificationsEnabled(false);
      // Stop background delivery too (web push), same as Settings does.
      void disableWebPush();
      toast.success("Desktop notifications turned off");
      return;
    }
    const result = await enableDesktopNotifications();
    if (result === "on") {
      setNotificationsEnabled(true);
      // Best effort: also subscribe for push so alerts keep coming even
      // when the tab is closed. Local notifications work either way.
      void enablePushForUser(userId).catch(() => false);
      toast.success("Desktop notifications on", {
        description:
          "You'll get an alert when a message arrives while this tab is in the background.",
      });
    } else if (result === "denied") {
      toast.error("Notifications are blocked", {
        description:
          "Allow notifications from the lock icon in your browser's address bar, then try again.",
      });
    } else {
      toast.error("This browser doesn't support desktop notifications.");
    }
  };

  const unlockSpace = () => {
    if (pinInput === spacePin) {
      setIsLocked(false);
      setPinInput("");
      toast.success("Space unlocked!");
    } else {
      toast.error("Incorrect PIN");
    }
  };

  const savePin = () => {
    if (newPinInput.length !== 4 || !/^\d+$/.test(newPinInput)) {
      toast.error("PIN must be 4 numbers");
      return;
    }
    if (space?.id) {
      try {
        localStorage.setItem(`heymamaey.pin.${space.id}`, newPinInput);
      } catch {
        toast.error("Couldn't save the PIN — device storage is unavailable");
        return;
      }
      setSpacePin(newPinInput);
      setIsLocked(false);
      setShowPinSetup(false);
      setNewPinInput("");
      toast.success("PIN protection enabled for this Space");
    }
  };

  const removePin = () => {
    if (space?.id) {
      localStorage.removeItem(`heymamaey.pin.${space.id}`);
      setSpacePin("");
      setIsLocked(false);
      setShowPinSetup(false);
      toast.info("PIN lock removed");
    }
  };

  const saveChatWallpapers = (next: Record<string, WallpaperStyle>) => {
    setChatWallpapers(next);
    try {
      localStorage.setItem("heymamaey.chatWallpapers.v1", JSON.stringify(next));
    } catch {
      /* storage full/denied — cosmetic, best-effort */
    }
  };

  /** Theme THIS chat (the wallpaper belongs to the conversation). */
  const changeWallpaper = (w: WallpaperStyle) => {
    if (!space) return;
    saveChatWallpapers({ ...chatWallpapers, [space.code]: w });
    setShowWallpaperMenu(false);
    toast.success(`Chat wallpaper set to ${w}`);
  };

  /** Drop this chat's theme → it follows the shared default again. */
  const clearChatWallpaper = () => {
    if (!space) return;
    const next = { ...chatWallpapers };
    delete next[space.code];
    saveChatWallpapers(next);
    setShowWallpaperMenu(false);
    toast.success("Chat wallpaper back to default");
  };

  /** Promote this chat's look to the default every unthemed chat follows. */
  const makeWallpaperGlobal = () => {
    if (!space) return;
    setGlobalWallpaper(wallpaper);
    try {
      localStorage.setItem("heymamaey.wallpaper", wallpaper);
    } catch {
      /* storage blocked — the in-session default still applies */
    }
    const next = { ...chatWallpapers };
    delete next[space.code];
    saveChatWallpapers(next);
    setShowWallpaperMenu(false);
    toast.success("Default wallpaper updated for all chats");
  };

  const saveCustomWallpapers = (next: Record<string, string>) => {
    setCustomWallpapers(next);
    try {
      localStorage.setItem("heymamaey.customWallpapers.v1", JSON.stringify(next));
    } catch {
      toast.error("Couldn't save the wallpaper — device storage is full.");
    }
  };

  /** Pick a picture for THIS chat (downscaled to JPEG so it fits storage). */
  const handleWallpaperPick = async (file: File | undefined) => {
    if (!file || !space) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Pick an image file (JPG, PNG, …)");
      return;
    }
    try {
      const dataUrl = await resizeImageForWallpaper(file);
      saveCustomWallpapers({ ...customWallpapers, [space.code]: dataUrl });
      setShowWallpaperMenu(false);
      toast.success("Custom wallpaper set for this chat");
    } catch {
      toast.error("Couldn't read that image.");
    }
  };

  const removeCustomWallpaper = () => {
    if (!space) return;
    const next = { ...customWallpapers };
    delete next[space.code];
    saveCustomWallpapers(next);
    setShowWallpaperMenu(false);
    toast.success("Custom wallpaper removed");
  };

  const changeDisappearingTimer = async (timer: DisappearingTimer) => {
    if (!space) return;
    setShowDisappearingMenu(false);
    const ok = await setSpaceRetention(space.id, timer);
    if (ok) {
      toast.success(`Auto-destruct set to ${timer === "off" ? "off (default 7d)" : timer}`);
    } else {
      toast.error("Couldn't update auto-destruct — check the connection and try again");
    }
  };

  // Chat Lock toggle. Locked-but-open (this session) → re-hide immediately
  // (the gate takes over the panel). Not locked → lock right away, or run
  // PIN setup first when no credential exists yet. Locking hides the chat
  // from every list and requires a passcode at the gate from then on.
  const handleChatLockToggle = () => {
    if (!space) return;
    if (spaceChatLocked) {
      relockChat(space.code);
      toast.success("Chat locked", {
        description: "Hidden until you enter your passcode again.",
      });
      return;
    }
    if (!hasChatLockCredential()) {
      setShowChatLockSetup(true);
      return;
    }
    lockChat(space.code);
    toast.success("Chat locked", {
      description: "Hidden from your list — enter your passcode to open it.",
    });
  };

  const exportChatHistory = () => {
    // Same messages the chat shows: hidden/deleted-for-me and auto-destructed
    // are already filtered upstream; poll-vote markers are internal only.
    const exportable = messages.filter(
      (m) =>
        !m.text?.startsWith(POLL_VOTE_PREFIX) &&
        !m.text?.startsWith(REPORT_PREFIX) &&
        !isUserBlocked(m.authorId) &&
        !isGameControl(m.text) &&
        !isDrawGuessControl(m.text),
    );
    if (exportable.length === 0) {
      toast.error("No chat history to export");
      return;
    }
    const lines: string[] = [
      "=========================================",
      "HEY MAMAEY - CHAT EXPORT BACKUP",
      `Space: ${chatTitle || "Space"} (Code: ${space?.code})`,
      `Exported: ${new Date().toLocaleString()}`,
      "=========================================",
      "",
    ];

    exportable.forEach((m) => {
      const dateStr = new Date(m.createdAt).toLocaleString();
      const author = m.authorName || "Member";
      let body = m.text ? m.text : `[Attachment: ${m.fileName || m.kind}]`;
      // Call rows export as their human label, not the marker text.
      const callLog = parseCallLog(m.text);
      if (callLog) body = formatCallLog(callLog);
      // Contact cards export as a readable line, not the marker payload.
      const contactCard = parseContactCard(m.text);
      if (contactCard) body = `Contact card: ${contactCard.name}`;
      // Fun command chips export as their result, not the JSON marker.
      const funResult = parseFunResult(m.text);
      if (funResult) body = formatFunResult(funResult);
      // Game cards export as their title, not the marker header.
      const gameDef = readGame(m.text);
      if (gameDef) body = `🎮 ${gameDef.title} game`;
      // Watch cards export as a readable line, not the marker header.
      const watchDef = readWatch(m.text);
      if (watchDef) body = `🎬 Watch together — ${watchDef.url}`;
      // Draw-and-guess cards export as a readable line too.
      if (isDrawGuessCard(m.text)) body = "🎨 Draw & Guess";
      // Locations export as a readable name + coordinates, not the marker.
      if (m.kind === "location") {
        const view = liveViewFor(m, Date.now());
        let name = m.locationName || "Shared GPS Location";
        if (view) {
          if (!view.active) name = view.label;
          else if (view.endsAt !== null)
            name = `Live location until ${formatClockTime(view.endsAt)}`;
          else name = "Live location (until you stop)";
        }
        body = `📍 ${name} (${m.latitude?.toFixed(5) ?? "—"}, ${m.longitude?.toFixed(5) ?? "—"})`;
      }
      // Thread replies carry a machine marker after the visible text.
      const threadAt = body.indexOf(THREAD_MARKER);
      if (threadAt >= 0) body = body.slice(0, threadAt);
      body = body.replace(/\s+$/, "");
      const emojis = Object.entries(m.reactions ?? {})
        .filter(([, value]) => value.count > 0)
        .map(([emoji]) => emoji);
      if (emojis.length > 0) body += `  ${emojis.join("")}`;
      lines.push(`[${dateStr}] ${author}: ${body}`);
    });

    // One file, two halves: pretty `lines` for reading, raw `messages` so
    // the Import button can put this chat back (gap #11).
    const content = buildChatExport(
      { code: space?.code ?? "", name: chatTitle || "Space" },
      lines,
      exportable,
    );
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `heymamaey-chat-${space?.code}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoking immediately can cancel the download in some browsers — give
    // it a moment to pick up the blob, matching triggerBlobDownload.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast.success("Chat backup exported!", {
      description: "Keep the file — the ↥ Import button reads it back.",
    });
  };

  // Gap #11: hidden file picker beside Export — reads an exported .json
  // back into THIS chat (deduped, remapped, kept alive across refreshes).
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleImportFile = async (file: File | null | undefined) => {
    if (!file || !space) return;
    if (file.size > 20 * 1024 * 1024) {
      toast.error("That file is too big", { description: "Chat exports are a few MB at most." });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseChatExport(text);
      if (!parsed.ok) {
        toast.error("Not a HeyMamaEy chat file", { description: parsed.error });
        return;
      }
      if (parsed.spaceCode && parsed.spaceCode !== space.code) {
        toast.error("This file is for another chat", {
          description: `File: ${parsed.spaceCode} · This chat: ${space.code}`,
        });
        return;
      }
      const added = importChatMessages(space.id, parsed.messages);
      // Everything imported is on screen right now — don't let it pile up
      // as unread on the badge.
      markSpaceAsRead(space.id);
      if (added === 0) {
        toast.info("Nothing new to import", { description: "These messages are already here." });
      } else {
        toast.success(`Imported ${added} message${added === 1 ? "" : "s"}`, {
          description: `${space.name} — saved on this device.`,
        });
      }
    } catch {
      toast.error("Couldn't read that file", { description: "It may be damaged or empty." });
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  // Saves any Supabase-hosted attachment to phone/desktop local storage.
  // Uses fetch-then-blob so cross-origin Supabase URLs actually download
  // instead of just opening in a new tab.
  const handleSaveAttachment = async (dataUrl: string | undefined, fileName?: string) => {
    if (!dataUrl) {
      toast.error("No file to save");
      return;
    }
    try {
      toast.info("Saving to your device...");
      const result = await saveAttachmentToDevice(
        dataUrl,
        fileName || `heymamaey-file-${Date.now()}`,
      );
      if (result.ok) {
        if (!result.shared) toast.success("Saved to your device!");
      } else {
        toast.error("Couldn't save the file", {
          description: result.error || "Try again — or long-press the file and choose Save.",
        });
      }
    } catch {
      toast.error("Couldn't save this file");
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem("heymamaey.starred", JSON.stringify(Array.from(starredIds)));
    } catch {
      // ignore localstorage errors
    }
  }, [starredIds]);

  const toggleStar = (m: Message) => {
    setStarredIds((prev) => {
      const next = new Set(prev);
      if (next.has(m.id)) {
        next.delete(m.id);
        toast.info("Message unstarred");
      } else {
        next.add(m.id);
        toast.success("Message starred");
      }
      return next;
    });
  };

  const focusComposer = () => {
    // Let state flush first so focus lands after the reply/edit chip renders.
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const handleReplyQuote = (m: Message) => {
    setEditing(null);
    setReplyTo(m);
    focusComposer();
  };

  const handleStartEdit = (m: Message) => {
    setReplyTo(null);
    setEditing(m);
    // Editing a reply used to dump the raw `> Replying to ...` quote and the
    // hidden thread marker into the box. Show only the editable body.
    setText(stripForEdit(m.text ?? ""));
    focusComposer();
  };

  const replySnippet = (m: Message) => {
    const raw = m.text
      ? stripForEdit(m.text).length > 60
        ? stripForEdit(m.text).slice(0, 60) + "..."
        : stripForEdit(m.text)
      : m.fileName || "attachment";
    // Never nest a quote inside a quote preview.
    const firstLine = raw.split("\n")[0] ?? "";
    return firstLine.startsWith("> Replying to @") ? "message" : firstLine;
  };

  // "Delete for me" hides any message (including a friend's) on this device
  // only. "Delete for everyone" removes your own message from the server.
  const handleDeleteForMe = (message: Message) => {
    if (pinnedMessage?.id === message.id) setPinnedMessage(null);
    // Drop the star while the message is hidden (the badge must not count
    // what you can't see) and remember it, so Undo can give it back.
    const wasStarred = starredIds.has(message.id);
    setStarredIds((prev) => {
      if (!prev.has(message.id)) return prev;
      const next = new Set(prev);
      next.delete(message.id);
      return next;
    });
    const hidden = hideMessageForMe(message.id);
    if (hidden) {
      // Gmail-style safety net: 6 seconds to change your mind. Restoring
      // is device-local like the delete itself, so it is instant.
      toast.success("Deleted for you only — others can still see it", {
        duration: 6000,
        action: {
          label: "Undo",
          onClick: () => {
            if (unhideMessage(message.id)) {
              if (wasStarred) {
                setStarredIds((prev) => {
                  const next = new Set(prev);
                  next.add(message.id);
                  return next;
                });
              }
              toast.success("Message restored");
            } else toast.info("That message is already back");
          },
        },
      });
    } else {
      toast.info("Already deleted for you");
    }
  };

  const handleDeleteForEveryone = async (message: Message) => {
    const ok = await confirmAction({
      title: "Delete this message for everyone?",
      message: "Everyone in this chat will no longer see it. This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    const deleted = await deleteMessage(message.id, message.spaceId);
    toast[deleted ? "success" : "error"](
      deleted ? "Message deleted for everyone" : "Message could not be deleted",
    );
  };

  // --- Bulk select -------------------------------------------------------
  const clearSelection = () => {
    setSelectedIds(new Set());
    setShowBulkDeleteMenu(false);
  };

  // Select-all toggle in the bulk bar: grabs every message currently on
  // screen (the visible/filtered list — vote markers are already excluded),
  // or drops back to none when everything is already selected. The flag is
  // computed down next to `filteredMessages`; this handler only runs on click.
  const handleSelectAll = () => {
    if (allVisibleSelected) {
      clearSelection();
      return;
    }
    setSelectedIds(new Set(selectableMessages.map((m) => m.id)));
  };

  const handleToggleSelect = (m: Message) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(m.id)) next.delete(m.id);
      else next.add(m.id);
      return next;
    });
  };

  const handleStartSelect = (m: Message) => setSelectedIds(new Set([m.id]));

  // Bulk "delete for me": hides every selected message on THIS device only
  // (same rules as the single-message menu item, incl. unpin/unstar cleanup).
  const handleBulkDeleteForMe = () => {
    const ids = selectedMessages.map((m) => m.id);
    if (ids.length === 0) return;
    let removed = 0;
    for (const id of ids) {
      if (pinnedMessage?.id === id) setPinnedMessage(null);
      if (hideMessageForMe(id)) removed += 1;
    }
    // Stars go while their messages are hidden — remembered so Undo puts
    // them back together with the messages (same deal as Clear chat).
    const wereStarred = ids.filter((id) => starredIds.has(id));
    setStarredIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.delete(id);
      return next;
    });
    clearSelection();
    if (removed > 0) {
      toast.success(
        `Deleted ${removed} message${removed === 1 ? "" : "s"} for you only — others can still see them`,
        {
          duration: 6000,
          action: {
            label: "Undo",
            onClick: () => {
              const restored = unhideMessages(ids);
              if (restored > 0 && wereStarred.length > 0) {
                setStarredIds((prev) => {
                  const next = new Set(prev);
                  for (const id of wereStarred) next.add(id);
                  return next;
                });
              }
              toast.success(
                restored > 0
                  ? `Restored ${restored} message${restored === 1 ? "" : "s"}`
                  : "Those messages are already back",
              );
            },
          },
        },
      );
    } else {
      toast.info("Those messages were already deleted for you");
    }
  };

  // Bulk "delete for everyone": only YOUR messages can be removed for all
  // members; anything else in the selection is skipped (told to the user).
  const handleBulkDeleteForEveryone = async () => {
    const own = selectedMessages.filter((m) => m.authorId === userId && !m.queued);
    setShowBulkDeleteMenu(false);
    if (own.length === 0) {
      toast.info("None of the selected messages are yours to delete for everyone");
      return;
    }
    const ok = await confirmAction({
      title: `Delete ${own.length} message${own.length === 1 ? "" : "s"} for everyone?`,
      message: "Everyone in this chat will no longer see them. This can't be undone.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) {
      return;
    }
    let removed = 0;
    for (const m of own) {
      if (pinnedMessage?.id === m.id) setPinnedMessage(null);
      if (await deleteMessage(m.id, m.spaceId)) removed += 1;
    }
    setStarredIds((prev) => {
      const next = new Set(prev);
      for (const m of own) next.delete(m.id);
      return next;
    });
    clearSelection();
    toast[removed > 0 ? "success" : "error"](
      removed > 0
        ? `Deleted ${removed} message${removed === 1 ? "" : "s"} for everyone`
        : "Messages could not be deleted",
    );
  };

  // Gap J: "Clear chat" — wipes every message in this room from THIS
  // device (including history not yet loaded); the server copy and other
  // members' views stay untouched. One confirm, undo offered in the toast.
  const handleClearChat = async () => {
    if (!space) return;
    const spaceId = space.id;
    const inRoom = messages.filter((m) => m.spaceId === spaceId);
    if (inRoom.length === 0) {
      toast.info("This chat is already empty for you");
      return;
    }
    const count = inRoom.length;
    const ok = await confirmAction({
      title: `Clear ${count} message${count === 1 ? "" : "s"}?`,
      message: "They will be removed from this chat for you only. Others will still see them.",
      confirmLabel: "Clear",
      destructive: true,
    });
    if (!ok) {
      return;
    }
    const { previous } = clearChatForMe(spaceId);
    if (pinnedMessage) setPinnedMessage(null);
    // Remember this room's stars before dropping them: the badge must not
    // count messages you can no longer see, but the wipe is reversible —
    // so the stars have to be too (the pin banner needs no handling: it
    // re-resolves from the Space's pinned id when the messages return).
    const clearedStarred = inRoom.filter((m) => starredIds.has(m.id)).map((m) => m.id);
    setStarredIds((prev) => {
      const next = new Set(prev);
      for (const m of inRoom) next.delete(m.id);
      return next;
    });
    clearSelection();
    // The search box may be holding server hits fetched before the wipe —
    // clear it and the picked day too (its effect drops remoteHits), so no
    // stale result lingers behind the now-empty conversation.
    setSearchQuery("");
    setSearchDay(null);
    setShowDayPicker(false);
    toast.success(
      `Cleared ${count} message${count === 1 ? "" : "s"} for you only — others can still see them`,
      {
        duration: 6000,
        action: {
          label: "Undo",
          onClick: () => {
            undoClearChat(spaceId, previous);
            if (clearedStarred.length > 0) {
              setStarredIds((prev) => {
                const next = new Set(prev);
                for (const id of clearedStarred) next.add(id);
                return next;
              });
            }
            toast.success("Messages restored");
          },
        },
      },
    );
  };

  // Server-backed reactions: the optimistic update happens inside
  // toggleSpaceReaction; a null result means the RPC failed.
  const handleToggleReaction = (message: Message, emoji: string) => {
    void toggleSpaceReaction(message.id, message.spaceId, emoji).then((result) => {
      if (result === null) toast.error("Couldn't update reaction");
    });
  };

  // Server-backed pin: stored on the Space row so every member (and every
  // device of this user) sees the same pinned banner.
  const handlePin = (message: Message) => {
    void setSpacePinnedMessage(message.spaceId, message.id).then((ok) => {
      toast[ok ? "success" : "error"](ok ? "Message pinned for everyone" : "Couldn't pin message");
    });
  };

  const handleUnpin = () => {
    if (!space) return;
    void setSpacePinnedMessage(space.id, null).then((ok) => {
      if (ok) toast.info("Message unpinned");
      else toast.error("Couldn't unpin message");
    });
  };

  // The channel only depends on the SPACE CODE (its name) and the local user
  // id — the full `space` object is deliberately not a dependency so lock /
  // readonly / password updates no longer tear the channel down and rejoin.
  const spaceCode = space?.code;
  useEffect(() => {
    if (!spaceCode) return;
    presenceSubscribedRef.current = false;
    const channel = supabase.channel(`presence:${spaceCode}`, {
      config: { broadcast: { self: false } },
    });
    presenceChannelRef.current = channel;

    const updateMembers = () => {
      const state = channel.presenceState<{ name?: string; userId?: string }>();
      const seen = new Map<string, string>();
      for (const entries of Object.values(state)) {
        for (const entry of entries) {
          const name = entry.name?.trim();
          const id = entry.userId?.trim() || name;
          if (!name || !id) continue;
          if (!seen.has(id)) seen.set(id, name);
        }
      }
      setActiveMembers([...seen.entries()].map(([userId, name]) => ({ userId, name })));
    };

    channel
      .on("presence", { event: "sync" }, updateMembers)
      .on("presence", { event: "join" }, updateMembers)
      .on("presence", { event: "leave" }, updateMembers)
      .on(
        "broadcast",
        { event: "typing-start" },
        ({ payload }: { payload: { name: string; userId: string } }) => {
          if (payload.userId === userId) return;
          const previousTimer = typingExpiryRef.current.get(payload.userId);
          if (previousTimer) clearTimeout(previousTimer);
          const label = payload.name?.trim() || "Anonymous";
          setTypingUsers((prev) => new Map(prev).set(payload.userId, label));
          typingExpiryRef.current.set(
            payload.userId,
            setTimeout(() => {
              setTypingUsers((prev) => {
                const next = new Map(prev);
                next.delete(payload.userId);
                return next;
              });
              typingExpiryRef.current.delete(payload.userId);
            }, 4000),
          );
        },
      )
      .on(
        "broadcast",
        { event: "typing-stop" },
        ({ payload }: { payload: { name: string; userId: string } }) => {
          if (payload.userId === userId) return;
          const timer = typingExpiryRef.current.get(payload.userId);
          if (timer) clearTimeout(timer);
          typingExpiryRef.current.delete(payload.userId);
          setTypingUsers((prev) => {
            const next = new Map(prev);
            next.delete(payload.userId);
            return next;
          });
        },
      )
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          presenceSubscribedRef.current = true;
          setMembersReady(true);
          await channel.track({ userId, name: presenceNameRef.current.trim() || "Anonymous" });
          updateMembers();
        }
      });

    const typingTimers = typingExpiryRef.current;
    return () => {
      presenceSubscribedRef.current = false;
      void channel.untrack();
      void channel.unsubscribe();
      typingTimers.forEach(clearTimeout);
      typingTimers.clear();
      presenceChannelRef.current = null;
      setActiveMembers([]);
      setMembersReady(false);
      setTypingUsers(new Map());
    };
  }, [spaceCode, userId]);

  // Announce display-name changes by re-tracking on the EXISTING channel —
  // typing a name in the profile box no longer unsubscribes/resubscribes
  // (which used to clear the member list and typing indicators per keystroke).
  useEffect(() => {
    if (!presenceSubscribedRef.current) return;
    void presenceChannelRef.current?.track({
      userId,
      name: displayName.trim() || "Anonymous",
    });
  }, [displayName, userId]);

  // Gap L: "last seen". (a) our heartbeat — one throttled upsert per minute
  // while visible, a forced one when the tab hides, so friends see when we
  // left; (b) a throttled read of everyone else's stamp for the header and
  // the chat info screen (live "online" still comes from presence above).
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!userId) return;
    void touchLastSeen(userId, true);
    const heartbeat = window.setInterval(() => {
      if (!document.hidden) void touchLastSeen(userId);
    }, 60_000);
    const onVisibility = () => {
      if (document.hidden) void touchLastSeen(userId, true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(heartbeat);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const run = () => {
      // Hidden tab: skip — one catch-up run fires on return below.
      if (document.hidden) return;
      const ids = new Set<string>();
      for (const m of messages) {
        if (m.authorId && m.authorId !== userId) ids.add(m.authorId);
      }
      for (const a of activeMembers) {
        if (a.userId && a.userId !== userId) ids.add(a.userId);
      }
      const list = [...ids];
      if (list.length === 0) return;
      void fetchLastSeen(list).then((map) => {
        if (cancelled || Object.keys(map).length === 0) return;
        setLastSeenMap((prev) => ({ ...prev, ...map }));
      });
    };
    run();
    // Re-fetch on a slow tick so an offline friend's stamp keeps advancing
    // while the chat stays open; new messages/ presence joins re-run `run`
    // through the deps below (the lib throttles the actual RPC).
    const poll = window.setInterval(run, 60_000);
    const onVisible = () => {
      if (!document.hidden) run();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [messages, activeMembers, userId]);

  // Mirror of the composer text for the draft flush below — a ref keeps the
  // switch effect off the `text` dependency, so it never re-runs per key.
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  });
  // The code the current `text` belongs to (null once the panel closes).
  const prevDraftCodeRef = useRef<string | null>(null);

  useEffect(() => {
    // Flush the OUTGOING chat's draft synchronously — "typed, then switched
    // immediately" lands before the debounced writer could fire.
    const prevCode = prevDraftCodeRef.current;
    if (prevCode && textRef.current.trim()) setDraft(prevCode, textRef.current);
    prevDraftCodeRef.current = space?.code ?? null;
    if (!space?.id) return;
    // The auto-destruct timer is derived from space.retention — nothing to
    // reload here; just close its menu when switching Spaces.
    setShowDisappearingMenu(false);
    // Reset transient composer/panel state so one space never leaks into another.
    setReplyTo(null);
    setEditing(null);
    // Restore this chat's draft (if any) instead of starting blank.
    setText(space.code ? getDraft(space.code) : "");
    setThreadText("");
    setActiveThreadMessage(null);
    setSearchQuery("");
    setSearchFilter("all");
    setSearchDay(null);
    setShowDayPicker(false);
    setShowSearch(false);
    setMentionQuery(null);
    setQrQuery(null);
    setShowScheduleMenu(false);
    setRoomPasswordSettingInput("");
    // Bulk selection never survives a Space switch.
    setSelectedIds(new Set());
    setShowBulkDeleteMenu(false);
    nearBottomRef.current = true;
    // Fresh chat → nothing "new" to report.
    setNewCount(0);
    // Drop any in-flight scroll-up pagination state from the previous Space.
    setLoadingOlder(false);
    setPrependComp(null);
    // `space.code` keys the draft load; id and code always change together.
  }, [space?.id, space?.code]);

  // Unmounting mid-conversation (list/panel swap): flush whatever the
  // debounced writer hasn't persisted yet, so the last keystrokes survive.
  useEffect(
    () => () => {
      const code = prevDraftCodeRef.current;
      if (code && textRef.current.trim()) setDraft(code, textRef.current);
    },
    [],
  );

  // Persist the composer text as a per-chat draft (debounced so localStorage
  // isn't hit per keystroke). An empty text deletes the draft — that covers
  // sending, editing and the quick-send rows without extra wiring. On a chat
  // switch this effect's stale run is cleared by its own cleanup before the
  // timeout can fire, so one chat's text can never land in another's draft.
  useEffect(() => {
    if (!space?.code) return;
    const id = window.setTimeout(() => setDraft(space.code, text), 400);
    return () => window.clearTimeout(id);
  }, [text, space?.code]);

  // Stop any in-progress voice recording when leaving / switching spaces.
  useEffect(() => {
    return () => {
      try {
        recorderRef.current?.stop();
      } catch {
        /* ignore */
      }
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    };
  }, []);

  // Voice typing must not survive leaving the chat (or the component) —
  // otherwise it keeps writing into a composer the user has abandoned.
  useEffect(() => {
    return () => {
      dictationRef.current?.stop();
      dictationRef.current = null;
    };
  }, [space?.id]);

  // Global Escape: close dropdowns, drawers and modals in a predictable order.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Voice typing first: Escape stops the microphone, then the rest.
      if (dictating) {
        dictationRef.current?.stop();
        dictationRef.current = null;
        setDictating(false);
        return;
      }
      // Quick-reply popup: close it before anything else.
      if (qrQuery !== null) {
        setQrQuery(null);
        return;
      }
      // Bulk select is a mode of its own: Escape leaves it before anything else.
      if (selectMode) {
        setSelectedIds(new Set());
        setShowBulkDeleteMenu(false);
        return;
      }
      if (showStickers) return setShowStickers(false);
      if (showGamesPanel) return setShowGamesPanel(false);
      if (showSoundboard) return setShowSoundboard(false);
      if (activeThreadMessage) return setActiveThreadMessage(null);
      if (lightbox) {
        closeLightbox();
        return;
      }
      // Full-surface tools first: a canvas or player should yield before the
      // smaller panels underneath it.
      if (showDoodle) return setShowDoodle(false);
      if (showDrawTogether) return setShowDrawTogether(false);
      if (drawGuessCard) return setDrawGuessCard(null);
      if (watchVideoId) return setWatchVideoId(null);
      if (showLivePicker) return setShowLivePicker(false);
      if (showSearch) return setShowSearch(false);
      if (showPollModal) {
        setShowPollModal(false);
        setEventMode(false);
        return;
      }
      if (showGalleryModal) return setShowGalleryModal(false);
      if (showStarredModal) return setShowStarredModal(false);
      if (showStorageManager) return setShowStorageManager(false);
      if (showQuickReplies) return setShowQuickReplies(false);
      if (showQrModal) return setShowQrModal(false);
      if (showDeleteSpaceModal) return setShowDeleteSpaceModal(false);
      if (showPinSetup) return setShowPinSetup(false);
      if (showScheduleMenu) return setShowScheduleMenu(false);
      setShowGifsMenu(false);
      setShowSnippetsMenu(false);
      setShowDisappearingMenu(false);
      setShowWallpaperMenu(false);
      setShowMuteMenu(false);
      setShowDayPicker(false);
      setShowToneMenu(false);
      setShowColorMenu(false);
      setShowMobileActions(false);
      setShowMobileAttachments(false);
      setShowEmojiPicker(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    selectMode,
    showStickers,
    showGamesPanel,
    showSoundboard,
    activeThreadMessage,
    lightbox,
    showPollModal,
    showGalleryModal,
    showStarredModal,
    showStorageManager,
    showQrModal,
    showDeleteSpaceModal,
    showPinSetup,
    showScheduleMenu,
    dictating,
    qrQuery,
    showQuickReplies,
    showDoodle,
    showDrawTogether,
    drawGuessCard,
    watchVideoId,
    showLivePicker,
    showSearch,
    showDayPicker,
    showToneMenu,
    showColorMenu,
  ]);

  const handleTyping = (val: string) => {
    setText(val);
    if (!presenceChannelRef.current) return;
    const name = displayName.trim() || "Anonymous";

    if (!typingIndicatorsEnabled) {
      void presenceChannelRef.current.send({
        type: "broadcast",
        event: "typing-stop",
        payload: { name, userId },
      });
      return;
    }

    if (val.trim().length > 0) {
      // Throttle: recipients already show "typing" for 4s after each event,
      // so rebroadcasting typing-start at most once per second keeps the
      // indicator fresh without sending one Realtime message per keystroke.
      const now = Date.now();
      if (now - typingStartSentRef.current >= 1000) {
        typingStartSentRef.current = now;
        void presenceChannelRef.current.send({
          type: "broadcast",
          event: "typing-start",
          payload: { name, userId },
        });
      }

      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        void presenceChannelRef.current?.send({
          type: "broadcast",
          event: "typing-stop",
          payload: { name, userId },
        });
      }, 2500);
    } else {
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      void presenceChannelRef.current.send({
        type: "broadcast",
        event: "typing-stop",
        payload: { name, userId },
      });
    }
  };

  const loadOlder = async () => {
    const el = scrollContainerRef.current;
    if (!el || loadingOlderRef.current || !space) return;
    if (el.scrollTop > 120) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const prevHeight = el.scrollHeight;
    try {
      const loaded = await loadOlderMessages(space.id);
      // Prepending above the viewport shifts the content down; remember the
      // old height so the effect below can compensate scrollTop by the delta.
      if (loaded > 0) setPrependComp(prevHeight);
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  };

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    // Keep this chat's position current for scroll memory (scrollMemory).
    if (space) scrollMemory.set(space.id, el.scrollTop);
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isUp = distanceFromBottom > 150;
    nearBottomRef.current = distanceFromBottom < 80;
    setShowScrollBottom(isUp);
    // Back at the bottom → every "new message" has been seen.
    if (nearBottomRef.current) setNewCount(0);
    // Scroll-up pagination: reached the top -> pull the previous page.
    if (el.scrollTop < 120 && !loadingOlderRef.current) void loadOlder();
  };

  const scrollToBottom = () => {
    nearBottomRef.current = true;
    setNewCount(0);
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const shareSpace = () => {
    setShowQrModal(true);
  };

  const muteChatFor = (until: number | null, message: string) => {
    if (!space) return;
    setChatMute(space.code, until);
    setShowMuteMenu(false);
    toast.success(message);
  };

  const publicAppUrl = import.meta.env["VITE_PUBLIC_APP_URL"]?.trim().replace(/\/+$/, "") || "";
  const browserOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const canShareBrowserOrigin =
    typeof window !== "undefined" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  const inviteBaseUrl =
    publicAppUrl || (Capacitor.isNativePlatform() || !canShareBrowserOrigin ? "" : browserOrigin);
  const inviteUrl =
    inviteBaseUrl && space
      ? `${inviteBaseUrl}${window.location.pathname}?space=${encodeURIComponent(space.code)}`
      : "";

  const copyInviteLink = async () => {
    try {
      const valueToCopy = inviteUrl || space?.code;
      if (!valueToCopy) return;
      await navigator.clipboard.writeText(valueToCopy);
      setCopiedInvite(true);
      toast.success(inviteUrl ? "Invite link copied!" : "Space code copied!");
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      toast.error("Couldn't copy invite link");
    }
  };

  const dismissSoloTip = () => {
    if (!space?.code) return;
    const next = [...new Set([...soloTipDismissed, space.code])];
    setSoloTipDismissed(next);
    try {
      localStorage.setItem("heymamaey.soloTipHidden", JSON.stringify(next));
    } catch {
      /* storage denied — the tip may return next visit */
    }
  };

  // One-time nudge per space: the first time presence confirms you are truly
  // alone in a room, offer the invite link from a toast as well (persisted
  // per space CODE, so it never re-toasts on later visits). Declared before
  // the `if (!space)` early return below so the hook order never changes.
  useEffect(() => {
    const aloneNow =
      Boolean(spaceCode) && membersReady && activeMembers.every((m) => m.userId === userId);
    if (!aloneNow || !spaceCode) return;
    let seen: string[] = [];
    try {
      const parsed = JSON.parse(localStorage.getItem("heymamaey.soloTipToastSeen") || "[]");
      seen = Array.isArray(parsed) ? parsed.filter((v) => typeof v === "string") : [];
    } catch {
      seen = [];
    }
    if (seen.includes(spaceCode)) return;
    try {
      localStorage.setItem("heymamaey.soloTipToastSeen", JSON.stringify([...seen, spaceCode]));
    } catch {
      /* storage denied — worst case: the toast repeats */
    }
    toast.info("You're alone in here so far", {
      description: "Share the invite link so someone can join this room.",
      action: {
        label: "Copy invite",
        onClick: () => {
          const value = inviteUrl || spaceCode;
          navigator.clipboard
            .writeText(value)
            .then(() => toast.success(inviteUrl ? "Invite link copied!" : "Space code copied!"))
            .catch(() => toast.error("Couldn't copy invite link"));
        },
      },
    });
  }, [membersReady, activeMembers, spaceCode, userId, inviteUrl]);

  const confirmDeleteSpace = async () => {
    if (!space || deletingSpace) return;
    setDeletingSpace(true);
    try {
      if (deleteSpaceMode === "me") {
        const removed = leaveSpace(space.id);
        if (removed) {
          toast.success(`Removed “${chatTitle}” from your spaces`);
          setShowDeleteSpaceModal(false);
        } else {
          toast.error("Couldn't remove this space from your account");
        }
        return;
      }

      if (space.ownerId !== userId) {
        toast.error("Only the space owner can delete it for everyone");
        return;
      }

      const removed = await deleteSpaceForEveryone(space.id);
      if (removed) {
        toast.success(`“${chatTitle}” was deleted for everyone`);
        setShowDeleteSpaceModal(false);
      } else {
        toast.error("Couldn't delete the space for everyone. Check the connection and try again.");
      }
    } finally {
      setDeletingSpace(false);
    }
  };

  // Auto-scroll only when the user was already near the bottom (or just
  // switched spaces) — never yank them away from history. Other people's
  // arrivals while scrolled up are counted for the "N new messages" pill;
  // your own send always jumps to show it, like WhatsApp.
  const prevScrollRef = useRef({
    spaceId: space?.id ?? null,
    total: messages.length,
    firstId: messages[0]?.id ?? null,
  });
  useEffect(() => {
    const prev = prevScrollRef.current;
    const spaceChanged = prev.spaceId !== (space?.id ?? null);
    const grew = messages.length > prev.total;
    // The list grows at the FRONT for a history page and at the BACK for a live
    // arrival. `slice(prev.total)` assumed the latter, so scrolling up read the
    // on-screen TAIL as if it had just arrived: that produced a bogus
    // "N new messages" pill for history the user deliberately loaded, and could
    // yank them back to the bottom when an old own-message happened to sit in
    // that tail. Detect the direction from the first row instead.
    const prepended = grew && messages[0]?.id !== prev.firstId;
    prevScrollRef.current = {
      spaceId: space?.id ?? null,
      total: messages.length,
      firstId: messages[0]?.id ?? null,
    };
    if (spaceChanged) {
      const el = scrollContainerRef.current;
      const activeId = space?.id;
      const saved = activeId !== undefined ? scrollMemory.get(activeId) : undefined;
      const maxTop = el ? el.scrollHeight - el.clientHeight : 0;
      if (el && saved !== undefined && maxTop > 0 && saved <= maxTop) {
        // Scroll memory: land where the reader left this chat. Only when
        // the saved spot still exists in the loaded window — a first visit
        // has nothing saved, and history the store hasn't reloaded can't
        // be restored (those fall through to the bottom).
        el.scrollTop = saved;
        const distanceFromBottom = maxTop - saved;
        nearBottomRef.current = distanceFromBottom < 80;
        setShowScrollBottom(distanceFromBottom > 150);
        return;
      }
      // The space-switch reset already put us at the bottom — just land there.
      if (nearBottomRef.current) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    // A merge from above: the prependComp effect below re-anchors the viewport,
    // and these rows are not arrivals, so there is nothing to count or follow.
    if (prepended) return;
    if (!nearBottomRef.current) {
      if (grew) {
        const added = messages.slice(prev.total);
        if (added.some((m) => m.authorId === userId)) {
          nearBottomRef.current = true;
          setNewCount(0);
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        } else {
          const incoming = added.filter(
            (m) =>
              !m.text?.startsWith(POLL_VOTE_PREFIX) &&
              !m.text?.startsWith(REPORT_PREFIX) &&
              !isUserBlocked(m.authorId) &&
              !isGameControl(m.text) &&
              !isDrawGuessControl(m.text),
          ).length;
          if (incoming > 0) setNewCount((count) => count + incoming);
        }
      }
      return;
    }
    if (grew) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, space?.id, userId]);

  // Scroll-up pagination: keep the viewport anchored when older messages are
  // prepended above it. Runs when either the new list or the pending height
  // delta lands, so both update orders are handled.
  useEffect(() => {
    if (prependComp === null) return;
    const el = scrollContainerRef.current;
    if (el) el.scrollTop += el.scrollHeight - prependComp;
    setPrependComp(null);
  }, [messages, prependComp]);

  // A list shorter than the viewport can't be scrolled to trigger pagination —
  // keep pulling older pages until it overflows or history is exhausted.
  const loadOlderRef = useRef(loadOlder);
  loadOlderRef.current = loadOlder;
  const spaceIdForOlder = space?.id;
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !spaceIdForOlder) return;
    if (el.scrollHeight > el.clientHeight + 40) return;
    if (loadingOlderRef.current) return;
    void loadOlderRef.current();
  }, [messages.length, spaceIdForOlder]);

  // Hooks must run before any early return (Rules of Hooks).
  const online = useOnline();

  // Gap F: the in-chat box only filters what is ALREADY loaded — older
  // matches come from a debounced, space-scoped server search (plaintext
  // only; encrypted copies are matched through the local decrypted list).
  // Cleared the moment the query or room changes; offline keeps local-only.
  const [remoteHits, setRemoteHits] = useState<Message[]>([]);
  useEffect(() => {
    const q = searchQuery.trim();
    const sid = space?.id;
    if (q.length < 2 || !sid) {
      setRemoteHits((prev) => (prev.length > 0 ? [] : prev));
      return;
    }
    let alive = true;
    const timer = window.setTimeout(() => {
      void searchSpaceMessages(sid, q).then((rows) => {
        if (alive) setRemoteHits(rows);
      });
    }, 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery, space?.id]);

  // WhatsApp-like composer: grow with content up to max-h-32, then scroll.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    const max = 128;
    const next = Math.min(el.scrollHeight, max);
    el.style.height = `${next}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [text, space?.id]);

  // Derived message lists — memoized so composer keystrokes (setText →
  // re-render) don't refilter the whole array on every character. Declared
  // before the early return below so the hook order stays unconditional.
  const filteredMessages = useMemo(() => {
    // "Search by date": with a day picked, the candidate pool becomes that
    // day's messages — local midnight to the next midnight — so an empty
    // query still lists the whole day, and server hits merged below are
    // narrowed to the same window.
    let pool = messages;
    let dayFrom = 0;
    let dayTo = 0;
    if (searchDay !== null) {
      const dayStart = new Date(searchDay);
      dayStart.setHours(0, 0, 0, 0);
      dayFrom = dayStart.getTime();
      dayTo = dayFrom + 86_400_000;
      pool = pool.filter((m) => m.createdAt >= dayFrom && m.createdAt < dayTo);
    }
    // Gap F: merge in older matches the server found (they aren't in
    // `messages`), deduped by id, so the in-chat search sees full history.
    if (searchQuery.trim() && remoteHits.length > 0) {
      const known = new Set(pool.map((m) => m.id));
      // Remote hits were never in `messages`, so the store's hidden/cleared
      // pass (which runs in the app shell) never saw them — re-apply it
      // here, or a "Delete for me" or "Clear chat" would leave stale hits
      // on screen for as long as the query stays set.
      const extra = filterRetained(
        withoutHidden(
          remoteHits.filter(
            (m) =>
              !known.has(m.id) &&
              (dayFrom === 0 || (m.createdAt >= dayFrom && m.createdAt < dayTo)),
          ),
          hiddenMessageIds,
          clearedChats,
        ),
      );
      if (extra.length > 0) {
        pool = [...pool, ...extra].sort((a, b) => a.createdAt - b.createdAt);
      }
    }
    return pool.filter((m) => {
      if (m.text?.startsWith(POLL_VOTE_PREFIX)) return false;
      if (m.text?.startsWith(REPORT_PREFIX)) return false;
      if (isUserBlocked(m.authorId, blockedUsers)) return false;
      if (isGameControl(m.text)) return false;
      if (isDrawGuessControl(m.text)) return false;
      if (!matchesSearchFilter(m, searchFilter)) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        m.text?.toLowerCase().includes(q) ||
        m.authorName?.toLowerCase().includes(q) ||
        m.fileName?.toLowerCase().includes(q)
      );
    });
  }, [
    messages,
    searchQuery,
    searchFilter,
    searchDay,
    remoteHits,
    hiddenMessageIds,
    clearedChats,
    blockedUsers,
  ]);
  // Whether the bulk bar's "Select all" would flip to "Unselect all".
  // Call-log rows render as centered system rows (no tap target), so they
  // are never part of the selection.
  const selectableMessages = useMemo(
    () =>
      filteredMessages.filter(
        (m) => !parseCallLog(m.text) && !parseContactCard(m.text) && !parseFunResult(m.text),
      ),
    [filteredMessages],
  );
  const allVisibleSelected =
    selectableMessages.length > 0 && selectableMessages.every((m) => selectedIds.has(m.id));

  // 🚫 Owner-only reports: hidden control messages, rendered only in the
  // Room access panel. Grouped by target — display name resolved from the
  // last message that person ever sent here.
  const spaceReports = useMemo(() => {
    if (!isOwner || !space) return [];
    const byTarget = new Map<
      string,
      { targetId: string; targetName: string; reason: string; count: number; at: number }
    >();
    for (const m of messages) {
      if (m.spaceId !== space.id || !m.text?.startsWith(REPORT_PREFIX)) continue;
      const body = m.text.slice(REPORT_PREFIX.length);
      const sep = body.indexOf(":");
      if (sep <= 0) continue;
      const targetId = body.slice(0, sep);
      const reason = body.slice(sep + 1) || "other";
      if (!targetId || targetId === userId) continue; // never about yourself
      const prev = byTarget.get(targetId);
      if (prev) {
        prev.count += 1;
        prev.reason = reason;
        prev.at = Math.max(prev.at, m.createdAt);
      } else {
        byTarget.set(targetId, { targetId, targetName: "", reason, count: 1, at: m.createdAt });
      }
    }
    for (const entry of byTarget.values()) {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m && m.authorId === entry.targetId && m.authorName) {
          entry.targetName = m.authorName;
          break;
        }
      }
      if (!entry.targetName) entry.targetName = "Unknown member";
    }
    return [...byTarget.values()].sort((a, b) => b.at - a.at);
  }, [messages, isOwner, space, userId]);

  /** Owner acts on a report: kick = remove + ban (same path as Members). */
  const kickReportTarget = async (targetId: string) => {
    if (!space) return;
    const ok = await kickSpaceUser(space.id, targetId);
    toast[ok ? "success" : "error"](
      ok ? "Kicked and banned — see Removed users to undo" : "Couldn't kick that member",
    );
  };

  // --- @mentions ---------------------------------------------------------
  // There is no member roster in the app — the people who have spoken here
  // ARE the mentionable set. `authorNames` feeds the highlight pattern (all
  // authors, including you), `mentionRoster` the picker (everyone but you).
  const myName = displayName.trim() || "Anonymous";
  const authorNames = useMemo(() => {
    const seen = new Set<string>();
    for (const m of messages) {
      const name = m.authorName?.trim();
      if (name) seen.add(name);
    }
    return [...seen];
  }, [messages]);
  const mentionRoster = useMemo(
    () => authorNames.filter((name) => name.toLowerCase() !== myName.toLowerCase()),
    [authorNames, myName],
  );
  // Compiled once: `@Full Name` when followed by space/punctuation/EOL,
  // longest names first so "Mary Jane" wins over "Mary". Groups add the
  // @everyone broadcast word to the same highlight.
  const mentionPattern = useMemo(() => {
    const parts = authorNames.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!isDirectRoom) parts.push("everyone");
    if (parts.length === 0) return null;
    parts.sort((a, b) => b.length - a.length);
    return new RegExp(`@(?:${parts.join("|")})(?=\\s|[.,!?;:)]|$)`, "i");
  }, [authorNames, isDirectRoom]);
  const mentionMatches = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    // Groups offer "@everyone" ahead of the member names.
    const roster = isDirectRoom ? mentionRoster : ["everyone", ...mentionRoster];
    return roster.filter((name) => name.toLowerCase().includes(q)).slice(0, 6);
  }, [mentionRoster, mentionQuery, isDirectRoom]);

  // Track the "@partial" word before the caret as the user types.
  const updateMentionQuery = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const match = /(^|\s)@([^\s@]*)$/.exec(before);
    // A group can suggest @everyone even before anyone has spoken here.
    const canSuggest = mentionRoster.length > 0 || !isDirectRoom;
    setMentionQuery(match && canSuggest ? (match[2] ?? "") : null);
    setMentionIndex(0);
  };

  // Replace the "@partial" with "@Full Name " and put the caret after it.
  const insertMention = (name: string) => {
    const el = composerRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const after = text.slice(caret);
    const match = /(^|\s)@([^\s@]*)$/.exec(before);
    if (!match) {
      setMentionQuery(null);
      return;
    }
    const at = before.length - match[0].length + (match[1]?.length ?? 0);
    const inserted = `@${name} `;
    setText(before.slice(0, at) + inserted + after);
    setMentionQuery(null);
    const pos = at + inserted.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  // ---- Quick replies ("/shortcut") ----
  const quickReplies = useQuickReplies();

  // One row type for the "/..." popup: built-in commands (/roll, /coin,
  // /pick — they carry a hint) plus the user's own quick replies.
  type QrItem = { id: string; shortcut: string; text: string; hint?: string };

  // Commands and replies matching the "/partial" word before the caret.
  // Commands lead so "/" always offers them first.
  const qrMatches = useMemo(() => {
    if (qrQuery === null) return [];
    const q = qrQuery.toLowerCase();
    const commands: QrItem[] = FUN_COMMAND_SUGGESTIONS.filter((c) => c.shortcut.includes(q)).map(
      (c) => ({ id: c.id, shortcut: c.shortcut, text: c.insert, hint: c.hint }),
    );
    const replies: QrItem[] = quickReplies.filter(
      (reply) => reply.shortcut.includes(q) || reply.text.toLowerCase().includes(q),
    );
    return [...commands, ...replies].slice(0, 6);
  }, [quickReplies, qrQuery]);

  // Track the "/partial" word before the caret as the user types.
  const updateQrQuery = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const match = /(^|\s)\/([^\s/]*)$/.exec(before);
    setQrQuery(match ? (match[2] ?? "") : null);
    setQrIndex(0);
  };

  // Replace the "/partial" with the reply text (commands insert "/roll",
  // "/coin", "/pick …" — submitText turns them into a result chip).
  const insertQuickReply = (reply: { text: string }) => {
    const el = composerRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const after = text.slice(caret);
    const match = /(^|\s)\/([^\s/]*)$/.exec(before);
    if (!match) {
      setQrQuery(null);
      return;
    }
    const at = before.length - match[0].length + (match[1]?.length ?? 0);
    const inserted = `${reply.text} `;
    setText(before.slice(0, at) + inserted + after);
    setQrQuery(null);
    const pos = at + inserted.length;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos, pos);
    });
  };

  const mediaMessages = useMemo(
    // View-once media never browses in the gallery: it exists to be opened
    // once from the chat, not as a persistent thumbnail. A blocked person's
    // media never browses either — the block promise is "hidden everywhere",
    // and `blockedUsers` is read by name so flipping a block re-filters the
    // gallery live instead of waiting for the next refresh.
    () =>
      messages.filter(
        (m) =>
          m.dataUrl && m.kind !== "text" && !m.viewOnce && !isUserBlocked(m.authorId, blockedUsers),
      ),
    [messages, blockedUsers],
  );

  const filteredGallery = useMemo(
    () =>
      activeMediaTab === "all"
        ? mediaMessages
        : mediaMessages.filter((m) => m.kind === activeMediaTab),
    [mediaMessages, activeMediaTab],
  );

  // The storage manager may only count, list and offer to save files still
  // visible to me: hidden/cleared messages are already gone upstream, but a
  // blocked person's files must not be counted, listed or saved here either
  // — same "hidden everywhere" promise as the chat and the gallery.
  const storageMessages = useMemo(
    () => messages.filter((m) => !isUserBlocked(m.authorId, blockedUsers)),
    [messages, blockedUsers],
  );

  const starredMessagesList = useMemo(
    () => messages.filter((m) => starredIds.has(m.id)),
    [messages, starredIds],
  );

  // Server-backed pin: the Space row carries pinned_message_id — resolve it
  // against the loaded messages so pins set on other devices/members show too.
  // The id-comparison keeps state identity stable across 10 s poll refreshes.
  const pinnedId = space?.pinnedMessageId;
  useEffect(() => {
    if (!pinnedId) {
      setPinnedMessage(null);
      return;
    }
    setPinnedMessage((prev) => {
      const found = messages.find((m) => m.id === pinnedId) ?? null;
      return prev?.id === found?.id ? prev : found;
    });
  }, [pinnedId, messages]);

  // "Send later" queue (whole chat list; filtered per space below). The hook
  // sits here because everything after the `if (!space)` return must not run
  // conditionally.
  const scheduledForChat = useScheduled().filter((item) => item.spaceId === space?.id);

  if (!space) {
    return (
      <section className="chat-canvas flex h-full flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
        <button
          type="button"
          onClick={onOpenSidebar}
          className="absolute left-4 top-4 rounded-lg bg-card p-2 md:hidden"
          aria-label="Open spaces"
        >
          <Menu className="size-4" />
        </button>
        <img
          src="/heymama.jpeg"
          srcSet="/heymama-160.webp 160w, /heymama-320.webp 320w, /heymama.jpeg 512w"
          sizes="80px"
          width={80}
          height={80}
          alt="Hey Mama"
          className="size-20 rounded-3xl object-cover shadow-lg glow-ring"
        />
        <div>
          <h2 className="text-lg font-semibold">No Space selected</h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Create a Space to get a random Space Number, or type a friend&apos;s number to join
            their room instantly.
          </p>
        </div>
      </section>
    );
  }

  const handlePollVote = (poll: Message, option: number) => {
    const votePrefix = `${POLL_VOTE_PREFIX}${poll.id}:`;
    const previousVote = [...messages]
      .reverse()
      .find((candidate) => candidate.authorId === userId && candidate.text?.startsWith(votePrefix));
    const current = previousVote?.text
      ? parseVoteIndices(previousVote.text.slice(votePrefix.length))
      : [];
    const pollDef = poll.text ? readPoll(poll.text) : null;
    if (pollDef?.closed) {
      toast.error("This poll is closed — the creator ended voting.");
      return;
    }

    if (pollDef?.multiple) {
      // Multi-answer: toggle this option inside the person's set — the new
      // message supersedes the old one (latest vote per author wins).
      const next = current.includes(option)
        ? current.filter((i) => i !== option)
        : [...current, option].sort((a, b) => a - b);
      if (next.length === 0) {
        // Unchecked the last answer: the vote must disappear entirely,
        // otherwise the previous message would resurrect on the next sync.
        if (previousVote) void deleteMessage(previousVote.id, previousVote.spaceId);
        return;
      }
      const voteText = `${votePrefix}${next.join(",")}`;
      if (previousVote?.text === voteText) return;
      void sendMessage({ spaceId: poll.spaceId, kind: "text", text: voteText }).then((sent) => {
        if (!sent) toast.error("Your poll vote could not be saved. Check your connection.");
      });
      return;
    }

    const voteText = `${votePrefix}${option}`;
    if (previousVote?.text === voteText) return;
    void sendMessage({ spaceId: poll.spaceId, kind: "text", text: voteText }).then((sent) => {
      if (!sent) toast.error("Your poll vote could not be saved. Check your connection.");
    });
  };

  // Creator-only close/reopen: flips a [CLOSED] marker line inside the poll's
  // own text via a regular edit (the server checks author_id on the edit),
  // so every member sees the state change through the normal message sync.
  const handleTogglePollClose = async (poll: Message) => {
    if (poll.authorId !== userId || !poll.text) return;
    const def = readPoll(poll.text);
    if (!def) return;
    const lines = poll.text.split("\n");
    const next = def.closed
      ? lines.filter((line) => line.trim() !== POLL_CLOSED_MARKER)
      : [lines[0] ?? "", POLL_CLOSED_MARKER, ...lines.slice(1)];
    const ok = await editMessage(poll.id, poll.spaceId, next.join("\n"));
    if (!ok) toast.error("Could not update the poll. Check your connection.");
  };

  // Tic-tac-toe: the card is a marker message; joins and moves are hidden
  // marker messages keyed by the card's id — the same trick poll votes use,
  // so the normal message sync plays the whole game with zero server changes.
  const handleGameAction = (action: "join" | "move" | "rematch", card: Message, cell?: number) => {
    if (readOnlyForMe) return;
    let text: string;
    if (action === "join") {
      text = joinMessageText(card.id);
    } else if (action === "rematch") {
      text = gameCardText();
    } else {
      if (typeof cell !== "number" || !Number.isInteger(cell) || cell < 0 || cell > 8) return;
      text = moveMessageText(card.id, cell);
    }
    void sendMessage({ spaceId: card.spaceId, kind: "text", text }).then((sent) => {
      if (!sent) toast.error("Your move could not be sent. Check your connection.");
    });
  };

  /** Attach → "Play a game": drops a fresh Tic-tac-toe card into the chat. */
  const handleStartGame = async () => {
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    if (!space?.id) return;
    const ok = await sendMessage({ spaceId: space.id, kind: "text", text: gameCardText() });
    if (!ok) {
      toast.error("Couldn't start the game. Check your connection.");
      return;
    }
    if (isOffline()) toast.info("Game saved offline — will post on reconnect");
    else toast.success("Tic-tac-toe started — waiting for someone to join");
  };

  /** Attach → "Word battle": drops today's word card into the chat. */
  const handleStartWordBattle = async () => {
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    if (!space?.id) return;
    const ok = await sendMessage({ spaceId: space.id, kind: "text", text: wordCardText() });
    if (!ok) {
      toast.error("Couldn't start the game. Check your connection.");
      return;
    }
    if (isOffline()) toast.info("Game saved offline — will post on reconnect");
    else toast.success("Word battle started — everyone gets today's word");
  };

  // Word battle: guesses are hidden marker messages keyed by the card's id
  // — the same trick poll votes and game moves use, zero server changes.
  const handleWordGuess = (card: Message, guess: string) => {
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    const word = guess.trim().toLowerCase();
    if (!/^[a-z]{5}$/.test(word)) return;
    void sendMessage({
      spaceId: card.spaceId,
      kind: "text",
      text: guessMessageText(card.id, word),
    }).then((sent) => {
      if (!sent) toast.error("Your guess could not be sent. Check your connection.");
    });
  };

  /**
   * Attach → "Watch together": turns the YouTube link in the composer into
   * a card. Both sides tap ▶ on the card to open the synced player.
   */
  const handleStartWatch = async () => {
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    if (!space?.id) return;
    const url = findWatchUrl(text);
    if (!url) {
      toast.error("Paste a YouTube link first", {
        description: "Copy the link into the message box, then tap Watch together.",
      });
      return;
    }
    const ok = await sendMessage({ spaceId: space.id, kind: "text", text: watchCardText(url) });
    if (!ok) {
      toast.error("Couldn't start watching. Check your connection.");
      return;
    }
    // The link became the card — clear the composer only when that was all
    // it held, so any other half-typed text survives.
    setText((value) => {
      const rest = value.replace(url, "").trim();
      return rest ? value.replace(url, "") : "";
    });
    if (isOffline()) toast.info("Watch card saved offline — will post on reconnect");
    else toast.success("Watch together started — tap ▶ Watch on the card");
  };

  /** ▶ on a watch card: open the synced player for that card's video. */
  const openWatchPlayer = (card: Message) => {
    const parsed = readWatch(card.text);
    if (parsed) setWatchVideoId(parsed.videoId);
  };

  /** Attach → "Draw & Guess": drops a Pictionary card into the chat. */
  const handleStartDrawGuess = async () => {
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    if (!space?.id) return;
    const ok = await sendMessage({ spaceId: space.id, kind: "text", text: drawGuessCardText() });
    if (!ok) {
      toast.error("Couldn't start the game. Check your connection.");
      return;
    }
    if (isOffline()) toast.info("Game saved offline — will post on reconnect");
    else toast.success("Draw & Guess started — tap Play to draw or guess");
  };

  /** 🎨 on a game card: open the live Pictionary modal. */
  const openDrawGuess = (card: Message) => setDrawGuessCard(card);

  // Call finished (reported by InAppCall, caller side, once per call): drop
  // a WhatsApp-style call row into the chat. Silent send — no chime, and a
  // failed send simply means no row appears.
  const handleCallEnded = (info: { mode: "voice" | "video"; seconds: number }) => {
    if (!space?.id || readOnlyForMe) return;
    void sendMessage({
      spaceId: space.id,
      kind: "text",
      text: `${CALL_LOG_PREFIX}${info.mode}:${info.seconds}`,
    });
  };

  const push = async (
    kind: MediaKind,
    extra: Partial<Omit<Message, "id" | "createdAt" | "authorId" | "authorName">>,
  ) => {
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return false;
    }
    const offline = isOffline();
    const ok = await sendMessage({ spaceId: space.id, kind, ...extra });
    if (ok) {
      if (offline) {
        toast.info("Saved offline — will send when you reconnect");
      } else {
        playChime("send", mutedSound || !soundEffectsEnabled);
      }
    } else {
      sendFailureToast();
    }
    return ok;
  };

  const sendFailureToast = () => {
    if (isOffline()) {
      toast.error("You're offline — files and media need a connection");
      return;
    }
    const reason = getLastSendError();
    if (reason === "SLOW_MODE") {
      // Gap #13: seed the countdown from the server's remaining seconds.
      const wait = Math.max(1, getLastSendSlowWait() || 1);
      setSlowUntil({ spaceId: space.id, until: Date.now() + wait * 1000 });
      toast.error("Slow mode", {
        description: `Wait ${wait}s before sending the next message.`,
      });
      return;
    }
    if (reason === "SPACE_READ_ONLY") {
      toast.error("Read-only room", {
        description: "Only the host can post here.",
      });
      return;
    }
    if (reason === "SPACE_USER_BANNED") {
      toast.error("You were removed", {
        description: "The host removed this ID from the Space.",
      });
      leaveSpace(space.id);
      return;
    }
    if (reason === "SPACE_LOCKED") {
      toast.error("Room is locked", {
        description: "The host locked this room.",
      });
      return;
    }
    if (reason === "VIEW_ONCE_UNAVAILABLE") {
      // Only a view-once send carries p_view_once, so a "function not found"
      // can only mean this migration hasn't landed yet — name the real fix.
      toast.error("View-once isn't enabled on the server yet", {
        description: "Apply the latest database migration, then resend.",
      });
      return;
    }
    toast.error("Message failed to send — check your connection");
  };

  const loadBans = async () => {
    setBansLoading(true);
    try {
      setBans(await getSpaceBans(space.id));
    } finally {
      setBansLoading(false);
    }
  };

  const submitText = async () => {
    const value = text.trim();
    if (!value) return;
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    // Gap #13: countdown still running — the button is disabled too, but
    // Enter can land in the same tick the window closes.
    if (slowRemaining > 0) {
      toast.error("Slow mode", {
        description: `Wait ${slowRemaining}s before sending the next message.`,
      });
      return;
    }
    // Single-flight: a second Enter (or send click) while the first send is
    // still on the wire would duplicate the message. The ref trips
    // synchronously — React state would still read stale in the same tick —
    // and the state below drives the send button's spinner.
    if (sendBusyRef.current) return;
    sendBusyRef.current = true;
    setSending(true);
    // Replying means you've caught up — the away strip has done its job.
    setAwaySummary(null);
    try {
      if (presenceChannelRef.current) {
        void presenceChannelRef.current.send({
          type: "broadcast",
          event: "typing-stop",
          payload: { name: displayName.trim() || "Anonymous", userId },
        });
      }

      if (editing) {
        // Preserve the original reply quote (Edit box shows body only). New
        // replies keep their relation in the reply_to column, which a text edit
        // doesn't touch — only legacy messages whose relation lives in the text
        // marker need it re-emitted alongside the edited body.
        const originalQuote =
          editing.text?.startsWith(QUOTE_PREFIX) && editing.text.includes("\n")
            ? editing.text.slice(0, editing.text.indexOf("\n"))
            : null;
        const bodyToSave = originalQuote ? `${originalQuote}\n${value}` : value;
        const savedText =
          editing.threadFromMarker && editing.threadParentId
            ? `${bodyToSave}${THREAD_MARKER}${editing.threadParentId}`
            : bodyToSave;
        const updated = await editMessage(editing.id, space.id, savedText);
        if (updated) {
          setText("");
          setEditing(null);
          setReplyTo(null);
        } else {
          toast.error("Message could not be edited");
        }
        return;
      }
      // The reply relation rides in the reply_to column — no more
      // `> Replying to @...` prefix line in the text (legacy messages still
      // render their old prefix through MessageBubble's quote fallback).
      // Fun commands (/roll, /coin, /pick …) go out as a result chip; an
      // invalid one ("/pick" alone) stays literal text instead of vanishing.
      const funResult = parseFunCommandInput(value);
      const ok = await sendMessage({
        spaceId: space.id,
        kind: "text",
        text: funResult ? encodeFunResult(funResult) : value,
        ...(replyTo && { replyToId: replyTo.id }),
      });
      if (ok) {
        const queued = isOffline();
        // Gap #13: the server accepted this send — start my window locally
        // so the countdown matches what the next attempt will hit.
        const slowSec = space.slowModeSeconds ?? 0;
        if (!queued && !isOwner && slowSec > 0) {
          setSlowUntil({ spaceId: space.id, until: Date.now() + slowSec * 1000 });
        }
        setText("");
        setReplyTo(null);
        if (queued) {
          toast.info("Saved offline — will send when you reconnect");
        } else {
          playChime("send", mutedSound || !soundEffectsEnabled);
          offerUndoSend(ok, space.id);
        }
      } else if (!isOffline()) {
        sendFailureToast();
      } else {
        toast.error("You're offline — message not sent");
      }
    } finally {
      sendBusyRef.current = false;
      setSending(false);
    }
  };

  const createPoll = async () => {
    if (!pollQuestion.trim()) {
      toast.error("Please enter a poll question");
      return;
    }
    const validOptions = pollOptions.filter((o) => o.trim().length > 0);
    if (validOptions.length < 2) {
      toast.error("Please add at least 2 options for the poll");
      return;
    }

    // Quiz: the marked row must survive the empty-option filter above, so
    // translate the raw index into the rank the sent poll will display.
    let correctRank: number | null = null;
    if (pollQuiz) {
      const keptRanks: number[] = [];
      pollOptions.forEach((opt, idx) => {
        if (opt.trim()) keptRanks.push(idx);
      });
      const rank = pollCorrect === null ? -1 : keptRanks.indexOf(pollCorrect);
      if (rank < 0) {
        toast.error("Tap which option is the right answer");
        return;
      }
      correctRank = rank;
    }

    const pollText =
      `📊 **POLL: ${pollQuestion.trim()}**\n` +
      (pollMultiple ? `${POLL_MULTIPLE_MARKER}\n` : "") +
      (pollAnonymous ? `${POLL_ANONYMOUS_MARKER}\n` : "") +
      (correctRank !== null ? `${quizMarker(correctRank)}\n` : "") +
      validOptions.map((opt, i) => `${i + 1}. ${opt.trim()}`).join("\n");
    const ok = await sendMessage({ spaceId: space.id, kind: "text", text: pollText });
    if (ok) {
      const queued = isOffline();
      setShowPollModal(false);
      setPollQuestion("");
      setPollOptions(["", ""]);
      setPollMultiple(false);
      setPollAnonymous(false);
      setPollQuiz(false);
      setPollCorrect(null);
      if (queued) {
        toast.info("Poll saved offline — will post on reconnect");
      } else {
        toast.success("Poll created!");
        playChime("send", mutedSound || !soundEffectsEnabled);
      }
    } else {
      toast.error(isOffline() ? "You're offline — poll not saved" : "Couldn't create poll");
    }
  };

  /** Human "when" line for an event: "25 Dec 2026, 7:00 PM" (time optional). */
  const formatEventWhen = (dateStr: string, timeStr: string) => {
    const [y, m, d] = dateStr.split("-").map(Number);
    if (!y || !m || !d) return "";
    const day = new Date(y, m - 1, d).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    if (!timeStr) return day;
    const [hh, mm] = timeStr.split(":").map(Number);
    const withTime = new Date(y, m - 1, d, hh ?? 0, mm ?? 0);
    return `${day}, ${withTime.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  };

  const createEvent = async () => {
    const title = pollQuestion.trim();
    if (!title) {
      toast.error("Please enter an event title");
      return;
    }
    if (!eventDate) {
      toast.error("Please pick a date for the event");
      return;
    }
    const place = eventPlace.trim();
    const question = `📅 ${title} · ${formatEventWhen(eventDate, eventTime)}${
      place ? ` · ${place}` : ""
    }`;
    // Same wire format as a poll — flagged with [EVENT] and shipping the
    // three fixed RSVP tokens, which every language translates on render.
    const eventText =
      `📊 **POLL: ${question}**\n` +
      `${EVENT_MARKER}\n` +
      EVENT_RSVP_OPTIONS.map((opt, i) => `${i + 1}. ${opt}`).join("\n");
    const ok = await sendMessage({ spaceId: space.id, kind: "text", text: eventText });
    if (ok) {
      const queued = isOffline();
      setShowPollModal(false);
      setEventMode(false);
      setPollQuestion("");
      setEventDate("");
      setEventTime("");
      setEventPlace("");
      if (queued) {
        toast.info("Event saved offline — will post on reconnect");
      } else {
        toast.success("Event created!");
        playChime("send", mutedSound || !soundEffectsEnabled);
      }
    } else {
      toast.error(isOffline() ? "You're offline — event not saved" : "Couldn't create event");
    }
  };

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files) return;
    // One batch at a time: a second pick mid-upload would interleave the
    // two batches and scramble the progress chip below.
    if (filesBusyRef.current) {
      toast.info("Still sending the previous files…");
      return;
    }
    filesBusyRef.current = true;
    try {
      await sendPickedFiles(files);
    } catch (error) {
      // Per-file failures already toast inside sendPickedFiles, but anything
      // that escapes it (validation blowing up while reading the bytes) would
      // otherwise become an unhandled rejection on the fire-and-forget call
      // sites, or be silently swallowed by a bare `.catch(() => undefined)`.
      console.error("file send failed", error);
      toast.error("Couldn't send one of those files", {
        description: "Something went wrong reading it. Check the file and try again.",
      });
    } finally {
      filesBusyRef.current = false;
      setAttachProgress(null);
    }
  };

  /** Pack sticker (or doodle-as-sticker) → PNG File → the exact same path
   *  as a photo: validation, upload, progress chip and offline queue. */
  const sendSticker = async (id: string) => {
    const file = await stickerFile(id);
    if (!file) {
      toast.error("Couldn't create the sticker");
      return;
    }
    setShowStickers(false);
    void handleFiles([file]);
  };

  /** Only one floating panel (stickers / games / soundboard) at a time —
   *  they all live in the same corner and would otherwise stack. */
  const openSidePanel = (panel: "stickers" | "games") => {
    setShowSoundboard(false);
    setShowStickers(panel === "stickers");
    setShowGamesPanel(panel === "games");
  };

  const toggleSoundboard = () => {
    const next = !showSoundboard;
    setShowSoundboard(next);
    if (next) {
      setShowStickers(false);
      setShowGamesPanel(false);
    }
  };

  /** The upload loop itself — wrapped by handleFiles' guard and progress. */
  const sendPickedFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    // View-once arms ONE gesture: snapshot it so a later attach in the same
    // batch can't silently reuse it. The visible toggle is only cleared once
    // a file actually goes out as view-once (arming then picking a document
    // must not silently disarm).
    let armViewOnce = viewOnce;
    let index = 0;
    // Live byte progress for the chip's bar: merges into whatever file the
    // chip currently shows (the set below starts each file fresh).
    const reportUpload = (loaded: number, size: number) => {
      setAttachProgress((prev) => (prev ? { ...prev, loaded, size } : prev));
    };
    for (const file of list) {
      index++;
      // "Sending photo 2 of 5…" chip above the composer while this file goes.
      setAttachProgress({
        current: index,
        total: list.length,
        label: file.type.startsWith("image/")
          ? "photo"
          : file.type.startsWith("video/")
            ? "video"
            : "file",
      });
      const rawName = file.name || `pasted-image-${Date.now()}.png`;
      // Safety gate FIRST: executables, scripts, HTML/SVG and content that
      // doesn't match its extension are refused with no inline fallback.
      const verdict = await validateUserFile(file, rawName, file.type);
      if (!verdict.ok) {
        toast.error(`Blocked ${rawName}`, { description: verdict.error });
        continue;
      }
      const { kind, safeName, mime } = verdict;
      // View-once is a photo/video feature (the server enforces the same
      // rule) — the arm is consumed by the first media file of this gesture.
      const useViewOnce = armViewOnce && (kind === "image" || kind === "video");
      if (useViewOnce) armViewOnce = false;
      try {
        // View-once and images are the two paths that must read the payload
        // up front: view-once travels INLINE (it is never uploaded), and
        // images are re-encoded to JPEG before they leave the composer.
        // Documents and audio skip straight to the upload below.
        if (useViewOnce) {
          // View-once travels INLINE inside the message row (E2E sealed) and
          // is never uploaded to the public bucket — that is what makes
          // "then it's gone" real. Refuse oversize BEFORE sending rather
          // than failing after encryption.
          const dataUrl = await readFileAsDataUrl(file);
          // Big images arrive as JPEG here; trust the payload's own MIME so
          // the sealed message is labelled with what it actually contains.
          const payloadMime = kind === "image" ? dataUrlMimeType(dataUrl) || mime : mime;
          const outName =
            payloadMime === mime ? safeName : withMimeExtension(safeName, payloadMime);
          if (dataUrl.length > MAX_INLINE_DATA_URL_CHARS) {
            toast.error("Too large for view-once", {
              description:
                "View-once media travels inside the message — send a smaller photo or video.",
            });
            continue;
          }
          const sent = await push(kind, {
            dataUrl,
            fileName: outName,
            fileSize: file.size,
            mimeType: payloadMime,
            viewOnce: true,
          });
          // Only a successful send disarms the toggle — a failed one keeps it
          // armed so the user can just retry instead of re-arming by hand.
          if (sent) setViewOnce(false);
          continue;
        }

        if (kind === "image") {
          // readFileAsDataUrl re-encodes images over 800 KB to JPEG, so the
          // payload can stop matching the picker's extension/MIME. Store it
          // under the format it ACTUALLY is: Storage's magic-byte check
          // refuses a .png whose bytes are JPEG, which silently degraded good
          // photos to a big inline copy instead of a Storage object.
          const dataUrl = await readFileAsDataUrl(file);
          const payloadMime = dataUrlMimeType(dataUrl) || mime;
          const outName =
            payloadMime === mime ? safeName : withMimeExtension(safeName, payloadMime);
          const blob = await dataUrlToBlob(dataUrl);
          let remoteUrl: string | null = null;
          let outSize = file.size;
          if (blob) {
            outSize = blob.size;
            const up = await uploadAttachment(space.code, blob, outName, payloadMime, reportUpload);
            if (up.ok) remoteUrl = up.url;
            else if (up.reason === "rejected") {
              // Never fall back to inline for refused bytes — that would
              // store exactly what validation just turned away.
              toast.error(`Couldn't send ${outName}`, { description: up.error });
              continue;
            }
          }
          await push(kind, {
            dataUrl: remoteUrl ?? dataUrl,
            fileName: outName,
            fileSize: outSize,
            mimeType: payloadMime,
          });
          continue;
        }

        // Documents & audio: upload the ORIGINAL bytes straight from disk.
        // Decoding a 10 MB PDF into a 13 MB base64 string only to throw it
        // away when Storage succeeds is pure waste — build the inline copy
        // for the fallback only when the bucket is actually unreachable.
        const up = await uploadAttachment(space.code, file, safeName, mime, reportUpload);
        if (up.ok) {
          await push(kind, {
            dataUrl: up.url,
            fileName: safeName,
            fileSize: file.size,
            mimeType: mime,
          });
          continue;
        }
        if (up.reason === "rejected") {
          // Never fall back to inline for refused bytes — that would store
          // exactly what validation just turned away.
          toast.error(`Couldn't send ${safeName}`, { description: up.error });
          continue;
        }
        // Storage is unreachable (offline / bucket down): inline the file so
        // the send still goes through, but only if it fits the server's cap.
        const inline = await readFileAsDataUrl(file);
        if (inline.length > MAX_INLINE_DATA_URL_CHARS) {
          toast.error(`Couldn't send ${safeName}`, {
            description:
              "File storage is unavailable and this file is too large to send inline. Try again once you're back online.",
          });
          continue;
        }
        await push(kind, {
          dataUrl: inline,
          fileName: safeName,
          fileSize: file.size,
          mimeType: mime,
        });
      } catch {
        toast.error(`Couldn't read ${safeName}`);
      }
    }
  };

  /**
   * Opens view-once media: the consume RPC records THIS user as a viewer
   * server-side FIRST (so the payload can never be shown again from any
   * device), and only then is the local copy revealed — one time, with no
   * download and no filters.
   */
  const handleOpenViewOnce = async (m: Message) => {
    if (openingViewOnce) return; // one consume at a time — no double-tap races
    setOpeningViewOnce(true);
    try {
      const result = await consumeViewOnce(space.id, m.id);
      if (result.status === "opened") {
        openLightbox(result.url, true, m.kind === "video");
      } else if (result.status === "already") {
        toast.error("Already viewed", {
          description: "View-once media can only be opened one time.",
        });
      } else {
        toast.error("Couldn't open this", {
          description: "The room didn't confirm the view — check your connection and try again.",
        });
      }
    } finally {
      setOpeningViewOnce(false);
    }
  };

  // Lets users copy an image (screenshot, browser image, file) and paste it
  // straight into the composer. Copied web images often appear only as
  // clipboard items (not files), so both sources are checked. Plain-text
  // pastes fall through to the default behavior untouched.
  const handleComposerPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboard = e.clipboardData;
    if (!clipboard) return;
    const seen = new Set<string>();
    const pasted: File[] = [];
    const addFile = (f: File | null) => {
      if (!f) return;
      // clipboard.files and clipboard.items can describe the SAME file with
      // different object identities — dedupe by content key, not reference.
      const key = `${f.name}|${f.size}|${f.lastModified}|${f.type}`;
      if (seen.has(key)) return;
      seen.add(key);
      pasted.push(f);
    };
    if (clipboard.files && clipboard.files.length > 0) {
      Array.from(clipboard.files).forEach(addFile);
    }
    if (clipboard.items) {
      for (const item of Array.from(clipboard.items)) {
        if (item.kind === "file") addFile(item.getAsFile());
      }
    }
    if (pasted.length === 0) return;
    e.preventDefault();
    toast.info(`Sending pasted ${pasted.length === 1 ? "image" : `${pasted.length} files`}...`);
    void handleFiles(pasted);
  };

  // --- Drag & drop (desktop convenience) --------------------------------
  // Dropping files onto the chat goes through the exact same validated path
  // as the attach button and paste — the click-to-attach buttons are
  // untouched. Only drags carrying files are intercepted, so dragging text
  // or a link still behaves like the browser default.
  const dragHasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

  const handleDragEnter = (e: DragEvent) => {
    if (!dragHasFiles(e) || readOnlyForMe) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const handleDragOver = (e: DragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (e: DragEvent) => {
    if (dragDepthRef.current === 0) return;
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const handleDropOnChat = (e: DragEvent) => {
    if (!dragHasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    if (readOnlyForMe) return; // read-only space: no sending by any path
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    toast.info(`Sending ${files.length === 1 ? "dropped file" : `${files.length} files`}...`);
    void handleFiles(files).catch(() => undefined);
  };

  // --- Send later --------------------------------------------------------
  const openScheduleMenu = () => {
    // Sensible default: one hour from now, rounded to the minute.
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setSeconds(0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    setScheduleAt(
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`,
    );
    // Every popup opens as a plain one-shot; repeating is a deliberate pick.
    setScheduleRepeat("once");
    setShowScheduleMenu(true);
  };

  const handleScheduleMessage = () => {
    const body = text.trim();
    if (!body || !space) return;
    const when = new Date(scheduleAt).getTime();
    if (!Number.isFinite(when) || when <= Date.now()) {
      toast.error("Pick a time in the future.");
      return;
    }
    if (when > Date.now() + 365 * 24 * 60 * 60 * 1000) {
      toast.error("Pick a time within the next year.");
      return;
    }
    scheduleMessage({
      spaceId: space.id,
      text: body,
      at: when,
      ...(scheduleRepeat !== "once" ? { repeat: scheduleRepeat } : {}),
    });
    setText("");
    setShowScheduleMenu(false);
    setScheduleAt("");
    setScheduleRepeat("once");
    toast.success(
      scheduleRepeat === "once"
        ? `Message scheduled for ${formatScheduleTime(when)}`
        : `🔁 ${repeatLabel(scheduleRepeat)} — first one ${formatScheduleTime(when)}`,
    );
  };

  const handleP2PFileShare = async (files: FileList | File[] | null) => {
    if (!files || !space) return;
    for (const file of Array.from(files)) {
      // Same safety gate as server uploads: P2P receivers download and open
      // these files, so executables/scripts/HTML are refused up front.
      const verdict = await validateUserFile(file, file.name, file.type);
      if (!verdict.ok) {
        toast.error(`Blocked ${file.name}`, { description: verdict.error });
        continue;
      }
      const transferId = `p2p_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const sender = createP2PSender(transferId, file, userId);
      void sender.start();

      // Hybrid reliability: pure P2P dies the moment the sender closes the
      // tab, so also stash a server-side backup copy when the file fits.
      // The chat message carries it as `dataUrl`; receivers download from the
      // server when the sender is offline, and use live P2P otherwise.
      // Large files that don't fit still send P2P-only with a keep-tab warning.
      // (uploadAttachment re-validates and stores the canonical MIME.)
      let backupUrl: string | undefined;
      if (file.size <= MAX_BYTES) {
        try {
          toast.info(`Uploading backup copy of ${verdict.safeName}...`, {
            description: "So it stays downloadable even if you go offline.",
          });
          const up = await uploadAttachment(space.code, file, verdict.safeName, verdict.mime);
          backupUrl = up.ok ? up.url : undefined;
        } catch {
          backupUrl = undefined;
        }
      }

      await push("p2p_file", {
        p2pTransferId: transferId,
        p2pFileName: verdict.safeName,
        p2pFileSize: file.size,
        p2pMimeType: verdict.mime,
        ...(backupUrl !== undefined && { dataUrl: backupUrl }),
        text: `⚡ P2P Direct Stream: ${verdict.safeName} (${formatBytes(file.size)})`,
      });
      if (backupUrl) {
        toast.success(`Shared ${verdict.safeName}!`, {
          description: "Live P2P + server backup — stays downloadable if you leave.",
        });
      } else {
        toast.success(`Started P2P Direct Share for ${verdict.safeName}!`, {
          description:
            file.size > MAX_BYTES
              ? "Too large for server backup — keep this tab open until they accept, or the file is lost."
              : "Live P2P stream — keep this tab open until they accept.",
        });
      }
    }
  };

  /** Turn voice typing off (used by the button, Escape and cleanup). */
  const stopDictation = () => {
    dictationRef.current?.stop();
    dictationRef.current = null;
    setDictating(false);
  };

  /** Speak instead of type: phrases append straight into the composer. */
  const toggleDictation = () => {
    if (dictating) {
      stopDictation();
      return;
    }
    if (recording) {
      toast.error("Stop the voice note first, then use voice typing.");
      return;
    }
    if (!dictationSupported()) {
      toast.error("Voice typing isn't supported in this browser", {
        description: "Try Chrome, Edge or Safari.",
      });
      return;
    }
    const session = createDictation({
      onFinal: (chunk) => {
        const clean = chunk.trim();
        if (!clean) return;
        setText((prev) => (prev ? `${prev.replace(/\s+$/, "")} ${clean}` : clean));
      },
      onEnd: () => {
        dictationRef.current = null;
        setDictating(false);
      },
      onError: (message) => {
        if (message) toast.error(message);
      },
    });
    if (!session) {
      toast.error("Voice typing isn't available in this browser.");
      return;
    }
    dictationRef.current = session;
    setDictating(true);
    session.start();
    toast.success("Voice typing on — speak, your words appear in the message box.");
  };

  const toggleRecording = async () => {
    // One microphone at a time: dictation yields to a voice note.
    if (dictating) stopDictation();
    if (recording) {
      recorderRef.current?.stop();
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      setRecording(false);
      return;
    }
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices) {
      audioInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType });
        const rawMime = blob.type || "audio/webm";
        const baseMime = rawMime.split(";")[0]?.trim().toLowerCase() || "audio/webm";
        // Recorder output is generated locally (not an attacker file), but it
        // still goes through validation: give it a proper extension + check size.
        const voiceName = baseMime.includes("mp4") ? "Voice note.m4a" : "Voice note.webm";
        void (async () => {
          const verdict = await validateUserFile(blob, voiceName, baseMime);
          if (!verdict.ok) {
            toast.error("Voice note couldn't be saved", { description: verdict.error });
            return;
          }
          // Prefer Supabase Storage; fall back to inline data when unavailable.
          // Long recordings are worth a live % on a toast (small ones finish
          // too fast to notice — skip the flicker).
          const showVoiceProgress = blob.size > 300_000;
          const voiceToastId = "voice-note-upload";
          if (showVoiceProgress) toast.loading("Uploading voice note… 0%", { id: voiceToastId });
          const up = await uploadAttachment(
            space.code,
            blob,
            verdict.safeName,
            verdict.mime,
            showVoiceProgress
              ? (loaded, size) => {
                  toast.loading(`Uploading voice note… ${uploadPercent(loaded, size)}%`, {
                    id: voiceToastId,
                  });
                }
              : undefined,
          );
          if (showVoiceProgress) toast.dismiss(voiceToastId);
          const url = up.ok ? up.url : null;
          if (url) {
            void push("audio", {
              dataUrl: url,
              fileName: verdict.safeName,
              fileSize: blob.size,
              mimeType: verdict.mime,
            });
            return;
          }
          const reader = new FileReader();
          reader.onload = () =>
            push("audio", {
              dataUrl: String(reader.result),
              fileName: verdict.safeName,
              fileSize: blob.size,
              mimeType: verdict.mime,
            });
          reader.readAsDataURL(blob);
        })();
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setRecordSecs(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSecs((s) => s + 1);
      }, 1000);
    } catch {
      // Permission denied / no mic: say why instead of silently opening
      // the file picker as if nothing went wrong.
      toast.info("Microphone unavailable", {
        description: "Allow microphone access to record, or pick an audio file instead.",
      });
      audioInputRef.current?.click();
    }
  };

  const handleShareLocation = () => {
    // Bail before the GPS prompt: `push` would reject this anyway, but the user
    // should not be asked for location permission just to see "read-only room".
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    if (typeof window === "undefined" || !navigator.geolocation) {
      toast.error("Location is not supported on this device");
      return;
    }
    toast.info("Acquiring GPS location...");

    const sendPosition = (pos: GeolocationPosition) => {
      // `push` reports every failure itself (read-only, offline, send error)
      // and resolves false, so only confirm when the message really went out —
      // otherwise a failed share showed an error toast AND "Location shared!".
      void push("location", {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        locationName: "Current GPS Location",
      }).then((sent) => {
        if (sent && !isOffline()) toast.success("Location shared!");
      });
    };

    const failFinal = (err: GeolocationPositionError) => {
      if (err.code === 1) {
        toast.error("Location permission denied", {
          description: "Allow location for this app in system settings, then try again.",
        });
      } else if (err.code === 3) {
        toast.error("Location timed out", {
          description: "Move somewhere with a clearer GPS signal and try again.",
        });
      } else {
        toast.error(`Location unavailable: ${err.message || "try again outdoors"}`);
      }
    };

    // High accuracy first (GPS); on timeout/unavailable retry with cached
    // low-power fix so indoor users still get a working share.
    navigator.geolocation.getCurrentPosition(
      sendPosition,
      (err) => {
        if (err.code === 1) {
          failFinal(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(sendPosition, failFinal, {
          enableHighAccuracy: false,
          timeout: 20000,
          maximumAge: 120000,
        });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const handleStartLiveLocation = (durationMs: number | null) => {
    setShowLivePicker(false);
    if (readOnlyForMe) {
      toast.error("Read-only room", { description: "Only the host can post here." });
      return;
    }
    toast.info("Acquiring GPS location...");
    const endsAt = durationMs === null ? null : Date.now() + durationMs;
    void startLiveLocation(space.id, endsAt).then((result) => {
      if (result.ok) {
        toast.success("Live location started", {
          description:
            endsAt === null
              ? "It keeps moving until you stop it."
              : `It keeps moving until ${formatClockTime(endsAt)}.`,
        });
        return;
      }
      if (result.code === "denied") {
        toast.error("Location permission denied", {
          description: "Allow location for this app in system settings, then try again.",
        });
        return;
      }
      if (result.code === "unavailable") {
        toast.error("Couldn't get your location", {
          description: "Try again in a moment.",
        });
        return;
      }
      sendFailureToast();
    });
  };

  const playFX = (name: string) => {
    if (!soundEffectsEnabled || mutedSound) return;
    try {
      const ctx = getSharedAudioCtx();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (name === "cheer") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.3);
      } else if (name === "airhorn") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(300, ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(500, ctx.currentTime + 0.15);
      } else if (name === "party") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2);
      } else if (name === "chime") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(2093, ctx.currentTime + 0.3);
      } else {
        osc.type = "square";
        osc.frequency.setValueAtTime(600, ctx.currentTime);
      }

      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);

      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } catch {
      /* ignore audio error */
    }
  };

  const sendSoundFX = (label: string, fxName: string) => {
    playFX(fxName);
    void push("text", { text: `🔊 [Soundboard FX]: ${label}` });
    setShowSoundboard(false);
  };

  const typingArray = typingIndicatorsEnabled ? [...typingUsers.values()] : [];
  const otherMembers = activeMembers.filter((m) => m.userId !== userId);
  const otherMemberNames = [...new Set(otherMembers.map((m) => m.name))];

  // Owner's kick roster: DISPLAY NAMES ONLY — unique identity codes are never
  // rendered, typed, or needed to moderate. Built from everyone who has spoken
  // here (so offline members are listable) overlaid with live presence names;
  // already-removed users drop out of the roster via the bans list below but
  // stay in the name map so "Removed users" can label them by name too.
  const memberNamesById = (() => {
    const byId = new Map<string, string>();
    for (const m of messages) {
      if (m.authorId && m.authorId !== userId) {
        byId.set(m.authorId, m.authorName.trim() || "Member");
      }
    }
    for (const m of activeMembers) {
      if (m.userId && m.userId !== userId && m.name.trim()) {
        byId.set(m.userId, m.name.trim());
      }
    }
    return byId;
  })();
  const memberList = [...memberNamesById.entries()]
    .filter(([id]) => !bans.some((b) => b.userId === id))
    .map(([id, name]) => ({ userId: id, name }));

  // Chat info (gap K): exactly one other person → a 1:1-style room, so
  // the info screen can offer Block/Unblock for them. blockedUsers is read
  // here so flipping a block re-renders the dialog row immediately.
  const directPartner = memberList.length === 1 && memberList[0] ? memberList[0] : null;
  const partnerBlocked = Boolean(directPartner && blockedUsers[directPartner.userId]);
  // Blocked people's photos don't count either — the "Shared media" number
  // must match what the gallery actually shows (same filter, live re-render).
  const mediaCount = messages.filter(
    (m) => (m.kind === "image" || m.kind === "video") && !isUserBlocked(m.authorId, blockedUsers),
  ).length;

  // Gap L: live "online" comes from the presence channel; the fallback is
  // the server stamp fetched by the heartbeat readers above.
  const partnerOnline = Boolean(
    directPartner && otherMembers.some((m) => m.userId === directPartner.userId),
  );
  const partnerSeenAt = directPartner ? lastSeenMap[directPartner.userId] : undefined;

  // Abandonment guard: alone in a room nobody else has joined yet.
  const aloneInSpace = Boolean(spaceCode) && membersReady && otherMemberNames.length === 0;
  const showSoloTip = aloneInSpace && !searchQuery && !soloTipDismissed.includes(spaceCode ?? "");

  const getWallpaperStyle = () => {
    // A custom picture wins over every pattern style.
    if (customWallpaper) {
      return {
        backgroundImage: `linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.35)), url("${customWallpaper}")`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      };
    }
    if (wallpaper === "dots") {
      return {
        backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)",
        backgroundSize: "16px 16px",
      };
    }
    if (wallpaper === "grid") {
      return {
        backgroundImage:
          "linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)",
        backgroundSize: "24px 24px",
      };
    }
    if (wallpaper === "cosmic") {
      return {
        backgroundImage: "radial-gradient(circle at 50% 50%, var(--primary) 0%, transparent 70%)",
        opacity: 0.15,
      };
    }
    return {};
  };

  const getPhotoFilterStyle = () => {
    if (activePhotoFilter === "grayscale") return "grayscale(100%)";
    if (activePhotoFilter === "sepia") return "sepia(100%)";
    if (activePhotoFilter === "vintage") return "sepia(50%) contrast(120%) brightness(90%)";
    if (activePhotoFilter === "neon") return "saturate(200%) contrast(130%)";
    return "none";
  };

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.length;

  if (isLocked) {
    return (
      <section className="chat-canvas flex h-full flex-1 flex-col items-center justify-center p-6 text-center">
        <div className="w-full max-w-sm rounded-3xl bg-card border border-border p-6 shadow-2xl space-y-4 flex flex-col items-center animate-in zoom-in-95 duration-200">
          <div className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary">
            <Lock className="size-7" />
          </div>
          <div>
            <h3 className="font-bold text-base text-foreground">{chatTitle} is Locked</h3>
            <p className="text-xs text-muted-foreground mt-1">
              Enter your 4-digit PIN to access messages
            </p>
          </div>
          <input
            type="password"
            maxLength={4}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && unlockSpace()}
            placeholder="••••"
            className="w-36 text-center font-mono text-2xl tracking-widest rounded-xl bg-background py-2.5 outline-none ring-1 ring-input focus:ring-primary"
          />
          <button
            type="button"
            onClick={unlockSpace}
            className="w-full rounded-xl bg-primary py-2.5 text-xs font-bold text-primary-foreground shadow-lg transition-transform hover:scale-102"
          >
            Unlock Space
          </button>
        </div>
      </section>
    );
  }

  // The friend linked to this 1:1 room — the header avatar only exists for
  // direct chats. THEIR synced photo wins; the picture you set on this
  // device is the fallback until they set their own.
  const headerContact = contacts.find((c) => c.spaceCode === space.code) ?? null;
  const headerPhoto = headerContact
    ? (profilePhotos[headerContact.id] ?? photos[headerContact.id] ?? null)
    : null;

  const closeAnnotate = () => {
    // Blob URLs are single-use — release the one we minted for the editor.
    if (annotateSrc?.startsWith("blob:")) URL.revokeObjectURL(annotateSrc);
    setAnnotateSrc(null);
  };

  // Annotate from the full-screen view: pull the bytes first (fetch → blob
  // → object URL) so the editor's canvas is never tainted by a remote URL
  // and toBlob can actually export the result.
  const startAnnotateFromLightbox = async () => {
    const src = lightbox;
    if (!src) return;
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error("load failed");
      const blob = await res.blob();
      if (!blob.type.startsWith("image/")) throw new Error("not an image");
      setAnnotateSrc(URL.createObjectURL(blob));
      closeLightbox();
    } catch {
      toast.error("Couldn't load the photo to edit", {
        description: "Check your connection and open it again.",
      });
    }
  };

  return (
    <section
      className={`chat-canvas relative flex h-full min-w-0 flex-1 flex-col ${mobileQuickBar ? "pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0" : ""}`}
      style={getWallpaperStyle()}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDropOnChat}
    >
      {dragOver && !readOnlyForMe && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"
        >
          <div className="flex flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-primary bg-card px-8 py-6 text-center shadow-2xl">
            <Upload className="size-7 text-primary" aria-hidden="true" />
            <p className="text-sm font-bold text-foreground">Drop files to send</p>
            <p className="text-[0.6875rem] text-muted-foreground">
              Photos, videos, audio and documents — or use the attach button
            </p>
          </div>
        </div>
      )}
      <header className="relative flex flex-col border-b border-border bg-sidebar px-3 py-2.5 sm:px-4 sm:py-3">
        {/* Same contract as the composer footer: the band stays full-bleed
            while its content sits in the centered 72rem column the messages
            use, so the title and tool row stop stretching on wide screens.
            `relative` anchors the space-tools dropdown under the ⋯ button. */}
        <div className="relative mx-auto w-full max-w-[72rem]">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onOpenSidebar}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs transition-opacity hover:opacity-90 md:hidden"
              aria-label="Back to spaces"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowChatInfo(true)}
              aria-label="Chat info"
              title="Chat info"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-xl text-left transition-colors hover:bg-secondary/60 sm:gap-3"
            >
              {headerContact && (
                <div className="size-10 shrink-0 overflow-hidden rounded-full border border-border bg-secondary">
                  {headerPhoto ? (
                    <img src={headerPhoto} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center text-sm font-bold text-primary">
                      {headerContact.nickname.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-bold text-foreground">{chatTitle}</h2>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-muted-foreground">
                  <span className="whitespace-nowrap font-mono font-semibold text-primary">
                    <span className="hidden min-[400px]:inline">Code: </span>
                    {space.code}
                  </span>
                  <span
                    title="Text messages are encrypted in your browser (AES-GCM) before upload; the database only stores ciphertext."
                    className="whitespace-nowrap rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[0.625rem] font-semibold text-emerald-400"
                  >
                    🔒 E2E
                  </span>
                  {space.hasPassword && (
                    <span
                      title="This room is password-protected."
                      className="whitespace-nowrap rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[0.625rem] font-semibold text-amber-400"
                    >
                      <span className="hidden min-[400px]:inline">🔑 Protected</span>
                      <span className="min-[400px]:hidden" aria-label="Protected">
                        🔑
                      </span>
                    </span>
                  )}
                  {directPartner &&
                  membersReady &&
                  (partnerOnline || typeof partnerSeenAt === "number") ? (
                    <span className="flex min-w-0 items-center gap-1 truncate">
                      <span
                        className={`size-1.5 shrink-0 rounded-full ${
                          partnerOnline ? "bg-emerald-400" : "bg-muted-foreground/60"
                        }`}
                      />
                      <span
                        className={`truncate ${partnerOnline ? "font-semibold text-emerald-400" : ""}`}
                      >
                        {partnerOnline
                          ? "online"
                          : typeof partnerSeenAt === "number"
                            ? lastSeenLabel(partnerSeenAt)
                            : ""}
                      </span>
                    </span>
                  ) : (
                    <span className="hidden min-w-0 items-center gap-1 truncate md:flex">
                      <span className="size-1.5 rounded-full bg-emerald-400" />
                      <span className="truncate">
                        {otherMemberNames.length > 0
                          ? otherMemberNames.join(", ")
                          : "Only you here"}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => shareSpace()}
                aria-label="Share space"
                title="Share space"
                className="mobile-icon-button !size-10"
              >
                <Share2 className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setCallMode("voice")}
                aria-label="Start voice call"
                title="Voice call"
                className="mobile-icon-button !size-10"
              >
                <Phone className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setCallMode("video")}
                aria-label="Start video call"
                title="Video call"
                className="mobile-icon-button !size-10"
              >
                <Video className="size-4" />
              </button>
              <button
                type="button"
                ref={spaceMoreRef}
                onClick={() => setShowMobileActions((value) => !value)}
                aria-label={showMobileActions ? "Hide space actions" : "Show space actions"}
                aria-expanded={showMobileActions}
                title="More space actions"
                className="mobile-icon-button !size-10"
              >
                <MoreHorizontal className="size-5" />
              </button>
            </div>
          </div>

          <div className="ml-11 mt-1 flex min-w-0 items-center gap-1 text-[0.6875rem] text-muted-foreground md:hidden">
            <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" />
            <span className="truncate">
              {otherMemberNames.length > 0 ? otherMemberNames.join(", ") : "Only you here"}
            </span>
          </div>

          <div
            ref={spaceActionsRef}
            className={`chat-action-bar ${showMobileActions ? "grid grid-cols-5" : "hidden"} mt-3 gap-2 rounded-2xl border border-border bg-background/50 p-2 [&>button]:min-h-10 [&>button]:min-w-10 md:absolute md:right-0 md:top-full md:z-50 md:mt-2 md:bg-card/95 md:backdrop-blur-md md:shadow-2xl`}
          >
            <button
              type="button"
              onClick={() => setShowPinSetup((v) => !v)}
              title={spacePin ? "Lock Space / PIN Settings" : "Set Space PIN Lock"}
              className={
                "rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0 " +
                (spacePin ? "text-primary ring-1 ring-primary/40" : "")
              }
            >
              {spacePin ? <Lock className="size-4 text-primary" /> : <Unlock className="size-4" />}
            </button>

            <button
              type="button"
              onClick={handleChatLockToggle}
              title={
                spaceChatLocked
                  ? "Chat Lock: on — click to lock this chat now"
                  : "Chat Lock: hide this chat behind your passcode"
              }
              className={
                "rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0 " +
                (spaceChatLocked ? "text-primary ring-1 ring-primary/40" : "")
              }
            >
              <LockKeyhole className="size-4" />
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowDisappearingMenu((v) => !v)}
                title="Disappearing Messages"
                className={
                  "rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors " +
                  (disappearingTimer !== "off" ? "text-primary ring-1 ring-primary" : "")
                }
              >
                <Clock className="size-4" />
              </button>
              {showDisappearingMenu && (
                <div className="absolute right-0 top-10 z-40 w-40 rounded-xl border border-border bg-card p-1.5 shadow-2xl animate-in zoom-in-95 duration-150">
                  <div className="px-2 py-1 text-[0.625rem] uppercase font-bold text-muted-foreground">
                    Auto-destruct
                  </div>
                  {(["off", "24h", "7d", "30d"] as DisappearingTimer[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => changeDisappearingTimer(t)}
                      className={
                        "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors " +
                        (disappearingTimer === t
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "hover:bg-secondary text-muted-foreground")
                      }
                    >
                      <span>{t === "off" ? "Off (Default 7d)" : t}</span>
                      {disappearingTimer === t && <Check className="size-3" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={exportChatHistory}
              title="Export Chat Backup (.json)"
              className="rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0"
            >
              <FileDown className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              title="Import Chat Backup"
              aria-label="Import chat backup"
              className="rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0"
            >
              <FileUp className="size-4" />
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />

            <button
              type="button"
              onClick={handleClearChat}
              title="Clear chat for me"
              aria-label="Clear chat for me"
              className="rounded-xl bg-card p-2 text-destructive/70 hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
            >
              <Eraser className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowGalleryModal(true)}
              title="Space Media Gallery"
              className="rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0"
            >
              <FolderOpen className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => setShowStorageManager(true)}
              title="Space Storage Manager"
              className="rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0"
            >
              <HardDrive className="size-4 text-amber-400" />
            </button>

            <button
              type="button"
              onClick={() => setMutedSound((v) => !v)}
              title={mutedSound || !soundEffectsEnabled ? "Unmute sounds" : "Mute sounds"}
              aria-pressed={mutedSound || !soundEffectsEnabled}
              className="rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0"
            >
              {mutedSound || !soundEffectsEnabled ? (
                <VolumeX className="size-4 text-destructive" />
              ) : (
                <Volume2 className="size-4 text-primary" />
              )}
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowWallpaperMenu((v) => !v)}
                title="Chat Wallpaper"
                className="rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors"
              >
                <Sparkles className="size-4" />
              </button>
              {showWallpaperMenu && (
                <div className="absolute right-0 top-10 z-40 w-48 rounded-xl border border-border bg-card p-1.5 shadow-2xl animate-in zoom-in-95 duration-150">
                  <p className="px-2.5 pb-1 pt-1 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
                    This chat
                  </p>
                  {(["default", "dots", "grid", "cosmic"] as WallpaperStyle[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => changeWallpaper(w)}
                      className={
                        "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs capitalize transition-colors " +
                        (!customWallpaper && wallpaper === w
                          ? "bg-primary text-primary-foreground font-semibold"
                          : "hover:bg-secondary text-muted-foreground")
                      }
                    >
                      <span>{w}</span>
                      {!customWallpaper && wallpaper === w && <Check className="size-3" />}
                    </button>
                  ))}
                  <div className="mx-2 my-1 h-px bg-border" />
                  <button
                    type="button"
                    onClick={() => wallpaperFileRef.current?.click()}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                  >
                    <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-left">
                      {customWallpaper ? "Change picture…" : "Upload picture…"}
                    </span>
                    {customWallpaper && (
                      <Check className="size-3 text-primary" aria-hidden="true" />
                    )}
                  </button>
                  {customWallpaper && (
                    <button
                      type="button"
                      onClick={removeCustomWallpaper}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                    >
                      <X className="size-3.5 shrink-0" aria-hidden="true" />
                      Remove picture
                    </button>
                  )}
                  {space && chatWallpapers[space.code] && (
                    <>
                      <div className="mx-2 my-1 h-px bg-border" />
                      <button
                        type="button"
                        onClick={clearChatWallpaper}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                      >
                        <Check className="size-3.5" aria-hidden="true" /> Use default for this chat
                      </button>
                      <button
                        type="button"
                        onClick={makeWallpaperGlobal}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary text-primary"
                      >
                        <Sparkles className="size-3.5" aria-hidden="true" /> Apply to all chats
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowStarredModal(true)}
              title="Starred Messages"
              className="relative rounded-xl bg-card p-2 text-muted-foreground hover:text-amber-400 transition-colors shrink-0"
            >
              <Star className="size-4" />
              {starredIds.size > 0 && (
                <span className="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full bg-amber-500 font-mono text-[0.5625rem] font-bold text-black shadow-sm">
                  {starredIds.size}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                // Closing the bar also drops any active type filter and the
                // picked day — the next search starts clean.
                if (showSearch) {
                  setSearchFilter("all");
                  setSearchDay(null);
                  setShowDayPicker(false);
                }
                setShowSearch((v) => !v);
              }}
              title="Search messages"
              className={
                "rounded-xl bg-card p-2 text-muted-foreground hover:text-primary transition-colors shrink-0 " +
                (showSearch ? "text-primary ring-1 ring-primary" : "")
              }
            >
              <Search className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => void toggleDesktopNotifications()}
              title={
                notificationsEnabled
                  ? "Desktop notifications: on (click to turn off)"
                  : "Turn on desktop notifications"
              }
              aria-label={
                notificationsEnabled
                  ? "Turn off desktop notifications"
                  : "Turn on desktop notifications"
              }
              aria-pressed={notificationsEnabled}
              className={
                "rounded-xl bg-card p-2 transition-colors shrink-0 " +
                (notificationsEnabled
                  ? "text-primary ring-1 ring-primary/40"
                  : "text-muted-foreground hover:text-primary")
              }
            >
              {notificationsEnabled ? <BellRing className="size-4" /> : <Bell className="size-4" />}
            </button>
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowMuteMenu((v) => !v)}
                title={spaceMuted ? "Unmute chat" : "Mute chat"}
                aria-label={spaceMuted ? "Unmute chat" : "Mute chat"}
                aria-expanded={showMuteMenu}
                className={`rounded-xl bg-card p-2 transition-colors shrink-0 ${spaceMuted ? "text-destructive ring-1 ring-destructive/40" : "text-muted-foreground hover:text-primary"}`}
              >
                {spaceMuted ? <BellOff className="size-4" /> : <Bell className="size-4" />}
              </button>
              {showMuteMenu && (
                <div className="absolute right-0 top-10 z-40 w-52 rounded-xl border border-border bg-card p-1.5 shadow-2xl animate-in zoom-in-95 duration-150">
                  <div className="px-2 py-1 text-[0.625rem] uppercase font-bold text-muted-foreground">
                    {muteRemainingLabel ? `Muted · ${muteRemainingLabel}` : "Mute notifications"}
                  </div>
                  {MUTE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        muteChatFor(Date.now() + preset.ms, `Muted for ${preset.label}`)
                      }
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                    >
                      <span>{preset.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => muteChatFor(MUTE_FOREVER, "Muted until you turn it back off")}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                  >
                    <span>Until I turn it back on</span>
                  </button>
                  <div className="mx-2 my-1 h-px bg-border" />
                  <button
                    type="button"
                    onClick={() => {
                      const next = !mentionOnlyCodes.includes(space.code);
                      setMentionOnly(space.code, next);
                      toast.success(
                        next
                          ? "Mention only on — only @mentions will alert you"
                          : "Mention only off — every message alerts you again",
                      );
                    }}
                    aria-pressed={mentionOnlyCodes.includes(space.code)}
                    title="Only alert me when someone @mentions me"
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <AtSign className="size-3.5" />
                      Mention only
                    </span>
                    {mentionOnlyCodes.includes(space.code) && (
                      <Check className="size-3.5 text-primary" />
                    )}
                  </button>
                  {spaceMuted && (
                    <>
                      <div className="mx-2 my-1 h-px bg-border" />
                      <button
                        type="button"
                        onClick={() => muteChatFor(null, "Chat unmuted")}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary text-primary"
                      >
                        <Bell className="size-3.5" />
                        Unmute now
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowToneMenu((v) => !v)}
                title={
                  spaceTone === "default"
                    ? "Notification sound for this chat"
                    : `Notification sound: ${CHAT_TONES.find((t) => t.id === spaceTone)?.label ?? "custom"}`
                }
                aria-label="Notification sound for this chat"
                aria-expanded={showToneMenu}
                className={`rounded-xl bg-card p-2 transition-colors shrink-0 ${
                  spaceTone !== "default"
                    ? "text-primary ring-1 ring-primary/40"
                    : "text-muted-foreground hover:text-primary"
                }`}
              >
                <Volume2 className="size-4" />
              </button>
              {showToneMenu && space && (
                <div className="absolute right-0 top-10 z-40 w-44 rounded-xl border border-border bg-card p-1.5 shadow-2xl animate-in zoom-in-95 duration-150">
                  <div className="px-2 py-1 text-[0.625rem] uppercase font-bold text-muted-foreground">
                    Notification sound
                  </div>
                  {CHAT_TONES.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        setChatTone(space.code, option.id);
                        // Preview immediately — this click is a real user
                        // gesture, so the AudioContext is allowed to sound.
                        playChatTone(option.id, false);
                        toast.success(
                          option.id === "default"
                            ? "Default sound restored for this chat"
                            : `Tone set: ${option.label}`,
                        );
                        setShowToneMenu(false);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-secondary text-muted-foreground"
                    >
                      <span>{option.label}</span>
                      {spaceTone === option.id && <Check className="size-3.5 text-primary" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowColorMenu((v) => !v)}
                title={
                  spaceAccent
                    ? `Chat color: ${CHAT_COLORS.find((c) => c.id === spaceColorId)?.label ?? "custom"}`
                    : "Bubble color for this chat"
                }
                aria-label="Bubble color for this chat"
                aria-expanded={showColorMenu}
                className={`flex items-center justify-center rounded-xl bg-card p-2 transition-colors shrink-0 ${
                  spaceAccent
                    ? "text-primary ring-1 ring-primary/40"
                    : "text-muted-foreground hover:text-primary"
                }`}
              >
                {spaceAccent ? (
                  <span
                    className="size-4 rounded-full ring-1 ring-background/60"
                    style={{ backgroundColor: spaceAccent.bg }}
                    aria-hidden="true"
                  />
                ) : (
                  <Palette className="size-4" />
                )}
              </button>
              {showColorMenu && space && (
                <div className="absolute right-0 top-10 z-40 w-40 rounded-xl border border-border bg-card p-1.5 shadow-2xl animate-in zoom-in-95 duration-150">
                  <div className="px-2 py-1 text-[0.625rem] uppercase font-bold text-muted-foreground">
                    Bubble color
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 px-1.5 pb-1.5">
                    {CHAT_COLORS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setChatColor(space.code, option.id);
                          toast.success(
                            option.id === "default"
                              ? "Default bubble color restored"
                              : `Chat color set: ${option.label}`,
                          );
                          setShowColorMenu(false);
                        }}
                        title={option.label}
                        aria-label={option.label}
                        aria-pressed={spaceColorId === option.id}
                        className={`flex h-8 items-center justify-center rounded-lg transition-all ${
                          spaceColorId === option.id
                            ? "ring-2 ring-primary ring-offset-1 ring-offset-card"
                            : "hover:scale-105"
                        }`}
                        style={
                          option.id === "default"
                            ? { backgroundImage: "linear-gradient(135deg, #64748b, #0f172a)" }
                            : { backgroundColor: option.bg }
                        }
                      >
                        {spaceColorId === option.id && (
                          <Check
                            className="size-3.5"
                            style={{ color: option.fg }}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setDeleteSpaceMode("me");
                setShowDeleteSpaceModal(true);
              }}
              title="Delete space"
              aria-label="Delete space"
              className="rounded-xl bg-card p-2 text-destructive transition-colors hover:bg-destructive/10 shrink-0"
            >
              <Trash2 className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => void shareSpace()}
              className="hidden shrink-0 items-center gap-1.5 rounded-xl bg-secondary px-2.5 py-2 text-xs font-semibold transition-colors hover:text-primary md:inline-flex"
            >
              <Share2 className="size-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
            <IconBtn
              label="Start voice call"
              onClick={() => setCallMode("voice")}
              className="hidden shrink-0 md:inline-flex"
            >
              <Phone className="size-3.5" />
            </IconBtn>
            <IconBtn
              label="Start video call"
              onClick={() => setCallMode("video")}
              className="hidden shrink-0 md:inline-flex"
            >
              <Video className="size-3.5" />
            </IconBtn>
          </div>

          {showSearch && (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-card px-3 py-1.5 border border-border animate-in fade-in duration-150">
              <Search className="size-3.5 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("chat.searchSpace")}
                className="flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-xs text-muted-foreground hover:text-foreground"
                >
                  {t("common.clear")}
                </button>
              )}
              {/* Search by date (WhatsApp-style): pick a calendar day and the
                results become that day's messages, query or no query. */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowDayPicker((v) => !v)}
                  aria-expanded={showDayPicker}
                  aria-label={
                    searchDay !== null
                      ? `Day: ${new Date(searchDay).toDateString()} — change day`
                      : "Search by date"
                  }
                  title="Search by date"
                  className={`flex h-6 items-center rounded-lg px-1.5 transition-colors ${
                    searchDay !== null
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <CalendarDays className="size-3.5" />
                </button>
                {showDayPicker && (
                  <div className="absolute right-0 top-8 z-40 w-52 rounded-xl border border-border bg-card p-2.5 shadow-2xl">
                    <p className="mb-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
                      {t("search.byDay")}
                    </p>
                    <input
                      type="date"
                      value={
                        searchDay !== null ? new Date(searchDay).toLocaleDateString("en-CA") : ""
                      }
                      onChange={(e) => {
                        const value = e.target.value;
                        const parts = value.split("-").map(Number);
                        const y = parts[0];
                        const m = parts[1];
                        const d = parts[2];
                        if (!y || !m || !d) return;
                        setSearchDay(new Date(y, m - 1, d).getTime());
                        setShowDayPicker(false);
                      }}
                      className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    {searchDay !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchDay(null);
                          setShowDayPicker(false);
                        }}
                        className="mt-1.5 w-full rounded-lg bg-secondary px-2 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
                      >
                        {t("search.clearDay")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
          {showSearch && (
            <div role="group" aria-label="Filter results" className="mt-1.5 flex flex-wrap gap-1">
              {SEARCH_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={searchFilter === filter.id}
                  onClick={() => setSearchFilter(filter.id)}
                  className={`rounded-full border px-2.5 py-0.5 text-[0.625rem] font-bold transition-colors ${
                    searchFilter === filter.id
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {t(`f.${filter.id}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {!online && (
        <div
          role="status"
          className="flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-[0.6875rem] font-semibold text-amber-300"
        >
          <WifiOff className="size-3.5" />
          <span>{t("chat.offline")}</span>
        </div>
      )}

      {lockedCount > 0 && (
        <div className="flex flex-col gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs">
          <p className="text-amber-300">
            🔒 {lockedCount} message{lockedCount === 1 ? "" : "s"} couldn't be decrypted. Enter the
            room password to unlock.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              value={roomPasswordInput}
              onChange={(e) => setRoomPasswordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void (async () => {
                    await unlockSpaceMessages(space.code, roomPasswordInput);
                    setRoomPasswordInput("");
                    toast.success("Room password applied — messages re-decrypted");
                  })();
                }
              }}
              placeholder="Room password"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg bg-background px-2.5 py-1.5 outline-none ring-1 ring-input focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => {
                void (async () => {
                  await unlockSpaceMessages(space.code, roomPasswordInput);
                  setRoomPasswordInput("");
                  toast.success("Room password applied — messages re-decrypted");
                })();
              }}
              className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground"
            >
              Unlock
            </button>
          </div>
        </div>
      )}

      {space.ownerId === userId && (
        <div className="flex items-center gap-2 border-b border-border bg-background/60 px-4 py-1.5 text-[0.6875rem]">
          <button
            type="button"
            onClick={() => setShowRoomPasswordBox((v) => !v)}
            className="text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
          >
            {space.hasPassword ? "Change room password" : "Add room password (optional)"}
          </button>
          {showRoomPasswordBox && (
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <input
                type="password"
                value={roomPasswordSettingInput}
                onChange={(e) => setRoomPasswordSettingInput(e.target.value)}
                placeholder={space.hasPassword ? "New 4+ chars, or Remove below" : "4+ chars"}
                autoComplete="new-password"
                maxLength={64}
                className="min-w-0 flex-1 rounded-lg bg-card px-2 py-1 outline-none ring-1 ring-input focus:ring-primary"
              />
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    const input = roomPasswordSettingInput.trim();
                    if (input && input.length < 4) {
                      toast.error("Password too short", {
                        description: "Use 4+ characters.",
                      });
                      return;
                    }
                    const ok = await setSpacePassword(space.id, roomPasswordSettingInput);
                    if (ok) {
                      toast.success(
                        input
                          ? space.hasPassword
                            ? "Room password changed"
                            : "Room password added"
                          : "Room password removed — room is now open",
                      );
                      setRoomPasswordSettingInput("");
                      setShowRoomPasswordBox(false);
                    } else {
                      toast.error("Couldn't update password", {
                        description: "Only the Space owner can change it.",
                      });
                    }
                  })();
                }}
                className="rounded-lg bg-primary px-2 py-1 font-semibold text-primary-foreground"
              >
                Save
              </button>
              {space.hasPassword && (
                <button
                  type="button"
                  onClick={async () => {
                    const confirmed = await confirmAction({
                      title: "Remove the room password?",
                      message:
                        "The Space becomes open to anyone with the code. Messages encrypted with the old password may stay locked.",
                      confirmLabel: "Remove",
                      destructive: true,
                    });
                    if (!confirmed) return;
                    const ok = await setSpacePassword(space.id, "");
                    toast[ok ? "success" : "error"](
                      ok ? "Room password removed — room is now open" : "Couldn't remove password",
                    );
                    if (ok) {
                      setRoomPasswordSettingInput("");
                      setShowRoomPasswordBox(false);
                    }
                  }}
                  title="Remove the room password"
                  className="rounded-lg bg-destructive/10 px-2 py-1 font-semibold text-destructive ring-1 ring-destructive/30 hover:bg-destructive/20"
                >
                  Remove
                </button>
              )}
            </span>
          )}
        </div>
      )}

      {isOwner && (
        <div className="border-b border-border bg-background/60 px-4 py-1.5 text-[0.6875rem]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              type="button"
              onClick={() => {
                setShowAccessBox((v) => !v);
                if (!showAccessBox) void loadBans();
              }}
              className="text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
            >
              {showAccessBox ? "Hide room access" : "Room access (lock / read-only / kick)"}
              {spaceReports.length > 0 && (
                <span className="ml-1.5 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-destructive">
                  🚩 {spaceReports.length}
                </span>
              )}
              {joinRequests.length > 0 && (
                <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-primary">
                  ✋ {joinRequests.length}
                </span>
              )}
            </button>
            {space.isLocked && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-600">
                🔒 Locked
              </span>
            )}
            {space.isReadonly && (
              <span className="rounded-full bg-blue-500/15 px-2 py-0.5 font-semibold text-blue-600">
                📖 Read-only
              </span>
            )}
            {space.requireApproval && (
              <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-semibold text-violet-600">
                ✋ Approval
              </span>
            )}
            {slowModeSeconds > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-600">
                ⏳ Slow · {slowModeLabel}
              </span>
            )}
          </div>
          {showAccessBox && (
            <div className="mt-2 space-y-2 pb-1">
              {spaceReports.length > 0 && (
                <div className="rounded-lg bg-card p-2 ring-1 ring-destructive/40">
                  <p className="mb-1.5 text-[0.625rem] font-semibold uppercase tracking-wider text-destructive">
                    🚩 Reports ({spaceReports.length})
                  </p>
                  <ul className="max-h-36 space-y-1 overflow-y-auto">
                    {spaceReports.map((r) => (
                      <li
                        key={r.targetId}
                        className="flex items-center justify-between gap-2 rounded-lg bg-background px-2 py-1 ring-1 ring-input"
                      >
                        <span className="min-w-0 truncate text-[0.6875rem]">
                          <span className="font-semibold">{r.targetName}</span>
                          <span className="text-muted-foreground">
                            {" "}
                            · {r.reason}
                            {r.count > 1 ? ` · ${r.count} reports` : ""}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void kickReportTarget(r.targetId)}
                          className="shrink-0 rounded bg-destructive/10 px-1.5 py-0.5 text-[0.625rem] font-bold text-destructive hover:bg-destructive/20"
                        >
                          Kick
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      const next = !space.isLocked;
                      const ok = await setSpaceLock(space.id, next);
                      toast[ok ? "success" : "error"](
                        ok
                          ? next
                            ? "Room locked — no new guests can join"
                            : "Room unlocked — guests can join with the code"
                          : "Couldn't change room lock",
                      );
                    })();
                  }}
                  className="rounded-lg bg-card px-2 py-1 font-semibold ring-1 ring-input hover:ring-primary"
                >
                  {space.isLocked ? "Unlock room" : "Lock room"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      const next = !space.isReadonly;
                      const ok = await setSpaceReadonly(space.id, next);
                      toast[ok ? "success" : "error"](
                        ok
                          ? next
                            ? "Read-only on — only you can post"
                            : "Read-only off — everyone can post"
                          : "Couldn't change read-only mode",
                      );
                    })();
                  }}
                  className="rounded-lg bg-card px-2 py-1 font-semibold ring-1 ring-input hover:ring-primary"
                >
                  {space.isReadonly ? "Allow everyone to post" : "Make read-only"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void (async () => {
                      const next = !space.requireApproval;
                      const ok = await setSpaceJoinApproval(space.id, next);
                      toast[ok ? "success" : "error"](
                        ok
                          ? next
                            ? "Approval on — new members wait for your OK"
                            : "Approval off — anyone with the code can join"
                          : "Couldn't change approval",
                      );
                    })();
                  }}
                  className="rounded-lg bg-card px-2 py-1 font-semibold ring-1 ring-input hover:ring-primary"
                >
                  {space.requireApproval ? "Turn off approval" : "Require approval"}
                </button>
              </div>
              {/* Gap #13: slow mode — members wait N seconds between sends. */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-card px-2 py-1.5 ring-1 ring-input">
                <span className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  ⏳ Slow mode
                </span>
                {slowModeOptions.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      void (async () => {
                        const ok = await setSpaceSlowMode(space.id, opt);
                        toast[ok ? "success" : "error"](
                          ok
                            ? opt === 0
                              ? "Slow mode off — everyone can post freely"
                              : `Slow mode on — members wait ${
                                  opt >= 60 ? `${opt / 60} minute` : `${opt} seconds`
                                } between messages`
                            : "Couldn't change slow mode",
                        );
                      })();
                    }}
                    className={
                      "rounded-md px-1.5 py-0.5 text-[0.6875rem] font-semibold ring-1 ring-input transition-colors " +
                      (slowModeSeconds === opt
                        ? "bg-primary text-primary-foreground ring-primary"
                        : "bg-background text-muted-foreground hover:text-primary")
                    }
                  >
                    {opt === 0 ? "Off" : opt >= 60 ? `${opt / 60}m` : `${opt}s`}
                  </button>
                ))}
                <span className="ml-auto text-[0.625rem] text-muted-foreground">
                  members wait between messages · you never do
                </span>
              </div>
              <div className="rounded-lg bg-card p-2 ring-1 ring-input">
                <p className="mb-1.5 text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  Join requests ({joinRequests.length})
                </p>
                {joinRequests.length === 0 ? (
                  <p className="text-[0.6875rem] text-muted-foreground">
                    No one is waiting right now.
                  </p>
                ) : (
                  <ul className="max-h-36 space-y-1 overflow-y-auto">
                    {joinRequests.map((r) => (
                      <li
                        key={r.userId}
                        className="flex items-center justify-between gap-2 rounded-lg bg-background px-2 py-1 ring-1 ring-input"
                      >
                        <span className="min-w-0 truncate text-[0.6875rem]">
                          <span className="font-semibold">{r.displayName || "New member"}</span>
                          <span className="text-muted-foreground"> · {r.userId.slice(0, 10)}…</span>
                        </span>
                        <span className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                const ok = await respondJoinRequest(
                                  space.code,
                                  userId,
                                  r.userId,
                                  true,
                                );
                                if (ok) {
                                  setJoinRequests((prev) =>
                                    prev.filter((x) => x.userId !== r.userId),
                                  );
                                  toast.success("Approved — they can join now");
                                } else {
                                  toast.error("Couldn't approve — try again");
                                }
                              })();
                            }}
                            className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-emerald-600 hover:bg-emerald-500/25"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                const ok = await respondJoinRequest(
                                  space.code,
                                  userId,
                                  r.userId,
                                  false,
                                );
                                if (ok) {
                                  setJoinRequests((prev) =>
                                    prev.filter((x) => x.userId !== r.userId),
                                  );
                                  toast.success("Request declined");
                                } else {
                                  toast.error("Couldn't decline — try again");
                                }
                              })();
                            }}
                            className="rounded bg-destructive/10 px-1.5 py-0.5 text-[0.625rem] font-bold text-destructive hover:bg-destructive/20"
                          >
                            Decline
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded-lg bg-card p-2 ring-1 ring-input">
                <p className="mb-1.5 text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  Members ({memberList.length})
                </p>
                {memberList.length === 0 ? (
                  <p className="text-[0.6875rem] text-muted-foreground">
                    {membersReady ? "No other members have been here yet." : "Checking who's here…"}
                  </p>
                ) : (
                  <ul className="max-h-44 space-y-1 overflow-y-auto">
                    {memberList.map((m) => (
                      <li
                        key={m.userId}
                        className="flex items-center justify-between gap-2 rounded-lg bg-background px-2 py-1 ring-1 ring-input"
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={`size-1.5 shrink-0 rounded-full ${
                              activeMembers.some((a) => a.userId === m.userId)
                                ? "bg-emerald-400"
                                : "bg-muted-foreground/40"
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate text-[0.6875rem] font-medium">{m.name}</span>
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const confirmed = await confirmAction({
                              title: `Remove ${m.name}?`,
                              message: "They lose access to this Space immediately.",
                              confirmLabel: "Remove",
                              destructive: true,
                            });
                            if (!confirmed) return;
                            const ok = await kickSpaceUser(space.id, m.userId);
                            toast[ok ? "success" : "error"](
                              ok
                                ? `${m.name} removed from the room`
                                : "Couldn't remove that member",
                            );
                            if (ok) {
                              setBans((prev) =>
                                prev.some((b) => b.userId === m.userId)
                                  ? prev
                                  : [...prev, { userId: m.userId, bannedAt: Date.now() }],
                              );
                              void loadBans();
                            }
                          }}
                          className="shrink-0 rounded-lg bg-destructive/10 px-2 py-0.5 font-semibold text-destructive ring-1 ring-destructive/30 hover:bg-destructive/20"
                        >
                          Kick
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => void loadBans()}
                  className="text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
                >
                  {bansLoading ? "Refreshing…" : `Removed users (${bans.length})`}
                </button>
                {bans.length > 0 && (
                  <ul className="mt-1 space-y-1">
                    {bans.map((b) => {
                      // Privacy: label by display name; the unique ID is passed
                      // to unbanSpaceUser internally and never rendered.
                      const label =
                        memberNamesById.get(b.userId) ??
                        (b.bannedAt
                          ? `Removed member · ${new Date(b.bannedAt).toLocaleDateString()}`
                          : "Removed member");
                      return (
                        <li
                          key={b.userId}
                          className="flex items-center justify-between gap-2 rounded-lg bg-card px-2 py-1 ring-1 ring-input"
                        >
                          <span className="truncate text-[0.6875rem] font-medium">{label}</span>
                          <button
                            type="button"
                            onClick={() => {
                              void (async () => {
                                const ok = await unbanSpaceUser(space.id, b.userId);
                                toast[ok ? "success" : "error"](
                                  ok ? `${label} can rejoin` : "Couldn't unban",
                                );
                                if (ok) void loadBans();
                              })();
                            }}
                            className="shrink-0 font-semibold text-primary hover:underline"
                          >
                            Unban
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {pinnedMessage && (
        <div className="flex items-center justify-between border-b border-border bg-secondary/80 px-4 py-2 text-xs backdrop-blur-md animate-in slide-in-from-top-2 duration-150">
          <button
            type="button"
            onClick={() => requestMessageJump(pinnedMessage.id)}
            title="Jump to pinned message"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-0.5 text-left transition-opacity hover:opacity-80"
          >
            <Pin className="size-3.5 shrink-0 text-primary" />
            <span className="font-semibold text-primary">Pinned:</span>
            <span className="truncate text-muted-foreground">
              {pinnedMessage.viewOnce
                ? `${viewOnceLabel(pinnedMessage)} · view once`
                : (drawGuessPreviewLabel(pinnedMessage.text) ??
                  watchPreviewLabel(pinnedMessage.text) ??
                  gamePreviewLabel(pinnedMessage.text) ??
                  (pinnedMessage.text || pinnedMessage.fileName || "Media attachment"))}
            </span>
          </button>
          <button
            type="button"
            onClick={handleUnpin}
            aria-label="Unpin message"
            className="rounded p-1 text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* "While you were away": what happened since your last visit —
          always visible (it sits outside the scroll area, like the pinned
          bar), and only ever shown once per visit. */}
      {awaySummary && (
        <div
          role="status"
          className="flex items-start justify-between gap-3 border-b border-border bg-secondary/80 px-4 py-2 text-xs backdrop-blur-md animate-in slide-in-from-top-2 duration-150"
        >
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-foreground">
              ⏳ While you were away · since {awaySinceLabel(awaySummary.since)}
            </p>
            <p className="mt-0.5 truncate text-[0.6875rem] text-muted-foreground">
              {awayParts(awaySummary).join(" · ")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => requestMessageJump(awaySummary.firstMessageId)}
              title="Jump to the first message you missed"
              className="rounded-lg px-2 py-1 font-semibold text-primary transition-colors hover:bg-primary/10"
            >
              Jump to first
            </button>
            <button
              type="button"
              onClick={() => setAwaySummary(null)}
              aria-label="Dismiss while-you-were-away summary"
              className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="thin-scroll relative mx-auto w-full max-w-[72rem] flex-1 space-y-3 overflow-y-auto overflow-x-hidden p-4"
      >
        {selectMode && (
          <div className="sticky top-0 z-30 -mx-4 -mt-4 flex items-center gap-1 border-b border-border bg-background/95 px-4 py-2 shadow-md backdrop-blur-md animate-in fade-in duration-150">
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Cancel selection"
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <X className="size-4" />
            </button>
            <span role="status" className="flex-1 px-1 text-xs font-semibold">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={handleSelectAll}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary"
            >
              {allVisibleSelected ? "Unselect all" : "Select all"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBulkDeleteMenu(false);
                onForwardMany(selectedMessages);
              }}
              disabled={selectedMessages.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-secondary disabled:opacity-50"
            >
              <Forward className="size-3.5 text-emerald-400" /> Forward
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowBulkDeleteMenu((v) => !v)}
                aria-expanded={showBulkDeleteMenu}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
              >
                <Trash2 className="size-3.5" /> Delete
              </button>
              {showBulkDeleteMenu && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-40 mt-1 w-64 rounded-2xl border border-border bg-card p-1.5 shadow-2xl animate-in zoom-in-95 duration-150"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleBulkDeleteForMe}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-secondary"
                  >
                    <Trash2 className="size-4 text-muted-foreground" /> Delete for me
                    <span className="ml-auto text-[0.625rem] font-normal text-muted-foreground">
                      only you
                    </span>
                  </button>
                  {selectedMessages.some((m) => m.authorId === userId && !m.queued) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleBulkDeleteForEveryone()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
                    >
                      <Trash2 className="size-4" /> Delete for everyone
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
        {loadingOlder && (
          <p
            role="status"
            className="py-1.5 text-center text-[0.6875rem] font-medium text-muted-foreground"
          >
            Loading earlier messages…
          </p>
        )}
        {syncError && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-center text-[0.6875rem] font-semibold text-amber-300"
          >
            <WifiOff className="size-3.5 shrink-0" />
            Couldn&apos;t load messages — check your connection. Retrying…
          </div>
        )}
        {showSoloTip && space && (
          <div className="rounded-2xl border border-primary/30 bg-card/70 p-4 shadow-sm backdrop-blur-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground">You&apos;re alone here</p>
                <p className="mt-0.5 text-[0.6875rem] text-muted-foreground">
                  Only you have this code so far — the room is private. Try it out, then share the
                  invite:
                </p>
              </div>
              <button
                type="button"
                onClick={dismissSoloTip}
                aria-label="Dismiss solo tip"
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <ul className="mt-2.5 space-y-1 text-[0.6875rem] text-muted-foreground">
              <li>📎 Send a photo, video or document</li>
              <li>🎤 Record a voice note (hold the mic)</li>
              <li>⏱ Turn on disappearing messages</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void copyInviteLink()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground shadow-sm transition-transform hover:scale-102"
              >
                <Copy className="size-3.5" />
                {copiedInvite ? "Copied!" : "Copy invite link"}
              </button>
              <button
                type="button"
                onClick={shareSpace}
                className="inline-flex items-center gap-1.5 rounded-xl bg-card px-3 py-2 text-xs font-semibold text-foreground ring-1 ring-border transition-colors hover:bg-secondary"
              >
                <Share2 className="size-3.5" />
                Share
              </button>
            </div>
          </div>
        )}
        {filteredMessages.length === 0 && (
          <p className="py-10 text-center text-xs text-muted-foreground">
            {searchQuery || searchFilter !== "all" || searchDay !== null
              ? "No messages matching your search."
              : syncError
                ? "Couldn't reach the server — your messages will appear as soon as the connection is back."
                : "No messages yet — send text, images, video, voice notes or documents."}
          </p>
        )}
        {filteredMessages.map((m, index) => {
          const previous = index > 0 ? filteredMessages[index - 1] : undefined;
          const dayChanged =
            !previous ||
            new Date(previous.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          return (
            <Fragment key={m.id}>
              {dayChanged && (
                <div className="flex justify-center py-1">
                  <span className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
                    {dateDividerLabel(m.createdAt)}
                  </span>
                </div>
              )}
              <MessageBubble
                message={m}
                mine={m.authorId === userId}
                accent={spaceAccent}
                allMessages={messages}
                currentUserId={userId}
                onPollVote={handlePollVote}
                onGameAction={handleGameAction}
                onWordGuess={handleWordGuess}
                onWatchTogether={openWatchPlayer}
                onDrawGuess={openDrawGuess}
                onForward={onForward}
                onOpenImage={openLightbox}
                onOpenViewOnce={handleOpenViewOnce}
                onPin={(message) => {
                  handlePin(message);
                }}
                onStar={toggleStar}
                onReply={handleReplyQuote}
                onOpenThread={(message) => setActiveThreadMessage(message)}
                isStarred={starredIds.has(m.id)}
                onToggleReaction={(emoji) => handleToggleReaction(m, emoji)}
                onEdit={handleStartEdit}
                onDelete={(message) => {
                  void handleDeleteForEveryone(message);
                }}
                onDeleteForMe={handleDeleteForMe}
                selectMode={selectMode}
                selected={selectedIds.has(m.id)}
                onToggleSelect={handleToggleSelect}
                onStartSelect={handleStartSelect}
                onShowInfo={setInfoMessage}
                onViewVotes={setPollVotesFor}
                onTogglePollClose={(poll) => void handleTogglePollClose(poll)}
                onJumpToMessage={requestMessageJump}
                swipeable
                mentionPattern={mentionPattern}
                myName={myName}
                highlight={searchQuery.trim() || null}
              />
            </Fragment>
          );
        })}
        <div ref={bottomRef} />

        {(showScrollBottom || newCount > 0) && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="sticky bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-2xl transition-transform hover:scale-105 animate-in fade-in duration-150"
          >
            <ArrowDown className="size-3.5" />
            <span>
              {newCount > 0
                ? `${newCount} new message${newCount === 1 ? "" : "s"}`
                : "Latest messages"}
            </span>
          </button>
        )}
      </div>

      <footer className="border-t border-border bg-sidebar p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {/* Composer follows the message column (max-w-[72rem]) so Send
            lines up with the chat instead of stretching to the edge on
            ultrawide screens; the band itself stays full-bleed. */}
        <div className="mx-auto w-full max-w-[72rem]">
          <div className="mb-2 hidden items-center justify-between md:flex">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {QUICK_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setText((t) => t + emoji)}
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-card text-sm transition-transform hover:scale-125 hover:bg-secondary"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              {charCount > 0 && (
                <span className="text-[0.625rem] font-mono text-muted-foreground">
                  {charCount} chars · {wordCount} words
                </span>
              )}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowGifsMenu((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[0.6875rem] font-semibold text-primary border border-border hover:bg-secondary transition-colors"
                >
                  <span>🖼️ GIFs & Stickers</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  aria-label="Show emoji picker"
                  aria-expanded={showEmojiPicker}
                  className="ml-1.5 inline-flex items-center rounded-full border border-border bg-card px-2.5 py-1 text-[0.6875rem] font-semibold text-primary hover:bg-secondary transition-colors"
                >
                  <span>😀 Emoji</span>
                </button>

                {showEmojiPicker && (
                  <div className="absolute bottom-full right-0 z-40 mb-2 hidden w-80 md:block">
                    <EmojiPicker onPick={(emoji) => setText((value) => value + emoji)} />
                  </div>
                )}

                {showGifsMenu && (
                  <div className="absolute right-0 bottom-8 z-40 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-2 shadow-2xl animate-in zoom-in-95 duration-150 space-y-2">
                    <div className="px-2 py-0.5 text-[0.625rem] uppercase font-bold text-muted-foreground">
                      GIFs & Animated Stickers
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto thin-scroll p-1">
                      {[
                        {
                          label: "Party 🎉",
                          url: "https://media.giphy.com/media/l2JIdnF6aJnAqzmy4/giphy.gif",
                        },
                        {
                          label: "Mindblown 🤯",
                          url: "https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif",
                        },
                        {
                          label: "High Five 🙌",
                          url: "https://media.giphy.com/media/3oEJHV0z8S7WM4MwnK/giphy.gif",
                        },
                        {
                          label: "Dance 💃",
                          url: "https://media.giphy.com/media/l3vRlT2k2L35CboWY/giphy.gif",
                        },
                        {
                          label: "Cat Vibe 🐱",
                          url: "https://media.giphy.com/media/GeimqsH0TLDt4tScGw/giphy.gif",
                        },
                        {
                          label: "Applause 👏",
                          url: "https://media.giphy.com/media/g9582DNuQppxC/giphy.gif",
                        },
                        {
                          label: "Cool 😎",
                          url: "https://media.giphy.com/media/l41YkxvU8c7J7Bba0/giphy.gif",
                        },
                        {
                          label: "Shocked 😱",
                          url: "https://media.giphy.com/media/LpLd2NGvOtAXVAkEFz/giphy.gif",
                        },
                      ].map((gif) => (
                        <button
                          key={gif.url}
                          type="button"
                          onClick={() => {
                            setShowGifsMenu(false);
                            void push("image", { dataUrl: gif.url, fileName: `${gif.label}.gif` });
                          }}
                          className="group relative overflow-hidden rounded-xl border border-border bg-secondary/50 p-1 hover:border-primary transition-all"
                        >
                          <SafeImg
                            src={gif.url}
                            alt={gif.label}
                            label="GIF"
                            className="h-16 w-full object-cover rounded-lg group-hover:scale-105 transition-transform"
                          />
                          <span className="mt-0.5 block truncate text-[0.5625rem] font-semibold text-center">
                            {gif.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowSnippetsMenu((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[0.6875rem] font-semibold text-primary border border-border hover:bg-secondary transition-colors"
                >
                  <Zap className="size-3 text-amber-400 fill-amber-400" />
                  <span>Snippets</span>
                </button>

                {showSnippetsMenu && (
                  <div className="absolute right-0 bottom-8 z-40 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-2 shadow-2xl animate-in zoom-in-95 duration-150 space-y-1">
                    <div className="px-2 py-1 text-[0.625rem] uppercase font-bold text-muted-foreground">
                      Quick Templates
                    </div>
                    {DRAFT_TEMPLATES.map((tmpl, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setText(tmpl);
                          setShowSnippetsMenu(false);
                        }}
                        className="w-full text-left rounded-xl px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors truncate"
                      >
                        {tmpl}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {typingArray.length > 0 && (
            <div className="mb-2 flex items-center gap-2 px-1 text-xs text-muted-foreground italic animate-pulse">
              <span className="size-2 rounded-full bg-primary animate-ping" />
              <span>
                {typingArray.join(", ")} {typingArray.length === 1 ? "is" : "are"} typing...
              </span>
            </div>
          )}

          {recording && (
            <div className="mb-2 flex items-center gap-3 rounded-xl bg-destructive/15 border border-destructive/30 px-3 py-2 text-xs text-destructive animate-pulse">
              <span className="size-2.5 rounded-full bg-destructive animate-ping" />
              <span className="font-semibold">Recording Voice Note...</span>
              <span className="font-mono font-bold">
                {Math.floor(recordSecs / 60)}:{String(recordSecs % 60).padStart(2, "0")}
              </span>
            </div>
          )}

          {attachProgress && (
            <div className="mb-2 rounded-xl border border-border bg-secondary px-3 py-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
                <span className="truncate">
                  Sending {attachProgress.label} {attachProgress.current} of {attachProgress.total}
                  {attachProgress.loaded !== undefined && attachProgress.size !== undefined
                    ? ` · ${uploadPercent(attachProgress.loaded, attachProgress.size)}%`
                    : "…"}
                </span>
              </div>
              {attachProgress.loaded !== undefined && attachProgress.size !== undefined && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-150"
                    style={{
                      width: `${uploadPercent(attachProgress.loaded, attachProgress.size)}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {editing && (
            <div className="mb-2 flex items-center justify-between rounded-lg bg-secondary px-3 py-2 text-xs text-muted-foreground">
              <span>Editing message</span>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setText("");
                }}
                className="font-semibold text-foreground hover:text-primary"
              >
                Cancel
              </button>
            </div>
          )}
          {replyTo && !editing && (
            <div className="mb-2 flex items-center gap-2 rounded-lg border-l-2 border-primary bg-secondary px-3 py-2">
              <Reply className="size-3.5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 text-xs">
                <p className="truncate font-semibold text-primary">
                  Replying to @{replyTo.authorName || "User"}
                </p>
                <p className="truncate text-muted-foreground">{replySnippet(replyTo)}</p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
                className="flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {showEmojiPicker && (
            <div className="mb-2 md:hidden">
              <EmojiPicker onPick={(emoji) => setText((value) => value + emoji)} />
            </div>
          )}
          {showMobileAttachments && (
            <div className="mb-2 space-y-2 md:hidden">
              {[
                {
                  label: "Send",
                  items: [
                    {
                      label: "Photo or video",
                      action: () => mediaInputRef.current?.click(),
                      icon: <ImageIcon className="size-4" />,
                    },
                    {
                      label: "Stickers",
                      action: () => openSidePanel("stickers"),
                      icon: <Sticker className="size-4 text-orange-400" />,
                    },
                    {
                      label: "Document",
                      action: () => fileInputRef.current?.click(),
                      icon: <Paperclip className="size-4" />,
                    },
                    {
                      label: "Audio file",
                      action: () => audioInputRef.current?.click(),
                      icon: <AudioLines className="size-4" />,
                    },
                    {
                      label: "⚡ P2P Direct Share",
                      action: () => p2pFileInputRef.current?.click(),
                      icon: <Zap className="size-4 text-emerald-400" />,
                    },
                    {
                      label: viewOnce
                        ? "View once: ON — next photo/video"
                        : "View once: OFF — tap to arm",
                      action: () =>
                        setViewOnce((v) => {
                          const next = !v;
                          if (next) toast.info("Next photo or video will be view-once");
                          return next;
                        }),
                      icon: <EyeOff className={`size-4 ${viewOnce ? "text-primary" : ""}`} />,
                    },
                    {
                      label: photoHd
                        ? "HD photos: ON — sharper, bigger files"
                        : "HD photos: OFF — tap to sharpen",
                      action: () => {
                        const next = !photoHd;
                        setPhotoHd(next);
                        setPhotoHdState(next);
                        toast.info(
                          next ? "Photos will send in HD" : "Photos will send in standard quality",
                        );
                      },
                      icon: <Sparkles className={`size-4 ${photoHd ? "text-primary" : ""}`} />,
                    },
                  ],
                },
                {
                  label: "Create",
                  items: [
                    {
                      label: "Doodle",
                      action: () => setShowDoodle(true),
                      icon: <Pencil className="size-4" />,
                    },
                    {
                      label: "Draw together",
                      action: () => setShowDrawTogether(true),
                      icon: <PenLine className="size-4" />,
                    },
                    {
                      label: "Edit photo",
                      action: () => editPhotoInputRef.current?.click(),
                      icon: <Paintbrush className="size-4" />,
                    },
                    {
                      label: "Create poll",
                      action: () => setShowPollModal(true),
                      icon: <BarChart2 className="size-4" />,
                    },
                    {
                      label: "Event",
                      action: () => {
                        setEventMode(true);
                        setEventDate("");
                        setEventTime("");
                        setEventPlace("");
                        setShowPollModal(true);
                      },
                      icon: <CalendarDays className="size-4" />,
                    },
                    {
                      label: "Soundboard",
                      action: toggleSoundboard,
                      icon: <Music className="size-4" />,
                    },
                  ],
                },
                {
                  label: "Share",
                  items: [
                    {
                      label: "Share location",
                      action: handleShareLocation,
                      icon: <MapPin className="size-4" />,
                    },
                    {
                      label: "Share live location",
                      action: () => setShowLivePicker(true),
                      icon: <Navigation className="size-4 text-red-400" />,
                    },
                    {
                      label: "Share contact",
                      action: () => setShowShareContact(true),
                      icon: <UserPlus className="size-4" />,
                    },
                  ],
                },
                {
                  label: "Play",
                  items: [
                    {
                      label: "Games 🎮",
                      action: () => openSidePanel("games"),
                      icon: <Gamepad2 className="size-4 text-indigo-400" />,
                    },
                  ],
                },
              ].map((section) => (
                <div key={section.label}>
                  <p className="mb-1 text-[0.625rem] font-bold uppercase tracking-wide text-muted-foreground">
                    {section.label}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {section.items.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setShowMobileAttachments(false);
                          item.action();
                        }}
                        className="flex min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-3 text-center text-[0.6875rem] font-medium leading-tight break-words"
                      >
                        {item.icon}
                        <span className="min-w-0 flex-1">{item.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {viewOnce && (
            <div className="mb-1 flex items-center gap-1.5 self-start rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[0.6875rem] font-semibold text-primary">
              <EyeOff className="size-3.5 shrink-0" />
              <span>View once — next photo or video opens one time</span>
              <button
                type="button"
                onClick={() => setViewOnce(false)}
                aria-label="Turn off view once"
                className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-primary/20"
              >
                <X className="size-3" />
              </button>
            </div>
          )}
          {showLivePicker && (
            <div className="mb-2 w-72 max-w-full rounded-2xl border border-border bg-card p-2 shadow-2xl">
              <p className="px-1 pb-1.5 text-xs font-semibold text-foreground">
                Share live location
              </p>
              <div className="flex flex-col gap-1">
                {LIVE_DURATION_OPTIONS.map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => handleStartLiveLocation(option.ms)}
                    className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-secondary"
                  >
                    <Navigation className="size-4 shrink-0 text-red-400" aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowLivePicker(false)}
                  className="rounded-xl px-2.5 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          {liveShares
            .filter((share) => share.spaceId === space.id)
            .map((share) => (
              <div
                key={share.messageId}
                className="mb-1 flex items-center gap-1.5 self-start rounded-full border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[0.6875rem] font-semibold text-red-500"
              >
                <Navigation className="size-3.5 shrink-0 animate-pulse" aria-hidden="true" />
                <span>
                  Live location on
                  {share.endsAt !== null ? ` · stops ${formatClockTime(share.endsAt)}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void stopLiveShare(share.messageId).then((ok) => {
                      if (!ok) {
                        toast.error("Couldn't stop live location", {
                          description: "Check your connection and try again.",
                        });
                      }
                    });
                  }}
                  aria-label="Stop sharing live location"
                  title="Stop sharing live location"
                  className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-red-500/20"
                >
                  <X className="size-3" />
                </button>
              </div>
            ))}
          {mentionQuery !== null && mentionMatches.length > 0 && (
            <div
              role="listbox"
              aria-label="Mention someone"
              className="thin-scroll mb-2 max-h-44 w-64 overflow-y-auto rounded-xl border border-border bg-card shadow-2xl"
            >
              {mentionMatches.map((name, index) => (
                <button
                  key={name}
                  type="button"
                  role="option"
                  aria-selected={index === Math.min(mentionIndex, mentionMatches.length - 1)}
                  onMouseEnter={() => setMentionIndex(index)}
                  onClick={() => insertMention(name)}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
                    index === Math.min(mentionIndex, mentionMatches.length - 1)
                      ? "bg-primary/15 text-foreground"
                      : "text-muted-foreground hover:bg-secondary"
                  }`}
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[0.625rem] font-bold text-primary">
                    {name.charAt(0).toUpperCase()}
                  </span>
                  <span className="truncate">{name}</span>
                </button>
              ))}
            </div>
          )}
          {qrQuery !== null && (qrMatches.length > 0 || quickReplies.length === 0) && (
            <div
              role="listbox"
              aria-label="Quick replies"
              className="thin-scroll mb-2 max-h-44 w-72 overflow-y-auto rounded-xl border border-border bg-card shadow-2xl"
            >
              {qrMatches.length === 0 ? (
                <p className="px-3 py-2.5 text-[0.6875rem] text-muted-foreground">
                  No quick replies yet — tap ⚡ to add some.
                </p>
              ) : (
                qrMatches.map((reply, index) => (
                  <button
                    key={reply.id}
                    type="button"
                    role="option"
                    aria-selected={index === Math.min(qrIndex, qrMatches.length - 1)}
                    onMouseEnter={() => setQrIndex(index)}
                    onClick={() => insertQuickReply(reply)}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left transition-colors ${
                      index === Math.min(qrIndex, qrMatches.length - 1)
                        ? "bg-primary/15"
                        : "hover:bg-secondary"
                    }`}
                  >
                    <span className="shrink-0 rounded-md bg-primary/15 px-1.5 py-0.5 font-mono text-[0.625rem] font-bold text-primary">
                      /{reply.shortcut}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-foreground">
                      {reply.hint ?? reply.text}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
          {scheduledForChat.length > 0 && (
            <div className="mb-2 flex flex-col gap-1">
              {scheduledForChat.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary/10 px-3 py-1.5 text-[0.6875rem]"
                >
                  <Clock className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="shrink-0 font-bold text-primary">
                    {formatScheduleTime(item.at)}
                  </span>
                  {item.repeat && (
                    <span
                      title={`Repeats ${repeatLabel(item.repeat).toLowerCase()} — cancel stops the whole series`}
                      className="shrink-0 rounded-full bg-primary/20 px-1.5 py-0.5 text-[0.625rem] font-bold text-primary"
                    >
                      🔁 {repeatLabel(item.repeat)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">{item.text}</span>
                  <button
                    type="button"
                    onClick={() => cancelScheduled(item.id)}
                    aria-label="Cancel scheduled message"
                    title="Cancel scheduled message"
                    className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-destructive"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {/* Mobile: flex-nowrap so the whole composer stays on ONE line —
            the buttons are shrink-0 and the textarea gives up width
            (min-w-0) instead of pushing Send onto a second row. Desktop
            keeps wrapping: its attach tray is far too wide for one line. */}
          <div className="flex flex-nowrap items-end gap-1 md:flex-wrap md:gap-2">
            <div className="hidden shrink-0 flex-wrap gap-1 md:flex">
              <IconBtn label="⚡ P2P Direct Share" onClick={() => p2pFileInputRef.current?.click()}>
                <Zap className="size-4 text-emerald-400" />
              </IconBtn>
              <IconBtn label="Send image" onClick={() => mediaInputRef.current?.click()}>
                <ImageIcon className="size-4" />
              </IconBtn>
              <IconBtn label="Stickers" onClick={() => openSidePanel("stickers")}>
                <Sticker className="size-4 text-orange-400" />
              </IconBtn>
              <IconBtn
                label="Send next photo or video as view-once"
                onClick={() => {
                  setViewOnce((v) => {
                    const next = !v;
                    if (next) toast.info("Next photo or video will be view-once");
                    return next;
                  });
                }}
                className={viewOnce ? "text-primary ring-1 ring-primary" : ""}
              >
                <EyeOff className="size-4" />
              </IconBtn>
              <IconBtn
                label={
                  photoHd
                    ? "Send photos in HD (tap for standard)"
                    : "Send photos in standard quality (tap for HD)"
                }
                onClick={() => {
                  const next = !photoHd;
                  setPhotoHd(next);
                  setPhotoHdState(next);
                  toast.info(
                    next ? "Photos will send in HD" : "Photos will send in standard quality",
                  );
                }}
                className={photoHd ? "text-primary ring-1 ring-primary" : ""}
              >
                <Sparkles className="size-4" />
              </IconBtn>
              <IconBtn label="Send document" onClick={() => fileInputRef.current?.click()}>
                <Paperclip className="size-4" />
              </IconBtn>
              <IconBtn label="Send audio file" onClick={() => audioInputRef.current?.click()}>
                <AudioLines className="size-4" />
              </IconBtn>
              <IconBtn label="Share Location" onClick={handleShareLocation}>
                <MapPin className="size-4 text-emerald-400" />
              </IconBtn>
              <IconBtn label="Share live location" onClick={() => setShowLivePicker(true)}>
                <Navigation className="size-4 text-red-400" />
              </IconBtn>
              <IconBtn label="Soundboard FX" onClick={toggleSoundboard}>
                <Music className="size-4 text-purple-400" />
              </IconBtn>
              <IconBtn label="Create Poll" onClick={() => setShowPollModal(true)}>
                <BarChart2 className="size-4" />
              </IconBtn>
              <IconBtn
                label="Create event"
                onClick={() => {
                  setEventMode(true);
                  setEventDate("");
                  setEventTime("");
                  setEventPlace("");
                  setShowPollModal(true);
                }}
              >
                <CalendarDays className="size-4" />
              </IconBtn>
              <IconBtn label="Doodle" onClick={() => setShowDoodle(true)}>
                <Pencil className="size-4" />
              </IconBtn>
              <IconBtn label="Draw together" onClick={() => setShowDrawTogether(true)}>
                <PenLine className="size-4" />
              </IconBtn>
              <IconBtn label="Games" onClick={() => openSidePanel("games")}>
                <Gamepad2 className="size-4 text-indigo-400" />
              </IconBtn>
              <IconBtn label="Edit photo" onClick={() => editPhotoInputRef.current?.click()}>
                <Paintbrush className="size-4" />
              </IconBtn>
              <IconBtn label="Share contact" onClick={() => setShowShareContact(true)}>
                <UserPlus className="size-4" />
              </IconBtn>
            </div>
            <button
              type="button"
              onClick={() => setShowEmojiPicker((value) => !value)}
              aria-label="Show emoji picker"
              aria-expanded={showEmojiPicker}
              className="mobile-icon-button !size-9 shrink-0 md:hidden"
            >
              <Smile className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => setShowMobileAttachments((value) => !value)}
              aria-label="Show attachment options"
              aria-expanded={showMobileAttachments}
              className="mobile-icon-button !size-9 shrink-0 md:hidden"
            >
              <Plus className="size-5" />
            </button>
            <textarea
              ref={composerRef}
              value={text}
              onChange={(e) => {
                handleTyping(e.target.value);
                updateMentionQuery(
                  e.target.value,
                  e.currentTarget.selectionStart ?? e.target.value.length,
                );
                updateQrQuery(
                  e.target.value,
                  e.currentTarget.selectionStart ?? e.target.value.length,
                );
              }}
              onPaste={handleComposerPaste}
              onKeyDown={(e) => {
                // @mention picker intercepts Escape first, then navigation/confirm keys.
                if (mentionQuery !== null && e.key === "Escape") {
                  e.preventDefault();
                  setMentionQuery(null);
                  return;
                }
                if (mentionQuery !== null && mentionMatches.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setMentionIndex((i) => (i + 1) % mentionMatches.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setMentionIndex((i) => (i - 1 + mentionMatches.length) % mentionMatches.length);
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    insertMention(
                      mentionMatches[Math.min(mentionIndex, mentionMatches.length - 1)] ?? "",
                    );
                    return;
                  }
                }
                // Quick-reply picker: same keys, right after the mention list.
                if (qrQuery !== null && e.key === "Escape") {
                  e.preventDefault();
                  setQrQuery(null);
                  return;
                }
                if (qrQuery !== null && qrMatches.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setQrIndex((i) => (i + 1) % qrMatches.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setQrIndex((i) => (i - 1 + qrMatches.length) % qrMatches.length);
                    return;
                  }
                  if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    const picked = qrMatches[Math.min(qrIndex, qrMatches.length - 1)];
                    if (picked) insertQuickReply(picked);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submitText();
                  return;
                }
                // WhatsApp desktop: ↑ in an EMPTY composer starts editing your
                // last message. Anything typed keeps the normal caret behavior;
                // polls, vote markers and unsent (queued) messages are skipped.
                if (e.key === "ArrowUp" && text === "" && !editing && !readOnlyForMe) {
                  const last = [...messages]
                    .reverse()
                    .find(
                      (m) =>
                        m.authorId === userId &&
                        m.kind === "text" &&
                        Boolean(m.text?.trim()) &&
                        !m.queued &&
                        !m.text?.startsWith(POLL_VOTE_PREFIX) &&
                        !m.text?.startsWith(REPORT_PREFIX) &&
                        !isGameControl(m.text) &&
                        !readPoll(m.text ?? "") &&
                        !readGame(m.text ?? "") &&
                        !readWordBattle(m.text ?? "") &&
                        !readWatch(m.text ?? "") &&
                        !isDrawGuessControl(m.text),
                    );
                  if (last) {
                    e.preventDefault();
                    handleStartEdit(last);
                  }
                }
              }}
              rows={1}
              disabled={readOnlyForMe}
              placeholder={
                readOnlyForMe
                  ? t("chat.readonly")
                  : slowRemaining > 0
                    ? t("chat.slowMode").replace("{n}", String(slowRemaining))
                    : editing
                      ? t("chat.editMsg")
                      : replyTo
                        ? t("chat.replying").replace("{name}", replyTo.authorName || "User")
                        : t("chat.message")
              }
              aria-label={editing ? t("chat.editMsg") : t("chat.message")}
              className="thin-scroll min-w-0 max-h-32 min-h-11 flex-1 basis-24 resize-none overflow-hidden rounded-xl bg-card px-3 py-2.5 text-sm leading-relaxed outline-none ring-1 ring-input focus:ring-primary"
            />
            <IconBtn
              label={dictating ? t("chat.voiceStop") : t("chat.voiceType")}
              onClick={toggleDictation}
              disabled={readOnlyForMe}
              className={dictating ? "bg-primary/15 !text-primary animate-pulse" : ""}
            >
              <Captions className="size-4" />
            </IconBtn>
            <IconBtn
              label={recording ? "Stop recording" : "Record voice note"}
              onClick={toggleRecording}
              className={recording ? "bg-destructive text-foreground animate-bounce" : ""}
            >
              {recording ? <Square className="size-4" /> : <Mic className="size-4" />}
            </IconBtn>
            <IconBtn
              label="Quick replies"
              onClick={() => setShowQuickReplies(true)}
              disabled={readOnlyForMe}
              className={showQuickReplies ? "bg-primary/15 !text-primary" : ""}
            >
              <Zap className="size-4" />
            </IconBtn>
            <div className="relative shrink-0">
              <IconBtn
                label="Send later"
                onClick={() => {
                  if (showScheduleMenu) setShowScheduleMenu(false);
                  else openScheduleMenu();
                }}
                className={showScheduleMenu ? "bg-primary/15 !text-primary" : ""}
              >
                <Clock className="size-4" />
              </IconBtn>
              {showScheduleMenu && (
                <div className="absolute bottom-12 right-0 z-40 w-64 rounded-xl border border-border bg-card p-3 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
                  <p className="mb-2 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
                    Send later
                  </p>
                  <input
                    type="datetime-local"
                    value={scheduleAt}
                    aria-label="Send time"
                    onChange={(e) => setScheduleAt(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                  />
                  <select
                    value={scheduleRepeat}
                    aria-label="Repeat"
                    onChange={(e) => setScheduleRepeat(e.target.value as "once" | RepeatId)}
                    className="mt-2 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="once">Send once</option>
                    {REPEAT_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        🔁 {option.label}
                      </option>
                    ))}
                  </select>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={handleScheduleMessage}
                      disabled={!text.trim()}
                      className="flex-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      Schedule
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowScheduleMenu(false)}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                    >
                      Cancel
                    </button>
                  </div>
                  <p className="mt-2 text-[0.625rem] text-muted-foreground">
                    Goes out automatically while the app is open. A 🔁 repeat lines up the next one
                    by itself.
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => void submitText()}
              aria-label="Send message"
              disabled={readOnlyForMe || sending || slowRemaining > 0}
              className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-transform hover:scale-105 disabled:opacity-40 md:size-11"
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </button>
          </div>
          <input
            ref={editPhotoInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const input = e.target;
              const file = input.files?.[0];
              if (file) setAnnotateSrc(URL.createObjectURL(file));
              input.value = "";
            }}
          />
          <input
            ref={mediaInputRef}
            type="file"
            accept={ACCEPT_IMAGE_VIDEO}
            multiple
            hidden
            onChange={(e) => {
              const input = e.target;
              const picked = Array.from(input.files ?? []);
              if (picked.length === 0) return;
              // Snapshot the batch and reset the picker only AFTER it has been
              // read. Clearing `value` straight away can invalidate the File
              // handles this batch still has to read across several awaits
              // (magic bytes, encode, upload) — which is what made a freshly
              // picked file look empty on the first attempt.
              void handleFiles(picked)
                .catch(() => undefined)
                .finally(() => {
                  input.value = "";
                });
            }}
          />
          <input
            ref={audioInputRef}
            type="file"
            accept={ACCEPT_AUDIO}
            hidden
            onChange={(e) => {
              const input = e.target;
              const picked = Array.from(input.files ?? []);
              if (picked.length === 0) return;
              // Snapshot the batch and reset the picker only AFTER it has been
              // read. Clearing `value` straight away can invalidate the File
              // handles this batch still has to read across several awaits
              // (magic bytes, encode, upload) — which is what made a freshly
              // picked file look empty on the first attempt.
              void handleFiles(picked)
                .catch(() => undefined)
                .finally(() => {
                  input.value = "";
                });
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_DOCUMENT}
            multiple
            hidden
            onChange={(e) => {
              const input = e.target;
              const picked = Array.from(input.files ?? []);
              if (picked.length === 0) return;
              // Snapshot the batch and reset the picker only AFTER it has been
              // read. Clearing `value` straight away can invalidate the File
              // handles this batch still has to read across several awaits
              // (magic bytes, encode, upload) — which is what made a freshly
              // picked file look empty on the first attempt.
              void handleFiles(picked)
                .catch(() => undefined)
                .finally(() => {
                  input.value = "";
                });
            }}
          />
          <input
            ref={p2pFileInputRef}
            type="file"
            accept={`${ACCEPT_IMAGE_VIDEO},${ACCEPT_AUDIO},${ACCEPT_DOCUMENT}`}
            multiple
            hidden
            onChange={(e) => {
              const input = e.target;
              const picked = Array.from(input.files ?? []);
              if (picked.length === 0) return;
              void handleP2PFileShare(picked)
                .catch(() => undefined)
                .finally(() => {
                  input.value = "";
                });
            }}
          />
          <input
            ref={wallpaperFileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              void handleWallpaperPick(file);
            }}
          />
        </div>
      </footer>

      {/* Chat Lock PIN setup — shown when the first lock is requested and
          no app passcode / Chat Lock PIN exists yet. */}
      {showChatLockSetup && space && (
        <ChatLockDialog
          mode="setup"
          codes={[space.code]}
          onClose={() => setShowChatLockSetup(false)}
        />
      )}

      {/* PIN Setup Modal */}
      {showPinSetup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-xs max-h-[90dvh] overflow-y-auto thin-scroll rounded-3xl bg-card border border-border p-5 shadow-2xl flex flex-col items-center text-center space-y-4">
            <div className="flex size-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <KeyRound className="size-6" />
            </div>
            <div>
              <h3 className="font-bold text-sm">Space Lock PIN</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Protect this Space with a 4-digit code
              </p>
            </div>
            <input
              type="password"
              maxLength={4}
              value={newPinInput}
              onChange={(e) => setNewPinInput(e.target.value)}
              placeholder="1234"
              className="w-32 text-center font-mono text-xl tracking-widest rounded-xl bg-background py-2 outline-none ring-1 ring-input focus:ring-primary"
            />
            <div className="flex gap-2 w-full pt-1">
              {spacePin ? (
                <button
                  type="button"
                  onClick={removePin}
                  className="flex-1 rounded-xl bg-secondary py-2 text-xs font-semibold text-destructive hover:bg-destructive/10"
                >
                  Remove PIN
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPinSetup(false)}
                  className="flex-1 rounded-xl bg-secondary py-2 text-xs font-semibold text-muted-foreground"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={savePin}
                className="flex-1 rounded-xl bg-primary py-2 text-xs font-bold text-primary-foreground"
              >
                Save PIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Media Gallery Modal */}
      {showGalleryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-2xl rounded-2xl bg-card border border-border p-5 shadow-2xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <FolderOpen className="size-5 text-primary" />
                <h3 className="font-bold text-sm">
                  Space Media Gallery ({filteredGallery.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGalleryModal(false)}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex gap-1 overflow-x-auto thin-scroll border-b border-border py-2 text-xs">
              {(["all", "image", "video", "audio", "file"] as MediaTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveMediaTab(tab)}
                  className={
                    "rounded-lg px-3 py-1.5 capitalize font-medium transition-colors shrink-0 " +
                    (activeMediaTab === tab
                      ? "bg-primary text-primary-foreground font-bold"
                      : "text-muted-foreground hover:bg-secondary")
                  }
                >
                  {tab === "all" ? "All Media" : tab + "s"}
                </button>
              ))}
            </div>

            <div className="thin-scroll flex-1 overflow-y-auto my-3 p-1">
              {filteredGallery.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">
                  No attachments found in this category.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {filteredGallery.map((m) => (
                    <div
                      key={m.id}
                      className="relative group rounded-xl border border-border bg-background p-2 flex flex-col justify-between"
                    >
                      {m.kind === "image" && m.dataUrl && (
                        <button
                          type="button"
                          onClick={() => m.dataUrl && openLightbox(m.dataUrl)}
                          aria-label={`Open ${m.fileName || "photo"} full size`}
                          className="block w-full cursor-pointer rounded-lg"
                        >
                          <SafeImg
                            src={m.dataUrl}
                            alt={m.fileName || "Shared photo"}
                            label="Photo"
                            className="h-28 w-full object-cover rounded-lg hover:opacity-90 transition-opacity"
                          />
                        </button>
                      )}
                      {m.kind === "video" && (
                        <video
                          src={m.dataUrl}
                          controls
                          className="h-28 w-full object-cover rounded-lg bg-black"
                        />
                      )}
                      {m.kind === "audio" && (
                        <div className="p-3 flex flex-col items-center justify-center gap-2 bg-secondary/50 rounded-lg h-28 text-center">
                          <AudioLines className="size-8 text-primary" />
                          <span className="text-[0.625rem] font-semibold truncate w-full">
                            {m.fileName || "Voice Note"}
                          </span>
                        </div>
                      )}
                      {m.kind === "file" && (
                        <div className="p-3 flex flex-col items-center justify-center gap-2 bg-secondary/50 rounded-lg h-28 text-center">
                          <FileText className="size-8 text-primary" />
                          <span className="text-[0.625rem] font-semibold truncate w-full">
                            {m.fileName || "Document"}
                          </span>
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between text-[0.625rem] text-muted-foreground">
                        <span className="truncate">{m.authorName}</span>
                        <button
                          type="button"
                          onClick={() => void handleSaveAttachment(m.dataUrl, m.fileName)}
                          className="flex items-center gap-1 text-primary hover:underline font-semibold"
                        >
                          <Download className="size-3" /> Save
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Message Info — read receipts for your own message (polls live). */}
      {infoMessage && spaceCode && (
        <MessageInfoDialog
          message={infoMessage}
          spaceCode={spaceCode}
          namesById={memberNamesById}
          onClose={() => setInfoMessage(null)}
        />
      )}

      {/* Poll votes — who picked which option, latest vote per person. */}
      {pollVotesFor && (
        <PollVotesDialog
          message={pollVotesFor}
          messages={messages}
          namesById={memberNamesById}
          currentUserId={userId}
          onClose={() => setPollVotesFor(null)}
        />
      )}

      {/* Starred Messages Modal */}
      {showStarredModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-2xl bg-card border border-border p-5 shadow-2xl flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Star className="size-5 text-amber-400 fill-amber-400" />
                <h3 className="font-bold text-sm">
                  Starred Messages ({starredMessagesList.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStarredModal(false)}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="thin-scroll flex-1 overflow-y-auto my-3 space-y-3 pr-1">
              {starredMessagesList.length === 0 ? (
                <p className="py-10 text-center text-xs text-muted-foreground">
                  No starred messages yet. Hover over any message and click the Star icon to
                  bookmark it!
                </p>
              ) : (
                starredMessagesList.map((m) => (
                  <MessageBubble
                    key={m.id}
                    message={m}
                    mine={m.authorId === userId}
                    accent={spaceAccent}
                    allMessages={messages}
                    currentUserId={userId}
                    onPollVote={handlePollVote}
                    onGameAction={handleGameAction}
                    onWordGuess={handleWordGuess}
                    onWatchTogether={openWatchPlayer}
                    onDrawGuess={openDrawGuess}
                    onForward={onForward}
                    onOpenImage={openLightbox}
                    onOpenViewOnce={handleOpenViewOnce}
                    onPin={(message) => {
                      handlePin(message);
                      setShowStarredModal(false);
                    }}
                    onStar={toggleStar}
                    onReply={(message) => {
                      // Close the overlay first so the reply chip + composer are visible.
                      setShowStarredModal(false);
                      handleReplyQuote(message);
                    }}
                    isStarred={true}
                    onToggleReaction={(emoji) => handleToggleReaction(m, emoji)}
                    onEdit={(message) => {
                      setShowStarredModal(false);
                      handleStartEdit(message);
                    }}
                    onDelete={(message) => {
                      void handleDeleteForEveryone(message);
                    }}
                    onDeleteForMe={handleDeleteForMe}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showDeleteSpaceModal && space && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-space-title"
            className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                <Trash2 className="size-5" />
              </span>
              <div>
                <h3 id="delete-space-title" className="font-bold">
                  Delete “{chatTitle}”?
                </h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose whether to remove it just from your list or for everyone.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="delete-space-me"
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3"
              >
                <input
                  id="delete-space-me"
                  type="radio"
                  name="delete-space-mode"
                  value="me"
                  checked={deleteSpaceMode === "me"}
                  onChange={() => setDeleteSpaceMode("me")}
                  className="mt-0.5 accent-primary"
                />
                <span>
                  <span className="block text-sm font-semibold">Delete for me</span>
                  <span className="block text-xs text-muted-foreground">
                    Removes this space and its messages from your device. Others keep access.
                  </span>
                </span>
              </label>

              <label
                htmlFor="delete-space-all"
                className={`flex items-start gap-3 rounded-xl border border-border p-3 ${space.ownerId === userId ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
              >
                <input
                  id="delete-space-all"
                  type="radio"
                  name="delete-space-mode"
                  value="everyone"
                  checked={deleteSpaceMode === "everyone"}
                  onChange={() => setDeleteSpaceMode("everyone")}
                  disabled={space.ownerId !== userId}
                  className="mt-0.5 accent-destructive"
                />
                <span>
                  <span className="block text-sm font-semibold">Delete for everyone</span>
                  <span className="block text-xs text-muted-foreground">
                    Permanently deletes the space and all its messages for every member.
                  </span>
                </span>
              </label>
              {space.ownerId !== userId && (
                <p className="px-1 text-[0.6875rem] text-muted-foreground">
                  Only the owner can delete for everyone. This space may have been created before
                  ownership tracking was added.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteSpaceModal(false)}
                disabled={deletingSpace}
                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-muted-foreground hover:bg-secondary disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteSpace()}
                disabled={deletingSpace}
                className="rounded-xl bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground hover:opacity-90 disabled:opacity-50"
              >
                {deletingSpace ? "Deleting…" : "Delete space"}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Quick replies manager */}
      {showQuickReplies && (
        <QuickRepliesModal open={showQuickReplies} onClose={() => setShowQuickReplies(false)} />
      )}

      {/* Space QR Invite Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-3xl bg-card border border-border p-6 shadow-2xl flex flex-col items-center text-center space-y-4">
            <div className="flex w-full items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <QrCode className="size-5 text-primary" />
                <h3 className="font-bold text-sm">Space QR Invite</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="flex flex-col items-center rounded-2xl border border-border bg-white p-4 shadow-inner">
              <QRCodeSVG
                value={inviteUrl || space.code}
                size={224}
                level="M"
                includeMargin
                title={inviteUrl ? `Join ${chatTitle}` : `Space code ${space.code}`}
              />
              <p className="mt-2 text-xs font-mono font-bold text-slate-800 tracking-wider">
                SPACE CODE: {space.code}
              </p>
            </div>

            <div>
              <h4 className="font-bold text-sm text-foreground">{chatTitle}</h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                {inviteUrl
                  ? "Scan to open the invite and join this Space."
                  : "Scan the code, then enter this Space number in the app to join."}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void copyInviteLink()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-xs font-bold text-primary-foreground transition-transform hover:scale-102"
            >
              {copiedInvite ? <Check className="size-4" /> : <Copy className="size-4" />}
              <span>
                {copiedInvite ? "Copied!" : inviteUrl ? "Copy Invite Link" : "Copy Space Code"}
              </span>
            </button>
          </div>
        </div>
      )}

      {showPollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto thin-scroll rounded-2xl bg-card border border-border p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                {eventMode ? (
                  <CalendarDays className="size-5 text-primary" />
                ) : (
                  <BarChart2 className="size-5 text-primary" />
                )}
                <h3 className="font-bold text-sm">
                  {eventMode ? t("event.title") : "Create a Space Poll"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowPollModal(false);
                  setEventMode(false);
                }}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div>
              <label
                htmlFor="poll-question"
                className="text-xs font-semibold text-muted-foreground uppercase tracking-wider"
              >
                {eventMode ? t("event.nameLabel") : "Question"}
              </label>
              <input
                id="poll-question"
                type="text"
                value={pollQuestion}
                onChange={(e) => setPollQuestion(e.target.value)}
                placeholder={eventMode ? t("event.titlePh") : "e.g. What time should we call?"}
                className="mt-1 w-full rounded-xl bg-background px-3 py-2 text-sm outline-none ring-1 ring-input focus:ring-primary"
              />
            </div>

            {eventMode && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      {t("event.date")}
                    </span>
                    <input
                      type="date"
                      value={eventDate}
                      onChange={(e) => setEventDate(e.target.value)}
                      className="mt-1 w-full rounded-xl bg-background px-3 py-2 text-sm outline-none ring-1 ring-input focus:ring-primary"
                    />
                  </label>
                  <label className="min-w-0 flex-1">
                    <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      {t("event.time")}
                    </span>
                    <input
                      type="time"
                      value={eventTime}
                      onChange={(e) => setEventTime(e.target.value)}
                      className="mt-1 w-full rounded-xl bg-background px-3 py-2 text-sm outline-none ring-1 ring-input focus:ring-primary"
                    />
                  </label>
                </div>
                <label>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {t("event.place")}
                  </span>
                  <input
                    type="text"
                    value={eventPlace}
                    onChange={(e) => setEventPlace(e.target.value)}
                    className="mt-1 w-full rounded-xl bg-background px-3 py-2 text-sm outline-none ring-1 ring-input focus:ring-primary"
                  />
                </label>
              </div>
            )}

            {!eventMode && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Options
                </p>
                {pollOptions.map((opt, i) => (
                  <div key={i} className="flex gap-2 items-center">
                    {pollQuiz && (
                      <button
                        type="button"
                        onClick={() => setPollCorrect(i)}
                        aria-label={`Mark option ${i + 1} as the correct answer`}
                        aria-pressed={pollCorrect === i}
                        title="This is the right answer"
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full border text-[0.625rem] font-bold transition-colors ${
                          pollCorrect === i
                            ? "border-emerald-500 bg-emerald-500 text-white"
                            : "border-border text-muted-foreground hover:border-emerald-400 hover:text-emerald-500"
                        }`}
                      >
                        {pollCorrect === i ? "✓" : i + 1}
                      </button>
                    )}
                    <input
                      type="text"
                      value={opt}
                      aria-label={`Poll option ${i + 1}`}
                      onChange={(e) => {
                        const copy = [...pollOptions];
                        copy[i] = e.target.value;
                        setPollOptions(copy);
                      }}
                      placeholder={`Option ${i + 1}`}
                      className="flex-1 rounded-xl bg-background px-3 py-2 text-xs outline-none ring-1 ring-input focus:ring-primary"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPollOptions(pollOptions.filter((_, idx) => idx !== i))}
                        className="text-muted-foreground hover:text-destructive text-xs"
                      >
                        <X className="size-4" />
                      </button>
                    )}
                  </div>
                ))}
                {pollOptions.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions([...pollOptions, ""])}
                    className="text-xs font-semibold text-primary hover:underline mt-1"
                  >
                    + Add Option
                  </button>
                )}
              </div>
            )}

            {!eventMode && pollQuiz && (
              <p className="text-[0.6875rem] font-medium text-emerald-500/90">
                🎯 Tap the number beside the right answer — voters see ✅/❌ after they pick.
              </p>
            )}

            {!eventMode && (
              <>
                <label
                  className={`flex items-center gap-2 text-xs ${
                    pollQuiz
                      ? "cursor-not-allowed text-muted-foreground/50"
                      : "cursor-pointer text-muted-foreground"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={pollMultiple && !pollQuiz}
                    disabled={pollQuiz}
                    onChange={(e) => setPollMultiple(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  Allow multiple answers{pollQuiz ? " (off in quiz mode)" : ""}
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={pollQuiz}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setPollQuiz(on);
                      // One right answer per person: force single-answer and
                      // pre-mark the first row so Create Poll is never blocked.
                      if (on) {
                        setPollMultiple(false);
                        setPollCorrect((current) => current ?? 0);
                      } else {
                        setPollCorrect(null);
                      }
                    }}
                    className="size-4 accent-primary"
                  />
                  🎯 Quiz mode — one option is correct
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={pollAnonymous}
                    onChange={(e) => setPollAnonymous(e.target.checked)}
                    className="size-4 accent-primary"
                  />
                  Anonymous votes — nobody sees who picked what
                </label>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowPollModal(false);
                  setEventMode(false);
                }}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => (eventMode ? void createEvent() : void createPoll())}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-transform hover:scale-105"
              >
                {eventMode ? t("event.title") : "Create Poll"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDoodle && (
        <DoodleModal
          onClose={() => setShowDoodle(false)}
          onSend={(file) => {
            // The doodle becomes a regular image message: same validation,
            // upload, gallery, save and data-saver path as any photo.
            setShowDoodle(false);
            void handleFiles([file]).catch(() => undefined);
          }}
        />
      )}

      {showDrawTogether && (
        <DrawTogetherModal
          spaceCode={space.code}
          onClose={() => setShowDrawTogether(false)}
          onSend={(file) => {
            // The shared sheet becomes a regular image message — same path
            // as a doodle. The sheet itself stays saved on both devices.
            setShowDrawTogether(false);
            void handleFiles([file]).catch(() => undefined);
          }}
        />
      )}

      {watchVideoId && (
        <WatchTogetherModal
          videoId={watchVideoId}
          spaceCode={space.code}
          onClose={() => setWatchVideoId(null)}
        />
      )}

      {drawGuessCard && (
        <DrawGuessModal
          spaceCode={space.code}
          cardId={drawGuessCard.id}
          drawerId={drawGuessCard.authorId}
          drawerName={drawGuessCard.authorName || "The drawer"}
          myUserId={userId}
          myName={myName}
          round0={lastDrawGuessRound(drawGuessCard, messages)}
          onResult={(resultText) => {
            // The drawer posts this when a round ends — it persists the
            // score as a hidden message, exactly like a poll vote.
            void sendMessage({
              spaceId: drawGuessCard.spaceId,
              kind: "text",
              text: resultText,
            }).then((ok) => {
              if (!ok) toast.error("The round result couldn't be saved");
            });
          }}
          onClose={() => setDrawGuessCard(null)}
        />
      )}

      {annotateSrc && (
        <DoodleModal
          backgroundImage={annotateSrc}
          onClose={closeAnnotate}
          onSend={(file) => {
            // The annotated copy goes out as a normal image message — the
            // original photo in the chat is untouched.
            closeAnnotate();
            void handleFiles([file]).catch(() => undefined);
          }}
        />
      )}

      <ChatInfoDialog
        open={showChatInfo}
        onClose={() => setShowChatInfo(false)}
        title={chatTitle}
        code={space.code}
        hasPassword={Boolean(space.hasPassword)}
        photo={headerPhoto}
        members={memberList.map((m) => {
          const seenAt = lastSeenMap[m.userId];
          return {
            ...m,
            online: membersReady && otherMembers.some((o) => o.userId === m.userId),
            ...(typeof seenAt === "number" ? { lastSeenAt: seenAt } : {}),
          };
        })}
        mediaCount={mediaCount}
        muted={spaceMuted}
        directPartner={directPartner}
        blocked={partnerBlocked}
        about={directPartner ? (profileAbouts[directPartner.userId] ?? null) : null}
        onViewMedia={() => {
          setShowChatInfo(false);
          setShowGalleryModal(true);
        }}
        onMuteToggle={() =>
          muteChatFor(
            spaceMuted ? null : MUTE_FOREVER,
            spaceMuted ? "Chat unmuted" : "Muted until you turn it back off",
          )
        }
        onExport={() => {
          setShowChatInfo(false);
          exportChatHistory();
        }}
        onShare={() => {
          setShowChatInfo(false);
          shareSpace();
        }}
        onClearChat={() => {
          setShowChatInfo(false);
          handleClearChat();
        }}
        onBlockToggle={() => {
          if (!directPartner) return;
          if (partnerBlocked) {
            unblockUser(directPartner.userId);
            toast.success(`Unblocked ${directPartner.name}`);
          } else {
            blockUser(directPartner.userId, directPartner.name);
            toast.success(`Blocked ${directPartner.name}`, {
              description:
                "Their messages are hidden everywhere. Unblock in Settings → Identity & Code.",
            });
          }
        }}
      />

      {showShareContact && (
        <ShareContactModal
          contacts={contacts}
          photos={photos}
          myUserId={userId}
          myName={myName}
          onShare={(card) => {
            // The card is an ordinary text message with a hidden marker —
            // MessageBubble turns it into the tappable Add friend card.
            setShowShareContact(false);
            void sendMessage({ spaceId: space.id, kind: "text", text: encodeContactCard(card) })
              .then((ok) => {
                if (!ok && !isOffline()) sendFailureToast();
              })
              .catch(() => sendFailureToast());
          }}
          onClose={() => setShowShareContact(false)}
        />
      )}

      {lightbox && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background/95 p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeLightbox();
          }}
        >
          <div className="absolute right-5 top-5 flex max-w-[calc(100vw-2.5rem)] flex-wrap items-center justify-end gap-2 overflow-x-auto">
            {(lightboxZoom === 1 || lightboxShowControls) &&
              (lightboxViewOnce ? (
                // A view-once viewing is deliberately bare: no filters, no
                // download — the one open IS the whole feature.
                <span className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[0.6875rem] font-semibold text-foreground shadow-xl border border-border">
                  <EyeOff className="size-3.5 text-primary" />
                  View once · no download
                </span>
              ) : (
                <>
                  {!lightboxIsVideo && (
                    <>
                      <div className="flex items-center gap-1 rounded-full bg-card px-2 py-1 shadow-xl border border-border">
                        <Sliders className="size-3.5 text-primary ml-1" />
                        {(["none", "grayscale", "sepia", "vintage", "neon"] as PhotoFilter[]).map(
                          (f) => (
                            <button
                              key={f}
                              type="button"
                              onClick={() => setActivePhotoFilter(f)}
                              className={
                                "rounded-full px-2 py-0.5 text-[0.625rem] font-medium capitalize transition-colors " +
                                (activePhotoFilter === f
                                  ? "bg-primary text-primary-foreground font-bold"
                                  : "text-muted-foreground hover:text-foreground")
                              }
                            >
                              {f}
                            </button>
                          ),
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void startAnnotateFromLightbox();
                        }}
                        className="flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-xl hover:text-primary transition-colors"
                      >
                        <Paintbrush className="size-4" />
                        <span>Edit</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      // No guessed extension — the saver names the file from the
                      // real MIME of the bytes, so a video never lands as .jpg.
                      void handleSaveAttachment(
                        lightbox,
                        lightboxIsVideo
                          ? `heymamaey-video-${Date.now()}`
                          : `heymamaey-photo-${Date.now()}`,
                      );
                    }}
                    className="flex items-center gap-1.5 rounded-full bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-xl hover:text-primary transition-colors"
                  >
                    <Download className="size-4" />
                    <span>{lightboxIsVideo ? "Download Video" : "Download Photo"}</span>
                  </button>
                </>
              ))}
            <button
              type="button"
              aria-label="Close image"
              className="rounded-full bg-card p-2 text-muted-foreground hover:text-foreground transition-colors"
              onClick={() => closeLightbox()}
            >
              <X className="size-4" />
            </button>
          </div>
          {lightboxIsVideo ? (
            lightboxFailed ? (
              <MediaFallback
                label="Video"
                hint="Check your connection and try opening it again."
                className="w-72 max-w-full"
              />
            ) : (
              <video
                src={lightbox}
                controls
                autoPlay
                onError={() => setLightboxFailed(true)}
                className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl border border-border bg-black"
              />
            )
          ) : (
            <div
              ref={lightboxZoomRef}
              className="flex max-h-[85vh] max-w-full items-center justify-center"
              style={{ touchAction: "none" }}
              onPointerDown={onZoomPointerDown}
              onPointerMove={onZoomPointerMove}
              onPointerUp={onZoomPointerEnd}
              onPointerCancel={onZoomPointerEnd}
            >
              <SafeImg
                src={lightbox}
                alt="Full size attachment"
                label="Photo"
                hint="Check your connection and try opening it again."
                style={{
                  filter: getPhotoFilterStyle(),
                  transform: `translate3d(${lightboxPan.x}px, ${lightboxPan.y}px, 0) scale(${lightboxZoom})`,
                  transition: lightboxGesturing ? "none" : "transform 0.18s ease",
                  cursor: lightboxZoom > 1 ? "grab" : "zoom-in",
                  userSelect: "none",
                }}
                className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl border border-border"
              />
            </div>
          )}
        </div>
      )}
      {showSoundboard && (
        <div className="absolute bottom-24 left-4 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-3 shadow-2xl animate-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between border-b border-border pb-2 mb-2">
            <div className="flex items-center gap-1.5 font-bold text-xs">
              <Music className="size-4 text-purple-400" />
              <span>Synthesized Soundboard FX</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSoundboard(false)}
              className="rounded-full p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: "Cheer 👏", fx: "cheer" },
              { label: "Airhorn 🎺", fx: "airhorn" },
              { label: "Party 🥳", fx: "party" },
              { label: "Chime ✨", fx: "chime" },
              { label: "Buzzer 🚨", fx: "buzzer" },
            ].map((item) => (
              <button
                key={item.fx}
                type="button"
                onClick={() => sendSoundFX(item.label, item.fx)}
                className="flex items-center justify-center rounded-xl border border-border bg-secondary/60 py-2.5 text-xs font-semibold hover:bg-primary hover:text-primary-foreground transition-all"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {showStickers && (
        <StickerTray onPick={(id) => void sendSticker(id)} onClose={() => setShowStickers(false)} />
      )}

      {showGamesPanel && (
        <div
          role="dialog"
          aria-label="Games"
          className="absolute bottom-24 left-4 z-40 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-3 shadow-2xl animate-in zoom-in-95 duration-150"
        >
          <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <Gamepad2 className="size-4 text-indigo-400" />
              <span>Games</span>
            </div>
            <button
              type="button"
              onClick={() => setShowGamesPanel(false)}
              aria-label="Close games"
              className="rounded-full p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <div className="grid gap-1.5">
            {[
              {
                label: "Play a game",
                icon: <Gamepad2 className="size-4" />,
                run: () => void handleStartGame(),
              },
              {
                label: "Word battle",
                icon: <Type className="size-4" />,
                run: () => void handleStartWordBattle(),
              },
              {
                label: "Watch together",
                icon: <Clapperboard className="size-4" />,
                run: () => void handleStartWatch(),
              },
              {
                label: "Draw & Guess",
                icon: <Palette className="size-4" />,
                run: () => void handleStartDrawGuess(),
              },
            ].map((game) => (
              <button
                key={game.label}
                type="button"
                onClick={() => {
                  setShowGamesPanel(false);
                  game.run();
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
              >
                <span className="text-indigo-400">{game.icon}</span>
                {game.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeThreadMessage && (
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-background shadow-2xl animate-in slide-in-from-right duration-200">
          <div className="flex items-center justify-between border-b border-border p-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="size-5 text-amber-400" />
              <h3 className="font-bold text-sm">Thread Replies</h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveThreadMessage(null)}
              className="rounded-full p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 thin-scroll">
            <div className="rounded-2xl bg-card border border-border p-3 space-y-1">
              <p className="text-[0.625rem] font-bold text-primary">
                {activeThreadMessage.authorName}
              </p>
              <p className="text-xs">
                {activeThreadMessage.viewOnce
                  ? `${viewOnceLabel(activeThreadMessage)} · view once`
                  : activeThreadMessage.text || activeThreadMessage.fileName || "Parent message"}
              </p>
            </div>

            <div className="space-y-3 pt-2">
              {messages
                .filter((m) => m.threadParentId === activeThreadMessage.id)
                .map((m) => (
                  <MessageBubble
                    key={m.id}
                    message={m}
                    mine={m.authorId === userId}
                    accent={spaceAccent}
                    allMessages={messages}
                    currentUserId={userId}
                    onPollVote={handlePollVote}
                    onGameAction={handleGameAction}
                    onWordGuess={handleWordGuess}
                    onWatchTogether={openWatchPlayer}
                    onDrawGuess={openDrawGuess}
                    onForward={onForward}
                    onOpenImage={openLightbox}
                    onOpenViewOnce={handleOpenViewOnce}
                    onPin={() => handlePin(m)}
                    onStar={(msg) => toggleStar(msg)}
                    onReply={(msg) => {
                      // Replying from inside a thread targets the main composer,
                      // so close the drawer first (it covers the composer).
                      setActiveThreadMessage(null);
                      handleReplyQuote(msg);
                    }}
                    isStarred={starredIds.has(m.id)}
                    onToggleReaction={(emoji) => handleToggleReaction(m, emoji)}
                    onEdit={(msg) => {
                      setActiveThreadMessage(null);
                      handleStartEdit(msg);
                    }}
                    onDelete={(msg) => void handleDeleteForEveryone(msg)}
                    onDeleteForMe={handleDeleteForMe}
                  />
                ))}
            </div>
          </div>

          <div className="border-t border-border p-3 flex items-center gap-2">
            <input
              type="text"
              value={threadText}
              onChange={(e) => setThreadText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && threadText.trim()) {
                  void push("text", {
                    text: threadText.trim(),
                    threadParentId: activeThreadMessage.id,
                  });
                  setThreadText("");
                }
              }}
              placeholder="Reply in thread..."
              className="flex-1 rounded-xl bg-card px-3 py-2 text-xs outline-none ring-1 ring-input focus:ring-primary"
            />
            <button
              type="button"
              onClick={() => {
                if (threadText.trim()) {
                  void push("text", {
                    text: threadText.trim(),
                    threadParentId: activeThreadMessage.id,
                  });
                  setThreadText("");
                }
              }}
              className="rounded-xl bg-primary p-2 text-primary-foreground font-semibold text-xs"
            >
              <Send className="size-4" />
            </button>
          </div>
        </div>
      )}

      {showStorageManager && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="flex h-[80vh] w-full max-w-2xl flex-col rounded-3xl bg-card border border-border p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <HardDrive className="size-5 text-amber-400" />
                <h3 className="font-bold text-sm">Space Media & Storage Manager</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStorageManager(false)}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl bg-secondary/70 p-3 text-center">
                <p className="text-[0.625rem] uppercase font-bold text-muted-foreground">
                  Total Files
                </p>
                <p className="text-lg font-bold font-mono text-primary mt-0.5">
                  {storageMessages.filter((m) => m.dataUrl && !m.viewOnce).length}
                </p>
              </div>
              <div className="rounded-xl bg-secondary/70 p-3 text-center">
                <p className="text-[0.625rem] uppercase font-bold text-muted-foreground">
                  Total Storage
                </p>
                <p className="text-lg font-bold font-mono text-emerald-400 mt-0.5">
                  {formatBytes(
                    storageMessages.reduce((acc, m) => acc + (m.viewOnce ? 0 : m.fileSize || 0), 0),
                  )}
                </p>
              </div>
              <div className="rounded-xl bg-secondary/70 p-3 text-center">
                <p className="text-[0.625rem] uppercase font-bold text-muted-foreground">
                  Photos & Videos
                </p>
                <p className="text-lg font-bold font-mono text-sky-400 mt-0.5">
                  {
                    storageMessages.filter(
                      (m) => (m.kind === "image" || m.kind === "video") && !m.viewOnce,
                    ).length
                  }
                </p>
              </div>
              <div className="rounded-xl bg-secondary/70 p-3 text-center">
                <p className="text-[0.625rem] uppercase font-bold text-muted-foreground">
                  Audio & Docs
                </p>
                <p className="text-lg font-bold font-mono text-purple-400 mt-0.5">
                  {storageMessages.filter((m) => m.kind === "audio" || m.kind === "file").length}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-1">
                {(["all", "image", "video", "audio", "file"] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setStorageCategory(cat)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                      storageCategory === cat
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "bg-secondary text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={storageSearch}
                onChange={(e) => setStorageSearch(e.target.value)}
                placeholder="Search storage files..."
                className="rounded-xl bg-background px-3 py-1.5 text-xs outline-none ring-1 ring-input focus:ring-primary w-48"
              />
            </div>

            <div className="flex-1 overflow-y-auto thin-scroll space-y-2">
              {storageMessages
                // View-once media never lives in the bucket and must never be
                // listed here with a Save button — it is not storable media.
                .filter((m) => m.dataUrl && !m.viewOnce)
                .filter((m) => (storageCategory === "all" ? true : m.kind === storageCategory))
                .filter((m) =>
                  storageSearch.trim()
                    ? (m.fileName || m.text || "")
                        .toLowerCase()
                        .includes(storageSearch.toLowerCase())
                    : true,
                )
                .map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl bg-secondary/50 p-2.5 border border-border"
                  >
                    <div className="min-w-0 flex-1 pr-3">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {m.fileName || `${m.kind} attachment`}
                      </p>
                      <p className="text-[0.625rem] text-muted-foreground font-mono">
                        {m.fileSize ? formatBytes(m.fileSize) : "Unknown size"} •{" "}
                        {new Date(m.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    {m.dataUrl && (
                      <button
                        type="button"
                        onClick={() => void handleSaveAttachment(m.dataUrl, m.fileName)}
                        className="flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground shadow-xs"
                      >
                        <Download className="size-3" /> Save
                      </button>
                    )}
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        <InAppCall
          spaceCode={space.code}
          spaceName={space.name}
          userId={userId}
          requestedMode={callMode}
          onClose={() => setCallMode(null)}
          onCallEnded={handleCallEnded}
        />
      </Suspense>
    </section>
  );
}

// WhatsApp-style day separators: TODAY / YESTERDAY / 12 Dec 2026.
function dateDividerLabel(value: string | number | Date): string {
  const date = new Date(value);
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = dayStart(new Date());
  const that = dayStart(date);
  if (that === today) return "Today";
  if (that === today - 86_400_000) return "Yesterday";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// "8:05 PM" today, "12 Dec, 8:05 PM" otherwise — for scheduled-message chips.
function formatScheduleTime(at: number): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}, ${time}`;
}

// "While you were away · since …" — time only when the last visit was
// today, "12 Dec, 8:05 PM" otherwise (same stamp as scheduled messages).
function awaySinceLabel(since: number): string {
  const date = new Date(since);
  if (date.toDateString() === new Date().toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  return formatScheduleTime(since);
}

// Compact second line of the strip:
// "14 messages · Ahmed, Sara +2 · 📷 2 · 📊 1 · 📞 1 missed call".
function awayParts(s: AwaySummary): string[] {
  const parts: string[] = [`${s.total} message${s.total === 1 ? "" : "s"}`];
  if (s.senders.length > 0) {
    const shown = s.senders.slice(0, 2).join(", ");
    const extra = s.senders.length > 2 ? s.senders.length - 2 : 0;
    parts.push(extra > 0 ? `${shown} +${extra}` : shown);
  }
  if (s.photos > 0) parts.push(`📷 ${s.photos}`);
  if (s.videos > 0) parts.push(`🎬 ${s.videos}`);
  if (s.links > 0) parts.push(`🔗 ${s.links}`);
  if (s.files > 0) parts.push(`📎 ${s.files}`);
  if (s.polls > 0) parts.push(`📊 ${s.polls}`);
  if (s.missedCalls > 0) {
    parts.push(`📞 ${s.missedCalls} missed call${s.missedCalls === 1 ? "" : "s"}`);
  } else if (s.calls > 0) {
    parts.push(`📞 ${s.calls} call${s.calls === 1 ? "" : "s"}`);
  }
  return parts;
}

/** Downscale a picked picture to a JPEG dataURL (≤1280px, q0.72) so a
 *  wallpaper fits comfortably in localStorage instead of blowing the quota. */
function resizeImageForWallpaper(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
        const width = Math.max(1, Math.round(img.naturalWidth * scale));
        const height = Math.max(1, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("canvas unavailable");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
        if (dataUrl.length > 1_500_000) throw new Error("still too large");
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image failed to load"));
    };
    img.src = url;
  });
}

/**
 * Gmail-style unsend: right after a successful send, offer a short window
 * to pull the message back — "Undo" runs the normal delete-for-everyone,
 * so it disappears on every device that hasn't been read yet.
 */
function offerUndoSend(sent: Message | boolean, spaceId: string) {
  // Offline sends are only queued locally — there is nothing on the
  // server to unsend yet, so no offer is made.
  if (typeof sent !== "object") return;
  const messageId = sent.id;
  toast("Message sent", {
    description: "Changed your mind? Undo removes it for everyone.",
    duration: 6000,
    action: {
      label: "Undo",
      onClick: () => {
        void deleteMessage(messageId, spaceId).then((removed) => {
          if (removed) toast.success("Message unsent");
          else toast.error("Couldn't unsend that message");
        });
      },
    },
  });
}

function IconBtn({
  children,
  label,
  onClick,
  className = "",
  disabled = false,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void | Promise<void>;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={
        "flex size-9 items-center justify-center rounded-xl bg-card text-muted-foreground transition-colors hover:text-primary disabled:opacity-40 md:size-10 " +
        className
      }
    >
      {children}
    </button>
  );
}
