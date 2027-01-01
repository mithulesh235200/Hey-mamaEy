import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  AlarmClock,
  ArrowLeft,
  Check,
  CheckCheck,
  CircleCheck,
  Contact,
  Copy,
  Download,
  EyeOff,
  FileText,
  Forward,
  Globe,
  Info,
  Languages,
  Image as ImageIcon,
  MoreVertical,
  Pencil,
  Pin,
  Play,
  Heart,
  Smile,
  Star,
  Trash2,
  Reply,
  Volume2,
  MapPin,
  ExternalLink,
  ListChecks,
  MessageSquare,
  Phone,
  UserPlus,
  Video,
  Ban,
  Flag,
} from "lucide-react";
import { toast } from "sonner";
import { SafeImg, MediaFallback } from "./SafeImg";
import { REPORT_PREFIX, blockUser, formatBytes, sendMessage, type Message } from "@/lib/heymama";
import { POLL_VOTE_PREFIX, parseVoteIndices, readPoll } from "@/lib/polls";
import { pollOptionLabel } from "@/lib/rsvp";
import { deriveGame, gameScore, readGame } from "@/lib/games";
import { readWordBattle } from "@/lib/wordBattle";
import { readWatch, watchThumb } from "@/lib/watchTogether";
import { deriveDrawGuess, isDrawGuessCard } from "@/lib/drawGuess";
import { formatCallLog, parseCallLog } from "@/lib/callLog";
import { formatFunResult, parseFunResult } from "@/lib/funCommands";
import { parseContactCard, type ContactCard } from "@/lib/contactCards";
import {
  addContact,
  getContact,
  normalizeContactId,
  openDirectChat,
  sendDmRequestPush,
  useContacts,
} from "@/lib/contacts";
import { useContactPhotos } from "@/lib/contactPhotos";
import { useProfilePhotos } from "@/lib/profilePhotos";
import { saveAttachmentToDevice } from "@/lib/attachments";
import { getAutoDownloadMode, onNetworkChange, shouldHoldMedia } from "@/lib/dataSaver";
import { getCachedTranscript, transcribeVoiceNote } from "@/lib/transcribe";
import { addReminder, cancelReminder, useReminders } from "@/lib/reminders";
import {
  LANGUAGES,
  getTargetLang,
  hasChosenTarget,
  languageLabel,
  peekTranslation,
  rememberTranslation,
  setTargetLang,
  translateMessage,
  type ShownTranslation,
} from "@/lib/translate";
import { isStickerName } from "@/lib/stickers";
import { t } from "@/lib/i18n";
import {
  formatClockTime,
  formatLiveCountdown,
  liveViewFor,
  stopLiveShare,
} from "@/lib/liveLocation";
import { AudioMessage } from "./AudioMessage";
import { EmojiPicker } from "./EmojiPicker";
import { P2PFileBubble } from "./P2PFileBubble";
import { LinkPreviewCard } from "./LinkPreviewCard";
import { WordBattleCard } from "./WordBattleCard";

const QUOTE_PREFIX = "> Replying to @";

function splitQuote(text: string): { author: string; snippet: string; rest: string } | null {
  if (!text.startsWith(QUOTE_PREFIX)) return null;
  const newline = text.indexOf("\n");
  const firstLine = newline === -1 ? text : text.slice(0, newline);
  const rest = newline === -1 ? "" : text.slice(newline + 1);
  const match = firstLine.match(/^> Replying to @([^:]+): ?"?([\s\S]*?)"?$/);
  if (!match) return { author: "", snippet: firstLine.replace(/^> /, ""), rest };
  return { author: (match[1] ?? "").trim(), snippet: match[2] ?? "", rest };
}

/** Readable body without the `> Replying to ...` quote line (for copy / TTS). */
function bodyWithoutQuote(text: string): string {
  const quote = splitQuote(text);
  if (!quote) return text;
  return quote.rest || quote.snippet || text;
}

/** One-line preview of a quoted parent message (mirrors ChatPanel's replySnippet). */
function quoteSnippet(m: Message): string {
  // View-once media is never quoted by filename or payload — name the kind only.
  if (m.viewOnce) return m.kind === "video" ? "Video" : "Photo";
  const body = bodyWithoutQuote(m.text ?? "");
  const raw = body
    ? body.length > 60
      ? body.slice(0, 60) + "..."
      : body
    : m.fileName || "attachment";
  // Never nest a quote inside a quote preview.
  const firstLine = raw.split("\n")[0] ?? "";
  return firstLine.startsWith("> Replying to @") ? "message" : firstLine;
}

/** `<input type="datetime-local">` value for an epoch ms, in local time. */
function localInputValue(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Next occurrence of 9:00 local — the "Tomorrow" reminder preset. */
function tomorrowNine(): number {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

let finePointerCache: boolean | null = null;
/** Real mouse only — touch screens keep their own tap paths. */
function hasFinePointer(): boolean {
  if (finePointerCache === null) {
    finePointerCache =
      typeof window !== "undefined" &&
      window.matchMedia?.("(hover: hover) and (pointer: fine)").matches === true;
  }
  return finePointerCache;
}

// Long text collapses behind a "Show more" toggle so one pasted wall of
// text can't bury the chat. The bottom of the clipped area fades out to
// hint there is more (inline styles: mask utilities with calc are brittle
// as arbitrary Tailwind values).
const BODY_FADE = "linear-gradient(to bottom, black calc(100% - 2.5rem), transparent)";

// URLs in plain text become real links (new tab). Trailing sentence
// punctuation stays outside the link, and only http(s) can ever match —
// the href is built from the regex, never from raw markup.
const URL_SPLIT_RE = /(https?:\/\/\S+)/g;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * WhatsApp-style inline formatting: `code`, *bold*, _italic_, ~strike~.
 * Openers must start at a boundary and hug their content, so `2 * 3 * 4`
 * and snake_case identifiers stay plain text. Backticks skip the boundary
 * check — they're rare enough in prose and common around commands.
 */
const FORMAT_RE =
  /`([^`\n]+)`|\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\w)|_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)|~(?!\s)([^~\n]+?)(?<!\s)~(?!\w)/g;

/**
 * One plain (non-URL, non-format) run of text: known mentions recolored,
 * and the active search query highlighted so matches pop out.
 */
function renderLeaf(
  part: string,
  keyPrefix: string,
  mentionPattern?: RegExp | null,
  highlight?: string | null,
) {
  const pieces = mentionPattern ? part.split(mentionPattern) : [part];
  return pieces.map((piece, i) => {
    const key = `${keyPrefix}${i}`;
    if (piece && mentionPattern && mentionPattern.test(piece)) {
      return (
        <span key={key} className="font-semibold text-primary">
          {piece}
        </span>
      );
    }
    if (piece && highlight) {
      // Capture group keeps the separators — only true matches equal the
      // query (case-insensitively); surrounding text never can.
      const parts = piece.split(new RegExp(`(${escapeRegExp(highlight)})`, "ig"));
      return (
        <span key={key}>
          {parts.map((sub, j) =>
            sub && sub.toLowerCase() === highlight.toLowerCase() ? (
              <span
                key={`${key}-${j}`}
                className="rounded-sm bg-yellow-400/80 px-0.5 text-neutral-900"
              >
                {sub}
              </span>
            ) : (
              <span key={`${key}-${j}`}>{sub}</span>
            ),
          )}
        </span>
      );
    }
    return <span key={key}>{piece}</span>;
  });
}

/**
 * A non-URL chunk: split out inline formatting first (`code`, *bold*,
 * _italic_, ~strike~ — nesting allowed, e.g. `*bold _and italic_*`), then
 * render each plain run through the mention + search-highlight leaf.
 */
function renderPlainChunk(
  part: string,
  keyPrefix: string,
  mentionPattern?: RegExp | null,
  highlight?: string | null,
): ReactNode[] {
  const out: ReactNode[] = [];
  let cursor = 0;
  let seq = 0;
  let match: RegExpExecArray | null;
  FORMAT_RE.lastIndex = 0;
  while ((match = FORMAT_RE.exec(part)) !== null) {
    const opener = match[0][0];
    const prev = match.index > 0 ? part[match.index - 1] : "";
    // `_`, `*`, `~` mid-word (`some_var`, `a*b*c`) are not formatting.
    if (opener !== "`" && prev && /[\w]/.test(prev)) {
      FORMAT_RE.lastIndex = match.index + 1;
      continue;
    }
    const before = part.slice(cursor, match.index);
    if (before) {
      out.push(
        <span key={`${keyPrefix}t${seq}`}>
          {renderLeaf(before, `${keyPrefix}t${seq}-`, mentionPattern, highlight)}
        </span>,
      );
      seq += 1;
    }
    const inner = match[1] ?? match[2] ?? match[3] ?? match[4] ?? "";
    const key = `${keyPrefix}m${seq}`;
    seq += 1;
    if (opener === "`") {
      out.push(
        <code key={key} className="rounded bg-muted px-1 py-px font-mono text-[0.9em]">
          {inner}
        </code>,
      );
    } else if (opener === "*") {
      out.push(
        <span key={key} className="font-bold">
          {renderPlainChunk(inner, `${key}-`, mentionPattern, highlight)}
        </span>,
      );
    } else if (opener === "_") {
      out.push(
        <span key={key} className="italic">
          {renderPlainChunk(inner, `${key}-`, mentionPattern, highlight)}
        </span>,
      );
    } else {
      out.push(
        <span key={key} className="line-through">
          {renderPlainChunk(inner, `${key}-`, mentionPattern, highlight)}
        </span>,
      );
    }
    cursor = match.index + match[0].length;
  }
  const tail = part.slice(cursor);
  if (tail) {
    out.push(
      <span key={`${keyPrefix}t${seq}`}>
        {renderLeaf(tail, `${keyPrefix}t${seq}-`, mentionPattern, highlight)}
      </span>,
    );
  }
  return out;
}

function linkify(
  text: string,
  keyPrefix: string,
  mentionPattern?: RegExp | null,
  highlight?: string | null,
) {
  return text.split(URL_SPLIT_RE).map((part, i) => {
    if (!/^https?:\/\//.test(part)) {
      return (
        <span key={`${keyPrefix}${i}`}>
          {renderPlainChunk(part, `${keyPrefix}${i}-`, mentionPattern, highlight)}
        </span>
      );
    }
    const m = part.match(/^(https?:\/\/.+?)([.,;:!?)\]}]*)$/);
    const href = m?.[1] ?? part;
    const tail = m?.[2] ?? "";
    return (
      <span key={`${keyPrefix}${i}`}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 decoration-dotted break-all transition-opacity hover:opacity-75"
        >
          {href}
        </a>
        {tail}
      </span>
    );
  });
}

function renderRichText(
  body: string,
  mine: boolean,
  keyPrefix = "",
  mentionPattern?: RegExp | null,
  highlight?: string | null,
) {
  if (!body.includes("```"))
    return (
      <span key={`${keyPrefix}plain`}>{linkify(body, keyPrefix, mentionPattern, highlight)}</span>
    );
  return body.split(/(```[\s\S]*?```)/g).map((chunk, i) => {
    if (chunk.startsWith("```") && chunk.endsWith("```")) {
      const innerCode = chunk.slice(3, -3);
      return <CodeSnippet key={`${keyPrefix}${i}`} codeText={innerCode} mine={mine} />;
    }
    return (
      <span key={`${keyPrefix}${i}`}>
        {linkify(chunk, `${keyPrefix}${i}-`, mentionPattern, highlight)}
      </span>
    );
  });
}

const REACTION_EMOJIS = ["❤️", "👍", "😂", "🔥", "😮", "😢"];

// Emoji-only messages (≤ 4) render big and centered, WhatsApp-style.
// Alternation (not a character class) — a class would trip
// no-misleading-character-class on the variation/ZWJ joiners.
const EMOJI_CHAR_RE =
  /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D|\u20E3|\p{Regional_Indicator})$/u;

function emojiOnlyBody(body: string): { text: string; tokens: number } | null {
  const trimmed = body.trim();
  if (!trimmed || trimmed.includes("```")) return null;
  const chars = [...trimmed];
  if (chars.length === 0 || chars.length > 16) return null;
  // Every code point must be an emoji char (or a space between them) —
  // letters, digits and punctuation kill the effect.
  if (!chars.every((char) => /\s/.test(char) || EMOJI_CHAR_RE.test(char))) return null;
  const tokens = trimmed.split(/\s+/);
  if (tokens.length === 0 || tokens.length > 4) return null;
  return { text: trimmed, tokens: tokens.length };
}

function CodeSnippet({ codeText, mine }: { codeText: string; mine?: boolean }) {
  const [copied, setCopied] = useState(false);
  const lines = codeText.trim().split("\n");
  const firstLine = lines[0] || "";
  const langMatch = firstLine.match(/^[a-zA-Z0-9_-]+/);
  const lang = langMatch ? langMatch[0] : "code";
  const bodyLines = langMatch ? lines.slice(1) : lines;
  const rawCode = bodyLines.join("\n");

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      toast.success("Code copied!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy code");
    }
  };

  return (
    <div className="my-1.5 overflow-hidden rounded-xl border border-border/80 bg-zinc-950 text-zinc-100 shadow-md text-left">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3 py-1.5 text-[0.625rem] font-mono text-zinc-400">
        <span className="uppercase font-bold tracking-wider text-amber-400">{lang}</span>
        <button
          type="button"
          onClick={copyCode}
          className="flex items-center gap-1 rounded-md px-2 py-0.5 transition-colors hover:bg-zinc-800 text-zinc-300"
        >
          {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
          <span>{copied ? "Copied!" : "Copy"}</span>
        </button>
      </div>
      <div className="p-2.5 font-mono text-xs overflow-x-auto thin-scroll space-y-0.5 leading-relaxed">
        {bodyLines.map((line, idx) => (
          <div key={idx} className="flex gap-3">
            <span className="w-5 shrink-0 text-right select-none text-[0.625rem] text-zinc-600">
              {idx + 1}
            </span>
            <span className="flex-1 text-zinc-200 whitespace-pre">{line}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Swipe gesture tuning (touch only — desktop keeps the ⋯ menu). */
const SWIPE_AXIS = 10; // px of travel that decides horizontal vs vertical intent
const SWIPE_TRIGGER = 64; // px of travel before a swipe fires on release
const SWIPE_MAX = 110; // hard ceiling for the rubber-banded travel

/**
 * A shared contact renders as its own card (not a bubble): avatar, name and
 * an Add friend button that runs the same flow as scanning their QR — save
 * to People, let the server pair (or queue a request), push a notification.
 * The hooks live HERE so the hundreds of ordinary bubbles never subscribe
 * to the contacts/photos stores — only actual card messages mount this.
 */
function ContactCardRow({
  card,
  mine,
  messageId,
  currentUserId,
}: {
  card: ContactCard;
  mine: boolean;
  messageId: string;
  currentUserId?: string | undefined;
}) {
  const contacts = useContacts();
  const photos = useContactPhotos();
  // THEIR synced photo wins; the picture you set on this device is the
  // fallback (a friend who never set one still shows your local photo).
  const profilePhotos = useProfilePhotos();
  const [busy, setBusy] = useState(false);

  const id = normalizeContactId(card.userId) || card.userId;
  const local = contacts.find((c) => c.id === id) ?? null;
  const name = (local?.nickname || card.name || "A friend").slice(0, 60);
  const photo = profilePhotos[id] ?? photos[id] ?? null;
  const isYou = !!currentUserId && normalizeContactId(currentUserId) === id;
  const firstLetter = name.trim().charAt(0).toUpperCase() || "?";

  const addFriend = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Same path as scanning their QR code: add to our People first, then
      // the server pairs the two identities or queues a request for them.
      const added = addContact(id, name, currentUserId);
      if (!added.ok && !getContact(id)) {
        toast.error(added.error ?? "Couldn't add this friend.");
        return;
      }
      const result = await openDirectChat(id);
      if (result?.status === "requested") {
        void sendDmRequestPush(id).catch(() => undefined);
        toast.success("Request sent", {
          description: "They'll review it under People → Requests.",
        });
      } else if (result?.status === "open") {
        toast.success("You're already friends", {
          description: "Open People to start chatting.",
        });
      } else {
        toast.success(`Added ${name}`, {
          description: "Find them under People — tap Chat to start.",
        });
      }
    } catch {
      toast.error("Couldn't add this friend", {
        description: "Try again, or add them from People.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-message-id={messageId}
      className={`message-row group relative flex w-full py-0.5 ${mine ? "justify-end" : "justify-start"}`}
    >
      <div className="w-full max-w-[19rem] rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="flex items-center gap-3">
          {photo ? (
            <img
              src={photo}
              alt=""
              className="size-11 shrink-0 rounded-full object-cover"
              aria-hidden="true"
            />
          ) : (
            <span
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary"
              aria-hidden="true"
            >
              {firstLetter}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-foreground">{name}</p>
            <p className="text-[0.625rem] font-semibold uppercase tracking-wide text-muted-foreground">
              Contact card
            </p>
          </div>
          <Contact className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </div>
        <div className="mt-2.5 flex justify-end border-t border-border pt-2">
          {isYou ? (
            <span className="text-[0.6875rem] font-semibold text-muted-foreground">
              This is your card
            </span>
          ) : local ? (
            <span className="inline-flex items-center gap-1 text-[0.6875rem] font-semibold text-emerald-500">
              <Check className="size-3.5" aria-hidden="true" /> Already friends
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void addFriend()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-[0.6875rem] font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <UserPlus className="size-3.5" aria-hidden="true" />
              {busy ? "Adding…" : "Add friend"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The 📍 body of a location message: header label, coordinates, maps link —
 * plus the live-sharing UI (pulsing countdown, Stop button) while the pin is
 * still moving. Lives in its own component so the per-second ticker only runs
 * for messages that can actually be live.
 */
function LocationBlock({
  message,
  mine,
  latitude,
  longitude,
}: {
  message: Message;
  mine: boolean;
  latitude: number;
  longitude: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [stopping, setStopping] = useState(false);
  const live = liveViewFor(message, now);
  const liveish = live !== null;

  // Tick once a second only while the pin can be live — a plain one-shot
  // location never pays for a timer.
  useEffect(() => {
    if (!liveish) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [liveish]);

  const handleStop = () => {
    if (stopping) return;
    setStopping(true);
    void stopLiveShare(message.id).then((ok) => {
      setStopping(false);
      if (!ok) {
        toast.error("Couldn't stop live location", {
          description: "Check your connection and try again.",
        });
      }
    });
  };

  const headerLabel = live ? live.label : message.locationName || "Shared GPS Location";
  // The status row shows while it moves; after a pause the sharer still gets
  // it (with Stop) so they can freeze a pin whose ticker died with the tab.
  const showRow = live !== null && (live.active || mine);

  return (
    <div className="space-y-2 py-0.5">
      <div className="flex items-center gap-2 font-semibold text-xs">
        <MapPin className={`size-4 ${mine ? "text-primary-foreground" : "text-destructive"}`} />
        <span>{headerLabel}</span>
      </div>
      <p className="text-[0.625rem] opacity-85 font-mono">
        {latitude.toFixed(5)}°, {longitude.toFixed(5)}°
      </p>
      <a
        href={`https://www.google.com/maps?q=${latitude},${longitude}`}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-xs transition-opacity hover:opacity-90 ${
          mine ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground"
        }`}
      >
        <ExternalLink className="size-3" /> Open in Google Maps
      </a>
      {showRow && live && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
            live.active ? "border-red-500/40 bg-red-500/10" : "border-border bg-background/60"
          }`}
        >
          <span
            className={`flex min-w-0 items-center gap-1.5 text-[0.6875rem] font-semibold ${
              live.active ? "text-red-500" : "text-muted-foreground"
            }`}
          >
            {live.active && (
              <span className="relative flex size-2 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-red-500" />
              </span>
            )}
            <span className="truncate">
              {live.active
                ? live.endsAt !== null
                  ? `Stops ${formatClockTime(live.endsAt)} · ${formatLiveCountdown(live.endsAt, now)}`
                  : "Until you stop it"
                : live.label}
            </span>
          </span>
          {mine && (
            <button
              type="button"
              onClick={handleStop}
              disabled={stopping}
              className="shrink-0 rounded-lg bg-red-500 px-2.5 py-1 text-[0.625rem] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {stopping ? "Stopping…" : "Stop"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function MessageBubble({
  message,
  mine,
  onForward,
  onOpenImage,
  onOpenViewOnce,
  onPin,
  onStar,
  onReply,
  isStarred,
  onEdit,
  onDelete,
  onDeleteForMe,
  onOpenThread,
  allMessages = [],
  onPollVote,
  onGameAction,
  onWordGuess,
  onWatchTogether,
  onDrawGuess,
  currentUserId,
  onToggleReaction,
  selectMode,
  selected,
  onToggleSelect,
  onStartSelect,
  onShowInfo,
  onViewVotes,
  onTogglePollClose,
  onJumpToMessage,
  swipeable,
  mentionPattern,
  myName,
  highlight,
  accent = null,
}: {
  message: Message;
  mine: boolean;
  onForward: (m: Message) => void;
  onOpenImage: (url: string) => void;
  /**
   * Opens a view-once photo/video. The parent records the view with the
   * server FIRST (so it can never be opened again) and only then shows it.
   */
  onOpenViewOnce?: (m: Message) => void;
  onPin: (m: Message) => void;
  onStar: (m: Message) => void;
  onReply: (m: Message) => void;
  isStarred?: boolean;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  onDeleteForMe: (m: Message) => void;
  onOpenThread?: (m: Message) => void;
  allMessages?: Message[];
  onPollVote?: (poll: Message, option: number) => void;
  /**
   * Game card: "join" / "move" (with cell 0-8) / "rematch" — the parent
   * sends the hidden marker message that drives the game, exactly like a
   * poll vote. Absent in previews that don't offer interactions.
   */
  onGameAction?: (action: "join" | "move" | "rematch", card: Message, cell?: number) => void;
  /**
   * Word battle card: sends the hidden guess message for this card, the
   * same way a poll vote or a game move is sent. Absent in previews.
   */
  onWordGuess?: (card: Message, guess: string) => void;
  /**
   * Watch-together card: opens the shared synced player for this card's
   * video. Absent in previews that don't offer interactions.
   */
  onWatchTogether?: (card: Message) => void;
  /**
   * Draw-and-guess card: opens the live Pictionary modal for this card.
   * Absent in previews that don't offer interactions.
   */
  onDrawGuess?: (card: Message) => void;
  currentUserId?: string;
  onToggleReaction?: (emoji: string) => void;
  /**
   * Bulk-select mode (WhatsApp-style long-press/⋯ → Select): the whole bubble
   * becomes one tap target that toggles selection instead of opening the
   * media/poll/reply interactions, and the hover action row is hidden.
   */
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (m: Message) => void;
  /** Menu → "Select": starts a fresh selection with this message. */
  onStartSelect?: (m: Message) => void;
  /**
   * Menu → "Message info" (own messages only): opens the read-receipt
   * dialog. Main list only, like select — modals/threads keep their menus short.
   */
  onShowInfo?: (m: Message) => void;
  /**
   * Footer of a poll → opens "who voted" (main list only, like Message
   * info). Without it the footer stays a plain vote count.
   */
  onViewVotes?: (m: Message) => void;
  /**
   * Poll footer (creator only, main list) → close or reopen voting.
   * The server enforces authorship on the edit itself.
   */
  onTogglePollClose?: (poll: Message) => void;
  /**
   * Reply quote → scroll to + flash the original message (main list only).
   * Without it the quote stays a plain block.
   */
  onJumpToMessage?: (id: string) => void;
  /**
   * Touch swipe gestures (main message list only): swipe right → reply,
   * swipe left → start a selection. Off in modals/threads where a swipe
   * would fight that container's scroll.
   */
  swipeable?: boolean;
  /**
   * Compiled "@Full Name" pattern from the chat (main list only) — mentions
   * of known authors are recolored inside the rendered text.
   */
  mentionPattern?: RegExp | null;
  /** Viewer's own display name — enables the "mentioned you" badge. */
  myName?: string;
  /** Active in-chat search query — matches render highlighted. */
  highlight?: string | null;
  /**
   * Per-chat bubble color (from the header 🎨 menu): background/text pair
   * that repaints YOUR side of the conversation. Null keeps the theme's
   * default primary bubble.
   */
  accent?: { bg: string; fg: string } | null;
}) {
  const [showMenu, setShowMenu] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  // Hover quick-bar: on a real mouse the reaction strip pops up over the
  // message without needing the Smile click (touch keeps the click path).
  const [showQuickBar, setShowQuickBar] = useState(false);
  // "➕" inside the reaction tray → the full emoji picker (react with ANY
  // emoji, not just the six quick ones). Lives inside the same popup subtree.
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  // "See who reacted": tapping a reaction chip opens the list of members
  // behind the count. The chip used to toggle your own reaction — removing
  // one still works from the reaction bar, the emoji picker, or the ✕ in
  // this list.
  const [showReactors, setShowReactors] = useState(false);
  // "Remind me" time picker — a second page inside the same action menu.
  const [showRemindPicker, setShowRemindPicker] = useState(false);
  const [customAt, setCustomAt] = useState("");
  // Translation: restored from the session cache so scrolling away and
  // back doesn't lose it; `showOriginal` flips between the two texts.
  const [translation, setTranslation] = useState<ShownTranslation | null>(() =>
    peekTranslation(message.id, getTargetLang()),
  );
  const [translating, setTranslating] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [showReportPicker, setShowReportPicker] = useState(false);

  // The reason picker is a sub-menu of the action menu — reset it on
  // close so reopening always lands on the main list.
  useEffect(() => {
    if (!showMenu) setShowReportPicker(false);
  }, [showMenu]);
  // The language sub-panel resets whenever the menu closes.
  useEffect(() => {
    if (!showMenu) setShowLangPicker(false);
  }, [showMenu]);
  const reminders = useReminders();
  const myReminder = reminders.find((entry) => entry.messageId === message.id) ?? null;
  const [speaking, setSpeaking] = useState(false);
  const [saving, setSaving] = useState(false);
  // Auto-download: hold the photo behind a "Tap to load" box while the
  // setting (or the current network) says so. The flag only ever releases
  // (turning the setting off, or joining Wi-Fi, shows images right away),
  // so a photo already on screen never disappears mid-conversation.
  const [holdImage, setHoldImage] = useState(() => shouldHoldMedia());
  // A dead/expired video URL used to leave a black player that silently
  // refused to play — flip to an honest "couldn't load" panel instead.
  const [videoFailed, setVideoFailed] = useState(false);
  useEffect(() => {
    const sync = () => {
      if (!shouldHoldMedia()) setHoldImage(false);
    };
    window.addEventListener("heymamaey:preferences-updated", sync);
    // "Wi-Fi only": crossing onto Wi-Fi releases held photos immediately.
    const offNetwork = onNetworkChange(sync);
    return () => {
      window.removeEventListener("heymamaey:preferences-updated", sync);
      offNetwork();
    };
  }, []);
  // On-device transcription ("Show text" under a voice note): free, the
  // audio never leaves the device, and each transcript is cached per
  // message so a note is never processed twice.
  const [showTranscript, setShowTranscript] = useState(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [transcribePhase, setTranscribePhase] = useState<"idle" | "working" | "failed" | "empty">(
    "idle",
  );
  const toggleTranscript = (audioUrl: string | undefined) => {
    if (showTranscript) {
      setShowTranscript(false);
      return;
    }
    setShowTranscript(true);
    const cached = getCachedTranscript(message.id);
    if (cached) {
      setTranscript(cached);
      setTranscribePhase("idle");
      return;
    }
    if (!audioUrl) return;
    setTranscript(null);
    setTranscribePhase("working");
    void transcribeVoiceNote(message.id, audioUrl)
      .then((text) => {
        if (text) {
          setTranscript(text);
          setTranscribePhase("idle");
        } else {
          setTranscribePhase("empty");
        }
      })
      .catch(() => setTranscribePhase("failed"));
  };
  const actionsRef = useRef<HTMLDivElement>(null);
  // The reaction-chip popover lives OUTSIDE the action bar, so the
  // outside-click guard below needs to know about its subtree too.
  const reactorsRef = useRef<HTMLDivElement>(null);
  // The ⋯ menu anchors to the action bar; for messages at the top of the
  // scroll area "up" has no room, so it flips downward instead (measured
  // in the layout effect below).
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpensUp, setMenuOpensUp] = useState(true);

  // Entering bulk-select closes any per-bubble popup so no menu, reaction
  // picker or reactor list lingers behind the selection overlay.
  useEffect(() => {
    if (!selectMode) return;
    setShowMenu(false);
    setShowReactions(false);
    setShowReactors(false);
  }, [selectMode]);

  // Closing the action menu always lands back on the main item list, never
  // on a stale "Remind me" submenu for the next message that opens it.
  useEffect(() => {
    if (!showMenu) setShowRemindPicker(false);
  }, [showMenu]);

  // Long-message collapse: measure whether the body actually overflows its
  // max-height once rendered (layout, not paint) and offer Show more/less.
  // Re-measured whenever the text changes; expanding latches so "Show less"
  // survives until the user collapses it again.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [bodyClipped, setBodyClipped] = useState(false);
  const [bodyExpanded, setBodyExpanded] = useState(false);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || bodyExpanded) return;
    setBodyClipped(el.scrollHeight > el.clientHeight + 8);
  }, [message.text, bodyExpanded, showOriginal, translation]);

  // --- Touch swipe gestures ---------------------------------------------
  // Swipe right on a message → reply; swipe left → start a bulk selection.
  // The gesture only claims the pointer once it is clearly horizontal, so a
  // vertical scroll is never stolen; travel is rubber-banded at 70% with a
  // hard ceiling so the row can't be flung off-screen.
  const [dragX, setDragX] = useState(0);
  const dragRef = useRef<{ id: number; x: number; y: number; axis: "x" | "y" | null } | null>(null);
  // Double-tap → quick ❤️ reaction: timestamp + spot of the previous tap.
  const lastTapRef = useRef({ time: 0, x: 0, y: 0 });

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!swipeable || selectMode) return;
    if (e.pointerType === "mouse") return; // desktop keeps the ⋯ menu
    const target = e.target as HTMLElement;
    // Never fight native controls for the gesture (video scrubbing, links…).
    if (target.closest("video, audio, input, textarea, select, a")) return;
    if (actionsRef.current?.contains(target)) return;
    dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.axis) {
      if (Math.abs(dy) > SWIPE_AXIS && Math.abs(dy) > Math.abs(dx)) {
        dragRef.current = null; // vertical scroll wins — hands off
        return;
      }
      if (Math.abs(dx) <= SWIPE_AXIS || Math.abs(dx) <= Math.abs(dy)) return;
      drag.axis = "x";
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* capture is best-effort */
      }
    }
    setDragX(Math.max(-SWIPE_MAX, Math.min(SWIPE_MAX, dx * 0.7)));
  };

  const finishSwipe = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    const dx = e.clientX - drag.x;
    setDragX(0);
    if (drag.axis !== "x") return;
    if (dx >= SWIPE_TRIGGER) {
      onReply(message);
    } else if (dx <= -SWIPE_TRIGGER && onStartSelect) {
      onStartSelect(message);
    }
  };

  const cancelSwipe = () => {
    dragRef.current = null;
    setDragX(0);
  };

  // Double-tap (any pointer, including mouse double-click) on the message
  // body → WhatsApp-style quick ❤️ toggle. Never fires after a swipe, in
  // select mode, on interactive/media targets, or on a mouse drag-select.
  const handleBubblePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const wasSwipe = drag !== null && drag.axis === "x";
    finishSwipe(e);
    if (wasSwipe || !swipeable || selectMode || message.queued) return;
    // Touch/pen must have registered a clean pointerdown on this bubble:
    // no dragRef means a scroll (or an excluded target) — never a tap.
    if (e.pointerType !== "mouse" && drag === null) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a, input, textarea, select, img, video, audio")) return;
    if (actionsRef.current?.contains(target)) return;
    if (e.pointerType === "mouse") {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString()) return;
    }
    const now = Date.now();
    const prev = lastTapRef.current;
    const isDouble =
      now - prev.time < 350 &&
      Math.abs(e.clientX - prev.x) < 40 &&
      Math.abs(e.clientY - prev.y) < 40;
    // Reset after a hit so a stray third tap can't chain another reaction.
    lastTapRef.current = { time: isDouble ? 0 : now, x: e.clientX, y: e.clientY };
    if (isDouble) toggleReaction("❤️");
  };

  // The full picker is a child of the reaction tray: whenever the tray is
  // closed by anything (thread button, another action, pointer leaving the
  // message), forget the picker.
  useEffect(() => {
    if (!showReactions && !showQuickBar) setShowReactionPicker(false);
  }, [showReactions, showQuickBar]);

  // Clicking Reply or anywhere else inside the chat panel must not leave a
  // stale per-message popup open. Close on outside click / Escape. The
  // reactor list sits around the reaction chips (not the action bar), so a
  // press INSIDE it stays open — that's where its ✕ button lives.
  useEffect(() => {
    if (!showMenu && !showReactions && !showReactionPicker && !showReactors) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      // Presses inside the reactor area (chips + popover) keep it open —
      // the chip's own onClick decides whether to toggle or switch.
      if (showReactors && reactorsRef.current?.contains(target)) return;
      if (showReactors) setShowReactors(false);
      if (actionsRef.current && !actionsRef.current.contains(target)) {
        setShowMenu(false);
        setShowReactions(false);
        setShowReactionPicker(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowMenu(false);
        setShowReactions(false);
        setShowReactionPicker(false);
        setShowReactors(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showMenu, showReactions, showReactionPicker, showReactors]);

  // The menu grows upward from the action bar (bottom-8), which clipped it
  // to its last two items for messages at the top of the scroll area — the
  // "half the features missing" report. Measure the nearest clipping
  // ancestor when it opens (and again when the reminder / report sub-picker
  // changes its height) and flip it downward when "up" can't fit it.
  useLayoutEffect(() => {
    if (!showMenu) return;
    const el = menuRef.current;
    const anchor = (el?.offsetParent as HTMLElement | null) ?? null;
    if (!el || !anchor) return;
    const need = el.offsetHeight + 32; // 2rem anchor gap: bottom-8 / top-8
    let clip: HTMLElement | null = null;
    for (let p: HTMLElement | null = anchor; p; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (style.overflowY !== "visible" || style.overflowX !== "visible") {
        clip = p;
        break;
      }
    }
    if (!clip) return;
    const a = anchor.getBoundingClientRect();
    const c = clip.getBoundingClientRect();
    const roomUp = a.bottom - c.top - 8;
    const roomDown = c.bottom - a.top - 8;
    setMenuOpensUp(roomUp >= need || roomUp >= roomDown);
  }, [showMenu, showRemindPicker, showReportPicker]);

  // No global cancel here: cancelling on every bubble unmount kills readout
  // of other messages when switching spaces / deleting one message.
  // Speech is stopped explicitly by the speaking bubble itself.

  const saveFile = async () => {
    if (!message.dataUrl || saving) return;
    setSaving(true);
    try {
      const result = await saveAttachmentToDevice(
        message.dataUrl,
        message.fileName || `heymamaey-${message.kind}-${Date.now()}`,
      );
      if (result.ok) {
        if (!result.shared) toast.success("Saved to your device!");
      } else {
        toast.error("Couldn't save the file", {
          description: result.error || "Try again — or long-press the file and choose Save.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const copyText = async () => {
    if (!message.text) return;
    try {
      await navigator.clipboard.writeText(bodyWithoutQuote(message.text));
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Could not copy");
    }
    setShowMenu(false);
  };

  const toggleReaction = (emoji: string) => {
    // Server-backed: the parent persists it and the next sync reflects it on
    // every member's screen (and on this device's other tabs).
    onToggleReaction?.(emoji);
    setShowReactions(false);
    setShowReactionPicker(false);
  };

  const speakText = () => {
    if (!message.text) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      toast.error("Speech synthesis not supported in this browser");
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(bodyWithoutQuote(message.text));
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
    toast.info("Reading message aloud...");
  };

  const timeStr = new Date(message.createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  // A sticker is a normal image whose file name starts with `sticker-`
  // (see lib/stickers): it renders big and bubble-free instead of as a
  // photo card inside the bubble.
  const isSticker = message.kind === "image" && isStickerName(message.fileName);

  // Heuristic pre-filter for the long-message collapse: short messages
  // never get a max-height, so the measure pass only runs on real walls
  // of text (> ~3 lines at typical widths).
  const isLongText = (message.text ?? "").length > 220;

  // One-line body for reminder pings — media falls back to its kind label.
  const reminderPreview =
    bodyWithoutQuote(message.text ?? "").trim() ||
    (message.kind === "image"
      ? isSticker
        ? "Sticker"
        : "Photo"
      : message.kind === "video"
        ? "Video"
        : message.kind === "audio"
          ? "Voice note"
          : message.kind === "location"
            ? "Location"
            : message.fileName || "Attachment");

  const scheduleReminder = (at: number) => {
    addReminder({
      spaceId: message.spaceId,
      messageId: message.id,
      at,
      preview: reminderPreview,
    });
    setShowMenu(false);
    toast.success(
      at <= Date.now()
        ? "Reminder set — firing now"
        : `Reminder set for ${new Date(at).toLocaleString([], {
            dateStyle: "medium",
            timeStyle: "short",
          })}`,
    );
  };

  const setCustomReminder = () => {
    const at = new Date(customAt).getTime();
    if (!customAt || !Number.isFinite(at)) {
      toast.error("Pick a date and time first");
      return;
    }
    scheduleReminder(at);
  };

  // Presets are computed per render so "in 1 hour" stays honest even if
  // the menu has been sitting open for a while.
  const remindPresets: Array<[string, number]> = [
    [t("msg.preset15m"), Date.now() + 15 * 60_000],
    [t("msg.preset1h"), Date.now() + 60 * 60_000],
    [t("msg.presetTomorrow"), tomorrowNine()],
  ];
  const poll = message.kind === "text" && message.text ? readPoll(message.text) : null;
  // Vote tallying scans allMessages — only do it for actual polls, otherwise
  // every bubble pays an O(n) scan per render (O(n²) across the list).
  // Latest vote per author wins; a multi-answer vote holds a set of indices.
  const latestVotes = new Map<string, number[]>();
  if (poll) {
    const votePrefix = `${POLL_VOTE_PREFIX}${message.id}:`;
    for (const vote of allMessages) {
      if (!vote.text?.startsWith(votePrefix)) continue;
      const indices = parseVoteIndices(vote.text.slice(votePrefix.length)).filter(
        (index) => index < poll.options.length,
      );
      if (indices.length > 0) latestVotes.set(vote.authorId, indices);
    }
  }
  const voteCounts =
    poll?.options.map(
      (_, index) => [...latestVotes.values()].filter((indices) => indices.includes(index)).length,
    ) ?? [];
  const myVotes = currentUserId ? (latestVotes.get(currentUserId) ?? []) : [];
  const totalVoters = latestVotes.size;

  // Games mirror polls: the card parses from its text, and the whole state
  // (opponent, board, turn, winner) is derived from the hidden join/move
  // messages in allMessages — no extra stores, no server round-trips.
  const game = message.kind === "text" && message.text ? readGame(message.text) : null;
  const gameView = game ? deriveGame(message, allMessages) : null;
  const gameScoreView = gameView?.joiner ? gameScore(message, allMessages) : null;
  // Word battle card: players and tiles derive from the hidden guess
  // messages in allMessages — the same trick polls use for their votes.
  const wordBattle = message.kind === "text" && message.text ? readWordBattle(message.text) : null;
  // Watch-together card: the marker header carries the YouTube link, and the
  // thumbnail comes straight from YouTube — no fetch, no server round-trip.
  const watch = message.kind === "text" && message.text ? readWatch(message.text) : null;
  // Draw-and-guess card: history and score come from the hidden round
  // results in allMessages — the same trick polls use for their votes.
  const dng = message.kind === "text" && message.text ? isDrawGuessCard(message.text) : false;
  const dngView = dng ? deriveDrawGuess(message, allMessages) : null;
  // Quiz reveal: the right answer stays hidden until THIS viewer has voted
  // (or the creator closed the poll) — everyone else's counts stay private
  // too, so early voters can't spoil it by watching the percentages.
  const quizIndex = poll?.quiz ? poll.correctIndex : null;
  const quizRevealed = Boolean(
    poll?.quiz && quizIndex !== null && (poll.closed || myVotes.length > 0),
  );

  // View-once media renders as a sealed placeholder instead of the media:
  // one tap, one viewing, then the payload is erased (consume_view_once).
  const viewOnceMedia = message.viewOnce === true;

  // Translate: only real text bodies — cards, media, locked rooms and
  // encrypted blobs have nothing readable to translate.
  const translatable = Boolean(
    message.kind === "text" &&
    message.text &&
    !poll &&
    !game &&
    !wordBattle &&
    !watch &&
    !dng &&
    !viewOnceMedia &&
    !message.locked &&
    !message.text.startsWith("__enc1__."),
  );

  // Source name for the "Translated from X" label, when we recognize it.
  const sourceName = translation
    ? LANGUAGES.find((l) => l.code.toLowerCase() === (translation.source || "").toLowerCase())
        ?.label
    : undefined;

  // Menu → "Translate": fetch (or recall) this message's translation.
  // Report: a hidden control message only the space owner sees (Room
  // access panel). The menu never offers it on your own messages.
  const sendReport = async (reason: string) => {
    setShowMenu(false);
    if (!message.authorId) return;
    try {
      await sendMessage({
        spaceId: message.spaceId,
        kind: "text",
        text: `${REPORT_PREFIX}${message.authorId}:${reason}`,
      });
      toast.success("Report sent to the room owner");
    } catch {
      toast.error("Couldn't send the report");
    }
  };

  const runTranslate = async (target: string) => {
    const bodyText = message.text;
    if (!bodyText || !translatable) return;
    setShowMenu(false);
    setTranslating(true);
    try {
      const result = await translateMessage(bodyText, target);
      if (!result) {
        toast.error("Can't translate right now", { description: "Try again in a moment." });
        return;
      }
      if (result.source.toLowerCase() === target.toLowerCase()) {
        toast.info(`This message is already in ${languageLabel(target)}`);
        return;
      }
      const shown: ShownTranslation = { ...result, target };
      rememberTranslation(message.id, shown);
      setTranslation(shown);
      setShowOriginal(false);
    } finally {
      setTranslating(false);
    }
  };
  const iOpenedViewOnce = Boolean(currentUserId && message.viewedBy?.includes(currentUserId));
  const canOpenViewOnce =
    viewOnceMedia &&
    !mine &&
    !iOpenedViewOnce &&
    Boolean(message.dataUrl) &&
    Boolean(onOpenViewOnce);
  const viewOnceKindLabel =
    message.kind === "video" ? "Video" : message.kind === "image" ? "Photo" : "Attachment";
  const viewOnceStatus = mine
    ? (message.viewedBy?.length ?? 0) > 0
      ? "Opened"
      : "View once · opens one time"
    : iOpenedViewOnce
      ? "Opened"
      : message.dataUrl
        ? "Tap to view once"
        : "No longer available";
  const viewOnceTileClass = `flex w-full min-w-36 flex-col items-center gap-1.5 rounded-xl border border-dashed px-5 py-4 text-center transition-colors ${
    mine ? "border-primary-foreground/40" : "border-primary/40"
  } ${
    canOpenViewOnce
      ? `cursor-pointer ${mine ? "hover:bg-primary-foreground/10" : "hover:bg-secondary"}`
      : "cursor-default opacity-85"
  }`;

  // Server-backed reactions (synced across members/devices).
  const reactionEntries = Object.entries(message.reactions ?? {}).filter(
    ([, value]) => value.count > 0,
  );

  // id -> display name for the "who reacted" list. Built per render only
  // while that list is open; `allMessages` is the same source the reply
  // quote already uses to name a quoted author.
  const reactorNameFor = (uid: string): string => {
    if (uid === currentUserId) return "You";
    for (const m of allMessages) {
      if (m.authorId === uid && m.authorName) return m.authorName;
    }
    return "Someone";
  };

  // "@You" badge: someone else's text message names you (quote line excluded).
  const trimmedName = (myName ?? "").trim();
  const mentionsMe =
    !mine &&
    trimmedName.length > 0 &&
    message.kind === "text" &&
    new RegExp(
      `@${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|[.,!?;:)]|$)`,
      "i",
    ).test(bodyWithoutQuote(message.text ?? ""));

  // Emoji-only message → the WhatsApp "big emoji" treatment (no quotes,
  // no code blocks, at most four emoji).
  const bigEmoji =
    message.kind === "text" && !message.replyToId && !splitQuote(message.text ?? "")
      ? emojiOnlyBody(message.text ?? "")
      : null;

  // First link in the message → a WhatsApp-style preview card underneath.
  // Skips emoji-only messages, code fences and trailing punctuation.
  const linkBody = message.kind === "text" && !bigEmoji ? bodyWithoutQuote(message.text ?? "") : "";
  const firstLink =
    linkBody && !linkBody.includes("```") ? linkBody.match(/https?:\/\/\S+/)?.[0] : undefined;
  const previewUrl = firstLink ? firstLink.replace(/[.,;:!?)\]}]+$/, "") : null;

  // Call history rows: a centered, inert system chip instead of a bubble —
  // no swipe, no reactions, no menu, identical on both sides of the call.
  const callLog = message.kind === "text" ? parseCallLog(message.text) : null;
  if (callLog) {
    return (
      <div data-message-id={message.id} className="message-row flex w-full justify-center py-0.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[0.6875rem] font-semibold text-muted-foreground">
          {callLog.mode === "video" ? (
            <Video className="size-3.5" aria-hidden="true" />
          ) : (
            <Phone className="size-3.5" aria-hidden="true" />
          )}
          {formatCallLog(callLog)}
        </span>
      </div>
    );
  }

  // Fun command results (/roll, /coin, /pick) — a centered chip showing who
  // rolled and what came up. Inert like call rows: no swipe, no menu.
  const funResult = message.kind === "text" ? parseFunResult(message.text) : null;
  if (funResult) {
    return (
      <div data-message-id={message.id} className="message-row flex w-full justify-center py-0.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-[0.6875rem] font-semibold text-muted-foreground">
          {!mine && <span className="text-foreground">{message.authorName || "Someone"}</span>}
          {formatFunResult(funResult)}
        </span>
      </div>
    );
  }

  // Shared contact: a tappable card with an Add friend button instead of a
  // bubble — no swipe, no reactions, no menu (same as call rows).
  const contactCard = message.kind === "text" ? parseContactCard(message.text) : null;
  if (contactCard) {
    return (
      <ContactCardRow
        card={contactCard}
        mine={mine}
        messageId={message.id}
        currentUserId={currentUserId}
      />
    );
  }

  return (
    <div
      data-message-id={message.id}
      className={`message-row group relative flex flex-col ${mine ? "items-end" : "items-start"}`}
      style={{ touchAction: "pan-y" }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onMouseEnter={() => {
        // Desktop hover reveals the quick reaction strip; touch and bulk
        // select never see it (queued messages can't be reacted to anyway).
        if (!hasFinePointer() || selectMode || message.queued) return;
        setShowQuickBar(true);
      }}
      onMouseLeave={() => {
        setShowQuickBar(false);
        setShowReactionPicker(false);
      }}
      onPointerUp={handleBubblePointerUp}
      onPointerCancel={cancelSwipe}
      onContextMenu={(event) => {
        // Desktop right-click opens the same action menu as ⋯ (Copy, Reply,
        // Select, Info, …). Links and buttons keep their native menus, bulk
        // select is a mode of its own, and touch keeps its long-press path —
        // the media query only lets real mouse pointers in.
        const target = event.target as HTMLElement;
        if (selectMode || target.closest("a") || target.closest("button")) return;
        if (!window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches) return;
        event.preventDefault();
        setShowReactions(false);
        setShowReactionPicker(false);
        setShowMenu(true);
      }}
    >
      {/* Swipe affordance, shown in the gap the row opens up while dragged
          and gone the moment the gesture ends (right → reply, left → select). */}
      {swipeable && dragX !== 0 && (dragX > 0 || Boolean(onStartSelect)) && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-primary ${
            dragX > 0 ? "left-0" : "right-0"
          }`}
          style={{ opacity: Math.min(1, Math.abs(dragX) / SWIPE_TRIGGER) }}
        >
          {dragX > 0 ? <Reply className="size-5" /> : <ListChecks className="size-5" />}
        </span>
      )}

      {!mine && (
        <span className="mb-1 px-1 text-[0.6875rem] font-semibold text-muted-foreground">
          {message.authorName || "User"}
        </span>
      )}

      <div
        className={`relative flex max-w-[92%] flex-col gap-1 sm:max-w-[75%] sm:flex-row sm:items-end ${
          dragX !== 0 ? "" : "transition-transform duration-200"
        }`}
        style={dragX !== 0 ? { transform: `translateX(${dragX}px)` } : undefined}
      >
        <div
          className={`message-bubble relative w-fit max-w-full transition-all ${
            isSticker
              ? // Stickers float free: no bubble chrome, just the tile.
                mine
                ? "self-end sm:self-auto"
                : "self-start sm:self-auto"
              : `rounded-2xl p-3 shadow-md ${
                  mine
                    ? // Column layout (mobile): the actions row below is self-end, so
                      // the bubble must be too — otherwise a narrow bubble sits LEFT
                      // of a wider actions row and the message looks misaligned.
                      accent
                      ? "self-end sm:self-auto rounded-br-xs font-medium"
                      : "self-end sm:self-auto rounded-br-xs bg-primary text-primary-foreground font-medium"
                    : "self-start sm:self-auto rounded-bl-xs border border-border bg-card text-card-foreground font-medium"
                }`
          }`}
          style={
            !isSticker && mine && accent
              ? { backgroundColor: accent.bg, color: accent.fg }
              : undefined
          }
        >
          {/* WhatsApp-style provenance tag — sits above any content kind. */}
          {message.forwarded && (
            <p className="mb-1 flex items-center gap-1 text-[0.6875rem] font-semibold italic opacity-70">
              <Forward className="size-3" aria-hidden="true" /> Forwarded
            </p>
          )}
          {poll && (
            <div className="min-w-0 max-w-full space-y-2 break-words">
              <p className="text-sm font-semibold">{poll.question}</p>
              {poll.quiz && (
                <p className="text-[0.625rem] font-medium opacity-70">🎯 Quiz — one right answer</p>
              )}
              {poll.multiple && (
                <p className="text-[0.625rem] font-medium opacity-70">Multiple answers allowed</p>
              )}
              {poll.anonymous && (
                <p className="text-[0.625rem] font-medium opacity-70">
                  🔒 Anonymous — nobody sees who voted
                </p>
              )}
              {poll.closed && (
                <p className="text-[0.625rem] font-semibold opacity-80">
                  🔒 Poll closed — voting ended
                </p>
              )}
              {poll.options.map((option, index) => {
                const count = voteCounts[index] ?? 0;
                const total = totalVoters;
                const percent = total ? Math.round((count / total) * 100) : 0;
                const picked = myVotes.includes(index);
                // Quiz: no counts until this viewer has answered (or the
                // poll is closed), so the bars can't give the answer away.
                const isCorrect = quizRevealed && index === quizIndex;
                const isWrongPick = quizRevealed && picked && index !== quizIndex;
                const showCounts = !poll.quiz || quizRevealed;
                return (
                  <button
                    key={`${index}-${option}`}
                    type="button"
                    disabled={poll.closed}
                    onClick={() => {
                      if (poll.closed) return;
                      onPollVote?.(message, index);
                    }}
                    aria-pressed={picked}
                    className={`relative flex min-h-10 w-full items-center justify-between overflow-hidden rounded-lg border px-3 text-left text-xs transition-colors disabled:cursor-not-allowed ${
                      isCorrect
                        ? "border-emerald-500/80 bg-emerald-500/10 hover:border-emerald-500"
                        : isWrongPick
                          ? "border-rose-500/80 bg-rose-500/10 hover:border-rose-500"
                          : "border-border/70 hover:border-primary disabled:hover:border-border/70"
                    }`}
                  >
                    {showCounts && (
                      <span
                        className="absolute inset-y-0 left-0 bg-primary/15"
                        style={{ width: `${percent}%` }}
                      />
                    )}
                    <span className="relative">
                      {isCorrect ? "✅ " : isWrongPick ? "❌ " : picked ? "✓ " : ""}
                      {pollOptionLabel(option)}
                    </span>
                    <span className="relative tabular-nums">
                      {showCounts ? `${count} · ${percent}%` : ""}
                    </span>
                  </button>
                );
              })}
              {poll.quiz && quizRevealed && myVotes.length > 0 && (
                <p
                  className={`text-[0.625rem] font-semibold ${
                    quizIndex !== null && myVotes.includes(quizIndex)
                      ? "text-emerald-500"
                      : "text-rose-500"
                  }`}
                >
                  {quizIndex !== null && myVotes.includes(quizIndex)
                    ? "🎉 You got it right!"
                    : "Not this time — the right answer is marked ✅ above"}
                </p>
              )}
              {/* Anonymous polls never offer the voter list — only counts. */}
              {onViewVotes && totalVoters > 0 && !poll.anonymous ? (
                <button
                  type="button"
                  onClick={() => onViewVotes(message)}
                  title="See who voted"
                  className="text-[0.625rem] font-semibold opacity-70 underline-offset-2 transition-opacity hover:opacity-100 hover:underline"
                >
                  {totalVoters} votes · View
                </button>
              ) : (
                <p className="text-[0.625rem] opacity-70">
                  {totalVoters} votes{poll.anonymous ? " · 🔒" : ""}
                </p>
              )}
              {mine && onTogglePollClose && (
                <button
                  type="button"
                  onClick={() => onTogglePollClose(message)}
                  className="block text-[0.625rem] font-semibold opacity-70 underline-offset-2 transition-opacity hover:opacity-100 hover:underline"
                >
                  {poll.closed ? "↻ Reopen poll" : "🔒 Close poll"}
                </button>
              )}
            </div>
          )}
          {watch && (
            <div className="min-w-0 max-w-full space-y-2 break-words">
              <p className="text-sm font-semibold">🎬 Watch together</p>
              <div className="relative w-full max-w-56 overflow-hidden rounded-xl border border-border">
                <SafeImg
                  src={watchThumb(watch.videoId)}
                  alt="Video thumbnail"
                  label="Thumbnail"
                  className="aspect-video w-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center bg-black/30"
                >
                  <Play className="size-8 text-white" fill="currentColor" />
                </span>
              </div>
              <p className="break-all text-[0.625rem] opacity-70">{watch.url}</p>
              {onWatchTogether && (
                <button
                  type="button"
                  onClick={() => onWatchTogether(message)}
                  className="rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  ▶ Watch together
                </button>
              )}
            </div>
          )}
          {dng && dngView && (
            <div className="min-w-0 max-w-full space-y-2 break-words">
              <p className="text-sm font-semibold">🎨 Draw &amp; Guess</p>
              {dngView.rounds.length === 0 ? (
                <p className="text-[0.6875rem] font-medium opacity-70">
                  One draws, one guesses — tap Play to start!
                </p>
              ) : (
                <div className="space-y-0.5">
                  {dngView.rounds.slice(-4).map((r) => (
                    <p key={r.round} className="text-[0.625rem] opacity-80">
                      Round {r.round}:{" "}
                      {r.winnerId === dngView.drawerId
                        ? "time's up"
                        : `${
                            r.winnerId === currentUserId
                              ? "You"
                              : r.winnerId === dngView.guesserId
                                ? (dngView.guesserName ?? "Your friend")
                                : "Your friend"
                          } guessed it`}{" "}
                      — “{r.word}”
                    </p>
                  ))}
                </div>
              )}
              {dngView.guesserId && (
                <p className="text-[0.625rem] font-medium opacity-70">
                  Score: {dngView.drawerId === currentUserId ? "You" : dngView.drawerName}{" "}
                  {dngView.drawerWins} – {dngView.guesserWins}{" "}
                  {dngView.guesserId === currentUserId
                    ? "You"
                    : (dngView.guesserName ?? "Your friend")}
                </p>
              )}
              {onDrawGuess && (
                <button
                  type="button"
                  onClick={() => onDrawGuess(message)}
                  className="rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  🎨 Play
                </button>
              )}
            </div>
          )}
          {game && gameView && (
            <div className="min-w-0 max-w-full space-y-2 break-words">
              <p className="text-sm font-semibold">🎮 {game.title}</p>
              {gameView.joiner === null ? (
                <p className="text-[0.6875rem] font-medium opacity-70">
                  Waiting for someone to join…
                </p>
              ) : gameView.winner ? (
                <p className="text-[0.6875rem] font-semibold text-emerald-500">
                  🎉{" "}
                  {gameView.winner === currentUserId
                    ? "You win!"
                    : `${
                        gameView.winner === gameView.creator
                          ? gameView.creatorName
                          : (gameView.joinerName ?? "Opponent")
                      } wins!`}
                </p>
              ) : gameView.draw ? (
                <p className="text-[0.6875rem] font-semibold opacity-80">Draw! 🤝</p>
              ) : (
                <p className="text-[0.6875rem] font-medium opacity-70">
                  {gameView.turn === currentUserId
                    ? "Your turn ✅"
                    : `${
                        gameView.turn === gameView.creator
                          ? gameView.creatorName
                          : (gameView.joinerName ?? "Opponent")
                      }'s turn`}
                </p>
              )}

              {gameView.joiner === null &&
                currentUserId !== undefined &&
                currentUserId !== gameView.creator &&
                onGameAction && (
                  <button
                    type="button"
                    onClick={() => onGameAction("join", message)}
                    className="rounded-lg border border-primary bg-primary/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-primary transition-colors hover:bg-primary/20"
                  >
                    🎮 Join game
                  </button>
                )}

              {gameView.started && (
                <div className="grid w-full max-w-44 grid-cols-3 gap-1.5">
                  {gameView.board.map((owner, idx) => {
                    const mark = owner === null ? null : owner === gameView.creator ? "✕" : "⭕";
                    const winning = gameView.winLine?.includes(idx) ?? false;
                    // `turn === currentUserId` already proves the viewer is
                    // one of the two players — spectators get no playable cell.
                    const playable =
                      onGameAction !== undefined &&
                      !gameView.over &&
                      gameView.turn === currentUserId &&
                      owner === null;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={!playable}
                        onClick={() => onGameAction?.("move", message, idx)}
                        aria-label={mark ? `Cell ${idx + 1}: ${mark}` : `Cell ${idx + 1}: empty`}
                        className={`flex aspect-square items-center justify-center rounded-lg border text-base font-bold transition-colors ${
                          winning ? "border-emerald-500 bg-emerald-500/15" : "border-border/70"
                        } ${playable ? "hover:border-primary hover:bg-primary/10" : ""}`}
                      >
                        {mark}
                      </button>
                    );
                  })}
                </div>
              )}

              {gameView.over &&
                gameView.joiner !== null &&
                onGameAction &&
                (currentUserId === gameView.creator || currentUserId === gameView.joiner) && (
                  <button
                    type="button"
                    onClick={() => onGameAction("rematch", message)}
                    className="rounded-lg border border-border px-3 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground transition-colors hover:text-foreground"
                  >
                    🔄 Rematch
                  </button>
                )}

              {gameScoreView && (
                <p className="text-[0.625rem] opacity-70">
                  Score: {gameView.creator === currentUserId ? "You" : gameView.creatorName}{" "}
                  {gameScoreView[0]} – {gameScoreView[1]}{" "}
                  {gameView.joiner === currentUserId ? "You" : (gameView.joinerName ?? "Opponent")}
                </p>
              )}
            </div>
          )}
          {wordBattle && (
            <WordBattleCard
              card={message}
              allMessages={allMessages}
              currentUserId={currentUserId}
              onGuess={onWordGuess}
              disabled={selectMode}
            />
          )}
          {!poll &&
            !game &&
            !wordBattle &&
            !watch &&
            !dng &&
            message.kind === "text" &&
            message.text && (
              <>
                <div
                  ref={bodyRef}
                  className={`whitespace-pre-wrap break-words text-xs leading-relaxed sm:text-sm font-medium ${
                    isLongText && !bodyExpanded ? "max-h-48 overflow-hidden" : ""
                  } ${translation && !showOriginal ? "hidden" : ""}`}
                  style={
                    isLongText && !bodyExpanded && bodyClipped
                      ? { maskImage: BODY_FADE, WebkitMaskImage: BODY_FADE }
                      : {}
                  }
                >
                  {mentionsMe && (
                    <span
                      className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[0.625rem] font-bold tracking-wide ${
                        mine
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-primary/20 text-primary"
                      }`}
                    >
                      mentioned you
                    </span>
                  )}
                  {bigEmoji ? (
                    <span
                      className={`block text-center leading-tight ${
                        bigEmoji.tokens === 1 ? "text-5xl sm:text-6xl" : "text-4xl sm:text-5xl"
                      }`}
                    >
                      {bigEmoji.text}
                    </span>
                  ) : (
                    (() => {
                      // First-class replies carry the relation in reply_to — resolve
                      // the parent message for author + snippet. Legacy messages
                      // still embed a `> Replying to @...` first line (parsed below).
                      const parent = message.replyToId
                        ? allMessages.find((m) => m.id === message.replyToId)
                        : undefined;
                      const legacy = message.replyToId ? null : splitQuote(message.text ?? "");
                      if (!message.replyToId && !legacy) {
                        return renderRichText(
                          message.text ?? "",
                          mine,
                          "",
                          mentionPattern,
                          highlight,
                        );
                      }
                      const author = parent ? parent.authorName || "User" : (legacy?.author ?? "");
                      const snippet = parent ? quoteSnippet(parent) : (legacy?.snippet ?? "");
                      const body = legacy ? legacy.rest : (message.text ?? "");
                      const parentId = parent?.id;
                      const quoteClass = `mb-1.5 rounded-lg border-l-2 px-2 py-1 text-[0.6875rem] leading-snug ${
                        mine
                          ? "border-primary-foreground/60 bg-primary-foreground/10"
                          : "border-primary/60 bg-secondary"
                      }`;
                      return (
                        <>
                          {/* A resolvable parent makes the quote a jump link —
                        WhatsApp-style "tap to see the original message". */}
                          {parentId && onJumpToMessage ? (
                            <button
                              type="button"
                              onClick={() => onJumpToMessage(parentId)}
                              title="Jump to the original message"
                              className={`${quoteClass} block w-full text-left transition-opacity hover:opacity-80`}
                            >
                              <span className="block truncate font-semibold opacity-90">
                                {author ? `↩ ${author}` : "↩ Replied message"}
                              </span>
                              {snippet && (
                                <span className="block line-clamp-2 break-words opacity-75">
                                  {snippet}
                                </span>
                              )}
                            </button>
                          ) : (
                            <div className={quoteClass}>
                              <p className="truncate font-semibold opacity-90">
                                {author ? `↩ ${author}` : "↩ Replied message"}
                              </p>
                              {snippet && (
                                <p className="line-clamp-2 break-words opacity-75">{snippet}</p>
                              )}
                            </div>
                          )}
                          {body && renderRichText(body, mine, "rest-", mentionPattern, highlight)}
                        </>
                      );
                    })()
                  )}
                </div>
                {translation && !showOriginal && (
                  <div className="space-y-1">
                    <p className="text-[0.625rem] font-bold uppercase tracking-wide opacity-60">
                      🌐 Translated{sourceName ? ` from ${sourceName}` : ""}
                    </p>
                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed sm:text-sm font-medium">
                      {translation.text}
                    </p>
                  </div>
                )}
                {translation && (
                  <button
                    type="button"
                    onClick={() => setShowOriginal((value) => !value)}
                    className={`block text-[0.6875rem] font-bold transition-opacity hover:opacity-80 ${
                      mine ? "text-primary-foreground" : "text-primary"
                    }`}
                  >
                    {showOriginal ? "🌐 Show translation" : "Show original"}
                  </button>
                )}
                {translating && !translation && (
                  <p className="text-[0.625rem] font-medium opacity-60">Translating…</p>
                )}
              </>
            )}

          {/* Long-message toggle: only exists while the body is actually
              clipped (or was expanded from a clipped state). */}
          {isLongText && bodyClipped && (!translation || showOriginal) && (
            <button
              type="button"
              onClick={() => setBodyExpanded((value) => !value)}
              className={`mt-1 block text-[0.6875rem] font-bold transition-opacity hover:opacity-80 ${
                mine ? "text-primary-foreground" : "text-primary"
              }`}
            >
              {bodyExpanded ? "Show less" : "Show more ⌄"}
            </button>
          )}

          {previewUrl && <LinkPreviewCard url={previewUrl} />}

          {viewOnceMedia && (
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => canOpenViewOnce && onOpenViewOnce?.(message)}
                disabled={!canOpenViewOnce}
                aria-label={
                  canOpenViewOnce
                    ? `Open ${viewOnceKindLabel.toLowerCase()} once`
                    : `${viewOnceKindLabel} — view once`
                }
                className={viewOnceTileClass}
              >
                <span
                  className={`rounded-full p-2.5 ${
                    mine ? "bg-primary-foreground/15" : "bg-primary/15"
                  }`}
                >
                  <EyeOff
                    className={`size-5 ${mine ? "text-primary-foreground" : "text-primary"}`}
                  />
                </span>
                <span className="text-xs font-semibold">{viewOnceKindLabel}</span>
                <span className="text-[0.625rem] font-medium opacity-80">{viewOnceStatus}</span>
              </button>
            </div>
          )}

          {message.kind === "image" && message.dataUrl && !message.viewOnce && (
            <div className="space-y-1">
              {holdImage ? (
                /* Auto-download off (or on mobile data): don't download until asked. */
                <button
                  type="button"
                  onClick={() => setHoldImage(false)}
                  title="Load photo"
                  className="flex h-40 w-64 max-w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/40 px-3 text-center"
                >
                  <ImageIcon className="size-5 text-muted-foreground" />
                  <span className="text-[0.6875rem] font-semibold">Tap to load</span>
                  <span className="text-[0.625rem] text-muted-foreground">
                    {getAutoDownloadMode() === "wifi" ? "On mobile data" : "Auto-download off"}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenImage(message.dataUrl!)}
                    className={`block overflow-hidden focus:outline-none ${
                      isSticker ? "rounded-2xl" : "rounded-xl"
                    }`}
                  >
                    <SafeImg
                      src={message.dataUrl}
                      alt={message.fileName || "Shared image"}
                      label={isSticker ? "Sticker" : "Photo"}
                      hint="Check your connection, then use Save Photo below."
                      className={
                        isSticker
                          ? "h-40 w-40 object-contain transition-transform hover:scale-105 sm:h-44 sm:w-44"
                          : "max-h-64 w-full object-cover transition-transform hover:scale-102"
                      }
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveFile()}
                    disabled={saving}
                    className={`flex items-center gap-1 text-[0.6875rem] font-semibold hover:underline disabled:opacity-60 ${
                      mine ? "text-primary-foreground underline-offset-2" : "text-primary"
                    }`}
                  >
                    <Download className="size-3" />{" "}
                    {saving ? "Saving..." : isSticker ? "Save Sticker" : "Save Photo"}
                  </button>
                </>
              )}
            </div>
          )}

          {message.kind === "video" && message.dataUrl && !message.viewOnce && (
            <div className="space-y-1">
              {videoFailed ? (
                <MediaFallback
                  label="Video"
                  hint="Check your connection, then use Download Video below."
                  className="max-h-64 w-full"
                />
              ) : (
                <video
                  src={message.dataUrl}
                  controls
                  // Auto-download off / on mobile data: nothing downloads
                  // until play is pressed.
                  preload={shouldHoldMedia() ? "none" : "metadata"}
                  onError={() => setVideoFailed(true)}
                  className="max-h-64 w-full rounded-xl bg-black"
                />
              )}
              <button
                type="button"
                onClick={() => void saveFile()}
                disabled={saving}
                className={`flex items-center gap-1 text-[0.6875rem] font-semibold hover:underline disabled:opacity-60 ${
                  mine ? "text-primary-foreground underline-offset-2" : "text-primary"
                }`}
              >
                <Download className="size-3" /> {saving ? "Saving..." : "Download Video"}
              </button>
            </div>
          )}

          {message.kind === "audio" && message.dataUrl && (
            <div className="space-y-1">
              <AudioMessage dataUrl={message.dataUrl} mine={mine} />
              {/* On-device transcript: tap to read the note as text. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button
                  type="button"
                  onClick={() => toggleTranscript(message.dataUrl)}
                  className={`flex items-center gap-1 text-[0.6875rem] font-semibold hover:underline ${
                    mine ? "text-primary-foreground underline-offset-2" : "text-primary"
                  }`}
                >
                  <Languages className="size-3" />
                  {showTranscript ? t("voice.hideText") : t("voice.showText")}
                </button>
                {showTranscript && transcribePhase === "working" && (
                  <span className="text-[0.6875rem] font-medium text-muted-foreground">
                    {t("voice.transcribing")}
                  </span>
                )}
                {showTranscript && transcribePhase === "failed" && (
                  <span className="text-[0.6875rem] font-medium text-destructive">
                    {t("voice.fail")}
                  </span>
                )}
                {showTranscript && transcribePhase === "empty" && (
                  <span className="text-[0.6875rem] font-medium text-muted-foreground">
                    {t("voice.noSpeech")}
                  </span>
                )}
              </div>
              {showTranscript && transcript && (
                <p className="whitespace-pre-wrap rounded-lg border border-border bg-background/50 p-2 text-[0.75rem] leading-relaxed text-foreground">
                  {transcript}
                </p>
              )}
              <button
                type="button"
                onClick={() => void saveFile()}
                disabled={saving}
                className={`flex items-center gap-1 text-[0.6875rem] font-semibold hover:underline disabled:opacity-60 ${
                  mine ? "text-primary-foreground underline-offset-2" : "text-primary"
                }`}
              >
                <Download className="size-3" /> {saving ? "Saving..." : "Save Audio"}
              </button>
            </div>
          )}

          {message.kind === "p2p_file" && (
            <P2PFileBubble message={message} currentUserId={currentUserId || ""} />
          )}

          {message.kind === "file" && (
            <div className="flex items-center gap-3">
              <div
                className={`flex size-10 items-center justify-center rounded-xl ${
                  mine
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-secondary text-primary"
                }`}
              >
                <FileText className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{message.fileName || "File"}</p>
                <p className="text-[0.625rem] opacity-90 font-medium">
                  {message.fileSize ? formatBytes(message.fileSize) : "Attachment"}
                </p>
                {!message.dataUrl && (
                  <p className="text-[0.625rem] italic opacity-70">File unavailable</p>
                )}
              </div>
              {message.dataUrl && (
                <button
                  type="button"
                  onClick={() => void saveFile()}
                  disabled={saving}
                  className={`rounded-lg p-2 transition-colors disabled:opacity-60 ${
                    mine
                      ? "hover:bg-primary-foreground/20 text-primary-foreground"
                      : "hover:bg-secondary text-foreground"
                  }`}
                  aria-label="Download file"
                  title={saving ? "Saving..." : "Save to device"}
                >
                  <Download className="size-4" />
                </button>
              )}
            </div>
          )}

          {message.kind === "location" && message.latitude && message.longitude && (
            <LocationBlock
              message={message}
              mine={mine}
              latitude={message.latitude}
              longitude={message.longitude}
            />
          )}

          {reactionEntries.length > 0 && (
            <div ref={reactorsRef} className="relative mt-1 flex flex-wrap gap-1 pt-1">
              {showReactors && (
                <div className="absolute bottom-full left-0 z-50 mb-1 min-w-36 max-w-56 rounded-xl border border-border bg-card/95 p-2 shadow-xl backdrop-blur-md animate-in zoom-in-95 duration-150">
                  {reactionEntries.map(([emoji, value]) => (
                    <div key={emoji} className="mb-1.5 last:mb-0">
                      <div className="mb-0.5 flex items-center gap-1 text-[0.6875rem] font-semibold text-muted-foreground">
                        <span aria-hidden="true">{emoji}</span>
                        <span className="tabular-nums">{value.count}</span>
                      </div>
                      {(value.users ?? []).map((uid) => (
                        <div
                          key={uid}
                          className="flex items-center justify-between gap-2 rounded px-1 py-0.5 text-xs text-foreground"
                        >
                          <span className="truncate">{reactorNameFor(uid)}</span>
                          {value.mine && uid === currentUserId && (
                            <button
                              type="button"
                              onClick={() => {
                                toggleReaction(emoji);
                                setShowReactors(false);
                              }}
                              title="Remove your reaction"
                              aria-label={`Remove your ${emoji} reaction`}
                              className="cursor-pointer rounded-full px-1 text-muted-foreground transition-colors hover:text-destructive"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              {reactionEntries.map(([emoji, value]) => (
                <button
                  type="button"
                  key={emoji}
                  onClick={() => setShowReactors((v) => !v)}
                  title="See who reacted"
                  aria-label={`${value.count} reacted with ${emoji} — see who reacted`}
                  aria-expanded={showReactors}
                  className={`inline-flex cursor-pointer items-center gap-0.5 rounded-full bg-background/90 px-1.5 py-0.5 text-[0.625rem] font-semibold shadow-xs border ${
                    value.mine ? "border-primary/70 text-primary" : "border-border"
                  }`}
                >
                  <span>{emoji}</span>
                  <span className="tabular-nums">{value.count}</span>
                </button>
              ))}
            </div>
          )}

          <div
            className={`mt-1.5 flex items-center justify-end gap-1 text-[0.625rem] font-medium ${
              mine && !isSticker ? "text-primary-foreground/85" : "text-muted-foreground"
            }`}
          >
            {message.verified === false && (
              <span
                title="Signature invalid — this message may not be from the shown author"
                className="rounded-full bg-amber-500/20 px-1.5 py-px text-[0.5625rem] font-bold uppercase tracking-wide text-amber-300"
              >
                ⚠ Unverified
              </span>
            )}
            {message.verified === true && !mine && (
              <span
                title="Verified author signature"
                aria-label="Verified author"
                className="opacity-80"
              >
                <CheckCheck className="size-3 text-emerald-400" />
              </span>
            )}
            {/* Only plain text shows the mark — poll/game/location edits
                rewrite their own payloads and aren't "edited text". */}
            {message.editedAt && message.kind === "text" && !poll && !game && !watch && !dng && (
              <span className="italic opacity-80">{t("msg.edited")}</span>
            )}
            {message.queued && (
              <span
                title="Saved offline — will send when you reconnect"
                className="rounded-full bg-amber-500/20 px-1.5 py-px text-[0.5625rem] font-bold uppercase tracking-wide text-amber-300"
              >
                Queued
              </span>
            )}
            <span>{timeStr}</span>
            {isStarred && <Star className="size-3 text-amber-400 fill-amber-400" />}
            {myReminder && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  cancelReminder(myReminder.id);
                  toast.success("Reminder removed");
                }}
                title={`Reminder ${new Date(myReminder.at).toLocaleString([], {
                  dateStyle: "medium",
                  timeStyle: "short",
                })} — tap to remove`}
                aria-label="Reminder set — tap to remove"
                className="rounded p-0.5 text-rose-400 transition-colors hover:bg-rose-500/15"
              >
                <AlarmClock className="size-3" />
              </button>
            )}
            {mine && !message.queued && (
              <span
                title={
                  message.isRead
                    ? "Seen"
                    : (message.deliveredBy?.length ?? 0) > 0
                      ? "Delivered"
                      : "Sent"
                }
                aria-label={
                  message.isRead
                    ? "Seen"
                    : (message.deliveredBy?.length ?? 0) > 0
                      ? "Delivered"
                      : "Sent"
                }
              >
                {message.isRead ? (
                  <CheckCheck className="size-3 fill-sky-400/20 text-sky-400" />
                ) : (message.deliveredBy?.length ?? 0) > 0 ? (
                  <CheckCheck className="size-3 opacity-90" />
                ) : (
                  <Check className="size-3 opacity-90" />
                )}
              </span>
            )}
          </div>

          {/* Bulk select: one full-bubble tap target so media, polls and the
              reply/react row can't fire while choosing messages. */}
          {selectMode && (
            <button
              type="button"
              onClick={() => onToggleSelect?.(message)}
              aria-pressed={selected ?? false}
              aria-label={selected ? "Deselect message" : "Select message"}
              className={`absolute inset-0 z-20 rounded-2xl transition-colors ${
                selected ? "bg-primary/15 ring-2 ring-primary" : "bg-foreground/5"
              }`}
            >
              <span
                className={`absolute -left-2 -top-2 flex size-5 items-center justify-center rounded-full border-2 shadow-sm ${
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/70 bg-background text-transparent"
                }`}
              >
                <CircleCheck className="size-3.5" />
              </span>
            </button>
          )}
        </div>

        {/* Message Actions: below the bubble on mobile (so the bubble keeps its
            full width like WhatsApp), inline on hover for desktop. */}
        <div
          ref={actionsRef}
          className={`opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity ${
            selectMode ? "hidden" : "flex"
          } flex-wrap items-center gap-0.5 relative shrink-0 max-w-full [&>button]:min-h-9 [&>button]:min-w-9 ${
            mine ? "self-end" : "self-start"
          }`}
        >
          {message.text && (
            <button
              type="button"
              onClick={speakText}
              title={speaking ? "Stop reading" : "Read aloud (Text-to-speech)"}
              className={
                "rounded-full bg-card p-1.5 text-muted-foreground hover:text-primary transition-colors " +
                (speaking ? "text-primary animate-pulse" : "")
              }
            >
              <Volume2 className="size-3.5" />
            </button>
          )}

          {onOpenThread && (
            <button
              type="button"
              onClick={() => {
                setShowMenu(false);
                setShowReactions(false);
                onOpenThread(message);
              }}
              title="Reply in Thread"
              className="rounded-full bg-card p-1.5 text-muted-foreground hover:text-primary transition-colors"
            >
              <MessageSquare className="size-3.5 text-amber-400" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setShowMenu(false);
              setShowReactions(false);
              onReply(message);
            }}
            title="Reply quote"
            aria-label="Reply to message"
            className="rounded-full bg-card p-1.5 text-muted-foreground hover:text-primary transition-colors"
          >
            <Reply className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMenu(false);
              setShowReactions((v) => !v);
            }}
            title="React"
            aria-label="React to message"
            aria-expanded={showReactions}
            className="rounded-full bg-card p-1.5 text-muted-foreground hover:text-primary transition-colors"
          >
            <Smile className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setShowReactions(false);
              setShowMenu((v) => !v);
            }}
            title={t("msg.moreOptions")}
            aria-label="More message options"
            aria-expanded={showMenu}
            className="rounded-full bg-card p-1.5 text-muted-foreground hover:text-foreground shadow-xs border border-border/50"
          >
            <MoreVertical className="size-3.5" />
          </button>

          {(showReactions || (showQuickBar && !showMenu)) && (
            <>
              <div className="absolute bottom-8 right-0 z-40 flex items-center gap-1 rounded-full border border-border bg-card p-1 shadow-xl animate-in zoom-in-95 duration-150">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => toggleReaction(emoji)}
                    className="rounded-full p-1 text-base transition-transform hover:scale-125"
                  >
                    {emoji}
                  </button>
                ))}
                {onToggleReaction && (
                  <button
                    type="button"
                    onClick={() => setShowReactionPicker((v) => !v)}
                    title="More reactions"
                    aria-label="More reactions"
                    aria-expanded={showReactionPicker}
                    className="rounded-full p-1 text-base transition-transform hover:scale-125"
                  >
                    ➕
                  </button>
                )}
              </div>
              {showReactionPicker && (
                <div className="absolute bottom-20 right-0 z-40 w-80 max-w-[calc(100vw-2rem)]">
                  <EmojiPicker onPick={toggleReaction} />
                </div>
              )}
            </>
          )}

          {showMenu && (
            <div
              ref={menuRef}
              className={`absolute z-40 w-44 rounded-2xl border border-border bg-card/95 backdrop-blur-md p-1.5 shadow-2xl animate-in zoom-in-95 duration-150 ${
                menuOpensUp ? "bottom-8" : "top-8"
              } ${mine ? "right-0" : "left-0 sm:left-auto sm:right-0"}`}
            >
              {showRemindPicker ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowRemindPicker(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <ArrowLeft className="size-4 text-primary" /> {t("msg.remindMe")}
                  </button>
                  <p className="px-2.5 pb-1 text-[0.625rem] text-muted-foreground">
                    {myReminder
                      ? t("msg.remindCurrent").replace(
                          "{when}",
                          new Date(myReminder.at).toLocaleString([], {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }),
                        )
                      : t("msg.remindPing")}
                  </p>
                  {remindPresets.map(([label, at]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => scheduleReminder(at)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <AlarmClock className="size-4 text-rose-400" /> {label}
                    </button>
                  ))}
                  <div className="border-t border-border px-2.5 pt-1.5 pb-2">
                    <span className="text-[0.625rem] font-bold uppercase tracking-wide text-muted-foreground">
                      {t("msg.custom")}
                    </span>
                    <input
                      type="datetime-local"
                      aria-label="Custom reminder time"
                      value={customAt}
                      min={localInputValue(Date.now())}
                      onChange={(event) => setCustomAt(event.target.value)}
                      className="mt-1 w-full rounded-lg border border-border bg-background px-2 py-1.5 text-[0.6875rem] text-foreground outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={setCustomReminder}
                      className="mt-1.5 w-full rounded-lg bg-primary px-2 py-1.5 text-[0.6875rem] font-bold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      {t("msg.setReminder")}
                    </button>
                  </div>
                  {myReminder && (
                    <button
                      type="button"
                      onClick={() => {
                        cancelReminder(myReminder.id);
                        setShowMenu(false);
                        toast.success("Reminder removed");
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <Trash2 className="size-4 text-muted-foreground" /> {t("msg.removeReminder")}
                    </button>
                  )}
                </>
              ) : showLangPicker ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowLangPicker(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <ArrowLeft className="size-4 text-primary" /> {t("set.back")}
                  </button>
                  <p className="px-2.5 pb-1 text-[0.625rem] font-bold uppercase tracking-wide text-muted-foreground">
                    {t("msg.translateTo")}
                  </p>
                  <div className="max-h-56 overflow-y-auto">
                    {LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => {
                          setTargetLang(lang.code);
                          void runTranslate(lang.code);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                      >
                        <span>{lang.label}</span>
                        {lang.code === getTargetLang() && (
                          <Check className="size-3.5 text-primary" />
                        )}
                      </button>
                    ))}
                  </div>
                </>
              ) : showReportPicker ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowReportPicker(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <ArrowLeft className="size-4 text-primary" /> {t("set.back")}
                  </button>
                  <p className="px-2.5 pb-1 text-[0.625rem] font-bold uppercase tracking-wide text-muted-foreground">
                    {t("msg.reportReason")}
                  </p>
                  {(
                    [
                      { id: "spam", label: t("msg.reportSpam") },
                      { id: "abuse", label: t("msg.reportAbuse") },
                      { id: "inappropriate", label: t("msg.reportInappropriate") },
                      { id: "other", label: t("msg.reportOther") },
                    ] as const
                  ).map((reason) => (
                    <button
                      key={reason.id}
                      type="button"
                      onClick={() => void sendReport(reason.id)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      {reason.label}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {message.text && (
                    <button
                      type="button"
                      onClick={() => void copyText()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <Copy className="size-4 text-primary" /> {t("msg.copyText")}
                    </button>
                  )}
                  {translatable && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (hasChosenTarget()) void runTranslate(getTargetLang());
                          else setShowLangPicker(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                      >
                        <Globe className="size-4 text-emerald-400" />{" "}
                        {translation ? t("msg.translateAgain") : t("msg.translate")}
                      </button>
                      <p className="px-2.5 pb-1 text-[0.625rem] text-muted-foreground">
                        {t("msg.translateToLine").replace("{lang}", languageLabel(getTargetLang()))}{" "}
                        <button
                          type="button"
                          onClick={() => setShowLangPicker(true)}
                          className="font-semibold text-primary hover:underline"
                        >
                          {t("msg.change")}
                        </button>
                      </p>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onReply(message);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <Reply className="size-4 text-sky-400" /> {t("msg.replyQuote")}
                  </button>
                  {onStartSelect && (
                    <button
                      type="button"
                      onClick={() => {
                        onStartSelect(message);
                        setShowMenu(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <ListChecks className="size-4 text-primary" /> {t("msg.select")}
                    </button>
                  )}
                  {mine && onShowInfo && (
                    <button
                      type="button"
                      onClick={() => {
                        onShowInfo(message);
                        setShowMenu(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <Info className="size-4 text-sky-400" /> {t("msg.info")}
                    </button>
                  )}
                  {onOpenThread && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenThread(message);
                        setShowMenu(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <MessageSquare className="size-4 text-amber-400" /> {t("msg.replyThread")}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onStar(message);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary hover:text-amber-400 transition-colors"
                  >
                    <Star className="size-4 text-amber-400" />{" "}
                    {isStarred ? t("msg.unstar") : t("msg.star")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPin(message);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <Pin className="size-4 text-purple-400" /> {t("msg.pin")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onForward(message);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <Forward className="size-4 text-emerald-400" /> {t("msg.forward")}
                  </button>

                  {!message.queued && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomAt(localInputValue(Date.now() + 60 * 60_000));
                        setShowRemindPicker(true);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <AlarmClock className="size-4 text-rose-400" />{" "}
                      {myReminder ? t("msg.changeReminder") : t("msg.remindMe")}
                    </button>
                  )}

                  {message.text && (
                    <button
                      type="button"
                      onClick={() => {
                        speakText();
                        setShowMenu(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                    >
                      <Volume2 className="size-4 text-indigo-400" /> {t("msg.readAloud")}
                    </button>
                  )}

                  {!mine && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const name = message.authorName || "this person";
                          blockUser(message.authorId, name);
                          setShowMenu(false);
                          toast.success(`Blocked ${name}`, {
                            description:
                              "Their messages are hidden everywhere. Unblock in Settings → Identity & Code.",
                          });
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
                      >
                        <Ban className="size-4" />{" "}
                        {t("msg.block").replace("{name}", message.authorName || "sender")}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowReportPicker(true)}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                      >
                        <Flag className="size-4 text-amber-400" /> {t("msg.report")}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onDeleteForMe(message);
                      setShowMenu(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                  >
                    <Trash2 className="size-4 text-muted-foreground" /> {t("msg.deleteForMe")}
                  </button>

                  {mine && (
                    <>
                      {/* Card kinds stay immutable — editing the header
                          would destroy the card for everyone. */}
                      {message.kind === "text" && !game && !watch && !dng && (
                        <button
                          type="button"
                          onClick={() => {
                            onEdit(message);
                            setShowMenu(false);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-secondary transition-colors"
                        >
                          <Pencil className="size-4 text-blue-400" /> {t("msg.edit")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(message);
                          setShowMenu(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-destructive hover:bg-destructive/10 transition-colors"
                      >
                        <Trash2 className="size-4" /> {t("msg.deleteEveryone")}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
