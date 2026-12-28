import { createMiddleware } from "@tanstack/react-start";

import { getAdminToken } from "./admin-token";

export const attachAdminAuth = createMiddleware({ type: "function" }).client(async ({ next }) => {
  const token = getAdminToken();
  return next({
    headers: token ? { "X-Admin-Authorization": `Bearer ${token}` } : {},
  });
});
