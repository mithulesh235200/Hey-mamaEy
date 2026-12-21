// App-wide call ringing: the global overlay (any screen) and the in-chat
// call UI hand off through this tiny module — no React context needed.

/**
 * Armed by the global overlay's Answer tap: the callId the in-chat
 * InAppCall should accept by itself as soon as it mounts and hears the
 * caller's retransmitted offer — so the user never sees a second
 * Decline/Answer card. Expires after 20s so a stale arm can never
 * auto-accept a much later call.
 */
let pendingAccept: { callId: string; at: number } | null = null;

export function setPendingCallAccept(callId: string): void {
  pendingAccept = { callId, at: Date.now() };
}

/** Consume the armed accept for this callId (true = accept it now). */
export function takePendingCallAccept(callId: string): boolean {
  if (!pendingAccept || pendingAccept.callId !== callId) return false;
  if (Date.now() - pendingAccept.at > 20_000) {
    pendingAccept = null;
    return false;
  }
  pendingAccept = null;
  return true;
}

/**
 * True while any in-chat call UI is up (active call OR ringing): the
 * global overlay must not stack a second ring on top of it.
 */
let callActive = false;

export function setCallActive(active: boolean): void {
  callActive = active;
}

export function isCallActive(): boolean {
  return callActive;
}
