import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { EMBED_PATH } from "@/lib/embed/setup-rules";
import { frameAncestorsFor } from "@/lib/frame-policy";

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

// Apply framing rules to every response. Public pages cannot be framed; the
// bank setup page is BeeKeeper's only exception. Preview hosts instead allow
// the editor, so this protection does not make the editor preview go blank.
const frameGuardMiddleware = createMiddleware().server(async ({ next, request }) => {
  const result = await next();
  const url = new URL(request.url);
  const res = (result as { response?: Response }).response;
  if (res instanceof Response) {
    const ancestors = frameAncestorsFor(url.hostname, url.pathname);
    res.headers.set("content-security-policy", `frame-ancestors ${ancestors}`);
    res.headers.delete("x-frame-options");
    if (ancestors === "'none'") res.headers.set("x-frame-options", "DENY");
    // The setup address carries a one-time token, so never send a referrer.
    if (url.pathname === EMBED_PATH) {
      res.headers.set("referrer-policy", "no-referrer");
      res.headers.set("cache-control", "no-store");
    }
  }
  return result;
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, frameGuardMiddleware],
}));
