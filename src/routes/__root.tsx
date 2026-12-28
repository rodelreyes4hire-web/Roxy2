import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import { Toaster } from "@/components/ui/sonner";
import {
  applyDocumentFavicon,
  inferFaviconMimeType,
  resolveCrawlableFaviconUrl,
  resolveEffectiveFavicon,
} from "@/lib/favicon";
import { resolveSeoMetadata } from "@/lib/shop";
import { getShop } from "@/lib/shop.functions";
import { applyThemePreference, readThemePreference } from "@/lib/theme";
import appCss from "../styles.css?url";
import { isAbortError } from "../lib/error-capture";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-sm text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-widest text-muted-foreground">
          404 · Not found
        </p>
        <h1 className="font-display mt-3 text-3xl font-bold tracking-tight text-foreground">
          We couldn&apos;t find this page
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The page you&apos;re looking for doesn&apos;t exist or may have moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Back to menu
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  useEffect(() => {
    if (isAbortError(error)) return;
    console.error(error);
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-sm text-center">
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">
          This page didn&apos;t load
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Something went wrong on our end. Refresh the page or head back to the menu.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex h-10 items-center justify-center rounded-lg border border-input bg-background px-5 text-sm font-semibold text-foreground transition-colors hover:bg-secondary"
          >
            Back to menu
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: async () => {
    try {
      const shop = await getShop();
      return {
        cafeName: shop.cafeName,
        faviconDataUrl: shop.faviconDataUrl ?? null,
        logoDataUrl: shop.logoDataUrl ?? null,
        homeContent: shop.homeContent ?? null,
      };
    } catch {
      return null;
    }
  },
  head: ({ loaderData }) => {
    const seo = resolveSeoMetadata(loaderData?.cafeName, loaderData?.homeContent);
    const rawFavicon = resolveEffectiveFavicon(loaderData);
    const faviconHref = resolveCrawlableFaviconUrl(loaderData);
    const faviconType = inferFaviconMimeType(rawFavicon);
    const alternateNames = Array.from(
      new Set([loaderData?.cafeName?.trim(), seo.siteName].filter(Boolean)),
    );

    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: seo.title },
        { name: "application-name", content: seo.siteName },
        { name: "apple-mobile-web-app-title", content: seo.siteName },
        { name: "description", content: seo.description },
        { property: "og:title", content: seo.title },
        { property: "og:description", content: seo.description },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: seo.siteName },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: seo.title },
        { name: "twitter:description", content: seo.description },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "WebSite",
                name: seo.siteName,
                alternateName: alternateNames,
                description: seo.description,
              },
              {
                "@type": "CafeOrCoffeeShop",
                name: seo.siteName,
                description: seo.description,
                servesCuisine: ["Coffee", "Matcha", "Pastries"],
                priceRange: "₱₱",
              },
            ],
          }),
        },
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
        { rel: "icon", sizes: "144x144", type: faviconType, href: faviconHref },
        { rel: "shortcut icon", type: faviconType, href: faviconHref },
        { rel: "apple-touch-icon", href: faviconHref },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap",
        },
      ],
    };
  },
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function FaviconSync() {
  const { data: shop } = useQuery({
    queryKey: ["shop"],
    queryFn: () => getShop(),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!shop) return;
    applyDocumentFavicon(resolveCrawlableFaviconUrl(shop));
    const seo = resolveSeoMetadata(shop.cafeName, shop.homeContent);
    if (typeof document !== "undefined" && window.location.pathname === "/") {
      document.title = seo.title;
    }
  }, [shop]);

  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  useEffect(() => {
    const sync = () => applyThemePreference(readThemePreference());
    sync();
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    media?.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      media?.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      import.meta.env.VITEST
    ) {
      return;
    }
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <FaviconSync />
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster />
    </QueryClientProvider>
  );
}
