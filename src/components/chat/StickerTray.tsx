import { useEffect, useRef } from "react";
import { Sticker, X } from "lucide-react";
import { STICKERS, drawSticker, type StickerDef } from "@/lib/stickers";

/** Backing resolution of each tile — the CSS size is fluid. */
const TILE_PX = 192;

function StickerTile({ def, onPick }: { def: StickerDef; onPick: (id: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawSticker(ctx, def, TILE_PX);
  }, [def]);

  return (
    <button
      type="button"
      onClick={() => onPick(def.id)}
      aria-label={`Send ${def.label} sticker`}
      title={def.label}
      className="overflow-hidden rounded-xl transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-primary"
    >
      <canvas ref={canvasRef} width={TILE_PX} height={TILE_PX} className="block w-full" />
    </button>
  );
}

interface StickerTrayProps {
  onPick: (id: string) => void;
  onClose: () => void;
}

export function StickerTray({ onPick, onClose }: StickerTrayProps) {
  return (
    <div
      role="dialog"
      aria-label="Stickers"
      className="absolute bottom-24 left-4 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-card p-3 shadow-2xl animate-in zoom-in-95 duration-150"
    >
      <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Sticker className="size-4 text-orange-400" />
          <span>Stickers</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close stickers"
          className="rounded-full p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {STICKERS.map((def) => (
          <StickerTile key={def.id} def={def} onPick={onPick} />
        ))}
      </div>
      <p className="mt-2 text-[0.625rem] text-muted-foreground">
        Tap a sticker — it lands big, with no bubble.
      </p>
    </div>
  );
}
