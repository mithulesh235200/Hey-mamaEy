import { useCallback, useEffect, useRef, useState } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { Camera, CameraOff, Link2, QrCode, X } from "lucide-react";
import { toast } from "sonner";
import jsQR from "jsqr";
import { parseLinkQr, sendIdentityToLink } from "@/lib/deviceLink";

type Props = {
  onClose: () => void;
};

type Phase = "starting" | "camera" | "confirm" | "sending" | "error";

/**
 * The sending side of the QR device link: points the camera at the code the
 * other device is showing, confirms, then ships this device's encrypted
 * identity to it (see deviceLink.ts). Camera stays on only while hunting
 * for a code — it is released before the confirm step and on every exit.
 */
export function ScanLinkModal({ onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const loopRef = useRef(0);
  const [phase, setPhase] = useState<Phase>("starting");
  const [error, setError] = useState("");
  const [scanned, setScanned] = useState("");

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
    setScanned("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setPhase("error");
      setError(
        "This browser can't open the camera. You can also restore with your permanent access key instead.",
      );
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
      // phones. Anything that isn't a HeyMamaEy link code is ignored — the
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
        if (code?.data && parseLinkQr(code.data)) {
          stopCamera();
          setScanned(code.data);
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

  const send = async () => {
    if (phase === "sending") return;
    setPhase("sending");
    try {
      await sendIdentityToLink(scanned);
      toast.success("Device linked", {
        description: "Your chats are opening on that device now.",
      });
      onClose();
    } catch (err) {
      setPhase("error");
      setError(err instanceof Error ? err.message : "Linking failed — try again.");
    }
  };

  // A send failure keeps `scanned`, so "Try again" retries the send; a
  // camera failure restarts the camera.
  const retry = () => {
    if (scanned) void send();
    else void startCamera();
  };

  // Escape closes — layered, so anything opened on top unwinds first.
  useEscapeClose(onClose);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm animate-in fade-in duration-200"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan a device link QR code"
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex w-full items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <Link2 className="size-5 text-primary" />
            <h3 className="text-sm font-bold">Link a computer</h3>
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
                    <QrCode className="size-7 text-primary" aria-hidden="true" />
                    <p className="text-sm font-semibold">Computer detected</p>
                    <p className="text-[0.6875rem] text-muted-foreground">
                      Linking gives that device access to your chats.
                    </p>
                  </>
                )}
                {phase === "sending" && (
                  <>
                    <span
                      className="size-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary"
                      role="status"
                      aria-label="Linking"
                    />
                    <p className="text-xs text-muted-foreground">Sending your chats…</p>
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
              Point your camera at the code shown on the other device.
            </p>
          )}

          <div className="mt-4 flex gap-2">
            {phase === "confirm" && (
              <>
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="flex-1 rounded-xl bg-secondary py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Scan again
                </button>
                <button
                  type="button"
                  onClick={() => void send()}
                  className="flex-1 rounded-xl bg-primary py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
                >
                  Link now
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
                  onClick={retry}
                  className="flex-1 rounded-xl bg-primary py-2.5 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
                >
                  Try again
                </button>
              </>
            )}
            {(phase === "starting" || phase === "sending") && (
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
          <Camera className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            Only scan codes you trust — scanning shares this device's account with the screen
            showing the code.
          </span>
        </p>
      </div>
    </div>
  );
}
