import { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume1,
  Volume2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isCallActive, setCallActive, takePendingCallAccept } from "@/lib/callAccept";
import { closeCallNotification, showCallNotification } from "@/lib/callNotify";
import { startRingtone } from "@/lib/ringtone";

type CallMode = "voice" | "video";

function getMediaPermissionMessage(error: unknown, mode: CallMode) {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "Calls require a secure HTTPS connection. Open this app using its HTTPS address and try again.";
  }

  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return `Allow microphone${mode === "video" ? " and camera" : ""} access in your browser or device settings, then try again.`;
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") {
    return mode === "video"
      ? "No usable camera or microphone was found on this device."
      : "No usable microphone was found on this device.";
  }
  if (name === "NotReadableError" || name === "AbortError") {
    return "The microphone or camera is busy in another app. Close that app and try again.";
  }
  return "Could not access the microphone or camera. Check device permissions and try again.";
}
type CallSignal = {
  callId: string;
  from: string;
  to?: string | undefined;
  mode?: CallMode | undefined;
  offer?: RTCSessionDescriptionInit | undefined;
  answer?: RTCSessionDescriptionInit | undefined;
  candidate?: RTCIceCandidateInit | undefined;
};

// TURN is required when carrier-grade NAT or firewalls prevent a direct peer connection.
const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    // Standard STUN Servers
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" },
    { urls: "stun:stun.services.mozilla.com" },
    { urls: "stun:global.stun.twilio.com:3478" },
    { urls: "stun:stun.cloudflare.com:3478" },
    // Open Relay's documented public credentials and TCP/TLS fallbacks.
    {
      urls: [
        "turn:openrelay.metered.ca:80",
        "turn:openrelay.metered.ca:443",
        "turn:openrelay.metered.ca:443?transport=tcp",
        "turn:openrelay.metered.ca:3478",
        "turn:openrelay.metered.ca:3478?transport=tcp",
        "turns:openrelay.metered.ca:443?transport=tcp",
      ],
      username: "openrelayproject",
      credential: "openrelayproject",
    },
  ],
  iceTransportPolicy: "all",
  bundlePolicy: "max-bundle",
  rtcpMuxPolicy: "require",
  iceCandidatePoolSize: 10,
};

// WhatsApp-style reconnect: a network wobble never kills the call. While
// the connection is down we flag "Reconnecting…", have the original caller
// re-offer with an ICE restart every few seconds (the callee just answers
// it), and only give up after this long without the link coming back.
const RECONNECT_RETRY_MS = 4_000;
const RECONNECT_GRACE_MS = 60_000;

export function InAppCall({
  spaceCode,
  spaceName,
  userId,
  requestedMode,
  onClose,
  onCallEnded,
}: {
  spaceCode: string;
  /** Room name for the background-tab call notification body. */
  spaceName: string;
  userId: string;
  requestedMode: CallMode | null;
  onClose: () => void;
  /** Caller side only, once per call: parent drops a call row in the chat. */
  onCallEnded?: (info: { mode: CallMode; seconds: number }) => void;
}) {
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const channelSubscribedRef = useRef(false);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const iceCandidatesQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const earlyIceCandidatesRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const callIdRef = useRef<string | null>(null);
  const peerUserIdRef = useRef<string | null>(null);
  const pendingOfferRef = useRef<CallSignal | null>(null);
  const offerRetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Guards a single in-flight ICE-restart offer while reconnecting.
  const reofferingRef = useRef(false);
  const connectionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Answer re-send timers (acceptCall) — tracked so clearTimers() releases them.
  const resendTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  // Bumped whenever the signaling channel is torn down (unmount, or a space/
  // user switch) so in-flight setup can detect it and release the camera.
  const callSessionRef = useRef(0);
  const unmountedRef = useRef(false);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);

  const [active, setActive] = useState(false);
  const [mode, setMode] = useState<CallMode>("video");
  const [incoming, setIncoming] = useState<CallSignal | null>(null);
  const [connected, setConnected] = useState(false);
  // True while the peer connection dropped and we are waiting for it to
  // come back — the UI shows "Reconnecting…" instead of a dead "Connected".
  const [reconnecting, setReconnecting] = useState(false);
  // Which camera faces the user ("user" = front, "environment" = back).
  const [facing, setFacing] = useState<"user" | "environment">("user");
  // Speaker (loud) vs earpiece routing — only offered when the device
  // actually exposes an earpiece output (phones); hidden on desktops.
  const [speakerOn, setSpeakerOn] = useState(true);
  const [hasEarpiece, setHasEarpiece] = useState(false);
  const earpieceSinkRef = useRef<string | null>(null);
  const defaultSinkRef = useRef<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState("");
  // Armed by the app-wide ring overlay's Answer tap (callAccept.ts): accept
  // this callId silently when the retransmitted offer arrives here — the
  // user already answered once, no second Decline/Answer card.
  const [autoAccept, setAutoAccept] = useState<string | null>(null);

  const activeRef = useRef(false);
  const incomingRef = useRef<CallSignal | null>(null);
  // Call log: only the side that placed the call reports it, at most once
  // per callId (local hang-up and remote hang-up both reach reportCallEnd).
  const isCallerRef = useRef(false);
  const reportedCallIdRef = useRef<string | null>(null);
  // The signaling-channel effect only re-runs on space/user change, so its
  // closures would freeze mode/connected/duration — reportCallEnd reads this
  // ref instead, synced on every render.
  const latestCallStateRef = useRef({ mode: "video" as CallMode, connected: false, duration: 0 });

  const clearTimers = () => {
    if (offerRetryTimerRef.current) {
      clearInterval(offerRetryTimerRef.current);
      offerRetryTimerRef.current = null;
    }
    if (reconnectTimerRef.current) {
      clearInterval(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    reofferingRef.current = false;
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }
    for (const timer of resendTimersRef.current) clearTimeout(timer);
    resendTimersRef.current = [];
  };

  const send = async (event: string, payload: CallSignal) => {
    if (!channelRef.current || !channelSubscribedRef.current) return false;
    try {
      return (await channelRef.current.send({ type: "broadcast", event, payload })) === "ok";
    } catch {
      return false;
    }
  };

  const closePeer = () => {
    clearTimers();
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    peerRef.current?.close();
    peerRef.current = null;

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    iceCandidatesQueueRef.current = [];
    earlyIceCandidatesRef.current.clear();

    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    activeRef.current = false;
    incomingRef.current = null;
    setConnected(false);
    setReconnecting(false);
    setActive(false);
    setSharingScreen(false);
    setMuted(false);
    setCameraOff(false);
    setIncoming(null);
    callIdRef.current = null;
    peerUserIdRef.current = null;
    pendingOfferRef.current = null;
  };

  const processQueuedCandidates = async () => {
    const peer = peerRef.current;
    if (!peer || !peer.remoteDescription) return;
    const queue = [...iceCandidatesQueueRef.current];
    iceCandidatesQueueRef.current = [];
    for (const candidate of queue) {
      try {
        if (candidate && candidate.candidate) {
          await peer.addIceCandidate(candidate);
        }
      } catch {
        /* ignore invalid candidate */
      }
    }
  };

  const attachRemoteStream = (stream: MediaStream) => {
    remoteStreamRef.current = stream;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.play().catch(() => {});
    }
  };

  const getUserMediaWithFallback = async (requestedCallMode: CallMode) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(getMediaPermissionMessage(null, requestedCallMode));
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video:
          requestedCallMode === "video"
            ? {
                width: { ideal: 1280, max: 1920 },
                height: { ideal: 720, max: 1080 },
                facingMode: "user",
              }
            : false,
      });
    } catch (err) {
      if (requestedCallMode === "video") {
        // Fall back to voice if video permissions fail
        try {
          return await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false,
          });
        } catch (fallbackErr) {
          throw new Error(getMediaPermissionMessage(fallbackErr, requestedCallMode));
        }
      }
      throw new Error(getMediaPermissionMessage(err, requestedCallMode));
    }
  };

  const createPeer = async (
    callId: string,
    callMode: CallMode,
    remoteUserId?: string,
    isStale?: () => boolean,
  ) => {
    const stream = await getUserMediaWithFallback(callMode);
    // The call was torn down while the camera/mic permission prompt was open:
    // release the tracks immediately so the indicator never stays on after
    // the user leaves the space or closes the call UI.
    if (isStale?.()) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("Call cancelled.");
    }
    const peer = new RTCPeerConnection(ICE_SERVERS);
    stream.getTracks().forEach((track) => peer.addTrack(track, stream));

    peer.ontrack = (event) => {
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      attachRemoteStream(remoteStream);
    };

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        void send("call-ice", {
          callId,
          from: userId,
          to: remoteUserId ?? peerUserIdRef.current ?? undefined,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    const stopReconnect = () => {
      if (reconnectTimerRef.current) {
        clearInterval(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      reofferingRef.current = false;
    };

    peer.onconnectionstatechange = () => {
      const state = peer.connectionState;
      if (state === "connected") {
        setConnected(true);
        setReconnecting(false);
        stopReconnect();
        if (connectionTimeoutRef.current) {
          clearTimeout(connectionTimeoutRef.current);
          connectionTimeoutRef.current = null;
        }
      } else if (state === "disconnected" || state === "failed") {
        // Never kill the call on a wobble: flag Reconnecting, keep poking
        // the link, and only give up after RECONNECT_GRACE_MS. The original
        // caller drives recovery by re-offering with an ICE restart (the
        // callee's call-offer handler renegotiates); both sides also run
        // their own grace timer, so a dead peer ends the call eventually.
        setReconnecting(true);
        if (reconnectTimerRef.current) return;
        const startedAt = Date.now();
        const attempt = () => {
          if (peer.connectionState === "connected") {
            stopReconnect();
            return;
          }
          if (isCallerRef.current && !reofferingRef.current && peer.signalingState === "stable") {
            reofferingRef.current = true;
            void (async () => {
              try {
                const offer = await peer.createOffer({ iceRestart: true });
                await peer.setLocalDescription(offer);
                await send("call-offer", {
                  callId,
                  from: userId,
                  to: remoteUserId ?? peerUserIdRef.current ?? undefined,
                  mode: latestCallStateRef.current.mode,
                  offer,
                });
              } catch {
                /* network still down — the next tick retries */
              } finally {
                reofferingRef.current = false;
              }
            })();
          }
          if (Date.now() - startedAt >= RECONNECT_GRACE_MS) {
            stopReconnect();
            // Tell the peer we gave up so THEIR ring/reconnect stops too.
            void send("call-end", { callId, from: userId });
            closePeer();
            setError("Connection lost — the call ended.");
          }
        };
        attempt();
        reconnectTimerRef.current = setInterval(attempt, RECONNECT_RETRY_MS);
      } else if (state === "closed") {
        closePeer();
      }
    };

    peerRef.current = peer;
    localStreamRef.current = stream;
    const earlyCandidates = earlyIceCandidatesRef.current.get(callId);
    if (earlyCandidates) {
      iceCandidatesQueueRef.current.push(...earlyCandidates);
      earlyIceCandidatesRef.current.delete(callId);
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
      localVideoRef.current.play().catch(() => {});
    }
    callIdRef.current = callId;
    if (remoteUserId) peerUserIdRef.current = remoteUserId;
    setMode(callMode);
    activeRef.current = true;
    setActive(true);
    return peer;
  };

  const waitForChannelSubscription = async (): Promise<boolean> => {
    let elapsed = 0;
    while (!channelSubscribedRef.current && elapsed < 5000) {
      await new Promise((res) => setTimeout(res, 200));
      elapsed += 200;
    }
    return channelSubscribedRef.current;
  };

  const startCall = async (callMode: CallMode) => {
    if (activeRef.current) return;
    isCallerRef.current = true;
    setError("");

    const session = callSessionRef.current;
    const isStale = () => unmountedRef.current || session !== callSessionRef.current;

    const isSubscribed = await waitForChannelSubscription();
    if (isStale()) return; // user left the space / closed the call UI while waiting
    if (!isSubscribed) {
      setError("Network connecting — please wait a moment and tap call again.");
      return;
    }

    const callId = crypto.randomUUID();
    try {
      const peer = await createPeer(callId, callMode, undefined, isStale);
      const offer = await peer.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: callMode === "video",
      });
      await peer.setLocalDescription(offer);

      const payload: CallSignal = { callId, from: userId, mode: callMode, offer };
      if (!(await send("call-offer", payload))) {
        throw new Error(
          "Could not send the call invitation. Check your internet connection and try again.",
        );
      }

      // Server-side ring: push every member's devices so a fully CLOSED app
      // still notifies (open tabs are covered by the in-app ring; sw.js
      // skips this push when a window is in front, and the shared
      // call-<id> tag keeps the two from ever stacking). Best-effort —
      // the call rings perfectly without it.
      void supabase.functions
        .invoke("push-on-call", {
          body: { space_code: spaceCode, caller_id: userId, call_id: callId, mode: callMode },
        })
        .catch(() => {});

      // Re-transmit offer every 1.5s to ensure reception by long-range devices
      let attempts = 0;
      offerRetryTimerRef.current = setInterval(() => {
        attempts++;
        if (peerRef.current?.connectionState === "connected" || attempts > 20) {
          if (offerRetryTimerRef.current) {
            clearInterval(offerRetryTimerRef.current);
            offerRetryTimerRef.current = null;
          }
          return;
        }
        void send("call-offer", payload);
      }, 1500);

      connectionTimeoutRef.current = setTimeout(() => {
        if (peerRef.current?.connectionState !== "connected") {
          // Announce the give-up: every callee (including the app-wide ring
          // overlay) must stop ringing even though we never connected.
          void send("call-end", { callId, from: userId });
          closePeer();
          setError("Call unanswered or connection blocked by firewall.");
        }
      }, 35000);
    } catch (err) {
      closePeer();
      if (!isStale()) {
        setError(err instanceof Error ? err.message : "Camera or microphone permission required.");
      }
    }
  };

  const acceptCall = async () => {
    const offerSignal = pendingOfferRef.current;
    if (!offerSignal?.offer) return;
    isCallerRef.current = false;
    setError("");
    const session = callSessionRef.current;
    const isStale = () => unmountedRef.current || session !== callSessionRef.current;
    try {
      const callMode = offerSignal.mode ?? "video";
      const peer = await createPeer(offerSignal.callId, callMode, offerSignal.from, isStale);
      await peer.setRemoteDescription(offerSignal.offer);
      await processQueuedCandidates();
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);

      const answerPayload: CallSignal = {
        callId: offerSignal.callId,
        from: userId,
        to: offerSignal.from,
        answer,
      };
      if (!(await send("call-answer", answerPayload))) {
        throw new Error(
          "Could not send the call answer. Check your internet connection and try again.",
        );
      }

      // Re-send answer twice to guarantee delivery (tracked so clearTimers()
      // releases them if the call is closed before they fire).
      resendTimersRef.current.push(
        setTimeout(() => {
          if (peerRef.current?.connectionState !== "connected") {
            void send("call-answer", answerPayload);
          }
        }, 1000),
        setTimeout(() => {
          if (peerRef.current?.connectionState !== "connected") {
            void send("call-answer", answerPayload);
          }
        }, 2500),
      );

      if (isStale()) return; // torn down while the camera prompt was open
      pendingOfferRef.current = null;
      incomingRef.current = null;
      setIncoming(null);
    } catch (err) {
      closePeer();
      if (!isStale()) {
        setError(err instanceof Error ? err.message : "Camera or microphone permission required.");
      }
    }
  };

  // WhatsApp-style call row: report the outcome to the parent exactly once.
  // `connected`/`duration` come from this render's state — endCall and the
  // remote hang-up handler both run while the call UI is still mounted.
  const reportCallEnd = () => {
    const callId = callIdRef.current;
    if (!isCallerRef.current || !callId || reportedCallIdRef.current === callId) return;
    reportedCallIdRef.current = callId;
    const latest = latestCallStateRef.current;
    onCallEnded?.({ mode: latest.mode, seconds: latest.connected ? latest.duration : 0 });
  };

  const endCall = async () => {
    const callId = callIdRef.current ?? incomingRef.current?.callId ?? incoming?.callId;
    if (callId) {
      await send("call-end", { callId, from: userId });
    }
    setError(""); // a mid-call error (e.g. flip failed) must not linger as a toast
    reportCallEnd();
    closePeer();
    onClose();
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  useEffect(() => {
    channelSubscribedRef.current = false;
    const channel = supabase.channel(`in-app-call:${spaceCode}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on("broadcast", { event: "call-offer" }, async ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;

        // Already in this call as the answerer. An ICE-restart offer (the
        // caller's network dropped and came back) must be renegotiated —
        // set it and answer fresh; a plain retransmit of the original offer
        // just gets a fresh answer too, which the caller ignores once stable.
        if (
          activeRef.current &&
          payload.callId === callIdRef.current &&
          peerRef.current?.localDescription
        ) {
          const peer = peerRef.current;
          if (payload.offer && peer.signalingState === "stable") {
            try {
              await peer.setRemoteDescription(payload.offer);
              await processQueuedCandidates();
              const restartAnswer = await peer.createAnswer();
              await peer.setLocalDescription(restartAnswer);
              await send("call-answer", {
                callId: payload.callId,
                from: userId,
                to: payload.from,
                answer: restartAnswer,
              });
              return;
            } catch {
              // Fall back to echoing the current answer below — harmless
              // for duplicate offers and the caller retries restarts itself.
            }
          }
          const currentAnswer = peer.localDescription;
          if (currentAnswer) {
            await send("call-answer", {
              callId: payload.callId,
              from: userId,
              to: payload.from,
              answer: currentAnswer,
            });
          }
          return;
        }

        if (!activeRef.current && !incomingRef.current) {
          pendingOfferRef.current = payload;
          incomingRef.current = payload;
          setIncoming(payload);
          // Answer was already tapped on another screen — consume the arm
          // so the effect below accepts instead of ringing again here.
          if (takePendingCallAccept(payload.callId)) setAutoAccept(payload.callId);
        }
      })
      .on("broadcast", { event: "call-answer" }, async ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (payload.to && payload.to !== userId) return;
        if (payload.callId !== callIdRef.current || !payload.answer) return;
        peerUserIdRef.current = payload.from;
        if (peerRef.current && peerRef.current.signalingState !== "stable") {
          await peerRef.current.setRemoteDescription(payload.answer);
          await processQueuedCandidates();
        }
      })
      .on("broadcast", { event: "call-ice" }, async ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (payload.to && payload.to !== userId) return;
        if (!payload.candidate) return;

        // ICE can arrive before the matching offer over Realtime. Keep it until
        // the recipient accepts and creates the peer connection.
        if (!callIdRef.current && !activeRef.current) {
          const candidates = earlyIceCandidatesRef.current.get(payload.callId) ?? [];
          if (
            !earlyIceCandidatesRef.current.has(payload.callId) &&
            earlyIceCandidatesRef.current.size >= 5
          ) {
            const oldestCallId = earlyIceCandidatesRef.current.keys().next().value;
            if (oldestCallId) earlyIceCandidatesRef.current.delete(oldestCallId);
          }
          if (candidates.length < 64) candidates.push(payload.candidate);
          earlyIceCandidatesRef.current.set(payload.callId, candidates);
          return;
        }
        if (payload.callId !== callIdRef.current) return;

        const peer = peerRef.current;
        if (peer && peer.remoteDescription) {
          try {
            await peer.addIceCandidate(payload.candidate);
          } catch {
            /* ignore invalid candidate */
          }
        } else {
          iceCandidatesQueueRef.current.push(payload.candidate);
        }
      })
      .on("broadcast", { event: "call-end" }, ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (
          payload.callId === callIdRef.current ||
          payload.callId === incomingRef.current?.callId
        ) {
          reportCallEnd();
          closePeer();
          onClose();
        }
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          channelSubscribedRef.current = true;
        }
      });

    return () => {
      // Invalidate any in-flight startCall/acceptCall awaiting the camera.
      callSessionRef.current += 1;
      channelSubscribedRef.current = false;
      channel.unsubscribe();
      channelRef.current = null;
      closePeer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaceCode, userId]);

  useEffect(() => {
    if (requestedMode) void startCall(requestedMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedMode]);

  useEffect(() => {
    if (!incoming || active) return;
    const stopRingtone = startRingtone();
    return () => stopRingtone();
  }, [incoming, active]);

  // Tab hidden while this chat's Decline/Answer card is up: surface the ring
  // as a system notification. The app-wide ring overlay skips the chat that
  // owns the call, so this is the ONLY notification path for it. Closed on
  // accept, decline, or the tab returning to the front.
  useEffect(() => {
    if (!incoming || active) return;
    const callId = incoming.callId;
    const sync = () => {
      if (document.visibilityState === "visible") {
        void closeCallNotification(callId);
      } else {
        void showCallNotification({
          callId,
          mode: incoming.mode ?? "video",
          spaceName,
          spaceCode,
        });
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      void closeCallNotification(callId);
    };
  }, [incoming, active, spaceName, spaceCode]);

  // Consume an Answer tap made on another screen: the offer that armed it
  // has just arrived here (the caller retransmits every 1.5s), so accept
  // without showing the Decline/Answer card a second time.
  useEffect(() => {
    if (!autoAccept || incoming?.callId !== autoAccept) return;
    setAutoAccept(null);
    void acceptCall();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAccept, incoming]);

  useEffect(() => {
    if (!connected) {
      setDuration(0);
      return;
    }
    const timer = setInterval(() => setDuration((d) => d + 1), 1000);
    return () => clearInterval(timer);
  }, [connected]);

  // Tell the app-wide ring overlay this UI owns ringing/calling now, so a
  // second room's incoming call can never stack a ring on top of this one.
  useEffect(() => {
    setCallActive(active || incoming !== null);
    return () => setCallActive(false);
  }, [active, incoming]);

  // While a call is up, look for an earpiece output (phones) so the
  // speaker/earpiece button can be offered. Desktops never get the button.
  useEffect(() => {
    if (!active) return;
    void setupSinks();
  }, [active]);

  // Keep the screen awake for the whole call: lock while active, release on
  // hang-up, and re-acquire when the tab becomes visible again (the browser
  // silently drops Wake Lock on hide).
  useEffect(() => {
    if (!active) {
      void releaseWakeLock();
      return;
    }
    void acquireWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === "visible" && activeRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      void releaseWakeLock();
    };
  }, [active]);

  // Keep the report ref in step with the latest render (no deps → every
  // render, flushed before any browser event can reach reportCallEnd).
  useEffect(() => {
    latestCallStateRef.current = { mode, connected, duration };
  });

  useEffect(() => {
    if (remoteStreamRef.current) {
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        remoteVideoRef.current.play().catch(() => {});
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStreamRef.current;
        remoteAudioRef.current.play().catch(() => {});
      }
    }
    if (localVideoRef.current && localStreamRef.current && !sharingScreen) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
  }, [active, mode, connected, sharingScreen]);

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  };

  const toggleCamera = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setCameraOff(!track.enabled);
  };

  // WhatsApp-style flip: swap front/back camera mid-call. The new track
  // replaces ours on the WebRTC sender, so the other side sees the switch
  // instantly — no renegotiation needed. Keeps the current on/off state.
  const flipCamera = async () => {
    const peer = peerRef.current;
    const stream = localStreamRef.current;
    if (!peer || !stream || sharingScreen) return;
    const next = facing === "user" ? "environment" : "user";
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: next,
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
        },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = stream.getVideoTracks()[0];
      newTrack.enabled = oldTrack ? oldTrack.enabled : true;
      if (oldTrack) {
        stream.removeTrack(oldTrack);
        oldTrack.stop();
      }
      stream.addTrack(newTrack);
      const videoSender = peer.getSenders().find((s) => s.track?.kind === "video");
      if (videoSender) {
        await videoSender.replaceTrack(newTrack);
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
        localVideoRef.current.play().catch(() => {});
      }
      setFacing(next);
    } catch {
      setError("Could not switch camera — no other camera is available.");
    }
  };

  // Phone only: find this device's earpiece output so the speaker button
  // can jump the call audio between loud speaker and the earpiece.
  const setupSinks = async () => {
    const audio = remoteAudioRef.current as
      (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!audio || typeof audio.setSinkId !== "function") return;
    try {
      const outputs = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === "audiooutput",
      );
      const earpiece = outputs.find((d) => /earpiece|receiver/i.test(d.label));
      if (!earpiece) return;
      earpieceSinkRef.current = earpiece.deviceId;
      defaultSinkRef.current = outputs.find((d) => d.deviceId === "default")?.deviceId ?? "";
      setHasEarpiece(true);
    } catch {
      /* device list unavailable — button stays hidden */
    }
  };

  // Toggle call audio between the loud speaker and the earpiece.
  const toggleSpeaker = async () => {
    const audio = remoteAudioRef.current as
      (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!audio || typeof audio.setSinkId !== "function") return;
    const target = speakerOn ? earpieceSinkRef.current : defaultSinkRef.current;
    if (!target) return;
    try {
      await audio.setSinkId(target);
      setSpeakerOn(!speakerOn);
    } catch {
      /* routing refused — keep current sink */
    }
  };

  // Wake Lock (screen must not sleep mid-call — WhatsApp behavior). The
  // browser drops the lock when the tab hides; the effect below re-acquires
  // it on return. Without Wake Lock support the call behaves as before.
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const releaseWakeLock = async () => {
    const lock = wakeLockRef.current;
    wakeLockRef.current = null;
    if (!lock) return;
    try {
      await lock.release();
    } catch {
      /* already released by the browser */
    }
  };

  const acquireWakeLock = async () => {
    if (wakeLockRef.current) return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return; // browser without Wake Lock — nothing to do
    try {
      wakeLockRef.current = await nav.wakeLock.request("screen");
    } catch {
      /* denied (battery saver etc.) — call continues without it */
    }
  };

  const toggleScreenShare = async () => {
    const peer = peerRef.current;
    if (!peer || !localStreamRef.current) return;
    try {
      if (!sharingScreen) {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        const screenTrack = displayStream.getVideoTracks()[0];
        if (!screenTrack) return;
        screenTrackRef.current = screenTrack;
        const videoSender = peer.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(screenTrack);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = displayStream;
          localVideoRef.current.play().catch(() => {});
        }
        screenTrack.onended = () => {
          void stopScreenShare();
        };
        setSharingScreen(true);
      } else {
        await stopScreenShare();
      }
    } catch {
      /* user cancelled picker */
    }
  };

  const stopScreenShare = async () => {
    const peer = peerRef.current;
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
    if (peer && cameraTrack) {
      const videoSender = peer.getSenders().find((s) => s.track?.kind === "video");
      if (videoSender) {
        await videoSender.replaceTrack(cameraTrack);
      }
    }
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
    setSharingScreen(false);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline hidden />

      {incoming && !active && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-6 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center shadow-2xl">
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-primary/15 text-primary animate-pulse">
              {incoming.mode === "voice" ? (
                <Phone className="size-7" />
              ) : (
                <Video className="size-7" />
              )}
            </div>
            <h2 className="mt-4 text-lg font-semibold text-foreground">
              Incoming {incoming.mode ?? "video"} call
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Someone in this Space is calling you.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => void endCall()}
                className="flex-1 rounded-xl bg-destructive px-4 py-2.5 text-sm font-semibold text-destructive-foreground hover:opacity-90 transition-opacity"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => void acceptCall()}
                className="flex-1 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90 transition-opacity"
              >
                Answer
              </button>
            </div>
          </div>
        </div>
      )}

      {active && (
        <div className="fixed inset-0 z-50 flex flex-col bg-background/95 p-3 sm:p-6 animate-in fade-in duration-200">
          <header className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-foreground">
                {mode === "voice" ? "Voice Call" : "Video Call"}
              </p>
              <p className="text-xs text-muted-foreground font-mono">
                {connected
                  ? reconnecting
                    ? "Reconnecting…"
                    : `Connected • ${formatTimer(duration)}`
                  : "Ringing / Connecting..."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void endCall()}
              aria-label="Close call"
              className="rounded-full bg-card p-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <X className="size-5" />
            </button>
          </header>

          {error && (
            <p className="mx-auto mt-3 rounded-lg bg-destructive/15 px-4 py-2 text-center text-xs text-destructive-foreground">
              {error}
            </p>
          )}

          <div className="relative mx-auto mt-4 flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center overflow-hidden rounded-2xl bg-card border border-border shadow-2xl">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={mode === "video" ? "h-full w-full object-contain" : "hidden"}
            />
            {mode === "voice" && (
              <div className="flex flex-col items-center gap-4">
                <div className="flex size-28 items-center justify-center rounded-full bg-primary/15 text-primary animate-pulse">
                  <Phone className="size-12" />
                </div>
                <p className="text-xs font-mono text-muted-foreground">
                  {connected ? (reconnecting ? "Reconnecting…" : "Voice Active") : "Calling..."}
                </p>
              </div>
            )}
            {mode === "video" && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="absolute bottom-4 right-4 z-10 h-28 w-40 rounded-xl bg-background object-cover shadow-2xl border border-border sm:h-36 sm:w-52"
              />
            )}
          </div>

          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "Unmute microphone" : "Mute microphone"}
              className={
                "flex size-12 items-center justify-center rounded-full bg-card hover:text-primary transition-colors border border-border " +
                (muted ? "text-destructive border-destructive/50" : "text-foreground")
              }
            >
              {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
            </button>

            {mode === "video" && (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
                  className={
                    "flex size-12 items-center justify-center rounded-full bg-card hover:text-primary transition-colors border border-border " +
                    (cameraOff ? "text-destructive border-destructive/50" : "text-foreground")
                  }
                >
                  {cameraOff ? <VideoOff className="size-5" /> : <Video className="size-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void flipCamera()}
                  aria-label="Switch camera"
                  className="flex size-12 items-center justify-center rounded-full bg-card hover:text-primary transition-colors border border-border text-foreground"
                >
                  <SwitchCamera className="size-5" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleScreenShare()}
                  aria-label={sharingScreen ? "Stop screen share" : "Share screen"}
                  className={
                    "flex size-12 items-center justify-center rounded-full bg-card hover:text-primary transition-colors border border-border " +
                    (sharingScreen
                      ? "text-primary ring-2 ring-primary border-primary"
                      : "text-foreground")
                  }
                >
                  {sharingScreen ? (
                    <MonitorOff className="size-5" />
                  ) : (
                    <Monitor className="size-5" />
                  )}
                </button>
              </>
            )}

            {hasEarpiece && (
              <button
                type="button"
                onClick={() => void toggleSpeaker()}
                aria-label={speakerOn ? "Switch to earpiece" : "Switch to speaker"}
                className={
                  "flex size-12 items-center justify-center rounded-full bg-card hover:text-primary transition-colors border border-border " +
                  (speakerOn
                    ? "text-foreground"
                    : "text-primary ring-2 ring-primary border-primary")
                }
              >
                {speakerOn ? <Volume2 className="size-5" /> : <Volume1 className="size-5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => void endCall()}
              aria-label="End call"
              className="flex size-12 items-center justify-center rounded-full bg-destructive text-destructive-foreground hover:opacity-90 transition-opacity shadow-lg"
            >
              <PhoneOff className="size-5" />
            </button>
          </div>
        </div>
      )}

      {error && !active && !incoming && (
        <div className="fixed left-1/2 top-[calc(env(safe-area-inset-top)+1rem)] z-50 w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl bg-destructive px-4 py-3 text-center text-xs font-semibold text-destructive-foreground shadow-2xl animate-in fade-in duration-200">
          {error}
        </div>
      )}
    </>
  );
}
