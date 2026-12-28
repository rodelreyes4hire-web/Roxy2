// Created by the Lovable Auth integration. Edit to tune SDK options; it is
// only re-created when deleted.
import { createAuthServer, type AuthServer } from "@lovable.dev/lovable-auth-js/server";

import { AUTH_SETUP } from "@/integrations/auth/setup";

let instance: AuthServer | null = null;

function createSignedOutAuthStub(): AuthServer {
  const handleUnconfigured = async ({ request }: { request: Request }) => {
    const pathname = new URL(request.url).pathname;
    if (request.method === "GET" && pathname.endsWith("/get-session")) {
      return Response.json(null, {
        status: 200,
        headers: { "cache-control": "private, no-store" },
      });
    }
    return Response.json(
      { error: "Authentication is not configured in this environment." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  };

  return {
    getSession: async () => null,
    getClientSession: async () => null,
    requestAccessToken: async () => null,
    accessTokenProvider: () => ({ get: async () => null }),
    routes: () => ({
      server: {
        handlers: {
          GET: handleUnconfigured,
          POST: handleUnconfigured,
        },
      },
    }),
  } as unknown as AuthServer;
}

export function getAuth(): AuthServer {
  if (!instance) {
    const hasSecret = Boolean(process.env["LOVABLE_AUTH_CLIENT_SECRET"]);
    instance = hasSecret
      ? createAuthServer({
          setup: AUTH_SETUP,
          trustRequestOrigin: true,
        })
      : createSignedOutAuthStub();
  }
  return instance;
}
