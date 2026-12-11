// WhatsApp-style link preview card: the page title, a one/two-line
// description and a thumbnail under the message text. Fetched once per URL
// by the server function, then remembered locally.
import { useEffect, useState } from "react";
import { Link2 } from "lucide-react";
import { fetchLinkPreview, peekLinkPreview, type LinkPreview } from "@/lib/linkPreview";

type CardState = { kind: "loading" } | { kind: "ready"; preview: LinkPreview } | { kind: "none" };

function initialState(url: string): CardState {
  const hit = peekLinkPreview(url);
  if (hit === undefined) return { kind: "loading" };
  return hit ? { kind: "ready", preview: hit } : { kind: "none" };
}

export function LinkPreviewCard({ url }: { url: string }) {
  const [state, setState] = useState<CardState>(() => initialState(url));

  useEffect(() => {
    if (state.kind !== "loading") return;
    let alive = true;
    void fetchLinkPreview(url).then((preview) => {
      if (!alive) return;
      setState(preview ? { kind: "ready", preview } : { kind: "none" });
    });
    return () => {
      alive = false;
    };
  }, [url, state.kind]);

  if (state.kind !== "ready") return null;
  const { preview } = state;
  const host = preview.site ?? safeHost(url);

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      className="mt-1.5 flex max-w-full gap-2.5 overflow-hidden rounded-lg border border-border/70 bg-background/40 p-1.5 text-left transition-colors hover:border-primary/50 hover:bg-background/70"
    >
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[0.5625rem] font-bold uppercase tracking-wider text-primary/80">
          <Link2 className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{host}</span>
        </span>
        {preview.title && (
          <span className="mt-0.5 block truncate text-xs font-semibold">{preview.title}</span>
        )}
        {preview.description && (
          <span className="mt-0.5 block line-clamp-2 text-[0.625rem] leading-snug opacity-70">
            {preview.description}
          </span>
        )}
      </span>
      {preview.image && (
        <img
          src={preview.image}
          alt=""
          loading="lazy"
          onError={(event) => {
            // Dead thumbnail? Drop it, keep the text card.
            event.currentTarget.style.display = "none";
          }}
          className="size-14 shrink-0 rounded-md object-cover"
        />
      )}
    </a>
  );
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}
