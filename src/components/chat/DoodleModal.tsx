import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Eraser, Pencil, Send, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";

/** One drawn stroke: colour, width in canvas px, and the points along it. */
interface Stroke {
  color: string;
  size: number;
  points: { x: number; y: number }[];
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

/** Logical canvas resolution — CSS scales it to fit the modal. */
const CANVAS_SIZE = 900;

/** Draw one stroke (a single point becomes a dot). */
function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  const first = stroke.points[0];
  if (!first) return;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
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
}

export function DoodleModal({ onClose, onSend }: DoodleModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  const [color, setColor] = useState(COLORS[0] ?? "#111827");
  const [brushSize, setBrushSize] = useState(9);
  const [eraser, setEraser] = useState(false);
  const [canUndo, setCanUndo] = useState(false);

  // Opaque white sheet: doodles always send with a background, so they read
  // on any wallpaper and in the media gallery.
  const paintBackground = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const redraw = () => {
    paintBackground();
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    for (const stroke of strokesRef.current) drawStroke(ctx, stroke);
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
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!canvas || !ctx || !point) return;
    canvas.setPointerCapture(e.pointerId);
    const stroke: Stroke = {
      color: eraser ? "#ffffff" : color,
      // The eraser is just a fat white brush — same pipeline, no extra mode.
      size: eraser ? brushSize * 2.5 : brushSize,
      points: [point],
    };
    currentRef.current = stroke;
    drawStroke(ctx, stroke);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = currentRef.current;
    const ctx = canvasRef.current?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!stroke || !ctx || !point) return;
    const prev = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    if (!prev) return;
    // Draw only the newest segment — the whole stroke is redrawn on undo.
    ctx.strokeStyle = stroke.color;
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

  const send = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (strokesRef.current.length === 0) {
      toast.error("Nothing to send", { description: "Draw something first." });
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error("Couldn't create the image", {
          description: "Try drawing again and sending once more.",
        });
        return;
      }
      // A normal PNG File — it rides the exact same upload path as a photo.
      onSend(new File([blob], `doodle-${Date.now()}.png`, { type: "image/png" }));
    }, "image/png");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-border bg-card p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Pencil className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Doodle</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close doodle"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto">
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            aria-label="Drawing canvas"
            className="aspect-square w-full cursor-crosshair touch-none rounded-xl border border-border bg-white"
          />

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
          <button
            type="button"
            onClick={send}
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
