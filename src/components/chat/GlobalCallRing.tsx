import { useEffect, useRef, useState } from "react";
import { Phone, Video } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useChatState, type Space } from "@/lib/heymama";
import { isCallActive, setPendingCallAccept } from "@/lib/callAccept";
import { closeCallNotification, showCallNotification } from "@/lib/callNotify";
import { startRingtone } from "@/lib/ringtone";

type CallMode = "voice" | "video";

type CallSignal = {
  callId: string;
  from: string;
  to?: string | undefined;
  mode?: CallMode | undefined;
  offer?: RTCSessionDescriptionInit | undefined;
  answer?: RTCSessionDescriptionInit | undefined;
  candidate?: RTCIceCandidateInit | undefined;
};

type Ringing = { spaceId: string; spaceName: string; spaceCode: string; signal: CallSignal };

/**
 * App-wide incoming-call ring (WhatsApp behavior): listen on every room's
 * call channel from the app shell so a call rings on Home, other chats —
 * every screen except the chat that owns the call (that one rings itself).
 *
 * Answer arms the callId (callAccept.ts) and jumps to the space; the
 * in-chat InAppCall hears the caller's retransmitted offer, consumes the
 * arm and accepts with no second card. Decline / a give-up from the
 * caller (call-end) stops the ring here too.
 */
export function GlobalCallRing({
  userId,
  onAnswer,
}: {
  userId: string;
  /** Open the called space (and close mobile overlays) so its call UI mounts. */
  onAnswer: (spaceId: string) => void;
}) {
  const { spaces, activeSpaceId } = useChatState();
  const [incoming, setIncoming] = useState<Ringing | null>(null);

  // Read in the channel handler without re-subscribing on every space switch.
  const activeSpaceIdRef = useRef(activeSpaceId);
  activeSpaceIdRef.current = activeSpaceId;
  const incomingRef = useRef<Ringing | null>(null);
  const channelsRef = useRef(new Map<string, ReturnType<typeof supabase.channel>>());
  // CallIds already declined or timed out here — a late retransmit must
  // never start the ring again (bounded, oldest dropped first).
  const dismissedRef = useRef<Set<string>>(new Set());

  const dismiss = (callId: string) => {
    if (dismissedRef.current.size > 20) {
      const oldest = dismissedRef.current.values().next().value;
      if (oldest) dismissedRef.current.delete(oldest);
    }
    dismissedRef.current.add(callId);
    incomingRef.current = null;
    setIncoming(null);
  };

  // Join a room's call channel with the app-wide handlers. The channel may be
  // SHARED with the open chat's call UI (supabase reuses a channel object per
  // topic), so this must be idempotent: re-running never re-attaches handlers
  // to a channel object we already hold — otherwise the ring would fire twice
  // per invite after every spaces refresh.
  const joinRoomCallChannel = (space: Space) => {
    if (channelsRef.current.has(space.id)) return; // already joined (shared!)
    const channel = supabase.channel(`in-app-call:${space.code}`, {
      config: { broadcast: { self: false } },
    });
    channel
      .on("broadcast", { event: "call-offer" }, ({ payload }: { payload: CallSignal }) => {
        // Invites carry no SDP; SDP offers are targeted pair traffic (to:)
        // inside an ongoing call and must never ring this overlay.
        if (payload.offer || payload.from === userId) return;
        if (space.id === activeSpaceIdRef.current) return; // the open chat rings itself
        if (isCallActive()) return; // already calling / ringing elsewhere
        if (incomingRef.current) return; // one ring at a time
        if (dismissedRef.current.has(payload.callId)) return;
        const ring: Ringing = {
          spaceId: space.id,
          spaceName: space.name,
          spaceCode: space.code,
          signal: payload,
        };
        incomingRef.current = ring;
        setIncoming(ring);
      })
      .on("broadcast", { event: "call-end" }, ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (payload.to && payload.to !== userId) return;
        if (incomingRef.current?.signal.callId !== payload.callId) return;
        // Only the person who INVITED us ending the call stops our ring —
        // in a group call, another invitee's hang-up must keep it ringing.
        if (payload.from !== incomingRef.current?.signal.from) return;
        dismiss(payload.callId);
      })
      .subscribe((status) => {
        // The open chat's call UI unsubscribes this SHARED topic when you
        // leave that chat — without a rejoin, that room's app-wide ring was
        // dead until reload. The map is cleared/updated FIRST by every
        // intentional teardown (unmount, room removed), so only an outside
        // teardown like this revives. supabase removes the closed object
        // from its list before this callback runs, so we get a fresh join.
        if (status !== "CLOSED") return;
        if (channelsRef.current.get(space.id) !== channel) return;
        channelsRef.current.delete(space.id);
        joinRoomCallChannel(space);
      });
    channelsRef.current.set(space.id, channel);
  };

  // Join every room's call channel — DIFF style: only NEW rooms are joined,
  // only REMOVED rooms are left. The old teardown-everything-and-rejoin on
  // every spaces refresh raced supabase's async leave: the rejoin reused the
  // still-"leaving" channel object, its join never happened, and the call
  // channel died (calls and the app-wide ring failed from then on).
  useEffect(() => {
    if (!userId) return;
    const seen = new Set<string>();
    for (const space of spaces) {
      seen.add(space.id);
      joinRoomCallChannel(space);
    }
    for (const [spaceId, channel] of channelsRef.current) {
      if (seen.has(spaceId)) continue;
      channel.unsubscribe();
      channelsRef.current.delete(spaceId);
      if (incomingRef.current?.spaceId === spaceId) {
        incomingRef.current = null;
        setIncoming(null);
      }
    }
    // joinRoomCallChannel reads channelsRef and closes over userId only —
    // both are covered without re-running the join pass per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, spaces]);

  // Final teardown ONLY (unmount). Spaces/userId changes must never drop the
  // joined channels — see the diff effect above.
  useEffect(() => {
    return () => {
      for (const channel of channelsRef.current.values()) channel.unsubscribe();
      channelsRef.current = new Map();
      incomingRef.current = null;
      setIncoming(null);
    };
  }, []);

  // Ring while an unanswered call is showing, and stop ringing after 45s —
  // if the caller gave up without us ever hearing their call-end (tab
  // closed mid-ring), the phone must not ring forever.
  useEffect(() => {
    if (!incoming) return;
    const stop = startRingtone();
    const timeout = window.setTimeout(() => dismiss(incoming.signal.callId), 45_000);
    return () => {
      stop();
      window.clearTimeout(timeout);
    };
  }, [incoming]);

  // Tab hidden when the call comes in: surface the ring as a system
  // notification (same service worker as message push — tap focuses the app
  // into this chat). Switching back to the tab closes it; so does the ring
  // ending (answer, decline, caller gave up, 45s timeout).
  useEffect(() => {
    if (!incoming) return;
    const callId = incoming.signal.callId;
    const sync = () => {
      if (document.visibilityState === "visible") {
        void closeCallNotification(callId);
      } else {
        void showCallNotification({
          callId,
          mode: incoming.signal.mode ?? "video",
          spaceName: incoming.spaceName,
          spaceCode: incoming.spaceCode,
        });
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      void closeCallNotification(callId);
    };
  }, [incoming]);

  const decline = () => {
    if (!incoming) return;
    const { spaceId, signal } = incoming;
    dismiss(signal.callId);
    // Tell the room we're not joining: the caller gives up (and writes the
    // missed-call row) if nobody else answers, while any other invitee in a
    // group call keeps ringing — exactly like declining from inside the chat.
    void channelsRef.current.get(spaceId)?.send({
      type: "broadcast",
      event: "call-decline",
      payload: { callId: signal.callId, from: userId },
    });
  };

  const answer = () => {
    if (!incoming) return;
    const { spaceId, signal } = incoming;
    setPendingCallAccept(signal.callId);
    incomingRef.current = null;
    setIncoming(null);
    onAnswer(spaceId);
  };

  if (!incoming) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-6 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Incoming ${incoming.signal.mode ?? "video"} call`}
        className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-2xl"
      >
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary animate-pulse">
          {incoming.signal.mode === "voice" ? (
            <Phone className="size-7" aria-hidden="true" />
          ) : (
            <Video className="size-7" aria-hidden="true" />
          )}
        </div>
        <h2 className="mt-4 text-lg font-semibold text-foreground">
          Incoming {incoming.signal.mode ?? "video"} call
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{incoming.spaceName}</p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={decline}
            className="flex-1 rounded-xl bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground hover:opacity-90 transition-opacity"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={answer}
            className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
          >
            Answer
          </button>
        </div>
      </div>
    </div>
  );
}
