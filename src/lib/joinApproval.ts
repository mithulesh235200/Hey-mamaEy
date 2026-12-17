// Gap #9: approval to join.
//
// Two sides live here:
//  - REQUESTER: a device-local pending list (`heymamaey.joinpending.v1`)
//    plus a poll that auto-joins the moment the host approves — mirroring
//    dmRequests.ts (poll → status → action) and chatLock.ts (event-backed
//    hook, no React import at module scope).
//  - OWNER: thin wrappers over the list/respond RPCs; the UI that renders
//    them lives in ChatPanel's "Room access" strip.
//
// The server gate itself is in get_space_by_code (SPACE_JOIN_PENDING on
// p_check_join) — see supabase/migrations/20261217000000_join_approval.sql.

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { t } from "@/lib/i18n";

export type PendingJoin = {
  code: string;
  name: string;
  state: "pending" | "declined";
  requestedAt: number;
};

export type JoinRequestRow = {
  userId: string;
  displayName: string;
  requestedAt: number;
};

export type JoinStatus = "none" | "pending" | "approved" | "declined" | "error";
export type RequestOutcome = "approved" | "pending" | "failed";

const STORAGE_KEY = "heymamaey.joinpending.v1";
const CHANGE_EVENT = "heymamaey.join-approval-change";
const POLL_MS = 6000;

function readList(): PendingJoin[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const out: PendingJoin[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const p = item as Partial<PendingJoin>;
      if (typeof p.code !== "string" || !p.code) continue;
      out.push({
        code: p.code,
        name: typeof p.name === "string" && p.name ? p.name : p.code,
        state: p.state === "declined" ? "declined" : "pending",
        requestedAt: typeof p.requestedAt === "number" ? p.requestedAt : Date.now(),
      });
    }
    return out;
  } catch {
    return []; /* storage blocked or junk — start clean */
  }
}

let pending: PendingJoin[] = readList();

function emit(): void {
  try {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    /* no DOM (SSR) */
  }
}

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pending));
  } catch {
    /* storage blocked — this session still tracks it in memory */
  }
  emit();
}

/** Reactive view of MY pending join requests (Sidebar + MobileHome rows). */
export function usePendingJoins(): PendingJoin[] {
  const [list, setList] = useState<PendingJoin[]>(pending);
  useEffect(() => {
    const sync = () => setList(pending);
    window.addEventListener(CHANGE_EVENT, sync);
    sync();
    return () => window.removeEventListener(CHANGE_EVENT, sync);
  }, []);
  return list;
}

export function removePendingJoin(code: string): void {
  if (!pending.some((p) => p.code === code)) return;
  pending = pending.filter((p) => p.code !== code);
  save();
}

/**
 * Ask the host to let me in after joinSpace raised SPACE_JOIN_PENDING.
 * The password (when the room has one) was already validated by that failed
 * join — cache it here so the auto-join after approval can use it.
 * Returns "approved" when no approval was needed after all (owner/member/
 * switch off) so the caller can simply join again.
 */
export async function requestApproval(
  code: string,
  displayName: string,
  password = "",
): Promise<RequestOutcome> {
  try {
    const hm = await import("./heymama");
    const me = hm.store.get().userId;
    if (!me) return "failed";
    const { normalizeSpaceCode } = await import("./spaceCode");
    const normalized = normalizeSpaceCode(code);
    if (!normalized) return "failed";
    const { hashRoomPassword, setRoomPassword } = await import("./roomCrypto");
    const pw = (password ?? "").trim();
    if (pw) setRoomPassword(normalized, pw);
    const p_password_hash = pw ? await hashRoomPassword(pw) : null;
    const { data, error } = await supabase.rpc("request_join", {
      p_code: normalized,
      p_user_id: me,
      p_display_name: (displayName ?? "").trim().slice(0, 40),
      ...(p_password_hash !== null && { p_password_hash }),
    });
    if (error || data == null) return "failed";
    const row = (Array.isArray(data) ? data[0] : data) as {
      join_status?: string | null;
      space_name?: string | null;
    } | null;
    const status = row?.join_status;
    if (status !== "approved" && status !== "pending") return "failed";
    if (status === "pending") {
      pending = [
        ...pending.filter((p) => p.code !== normalized),
        {
          code: normalized,
          name: row?.space_name || normalized,
          state: "pending",
          requestedAt: Date.now(),
        },
      ];
      save();
    } else {
      removePendingJoin(normalized); // nothing to wait for — caller joins now
    }
    return status;
  } catch {
    return "failed";
  }
}

/** My current status for a room (owner side never needs this). */
export async function getJoinStatus(code: string): Promise<JoinStatus> {
  try {
    const hm = await import("./heymama");
    const me = hm.store.get().userId;
    if (!me) return "error";
    const { data, error } = await supabase.rpc("get_join_status", {
      p_code: code,
      p_user_id: me,
    });
    if (error) return "error";
    const status = String(data ?? "none");
    if (
      status === "pending" ||
      status === "approved" ||
      status === "declined" ||
      status === "none"
    ) {
      return status;
    }
    return "error";
  } catch {
    return "error";
  }
}

/* ------------------------------ owner side ------------------------------ */

/** Pending join requests for MY room (owner-gated server-side). */
export async function listJoinRequests(code: string, ownerId: string): Promise<JoinRequestRow[]> {
  try {
    const { data, error } = await supabase.rpc("list_join_requests", {
      p_code: code,
      p_owner_id: ownerId,
    });
    if (error || data == null) return [];
    const rows = Array.isArray(data) ? data : [];
    const out: JoinRequestRow[] = [];
    for (const item of rows as Record<string, unknown>[]) {
      const userId = String(item["user_id"] ?? "");
      if (!userId) continue;
      out.push({
        userId,
        displayName: String(item["display_name"] ?? "").slice(0, 40),
        requestedAt: Date.parse(String(item["requested_at"] ?? "")) || Date.now(),
      });
    }
    return out;
  } catch {
    return []; /* offline — caller keeps its last list */
  }
}

/** Approve or decline one waiting user (signed admin ticket, like kick). */
export async function respondJoinRequest(
  code: string,
  ownerId: string,
  targetUserId: string,
  accept: boolean,
): Promise<boolean> {
  try {
    const { requestAdminTicket } = await import("./identity");
    let p_ticket: string | null = null;
    try {
      p_ticket = await requestAdminTicket("respond_join", code, ownerId);
    } catch {
      p_ticket = null; /* RPC then fails with ADMIN_TICKET_REQUIRED */
    }
    const { data, error } = await supabase.rpc("respond_join_request", {
      p_code: code,
      p_owner_id: ownerId,
      p_target_user_id: targetUserId,
      p_accept: accept,
      ...(p_ticket !== null && { p_ticket }),
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

/* --------------------------- approval poller --------------------------- */

let pollStarted = false;

async function joinAfterApproval(code: string, fallbackName: string): Promise<void> {
  try {
    const hm = await import("./heymama");
    // Remember where the user was: a background approval must not yank them
    // out of the chat they are currently reading.
    const prevActive = hm.store.get().activeSpaceId ?? undefined;
    // joinSpace falls back to the cached room password we saved at request
    // time, so no password argument is needed here.
    const space = await hm.joinSpace(code);
    if (!space || !space.id) return;
    hm.markSpaceAsRead(space.id);
    toast.success(t("ap.joinedToast").replace("{name}", space.name || fallbackName));
    if (prevActive && prevActive !== space.id) hm.setActiveSpace(prevActive);
  } catch {
    /* Raced back to pending (or offline) — the next tick retries. */
  }
}

/**
 * Watch my pending requests: "declined"/"gone" flip the local card, and the
 * moment the host approves, join for real. Started once from the app root.
 * Returns a cleanup function (no-op on the server).
 */
export function startJoinApprovalPoll(): () => void {
  if (typeof window === "undefined" || pollStarted) return () => undefined;
  pollStarted = true;
  let busy = false;

  const tick = async () => {
    if (busy) return;
    const waiting = pending.filter((p) => p.state === "pending");
    if (waiting.length === 0) return;
    busy = true;
    try {
      for (const p of [...waiting]) {
        const status = await getJoinStatus(p.code);
        if (status === "approved") {
          await joinAfterApproval(p.code, p.name);
        } else if (status === "declined") {
          if (pending.some((x) => x.code === p.code && x.state === "pending")) {
            pending = pending.map((x) => (x.code === p.code ? { ...x, state: "declined" } : x));
            save();
            toast.info(t("ap.declined"), { description: p.name });
          }
        } else if (status === "none") {
          // Space deleted (or expired) while we waited — nothing to join.
          pending = pending.filter((x) => x.code !== p.code);
          save();
          toast.info(t("ap.gone"), { description: p.name });
        }
        // "pending" / "error": keep waiting.
      }
    } finally {
      busy = false;
    }
  };

  const timer = window.setInterval(() => void tick(), POLL_MS);
  return () => {
    window.clearInterval(timer);
    pollStarted = false;
  };
}
