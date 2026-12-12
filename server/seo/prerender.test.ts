import { describe, expect, it } from "vitest";
import {
  injectPrerenderedHtml,
  outputFileFor,
  privateShell,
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

  it("keeps all public metadata out of the private offline and auth shell", () => {
    const result = privateShell(
      shell.replace(
        "<title>Old</title>",
        '<link rel="canonical" href="/" /><meta name="robots" content="index,follow" />',
      ),
    );
    expect(result).toContain("noindex,nofollow");
    expect(result).not.toContain("canonical");
    expect(result.match(/<title>/g)).toHaveLength(1);
    expect(result).toContain('<div id="root"></div>');
  });

  it("keeps literal dollar sequences in content and metadata", () => {
    const text = "Prize $&";
    expect(injectPrerenderedHtml(shell, "/", text)).toContain(text);
    expect(withSeoBlock(shell, text)).toContain(text);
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
