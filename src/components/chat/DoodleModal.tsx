import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Eraser, Paintbrush, Pencil, Send, Sticker, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";

/** One drawn stroke: colour, width in canvas px, and the points along it. */
interface Stroke {
  color: string;
  size: number;
  points: { x: number; y: number }[];
  /** Eraser strokes restore the background instead of laying down colour. */
  erase: boolean;
}

const COLORS = [
  "#111827",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#ffffff",
];

const BRUSHES = [
  { label: "Thin", size: 4 },
  { label: "Medium", size: 9 },
  { label: "Thick", size: 18 },
];

/** Logical canvas resolution for a blank sheet — CSS scales it to fit. */
const CANVAS_SIZE = 900;
/** Photos are capped here so the export stays a sane size. */
const MAX_PHOTO_SIDE = 1600;

/** Draw one stroke (a single point becomes a dot). */
function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  eraseStyle: string | CanvasPattern,
) {
  const first = stroke.points[0];
  if (!first) return;
  const style = stroke.erase ? eraseStyle : stroke.color;
  ctx.strokeStyle = style;
  ctx.fillStyle = style;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (stroke.points.length === 1) {
    ctx.beginPath();
    ctx.arc(first.x, first.y, stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (const point of stroke.points) ctx.lineTo(point.x, point.y);
  ctx.stroke();
}

interface DoodleModalProps {
  onClose: () => void;
  onSend: (file: File) => void;
  /** Open on top of this image ("Edit photo") instead of a blank sheet. */
  backgroundImage?: string | undefined;
}

export function DoodleModal({ onClose, onSend, backgroundImage }: DoodleModalProps) {
  const isEdit = backgroundImage !== undefined;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** Pristine copy of the background — the eraser paints it back and Clear
   *  redraws from it, so the photo always survives underneath. */
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const patternRef = useRef<CanvasPattern | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  // The load effect must not re-run when the parent re-renders: hold the
  // latest onClose in a ref instead of listing it as a dependency.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [color, setColor] = useState(COLORS[0] ?? "#111827");
  const [brushSize, setBrushSize] = useState(9);
  const [eraser, setEraser] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  // Drawing is blocked until the background (if any) has landed on canvas.
  const [ready, setReady] = useState(!backgroundImage);

  // Background: an opaque white sheet for a doodle, the photo itself when
  // editing. Editing decodes the image into an offscreen copy first, then
  // resizes the visible canvas to the photo's (capped) aspect and paints it.
  useEffect(() => {
    if (!backgroundImage) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const off = document.createElement("canvas");
      if (!w || !h) {
        onCloseRef.current();
        return;
      }
      const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(w, h));
      off.width = Math.max(1, Math.round(w * scale));
      off.height = Math.max(1, Math.round(h * scale));
      const offCtx = off.getContext("2d");
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!offCtx || !canvas || !ctx) {
        onCloseRef.current();
        return;
      }
      offCtx.drawImage(img, 0, 0, off.width, off.height);
      bgCanvasRef.current = off;
      // Imperative resize: React never rewrites width/height (the JSX props
      // stay CANVAS_SIZE), and setting them clears the canvas for a clean
      // paint of the photo.
      canvas.width = off.width;
      canvas.height = off.height;
      ctx.drawImage(off, 0, 0);
      setReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      toast.error("Couldn't open this photo", {
        description: "It may be in a format this browser can't read.",
      });
      onCloseRef.current();
    };
    img.src = backgroundImage;
    return () => {
      cancelled = true;
    };
  }, [backgroundImage]);

  const paintBackground = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const off = bgCanvasRef.current;
    if (off) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  };

  /** Eraser style: the background photo as a pattern (aligned to canvas
   *  coords), or plain white on a blank sheet. */
  const eraseStyleFor = (ctx: CanvasRenderingContext2D): string | CanvasPattern => {
    const off = bgCanvasRef.current;
    if (!off) return "#ffffff";
    if (!patternRef.current) patternRef.current = ctx.createPattern(off, "no-repeat");
    return patternRef.current ?? "#ffffff";
  };

  const redraw = () => {
    paintBackground();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const eraseStyle = eraseStyleFor(ctx);
    for (const stroke of strokesRef.current) drawStroke(ctx, stroke, eraseStyle);
  };

  const toCanvasPoint = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((e.clientX - rect.left) * canvas.width) / rect.width,
      y: ((e.clientY - rect.top) * canvas.height) / rect.height,
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!canvas || !ctx || !point) return;
    canvas.setPointerCapture(e.pointerId);
    const stroke: Stroke = {
      color: eraser ? "#ffffff" : color,
      // The eraser is a fat brush that paints the background back.
      size: eraser ? brushSize * 2.5 : brushSize,
      points: [point],
      erase: eraser,
    };
    currentRef.current = stroke;
    drawStroke(ctx, stroke, eraseStyleFor(ctx));
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    const stroke = currentRef.current;
    const ctx = canvasRef.current?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!stroke || !ctx || !point) return;
    const prev = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    if (!prev) return;
    // Draw only the newest segment — the whole stroke is redrawn on undo.
    ctx.strokeStyle = stroke.erase ? eraseStyleFor(ctx) : stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  };

  const endStroke = () => {
    const stroke = currentRef.current;
    if (!stroke) return;
    currentRef.current = null;
    strokesRef.current.push(stroke);
    setCanUndo(true);
  };

  const undo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    setCanUndo(strokesRef.current.length > 0);
    redraw();
  };

  const clearAll = () => {
    strokesRef.current = [];
    currentRef.current = null;
    setCanUndo(false);
    redraw();
  };

  const send = (asSticker = false) => {
    const canvas = canvasRef.current;
    if (!canvas || !ready) return;
    if (strokesRef.current.length === 0) {
      toast.error(isEdit ? "Draw on the photo first" : "Nothing to send", {
        description: isEdit
          ? "Add a mark, then send — or Clear to start over."
          : "Draw something first.",
      });
      return;
    }
    // Photos export as JPEG (small); the blank sheet stays PNG so doodle
    // lines keep their crisp edges. A sticker must be PNG, and its name
    // carries the `sticker-` prefix that makes it render bubble-free.
    const mime = isEdit ? "image/jpeg" : "image/png";
    const fileName = isEdit
      ? `edit-${Date.now()}.jpg`
      : asSticker
        ? `sticker-doodle-${Date.now()}.png`
        : `doodle-${Date.now()}.png`;
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error("Couldn't create the image", {
            description: "Try again — or pick a different photo.",
          });
          return;
        }
        // A normal image File — it rides the exact same upload path as a photo.
        onSend(new File([blob], fileName, { type: mime }));
      },
      mime,
      isEdit ? 0.85 : undefined,
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-border bg-card p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            {isEdit ? (
              <Paintbrush className="size-5 text-primary" />
            ) : (
              <Pencil className="size-5 text-primary" />
            )}
            <h3 className="text-sm font-bold">{isEdit ? "Edit photo" : "Doodle"}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEdit ? "Close photo editor" : "Close doodle"}
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto">
          <div className="relative">
            <canvas
              ref={canvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={endStroke}
              onPointerCancel={endStroke}
              aria-label={isEdit ? "Photo editing canvas" : "Drawing canvas"}
              className={`w-full cursor-crosshair touch-none rounded-xl border border-border bg-white ${
                ready ? "" : "pointer-events-none opacity-60"
              } ${isEdit ? "h-auto" : "aspect-square"}`}
            />
            {!ready && (
              <span className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-full bg-card/90 px-3 py-1 text-[0.625rem] font-semibold text-muted-foreground shadow">
                Loading photo…
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Colour ${swatch}`}
                onClick={() => {
                  setColor(swatch);
                  setEraser(false);
                }}
                className={`size-7 rounded-full border-2 transition-transform ${
                  !eraser && color === swatch
                    ? "scale-110 border-primary"
                    : "border-border hover:scale-105"
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {BRUSHES.map((brush) => (
              <button
                key={brush.label}
                type="button"
                onClick={() => setBrushSize(brush.size)}
                className={`rounded-lg border px-2.5 py-1.5 text-[0.6875rem] font-semibold transition-colors ${
                  brushSize === brush.size
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {brush.label}
              </button>
            ))}
            <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setEraser((value) => !value)}
              aria-pressed={eraser}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[0.6875rem] font-semibold transition-colors ${
                eraser
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              <Eraser className="size-3.5" />
              Eraser
            </button>
            <button
              type="button"
              onClick={undo}
              disabled={!canUndo}
              className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
            >
              <Undo2 className="size-3.5" />
              Undo
            </button>
            <button
              type="button"
              onClick={clearAll}
              disabled={!canUndo}
              className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground transition-colors hover:text-destructive disabled:opacity-40"
            >
              <Trash2 className="size-3.5" />
              Clear
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-end gap-2 border-t border-border pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            Cancel
          </button>
          {!isEdit && (
            <button
              type="button"
              onClick={() => send(true)}
              className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground"
            >
              <Sticker className="size-3.5" />
              Send as sticker
            </button>
          )}
          <button
            type="button"
            onClick={() => send()}
            className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-transform hover:scale-105"
          >
            <Send className="size-3.5" />
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
