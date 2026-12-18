import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { EMBED_PARENT_ORIGIN, EMBED_PATH } from "@/lib/embed/setup-rules";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// The TSD sweep page takes a recovery phrase: it must never be framed, because
// a same-origin iframe is fully scriptable by the parent page. Route-level
// headers() don't apply on this ssr:false route, so set them here.
const frameGuardMiddleware = createMiddleware().server(async ({ next, request }) => {
  const result = await next();
  const pathname = new URL(request.url).pathname;
  // The bank setup form is the one page a wallet may show in a frame, and only
  // BeeKeeper may do it. Its address carries a one-time token, so no referrer.
  if (pathname === EMBED_PATH) {
    const res = (result as { response?: Response }).response;
    if (res instanceof Response) {
      res.headers.delete("x-frame-options");
      res.headers.set("content-security-policy", `frame-ancestors ${EMBED_PARENT_ORIGIN}`);
      res.headers.set("referrer-policy", "no-referrer");
      res.headers.set("cache-control", "no-store");
    }
  }
  if (pathname === "/cash-out") {
    const res = (result as { response?: Response }).response;
    if (res instanceof Response) {
      res.headers.set("x-frame-options", "DENY");
      res.headers.set("content-security-policy", "frame-ancestors 'none'");
      res.headers.set("referrer-policy", "no-referrer");
    }
  }
  return result;
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, frameGuardMiddleware],
}));
