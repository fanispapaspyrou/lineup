import { describe, expect, it } from "vitest";
import {
  injectPrerenderedHtml,
  outputFileFor,
  replacePrecacheRevision,
  sitemapXml,
  withSeoBlock,
} from "./prerender.js";

const shell = `<html><head><!-- seo:start --><title>Old</title><!-- seo:end --></head><body><div id="root"></div></body></html>`;

describe("SEO prerender HTML helpers", () => {
  it("replaces the marked SEO block", () => {
    expect(withSeoBlock(shell, "<!-- seo:start --><title>New</title><!-- seo:end -->")).toContain(
      "<title>New</title>",
    );
  });

  it("injects prerendered HTML and marks the route for hydration", () => {
    const output = injectPrerenderedHtml(shell, "/hackathons", "<main>Guide</main>");
    expect(output).toContain('data-prerendered-path="/hackathons"');
    expect(output).toContain("<main>Guide</main>");
  });

  it("writes nested routes as directory indexes", () => {
    expect(outputFileFor("/").endsWith("dist/index.html")).toBe(true);
    expect(outputFileFor("/hackathons/athens").endsWith("dist/hackathons/athens/index.html")).toBe(
      true,
    );
  });

  it("updates the service-worker revision for a prerendered HTML entry", () => {
    const sw = `{url:"index.html",revision:"0123456789abcdef0123456789abcdef"}`;
    expect(replacePrecacheRevision(sw, "index.html", "ffffffffffffffffffffffffffffffff")).toBe(
      `{url:"index.html",revision:"ffffffffffffffffffffffffffffffff"}`,
    );
    expect(() =>
      replacePrecacheRevision("", "index.html", "ffffffffffffffffffffffffffffffff"),
    ).toThrow("missing the precache entry");
  });

  it("writes every prerendered route to the sitemap", () => {
    const xml = sitemapXml([
      { path: "/", kind: "home", title: "Home", description: "Home" },
      { path: "/hackathons", kind: "guide", title: "Guide", description: "Guide" },
    ]);
    expect(xml).toContain("<loc>https://www.meetlineup.app/</loc>");
    expect(xml).toContain("<loc>https://www.meetlineup.app/hackathons</loc>");
  });
});
