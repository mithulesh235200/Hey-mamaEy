import { useCallback, useEffect, useRef, useState } from "react";
import { Clapperboard, Pause, Play, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MediaFallback } from "./SafeImg";

/**
 * Watch Together — a shared YouTube player for one chat.
 *
 * Both sides embed the SAME video and keep each other honest over a
 * Supabase broadcast channel (the way Draw Together syncs strokes):
 *
 *   { k: "s", t, p, at, by }   playback state — position `t` (seconds),
 *                              `p` playing, `at` the wall-clock it was
 *                              taken, so a receiver can extrapolate where
 *                              the leader is NOW instead of where it was.
 *   { k: "req", by }           "who's in control? send me the state" —
 *                              asked once on join, answered by the leader.
 *
 * There is no server-side authority: whoever last touched play/pause/seek
 * becomes the leader (their `by` id wins), publishes their state every 5s
 * as a heartbeat, and if the leader closes the player the next member
 * takes over from their own position. Followers only ever apply state —
 * they never broadcast unless the user acts locally.
 */

/** How far (seconds) a follower may drift before being snapped back. */
const DRIFT_TOLERANCE = 2;
/** The controller republishes this often, so a lost packet self-heals. */
const HEARTBEAT_MS = 5000;

type WatchState = { k: "s"; t: number; p: boolean; at: number; by: string };
type WatchMsg = WatchState | { k: "req"; by: string };

/** Validates anything arriving off the wire into a state message. */
function sanitizeState(payload: unknown): WatchState | null {
  if (typeof payload !== "object" || payload === null) return null;
  const v = payload as Record<string, unknown>;
  if (v["k"] !== "s") return null;
  const t = v["t"];
  const p = v["p"];
  const at = v["at"];
  const by = v["by"];
  if (typeof t !== "number" || !Number.isFinite(t) || t < 0) return null;
  if (typeof p !== "boolean") return null;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  if (typeof by !== "string" || by.length > 64) return null;
  return { k: "s", t, p, at, by };
}

function fmt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

/* ---------- Minimal YouTube IFrame API typings (no `any` here) ---------- */

interface YtPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  destroy(): void;
}

interface YtPlayerOptions {
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: Record<string, string | number | boolean>;
  events?: {
    onReady?: (event: { target: YtPlayer }) => void;
    onStateChange?: (event: { data: number; target: YtPlayer }) => void;
  };
}

declare global {
  interface Window {
    YT?: { Player: new (target: HTMLElement, options: YtPlayerOptions) => YtPlayer };
    onYouTubeIframeAPIReady?: (() => void) | undefined;
  }
}

/** The API script is fetched at most once per page, shared by every open. */
let ytApiPromise: Promise<void> | null = null;
function loadYouTubeApi(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (!ytApiPromise) {
    ytApiPromise = new Promise<void>((resolve) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve();
      };
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      // Fail soft — the modal shows its honest fallback instead of hanging.
      tag.onerror = () => resolve();
      document.head.appendChild(tag);
    });
  }
  return ytApiPromise;
}

function rid(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

interface WatchTogetherModalProps {
  videoId: string;
  spaceCode: string;
  onClose: () => void;
}

export function WatchTogetherModal({ videoId, spaceCode, onClose }: WatchTogetherModalProps) {
  /** React never renders children here — the player swaps in its iframe. */
  const wrapRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YtPlayer | null>(null);
  const pidRef = useRef("");
  if (!pidRef.current) pidRef.current = rid();
  /** Who currently owns playback (their state is the truth). */
  const leaderRef = useRef<string | null>(null);
  /** Latest known state — replayed when the player finishes loading. */
  const lastStateRef = useRef<WatchState | null>(null);
  /** The play state a remote command asked for, so its echo never re-broadcasts. */
  const expectedRef = useRef<boolean | null>(null);
  const playingRef = useRef(false);
  /** Latest channel send, assigned by the channel effect. */
  const sendRef = useRef<(msg: WatchMsg) => void>(() => {});

  const [live, setLive] = useState(false);
  const [people, setPeople] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  /** Publish my position as the new truth (and claim control). */
  const publish = useCallback((t: number, p: boolean) => {
    const state: WatchState = {
      k: "s",
      t: Math.max(0, t),
      p,
      at: Date.now(),
      by: pidRef.current,
    };
    leaderRef.current = state.by;
    lastStateRef.current = state;
    sendRef.current(state);
  }, []);

  /** Follow someone else's state: extrapolate, then snap if we drifted. */
  const applyState = useCallback((state: WatchState) => {
    lastStateRef.current = state;
    const player = playerRef.current;
    if (!player) return;
    const predicted = state.t + (state.p ? (Date.now() - state.at) / 1000 : 0);
    const target = Math.max(0, predicted);
    let current = 0;
    try {
      current = player.getCurrentTime() || 0;
    } catch {
      return; // player not ready yet — onReady replays lastStateRef
    }
    expectedRef.current = state.p;
    try {
      if (Math.abs(current - target) > DRIFT_TOLERANCE) player.seekTo(target, true);
      if (state.p) player.playVideo();
      else player.pauseVideo();
    } catch {
      /* player torn down mid-flight */
    }
    playingRef.current = state.p;
    setPlaying(state.p);
    setTime(target);
  }, []);

  // Player bootstrap: load the IFrame API once, then mount our video.
  useEffect(() => {
    let disposed = false;
    void loadYouTubeApi().then(() => {
      if (disposed) return;
      const host = wrapRef.current;
      if (!host) return;
      if (!window.YT?.Player) {
        setFailed(true);
        return;
      }
      // An imperative child React doesn't own — YT replaces it with the iframe.
      const mount = document.createElement("div");
      mount.className = "size-full";
      host.appendChild(mount);
      try {
        playerRef.current = new window.YT.Player(mount, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            enablejsapi: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              try {
                const d = playerRef.current?.getDuration() ?? 0;
                if (d > 0) setDuration(d);
              } catch {
                /* ignore */
              }
              // The channel may already hold a state — apply it now.
              const last = lastStateRef.current;
              if (last) applyState(last);
            },
            onStateChange: (event) => {
              const data = event.data;
              if (data === 0) {
                // Video ended — the controller publishes the final position.
                setPlaying(false);
                playingRef.current = false;
                if (leaderRef.current === pidRef.current) {
                  let end = 0;
                  try {
                    end = playerRef.current?.getDuration() || 0;
                  } catch {
                    end = 0;
                  }
                  publish(end, false);
                }
                return;
              }
              if (data !== 1 && data !== 2) return;
              const isPlaying = data === 1;
              setPlaying(isPlaying);
              playingRef.current = isPlaying;
              // Confirms a remote command — never echo it back.
              if (expectedRef.current === isPlaying) return;
              // The user clicked the YouTube UI itself — take control.
              expectedRef.current = null;
              let at = 0;
              try {
                at = playerRef.current?.getCurrentTime() || 0;
              } catch {
                at = 0;
              }
              publish(at, isPlaying);
            },
          },
        });
      } catch {
        setFailed(true);
      }
    });
    return () => {
      disposed = true;
      try {
        playerRef.current?.destroy();
      } catch {
        /* already gone */
      }
      playerRef.current = null;
    };
  }, [videoId, applyState, publish]);

  // Channel: state sync, leader heartbeat, presence, join request.
  useEffect(() => {
    const channel = supabase.channel(`watch:${spaceCode}:${videoId}`, {
      config: { broadcast: { self: false } },
    });
    const send = (msg: WatchMsg) => {
      void channel.send({ type: "broadcast", event: "watch", payload: msg });
    };
    sendRef.current = send;

    const handleMsg = (payload: unknown) => {
      if (typeof payload !== "object" || payload === null) return;
      const msg = payload as Record<string, unknown>;
      const kind = msg["k"];
      if (kind === "s") {
        const state = sanitizeState(payload);
        if (state && state.by !== pidRef.current) {
          leaderRef.current = state.by;
          applyState(state);
        }
      } else if (kind === "req") {
        // Only the controller answers, so one reply — not a stampede.
        if (leaderRef.current === pidRef.current) {
          const last = lastStateRef.current;
          if (last) send(last);
        }
      }
    };

    const syncMembers = () => {
      const presence = channel.presenceState<{ pid?: string }>();
      const seen = new Set<string>();
      for (const entries of Object.values(presence)) {
        for (const entry of entries) {
          const pid = entry.pid;
          if (typeof pid === "string" && pid) seen.add(pid);
        }
      }
      setPeople(seen.size);
      const leader = leaderRef.current;
      if (leader && !seen.has(leader) && seen.has(pidRef.current)) {
        // The controller closed the player — I take over from where I am.
        leaderRef.current = pidRef.current;
        const player = playerRef.current;
        if (player) {
          try {
            publish(player.getCurrentTime() || 0, playingRef.current);
          } catch {
            /* player not ready */
          }
        }
      }
    };

    let reqTimer = 0;
    let heartbeat = 0;
    channel
      .on("broadcast", { event: "watch" }, ({ payload }: { payload: unknown }) => {
        handleMsg(payload);
      })
      .on("presence", { event: "sync" }, syncMembers)
      .on("presence", { event: "join" }, syncMembers)
      .on("presence", { event: "leave" }, syncMembers)
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED");
        if (status !== "SUBSCRIBED") return;
        void channel.track({ pid: pidRef.current });
        // Ask whoever is in control to send me the current position.
        reqTimer = window.setTimeout(() => send({ k: "req", by: pidRef.current }), 600);
        // The controller republishes often, so lost packets self-heal.
        heartbeat = window.setInterval(() => {
          if (leaderRef.current !== pidRef.current) return;
          const player = playerRef.current;
          if (!player) return;
          try {
            publish(player.getCurrentTime() || 0, playingRef.current);
          } catch {
            /* player not ready */
          }
        }, HEARTBEAT_MS);
      });

    return () => {
      window.clearTimeout(reqTimer);
      window.clearInterval(heartbeat);
      sendRef.current = () => {};
      void channel.untrack();
      void channel.unsubscribe();
    };
  }, [spaceCode, videoId, applyState, publish]);

  // Local clock for the progress bar (the wire only syncs on events).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const t = player.getCurrentTime();
        if (Number.isFinite(t)) setTime(t);
        const d = player.getDuration();
        if (Number.isFinite(d) && d > 0) setDuration(d);
      } catch {
        /* player not ready */
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    const next = !playingRef.current;
    expectedRef.current = next;
    try {
      if (next) player.playVideo();
      else player.pauseVideo();
    } catch {
      /* player not ready */
    }
    let at = 0;
    try {
      at = player.getCurrentTime() || 0;
    } catch {
      at = 0;
    }
    publish(at, next);
  };

  const seekTo = (seconds: number) => {
    const player = playerRef.current;
    if (!player || !Number.isFinite(seconds)) return;
    expectedRef.current = playingRef.current;
    try {
      player.seekTo(seconds, true);
    } catch {
      /* player not ready */
    }
    setTime(seconds);
    publish(seconds, playingRef.current);
  };

  const percent = duration > 0 ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Clapperboard className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Watch together</h3>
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
              {live ? (people > 1 ? `${people} watching` : "Live") : "Connecting…"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shared player"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-black">
          {failed ? (
            <MediaFallback
              label="Video"
              hint="The YouTube player couldn't load — check your connection."
              className="h-full w-full"
            />
          ) : (
            <div ref={wrapRef} className="size-full" />
          )}
        </div>

        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause for everyone" : "Play for everyone"}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-105"
          >
            {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
          <span className="shrink-0 font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
            {fmt(time)} / {fmt(duration)}
          </span>
          <button
            type="button"
            aria-label="Seek in video"
            onClick={(event) => {
              if (duration <= 0) return;
              const rect = event.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
              seekTo(ratio * duration);
            }}
            className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-border"
          >
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-primary"
              style={{ width: `${percent}%` }}
            />
          </button>
        </div>

        <p className="mt-3 border-t border-border pt-3 text-[0.625rem] text-muted-foreground">
          Both screens stay in sync — press play, pause or seek to take control. If your browser
          blocks the first play, tap play once on your side.
        </p>
      </div>
    </div>
  );
}
