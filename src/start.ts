import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { withFrameHeaders } from "@/lib/frame-policy";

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
  const holder = result as { response?: Response };
  if (holder.response instanceof Response) {
    const url = new URL(request.url);
    const guarded = withFrameHeaders(holder.response, url.hostname, url.pathname);
    if (guarded !== holder.response) holder.response = guarded;
  }
  return result;
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [errorMiddleware, csrfMiddleware, frameGuardMiddleware],
}));
