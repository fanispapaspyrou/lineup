import { describe, expect, it } from "vitest";
import { ALL_SEO_PAGES, GUIDES_INDEX } from "./pages.ts";

const INDEXABLE_PATHS = new Set([
  "/",
  "/privacy",
  GUIDES_INDEX.path,
  ...ALL_SEO_PAGES.map((page) => page.path),
]);
const LINK_PATTERN = /\[[^\]]+\]\((\/[^)]+)\)/g;

describe("SEO content catalogue", () => {
  it("uses unique canonical-looking paths", () => {
    const paths = ALL_SEO_PAGES.map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) {
      expect(path.startsWith("/")).toBe(true);
      expect(path.endsWith("/")).toBe(false);
    }
  });

  it("keeps every page substantive and internally linked", () => {
    for (const page of ALL_SEO_PAGES) {
      expect(page.sections.length, page.path).toBeGreaterThanOrEqual(3);
      expect(page.faqs.length, page.path).toBeGreaterThanOrEqual(3);
      expect(page.related.length, page.path).toBeGreaterThanOrEqual(3);
      expect(page.description.length, page.path).toBeGreaterThan(80);
      expect(page.intro.length, page.path).toBeGreaterThan(120);
    }
  });

  it("uses valid breadcrumbs", () => {
    for (const page of ALL_SEO_PAGES) {
      expect(page.breadcrumbs[0], page.path).toEqual({ label: "Home", href: "/" });
      expect(page.breadcrumbs.at(-1)?.href, page.path).toBeUndefined();
    }
  });

  it("points markdown-style inline links at known public routes", () => {
    const allowed = new Set([...INDEXABLE_PATHS, "/signup"]);
    for (const page of ALL_SEO_PAGES) {
      for (const link of [...page.related, ...page.breadcrumbs]) {
        if (link.href !== undefined) expect(allowed.has(link.href), link.href).toBe(true);
      }
      for (const section of page.sections) {
        for (const source of section.sources ?? [])
          expect(new URL(source.href).protocol).toBe("https:");
      }
      const copy = [
        page.intro,
        ...page.sections.flatMap((section) => [...section.paragraphs, ...(section.bullets ?? [])]),
      ].join("\n");
      for (const match of copy.matchAll(LINK_PATTERN)) {
        expect(allowed.has(match[1] ?? ""), `${page.path} links to ${match[1] ?? ""}`).toBe(true);
      }
    }
  });

  it("keeps editorial articles under the guides section", () => {
    for (const page of ALL_SEO_PAGES.filter((candidate) => candidate.kind === "article")) {
      expect(page.path.startsWith("/guides/"), page.path).toBe(true);
      expect(
        page.breadcrumbs.some((crumb) => crumb.href === "/guides"),
        page.path,
      ).toBe(true);
    }
  });
});
