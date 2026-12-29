// People: friends list by Unique Identity Code (WhatsApp-like, no phone number).
// Add a friend once with their code, then chat without sharing space links.
// Two variants: "desktop" (Sidebar tailwind) and "mobile" (mobile-* classes).

import { Suspense, lazy, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Inbox,
  MessageCircle,
  Pencil,
  QrCode,
  ScanLine,
  Send,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  addContact,
  chatTitleFor,
  linkContactSpace,
  openDirectChat,
  removeContact,
  renameContact,
  sendDmRequestPush,
  sendFriendInvite,
  useContacts,
  type Contact,
} from "@/lib/contacts";
import { useContactPhotos } from "@/lib/contactPhotos";
import { fetchProfilePhotos, useProfilePhotos } from "@/lib/profilePhotos";
import { confirmAction } from "@/lib/confirm";
import {
  refreshDmRequests,
  respondDmRequest,
  useDmRequests,
  type DmRequest,
} from "@/lib/dmRequests";
import { t } from "@/lib/i18n";
// Both open only from an explicit tap ("My QR" / "Scan"), and between them they
// drag qrcode.react + jsQR into the first-paint graph — People is imported
// statically by both the desktop sidebar and the mobile home. Keep them dynamic.
const FriendQrModal = lazy(() =>
  import("./FriendQrModal").then((m) => ({ default: m.FriendQrModal })),
);
const ScanAddModal = lazy(() =>
  import("./ScanAddModal").then((m) => ({ default: m.ScanAddModal })),
);

type PeopleProps = {
  userId: string;
  variant: "desktop" | "mobile";
  /** Called after opening a chat (close panel / navigate). */
  onDone?: (() => void) | undefined;
  /**
   * Desktop sidebar only: fold the whole card down to its header row so the
   * panel stops pushing the chat list ~170px further below the fold. Mobile
   * (a full-screen tab) keeps the always-expanded card.
   */
  collapsible?: boolean;
};

/**
 * Inline nickname editor (shown in place of the name while renaming).
 * Enter/✓ save, Escape/✗ cancel — the rename is local-only, so there is
 * no network round-trip and no blur-save (blur would beat Cancel on tap).
 */
function RenameEditor({
  label,
  value,
  onChange,
  onSave,
  onCancel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") onSave();
          if (event.key === "Escape") onCancel();
        }}
        autoFocus
        aria-label={`Rename ${label}`}
        className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2 py-1 text-xs text-foreground focus-visible:outline-none"
      />
      <button
        type="button"
        onClick={onSave}
        aria-label="Save name"
        title={t("set.save")}
        className="rounded-lg p-1.5 text-emerald-400 transition-colors hover:bg-secondary"
      >
        <Check className="size-3.5" />
      </button>
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel rename"
        title={t("set.cancel")}
        className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-secondary"
      >
        <X className="size-3.5" />
      </button>
    </span>
  );
}

export function People({ userId, variant, onDone, collapsible = false }: PeopleProps) {
  // Collapsed by default in the desktop sidebar; always expanded as a mobile tab.
  const [panelOpen, setPanelOpen] = useState(!collapsible);
  const contacts = useContacts();
  const photos = useContactPhotos();
  // THEIR synced photo wins; the picture you set on this device is the
  // fallback. Fetch here too — this list must work on its own.
  const profilePhotos = useProfilePhotos();
  useEffect(() => {
    void fetchProfilePhotos(contacts.map((c) => c.id));
  }, [contacts]);
  const avatars: Record<string, string> = {};
  for (const c of contacts) avatars[c.id] = profilePhotos[c.id] ?? photos[c.id] ?? "";
  const dmRequests = useDmRequests();
  // Pending DM requests are time-sensitive: folding this panel must never
  // hide them, so the block opens itself when one arrives. Only the count
  // changing re-runs this — collapsing by hand afterwards still sticks.
  useEffect(() => {
    if (collapsible && dmRequests.length > 0) setPanelOpen(true);
  }, [collapsible, dmRequests.length]);
  const [friendId, setFriendId] = useState("");
  const [nickname, setNickname] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  // QR quick-add: show my code / scan theirs.
  const [showMyQr, setShowMyQr] = useState(false);
  const [showScan, setShowScan] = useState(false);
  // Inline nickname rename (local label only).
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const isMobile = variant === "mobile";

  // The inbox is polled app-wide (routes/index.tsx); refresh on mount too so
  // opening People is always current.
  useEffect(() => {
    void refreshDmRequests(true);
  }, []);

  const copyOwnCode = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      toast.success("Your code copied — share it once with friends");
    } catch {
      toast.error("Couldn't copy — select it manually");
    }
  };

  const handleAdd = () => {
    const res = addContact(friendId, nickname, userId);
    if (!res.ok) {
      toast.error("Couldn't add friend", { description: res.error });
      return;
    }
    setFriendId("");
    setNickname("");
    toast.success(`Added ${nickname.trim()}`);
  };

  const handleChat = async (contact: Contact) => {
    if (busy) return;
    setBusy(`chat:${contact.id}`);
    try {
      const result = await openDirectChat(contact.id);
      if (!result) {
        toast.error("Couldn't open chat", { description: "Check your connection." });
        return;
      }
      if (result.status === "requested") {
        // Stranger gate: no room exists yet — their side must approve first.
        toast.info(`Request sent to ${contact.nickname}`, {
          description:
            "They'll review it under People → Requests and can accept to start chatting.",
          duration: 6000,
        });
        void sendDmRequestPush(contact.id).catch(() => undefined);
        return;
      }
      onDone?.();
    } finally {
      setBusy(null);
    }
  };

  const handleInvite = async (contact: Contact) => {
    if (busy) return;
    setBusy(`invite:${contact.id}`);
    let spaceCode: string | undefined;
    try {
      // Ensure a 1:1 space exists (creates + links one on first invite).
      const result = await openDirectChat(contact.id);
      if (!result) {
        toast.error("Couldn't prepare invite", { description: "Check your connection." });
        return;
      }
      if (result.status === "requested") {
        // Not approved yet: notify them of the request instead of a room invite.
        try {
          await sendDmRequestPush(contact.id);
          toast.success(`Request sent to ${contact.nickname} 🎉`, {
            description: "They'll review it under People → Requests.",
            duration: 6000,
          });
        } catch {
          toast.info(`Request queued for ${contact.nickname}`, {
            description: "No push device reachable — they'll still see it in People → Requests.",
            duration: 6000,
          });
        }
        onDone?.();
        return;
      }
      const space = result.space;
      spaceCode = space.code;
      linkContactSpace(contact.id, space.code);
      const { sent } = await sendFriendInvite({
        targetUserId: contact.id,
        spaceCode: space.code,
        spaceName: chatTitleFor(space, contacts),
      });
      if (sent > 0) {
        toast.success(`Invite sent to ${contact.nickname} 🎉`);
      } else {
        toast.info(`${contact.nickname} has no push device yet`, {
          description: `Share this space code instead: ${space.code}`,
          duration: 8000,
        });
      }
      onDone?.();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Check your connection.";
      const kind = (e as { kind?: string })?.kind;
      if (spaceCode) {
        // Edge Function unreachable (not deployed / no push configured): still
        // lets the user chat, and offers a manual space-code fallback.
        if (kind === "network") {
          toast.error("Push invite unavailable", {
            description:
              "The invite Edge Function isn't deployed yet. You can still chat — share this space code manually: " +
              spaceCode,
            duration: 10000,
          });
        } else {
          toast.error("Push invite unavailable", {
            description: `You can still chat. Share this space code manually: ${spaceCode}`,
            duration: 8000,
          });
        }
      } else {
        toast.error("Invite failed", { description: message });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async (contact: Contact) => {
    const ok = await confirmAction({
      title: `Remove ${contact.nickname}?`,
      message: "They'll be removed from your people list. You can add them again later.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    removeContact(contact.id);
    toast.success(`Removed ${contact.nickname}`);
  };

  const startRename = (contact: Contact) => {
    setRenamingId(contact.id);
    setRenameValue(contact.nickname);
  };

  const saveRename = (contact: Contact) => {
    const value = renameValue;
    setRenamingId(null);
    if (!value.trim() || value.trim() === contact.nickname) return;
    if (renameContact(contact.id, value)) toast.success(`Renamed to ${value.trim()}`);
  };

  const requestLabel = (req: DmRequest) => req.name || req.requester;

  const handleAccept = async (req: DmRequest) => {
    if (busy) return;
    setBusy(`accept:${req.requester}`);
    try {
      const res = await respondDmRequest(req, true, true);
      if (res.status === "open") {
        toast.success(`You're now connected with ${requestLabel(req)}`);
        onDone?.();
      } else if (res.status === "none") {
        toast.info("That request is no longer pending");
        void refreshDmRequests(true);
      } else {
        toast.error("Couldn't accept request", { description: "Check your connection." });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleDecline = async (req: DmRequest) => {
    if (busy) return;
    setBusy(`decline:${req.requester}`);
    try {
      const res = await respondDmRequest(req, false);
      if (res.status === "declined") {
        toast.success("Request declined");
      } else if (res.status === "none") {
        toast.info("That request is no longer pending");
      } else {
        toast.error("Couldn't decline request", { description: "Check your connection." });
      }
      void refreshDmRequests(true);
    } finally {
      setBusy(null);
    }
  };

  const actionBusy = busy !== null;

  if (isMobile) {
    return (
      <div className="mobile-home-content">
        <section className="mobile-profile-summary" aria-label="Your identity code">
          <div className="flex min-w-0 items-center gap-3">
            <div className="mobile-avatar">
              <Users className="size-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-mono text-sm font-semibold">{userId}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{t("people.shareNote")}</p>
            </div>
          </div>
          <button type="button" onClick={() => void copyOwnCode()} className="mobile-subtle-button">
            <Copy className="size-4" aria-hidden="true" /> {t("people.copy")}
          </button>
        </section>

        <section className="mobile-action-section" aria-labelledby="mobile-add-title">
          <div className="mobile-section-heading">
            <div className="mobile-section-icon bg-primary/12 text-primary">
              <UserPlus className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="mobile-add-title">{t("people.addTitle")}</h2>
              <p>{t("people.addSub")}</p>
            </div>
          </div>
          <div className="mb-2 flex gap-2">
            <button
              type="button"
              onClick={() => setShowScan(true)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 text-xs font-bold text-primary transition-colors hover:bg-primary/20"
            >
              <ScanLine className="size-4" aria-hidden="true" /> {t("set.scanQr")}
            </button>
            <button
              type="button"
              onClick={() => setShowMyQr(true)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-3 py-2.5 text-xs font-bold text-secondary-foreground transition-colors hover:text-foreground"
            >
              <QrCode className="size-4" aria-hidden="true" /> {t("people.myQr")}
            </button>
          </div>
          <div className="mobile-form-card">
            <label htmlFor="mobile-friend-name" className="mobile-field-label">
              {t("people.nickname")}
            </label>
            <input
              id="mobile-friend-name"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={t("people.nicknamePh")}
              maxLength={40}
              autoComplete="off"
              className="mobile-input"
            />
            <label htmlFor="mobile-friend-id" className="mobile-field-label mt-2">
              {t("people.idLabel")}
            </label>
            <div className="mobile-field-row">
              <input
                id="mobile-friend-id"
                value={friendId}
                onChange={(e) => setFriendId(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
                placeholder="MAMA-1234-EYAB"
                autoComplete="off"
                maxLength={64}
                className="mobile-input font-mono tracking-wider"
              />
              <button
                type="button"
                onClick={handleAdd}
                disabled={actionBusy}
                className="mobile-primary-button"
              >
                <Check className="size-4" aria-hidden="true" /> {t("people.add")}
              </button>
            </div>
          </div>
        </section>

        {dmRequests.length > 0 && (
          <section
            className="mobile-action-section"
            aria-labelledby="mobile-requests-title"
            data-testid="dm-requests"
          >
            <div className="mobile-section-heading">
              <div className="mobile-section-icon bg-amber-500/12 text-amber-500">
                <Inbox className="size-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="mobile-requests-title">
                  {t("people.requestsCount").replace("{n}", String(dmRequests.length))}
                </h2>
                <p>{t("people.requestsSub")}</p>
              </div>
            </div>
            <div className="mobile-space-list">
              {dmRequests.map((req) => (
                <div key={`${req.pairKey}:${req.requester}`} className="mobile-space-card">
                  <span className="mobile-space-avatar">
                    <Inbox className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-semibold">
                      {requestLabel(req)}
                    </span>
                    <span className="mt-1 block truncate font-mono text-[0.6875rem] text-muted-foreground">
                      {req.requester}
                    </span>
                    <span className="mt-0.5 block truncate text-[0.625rem] text-muted-foreground">
                      {t("people.wantsChat")}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleAccept(req)}
                      disabled={actionBusy}
                      aria-label={`Accept request from ${requestLabel(req)}`}
                      title={t("people.accept")}
                      className="mobile-icon-button text-emerald-400"
                    >
                      <Check className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDecline(req)}
                      disabled={actionBusy}
                      aria-label={`Decline request from ${requestLabel(req)}`}
                      title={t("people.decline")}
                      className="mobile-icon-button text-destructive"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mobile-spaces-section" aria-labelledby="mobile-people-title">
          <div className="mobile-spaces-heading">
            <div className="min-w-0 flex-1">
              <h2 id="mobile-people-title" className="truncate">
                {t("people.title")}
              </h2>
              <p>
                {contacts.length === 1
                  ? t("people.friendOne")
                  : t("people.friendsMany").replace("{n}", String(contacts.length))}
              </p>
            </div>
          </div>
          {contacts.length === 0 ? (
            <div className="mobile-empty-state">
              <div className="mobile-empty-icon">
                <Users className="size-6" aria-hidden="true" />
              </div>
              <h3>{t("people.emptyTitle")}</h3>
              <p>{t("people.emptyBody")}</p>
            </div>
          ) : (
            <div className="mobile-space-list">
              {contacts.map((c) => (
                <div key={c.id} className="mobile-space-card">
                  <span className="mobile-space-avatar">
                    {avatars[c.id] ? (
                      <img
                        src={avatars[c.id]}
                        alt=""
                        className="size-full rounded-[inherit] object-cover"
                      />
                    ) : (
                      <MessageCircle className="size-5" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    {renamingId === c.id ? (
                      <RenameEditor
                        label={c.nickname}
                        value={renameValue}
                        onChange={setRenameValue}
                        onSave={() => saveRename(c)}
                        onCancel={() => setRenamingId(null)}
                      />
                    ) : (
                      <span className="block truncate text-sm font-semibold">{c.nickname}</span>
                    )}
                    <span className="mt-1 block truncate font-mono text-[0.6875rem] text-muted-foreground">
                      {c.id}
                    </span>
                    <span className="mt-0.5 block truncate text-[0.625rem]">
                      {c.keyChanged ? (
                        <span className="font-semibold text-destructive">
                          {t("people.keyChanged")}
                        </span>
                      ) : c.keyprint ? (
                        <span className="text-emerald-400">
                          {t("people.keyVerified").replace("{key}", c.keyprint.slice(0, 9))}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{t("people.keyUnverified")}</span>
                      )}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => startRename(c)}
                      aria-label={`Rename ${c.nickname}`}
                      title={t("people.renameTip")}
                      className="mobile-icon-button"
                    >
                      <Pencil className="size-4 text-muted-foreground" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleChat(c)}
                      disabled={actionBusy}
                      aria-label={`Chat with ${c.nickname}`}
                      title={t("people.chatTip")}
                      className="mobile-icon-button"
                    >
                      <MessageCircle className="size-4 text-primary" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleInvite(c)}
                      disabled={actionBusy}
                      aria-label={`Invite ${c.nickname}`}
                      title={t("people.inviteTip")}
                      className="mobile-icon-button"
                    >
                      <Send className="size-4 text-emerald-400" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(c)}
                      aria-label={`Remove ${c.nickname}`}
                      title={t("set.removeBtn")}
                      className="mobile-icon-button"
                    >
                      <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {showMyQr && (
          <Suspense fallback={null}>
            <FriendQrModal userId={userId} onClose={() => setShowMyQr(false)} />
          </Suspense>
        )}
        {showScan && (
          <Suspense fallback={null}>
            <ScanAddModal userId={userId} onClose={() => setShowScan(false)} />
          </Suspense>
        )}
      </div>
    );
  }

  const panelLabel =
    contacts.length > 0
      ? t("people.headerCount").replace("{n}", String(contacts.length))
      : t("mob.people");

  return (
    <div className="side-card m-3 p-3">
      {collapsible ? (
        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          aria-expanded={panelOpen}
          className="-mx-1 flex w-full items-center justify-between gap-2 rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-secondary/50"
        >
          <span className="flex min-w-0 items-center gap-1.5 text-[0.625rem] uppercase tracking-wider text-muted-foreground">
            <Users className="size-3" />
            <span>{panelLabel}</span>
          </span>
          <ChevronDown
            aria-hidden="true"
            className={
              "size-3.5 shrink-0 text-muted-foreground transition-transform " +
              (panelOpen ? "rotate-180" : "")
            }
          />
        </button>
      ) : (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[0.625rem] uppercase tracking-wider text-muted-foreground">
            <Users className="size-3" />
            <span>{panelLabel}</span>
          </div>
        </div>
      )}
      {panelOpen && (
        <>
          <button
            type="button"
            onClick={() => void copyOwnCode()}
            title={t("people.copyCodeTip")}
            className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg bg-background px-2.5 py-2 ring-1 ring-input hover:ring-accent"
          >
            <span className="min-w-0">
              <span className="block text-left text-[0.625rem] text-muted-foreground">
                {t("people.codeSub")}
              </span>
              <span className="block truncate text-left font-mono text-xs font-semibold tracking-widest">
                {userId}
              </span>
            </span>
            <Copy className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
          <div className="mt-1.5 flex gap-1.5">
            <button
              type="button"
              onClick={() => setShowScan(true)}
              title={t("people.scanTip")}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-primary/10 px-2 py-1.5 text-[0.6875rem] font-bold text-primary transition-colors hover:bg-primary/20"
            >
              <ScanLine className="size-3.5" aria-hidden="true" /> {t("set.scanQr")}
            </button>
            <button
              type="button"
              onClick={() => setShowMyQr(true)}
              title={t("people.myQrTip")}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-secondary px-2 py-1.5 text-[0.6875rem] font-bold text-secondary-foreground transition-colors hover:text-foreground"
            >
              <QrCode className="size-3.5" aria-hidden="true" /> {t("people.myQr")}
            </button>
          </div>
          <div className="mt-2 flex gap-1.5">
            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={t("people.nickname")}
              maxLength={40}
              autoComplete="off"
              aria-label="Friend nickname"
              className="min-w-0 w-24 shrink-0 rounded-lg bg-background px-2.5 py-2 text-xs outline-none ring-1 ring-input focus:ring-accent"
            />
            <input
              value={friendId}
              onChange={(e) => setFriendId(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              placeholder="MAMA-1234-EYAB"
              autoComplete="off"
              maxLength={64}
              aria-label="Friend identity code"
              className="min-w-0 flex-1 rounded-lg bg-background px-2.5 py-2 font-mono text-xs tracking-widest outline-none ring-1 ring-input focus:ring-accent"
            />
            <button
              type="button"
              onClick={handleAdd}
              disabled={actionBusy}
              aria-label="Add friend"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <UserPlus className="size-3.5" />
            </button>
          </div>
          {dmRequests.length > 0 && (
            <div className="mt-3" data-testid="dm-requests">
              <p className="flex items-center gap-1.5 text-[0.625rem] uppercase tracking-wider text-muted-foreground">
                <Inbox className="size-3" />
                <span>{t("people.requestsCount").replace("{n}", String(dmRequests.length))}</span>
              </p>
              <div className="mt-1.5 space-y-1">
                {dmRequests.map((req) => (
                  <div
                    key={`${req.pairKey}:${req.requester}`}
                    className="flex items-center gap-2 rounded-xl bg-background px-2 py-1.5 ring-1 ring-input"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-foreground">
                        {requestLabel(req)}
                      </span>
                      <span className="block truncate font-mono text-[0.625rem] text-muted-foreground">
                        {req.requester}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleAccept(req)}
                      disabled={actionBusy}
                      aria-label={`Accept request from ${requestLabel(req)}`}
                      title={t("people.accept")}
                      className="shrink-0 rounded-lg bg-primary px-2 py-1 text-[0.6875rem] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {t("people.accept")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDecline(req)}
                      disabled={actionBusy}
                      aria-label={`Decline request from ${requestLabel(req)}`}
                      title={t("people.decline")}
                      className="shrink-0 rounded-lg px-2 py-1 text-[0.6875rem] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-50"
                    >
                      {t("people.decline")}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {contacts.length > 0 && (
            <div className="thin-scroll mt-2 max-h-56 space-y-1 overflow-y-auto">
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="group flex items-center gap-2 rounded-xl px-2 py-1.5 text-muted-foreground hover:bg-card hover:text-foreground"
                >
                  {renamingId === c.id ? (
                    // An input can't live inside the row's chat <button>, so the
                    // whole row swaps to the editor while the name is being typed.
                    <div className="min-w-0 flex-1">
                      <RenameEditor
                        label={c.nickname}
                        value={renameValue}
                        onChange={setRenameValue}
                        onSave={() => saveRename(c)}
                        onCancel={() => setRenamingId(null)}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleChat(c)}
                      disabled={actionBusy}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-50"
                    >
                      {avatars[c.id] && (
                        <img
                          src={avatars[c.id]}
                          alt=""
                          className="size-8 shrink-0 rounded-full object-cover"
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-foreground">
                          {c.nickname}
                        </span>
                        <span className="block truncate font-mono text-[0.625rem] text-muted-foreground">
                          {c.id}
                        </span>
                        <span className="block truncate text-[0.625rem]">
                          {c.keyChanged ? (
                            <span className="font-semibold text-destructive">
                              {t("people.keyChangedShort")}
                            </span>
                          ) : c.keyprint ? (
                            <span className="text-emerald-400">
                              {t("people.keyShort").replace("{key}", c.keyprint.slice(0, 9))}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">{t("people.unverified")}</span>
                          )}
                        </span>
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startRename(c)}
                    aria-label={`Rename ${c.nickname}`}
                    title={t("people.renameTip")}
                    className="rounded-lg p-1.5 transition-colors hover:bg-secondary hover:text-primary"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleChat(c)}
                    disabled={actionBusy}
                    aria-label={`Chat with ${c.nickname}`}
                    title={t("people.chatTip")}
                    className="rounded-lg p-1.5 transition-colors hover:bg-secondary hover:text-primary disabled:opacity-50"
                  >
                    <MessageCircle className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleInvite(c)}
                    disabled={actionBusy}
                    aria-label={`Invite ${c.nickname}`}
                    title={t("people.invitePushTip")}
                    className="rounded-lg p-1.5 transition-colors hover:bg-secondary hover:text-emerald-400 disabled:opacity-50"
                  >
                    <Send className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(c)}
                    aria-label={`Remove ${c.nickname}`}
                    title={t("set.removeBtn")}
                    className="rounded-lg p-1.5 transition-colors hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {showMyQr && (
        <Suspense fallback={null}>
          <FriendQrModal userId={userId} onClose={() => setShowMyQr(false)} />
        </Suspense>
      )}
      {showScan && (
        <Suspense fallback={null}>
          <ScanAddModal userId={userId} onClose={() => setShowScan(false)} />
        </Suspense>
      )}
    </div>
  );
}
