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
import { useChatState } from "@/lib/heymama";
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
  /** Display name of the sender — labels the participant tiles. */
  name?: string | undefined;
};

// One mesh link per remote participant: a group call is a full mesh, so
// every pair of members holds its own RTCPeerConnection and its own
// signaling addressed with `to`.
type PeerEntry = {
  pc: RTCPeerConnection;
  name?: string | undefined;
  /** This side sent the pair's first offer — it drives ICE-restart re-offers. */
  initiator: boolean;
  /** An offer for this pair is in flight (guards duplicate sends). */
  offering: boolean;
  reoffering: boolean;
  reconnectTimer: ReturnType<typeof setInterval> | null;
  /** The pair connected at least once (distinguishes first connect from a drop). */
  everConnected: boolean;
  remoteStream: MediaStream | null;
};

type RoutableAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };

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
  const { displayName } = useChatState();
  // Read in channel handlers without re-subscribing on a rename.
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;

  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const channelSubscribedRef = useRef(false);
  // Full-mesh links: one RTCPeerConnection per remote participant.
  const peersRef = useRef(new Map<string, PeerEntry>());
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  // Held ICE candidates, keyed `${callId}|${peerId}` until that pair exists.
  const iceQueuesRef = useRef(new Map<string, RTCIceCandidateInit[]>());
  const callIdRef = useRef<string | null>(null);
  // Who started the call we're ringing for / in (stopping our ring on their end).
  const callerIdRef = useRef<string | null>(null);
  const pendingOfferRef = useRef<CallSignal | null>(null);
  const offerRetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const joinRetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const declineGraceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Answer re-send timers (acceptCall) — tracked so clearTimers() releases them.
  const resendTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  // Bumped whenever the signaling channel is torn down (unmount, or a space/
  // user switch) so in-flight setup can detect it and release the camera.
  const callSessionRef = useRef(0);
  const unmountedRef = useRef(false);
  // One hidden <audio> per peer (video tiles are muted — a single audio path).
  const audioElsRef = useRef(new Map<string, HTMLAudioElement>());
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
  // Bumped by syncTiles() whenever peersRef changes so the participant grid
  // re-renders (peer/stream data itself lives in the ref — not React state).
  const [peerVersion, setPeerVersion] = useState(0);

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
    if (joinRetryTimerRef.current) {
      clearInterval(joinRetryTimerRef.current);
      joinRetryTimerRef.current = null;
    }
    if (declineGraceRef.current) {
      clearTimeout(declineGraceRef.current);
      declineGraceRef.current = null;
    }
    if (connectionTimeoutRef.current) {
      clearTimeout(connectionTimeoutRef.current);
      connectionTimeoutRef.current = null;
    }
    for (const timer of resendTimersRef.current) clearTimeout(timer);
    resendTimersRef.current = [];
    for (const entry of peersRef.current.values()) stopPeerReconnect(entry);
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
    screenStreamRef.current = null;
    for (const entry of peersRef.current.values()) {
      // Null the handler first so pc.close()'s "closed" event can't re-enter
      // removePeer while we're already tearing the map down.
      entry.pc.onconnectionstatechange = null;
      try {
        entry.pc.close();
      } catch {
        /* already closed */
      }
    }
    peersRef.current.clear();
    audioElsRef.current.clear();
    iceQueuesRef.current.clear();
    syncTiles();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (localVideoRef.current) localVideoRef.current.srcObject = null;

    activeRef.current = false;
    incomingRef.current = null;
    callerIdRef.current = null;
    setConnected(false);
    setReconnecting(false);
    setActive(false);
    setSharingScreen(false);
    setMuted(false);
    setCameraOff(false);
    setIncoming(null);
    callIdRef.current = null;
    pendingOfferRef.current = null;
  };

  const syncTiles = () => setPeerVersion((v) => v + 1);

  const anyPeerConnected = () =>
    [...peersRef.current.values()].some((e) => e.pc.connectionState === "connected");

  // Global call status for the header/timer: `connected` sticks once any pair
  // is up (the duration must not reset on a wobble), `reconnecting` shows
  // when every pair is down but at least one had connected before.
  const syncConnected = () => {
    const entries = [...peersRef.current.values()];
    const anyConnected = entries.some((e) => e.pc.connectionState === "connected");
    const anyPending = entries.some(
      (e) =>
        e.pc.connectionState === "connecting" ||
        e.pc.connectionState === "new" ||
        e.pc.connectionState === "disconnected" ||
        e.pc.connectionState === "failed",
    );
    const anyEver = entries.some((e) => e.everConnected);
    setConnected((prev) => prev || anyConnected);
    setReconnecting(!anyConnected && anyPending && anyEver);
  };

  const iceKey = (callId: string, peerId: string) => `${callId}|${peerId}`;

  const stashIce = (key: string, candidate: RTCIceCandidateInit) => {
    const queue = iceQueuesRef.current.get(key) ?? [];
    if (queue.length >= 64) return;
    queue.push(candidate);
    iceQueuesRef.current.set(key, queue);
    if (iceQueuesRef.current.size > 16) {
      const oldest = iceQueuesRef.current.keys().next().value;
      if (oldest) iceQueuesRef.current.delete(oldest);
    }
  };

  // Flush everything held for a pair — called right after its remote
  // description is set (the only moment candidates can be applied).
  const drainIce = async (peerId: string) => {
    const callId = callIdRef.current;
    const entry = peersRef.current.get(peerId);
    if (!callId || !entry) return;
    const queue = iceQueuesRef.current.get(iceKey(callId, peerId));
    if (!queue) return;
    iceQueuesRef.current.delete(iceKey(callId, peerId));
    for (const candidate of queue) {
      if (!entry.pc.remoteDescription) return;
      try {
        if (candidate.candidate) await entry.pc.addIceCandidate(candidate);
      } catch {
        /* ignore invalid candidate */
      }
    }
  };

  const stopPeerReconnect = (entry: PeerEntry) => {
    if (entry.reconnectTimer) {
      clearInterval(entry.reconnectTimer);
      entry.reconnectTimer = null;
    }
    entry.reoffering = false;
  };

  // Drop ONE mesh link (that peer left, or the pair died). The call survives
  // while other pairs remain — the "nothing left" case is closePeer().
  const removePeer = (peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;
    stopPeerReconnect(entry);
    entry.remoteStream = null;
    audioElsRef.current.delete(peerId);
    peersRef.current.delete(peerId);
    try {
      entry.pc.close();
    } catch {
      /* already closed */
    }
    syncTiles();
    syncConnected();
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

  // Camera/mic for the whole call — acquired once (caller in startCall,
  // callee in acceptCall) and shared as senders across every mesh link.
  const ensureLocalStream = async (callMode: CallMode): Promise<MediaStream> => {
    if (localStreamRef.current) return localStreamRef.current;
    const stream = await getUserMediaWithFallback(callMode);
    localStreamRef.current = stream;
    return stream;
  };

  // The mesh: one RTCPeerConnection per remote participant. Created lazily —
  // by the caller on each call-join, by the callee on the caller's targeted
  // offer. Returns null only when the local stream isn't ready yet (the
  // joiner's retransmits then trigger another attempt).
  const ensurePeer = (peerId: string, initiator: boolean): PeerEntry | null => {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;
    const stream = localStreamRef.current;
    if (!stream) return null;
    const pc = new RTCPeerConnection(ICE_SERVERS);
    // While screen sharing, the display track replaces the camera on links
    // created mid-share (existing links get it via replaceTrack).
    stream.getTracks().forEach((track) => {
      if (track.kind === "video" && screenTrackRef.current) return;
      pc.addTrack(track, stream);
    });
    if (screenTrackRef.current && screenStreamRef.current) {
      pc.addTrack(screenTrackRef.current, screenStreamRef.current);
    }

    const entry: PeerEntry = {
      pc,
      initiator,
      offering: false,
      reoffering: false,
      reconnectTimer: null,
      everConnected: false,
      remoteStream: null,
    };

    pc.ontrack = (event) => {
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      if (entry.remoteStream !== remoteStream) {
        entry.remoteStream = remoteStream;
        syncTiles();
      }
    };

    pc.onicecandidate = (event) => {
      const cid = callIdRef.current;
      if (event.candidate && cid) {
        void send("call-ice", {
          callId: cid,
          from: userId,
          to: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === "connected") {
        entry.everConnected = true;
        stopPeerReconnect(entry);
        if (declineGraceRef.current) {
          clearTimeout(declineGraceRef.current);
          declineGraceRef.current = null;
        }
        if (connectionTimeoutRef.current) {
          clearTimeout(connectionTimeoutRef.current);
          connectionTimeoutRef.current = null;
        }
        syncConnected();
      } else if (state === "disconnected" || state === "failed") {
        // Never kill the call on a wobble: flag Reconnecting, keep poking
        // this pair, and only give up after RECONNECT_GRACE_MS. The pair's
        // offerer drives recovery with an ICE restart (the other side just
        // answers it); both sides run their own grace timer, so a dead pair
        // ends cleanly even if the message never arrives.
        syncConnected();
        if (entry.reconnectTimer) return;
        const startedAt = Date.now();
        const attempt = () => {
          if (pc.connectionState === "connected") {
            stopPeerReconnect(entry);
            syncConnected();
            return;
          }
          if (entry.initiator && !entry.reoffering && pc.signalingState === "stable") {
            entry.reoffering = true;
            void (async () => {
              try {
                const cid = callIdRef.current;
                if (!cid) return;
                const offer = await pc.createOffer({ iceRestart: true });
                await pc.setLocalDescription(offer);
                await send("call-offer", {
                  callId: cid,
                  from: userId,
                  to: peerId,
                  mode: latestCallStateRef.current.mode,
                  offer,
                  name: displayNameRef.current,
                });
              } catch {
                /* network still down — the next tick retries */
              } finally {
                entry.reoffering = false;
              }
            })();
          }
          if (Date.now() - startedAt >= RECONNECT_GRACE_MS) {
            stopPeerReconnect(entry);
            // Tell ONLY this peer we're out (to:) — the rest of a group
            // call keeps going; in 1:1 it ends the call for both sides.
            const cid = callIdRef.current;
            if (cid) void send("call-end", { callId: cid, from: userId, to: peerId });
            removePeer(peerId);
            if (peersRef.current.size === 0 && activeRef.current) {
              closePeer();
              setError("Connection lost — the call ended.");
            }
          }
        };
        attempt();
        entry.reconnectTimer = setInterval(attempt, RECONNECT_RETRY_MS);
      } else if (state === "closed") {
        removePeer(peerId);
      }
    };

    peersRef.current.set(peerId, entry);
    syncTiles();
    syncConnected();
    return entry;
  };

  const waitForChannelSubscription = async (): Promise<boolean> => {
    let elapsed = 0;
    for (;;) {
      // An already-joined channel (the app shell subscribed first) never
      // fires our SUBSCRIBED callback — its state says the same thing, so
      // read it directly instead of trusting the callback alone.
      if (channelRef.current?.state === "joined") {
        channelSubscribedRef.current = true;
        return true;
      }
      if (elapsed >= 5000) return false;
      await new Promise((res) => setTimeout(res, 200));
      elapsed += 200;
    }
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
      await ensureLocalStream(callMode);
      if (isStale()) {
        // Torn down while the camera/mic prompt was open: release the tracks
        // so the indicator never stays on after leaving the space.
        localStreamRef.current?.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        return;
      }

      callIdRef.current = callId;
      callerIdRef.current = userId;
      setMode(callMode);
      activeRef.current = true;
      setActive(true);

      // Invite carries NO SDP: every member rings, and each answerer meshes
      // in with its own targeted offer/answer exchange (see call-join).
      const payload: CallSignal = {
        callId,
        from: userId,
        mode: callMode,
        name: displayNameRef.current,
      };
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

      // Re-transmit the invite every 1.5s to ensure reception by long-range
      // devices — stop once anyone joins (their join drives the pairing) or
      // after 20 tries.
      let attempts = 0;
      offerRetryTimerRef.current = setInterval(() => {
        attempts++;
        if (peersRef.current.size > 0 || attempts > 20) {
          if (offerRetryTimerRef.current) {
            clearInterval(offerRetryTimerRef.current);
            offerRetryTimerRef.current = null;
          }
          return;
        }
        void send("call-offer", payload);
      }, 1500);

      connectionTimeoutRef.current = setTimeout(() => {
        if (!anyPeerConnected()) {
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
    const invite = pendingOfferRef.current;
    if (!invite) return;
    isCallerRef.current = false;
    setError("");
    const session = callSessionRef.current;
    const isStale = () => unmountedRef.current || session !== callSessionRef.current;
    try {
      const callMode = invite.mode ?? "video";
      await ensureLocalStream(callMode);
      if (isStale()) {
        localStreamRef.current?.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        return;
      }

      callIdRef.current = invite.callId;
      callerIdRef.current = invite.from;
      setMode(callMode);
      activeRef.current = true;
      setActive(true);

      // Join: announce ourselves on the call channel — the caller (and
      // anyone else already in) answers with a targeted call-offer for our
      // pair. Our own pair entry appears when that offer lands.
      const joinPayload: CallSignal = {
        callId: invite.callId,
        from: userId,
        mode: callMode,
        name: displayNameRef.current,
      };
      if (!(await send("call-join", joinPayload))) {
        throw new Error("Could not join the call. Check your internet connection and try again.");
      }

      // Re-send the join until someone links up with us (offers can drop on
      // Realtime exactly like the invite could; each retry re-triggers the
      // peer's offer for our pair). Tracked so clearTimers() releases it.
      let attempts = 0;
      joinRetryTimerRef.current = setInterval(() => {
        attempts++;
        if (anyPeerConnected() || attempts > 10) {
          if (joinRetryTimerRef.current) {
            clearInterval(joinRetryTimerRef.current);
            joinRetryTimerRef.current = null;
          }
          return;
        }
        void send("call-join", joinPayload);
      }, 1500);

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

  // Decline: tell the room we're not joining (the caller gives up if no one
  // else answers) and dismiss our own ring. Nothing is open yet, so unlike
  // endCall there is no peer or call row to tear down — and unlike a hang-up
  // this must NOT end the call for anyone else in a group.
  const declineCall = async () => {
    const callId = incomingRef.current?.callId ?? pendingOfferRef.current?.callId;
    if (callId) {
      await send("call-decline", { callId, from: userId });
    }
    setError("");
    setAutoAccept(null);
    pendingOfferRef.current = null;
    incomingRef.current = null;
    callerIdRef.current = null;
    setIncoming(null);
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
        if (payload.to && payload.to !== userId) return; // addressed to another pair

        // ---- Targeted pair offer: the answer to our join (1:1), or one leg
        // of the mesh when several members join a group call.
        if (payload.offer) {
          if (!activeRef.current || payload.callId !== callIdRef.current) return;
          const entry = ensurePeer(payload.from, false);
          if (!entry) return; // local stream not ready — their retries cover it
          if (payload.name) entry.name = payload.name;
          try {
            if (entry.pc.signalingState === "have-local-offer") {
              // Glare: both sides offered this pair (simultaneous joins).
              // The lower userId is polite — roll our offer back and take
              // theirs; the higher one ignores this message and answers ours.
              if (userId < payload.from) {
                try {
                  await entry.pc.setLocalDescription({ type: "rollback" });
                } catch {
                  await entry.pc.setRemoteDescription(payload.offer);
                }
              } else {
                return;
              }
            }
            if (entry.pc.signalingState === "stable") {
              await entry.pc.setRemoteDescription(payload.offer);
              await drainIce(payload.from);
              const answer = await entry.pc.createAnswer();
              await entry.pc.setLocalDescription(answer);
              const answerPayload: CallSignal = {
                callId: payload.callId,
                from: userId,
                to: payload.from,
                answer,
              };
              await send("call-answer", answerPayload);

              // Re-send the answer twice in case it dropped on Realtime
              // (tracked so clearTimers() releases them on hang-up).
              resendTimersRef.current.push(
                setTimeout(() => {
                  if (peersRef.current.get(payload.from)?.pc.connectionState !== "connected") {
                    void send("call-answer", answerPayload);
                  }
                }, 1000),
                setTimeout(() => {
                  if (peersRef.current.get(payload.from)?.pc.connectionState !== "connected") {
                    void send("call-answer", answerPayload);
                  }
                }, 2500),
              );
            }
            // have-remote-offer: a duplicate/retransmit — already answered.
          } catch {
            /* malformed SDP — their retries drive another attempt */
          }
          return;
        }

        // ---- Group invite (no SDP): ring, unless this screen is already in
        // a call or already ringing.
        if (activeRef.current || incomingRef.current) return;
        pendingOfferRef.current = payload;
        incomingRef.current = payload;
        callerIdRef.current = payload.from;
        setIncoming(payload);
        // Answer was already tapped on another screen — consume the arm so
        // the effect below accepts instead of ringing again here.
        if (takePendingCallAccept(payload.callId)) setAutoAccept(payload.callId);
      })
      .on("broadcast", { event: "call-answer" }, async ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (payload.to && payload.to !== userId) return;
        if (payload.callId !== callIdRef.current || !payload.answer) return;
        const entry = peersRef.current.get(payload.from);
        if (!entry || entry.pc.signalingState === "stable") return;
        try {
          await entry.pc.setRemoteDescription(payload.answer);
          await drainIce(payload.from);
        } catch {
          /* stale answer for an offer we no longer have */
        }
      })
      .on("broadcast", { event: "call-ice" }, async ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (payload.to && payload.to !== userId) return;
        if (!payload.candidate || !payload.callId) return;

        // ICE can arrive before the matching offer over Realtime. Hold it
        // keyed by pair until that pair exists with a remote description.
        const entry =
          activeRef.current && payload.callId === callIdRef.current
            ? peersRef.current.get(payload.from)
            : undefined;
        if (entry?.pc.remoteDescription) {
          try {
            await entry.pc.addIceCandidate(payload.candidate);
          } catch {
            /* ignore invalid candidate */
          }
        } else {
          stashIce(iceKey(payload.callId, payload.from), payload.candidate);
        }
      })
      .on("broadcast", { event: "call-join" }, async ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (!activeRef.current || payload.callId !== callIdRef.current) return;

        // A new member meshes in: we become the offerer for OUR pair (any
        // simultaneous-join glare resolves when they answer this offer).
        const entry = ensurePeer(payload.from, true);
        if (!entry) return; // our own media isn't ready — their retry covers it
        if (payload.name) entry.name = payload.name;
        if (entry.pc.connectionState === "connected") return;
        if (entry.offering || entry.pc.signalingState !== "stable") return;
        entry.offering = true;
        try {
          const callId = callIdRef.current;
          if (!callId) return;
          const offer = await entry.pc.createOffer();
          await entry.pc.setLocalDescription(offer);
          await send("call-offer", {
            callId,
            from: userId,
            to: payload.from,
            mode: latestCallStateRef.current.mode,
            offer,
            name: displayNameRef.current,
          });
        } catch {
          /* the joiner's retransmit retries */
        } finally {
          entry.offering = false;
        }
      })
      .on("broadcast", { event: "call-decline" }, ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;
        if (payload.callId !== callIdRef.current || !isCallerRef.current) return;
        if (anyPeerConnected() || declineGraceRef.current) return;
        // The only invited person said no — in a group someone else may
        // still be about to answer, so give them a moment before giving up
        // (the timer is cleared the moment any pair connects).
        declineGraceRef.current = setTimeout(() => {
          declineGraceRef.current = null;
          if (!activeRef.current || anyPeerConnected()) return;
          reportCallEnd(); // the caller's call row (0s — declined), as before
          void send("call-end", { callId: payload.callId, from: userId });
          closePeer();
          setError("Call declined.");
          onClose();
        }, 3000);
      })
      .on("broadcast", { event: "call-end" }, ({ payload }: { payload: CallSignal }) => {
        if (payload.from === userId) return;

        // Ringing for this call: only the caller giving up ends OUR ring —
        // another invitee's hang-up in a group call must keep it ringing.
        if (payload.callId === incomingRef.current?.callId && !activeRef.current) {
          if (payload.from === callerIdRef.current) {
            closePeer(); // clears the ring state (incoming/pending) too
            onClose();
          }
          return;
        }
        if (payload.callId !== callIdRef.current) return;
        if (payload.to && payload.to !== userId) return; // a pair we're not in

        const hadPeer = peersRef.current.has(payload.from);
        const addressed = payload.to === userId;
        if (hadPeer || addressed) removePeer(payload.from);

        if (
          peersRef.current.size === 0 &&
          (hadPeer || addressed || payload.from === callerIdRef.current)
        ) {
          // Nothing left of the call for us — hang up exactly like a 1:1 end.
          reportCallEnd();
          closePeer();
          onClose();
          return;
        }
        if (peersRef.current.size > 0) syncConnected();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          channelSubscribedRef.current = true;
        }
      });

    // GlobalCallRing joins every space's topic from the app shell first, so
    // supabase.channel() hands back that SAME already-joined channel — and
    // subscribe() only registers our callback when it performs the join
    // itself (RealtimeChannel.js: isClosed() gate). SUBSCRIBED would then
    // never arrive and every call died on the 5s wait. A joined channel is
    // live right now: read the state directly.
    if (channel.state === "joined") {
      channelSubscribedRef.current = true;
    }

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
  // peerVersion: the hidden <audio> elements only exist once peers link up.
  useEffect(() => {
    if (!active) return;
    void setupSinks();
  }, [active, peerVersion]);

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
  // replaces ours on every WebRTC sender, so each peer sees the switch
  // instantly — no renegotiation needed. Keeps the current on/off state.
  const flipCamera = async () => {
    const stream = localStreamRef.current;
    if (!stream || sharingScreen) return;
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
      for (const entry of peersRef.current.values()) {
        const videoSender = entry.pc.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(newTrack);
        }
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
    const audio = [...audioElsRef.current.values()][0] as RoutableAudio | undefined;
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

  // Toggle call audio between the loud speaker and the earpiece — every
  // peer's audio element follows (a group call has one per participant).
  const toggleSpeaker = async () => {
    const els = [...audioElsRef.current.values()] as RoutableAudio[];
    const sample = els[0];
    if (!sample || typeof sample.setSinkId !== "function") return;
    const target = speakerOn ? earpieceSinkRef.current : defaultSinkRef.current;
    if (!target) return;
    try {
      for (const el of els) await el.setSinkId?.(target);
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
    if (!localStreamRef.current) return;
    try {
      if (!sharingScreen) {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        const screenTrack = displayStream.getVideoTracks()[0];
        if (!screenTrack) return;
        screenTrackRef.current = screenTrack;
        screenStreamRef.current = displayStream;
        // Same track on every mesh link — replaceTrack needs no renegotiation.
        for (const entry of peersRef.current.values()) {
          const videoSender = entry.pc.getSenders().find((s) => s.track?.kind === "video");
          if (videoSender) {
            await videoSender.replaceTrack(screenTrack);
          }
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
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0];
    for (const entry of peersRef.current.values()) {
      const videoSender = entry.pc.getSenders().find((s) => s.track?.kind === "video");
      if (videoSender && cameraTrack) {
        await videoSender.replaceTrack(cameraTrack);
      }
    }
    if (screenTrackRef.current) {
      screenTrackRef.current.stop();
      screenTrackRef.current = null;
    }
    screenStreamRef.current = null;
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
    setSharingScreen(false);
  };

  // Ref callbacks: (re)attach streams whenever the element mounts or the
  // callback identity changes (it does — plain function, new each render).
  // The srcObject guard keeps a running stream from ever being re-set.
  const bindLocalVideo = (el: HTMLVideoElement | null) => {
    localVideoRef.current = el;
    if (!el) return;
    const stream =
      sharingScreen && screenStreamRef.current ? screenStreamRef.current : localStreamRef.current;
    if (stream && el.srcObject !== stream) {
      el.srcObject = stream;
      el.play().catch(() => {});
    }
  };

  const bindRemoteVideo = (entry: PeerEntry, el: HTMLVideoElement | null) => {
    if (!el) return;
    const stream = entry.remoteStream;
    if (stream && el.srcObject !== stream) {
      el.srcObject = stream;
      el.play().catch(() => {});
    }
  };

  // One hidden <audio> per peer — the single audio path for the call (video
  // tiles stay muted so nothing ever plays twice).
  const bindRemoteAudio = (peerId: string, el: HTMLAudioElement | null) => {
    if (!el) {
      audioElsRef.current.delete(peerId);
      return;
    }
    audioElsRef.current.set(peerId, el);
    const stream = peersRef.current.get(peerId)?.remoteStream;
    if (stream && el.srcObject !== stream) {
      el.srcObject = stream;
      el.play().catch(() => {});
    }
  };

  // Live view of the mesh for this render — syncTiles() forces the re-render
  // whenever peersRef changes (streams themselves stay out of React state).
  const peerRows = [...peersRef.current.entries()];
  const solo: [string, PeerEntry] | undefined = peerRows.length === 1 ? peerRows[0] : undefined;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <>
      {peerRows.map(([peerId]) => (
        <audio key={peerId} ref={(el) => bindRemoteAudio(peerId, el)} autoPlay playsInline hidden />
      ))}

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
              {incoming.name
                ? `${incoming.name} is calling you.`
                : "Someone in this Space is calling you."}
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <button
                type="button"
                onClick={() => void declineCall()}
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
                    : `Connected • ${formatTimer(duration)}${
                        peerRows.length >= 2 ? ` • ${peerRows.length + 1}` : ""
                      }`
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
            {peerRows.length === 0 && (
              // Nobody linked yet (caller ringing / callee joining) — the
              // pulsing placeholder, in either mode.
              <div className="flex flex-col items-center gap-4">
                <div className="flex size-28 items-center justify-center rounded-full bg-primary/15 text-primary animate-pulse">
                  <Phone className="size-12" />
                </div>
                <p className="text-xs font-mono text-muted-foreground">Calling...</p>
              </div>
            )}
            {peerRows.length === 0 && mode === "video" && (
              <video
                ref={bindLocalVideo}
                autoPlay
                muted
                playsInline
                className="absolute bottom-4 right-4 z-10 h-28 w-40 rounded-xl bg-background object-cover shadow-2xl border border-border sm:h-36 sm:w-52"
              />
            )}

            {/* Exactly one peer → the original 1:1 layout, unchanged. */}
            {solo && mode === "video" && (
              <video
                ref={(el) => bindRemoteVideo(solo[1], el)}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-contain"
              />
            )}
            {solo && mode === "voice" && (
              <div className="flex flex-col items-center gap-4">
                <div className="flex size-28 items-center justify-center rounded-full bg-primary/15 text-primary animate-pulse">
                  <Phone className="size-12" />
                </div>
                <p className="text-xs font-mono text-muted-foreground">
                  {connected ? (reconnecting ? "Reconnecting…" : "Voice Active") : "Calling..."}
                </p>
              </div>
            )}
            {solo && mode === "video" && (
              <video
                ref={bindLocalVideo}
                autoPlay
                muted
                playsInline
                className="absolute bottom-4 right-4 z-10 h-28 w-40 rounded-xl bg-background object-cover shadow-2xl border border-border sm:h-36 sm:w-52"
              />
            )}

            {/* Two or more peers → the group grid (self included). */}
            {peerRows.length >= 2 && (
              <div
                className="grid h-full w-full gap-2 p-1"
                style={{
                  gridTemplateColumns: `repeat(${Math.ceil(Math.sqrt(peerRows.length + 1))}, minmax(0, 1fr))`,
                }}
              >
                {peerRows.map(([peerId, entry]) => (
                  <div
                    key={peerId}
                    className="relative min-h-0 overflow-hidden rounded-xl border border-border bg-background"
                  >
                    {mode === "video" ? (
                      <video
                        ref={(el) => bindRemoteVideo(entry, el)}
                        autoPlay
                        playsInline
                        muted
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <div className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary sm:size-16">
                          <Phone className="size-6 sm:size-7" />
                        </div>
                      </div>
                    )}
                    {entry.name && (
                      <span className="absolute bottom-1.5 left-2 max-w-[calc(100%-1rem)] truncate rounded bg-background/70 px-1.5 py-0.5 text-[10px] text-foreground">
                        {entry.name}
                      </span>
                    )}
                  </div>
                ))}
                <div className="relative min-h-0 overflow-hidden rounded-xl border border-border bg-background">
                  {mode === "video" ? (
                    <video
                      ref={bindLocalVideo}
                      autoPlay
                      muted
                      playsInline
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <div className="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary sm:size-16">
                        <Phone className="size-6 sm:size-7" />
                      </div>
                    </div>
                  )}
                  <span className="absolute bottom-1.5 left-2 rounded bg-background/70 px-1.5 py-0.5 text-[10px] text-foreground">
                    You
                  </span>
                </div>
              </div>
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
