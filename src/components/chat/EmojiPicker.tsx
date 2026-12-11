import { useEffect, useRef, useState } from "react";
import { addRecentEmoji, useRecentEmojis } from "@/lib/recentEmojis";

// Composer emoji picker: a categorized grid (no network, no dependencies).
// Kept modest on purpose — the quick-row emojis stay one tap away and the
// full set lives one tap further. Component-only exports (react-refresh).

const CATEGORIES = [
  {
    id: "smileys",
    icon: "😀",
    label: "Smileys",
    emojis: [
      "😀",
      "😃",
      "😄",
      "😁",
      "😆",
      "😅",
      "😂",
      "🙂",
      "🙃",
      "😉",
      "😊",
      "😇",
      "🥰",
      "😍",
      "🤩",
      "😘",
      "😗",
      "😚",
      "😋",
      "😛",
      "😜",
      "🤪",
      "😝",
      "🤑",
      "🤗",
      "🤭",
      "🤫",
      "🤔",
      "🤨",
      "🧐",
      "😎",
      "🤓",
      "🥳",
      "😏",
      "😒",
      "😞",
      "😔",
      "😟",
      "😕",
      "🙁",
      "😣",
      "😖",
      "😫",
      "😩",
      "🥺",
      "😢",
      "😭",
      "😤",
      "😠",
      "🤯",
      "😳",
      "🥵",
      "🥶",
      "😶",
      "😐",
      "😬",
      "🙄",
      "😮",
      "😴",
      "🤤",
    ],
  },
  {
    id: "people",
    icon: "👍",
    label: "Gestures",
    emojis: [
      "👍",
      "👎",
      "👌",
      "✌️",
      "🤞",
      "🤟",
      "🤘",
      "🤙",
      "👈",
      "👉",
      "👆",
      "👇",
      "☝️",
      "✋",
      "🤚",
      "🖐️",
      "🖖",
      "👋",
      "🤝",
      "🙏",
      "💪",
      "🦾",
      "👏",
      "🙌",
      "🤲",
      "🫶",
      "🖖",
      "💅",
      "🤳",
      "💃",
      "🕺",
      "🚶",
      "🏃",
      "🧎",
      "🧘",
      "🙇",
      "🙋",
      "🤷",
      "🙆",
      "🙅",
      "💁",
      "🤷",
      "🧑‍💻",
      "👩‍🍳",
      "👨‍🔬",
      "👩🎨",
      "👮",
      "🕵️",
      "💂",
      "👶",
      "🧒",
      "👩",
      "👨",
      "🧑",
      "👴",
      "👵",
      "👤",
      "👥",
      "🫂",
      "👣",
    ],
  },
  {
    id: "animals",
    icon: "🐶",
    label: "Animals",
    emojis: [
      "🐶",
      "🐱",
      "🐭",
      "🐹",
      "🐰",
      "🦊",
      "🐻",
      "🐼",
      "🐨",
      "🐯",
      "🦁",
      "🐮",
      "🐷",
      "🐸",
      "🐵",
      "🙈",
      "🙉",
      "🙊",
      "🐒",
      "🐔",
      "🐧",
      "🐦",
      "🐤",
      "🦆",
      "🦅",
      "🦉",
      "🦇",
      "🐺",
      "🐗",
      "🐴",
      "🦄",
      "🐝",
      "🐛",
      "🦋",
      "🐌",
      "🐞",
      "🐜",
      "🦂",
      "🐢",
      "🐍",
      "🦎",
      "🐙",
      "🦑",
      "🦐",
      "🦀",
      "🐡",
      "🐠",
      "🐟",
      "🐬",
      "🐳",
      "🐋",
      "🦈",
      "🐙",
      "🦈",
      "🌸",
      "🌹",
      "🌺",
      "🌻",
      "🌷",
      "🌼",
      "🍀",
      "🌿",
      "🌲",
      "🌳",
      "🌴",
      "🌵",
      "🌾",
      "🍄",
      "🐚",
      "🪸",
      "🐾",
      "🐣",
    ],
  },
  {
    id: "food",
    icon: "🍔",
    label: "Food",
    emojis: [
      "🍏",
      "🍎",
      "🍐",
      "🍊",
      "🍋",
      "🍌",
      "🍉",
      "🍇",
      "🍓",
      "🍈",
      "🍒",
      "🍑",
      "🥭",
      "🍍",
      "🥥",
      "🥝",
      "🍅",
      "🥑",
      "🍆",
      "🥔",
      "🥕",
      "🌽",
      "🌶️",
      "🥒",
      "🥬",
      "🥦",
      "🧄",
      "🧅",
      "🍄",
      "🥜",
      "🌰",
      "🍞",
      "🥐",
      "🥖",
      "🥨",
      "🧀",
      "🥚",
      "🍳",
      "🥞",
      "🧇",
      "🥓",
      "🍔",
      "🍟",
      "🍕",
      "🌭",
      "🥪",
      "🌮",
      "🌯",
      "🥗",
      "🥘",
      "🍝",
      "🍜",
      "🍲",
      "🍣",
      "🍱",
      "🥟",
      "🍤",
      "🍚",
      "🍥",
      "🥠",
      "🍦",
      "🍰",
      "🎂",
      "🧁",
      "🥧",
      "🍫",
      "🍬",
      "🍭",
      "🍮",
      "☕",
      "🍵",
      "🧃",
      "🥤",
      "🍺",
      "🍻",
      "🥂",
      "🍷",
      "🥃",
      "🍸",
      "🧉",
      "🍹",
      "🫖",
      "🧁",
      "🍩",
    ],
  },
  {
    id: "activity",
    icon: "🎉",
    label: "Activities",
    emojis: [
      "🎉",
      "🎊",
      "🎈",
      "🎁",
      "🎀",
      "🎂",
      "🏆",
      "🥇",
      "🥈",
      "🥉",
      "🎖️",
      "🏅",
      "⚽",
      "🏀",
      "🏈",
      "⚾",
      "🎾",
      "🏐",
      "🏉",
      "🎱",
      "🏓",
      "🏸",
      "🥅",
      "⛳",
      "🏹",
      "🎣",
      "🥊",
      "🥋",
      "🎽",
      "⛸️",
      "🎿",
      "🏂",
      "🏋️",
      "🤸",
      "🤼",
      "🤽",
      "🤾",
      "🏆",
      "🎯",
      "🎳",
      "🎮",
      "🕹️",
      "🎰",
      "🧩",
      "🎲",
      "♟️",
      "🎭",
      "🎨",
      "🎬",
      "🎤",
      "🎧",
      "🎼",
      "🎹",
      "🥁",
      "🎷",
      "🎺",
      "🎸",
      "🎻",
      "🎪",
      "🎟️",
      "🚀",
      "🎇",
      "🎆",
      "🎇",
      "🧨",
      "🎎",
      "🎐",
      "🎏",
      "🧧",
      "🎗️",
      "🎫",
      "🎠",
    ],
  },
  {
    id: "travel",
    icon: "🚗",
    label: "Travel",
    emojis: [
      "🚗",
      "🚕",
      "🚙",
      "🚌",
      "🚎",
      "🏎️",
      "🚓",
      "🚑",
      "🚒",
      "🚐",
      "🚚",
      "🚜",
      "🛵",
      "🏍️",
      "🚲",
      "🛴",
      "🛹",
      "🚨",
      "🚥",
      "🚦",
      "🛑",
      "🚧",
      "⚓",
      "⛵",
      "🚤",
      "🛳️",
      "✈️",
      "🚁",
      "🚀",
      "🛸",
      "🚉",
      "🚄",
      "🚃",
      "🏠",
      "🏡",
      "🏢",
      "🏥",
      "🏦",
      "🏨",
      "🏫",
      "🏬",
      "🏭",
      "🏯",
      "🏰",
      "🗼",
      "🗽",
      "⛲",
      "🎢",
      "🎡",
      "🎠",
      "🏖️",
      "🏜️",
      "🏝️",
      "🌋",
      "⛰️",
      "🏕️",
      "⛺",
      "🌠",
      "🌄",
      "🌅",
      "🌇",
      "🌃",
      "🌌",
      "🗺️",
      "🧭",
      "🪧",
      "🗽",
      "🪩",
      "🏔️",
      "🛤️",
      "🛣️",
      "🧱",
    ],
  },
  {
    id: "objects",
    icon: "💡",
    label: "Objects",
    emojis: [
      "💡",
      "🔦",
      "📱",
      "💻",
      "⌨️",
      "🖥️",
      "🖨️",
      "🖱️",
      "🖁",
      "⌚",
      "📲",
      "🔋",
      "🔌",
      "📷",
      "📸",
      "📹",
      "🎥",
      "📺",
      "📻",
      "⏰",
      "⌚",
      "🧭",
      "🧲",
      "🧽",
      "🧹",
      "🧴",
      "🛎️",
      "🔑",
      "🗝️",
      "🚪",
      "🛋️",
      "🛏️",
      "🛌",
      "🚽",
      "🚿",
      "🪞",
      "🧴",
      "🧷",
      "🧵",
      "🧺",
      "🧻",
      "🧼",
      "🪥",
      "🪒",
      "📦",
      "📫",
      "📮",
      "✉️",
      "📝",
      "📁",
      "📂",
      "🗂️",
      "📅",
      "📆",
      "🗒️",
      "📌",
      "📎",
      "🖇️",
      "📏",
      "✂️",
      "🔒",
      "🔓",
      "🔏",
      "🔐",
      "🪪",
      "🏷️",
      "💰",
      "💵",
      "💳",
      "🪙",
      "⚖️",
      "🪜",
    ],
  },
  {
    id: "symbols",
    icon: "❤️",
    label: "Symbols",
    emojis: [
      "❤️",
      "🧡",
      "💛",
      "💚",
      "💙",
      "💜",
      "🖤",
      "🤍",
      "🤎",
      "💔",
      "❣️",
      "💕",
      "💞",
      "💓",
      "💗",
      "💖",
      "💘",
      "💝",
      "💟",
      "☮️",
      "✝️",
      "☪️",
      "🕉️",
      "☸️",
      "✡️",
      "🔯",
      "🕎",
      "☯️",
      "☦️",
      "🛐",
      "⛎",
      "♈",
      "♉",
      "♊",
      "♋",
      "♌",
      "♍",
      "♎",
      "♏",
      "♐",
      "♑",
      "♒",
      "♓",
      "🆔",
      "♻️",
      "⚜️",
      "🔰",
      "⭕",
      "❌",
      "❗",
      "❓",
      "⚠️",
      "🚸",
      "🚫",
      "💯",
      "✅",
      "🈯",
      "🆚",
      "🆕",
      "🆓",
      "🆔",
      "㊗️",
      "㊙️",
      "〰️",
      "➰",
      "➿",
      "🔹",
      "🔸",
      "🔶",
      "🔷",
      "🔴",
      "🟠",
      "🟡",
      "🟢",
      "🔵",
      "🟣",
      "⚫",
      "⚪",
      "🟤",
      "🔺",
      "🔻",
      "💠",
      "🔶",
      "🔷",
      "⚡",
      "💥",
    ],
  },
] as const;

/** Pseudo-category shown first — the picker's ⏱️ tab. */
const RECENT_TAB = { id: "recent", icon: "⏱️", label: "Recently used" };

/* ---------- Skin tones ---------- */

/** Empty string = the emoji's default shade. */
const SKIN_TONES = ["", "\u{1F3FB}", "\u{1F3FC}", "\u{1F3FD}", "\u{1F3FE}", "\u{1F3FF}"];
const SKIN_TONE_LABELS = ["Default", "Light", "Medium-light", "Medium", "Medium-dark", "Dark"];

/** An already-toned emoji (👍🏽) — strip the shade to get its base back. */
const TONE_SUFFIX_RE = /[\u{1F3FB}-\u{1F3FF}]$/u;

/** Unicode's own list of tone-capable bases: 👍 yes, 😀 no. */
const TONE_BASE_RE = /^\p{Emoji_Modifier_Base}$/u;

/**
 * The plain base of an emoji that accepts skin tones, or null when it
 * doesn't (faces, objects, flags…). Variation selectors and existing
 * shades are stripped so the tone can be re-applied cleanly.
 */
function toneBaseOf(emoji: string): string | null {
  const bare = emoji.replace(TONE_SUFFIX_RE, "").replace(/\uFE0F$/, "");
  return TONE_BASE_RE.test(bare) ? bare : null;
}

/**
 * Categorized emoji grid for the composer. `onPick` receives the raw emoji;
 * the popup stays open so several can be inserted in a row. Every pick is
 * recorded in the local recents list (⏱️ tab, first in the row).
 */
export function EmojiPicker({
  onPick,
  className = "",
}: {
  onPick: (emoji: string) => void;
  className?: string;
}) {
  const [activeId, setActiveId] = useState<string>(CATEGORIES[0].id);
  const recents = useRecentEmojis();
  const showingRecent = activeId === RECENT_TAB.id;
  const category = showingRecent
    ? null
    : (CATEGORIES.find((item) => item.id === activeId) ?? CATEGORIES[0]);
  const activeLabel = category ? category.label : RECENT_TAB.label;
  const emojis = category ? category.emojis : recents;

  // Skin tones: open above the grid after a long-press (or right-click) on
  // an emoji that supports them.
  const [toneBase, setToneBase] = useState<string | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const longPressRef = useRef(false);

  const clearHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };
  useEffect(() => clearHold, []);

  const startHold = (emoji: string) => {
    longPressRef.current = false;
    clearHold();
    if (!toneBaseOf(emoji)) return;
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      longPressRef.current = true;
      setToneBase(toneBaseOf(emoji));
    }, 420);
  };

  const handlePick = (emoji: string) => {
    addRecentEmoji(emoji);
    onPick(emoji);
    setToneBase(null);
  };

  return (
    <div
      className={`flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl ${className}`}
    >
      <div
        role="tablist"
        aria-label="Emoji categories"
        className="flex gap-0.5 border-b border-border px-1.5 py-1"
      >
        {[RECENT_TAB, ...CATEGORIES].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === activeId}
            aria-label={tab.label}
            title={tab.label}
            onClick={() => setActiveId(tab.id)}
            className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-sm transition-colors ${
              tab.id === activeId ? "bg-primary/15" : "hover:bg-secondary"
            }`}
          >
            {tab.icon}
          </button>
        ))}
      </div>
      {toneBase && (
        <div
          role="menu"
          aria-label="Skin tones"
          className="flex items-center gap-1 border-b border-border px-2 py-1"
        >
          <span className="mr-0.5 shrink-0 text-[0.625rem] font-semibold uppercase tracking-wide text-muted-foreground">
            Tone
          </span>
          {SKIN_TONES.map((tone, i) => {
            // Default keeps the emoji's own variation selector so glyphs
            // like ✌ keep their emoji presentation.
            const toned = tone ? `${toneBase}${tone}` : `${toneBase}\uFE0F`;
            const label = SKIN_TONE_LABELS[i] ?? "Default";
            return (
              <button
                key={tone || "default"}
                type="button"
                role="menuitem"
                aria-label={`${label} skin tone`}
                title={label}
                onClick={() => handlePick(toned)}
                className="flex size-8 items-center justify-center rounded-lg text-lg transition-colors hover:bg-secondary focus-visible:bg-secondary"
              >
                {toned}
              </button>
            );
          })}
          <button
            type="button"
            aria-label="Close skin tones"
            title="Close"
            onClick={() => setToneBase(null)}
            className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-lg text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            ✕
          </button>
        </div>
      )}
      <div
        role="tabpanel"
        aria-label={activeLabel}
        className="thin-scroll grid max-h-52 grid-cols-8 gap-0.5 overflow-y-auto p-1.5 sm:grid-cols-10"
      >
        {showingRecent && recents.length === 0 ? (
          <p className="col-span-full px-1 py-3 text-center text-[0.6875rem] text-muted-foreground">
            Emojis you use will appear here.
          </p>
        ) : (
          emojis.map((emoji, index) => (
            <button
              key={`${emoji}-${index}`}
              type="button"
              onClick={() => {
                // The click that ends a long-press just opened the tone
                // strip — it must not insert the emoji as well.
                if (longPressRef.current) {
                  longPressRef.current = false;
                  return;
                }
                handlePick(emoji);
              }}
              onPointerDown={() => startHold(emoji)}
              onPointerUp={clearHold}
              onPointerLeave={clearHold}
              onPointerCancel={clearHold}
              onContextMenu={(event) => {
                const base = toneBaseOf(emoji);
                if (!base) return;
                event.preventDefault();
                setToneBase(base);
              }}
              aria-label={`Insert ${emoji}`}
              className="flex size-9 touch-manipulation select-none items-center justify-center rounded-lg text-xl transition-colors hover:bg-secondary focus-visible:bg-secondary"
            >
              {emoji}
            </button>
          ))
        )}
      </div>
    </div>
  );
}
