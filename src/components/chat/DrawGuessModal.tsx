import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Eraser, Palette, Send, Timer, Trash2, Undo2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { dngResultText, normalizeGuess, pickWord, ROUND_SECONDS } from "@/lib/drawGuess";

/**
 * Draw & Guess — live Pictionary for one chat.
 *
 * Roles come from the card: its author is the drawer, everyone else
 * guesses. The secret word is generated and stored ONLY on the drawer's
 * device — it never goes over the wire, so the guesser can't peek.
 *
 * Wire protocol (broadcast event "dng" on `dng:<spaceCode>:<cardId>`):
 *   { k:"round", n, at }          drawer starts round n at time `at`
 *   { k:"sync", by }              "what's the state?" — asked on join
 *   { k:"g", n, text, by, name }  a guess, shown live on both sides
 *   { k:"won", n, word, by, name }round over — the guesser got it
 *   { k:"over", n, word }         round over — time ran out (drawer wins)
 *   { k:"abandon", n }            guesser gave up waiting (no result)
 *   { k:"s" | "a" | "u" | "c" }   canvas strokes, exactly like Draw Together
 *
 * When a round ends the DRAWER posts a hidden `__dng__:` result message
 * (single sender, so scores can never double up); deriveDrawGuess folds
 * those into the card's history and score.
 */

/* ------------------------------ canvas bits ------------------------------ */

interface Point {
  x: number;
  y: number;
}

interface Stroke {
  id: string;
  color: string;
  size: number;
  erase: boolean;
  points: Point[];
}

type DngMsg =
  | { k: "round"; n: number; at: number }
  | { k: "sync"; by: string }
  | { k: "g"; n: number; text: string; by: string; name: string }
  | { k: "won"; n: number; word: string; by: string; name: string }
  | { k: "over"; n: number; word: string }
  | { k: "abandon"; n: number }
  | { k: "s"; s: Stroke }
  | { k: "a"; id: string; pts: Point[] }
  | { k: "u"; id: string }
  | { k: "c" };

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

type WordEntry = { n: number; word: string; at: number };
type WordStore = Record<string, WordEntry>;
const STORE_KEY = "heymamaey.drawGuess.v1";

function readWordStore(): WordStore {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: WordStore = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value !== "object" || value === null) continue;
      const entry = value as Record<string, unknown>;
      const n = entry["n"];
      const word = entry["word"];
      const at = entry["at"];
      if (
        typeof n === "number" &&
        Number.isInteger(n) &&
        n > 0 &&
        typeof word === "string" &&
        word.length > 0 &&
        word.length <= 60 &&
        typeof at === "number" &&
        Number.isFinite(at)
      ) {
        out[key] = { n, word, at };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Debounced-free save — rounds start rarely, so write straight away. */
function saveWord(cardId: string, entry: WordEntry): void {
  try {
    const store = readWordStore();
    store[cardId] = entry;
    const kept = Object.entries(store)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 10);
    window.localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    /* quota or private mode — the word still lives in memory this session */
  }
}

function clearWordStore(cardId: string): void {
  try {
    const store = readWordStore();
    if (!(cardId in store)) return;
    delete store[cardId];
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

/** Validates anything off the wire into a protocol message. */
function parseMsg(payload: unknown): DngMsg | null {
  if (typeof payload !== "object" || payload === null) return null;
  const v = payload as Record<string, unknown>;
  const k = v["k"];
  const int = (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && value > 0 && value < 100000;
  if (k === "round") {
    const n = v["n"];
    const at = v["at"];
    if (int(n) && typeof at === "number" && Number.isFinite(at)) {
      return { k: "round", n: n as number, at };
    }
    return null;
  }
  if (k === "sync") return { k: "sync", by: typeof v["by"] === "string" ? v["by"] : "" };
  if (k === "g") {
    const n = v["n"];
    const text = v["text"];
    const by = v["by"];
    const name = v["name"];
    if (
      int(n) &&
      typeof text === "string" &&
      text.length > 0 &&
      text.length <= 80 &&
      typeof by === "string" &&
      by.length <= 64 &&
      typeof name === "string"
    ) {
      return { k: "g", n: n as number, text, by, name: name.slice(0, 40) };
    }
    return null;
  }
  if (k === "won") {
    const n = v["n"];
    const word = v["word"];
    const by = v["by"];
    const name = v["name"];
    if (
      int(n) &&
      typeof word === "string" &&
      word.length <= 60 &&
      typeof by === "string" &&
      by.length <= 64 &&
      typeof name === "string"
    ) {
      return { k: "won", n: n as number, word, by, name: name.slice(0, 40) };
    }
    return null;
  }
  if (k === "over") {
    const n = v["n"];
    const word = v["word"];
    if (int(n) && typeof word === "string" && word.length <= 60) {
      return { k: "over", n: n as number, word };
    }
    return null;
  }
  if (k === "abandon") {
    const n = v["n"];
    if (int(n)) return { k: "abandon", n: n as number };
    return null;
  }
  if (k === "s") {
    const stroke = sanitizeStroke(v["s"]);
    return stroke ? { k: "s", s: stroke } : null;
  }
  if (k === "a") {
    const id = v["id"];
    const pts = v["pts"];
    if (typeof id === "string" && Array.isArray(pts)) return { k: "a", id, pts };
    return null;
  }
  if (k === "u") {
    const id = v["id"];
    if (typeof id === "string") return { k: "u", id };
    return null;
  }
  if (k === "c") return { k: "c" };
  return null;
}

function sanitizeStroke(value: unknown): Stroke | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  const id = v["id"];
  const color = v["color"];
  const size = v["size"];
  const erase = v["erase"];
  const raw = v["points"];
  if (typeof id !== "string" || !id || id.length > 64) return null;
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
  return { id, color, size: Math.min(64, Math.max(1, size)), erase, points };
}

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

type Guess = { key: string; n: number; text: string; by: string; name: string };

type Outcome =
  | { kind: "won"; name: string; by: string; word: string }
  | { kind: "timeout"; word: string }
  | { kind: "expired" };

interface DrawGuessModalProps {
  spaceCode: string;
  cardId: string;
  drawerId: string;
  drawerName: string;
  myUserId: string;
  myName: string;
  /** Highest round already persisted — new rounds count up from here. */
  round0: number;
  /** Sends the hidden result message that persists a finished round. */
  onResult: (text: string) => void;
  onClose: () => void;
}

export function DrawGuessModal({
  spaceCode,
  cardId,
  drawerId,
  drawerName,
  myUserId,
  myName,
  round0,
  onResult,
  onClose,
}: DrawGuessModalProps) {
  const IAmDrawer = myUserId === drawerId;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentRef = useRef<Stroke | null>(null);
  /** Points of each stroke already painted — a received update draws its tail. */
  const renderedRef = useRef(new Map<string, number>());
  /** Throttle state for the stroke currently being broadcast. */
  const sentRef = useRef({ id: "", count: 0, at: 0 });
  /** Latest channel send, assigned by the channel effect. */
  const sendRef = useRef<(msg: DngMsg) => void>(() => {});
  /** Keeps the latest onResult without re-running effects (inline prop). */
  const resultRef = useRef(onResult);
  resultRef.current = onResult;

  /** Active round: word is set on the drawer's device only. */
  const roundRef = useRef<{ n: number; at: number; word: string | null } | null>(null);
  const lastRoundRef = useRef(round0);
  const prevWordRef = useRef<string | null>(null);
  const completedRef = useRef(new Set<number>());
  const guesserIdRef = useRef("");
  const guesserNameRef = useRef("");
  const guessesRef = useRef<Guess[]>([]);
  const guessKeysRef = useRef(new Set<string>());
  const presentRef = useRef(new Set<string>());

  const [round, setRound] = useState<{ n: number; at: number } | null>(null);
  const [myWord, setMyWord] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(ROUND_SECONDS);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [guessList, setGuessList] = useState<Guess[]>([]);
  const [live, setLive] = useState(false);
  const [people, setPeople] = useState(0);
  const [color, setColor] = useState(PALETTE[0] ?? "#3b82f6");
  const [brushSize, setBrushSize] = useState(9);
  const [eraser, setEraser] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [guessText, setGuessText] = useState("");

  /* ------------------------------ canvas ------------------------------ */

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

  const clearCanvas = useCallback(() => {
    strokesRef.current = [];
    currentRef.current = null;
    renderedRef.current.clear();
    redraw();
    setCanUndo(false);
  }, [redraw]);

  const resetGuesses = useCallback(() => {
    guessKeysRef.current.clear();
    guessesRef.current = [];
    setGuessList([]);
  }, []);

  const addGuess = useCallback((g: { n: number; text: string; by: string; name: string }) => {
    const key = `${g.n}:${g.by}:${g.text.toLowerCase()}`;
    if (guessKeysRef.current.has(key)) return;
    guessKeysRef.current.add(key);
    const entry: Guess = { ...g, key };
    guessesRef.current.push(entry);
    setGuessList((list) => [...list, entry]);
  }, []);

  /* ----------------------------- round flow ---------------------------- */

  /** End a round on the drawer's device: notify everyone, persist the score. */
  const completeRound = useCallback(
    (args: { n: number; word: string; winnerId: string; timeout: boolean }) => {
      if (completedRef.current.has(args.n)) return;
      completedRef.current.add(args.n);
      roundRef.current = null;
      setRound(null);
      setMyWord(null);
      clearWordStore(cardId);
      const guesserId = guesserIdRef.current;
      const guesserName = guesserNameRef.current;
      if (args.timeout) {
        setOutcome({ kind: "timeout", word: args.word });
        sendRef.current({ k: "over", n: args.n, word: args.word });
      } else {
        setOutcome({
          kind: "won",
          name: guesserName || "Someone",
          by: args.winnerId,
          word: args.word,
        });
        sendRef.current({
          k: "won",
          n: args.n,
          word: args.word,
          by: args.winnerId,
          name: guesserName,
        });
      }
      resultRef.current(
        dngResultText({
          cardId,
          round: args.n,
          drawerId,
          guesserId,
          guesserName,
          winnerId: args.winnerId,
          word: args.word,
        }),
      );
    },
    [cardId, drawerId],
  );

  /** The guesser gave up waiting for the drawer — no result is saved. */
  const finishAbandon = useCallback((n: number) => {
    if (completedRef.current.has(n)) return;
    completedRef.current.add(n);
    roundRef.current = null;
    setRound(null);
    setOutcome({ kind: "expired" });
    sendRef.current({ k: "abandon", n });
  }, []);

  const startRound = useCallback(() => {
    const n = lastRoundRef.current + 1;
    const word = pickWord(prevWordRef.current);
    const at = Date.now();
    lastRoundRef.current = n;
    prevWordRef.current = word;
    roundRef.current = { n, at, word };
    saveWord(cardId, { n, word, at });
    setRound({ n, at });
    setMyWord(word);
    setOutcome(null);
    setRemaining(ROUND_SECONDS);
    clearCanvas();
    resetGuesses();
    sendRef.current({ k: "round", n, at });
  }, [cardId, clearCanvas, resetGuesses]);

  // Drawer only: resume an active round after a refresh (same browser).
  useEffect(() => {
    if (myUserId !== drawerId) return;
    const stored = readWordStore()[cardId];
    if (!stored) return;
    lastRoundRef.current = Math.max(lastRoundRef.current, stored.n);
    // The round already has a persisted result — the word is stale.
    if (stored.n <= round0) {
      clearWordStore(cardId);
      return;
    }
    // The round expired while the drawer was away — let it fade, no result.
    if (Date.now() - stored.at > ROUND_SECONDS * 1000 + 5000) {
      clearWordStore(cardId);
      return;
    }
    prevWordRef.current = stored.word;
    roundRef.current = { n: stored.n, at: stored.at, word: stored.word };
    setRound({ n: stored.n, at: stored.at });
    setMyWord(stored.word);
  }, [cardId, drawerId, myUserId, round0]);

  // Ticker: countdown, drawer timeout win, guesser give-up.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const r = roundRef.current;
      if (!r) {
        setRemaining((prev) => (prev === ROUND_SECONDS ? prev : ROUND_SECONDS));
        return;
      }
      const left = ROUND_SECONDS - Math.floor((Date.now() - r.at) / 1000);
      setRemaining(left);
      if (left <= 0 && !completedRef.current.has(r.n)) {
        if (r.word !== null) {
          completeRound({ n: r.n, word: r.word, winnerId: drawerId, timeout: true });
        } else if (left <= -10) {
          finishAbandon(r.n);
        }
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [completeRound, finishAbandon, drawerId]);

  /* ------------------------------ channel ------------------------------ */

  useEffect(() => {
    const channel = supabase.channel(`dng:${spaceCode}:${cardId}`, {
      config: { broadcast: { self: false } },
    });
    const send = (msg: DngMsg) => {
      void channel.send({ type: "broadcast", event: "dng", payload: msg });
    };
    sendRef.current = send;

    const handleMsg = (payload: unknown) => {
      const msg = parseMsg(payload);
      if (!msg) return;
      if (msg.k === "round") {
        // Duplicates and stale rounds must never restart a live timer.
        if (roundRef.current && msg.n <= roundRef.current.n) return;
        if (completedRef.current.has(msg.n)) return;
        lastRoundRef.current = Math.max(lastRoundRef.current, msg.n);
        roundRef.current = { n: msg.n, at: msg.at, word: null };
        setRound({ n: msg.n, at: msg.at });
        setMyWord(null);
        setRemaining(ROUND_SECONDS);
        setOutcome(null);
        clearCanvas();
        resetGuesses();
      } else if (msg.k === "sync") {
        // A late joiner asked for the state — the drawer answers.
        if (myUserId !== drawerId) return;
        const r = roundRef.current;
        if (r && r.word !== null) {
          send({ k: "round", n: r.n, at: r.at });
          for (const g of guessesRef.current.slice(-20)) {
            send({ k: "g", n: g.n, text: g.text, by: g.by, name: g.name });
          }
        }
      } else if (msg.k === "g") {
        if (!roundRef.current || msg.n !== roundRef.current.n) return;
        addGuess(msg);
        if (myUserId === drawerId && roundRef.current.word) {
          if (msg.by) guesserIdRef.current = msg.by;
          if (msg.name) guesserNameRef.current = msg.name;
          if (normalizeGuess(msg.text) === normalizeGuess(roundRef.current.word)) {
            completeRound({
              n: msg.n,
              word: roundRef.current.word,
              winnerId: msg.by || guesserIdRef.current,
              timeout: false,
            });
          }
        }
      } else if (msg.k === "won") {
        if (completedRef.current.has(msg.n)) return;
        completedRef.current.add(msg.n);
        roundRef.current = null;
        setRound(null);
        setMyWord(null);
        setOutcome({ kind: "won", name: msg.name || "Someone", by: msg.by, word: msg.word });
      } else if (msg.k === "over") {
        if (completedRef.current.has(msg.n)) return;
        completedRef.current.add(msg.n);
        roundRef.current = null;
        setRound(null);
        setOutcome({ kind: "timeout", word: msg.word });
        clearWordStore(cardId);
      } else if (msg.k === "abandon") {
        if (completedRef.current.has(msg.n)) return;
        completedRef.current.add(msg.n);
        roundRef.current = null;
        setRound(null);
        setOutcome({ kind: "expired" });
        clearWordStore(cardId);
      } else if (msg.k === "s") {
        upsertStroke(msg.s);
      } else if (msg.k === "a") {
        appendPoints(msg.id, msg.pts);
      } else if (msg.k === "u") {
        removeStroke(msg.id);
      } else if (msg.k === "c") {
        clearCanvas();
      }
    };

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
      if (stroke.points.length === known && prev.points.length === known) return;
      if (stroke.points.length > known) {
        paintFrom(ctx, stroke, known);
        renderedRef.current.set(stroke.id, stroke.points.length);
      } else {
        redraw();
      }
    };

    const appendPoints = (id: string, raw: Point[]) => {
      const idx = strokesRef.current.findIndex((s) => s.id === id);
      if (idx < 0) return; // the full "s" copy will land it
      const stroke = strokesRef.current[idx];
      if (!stroke) return;
      const known = renderedRef.current.get(id) ?? 0;
      const points: Point[] = [];
      for (const p of raw.slice(0, MAX_POINTS_PER_MESSAGE)) {
        if (
          typeof p.x === "number" &&
          typeof p.y === "number" &&
          Number.isFinite(p.x) &&
          Number.isFinite(p.y)
        ) {
          points.push({ x: p.x, y: p.y });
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

    const syncMembers = () => {
      const presence = channel.presenceState<{ pid?: string; name?: string }>();
      const seen = new Set<string>();
      const names = new Map<string, string>();
      for (const entries of Object.values(presence)) {
        for (const entry of entries) {
          const pid = entry.pid;
          if (typeof pid === "string" && pid) {
            seen.add(pid);
            if (typeof entry.name === "string" && entry.name) names.set(pid, entry.name);
          }
        }
      }
      setPeople(seen.size);
      if (myUserId === drawerId) {
        // The drawer learns who the opponent is, even before their first guess.
        if (!guesserIdRef.current) {
          for (const pid of seen) {
            if (pid === myUserId) continue;
            guesserIdRef.current = pid;
            guesserNameRef.current = names.get(pid) ?? "Opponent";
            break;
          }
        }
        // A new player joined — hand them the canvas as it stands now.
        const newcomer = [...seen].some((pid) => pid !== myUserId && !presentRef.current.has(pid));
        if (newcomer && strokesRef.current.length) {
          for (const stroke of strokesRef.current) send({ k: "s", s: stroke });
        }
      }
      presentRef.current = new Set(seen);
    };

    let syncTimer = 0;
    channel
      .on("broadcast", { event: "dng" }, ({ payload }: { payload: unknown }) => {
        handleMsg(payload);
      })
      .on("presence", { event: "sync" }, syncMembers)
      .on("presence", { event: "join" }, syncMembers)
      .on("presence", { event: "leave" }, syncMembers)
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        if (status !== "SUBSCRIBED") return;
        void channel.track({ pid: myUserId, name: myName });
        // Ask the drawer what's going on — they reply with round + strokes.
        syncTimer = window.setTimeout(() => send({ k: "sync", by: myUserId }), 600);
      });

    return () => {
      window.clearTimeout(syncTimer);
      sendRef.current = () => {};
      void channel.untrack();
      void channel.unsubscribe();
    };
  }, [
    spaceCode,
    cardId,
    myUserId,
    drawerId,
    myName,
    addGuess,
    clearCanvas,
    resetGuesses,
    redraw,
    completeRound,
  ]);

  /* ------------------------------ drawing ------------------------------ */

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
    if (!IAmDrawer || !round || outcome) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!canvas || !ctx || !point) return;
    canvas.setPointerCapture(e.pointerId);
    const stroke: Stroke = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      color: eraser ? "#ffffff" : color,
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
    if (!IAmDrawer) return;
    const stroke = currentRef.current;
    const ctx = canvasRef.current?.getContext("2d");
    const point = toCanvasPoint(e);
    if (!stroke || !ctx || !point) return;
    const prev = stroke.points[stroke.points.length - 1];
    stroke.points.push(point);
    if (!prev) return;
    ctx.strokeStyle = stroke.erase ? "#ffffff" : stroke.color;
    ctx.lineWidth = stroke.size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    const sent = sentRef.current;
    const now = performance.now();
    if (sent.id === stroke.id && now - sent.at < SEND_EVERY_MS) return;
    const pts = stroke.points.slice(sent.count);
    if (pts.length) sendRef.current({ k: "a", id: stroke.id, pts });
    sentRef.current = { id: stroke.id, count: stroke.points.length, at: now };
  };

  const endStroke = () => {
    if (!IAmDrawer) return;
    const stroke = currentRef.current;
    if (!stroke) return;
    currentRef.current = null;
    strokesRef.current.push(stroke);
    renderedRef.current.set(stroke.id, stroke.points.length);
    sendRef.current({ k: "s", s: stroke }); // final copy heals throttled tails
    setCanUndo(true);
  };

  const undo = () => {
    const idx = strokesRef.current.length - 1;
    if (idx < 0) return;
    const removed = strokesRef.current.splice(idx, 1)[0];
    if (removed) {
      renderedRef.current.delete(removed.id);
      sendRef.current({ k: "u", id: removed.id });
    }
    redraw();
    setCanUndo(strokesRef.current.length > 0);
  };

  const clearAll = () => {
    strokesRef.current = [];
    currentRef.current = null;
    renderedRef.current.clear();
    sendRef.current({ k: "c" });
    redraw();
    setCanUndo(false);
  };

  const submitGuess = (event: FormEvent) => {
    event.preventDefault();
    const r = roundRef.current;
    const value = guessText.trim();
    if (!r || !value || IAmDrawer || outcome) return;
    setGuessText("");
    addGuess({ n: r.n, text: value, by: myUserId, name: myName });
    sendRef.current({ k: "g", n: r.n, text: value, by: myUserId, name: myName });
  };

  /* ------------------------------- render ------------------------------ */

  const canDraw = IAmDrawer && Boolean(round) && !outcome;
  const showControls = IAmDrawer && canDraw;
  const banner = IAmDrawer ? (
    myWord ? (
      <p className="text-sm">
        Your word: <span className="font-bold text-primary">{myWord}</span>
      </p>
    ) : (
      <p className="text-sm text-muted-foreground">
        {outcome ? "Round over — start the next one!" : "Start a round to draw."}
      </p>
    )
  ) : round ? (
    <p className="text-sm">
      <span className="font-semibold">{drawerName}</span> is drawing — type your guess!
    </p>
  ) : (
    <p className="text-sm text-muted-foreground">
      {outcome ? "Round over." : `Waiting for ${drawerName} to start a round…`}
    </p>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-2xl border border-border bg-card p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Palette className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Draw &amp; Guess</h3>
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
              {live ? (people > 1 ? `${people} playing` : "Live") : "Connecting…"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draw and guess"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mb-2 flex items-center justify-between gap-2">
          {banner}
          {round && (
            <span
              className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem] font-bold tabular-nums ${
                remaining <= 10
                  ? "border-red-500/50 text-red-500"
                  : "border-border text-muted-foreground"
              }`}
            >
              <Timer className="size-3.5" />
              {Math.max(0, remaining)}s
            </span>
          )}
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
            className={`aspect-square w-full touch-none rounded-xl border border-border bg-white ${
              canDraw ? "cursor-crosshair" : "cursor-default"
            }`}
          />

          {showControls && (
            <div className="flex flex-wrap items-center gap-1.5">
              {PALETTE.map((swatch) => (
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
              <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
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
          )}

          {guessList.length > 0 && (
            <div className="space-y-1 rounded-xl border border-border bg-secondary/50 p-2.5">
              <p className="text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
                Guesses
              </p>
              {guessList.map((g) => {
                const correct =
                  outcome?.kind === "won" &&
                  normalizeGuess(g.text) === normalizeGuess(outcome.word);
                return (
                  <p key={g.key} className="text-[0.6875rem]">
                    <span className="font-semibold">{g.name}:</span> {g.text}
                    {correct ? " ✅" : ""}
                  </p>
                );
              })}
            </div>
          )}
        </div>

        {outcome && (
          <p
            className={`mt-3 rounded-xl border px-3 py-2 text-[0.6875rem] font-semibold ${
              outcome.kind === "won"
                ? "border-green-500/40 bg-green-500/10 text-green-600 dark:text-green-400"
                : "border-border bg-secondary/60 text-muted-foreground"
            }`}
          >
            {outcome.kind === "won"
              ? `🎉 ${outcome.by === myUserId ? "You guessed it!" : `${outcome.name} guessed it!`} The word was “${outcome.word}”.`
              : outcome.kind === "timeout"
                ? `⏱ Time's up! The word was “${outcome.word}”.`
                : "⌛ Round expired — no result saved."}
          </p>
        )}

        {IAmDrawer ? (
          !round && (
            <div className="mt-3 flex justify-end border-t border-border pt-3">
              <button
                type="button"
                onClick={startRound}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-transform hover:scale-105"
              >
                {outcome ? "▶ Start next round" : "▶ Start round"}
              </button>
            </div>
          )
        ) : (
          <form onSubmit={submitGuess} className="mt-3 flex gap-2 border-t border-border pt-3">
            <input
              value={guessText}
              onChange={(event) => setGuessText(event.target.value)}
              aria-label="Your guess"
              placeholder={round ? "Type your guess…" : "Waiting for a round…"}
              maxLength={60}
              disabled={!round || Boolean(outcome)}
              className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary disabled:opacity-60"
            />
            <button
              type="submit"
              aria-label="Send guess"
              disabled={!round || Boolean(outcome) || !guessText.trim()}
              className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-transform hover:scale-105 disabled:opacity-40"
            >
              <Send className="size-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
