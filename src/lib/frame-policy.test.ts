import { describe, expect, it } from "vitest";
import { frameAncestorsFor, isEditorPreviewHost, mergeFrameAncestors, withFrameHeaders } from "./frame-policy";

describe("live-site framing protection", () => {
  it("denies framing on the public site, including account and admin pages", () => {
    for (const host of ["vector-pay.com", "www.vector-pay.com", "vector-pay.lovable.app"]) {
      expect(frameAncestorsFor(host, "/")).toBe("'none'");
      expect(frameAncestorsFor(host, "/dashboard")).toBe("'none'");
      expect(frameAncestorsFor(host, "/admin")).toBe("'none'");
      expect(frameAncestorsFor(host, "/cash-out")).toBe("'none'");
    }
  });

  it("allows only BeeKeeper to frame the setup page on the public site", () => {
    expect(frameAncestorsFor("vector-pay.com", "/embed/setup")).toBe("https://beekeeper.money");
  });

  it("allows the editor on real preview hosts without allowing arbitrary sites", () => {
    const hosts = [
      "id-preview--2a1ae7ff-df30-4165-a7cd-9346d21ee813.lovable.app",
      "id-preview-6--2a1ae7ff-df30-4165-a7cd-9346d21ee813.lovable.app",
      "id-preview-83d43dc--2a1ae7ff-df30-4165-a7cd-9346d21ee813.lovable.app",
      "preview--vector-pay.lovable.app",
      "live--2a1ae7ff-df30-4165-a7cd-9346d21ee813.workspace.lovable.app",
    ];
    for (const host of hosts) {
      expect(isEditorPreviewHost(host)).toBe(true);
      expect(frameAncestorsFor(host, "/dashboard")).toContain("https://lovable.dev");
      expect(frameAncestorsFor(host, "/dashboard")).not.toContain("beekeeper.money");
      expect(frameAncestorsFor(host, "/embed/setup")).toContain("https://beekeeper.money");
      expect(frameAncestorsFor(host, "/embed/setup")).toContain("https://lovable.dev");
    }
  });

  it("does not trust a preview-looking name on an unrecognised suffix", () => {
    expect(isEditorPreviewHost("id-preview--anything.vector-pay.com")).toBe(false);
    expect(isEditorPreviewHost("preview--anything.example.com")).toBe(false);
    expect(frameAncestorsFor("id-preview--anything.vector-pay.com", "/dashboard")).toBe("'none'");
  });
});

describe("framing rule is merged, not replaced", () => {
  it("keeps other page-safety rules", () => {
    expect(mergeFrameAncestors("script-src 'self'; frame-ancestors https://evil.example", "'none'")).toBe(
      "script-src 'self'; frame-ancestors 'none'",
    );
    expect(mergeFrameAncestors(null, "'none'")).toBe("frame-ancestors 'none'");
  });
  it("still protects a redirect whose headers are locked", () => {
    const locked = Response.redirect("https://vector-pay.com/dashboard", 302);
    const out = withFrameHeaders(locked, "vector-pay.com", "/old");
    expect(out.status).toBe(302);
    expect(out.headers.get("location")).toBe("https://vector-pay.com/dashboard");
    expect(out.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(out.headers.get("x-frame-options")).toBe("DENY");
  });
  it("leaves an ordinary response in place", () => {
    const res = new Response("ok", { headers: { "content-security-policy": "script-src 'self'" } });
    expect(withFrameHeaders(res, "vector-pay.com", "/cash-out")).toBe(res);
    expect(res.headers.get("content-security-policy")).toBe("script-src 'self'; frame-ancestors 'none'");
  });
});
