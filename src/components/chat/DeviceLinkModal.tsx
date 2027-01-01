import { useEffect, useRef, useState } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { QRCodeSVG } from "qrcode.react";
import { QrCode, X } from "lucide-react";
import { toast } from "sonner";
import { createDeviceLink, DeviceLinkError, type DeviceLinkSession } from "@/lib/deviceLink";
import { registerLinkedDevice } from "@/lib/linkedDevices";
import { restoreFromPermanentKey } from "@/lib/heymama";

type Props = {
  onClose: () => void;
};

type Phase = "creating" | "waiting" | "linking" | "expired" | "failed";

/**
 * The receiving side of the QR device link: shows a short-lived code, waits
 * for the phone to scan it, then runs the exact same restore path as typing
 * the permanent key. The code carries public material only — a link id and
 * an ephemeral public key (see deviceLink.ts).
 */
export function DeviceLinkModal({ onClose }: Props) {
  const [qr, setQr] = useState("");
  const [phase, setPhase] = useState<Phase>("creating");
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(120);
  // Bumped by "Try again" / "New code" to re-run the effect with a fresh session.
  const [attempt, setAttempt] = useState(0);
  const sessionRef = useRef<DeviceLinkSession | null>(null);

  useEffect(() => {
    let alive = true;
    let countdown = 0;
    sessionRef.current = null;
    setQr("");
    setPhase("creating");
    setError("");
    setSeconds(120);

    void (async () => {
      let session: DeviceLinkSession;
      try {
        session = await createDeviceLink();
      } catch (err) {
        if (!alive) return;
        setPhase("failed");
        setError(err instanceof Error ? err.message : "Couldn't create a link code.");
        return;
      }
      if (!alive) {
        session.cancel();
        return;
      }
      sessionRef.current = session;
      setQr(session.qr);
      setPhase("waiting");

      const startedAt = Date.now();
      countdown = window.setInterval(() => {
        setSeconds(Math.max(0, 120 - Math.floor((Date.now() - startedAt) / 1000)));
      }, 500);

      try {
        const { key, token } = await session.wait;
        window.clearInterval(countdown);
        if (!alive) return;
        setPhase("linking");
        const result = await restoreFromPermanentKey(key, token);
        if (!alive) return;
        if (result.success) {
          // Register this computer as a linked device so the phone can log it
          // out remotely (WhatsApp-style). Non-fatal: if registration fails the
          // restore still stands, the device just won't be remotely manageable.
          await registerLinkedDevice();
          if (!alive) return;
          toast.success("Device linked", { description: result.message });
          onClose();
        } else {
          setPhase("failed");
          setError(result.message || "Restore failed.");
        }
      } catch (err) {
        window.clearInterval(countdown);
        if (!alive) return;
        if (err instanceof DeviceLinkError && err.reason === "canceled") return;
        if (err instanceof DeviceLinkError && err.reason === "failed") {
          setPhase("failed");
          setError("That link code was tampered with. Generate a new one and rescan.");
          return;
        }
        setPhase("expired");
      }
    })();

    return () => {
      alive = false;
      window.clearInterval(countdown);
      sessionRef.current?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const mmss = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  // Escape closes — layered, so a confirm opened from here unwinds first.
  useEscapeClose(onClose);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Link this device with a QR code"
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex w-full items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <QrCode className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Link this device</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center text-center">
          {phase === "creating" && (
            <div className="flex h-56 w-full flex-col items-center justify-center gap-3">
              <span
                className="size-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary"
                role="status"
                aria-label="Creating link code"
              />
              <p className="text-xs text-muted-foreground">Creating a link code…</p>
            </div>
          )}

          {(phase === "waiting" || phase === "linking") && (
            <>
              <div className="flex flex-col items-center rounded-2xl border border-border bg-white p-4 shadow-inner">
                <QRCodeSVG value={qr} size={208} level="M" includeMargin title="Device link code" />
              </div>
              <p className="mt-3 text-xs font-semibold text-foreground">
                {phase === "linking" ? "Restoring your chats…" : "Scan with your phone"}
              </p>
              <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted-foreground">
                {phase === "linking"
                  ? "This only takes a moment."
                  : "On your phone: Settings → Link a computer → Scan QR code."}
              </p>
              {phase === "waiting" && (
                <p className="mt-2 font-mono text-[0.625rem] text-muted-foreground">
                  Code expires in {mmss}
                </p>
              )}
            </>
          )}

          {phase === "expired" && (
            <div className="flex h-56 w-full flex-col items-center justify-center gap-3">
              <QrCode className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-semibold">Code expired</p>
              <p className="text-xs text-muted-foreground">Link codes only live for 2 minutes.</p>
              <button
                type="button"
                onClick={() => setAttempt((a) => a + 1)}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
              >
                Generate new code
              </button>
            </div>
          )}

          {phase === "failed" && (
            <div className="flex h-56 w-full flex-col items-center justify-center gap-3">
              <QrCode className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-semibold">Link failed</p>
              <p className="max-w-[16rem] text-xs text-muted-foreground">{error}</p>
              <button
                type="button"
                onClick={() => setAttempt((a) => a + 1)}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
              >
                Try again
              </button>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-[0.625rem] leading-relaxed text-muted-foreground">
          Scanning links your account to this device. Only scan codes shown on a screen you trust.
        </p>
      </div>
    </div>
  );
}
