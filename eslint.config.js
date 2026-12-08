import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import jsxA11y from "eslint-plugin-jsx-a11y";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      // Build/deploy outputs (nitro + Vercel + Capacitor) — minified bundles,
      // linting them hangs on multi-MB generated files.
      ".vercel",
      "android",
      "supabase/.temp",
      "node_modules",
    ],
  },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      jsxA11y.flatConfigs.recommended,
    ],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
      // User-generated chat media (voice notes, video messages, calls) can't
      // have caption tracks — captions are authored by the sender, and other
      // people's uploads arrive without them. The rule can't be satisfied
      // meaningfully here.
      "jsx-a11y/media-has-caption": "off",
      // Dialogs deliberately move focus to their primary field on open
      // (LockScreen passcode, Chat Lock PIN, restore key input) — that is
      // WCAG focus management working as intended, not accidental autofocus.
      "jsx-a11y/no-autofocus": "off",
      // Radio-card labels wrap their control AND carry their text two spans
      // deep (title + description). The default depth of 2 misses text one
      // level deeper; the association itself is via htmlFor, which the rule
      // already checks.
      "jsx-a11y/label-has-associated-control": ["error", { assert: "either", depth: 3 }],
    },
  },
  eslintPluginPrettier,
);
