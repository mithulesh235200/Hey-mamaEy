import { useEffect, useRef, useState } from "react";
import { Flag, Loader2, MessageCircle, ShieldBan, SkipForward, X } from "lucide-react";
import { toast } from "sonner";
import { setActiveSpace, type Space } from "@/lib/heymama";
import {
  MEET_TOPICS,
  meetBlock,
  meetJoin,
  meetLeave,
  meetSkipForSession,
  meetSkipPair,
  type MeetTopicId,
} from "@/lib/meet";

/**
 * Meet someone — pick a topic, wait, get paired with the first stranger who
 * asked for the same one. Both sides opted in; the pairing opens a normal
 * private room (our encryption, disappearing messages, games — everything).
 * Skip / Block / Report sit on screen from the first second and never
 * rematch a pair: you meet each other at most once.
 */
export function MeetDialog({ onClose, userId }: { onClose: () => void; userId: string }) {
  const [topic, setTopic] = useState<MeetTopicId>("random");
  const [phase, setPhase] = useState<"idle" | "waiting" | "matched" | "error">("idle");
  const [waiting, setWaiting] = useState(0);
  const [partner, setPartner] = useState<string | null>(null);
  const [space, setSpace] = useState<Space | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  // The topic rides in a ref so switching it mid-wait doesn't restart the
  // poll timer; phaseRef lets unmount clean up after the LAST phase.
  const topicRef = useRef(topic);
  const phaseRef = useRef(phase);

  useEffect(() => {
    topicRef.current = topic;
  }, [topic]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Escape closes (same contract as the other dialogs).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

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
    let stopped = false;
    let inFlight = false;
    // Consecutive "can't reach the server" ticks — after ~50 s we stop
    // pretending and tell the user the truth.
    let offlineStreak = 0;
    const tick = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const result = await meetJoin(topicRef.current);
        if (stopped) return;
        if (result.status === "matched") {
          const hm = await import("@/lib/heymama");
          const adopted = await hm.adoptDirectSpace(result.space, userId, false);
          if (stopped) return;
          setSpace(adopted);
          setPartner(result.other);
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

  const topicInfo = MEET_TOPICS.find((t) => t.id === topic) ?? {
    id: topic,
    emoji: "🎲",
    label: "Random",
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
    setWaiting(0);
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
          {/* Topic stays visible while waiting so the search can be
              retargeted live (the next poll re-queues with it). */}
          {phase !== "matched" && (
            <div className="space-y-2">
              <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground">
                Topic
              </p>
              <div className="flex flex-wrap gap-1.5">
                {MEET_TOPICS.map((t) => {
                  const isActive = t.id === topic;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTopic(t.id)}
                      aria-pressed={isActive}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isActive
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary text-foreground hover:bg-secondary/70"
                      }`}
                    >
                      {t.emoji} {t.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {phase === "idle" && (
            <div className="space-y-3">
              <p className="text-[0.6875rem] leading-relaxed text-muted-foreground">
                No contacts yet? No problem. Pick what you feel like talking about — we'll pair you
                with the first person waiting for the same thing. It's a normal private chat after
                that: your encryption, your rules.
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
                Looking for someone who likes {topicInfo.label}…
              </div>
              <p className="text-center text-[0.6875rem] text-muted-foreground">
                {waiting > 1
                  ? `${waiting - 1} other${waiting - 1 === 1 ? "" : "s"} waiting right now — hang on!`
                  : `You're first in line for ${topicInfo.label}.`}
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
                <p className="mt-1 text-[0.6875rem] text-muted-foreground">You're with</p>
                <p className="mt-0.5 break-all font-mono text-sm font-semibold text-primary">
                  {partner}
                </p>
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
