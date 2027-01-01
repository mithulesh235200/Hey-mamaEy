import { Contact as ContactIcon, UserRound, X } from "lucide-react";
import type { Contact } from "@/lib/contacts";
import type { ContactPhotos } from "@/lib/contactPhotos";
import type { ContactCard } from "@/lib/contactCards";
import { useProfilePhoto, useProfilePhotos } from "@/lib/profilePhotos";
import { useEscapeClose } from "@/lib/a11y";

type Props = {
  contacts: Contact[];
  photos: ContactPhotos;
  /** Your own identity code — the "My contact" row shares YOUR card. */
  myUserId: string;
  myName: string;
  onShare: (card: ContactCard) => void;
  onClose: () => void;
};

/**
 * "Share contact" picker: choose a friend (or yourself) and their card is
 * sent into the open chat as a normal message. The receiver taps Add friend
 * on the card and gets the usual add-friend flow — see ContactCardRow.
 */
export function ShareContactModal({ contacts, photos, myUserId, myName, onShare, onClose }: Props) {
  // THEIR synced photo wins; your device-local one is the fallback. Ours
  // shows too, so "share me" carries the picture friends already see.
  const profilePhotos = useProfilePhotos();
  const myPhoto = useProfilePhoto(myUserId);
  const rows: { key: string; card: ContactCard; photo: string | null }[] = [
    // Your own card first — handy for "here's how to add me".
    { key: "me", card: { userId: myUserId, name: myName || "Me" }, photo: myPhoto },
    ...contacts.map((c) => ({
      key: c.id,
      card: { userId: c.id, name: c.nickname },
      photo: profilePhotos[c.id] ?? photos[c.id] ?? null,
    })),
  ];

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
        aria-label="Share a contact"
        className="w-full max-w-sm rounded-3xl border border-border bg-card p-5 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border pb-2">
          <div className="flex items-center gap-2">
            <ContactIcon className="size-5 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-bold">Share contact</h3>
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

        <p className="mt-3 text-[0.6875rem] leading-relaxed text-muted-foreground">
          Pick who to send — your friend taps <span className="font-semibold">Add friend</span> on
          the card and the request goes out, just like scanning a QR.
        </p>

        <div className="thin-scroll mt-3 max-h-[50vh] overflow-y-auto pr-1">
          {rows.map(({ key, card, photo }, index) => (
            <button
              key={key}
              type="button"
              onClick={() => onShare(card)}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-primary/10"
            >
              {photo ? (
                <img
                  src={photo}
                  alt=""
                  className="size-10 shrink-0 rounded-full object-cover"
                  aria-hidden="true"
                />
              ) : (
                <span
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary"
                  aria-hidden="true"
                >
                  {(card.name.trim().charAt(0) || "?").toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">
                  {card.name}
                </span>
                <span className="block text-[0.625rem] text-muted-foreground">
                  {index === 0 ? "My contact card" : "Contact card"}
                </span>
              </span>
              {index === 0 && (
                <UserRound className="size-4 shrink-0 text-primary" aria-hidden="true" />
              )}
            </button>
          ))}
          {contacts.length === 0 && (
            <p className="px-2 py-4 text-center text-[0.6875rem] text-muted-foreground">
              No contacts yet — add people from the People tab first.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
