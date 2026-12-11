import { useState, type CSSProperties } from "react";
import { ImageOff } from "lucide-react";

type Props = {
  src: string | null | undefined;
  alt: string;
  /** Same classes the real <img> would carry — the placeholder keeps them
   *  so the layout doesn't jump when a photo fails to arrive. */
  className?: string | undefined;
  /** Applied to the real <img> only (the lightbox's photo filters). */
  style?: CSSProperties | undefined;
  /** What failed, in the user's words: "Photo", "Video", "Thumbnail". */
  label?: string | undefined;
  /** Extra line under the label (e.g. pointing at the Save button). */
  hint?: string | undefined;
};

/**
 * `<img>` that fails LOUDLY.
 *
 * Chat photos are remote Storage URLs, so an expired link, a pruned object
 * or a dead connection used to render the browser's broken-image glyph in
 * the bubble and a silent black box in the lightbox — with nothing to say
 * what happened or what to do. This swaps in an honest placeholder instead.
 *
 * The failed source is remembered per-URL, so handing the SAME element a
 * different `src` (the lightbox reuses one node for every photo) tries
 * again rather than staying stuck on the placeholder.
 */
export function SafeImg({ src, alt, className, style, label = "Photo", hint }: Props) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return <MediaFallback label={label} hint={hint} className={className} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={style}
      onError={() => setFailedSrc(src)}
    />
  );
}

/**
 * The placeholder a failed media URL falls back to. Exported on its own so
 * `<video>` (which `SafeImg` deliberately does not render) can show the
 * same honest message instead of a black player that never plays.
 */
export function MediaFallback({
  label = "Photo",
  hint,
  className,
}: {
  label?: string | undefined;
  hint?: string | undefined;
  className?: string | undefined;
}) {
  return (
    <div
      role="img"
      aria-label={`${label} unavailable`}
      className={`flex min-h-24 flex-col items-center justify-center gap-1 rounded-xl bg-muted/60 px-3 py-4 text-muted-foreground ${
        className ?? ""
      }`}
    >
      <ImageOff className="size-6" aria-hidden="true" />
      <span className="text-center text-[0.6875rem] font-semibold">{label} couldn&apos;t load</span>
      {hint ? (
        <span className="max-w-52 text-center text-[0.625rem] font-medium opacity-80">{hint}</span>
      ) : null}
    </div>
  );
}
