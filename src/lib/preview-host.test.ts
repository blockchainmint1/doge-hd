import { describe, expect, it } from "vitest";
import { isPreviewOrLocalHost, withSecurityHeaders } from "./preview-host";

describe("framing protection", () => {
  it("blocks framing on the public site", () => {
    for (const host of ["doge.honest.money", "doge-hd.lovable.app"]) {
      const r = withSecurityHeaders(new Request(`https://${host}/wallet`), new Response("ok"));
      expect(r.headers.get("X-Frame-Options")).toBe("DENY");
      expect(r.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    }
  });
  it("leaves previews and localhost embeddable", () => {
    for (const host of [
      "localhost",
      "id-preview--ec490c69-8baf-49b0-9364-7f88cbe623b2.lovable.app",
      "id-preview-6--ec490c69-8baf-49b0-9364-7f88cbe623b2.lovable.app",
      "preview--doge-hd.lovable.app",
    ]) {
      expect(isPreviewOrLocalHost(host)).toBe(true);
      const r = withSecurityHeaders(new Request(`https://${host}/wallet`), new Response("ok"));
      expect(r.headers.get("X-Frame-Options")).toBeNull();
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
  });
});
