import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Eraser, PenLine, Send, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/**
 * Draw Together — a live shared whiteboard for one chat.
 *
 * Every artist draws on the same logical canvas (900×900); strokes stream to
 * the others over a Supabase broadcast channel WHILE the pen is moving, so a
 * line appears on their screen mid-stroke. The finished sheet is sent as a
 * normal image message — this modal never talks to Storage itself.
 *
 * Wire protocol (broadcast event "draw"):
 *   { k: "s", s }          full stroke — create or replace (final copy on pointer-up)
 *   { k: "a", id, pts }    append points to an in-progress stroke
 *   { k: "u", id }         undo — remove that stroke everywhere
 *   { k: "c" }             clear — wipe the sheet everywhere
 *   { k: "mine", strokes } snapshot — sent when someone joins, so late
 *                          arrivals get the canvas as it stands
 * Messages are idempotent (strokes carry ids), so snapshot collisions are
 * harmless and every device converges on the union of all strokes.
 *
 * The sheet is also kept per-space in localStorage, so reopening the modal
 * shows the drawing you left behind even if nobody else is connected.
 */

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  id: string;
  /** Artist id — undo only ever removes your own strokes. */
  owner: string;
  color: string;
  size: number;
  erase: boolean;
  points: Point[];
}

type DrawMsg =
  | { k: "s"; s: Stroke }
  | { k: "a"; id: string; pts: Point[] }
  | { k: "u"; id: string }
  | { k: "c" }
  | { k: "mine"; strokes: Stroke[] };

/** Default pen per artist — position in the sorted artist list (see below). */
const PALETTE = [
  "#3b82f6",
  "#f97316",
  "#22c55e",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#eab308",
  "#ef4444",
];
const DEFAULT_COLOR = PALETTE[0] ?? "#3b82f6";
const BRUSHES = [
  { label: "Thin", size: 4 },
  { label: "Medium", size: 9 },
  { label: "Thick", size: 18 },
];
/** Logical canvas resolution — CSS scales it to fit the modal. */
const CANVAS_SIZE = 900;
/** Broadcast at most this often while dragging, so payloads stay small. */
const SEND_EVERY_MS = 70;
/** Flood guards for anything arriving off the wire. */
const MAX_POINTS_PER_MESSAGE = 8000;
const MAX_STROKES = 3000;

const STORE_KEY = "heymamaey.drawTogether.v1";

function rid(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Validates anything off the wire (or out of storage) into a Stroke. */
function sanitizeStroke(value: unknown): Stroke | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const id = v["id"];
  const owner = v["owner"];
  const color = v["color"];
  const size = v["size"];
  const erase = v["erase"];
  const raw = v["points"];
  if (typeof id !== "string" || !id || id.length > 64) return null;
  if (typeof owner !== "string" || owner.length > 64) return null;
  if (typeof color !== "string" || !/^#[0-9a-fA-F]{3,8}$/.test(color)) return null;
  if (typeof size !== "number" || !Number.isFinite(size)) return null;
  if (typeof erase !== "boolean" || !Array.isArray(raw)) return null;
  const points: Point[] = [];
  for (const p of raw.slice(0, MAX_POINTS_PER_MESSAGE)) {
    if (typeof p !== "object" || p === null) continue;
    const pt = p as Record<string, unknown>;
    const x = pt["x"];
    const y = pt["y"];
    if (
      typeof x === "number" &&
      typeof y === "number" &&
      Number.isFinite(x) &&
      Number.isFinite(y)
    ) {
      points.push({ x, y });
    }
  }
  return {
    id,
    owner,
    color,
    size: Math.min(64, Math.max(1, size)),
    erase,
    points,
  };
}

/**
 * Paints a stroke from index `known` (how many of its points are already on
 * canvas) to the end — a received update only draws its new tail instead of
 * re-stroking the whole line.
 */
function paintFrom(ctx: CanvasRenderingContext2D, stroke: Stroke, known: number): void {
  const pts = stroke.points;
  if (known >= pts.length) return;
  const style = stroke.erase ? "#ffffff" : stroke.color;
  ctx.strokeStyle = style;
  ctx.fillStyle = style;
  ctx.lineWidth = stroke.size;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (pts.length === 1) {
    const dot = pts[0];
    if (!dot) return;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, stroke.size / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const start = Math.max(0, known - 1);
  const first = pts[start];
  if (!first) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = start + 1; i < pts.length; i++) {
    const p = pts[i];
    if (p) ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
}

type StoreShape = Record<string, { at: number; strokes: Stroke[] }>;

function readStore(): StoreShape {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: StoreShape = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value !== "object" || value === null) continue;
      const entry = value as Record<string, unknown>;
      const at = typeof entry["at"] === "number" ? entry["at"] : 0;
      const rawStrokes = entry["strokes"];
      if (!Array.isArray(rawStrokes)) continue;
      const strokes: Stroke[] = [];
      for (const s of rawStrokes) {
        const clean = sanitizeStroke(s);
        if (clean) strokes.push(clean);
      }
      out[key] = { at, strokes };
    }
    return out;
  } catch {
    return {};
  }
}

/** Debounced, best-effort save of this chat's sheet (quota failures ignored). */
let saveTimer: number | null = null;
function scheduleSave(spaceCode: string, get: () => Stroke[]): void {
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    try {
      const store = readStore();
      const strokes = get();
      if (strokes.length) store[spaceCode] = { at: Date.now(), strokes };
      else delete store[spaceCode];
      const kept = Object.entries(store)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, 10);
      window.localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(kept)));
    } catch {
      /* quota or private mode — persistence is best-effort */
    }
  }, 400);
}

interface DrawTogetherModalProps {
  spaceCode: string;
  onClose: () => void;
  onSend: (file: File) => void;
}

export function DrawTogetherModal({ spaceCode, onClose, onSend }: DrawTogetherModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  /** Points of each stroke already painted — lets a received update draw only its tail. */
  const renderedRef = useRef(new Map<string, number>());
  const pidRef = useRef("");
  if (!pidRef.current) pidRef.current = rid();
  /** Throttle state for the stroke currently being broadcast. */
  const sentRef = useRef({ id: "", count: 0, at: 0 });
  /** Set once the artist picks a colour by hand — presence stops overriding it. */
  const colorPickedRef = useRef(false);
  /** Latest channel send, assigned by the channel effect (handlers stay render-scoped). */
  const sendRef = useRef<(msg: DrawMsg) => void>(() => {});

  const [color, setColor] = useState(DEFAULT_COLOR);
  const [brushSize, setBrushSize] = useState(9);
  const [eraser, setEraser] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [live, setLive] = useState(false);
  const [people, setPeople] = useState(0);

  /** Full repaint from the stroke list (undo, clear, remote rewrites). */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    renderedRef.current.clear();
    for (const stroke of strokesRef.current) {
      paintFrom(ctx, stroke, 0);
      renderedRef.current.set(stroke.id, stroke.points.length);
    }
  }, []);

  const hasMyStroke = useCallback(
    () => strokesRef.current.some((s) => s.owner === pidRef.current),
    [],
  );

  const save = () => scheduleSave(spaceCode, () => strokesRef.current);

  // Channel + sheet restore. Only `spaceCode` (and stable callbacks) drive it.
  useEffect(() => {
    const saved = readStore()[spaceCode]?.strokes;
    if (saved && saved.length) {
      strokesRef.current = saved;
      redraw();
      setCanUndo(hasMyStroke());
    }

    const channel = supabase.channel(`draw:${spaceCode}`, {
      config: { broadcast: { self: false } },
    });
    const send = (msg: DrawMsg) => {
      void channel.send({ type: "broadcast", event: "draw", payload: msg });
    };
    sendRef.current = send;

    const upsertStroke = (stroke: Stroke) => {
      const list = strokesRef.current;
      const idx = list.findIndex((s) => s.id === stroke.id);
      const ctx = canvasRef.current?.getContext("2d");
      if (idx < 0) {
        if (list.length >= MAX_STROKES) return;
        list.push(stroke);
        if (ctx) {
          paintFrom(ctx, stroke, 0);
          renderedRef.current.set(stroke.id, stroke.points.length);
        }
        return;
      }
      const prev = list[idx];
      if (!prev) return;
      const known = renderedRef.current.get(stroke.id) ?? 0;
      list[idx] = stroke;
      if (!ctx) {
        renderedRef.current.set(stroke.id, stroke.points.length);
        return;
      }
      // Identical copy (the pointer-up resend) — nothing to repaint.
      if (stroke.points.length === known && prev.points.length === known) return;
      if (stroke.points.length > known) {
        paintFrom(ctx, stroke, known);
        renderedRef.current.set(stroke.id, stroke.points.length);
      } else {
        redraw();
      }
    };

    const appendPoints = (id: string, raw: unknown[]) => {
      const idx = strokesRef.current.findIndex((s) => s.id === id);
      if (idx < 0) return; // the full "s" copy will land it
      const stroke = strokesRef.current[idx];
      if (!stroke) return;
      const known = renderedRef.current.get(id) ?? 0;
      const points: Point[] = [];
      for (const p of raw.slice(0, MAX_POINTS_PER_MESSAGE)) {
        if (typeof p !== "object" || p === null) continue;
        const pt = p as Record<string, unknown>;
        const x = pt["x"];
        const y = pt["y"];
        if (
          typeof x === "number" &&
          typeof y === "number" &&
          Number.isFinite(x) &&
          Number.isFinite(y)
        ) {
          points.push({ x, y });
        }
      }
      if (!points.length) return;
      stroke.points.push(...points);
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx) paintFrom(ctx, stroke, known);
      renderedRef.current.set(id, stroke.points.length);
    };

    const removeStroke = (id: string) => {
      const next = strokesRef.current.filter((s) => s.id !== id);
      if (next.length === strokesRef.current.length) return;
      strokesRef.current = next;
      renderedRef.current.delete(id);
      redraw();
    };

    const handleMsg = (payload: unknown) => {
      if (typeof payload !== "object" || payload === null) return;
      const msg = payload as Record<string, unknown>;
      const kind = msg["k"];
      if (kind === "s") {
        const stroke = sanitizeStroke(msg["s"]);
        if (stroke) upsertStroke(stroke);
      } else if (kind === "a") {
        const id = msg["id"];
        const pts = msg["pts"];
        if (typeof id === "string" && Array.isArray(pts)) appendPoints(id, pts);
      } else if (kind === "u") {
        const id = msg["id"];
        if (typeof id === "string") removeStroke(id);
      } else if (kind === "c") {
        strokesRef.current = [];
        renderedRef.current.clear();
        redraw();
        setCanUndo(false);
        scheduleSave(spaceCode, () => strokesRef.current);
      } else if (kind === "mine") {
        const list = msg["strokes"];
        if (!Array.isArray(list)) return;
        for (const raw of list) {
          const stroke = sanitizeStroke(raw);
          if (stroke) upsertStroke(stroke);
        }
      }
    };

    const presentRef = new Set<string>();
    const syncMembers = () => {
      const state = channel.presenceState<{ pid?: string }>();
      const seen = new Set<string>();
      for (const entries of Object.values(state)) {
        for (const entry of entries) {
          const pid = entry.pid;
          if (typeof pid === "string" && pid) seen.add(pid);
        }
      }
      setPeople(seen.size);
      // Default pen = position in the sorted artist list, so every device
      // agrees without an extra handshake. A hand-picked colour wins.
      if (!colorPickedRef.current && seen.size > 0) {
        const sorted = [...seen].sort();
        const idx = sorted.indexOf(pidRef.current);
        setColor(PALETTE[(idx < 0 ? 0 : idx) % PALETTE.length] ?? DEFAULT_COLOR);
      }
      // A new artist joined — hand them the sheet as it stands now.
      for (const pid of seen) {
        if (pid === pidRef.current || presentRef.has(pid)) continue;
        if (strokesRef.current.length) send({ k: "mine", strokes: strokesRef.current });
      }
      presentRef.clear();
      for (const pid of seen) presentRef.add(pid);
    };

    let shareTimer = 0;
    channel
      .on("broadcast", { event: "draw" }, ({ payload }: { payload: unknown }) => {
        handleMsg(payload);
      })
      .on("presence", { event: "sync" }, syncMembers)
      .on("presence", { event: "join" }, syncMembers)
      .on("presence", { event: "leave" }, syncMembers)
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        if (status !== "SUBSCRIBED") return;
        void channel.track({ pid: pidRef.current });
        // Also push MY sheet once, in case everyone else's canvas is empty.
        shareTimer = window.setTimeout(() => {
          if (strokesRef.current.length) send({ k: "mine", strokes: strokesRef.current });
        }, 700);
      });

    return () => {
      window.clearTimeout(shareTimer);
      void channel.untrack();
      void channel.unsubscribe();
    };
  }, [spaceCode, redraw, hasMyStroke]);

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
      id: rid(),
      owner: pidRef.current,
      color: eraser ? "#ffffff" : color,
      // The eraser is a fat brush that paints the sheet back.
      size: eraser ? brushSize * 2.5 : brushSize,
      erase: eraser,
      points: [point],
    };
    currentRef.current = stroke;
    sentRef.current = { id: stroke.id, count: 1, at: 0 };
    paintFrom(ctx, stroke, 0);
    sendRef.current({ k: "s", s: stroke });
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const stroke = currentRef.current;
    const ctx = canvasRef.current?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!stroke || !ctx || !point) return;
    const prev = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    if (!prev) return;
    // Locally: only the newest segment — the whole stroke repaints on undo.
    ctx.strokeStyle = stroke.erase ? "#ffffff" : stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    // Remotely: throttled tail of the stroke, so the other side sees it live.
    const sent = sentRef.current;
    const now = performance.now();
    if (sent.id === stroke.id && now - sent.at < SEND_EVERY_MS) return;
    const pts = stroke.points.slice(sent.count);
    if (pts.length) sendRef.current({ k: "a", id: stroke.id, pts });
    sentRef.current = { id: stroke.id, count: stroke.points.length, at: now };
  };

  const endStroke = () => {
    const stroke = currentRef.current;
    if (!stroke) return;
    currentRef.current = null;
    strokesRef.current.push(stroke);
    renderedRef.current.set(stroke.id, stroke.points.length);
    // Final full copy — heals any throttled tail that never made it.
    sendRef.current({ k: "s", s: stroke });
    setCanUndo(hasMyStroke());
    save();
  };

  const undo = () => {
    const pid = pidRef.current;
    let idx = -1;
    for (let i = strokesRef.current.length - 1; i >= 0; i--) {
      if (strokesRef.current[i]?.owner === pid) {
        idx = i;
        break;
      }
    }
    if (idx < 0) return;
    const removed = strokesRef.current.splice(idx, 1)[0];
    if (removed) {
      renderedRef.current.delete(removed.id);
      sendRef.current({ k: "u", id: removed.id });
    }
    redraw();
    setCanUndo(hasMyStroke());
    save();
  };

  const clearAll = () => {
    strokesRef.current = [];
    currentRef.current = null;
    renderedRef.current.clear();
    sendRef.current({ k: "c" });
    redraw();
    setCanUndo(false);
    save();
  };

  const sendDrawing = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (strokesRef.current.length === 0) {
      toast.error("Nothing to send", { description: "Draw something first." });
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error("Couldn't create the image", { description: "Try again." });
        return;
      }
      // A normal image File — it rides the exact same upload path as a photo.
      onSend(new File([blob], `draw-${Date.now()}.png`, { type: "image/png" }));
    }, "image/png");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-border bg-card p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <PenLine className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Draw together</h3>
            <span
              className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.625rem] font-semibold ${
                live ? "border-green-500/40 text-green-500" : "border-amber-500/40 text-amber-500"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  live ? "animate-pulse bg-green-500" : "bg-amber-500"
                }`}
              />
              {live ? (people > 1 ? `${people} drawing` : "Live") : "Connecting…"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shared canvas"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="mb-2 text-[0.625rem] text-muted-foreground">
          Every stroke appears on their screen while you draw.
        </p>

        <div className="thin-scroll min-h-0 flex-1 space-y-3 overflow-y-auto">
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endStroke}
            onPointerCancel={endStroke}
            aria-label="Shared drawing canvas"
            className="aspect-square w-full cursor-crosshair touch-none rounded-xl border border-border bg-white"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {PALETTE.map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Colour ${swatch}`}
                onClick={() => {
                  colorPickedRef.current = true;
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
            Close
          </button>
          <button
            type="button"
            onClick={sendDrawing}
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
