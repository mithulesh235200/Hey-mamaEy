import { useEffect, useRef, useState } from "react";
import { CloudDownload, Download, FileIcon, HardDrive, ShieldCheck, Zap } from "lucide-react";
import { toast } from "sonner";
import { Message } from "@/lib/heymama";
import { saveAttachmentToDevice } from "@/lib/attachments";
import {
  createP2PReceiver,
  getActiveP2PReceiver,
  getActiveP2PSender,
  P2PProgressInfo,
} from "@/lib/p2p-file";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function P2PFileBubble({
  message,
  currentUserId,
}: {
  message: Message;
  currentUserId: string;
}) {
  const isSender = message.authorId === currentUserId;
  const transferId = message.p2pTransferId || message.id;
  const fileName = message.p2pFileName || message.fileName || "P2P_File";
  const fileSize = message.p2pFileSize || message.fileSize || 0;
  // Server-side backup copy (hybrid reliability). Present when the sender's
  // file fit the upload limit — works even if the sender went offline.
  const backupUrl = message.dataUrl;
  const hasBackup = Boolean(backupUrl);

  const [progress, setProgress] = useState<P2PProgressInfo>({
    transferId,
    status: "idle",
    bytesTransferred: 0,
    totalBytes: fileSize,
    percentage: 0,
    speedMbps: 0,
    fileName,
  });
  const [savingBackup, setSavingBackup] = useState(false);
  const [savingLocal, setSavingLocal] = useState(false);
  const extraSubRef = useRef<(() => void) | null>(null);
  const [acceptBusy, setAcceptBusy] = useState(false);

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    if (isSender) {
      const active = getActiveP2PSender(transferId);
      if (active) {
        unsubscribe = active.subscribe(setProgress);
      }
    } else {
      const active = getActiveP2PReceiver(transferId);
      if (active) {
        unsubscribe = active.subscribe(setProgress);
      }
    }

    return () => {
      if (unsubscribe) unsubscribe();
      if (extraSubRef.current) {
        extraSubRef.current();
        extraSubRef.current = null;
      }
    };
  }, [transferId, isSender]);

  const handleStartReceive = () => {
    if (acceptBusy) return;
    setAcceptBusy(true);
    try {
      const receiver = createP2PReceiver(transferId, currentUserId);
      if (extraSubRef.current) extraSubRef.current();
      extraSubRef.current = receiver.subscribe(setProgress);
      void receiver.start().finally(() => setAcceptBusy(false));
    } catch {
      setAcceptBusy(false);
    }
  };

  const handleDownload = async () => {
    if (!progress.blobUrl || savingLocal) return;
    setSavingLocal(true);
    try {
      // Same path as every other save in the app: the blob is same-origin so
      // the browser honours the name, and the saver now also fixes the
      // extension from the real MIME and refuses a 0-byte stub.
      const result = await saveAttachmentToDevice(progress.blobUrl, fileName);
      if (result.ok) {
        if (!result.shared) toast.success("Saved to your device!");
      } else {
        toast.error("Couldn't save the file", {
          description: result.error || "Try again once the transfer finishes.",
        });
      }
    } finally {
      setSavingLocal(false);
    }
  };

  // Revoke object URLs on unmount / transfer switch to avoid blob memory leaks.
  useEffect(() => {
    return () => {
      try {
        if (progress.blobUrl?.startsWith("blob:")) URL.revokeObjectURL(progress.blobUrl);
      } catch {
        /* ignore */
      }
    };
  }, [progress.blobUrl]);

  const handleBackupDownload = async () => {
    if (!backupUrl || savingBackup) return;
    setSavingBackup(true);
    try {
      const result = await saveAttachmentToDevice(backupUrl, fileName);
      if (result.ok) {
        if (!result.shared) toast.success("Saved to your device!");
      } else {
        toast.error("Couldn't save the file", {
          description: result.error || "Try again — or long-press the file and choose Save.",
        });
      }
    } finally {
      setSavingBackup(false);
    }
  };

  const showWaitingForReceiver =
    isSender && (progress.status === "idle" || progress.status === "connecting");
  const p2pFailed = progress.status === "failed" || progress.status === "cancelled";

  return (
    <div className="my-1.5 w-full max-w-sm rounded-2xl border border-emerald-500/30 bg-card/95 p-3.5 shadow-lg backdrop-blur-md transition-all">
      {/* Header Badge */}
      <div className="mb-2.5 flex items-center justify-between border-b border-emerald-500/20 pb-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <Zap className="h-4 w-4 animate-pulse fill-emerald-400" />
          <span>WebRTC P2P Direct</span>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[0.625rem] font-semibold text-emerald-400">
          <ShieldCheck className="h-3 w-3" />
          <span>{hasBackup ? "P2P + Backup" : "Zero Server Storage"}</span>
        </div>
      </div>

      {/* File Info */}
      <div className="mb-3 flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
          <FileIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-foreground" title={fileName}>
            {fileName}
          </p>
          <div className="flex items-center gap-2 text-[0.6875rem] text-muted-foreground">
            <span>{formatBytes(fileSize)}</span>
            <span>•</span>
            <span className="flex items-center gap-1">
              <HardDrive className="h-3 w-3" />
              {isSender ? "Sender (You)" : `From ${message.authorName}`}
            </span>
          </div>
        </div>
      </div>

      {/* Progress Bar & Status */}
      {(progress.status === "transferring" || progress.status === "connecting") && (
        <div className="mb-3 space-y-1.5">
          <div className="flex items-center justify-between text-[0.6875rem] font-medium text-foreground">
            <span>
              {progress.status === "connecting"
                ? "Establishing WebRTC Peer Stream..."
                : `Streaming: ${progress.percentage}%`}
            </span>
            {progress.speedMbps > 0 && (
              <span className="font-mono text-emerald-400">{progress.speedMbps} MB/s</span>
            )}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-950/40 p-0.5 border border-emerald-500/30">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300 shadow-sm shadow-emerald-500/50"
              style={{ width: `${progress.percentage}%` }}
            />
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-2 flex flex-col gap-2">
        {showWaitingForReceiver && (
          <div className="w-full rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-2 py-1.5 text-center text-[0.6875rem] font-semibold text-emerald-300">
            ⏳ Waiting for receiver to accept…
            <span className="mt-0.5 block font-normal text-emerald-200/80">
              {hasBackup
                ? "Backup copy is already saved — they can download even if you leave."
                : "Keep this tab open until they accept, or the file is lost."}
            </span>
          </div>
        )}

        {!isSender && progress.status === "idle" && (
          <button
            type="button"
            onClick={handleStartReceive}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-md hover:from-emerald-500 hover:to-teal-500 transition-all active:scale-[0.98]"
          >
            <Download className="h-4 w-4" />
            <span>Accept & Stream P2P File</span>
          </button>
        )}

        {!isSender && progress.status === "completed" && progress.blobUrl && (
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={savingLocal}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-emerald-950 shadow-md hover:bg-emerald-400 transition-all active:scale-[0.98] disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            <span>{savingLocal ? "Saving…" : "Save P2P File to Device"}</span>
          </button>
        )}

        {isSender && progress.status === "completed" && (
          <div className="w-full text-center text-[0.6875rem] font-semibold text-emerald-400 bg-emerald-500/10 rounded-xl py-1.5 border border-emerald-500/20">
            ✓ File Streamed Direct to Peer
          </div>
        )}

        {p2pFailed && (
          <div className="w-full text-center text-[0.6875rem] font-semibold text-rose-400 bg-rose-500/10 rounded-xl px-2 py-1.5 border border-rose-500/20 break-words">
            ⚠{" "}
            {hasBackup
              ? `${progress.error || "Sender offline"} — use the saved copy below.`
              : progress.error || "Transfer Failed / Peer Disconnected"}
            {!hasBackup && !isSender && (
              <span className="mt-0.5 block font-normal text-rose-300/90">
                The sender left or is unreachable. Ask them to keep the chat open and resend.
              </span>
            )}
          </div>
        )}

        {/* Server backup copy: works even when the sender has left the page. */}
        {hasBackup && progress.status !== "completed" && (
          <button
            type="button"
            onClick={() => void handleBackupDownload()}
            disabled={savingBackup}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-bold text-sky-300 shadow-sm hover:bg-sky-500/20 transition-all active:scale-[0.98] disabled:opacity-60"
          >
            <CloudDownload className="h-4 w-4" />
            <span>
              {savingBackup
                ? "Saving backup copy…"
                : isSender
                  ? "Download backup copy (server)"
                  : p2pFailed || progress.status === "idle"
                    ? "Download saved copy — sender offline OK"
                    : "Download saved copy (server)"}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
