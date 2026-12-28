// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

import { apiContractPlugin } from "./scripts/api-contract";

export default defineConfig({
  vite: {
    server: {
      allowedHosts: true,
    },
    preview: {
      allowedHosts: true,
    },
    plugins: [apiContractPlugin()],
    optimizeDeps: {
      include: [
        "@lovable.dev/lovable-auth-js",
        "@radix-ui/react-checkbox",
        "@radix-ui/react-dialog",
        "@radix-ui/react-label",
        "@radix-ui/react-radio-group",
        "@radix-ui/react-slot",
        "@radix-ui/react-switch",
        "@supabase/supabase-js",
        "@tanstack/react-query",
        "@tanstack/react-router > @tanstack/react-store",
        "class-variance-authority",
        "clsx",
        "date-fns",
        "jsqr",
        "lucide-react",
        "qrcode",
        "recharts",
        "sonner",
        "tailwind-merge",
        "vaul",
        "zod",
        "zod/v4",
      ],
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
