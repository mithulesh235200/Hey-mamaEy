import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";

export default defineConfig(() => ({
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: {
    tsconfigPaths: true,
  },
  // Vendor-split ONLY the client bundle: the nitro/server environment runs
  // with code splitting disabled and rejects manualChunks.
  environments: {
    client: {
      build: {
        rollupOptions: {
          output: {
            // Split heavy vendors out of the entry chunk (previously >500 kB in
            // one index-*.js). Long-lived chunks also cache independently.
            manualChunks(id: string) {
              if (!id.includes("node_modules")) return undefined;
              // The on-device speech stack (voice-note transcription) is
              // dynamic-imported and must load ONLY on the first "Show
              // text" tap — never fold it into an eager vendor chunk.
              // Same for QR scanning/generation: jsqr + qrcode.react are
              // reached only from click-opened modals (scan, my-QR, device
              // link), all of which are dynamic imports.
              if (
                id.includes("node_modules/@huggingface/") ||
                id.includes("node_modules/onnxruntime-") ||
                id.includes("node_modules/jsqr") ||
                id.includes("node_modules/qrcode")
              ) {
                return undefined;
              }
              if (
                id.includes("node_modules/react-dom") ||
                id.includes("node_modules/react/") ||
                id.includes("node_modules/scheduler")
              ) {
                return "vendor-react";
              }
              if (id.includes("node_modules/@supabase")) return "vendor-supabase";
              if (id.includes("node_modules/@tanstack")) return "vendor-tanstack";
              if (
                id.includes("node_modules/@radix-ui") ||
                id.includes("node_modules/lucide-react")
              ) {
                return "vendor-ui";
              }
              return "vendor";
            },
          },
        },
      },
    },
  },
  plugins: [
    tanstackStart({
      server: { entry: "server" },
      // Bake the root document at build time. It renders the same splash
      // shell for EVERY visitor (no cookies, no loaders, no request-
      // dependent code in the routes — verified), and Vercel's routing
      // serves `handle: filesystem` BEFORE the __server function, so this
      // takes the ~550 ms cold-lambda TTFB out of the LCP chain (it was
      // 59% of LCP on the live site). crawlLinks off: the splash HTML is
      // the only page we want, and a dead anchor would fail the build.
      prerender: { enabled: true, crawlLinks: false },
    }),
    nitro({
      preset: "vercel",
      rolldownConfig: { output: { inlineDynamicImports: true } },
    }),
    react(),
    tailwindcss(),
  ],
}));
