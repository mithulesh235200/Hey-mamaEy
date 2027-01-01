import {
  Outlet,
  Link,
  createRootRoute,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import { installErrorReporting } from "@/lib/errorReport";
import { LANG_LOADED_EVENT } from "@/lib/i18n";
import {
  PREFERENCES_EVENT,
  isLightTheme,
  loadTheme,
  startAutoThemeTicker,
  themeBootScript,
} from "@/lib/theme";
import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "HeyMamaEy — Anonymous Chat & File Sharing" },
      { name: "description", content: "Anonymous code-based chat and file sharing." },
      { name: "theme-color", content: "#09090b" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "HeyMamaEy" },
      { property: "og:title", content: "HeyMamaEy" },
      { property: "og:description", content: "Anonymous code-based chat and file sharing." },
      { property: "og:type", content: "website" },
      // Absolute URL + 1200×630 card (public/og.jpg) — link previews in
      // WhatsApp/Twitter/Discord render nothing without these.
      { property: "og:url", content: "https://www.heymamey.me/" },
      { property: "og:image", content: "https://www.heymamey.me/og.jpg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://www.heymamey.me/og.jpg" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Single route ("/"): the apex host 308s here, so www is canonical.
      { rel: "canonical", href: "https://www.heymamey.me/" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "apple-touch-icon", href: "/heymama.jpeg" },
      // The splash logo is the LCP element on first load; preload it with
      // the same srcset/sizes as the <img> so it competes with the JS/CSS
      // chain instead of queueing behind it.
      {
        rel: "preload",
        as: "image",
        type: "image/webp",
        imageSrcSet: "/heymama-160.webp 160w, /heymama-320.webp 320w, /heymama.jpeg 512w",
        imageSizes: "80px",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// The Supabase origin is only contacted after hydration, so by default the
// browser pays a fresh TCP+TLS handshake on the very first RPC (Lighthouse
// measured ~100 ms of it). Resolve the origin once so the shell can warm it
// during HTML parse; a malformed URL just skips the hint instead of throwing.
const SUPABASE_PRECONNECT = (() => {
  const raw = import.meta.env["VITE_SUPABASE_URL"] || import.meta.env["NEXT_PUBLIC_SUPABASE_URL"];
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

function RootShell({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning: the theme boot script below legitimately
    // writes data-theme + accent CSS vars onto <html> before first paint, so
    // the hydrated DOM always carries attributes SSR could not know about
    // (localStorage is server-invisible). React would otherwise log a
    // hydration-mismatch warning on every load. Only <html>'s own attributes
    // are silenced — the subtree still hydrates strictly.
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        {SUPABASE_PRECONNECT && (
          <link rel="preconnect" href={SUPABASE_PRECONNECT} crossOrigin="anonymous" />
        )}
        <HeadContent />
        {/* Applies the saved theme/accent before first paint so non-dark
            themes never flash the default dark background on load. */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript() }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  // Hindi/Tamil dictionaries load lazily (i18n.ts). If one lands after this
  // tree first rendered, re-render so every t() call picks it up — nothing
  // here is memoized, so one tick reaches the whole app.
  const [, bumpLangTick] = useState(0);
  useEffect(() => {
    const onLangLoaded = () => bumpLangTick((n) => n + 1);
    window.addEventListener(LANG_LOADED_EVENT, onLangLoaded);
    return () => window.removeEventListener(LANG_LOADED_EVENT, onLangLoaded);
  }, []);

  // Toaster must follow the active theme (was hard-coded to "dark").
  // "auto" counts as light only when the clock says so.
  const [toastTheme, setToastTheme] = useState<"light" | "dark">(() =>
    typeof window === "undefined" ? "dark" : isLightTheme(loadTheme()) ? "light" : "dark",
  );

  useEffect(() => {
    const syncToastTheme = () => setToastTheme(isLightTheme(loadTheme()) ? "light" : "dark");
    window.addEventListener(PREFERENCES_EVENT, syncToastTheme);
    return () => window.removeEventListener(PREFERENCES_EVENT, syncToastTheme);
  }, []);

  // "auto" theme: repaint across the 7am/7pm boundary without a reload.
  useEffect(() => startAutoThemeTicker(), []);

  // Uncaught errors + rejected promises go to the diagnostics buffer
  // (Settings → Help → Copy diagnostics) instead of dying in the console.
  useEffect(() => installErrorReporting(), []);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    // Capacitor native apps serve bundled files locally — no SW needed, and
    // some WebViews don't support it. Guard instead of throwing.
    try {
      const isNative =
        typeof window !== "undefined" &&
        (
          window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
        )?.Capacitor?.isNativePlatform?.() === true;
      if (isNative) return;
    } catch {
      /* fall through to web registration */
    }
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          // Pick up SW updates without forcing a reload loop.
          if (registration.waiting) {
            registration.waiting.postMessage("SKIP_WAITING");
          }
          registration.addEventListener("updatefound", () => {
            const worker = registration.installing;
            if (!worker) return;
            worker.addEventListener("statechange", () => {
              if (worker.state === "installed" && navigator.serviceWorker.controller) {
                worker.postMessage("SKIP_WAITING");
              }
            });
          });
        })
        .catch((err) => console.error("Service worker registration failed:", err));
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return (
    <>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster theme={toastTheme} />
    </>
  );
}
