import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import {
  dismissKeyBackupNudge,
  KEY_BACKUP_DONE_EVENT,
  shouldShowKeyBackupNudge,
} from "@/lib/keyBackupNudge";
import { t } from "@/lib/i18n";

/**
 * One-time reminder to save the permanent key. Sits on the Spaces list
 * (desktop sidebar + mobile home) until the user taps "Later" or copies
 * the key / backup in Settings. The copy button itself is NOT here on
 * purpose: revealing the key is gated by the Settings reveal passcode.
 *
 * Starts hidden and flips on in an effect so SSR and the first client
 * render match (localStorage is unavailable on the server).
 */
export function KeyBackupNudge({
  onOpenSettings,
  className,
}: {
  onOpenSettings?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const sync = () => setShow(shouldShowKeyBackupNudge());
    sync();
    window.addEventListener(KEY_BACKUP_DONE_EVENT, sync);
    return () => window.removeEventListener(KEY_BACKUP_DONE_EVENT, sync);
  }, []);

  if (!show) return null;

  return (
    <div className={className}>
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
        <div className="flex items-start gap-2.5">
          <KeyRound className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-foreground">{t("nudge.title")}</p>
            <p className="mt-0.5 text-[0.6875rem] leading-snug text-muted-foreground">
              {t("nudge.body")}
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => onOpenSettings?.()}
                className="btn-press rounded-lg bg-primary px-2.5 py-1.5 text-[0.6875rem] font-bold text-primary-foreground hover:opacity-90"
              >
                {t("nudge.open")}
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissKeyBackupNudge();
                }}
                className="rounded-lg px-2.5 py-1.5 text-[0.6875rem] font-semibold text-muted-foreground hover:text-foreground hover:bg-secondary"
              >
                {t("nudge.later")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
