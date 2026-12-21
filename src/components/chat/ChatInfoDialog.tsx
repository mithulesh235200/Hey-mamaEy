// WhatsApp-style chat info screen: identity + encryption details, shared
// media, the member roster and the chat-level actions (mute, share,
// export, clear, block) in ONE place instead of scattered header menus.
import { useEffect } from "react";
import { toast } from "sonner";
import {
  Ban,
  Eraser,
  FileDown,
  Hash,
  Image as ImageIcon,
  Share2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { lastSeenLabel } from "@/lib/lastSeen";
import { t } from "@/lib/i18n";

export function ChatInfoDialog({
  open,
  onClose,
  title,
  code,
  hasPassword,
  photo,
  members,
  mediaCount,
  muted,
  directPartner,
  blocked,
  about,
  onViewMedia,
  onMuteToggle,
  onExport,
  onShare,
  onClearChat,
  onBlockToggle,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  code: string;
  hasPassword: boolean;
  photo: string | null;
  /** Other people who have spoken or are present — never includes me. */
  members: Array<{ userId: string; name: string; online?: boolean; lastSeenAt?: number }>;
  /** Photos + videos already in this chat (drives the media row). */
  mediaCount: number;
  muted: boolean;
  /** The single other person in a 1:1-style room — powers Block/Unblock. */
  directPartner: { userId: string; name: string } | null;
  blocked: boolean;
  /** The partner's synced About line — shown under the title in 1:1 rooms. */
  about?: string | null;
  onViewMedia: () => void;
  onMuteToggle: () => void;
  onExport: () => void;
  onShare: () => void;
  onClearChat: () => void;
  onBlockToggle: () => void;
}) {
  // Escape closes the dialog (the app's global Escape chain only touches
  // ChatPanel-owned overlays, so this modal handles its own).
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success("Chat code copied");
    } catch {
      toast.error("Couldn't copy the chat code");
    }
  };

  const row =
    "flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-secondary";
  const dangerRow = `${row} text-destructive hover:bg-destructive/10`;

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chat info"
        className="thin-scroll max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card px-4 py-3">
          <h2 className="text-sm font-semibold">{t("info.title")}</h2>
          <button type="button" onClick={onClose} aria-label="Close chat info">
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>

        {/* Identity + encryption details */}
        <div className="flex flex-col items-center gap-1.5 px-4 pt-5 pb-4 text-center">
          <span className="flex size-20 items-center justify-center overflow-hidden rounded-full border border-border bg-secondary">
            {photo ? (
              <img src={photo} alt="" className="size-full object-cover" />
            ) : (
              <Hash className="size-8 text-primary" aria-hidden="true" />
            )}
          </span>
          <p className="text-base font-bold text-foreground">{title}</p>
          {about && (
            <p className="max-w-[36ch] whitespace-pre-wrap break-words text-xs text-muted-foreground">
              {about}
            </p>
          )}
          <button
            type="button"
            onClick={() => void copyCode()}
            title={t("info.copyCode")}
            className="rounded-full bg-primary/10 px-2.5 py-1 font-mono text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
          >
            {code}
          </button>
          <div className="flex flex-wrap justify-center gap-1.5 pt-0.5">
            <span className="whitespace-nowrap rounded-full bg-emerald-500/15 px-2 py-0.5 text-[0.625rem] font-semibold text-emerald-400">
              {t("info.e2e")}
            </span>
            {hasPassword && (
              <span className="whitespace-nowrap rounded-full bg-amber-500/15 px-2 py-0.5 text-[0.625rem] font-semibold text-amber-400">
                {t("info.pwBadge")}
              </span>
            )}
          </div>
          <p className="max-w-[36ch] pt-1 text-[0.6875rem] leading-snug text-muted-foreground">
            {t("info.encNote")}
          </p>
        </div>

        {/* Shared media */}
        <div className="border-t border-border px-3 py-3">
          <p className="px-1 pb-1 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
            {t("info.media")}
          </p>
          <button type="button" onClick={onViewMedia} className={row}>
            <ImageIcon className="size-4 shrink-0 text-sky-400" aria-hidden="true" />
            <span className="flex-1 text-left">{t("info.sharedMedia")}</span>
            <span className="text-xs text-muted-foreground">{mediaCount}</span>
          </button>
        </div>

        {/* Members: me + everyone who has spoken or is present */}
        <div className="border-t border-border px-3 py-3">
          <p className="px-1 pb-1 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
            {t("info.members").replace("{n}", String(members.length + 1))}
          </p>
          <div className="space-y-1">
            <div className={row}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                Y
              </span>
              <span className="min-w-0 flex-1 truncate">
                {t("info.you")}
                <span className="ml-1.5 text-[0.625rem] font-normal text-muted-foreground">
                  {t("info.thisDevice")}
                </span>
              </span>
            </div>
            {members.map((m) => (
              <div key={m.userId} className={row}>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold text-foreground">
                  {m.name.charAt(0).toUpperCase() || "?"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.name}</span>
                  {(m.online || typeof m.lastSeenAt === "number") && (
                    <span
                      className={`block text-[0.625rem] font-normal ${
                        m.online ? "text-emerald-400" : "text-muted-foreground"
                      }`}
                    >
                      {m.online
                        ? t("info.online")
                        : typeof m.lastSeenAt === "number"
                          ? lastSeenLabel(m.lastSeenAt)
                          : ""}
                    </span>
                  )}
                </span>
              </div>
            ))}
            {members.length === 0 && (
              <p className="px-1 pt-1 text-xs text-muted-foreground">{t("info.onlyYou")}</p>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="border-t border-border px-3 py-3">
          <p className="px-1 pb-1 text-[0.625rem] font-bold uppercase tracking-wider text-muted-foreground">
            {t("info.actions")}
          </p>
          <div className="space-y-1">
            <button type="button" onClick={onMuteToggle} className={row}>
              {muted ? (
                <VolumeX className="size-4 shrink-0 text-destructive" aria-hidden="true" />
              ) : (
                <Volume2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className="flex-1 text-left">{muted ? t("info.unmute") : t("info.mute")}</span>
            </button>
            <button type="button" onClick={onShare} className={row}>
              <Share2 className="size-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span className="flex-1 text-left">{t("info.shareChat")}</span>
            </button>
            <button type="button" onClick={onExport} className={row}>
              <FileDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="flex-1 text-left">{t("info.export")}</span>
            </button>
            <button type="button" onClick={onClearChat} className={dangerRow}>
              <Eraser className="size-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 text-left">{t("info.clearForMe")}</span>
            </button>
            {directPartner && (
              <button type="button" onClick={onBlockToggle} className={blocked ? row : dangerRow}>
                <Ban className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">
                  {blocked
                    ? t("info.unblock").replace("{name}", directPartner.name)
                    : t("info.block").replace("{name}", directPartner.name)}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
