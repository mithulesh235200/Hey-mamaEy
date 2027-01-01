import { useEffect, useRef, useState } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { Flag, Loader2, MessageCircle, ShieldBan, SkipForward, X } from "lucide-react";
import { toast } from "sonner";
import { sendMessage, setActiveSpace, type Space } from "@/lib/heymama";
import { supabase } from "@/integrations/supabase/client";
import {
  MEET_LANGS,
  MEET_TOPICS,
  interestLabel,
  matchBadge,
  meetBlock,
  meetJoin,
  meetLeave,
  meetPoolCounts,
  meetSkipForSession,
  meetSkipPair,
  pickIcebreakers,
  recordMeetWait,
  sharedInterests,
  splitInterests,
  typicalWaitMs,
  type MeetLangId,
  type MeetTopicId,
} from "@/lib/meet";

/** Rotating waiting-room copy — reassurance beats a bare spinner. */
const WAIT_TIPS = [
  "Pick a couple of interests — shared tags match faster and give you more to talk about.",
  "Both of you chose to be here — being first to say hi makes the chat.",
  "Skip, block and report are one tap away, anytime.",
  "Niche topics are quieter — switch to Anything if the wait drags.",
  "Your matches land in the chat list like any other chat.",
];

const MAX_INTERESTS = 4;

/**
 * Meet someone — pick up to four interests + a language, wait, get paired
 * with the first stranger who shares at least one of them (ranked by how
 * much you share; "Anything" matches anyone). Both sides opted in; the
 * pairing opens a normal private room (our encryption, disappearing
 * messages, games — everything). The match card shows WHY you matched and
 * hands you three one-tap openers; Skip / Block / Report sit on screen from
 * the first second and never rematch a pair: you meet each other at most
 * once.
 */
export function MeetDialog({ onClose, userId }: { onClose: () => void; userId: string }) {
  const [selected, setSelected] = useState<MeetTopicId[]>(["random"]);
  const [lang, setLang] = useState<MeetLangId>("");
  const [phase, setPhase] = useState<"idle" | "waiting" | "matched" | "error">("idle");
  const [waiting, setWaiting] = useState(0);
  const [partner, setPartner] = useState<string | null>(null);
  // Both interest lists at match time — the "you both like" badge source.
  const [mine, setMine] = useState("random");
  const [theirs, setTheirs] = useState("");
  const [space, setSpace] = useState<Space | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [poolCounts, setPoolCounts] = useState<Record<string, number>>({});
  const [tipIndex, setTipIndex] = useState(0);
  // Match-card liveness: are they already in the chat, and has it been
  // quiet long enough to nudge / give up.
  const [theyreHere, setTheyreHere] = useState(false);
  const [nudge, setNudge] = useState(false);
  const [giveUp, setGiveUp] = useState(false);
  const [sendingPrompt, setSendingPrompt] = useState(false);

  // Selections ride in refs so changing them mid-wait doesn't restart the
  // poll timer (the next tick re-queues with the new criteria); phaseRef
  // lets unmount clean up after the LAST phase.
  const interestsRef = useRef("random");
  const langRef = useRef<MeetLangId>("");
  const phaseRef = useRef(phase);
  const searchStartRef = useRef(0);
  const matchedAtRef = useRef(0);

  useEffect(() => {
    interestsRef.current = selected.join(",");
  }, [selected]);
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Escape closes (same contract as the other dialogs) — layered, so a
  // confirm opened from here unwinds first.
  useEscapeClose(onClose);

  // Closing mid-search must take me OFF the waiting list — nobody should
  // match with a tab that is gone. (Idempotent: a match already deleted it.)
  useEffect(
    () => () => {
      if (phaseRef.current === "waiting") void meetLeave();
    },
    [],
  );

  // The search: one poll every 2.5 s until something happens. A match pulls
  // the room into the chat list WITHOUT yanking the UI in — "Open chat"
  // does that (never enter a chat the user didn't tap).
  useEffect(() => {
    if (phase !== "waiting") return;
    searchStartRef.current = Date.now();
    setElapsed(0);
    let stopped = false;
    let inFlight = false;
    // Consecutive "can't reach the server" ticks — after ~50 s we stop
    // pretending and tell the user the truth.
    let offlineStreak = 0;
    const tick = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const result = await meetJoin(interestsRef.current, langRef.current);
        if (stopped) return;
        if (result.status === "matched") {
          const hm = await import("@/lib/heymama");
          const adopted = await hm.adoptDirectSpace(result.space, userId, false);
          if (stopped) return;
          setSpace(adopted);
          setPartner(result.other);
          setMine(result.mine);
          setTheirs(result.theirs);
          matchedAtRef.current = Date.now();
          // How long a match actually took — feeds the honest ETA next time.
          recordMeetWait(matchedAtRef.current - searchStartRef.current);
          setTheyreHere(false);
          setNudge(false);
          setGiveUp(false);
          setPhase("matched");
          toast.success("Matched! 🎉", { description: "Say hi — or skip to the next person." });
        } else if (result.status === "waiting") {
          offlineStreak = 0;
          setWaiting(result.waiting);
        } else if (result.status === "busy") {
          /* rate-limited tick — the next one, 2.5 s out, will land */
        } else if (result.status === "offline") {
          // Network down or backend struggling (retry + circuit breaker
          // already absorbed the blips). Keep waiting — briefly.
          offlineStreak += 1;
          if (offlineStreak >= 20) {
            setErrorMsg("Can't reach the server — check your connection and try again.");
            setPhase("error");
          }
        } else {
          setErrorMsg(
            result.message.includes("RATE_LIMITED")
              ? "Slow down a little — try again in a minute."
              : result.message,
          );
          setPhase("error");
        }
      } finally {
        inFlight = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 2500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [phase, userId]);

  // Elapsed-seconds counter for the waiting screen (reads the same start
  // stamp the search effect set, so retargeting topics never resets it).
  useEffect(() => {
    if (phase !== "waiting") return;
    const timer = window.setInterval(() => {
      setElapsed(Math.max(0, Math.round((Date.now() - searchStartRef.current) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Rotate the waiting-room tip so the screen always shows something new.
  useEffect(() => {
    if (phase !== "waiting") return;
    const timer = window.setInterval(() => setTipIndex((i) => (i + 1) % WAIT_TIPS.length), 6000);
    return () => window.clearInterval(timer);
  }, [phase]);

  // How many people are waiting per interest — shown as chips so a dead
  // topic is visible BEFORE you queue. Cosmetic: one aggregate call on
  // open, refreshed every 10 s; failures just show no counts.
  useEffect(() => {
    let stopped = false;
    const load = async () => {
      const counts = await meetPoolCounts();
      if (!stopped) setPoolCounts(counts);
    };
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, []);

  // Liveness on the match card: subscribe to the room's presence (the
  // partner's ChatPanel tracks there the moment they open it) so "they're
  // already in the chat" can show up before the first message.
  useEffect(() => {
    if (phase !== "matched" || !space?.code || !partner) return;
    const channel = supabase.channel(`presence:${space.code}`, {
      config: { broadcast: { self: false } },
    });
    const check = () => {
      const state = channel.presenceState<{ userId?: string }>();
      const found = Object.values(state).some((entries) =>
        entries.some((entry) => entry.userId === partner),
      );
      setTheyreHere(found);
    };
    channel
      .on("presence", { event: "sync" }, check)
      .on("presence", { event: "join" }, check)
      .on("presence", { event: "leave" }, check);
    void channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [phase, space?.code, partner]);

  // Quiet-match nudges: 2 min with no hello → point at the openers; 5 min
  // → offer to move on (the dialog is the only place that can re-queue).
  useEffect(() => {
    if (phase !== "matched") return;
    const timer = window.setInterval(() => {
      const seconds = (Date.now() - matchedAtRef.current) / 1000;
      if (seconds >= 120) setNudge(true);
      if (seconds >= 300) setGiveUp(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [phase]);

  const toggleTopic = (id: MeetTopicId) => {
    setSelected((prev) => {
      // The wildcard is exclusive: picking it clears the rest, and dropping
      // the last real interest falls back to it (never an empty selection).
      if (id === "random") return ["random"];
      const real = prev.filter((t) => t !== "random");
      if (real.includes(id)) {
        const next = real.filter((t) => t !== id);
        return next.length === 0 ? ["random"] : next;
      }
      if (real.length >= MAX_INTERESTS) return prev;
      return [...real, id];
    });
  };

  const startSearch = () => {
    setErrorMsg("");
    setWaiting(0);
    setPhase("waiting");
  };

  const cancelSearch = () => {
    setPhase("idle");
    void meetLeave();
  };

  const openChat = () => {
    if (space) setActiveSpace(space.id);
    onClose();
  };

  // Skip / Block / Report: drop the sticky pairing on BOTH sides (awaited,
  // so the very next poll can never hand the same person back), then wait
  // again with them avoided — blocklist for block/report, session only for
  // skip.
  const passOn = async (mode: "skip" | "block" | "report") => {
    if (partner) {
      meetSkipForSession(partner);
      if (mode !== "skip") meetBlock(partner);
      await meetSkipPair(partner);
    }
    setSpace(null);
    setPartner(null);
    setMine("random");
    setTheirs("");
    setWaiting(0);
    setTheyreHere(false);
    setNudge(false);
    setGiveUp(false);
    setPhase("waiting");
    if (mode === "report") {
      toast.success("Reported and blocked", {
        description: "Thanks — you won't be matched with them again.",
      });
    } else if (mode === "block") {
      toast.success("Blocked", { description: "You'll never be matched with them again." });
    } else {
      toast.success("Skipped", { description: "Looking for someone else…" });
    }
  };

  // One-tap opener: send the prompt as my first message, then walk into the
  // chat. A failed send keeps me here so the tap can simply be retried.
  const sendIcebreaker = async (prompt: string) => {
    if (!space || sendingPrompt) return;
    setSendingPrompt(true);
    try {
      const ok = await sendMessage({ spaceId: space.id, kind: "text", text: prompt });
      if (!ok) {
        toast.error("Couldn't send that — try again.");
        return;
      }
      openChat();
    } catch {
      toast.error("Couldn't send that — try again.");
    } finally {
      setSendingPrompt(false);
    }
  };

  // Shared tags first so the openers lean on what you BOTH picked.
  const openerSource = [
    ...new Set([
      ...sharedInterests(mine, theirs).filter((tag) => tag !== "random"),
      ...splitInterests(mine),
    ]),
  ];
  const openers = pickIcebreakers(openerSource);

  const lookingFor =
    selected.length === 1 && selected[0] === "random"
      ? "anyone"
      : `someone into ${selected.map(interestLabel).join(" + ")}`;
  const typical = typicalWaitMs();

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Meet someone"
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <span aria-hidden="true">🤝</span> Meet someone
          </h2>
          <button type="button" onClick={onClose} aria-label="Close meet someone">
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>

        <div className="thin-scroll space-y-4 overflow-y-auto p-4">
          {/* Selections stay visible while waiting so the search can be
              retargeted live (the next poll re-queues with them). */}
          {phase !== "matched" && (
            <div className="space-y-3">
              <div className="space-y-2">
                <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  Interests · pick up to {MAX_INTERESTS}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MEET_TOPICS.map((t) => {
                    const isActive = selected.includes(t.id);
                    const count = poolCounts[t.id] ?? 0;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => toggleTopic(t.id)}
                        aria-pressed={isActive}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-foreground hover:bg-secondary/70"
                        }`}
                      >
                        {t.emoji} {t.label}
                        {count > 0 && (
                          <span
                            className={`ml-1 ${isActive ? "opacity-80" : "text-muted-foreground"}`}
                          >
                            · {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[0.625rem] text-muted-foreground">
                  {Object.keys(poolCounts).length > 0
                    ? "Live: how many are waiting on each right now."
                    : "We match on shared interests — Anything includes everyone."}
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  Language
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MEET_LANGS.map((l) => {
                    const isActive = l.id === lang;
                    return (
                      <button
                        key={l.id || "any"}
                        type="button"
                        onClick={() => setLang(l.id)}
                        aria-pressed={isActive}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isActive
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary text-foreground hover:bg-secondary/70"
                        }`}
                      >
                        {l.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {phase === "idle" && (
            <div className="space-y-3">
              <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
                No contacts yet? No problem. Pick what you're into — we'll pair you with someone who
                shares it, in a language you both chose. It's a normal private chat after that: your
                encryption, your rules.
              </p>
              <button
                type="button"
                onClick={startSearch}
                className="btn-press flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <MessageCircle className="size-4" /> Find someone
              </button>
              <p className="text-center text-[0.625rem] text-muted-foreground">
                You both chose to be here — skip, block or report anytime.
              </p>
            </div>
          )}

          {phase === "waiting" && (
            <div className="space-y-3">
              <div className="flex items-center justify-center gap-2 py-2 text-sm font-medium">
                <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                Looking for {lookingFor}…
              </div>
              <p className="text-center text-[0.6875rem] text-muted-foreground">
                {elapsed}s searched
                {typical !== null && ` · typically ~${Math.round(typical / 1000)}s for you`}
                {" — "}
                {waiting > 1
                  ? `${waiting - 1} other${waiting - 1 === 1 ? "" : "s"} could match you right now`
                  : "you're first in line"}
              </p>
              <p
                key={tipIndex}
                className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-center text-[0.6875rem] text-muted-foreground animate-in fade-in duration-500"
              >
                💡 {WAIT_TIPS[tipIndex]}
              </p>
              <button
                type="button"
                onClick={cancelSearch}
                className="btn-press w-full rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary"
              >
                Cancel
              </button>
            </div>
          )}

          {phase === "matched" && partner && (
            <div className="space-y-3">
              <div className="rounded-xl border border-border bg-muted/30 p-3 text-center">
                <p className="text-lg font-bold">🎉 Matched!</p>
                {/* The why-you-matched line is the hero; the raw identity
                    stays underneath for block/report context. */}
                <p className="mt-1.5 text-sm font-semibold text-primary">
                  {matchBadge(mine, theirs)}
                </p>
                <p className="mt-1.5 text-[0.625rem] text-muted-foreground">You're with</p>
                <p className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                  {partner}
                </p>
                {theyreHere && (
                  <p className="mt-2 text-[0.6875rem] font-medium text-emerald-500">
                    ● They're already in the chat
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                  One-tap openers
                </p>
                {openers.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sendingPrompt}
                    onClick={() => void sendIcebreaker(prompt)}
                    className="btn-press w-full rounded-xl border border-border bg-card px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-secondary disabled:opacity-50"
                  >
                    👋 {prompt}
                  </button>
                ))}
                {nudge && (
                  <p className="pt-0.5 text-center text-[0.625rem] text-muted-foreground animate-in fade-in duration-500">
                    Still nothing? A quick tap above usually gets things going.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={openChat}
                className="btn-press flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <MessageCircle className="size-4" /> Open chat
              </button>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => void passOn("skip")}
                  className="btn-press flex items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-2 text-xs font-semibold text-foreground hover:bg-secondary"
                >
                  <SkipForward className="size-3.5" /> Skip
                </button>
                <button
                  type="button"
                  onClick={() => void passOn("block")}
                  className="btn-press flex items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-2 text-xs font-semibold text-foreground hover:bg-secondary"
                >
                  <ShieldBan className="size-3.5" /> Block
                </button>
                <button
                  type="button"
                  onClick={() => void passOn("report")}
                  className="btn-press flex items-center justify-center gap-1 rounded-xl border border-border bg-card px-2 py-2 text-xs font-semibold text-destructive hover:bg-secondary"
                >
                  <Flag className="size-3.5" /> Report
                </button>
              </div>
              {giveUp && (
                <button
                  type="button"
                  onClick={() => void passOn("skip")}
                  className="btn-press w-full rounded-xl border border-dashed border-border px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary"
                >
                  Quiet in here? Find someone else
                </button>
              )}
              <p className="text-center text-[0.625rem] text-muted-foreground">
                The chat is already in your list — skip just moves you on.
              </p>
            </div>
          )}

          {phase === "error" && (
            <div className="space-y-3">
              <p className="text-[0.6875rem] text-muted-foreground">{errorMsg}</p>
              <button
                type="button"
                onClick={startSearch}
                className="btn-press w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
