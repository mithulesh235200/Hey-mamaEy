import { QRCodeSVG } from "qrcode.react";
import { Copy, QrCode, X } from "lucide-react";
import { toast } from "sonner";
import { friendQrPayload } from "@/lib/contacts";
import { useEscapeClose } from "@/lib/a11y";

type Props = {
  userId: string;
  onClose: () => void;
};

/**
 * "My QR" — shows your identity as a scannable code so a friend can add
 * you without typing anything. Carries only your public identity code
 * (see friendQrPayload); the friend's side does the adding.
 */
export function FriendQrModal({ userId, onClose }: Props) {
  const payload = friendQrPayload(userId);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      toast.success("Your code copied — share it once with friends");
    } catch {
      toast.error("Couldn't copy — select it manually");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/85 p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your add-friend QR code"
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <QrCode className="size-5 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-bold">My QR code</h3>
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
          <div className="flex flex-col items-center rounded-2xl border border-border bg-white p-4 shadow-inner">
            <QRCodeSVG
              value={payload}
              size={200}
              level="M"
              includeMargin
              title="My add-friend code"
            />
          </div>
          <p className="mt-3 font-mono text-xs font-semibold tracking-widest text-foreground">
            {userId}
          </p>
          <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted-foreground">
            Ask your friend to open People, tap <span className="font-semibold">Scan</span>, and
            point their camera at this code.
          </p>
          <button
            type="button"
            onClick={() => void copyCode()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-secondary px-4 py-2 text-xs font-semibold text-secondary-foreground transition-colors hover:text-foreground"
          >
            <Copy className="size-3.5" aria-hidden="true" /> Copy my code
          </button>
        </div>

        <p className="mt-4 text-center text-[0.625rem] leading-relaxed text-muted-foreground">
          This code only says who you are — scanning adds you as a friend, nothing more.
        </p>
      </div>
    </div>
  );
}
