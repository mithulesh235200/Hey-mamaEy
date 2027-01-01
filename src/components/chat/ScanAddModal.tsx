import { useCallback, useEffect, useRef, useState } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { Camera, CameraOff, Check, QrCode, ScanLine, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import jsQR from "jsqr";
import { addContact, parseFriendQr } from "@/lib/contacts";

type Props = {
  userId: string;
  onClose: () => void;
};

type Phase = "starting" | "camera" | "confirm" | "error";

/**
 * QR quick-add: point the camera at a friend's "My QR" code, give them a
 * nickname, done — no typing their identity code. Only HME-ADD1 payloads
 * are accepted (a device-link QR pointed here is ignored). The camera is
 * released the moment a code is found and on every exit.
 */
export function ScanAddModal({ userId, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef(0);
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState("");
  const [scannedId, setScannedId] = useState("");
  const [nickname, setNickname] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const stopCamera = useCallback(() => {
    window.clearInterval(loopRef.current);
    loopRef.current = 0;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setPhase("starting");
    setError("");
    setScannedId("");
    setNickname("");
    setFormError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setPhase("error");
      setError("This browser can't open the camera. Ask your friend to scan YOUR code instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      video.srcObject = stream;
      await video.play();
      setPhase("camera");

      // Decode loop: frames are downscaled first so jsQR stays cheap on
      // phones. Anything that isn't an add-friend code is ignored — the
      // user can point this at any QR without consequence.
      const canvas = document.createElement("canvas");
      loopRef.current = window.setInterval(() => {
        const v = videoRef.current;
        if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
        const scale = Math.min(1, 480 / v.videoWidth);
        canvas.width = Math.round(v.videoWidth * scale);
        canvas.height = Math.round(v.videoHeight * scale);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(frame.data, frame.width, frame.height, {
          inversionAttempts: "dontInvert",
        });
        const friendId = code?.data ? parseFriendQr(code.data) : null;
        if (friendId) {
          stopCamera();
          setScannedId(friendId);
          setPhase("confirm");
        }
      }, 150);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      setPhase("error");
      if (name === "NotAllowedError" || name === "SecurityError") {
        setError(
          "Camera permission was denied. Allow camera access for this site, then try again.",
        );
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setError("No usable camera was found on this device.");
      } else {
        setError("Couldn't open the camera. Close anything else using it, then try again.");
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    void startCamera();
    return stopCamera;
  }, [startCamera, stopCamera]);

  const handleAdd = () => {
    if (busy || !scannedId) return;
    setBusy(true);
    try {
      const res = addContact(scannedId, nickname, userId);
      if (!res.ok) {
        setFormError(res.error ?? "Couldn't add this friend.");
        return;
      }
      toast.success(`Added ${nickname.trim()}`, {
        description: "Find them under People — tap Chat to start.",
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  // Escape closes — layered, so anything opened on top unwinds first.
  useEscapeClose(onClose);

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan a friend's QR code"
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex w-full items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <ScanLine className="size-5 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-bold">Scan to add</h3>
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

        <div className="mt-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-border bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${phase === "camera" ? "" : "opacity-0"}`}
            />
            {phase !== "camera" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-background/90 p-4 text-center">
                {phase === "starting" && (
                  <>
                    <span
                      className="size-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary"
                      role="status"
                      aria-label="Opening camera"
                    />
                    <p className="text-xs text-muted-foreground">Opening camera…</p>
                  </>
                )}
                {phase === "confirm" && (
                  <>
                    <UserPlus className="size-7 text-primary" aria-hidden="true" />
                    <p className="text-sm font-semibold">Friend found</p>
                    <p className="font-mono text-[0.6875rem] tracking-wider text-muted-foreground">
                      {scannedId}
                    </p>
                  </>
                )}
                {phase === "error" && (
                  <>
                    <CameraOff className="size-7 text-muted-foreground" aria-hidden="true" />
                    <p className="max-w-[16rem] text-xs text-muted-foreground">{error}</p>
                  </>
                )}
              </div>
            )}
          </div>

          {phase === "camera" && (
            <p className="mt-3 text-center text-[0.6875rem] text-muted-foreground">
              Point your camera at the code on their screen.
            </p>
          )}

          {phase === "confirm" && (
            <div className="mt-3 space-y-2">
              <label
                htmlFor="scan-add-nickname"
                className="text-[0.625rem] font-semibold uppercase tracking-wider text-muted-foreground"
              >
                Nickname for them
              </label>
              <input
                id="scan-add-nickname"
                value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value);
                  setFormError("");
                }}
                onKeyDown={(event) => event.key === "Enter" && handleAdd()}
                placeholder="e.g. Amma"
                maxLength={40}
                autoComplete="off"
                autoFocus
                className="w-full rounded-xl bg-background px-3 py-2.5 text-sm outline-none ring-1 ring-input focus:ring-accent"
              />
              {formError && <p className="text-[0.6875rem] text-destructive">{formError}</p>}
            </div>
          )}

          <div className="mt-4 flex gap-2">
            {phase === "confirm" && (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  disabled={busy}
                  className="flex-1 rounded-xl bg-secondary py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  Scan again
                </button>
                <button
                  type="button"
                  onClick={handleAdd}
                  disabled={busy}
                  className="flex-1 rounded-xl bg-primary py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  <Check className="mr-1 inline size-3.5" aria-hidden="true" /> Add friend
                </button>
              </>
            )}
            {phase === "error" && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-xl bg-secondary py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="flex-1 rounded-xl bg-primary py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
                >
                  Try again
                </button>
              </>
            )}
            {(phase === "starting" || phase === "camera") && (
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-secondary py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        <p className="mt-4 flex items-start gap-1.5 text-[0.625rem] leading-relaxed text-muted-foreground">
          <QrCode className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>Only scan codes you trust — the code shows that person&apos;s identity.</span>
        </p>
      </div>
    </div>
  );
}
