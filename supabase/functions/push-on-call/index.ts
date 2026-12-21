// Supabase Edge Function: push-on-call
// Body: { space_code, caller_id, call_id, mode }   (mode: "voice" | "video")
//
// Server-side ring for calls: the caller's client fires this ONCE when the
// call starts, so devices with the app FULLY CLOSED still get a
// "📞 incoming call" notification. Open tabs are covered by the in-app ring
// and its local notification — public/sw.js skips THIS push whenever a
// window of the app is in front, and both notifications share the tag
// `call-<callId>` so they can never stack into two; when the ring ends the
// app closes that tag, dismissing whichever of the two is showing.
//
// The payload mirrors push-on-message ({ title, body, space_code, tag }), so
// sw.js renders it unchanged and a tap deep-links into the room.
//
// Transports (both optional — each covers the tokens it is configured for):
//   Web Push (PWA / desktop / Android-installed web app): VAPID_PUBLIC_KEY,
//     VAPID_PRIVATE_KEY — fans out to push_tokens rows with platform='web'.
//   Android/iOS native: FCM_PROJECT_ID, FCM_SERVICE_ACCOUNT (service-account
//     JSON) — fans out to rows with any other platform value.
// Env secrets (supabase secrets set): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
//
// Auth: input validation + a per-caller rate limit — the app has no server
// sessions (same bar as dm-request). Only the blocklist filters recipients:
// muting a chat silences messages, NOT calls (the in-app ring behaves the
// same way). Delivery TTL is 45s: a ring nobody could answer in 45s is over
// (the caller gives up at 35s), so a stale "incoming call" never lands late.
//
// Deploy: supabase functions deploy push-on-call

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function b64urlBytes(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlJson(obj: unknown): string {
  return b64urlBytes(new TextEncoder().encode(JSON.stringify(obj)));
}

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s/g, "");
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer as ArrayBuffer;
}

async function fcmAccessToken(clientEmail: string, privateKey: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const unsigned =
    b64urlJson({ alg: "RS256", typ: "JWT" }) +
    "." +
    b64urlJson({
      iss: clientEmail,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    });
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    key,
    new TextEncoder().encode(unsigned),
  );
  const jwt = `${unsigned}.${b64urlBytes(new Uint8Array(sig))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`,
  });
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("FCM auth failed");
  return data.access_token;
}

const cleanId = (v: unknown): string => {
  const s = String(v ?? "")
    .trim()
    .toUpperCase();
  if (s.length < 3 || s.length > 64) return "";
  if (!/^[A-Z0-9][A-Z0-9-]*[A-Z0-9]$/.test(s)) return "";
  return s;
};

type TokenRow = {
  user_id: string;
  token: string;
  platform: string | null;
  /** People this device blocked: user ID -> blocked-at ms. */
  blocked_authors?: Record<string, number> | null;
};

/** Deletes a push token row whose endpoint is dead (404/410). Best-effort. */
async function dropStaleToken(
  supabaseUrl: string,
  serviceKey: string,
  row: TokenRow,
): Promise<void> {
  try {
    await fetch(
      `${supabaseUrl}/rest/v1/push_tokens?user_id=eq.${encodeURIComponent(row.user_id)}&token=eq.${encodeURIComponent(row.token)}`,
      {
        method: "DELETE",
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      },
    );
  } catch {
    /* next request retries */
  }
}

/** Per-caller rate limit: at most one ring push per window, so a
 *  misbehaving or hostile client can't flood a room's members. In-memory
 *  (per instance) — best-effort, exactly like the rest of this bar. */
const RATE_GAP_MS = 4_000;
const lastCallPushAt = new Map<string, number>();

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const PROJECT_ID = Deno.env.get("FCM_PROJECT_ID") || "";
    const SA_JSON = Deno.env.get("FCM_SERVICE_ACCOUNT") || "";
    const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY") || "";
    const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY") || "";
    if (!SUPABASE_URL || !SERVICE_KEY) {
      return json({ error: "Missing Supabase credentials" }, 500);
    }

    const hasFcm = Boolean(PROJECT_ID && SA_JSON);
    const hasWeb = Boolean(VAPID_PUBLIC && VAPID_PRIVATE);
    if (!hasFcm && !hasWeb) {
      // No transport configured: report an honest no-op instead of failing.
      console.error("No push transport configured: set VAPID_* and/or FCM_* secrets");
      return json({ sent: 0, fcm: 0, web: 0 });
    }

    const body = (await req.json()) as Record<string, unknown>;
    const spaceCode = String(body.space_code ?? "")
      .trim()
      .toUpperCase();
    const callerId = cleanId(body.caller_id);
    const callId = String(body.call_id ?? "").trim();
    const mode = body.mode === "voice" ? "voice" : body.mode === "video" ? "video" : "";
    if (!/^[A-Z0-9][A-Z0-9-]{2,62}$/.test(spaceCode)) {
      return json({ error: "space_code is required" }, 400);
    }
    if (!callerId) return json({ error: "caller_id is required" }, 400);
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{7,63}$/.test(callId)) {
      return json({ error: "call_id is required" }, 400);
    }
    if (!mode) return json({ error: "mode must be voice or video" }, 400);

    const now = Date.now();
    const last = lastCallPushAt.get(callerId) ?? 0;
    if (now - last < RATE_GAP_MS) return json({ sent: 0, rate_limited: true });
    if (lastCallPushAt.size > 500) lastCallPushAt.clear();
    lastCallPushAt.set(callerId, now);

    const headers = {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
    };

    // Room for the notification label and the tap-to-open deep link.
    const spaceRes = await fetch(
      `${SUPABASE_URL}/rest/v1/spaces?code=eq.${encodeURIComponent(spaceCode)}&select=id,code,name`,
      { headers },
    );
    const spaces = (await spaceRes.json()) as { id: string; code: string; name: string }[];
    const space = spaces[0];
    if (!space?.id) return json({ sent: 0, fcm: 0, web: 0 });

    // Tokens of room members except the caller (service role bypasses RLS).
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_space_push_tokens`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_space_id: space.id, p_exclude_user_id: callerId }),
    });
    const rows = (await rpcRes.json()) as TokenRow[];
    if (!Array.isArray(rows) || rows.length === 0) return json({ sent: 0, fcm: 0, web: 0 });

    // Only the blocklist applies to calls: muting a chat silences messages,
    // not calls (the in-app ring behaves the same way).
    const tokens = rows.filter((t) => !t.blocked_authors?.[callerId]);
    if (tokens.length === 0) return json({ sent: 0, fcm: 0, web: 0 });

    const label = mode === "voice" ? "voice" : "video";
    const title = `📞 Incoming ${label} call`;
    const note = (space.name || "HeyMamaEy").slice(0, 60);
    const tag = `call-${callId}`;
    const dataPayload = { space_code: space.code, tag };

    // ---- FCM (android / ios native tokens) ----
    let fcmSent = 0;
    if (hasFcm && tokens.some((t) => (t.platform ?? "android") !== "web")) {
      try {
        const sa = JSON.parse(SA_JSON) as { client_email: string; private_key: string };
        const accessToken = await fcmAccessToken(sa.client_email, sa.private_key);
        const results = await Promise.allSettled(
          tokens
            .filter((t) => (t.platform ?? "android") !== "web")
            .slice(0, 10)
            .map((t) =>
              fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT_ID}/messages:send`, {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${accessToken}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  message: {
                    token: t.token,
                    notification: { title, body: note },
                    data: dataPayload,
                    android: { priority: "high", ttl: "45s" },
                  },
                }),
              }),
            ),
        );
        fcmSent = results.filter((r) => r.status === "fulfilled" && r.value.ok).length;
      } catch {
        /* FCM down/misconfigured — web push below still runs */
      }
    }

    // ---- Web Push (PWA / installed web app, incl. Android browsers) ----
    let webSent = 0;
    const webTokens = tokens.filter((t) => t.platform === "web");
    if (hasWeb && webTokens.length > 0) {
      try {
        const webpush = await import("npm:web-push");
        const vapidDetails = {
          subject: "mailto:hello@heymamaey.app",
          publicKey: VAPID_PUBLIC,
          privateKey: VAPID_PRIVATE,
        };
        const payload = JSON.stringify({ title, body: note, space_code: space.code, tag });
        const results = await Promise.allSettled(
          webTokens.slice(0, 25).map(async (t): Promise<boolean> => {
            let subscription: PushSubscriptionJSON;
            try {
              subscription = JSON.parse(t.token) as PushSubscriptionJSON;
            } catch {
              await dropStaleToken(SUPABASE_URL, SERVICE_KEY, t);
              return false;
            }
            if (!subscription?.endpoint) {
              await dropStaleToken(SUPABASE_URL, SERVICE_KEY, t);
              return false;
            }
            try {
              await webpush.sendNotification(subscription, payload, {
                vapidDetails,
                // 45s ring window — never deliver a stale call notice late.
                TTL: 45,
                headers: {},
              });
              return true;
            } catch (e) {
              // 404/410 = endpoint gone (browser reset the subscription).
              const status = (e as { statusCode?: number }).statusCode;
              if (status === 404 || status === 410) {
                await dropStaleToken(SUPABASE_URL, SERVICE_KEY, t);
              }
              return false;
            }
          }),
        );
        webSent = results.filter((r) => r.status === "fulfilled" && r.value === true).length;
      } catch {
        /* web-push unavailable — FCM above still ran */
      }
    }

    return json({ sent: fcmSent + webSent, fcm: fcmSent, web: webSent });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "unknown" }, 500);
  }
});
