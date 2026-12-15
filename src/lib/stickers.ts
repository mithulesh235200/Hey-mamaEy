/**
 * The built-in sticker pack: 10 stickers drawn at send time with the
 * browser's canvas (a pastel tile with a white rim and a big emoji), so
 * the pack ships as CODE — no assets to download, crisp at any size, and
 * it works offline.
 *
 * A sticker is a NORMAL image message whose file name starts with
 * `sticker-`. That prefix is the whole marker: the sticker rides the exact
 * upload / queue / forward / delete / gallery path of any photo, while the
 * bubble side (MessageBubble) renders it big and bubble-free.
 */

export type StickerDef = {
  /** File-name marker part: the file goes out as `sticker-<id>-<ts>.png`. */
  id: string;
  /** The art: one emoji, rendered large on the tile. */
  emoji: string;
  /** Human label (tray tooltip, aria). */
  label: string;
  /** Pastel tile colour. */
  tile: string;
};

export const STICKER_PREFIX = "sticker-";

export const STICKERS: StickerDef[] = [
  { id: "hi", emoji: "👋", label: "Hi", tile: "#dbeafe" },
  { id: "lol", emoji: "😂", label: "LOL", tile: "#fef3c7" },
  { id: "love", emoji: "😍", label: "Love", tile: "#fee2e2" },
  { id: "thanks", emoji: "🙏", label: "Thanks", tile: "#ede9fe" },
  { id: "yes", emoji: "👍", label: "Yes", tile: "#dcfce7" },
  { id: "no", emoji: "👎", label: "No", tile: "#ffe4e6" },
  { id: "wow", emoji: "😮", label: "Wow", tile: "#e0f2fe" },
  { id: "party", emoji: "🥳", label: "Party", tile: "#fef9c3" },
  { id: "night", emoji: "🌙", label: "Good night", tile: "#e8e5ff" },
  { id: "oops", emoji: "😅", label: "Oops", tile: "#ffedd5" },
];

/** Is this message a sticker? (Marker lives in the file name — no schema.) */
export function isStickerName(fileName?: string | null): boolean {
  return Boolean(fileName && fileName.startsWith(STICKER_PREFIX));
}

/** Chat-list preview line for a sticker, or null when it's a plain image. */
export function stickerPreviewLabel(fileName?: string | null): string | null {
  return isStickerName(fileName) ? "🧸 Sticker" : null;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw one sticker onto a square canvas of `size` px. */
export function drawSticker(ctx: CanvasRenderingContext2D, def: StickerDef, size: number): void {
  const radius = size * 0.16;

  // Pastel tile.
  roundedRectPath(ctx, 0, 0, size, size, radius);
  ctx.fillStyle = def.tile;
  ctx.fill();

  // Thick white rim, WhatsApp-tile style.
  const inset = size * 0.045;
  roundedRectPath(ctx, inset, inset, size - inset * 2, size - inset * 2, radius - inset);
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = size * 0.035;
  ctx.stroke();

  // Little sparkles in the corners so the tile reads as art, not an icon.
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  const sparkle = size * 0.022;
  for (const [fx, fy] of [
    [0.2, 0.19],
    [0.81, 0.22],
    [0.19, 0.8],
    [0.8, 0.78],
  ] as const) {
    ctx.beginPath();
    ctx.arc(size * fx, size * fy, sparkle, 0, Math.PI * 2);
    ctx.fill();
  }

  // The emoji itself, centred and huge.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${Math.round(size * 0.5)}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
  ctx.fillText(def.emoji, size / 2, size / 2 + size * 0.03);
}

/** Render a pack sticker to a PNG File, ready for the normal send path. */
export async function stickerFile(id: string): Promise<File | null> {
  const def = STICKERS.find((sticker) => sticker.id === id);
  if (!def || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  drawSticker(ctx, def, 512);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return null;
  // The `sticker-` prefix IS the marker MessageBubble looks for.
  return new File([blob], `${STICKER_PREFIX}${def.id}-${Date.now()}.png`, { type: "image/png" });
}
