import { describe, expect, it } from "vitest";
import { frameAncestorsFor, isEditorPreviewHost } from "./frame-policy";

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
