import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";
import {
  HOME_FAQS,
  SEO_DATE,
  SITE_NAME,
  SITE_ORIGIN,
  type Faq,
  type SeoPageContent,
} from "../../src/seo/content.js";
import { ALL_SEO_PAGES, GUIDES_INDEX } from "../../src/seo/pages.js";

const DIST = path.resolve("dist");
const SEO_BLOCK = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->/;
const ROOT_HTML = /<div id="root"><\/div>/;

interface RouteSpec {
  path: string;
  title: string;
  description: string;
  page?: SeoPageContent;
  kind: "home" | "privacy" | "index" | "guide";
}

const OG_DESCRIPTION =
  "Hackathons, fellowships, conferences and meetups, scouted daily and scored 0 to 10 for your interests, goals and city.";

const ROUTES: readonly RouteSpec[] = [
  {
    path: "/",
    kind: "home",
    title: "Lineup — Tech opportunities scored for you",
    description:
      "Lineup scouts hackathons, fellowships, conferences and meetups every morning, then scores each tech opportunity 0 to 10 for you with the reason why.",
  },
  {
    path: "/privacy",
    kind: "privacy",
    title: "Privacy policy — Lineup",
    description:
      "What Lineup collects, why, which processors help run the service, and the choices you have over your data.",
  },
  {
    path: GUIDES_INDEX.path,
    kind: "index",
    title: GUIDES_INDEX.title,
    description: GUIDES_INDEX.description,
  },
  ...ALL_SEO_PAGES.map((page) => ({
    path: page.path,
    kind: "guide" as const,
    title: page.title,
    description: page.description,
    page,
  })),
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function absoluteUrl(routePath: string): string {
  return routePath === "/" ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${routePath}`;
}

function faqJsonLd(faqs: readonly Faq[]): Record<string, unknown> {
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}

function organizationJsonLd(): Record<string, unknown> {
  return {
    "@type": "Organization",
    "@id": `${SITE_ORIGIN}/#organization`,
    name: SITE_NAME,
    alternateName: "Lineup app",
    url: `${SITE_ORIGIN}/`,
    description:
      "Lineup is an installable web application that scouts tech opportunities and scores them 0 to 10 for each user.",
    logo: {
      "@type": "ImageObject",
      url: `${SITE_ORIGIN}/icons/icon-512.png`,
      width: 512,
      height: 512,
    },
    sameAs: ["https://github.com/fanispapaspyrou/lineup"],
  };
}

function jsonLdFor(route: RouteSpec): Record<string, unknown> {
  const url = absoluteUrl(route.path);
  if (route.kind === "home") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        organizationJsonLd(),
        {
          "@type": "WebSite",
          "@id": `${SITE_ORIGIN}/#website`,
          url: `${SITE_ORIGIN}/`,
          name: SITE_NAME,
          description: route.description,
          publisher: { "@id": `${SITE_ORIGIN}/#organization` },
        },
        {
          "@type": "WebApplication",
          name: SITE_NAME,
          url: `${SITE_ORIGIN}/`,
          applicationCategory: "ProductivityApplication",
          operatingSystem: "Web browser",
          description: route.description,
          publisher: { "@id": `${SITE_ORIGIN}/#organization` },
        },
        { ...faqJsonLd(HOME_FAQS), "@id": `${SITE_ORIGIN}/#faq` },
      ],
    };
  }

  const pageType =
    route.kind === "index"
      ? "CollectionPage"
      : route.page?.kind === "article"
        ? "Article"
        : "WebPage";
  const pageSchema: Record<string, unknown> = {
    "@type": pageType,
    "@id": `${url}#webpage`,
    url,
    name: route.title,
    description: route.description,
    isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
    about: { "@id": `${SITE_ORIGIN}/#organization` },
    author: { "@id": `${SITE_ORIGIN}/#organization` },
    datePublished: SEO_DATE,
    dateModified: SEO_DATE,
  };
  if (route.page?.kind === "article") {
    pageSchema.headline = route.page.heading;
    pageSchema.publisher = { "@id": `${SITE_ORIGIN}/#organization` };
    pageSchema.image = `${SITE_ORIGIN}/og.png`;
    pageSchema.mainEntityOfPage = url;
  }
  if (route.kind === "index") {
    pageSchema.mainEntity = {
      "@type": "ItemList",
      itemListElement: ALL_SEO_PAGES.map((page, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: page.heading,
        url: absoluteUrl(page.path),
      })),
    };
  }

  const graph: Record<string, unknown>[] = [organizationJsonLd(), pageSchema];

  if (route.page !== undefined) {
    graph.push({ ...faqJsonLd(route.page.faqs), "@id": `${url}#faq` });
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: route.page.breadcrumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.label,
        ...(crumb.href === undefined ? {} : { item: absoluteUrl(crumb.href) }),
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function renderSeoBlock(
  route: Pick<RouteSpec, "path" | "title" | "description"> & {
    jsonLd?: Record<string, unknown>;
    page?: SeoPageContent;
  },
): string {
  const url = absoluteUrl(route.path);
  const title = escapeHtml(route.title);
  const description = escapeHtml(route.description);
  const ogDescription = escapeHtml(route.path === "/" ? OG_DESCRIPTION : route.description);
  const ogType = route.page?.kind === "article" ? "article" : "website";
  const jsonLd = route.jsonLd ?? jsonLdFor(route as RouteSpec);
  const json = JSON.stringify(jsonLd).replaceAll("<", "\\u003c");
  return `<!-- seo:start -->
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="index,follow" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${ogDescription}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${SITE_ORIGIN}/og.png" />
    <meta property="og:image:alt" content="Lineup — tech opportunities scored for you" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${ogDescription}" />
    <meta name="twitter:image" content="${SITE_ORIGIN}/og.png" />
    <script type="application/ld+json">${json}</script>
    <!-- seo:end -->`;
}

export function injectPrerenderedHtml(shell: string, routePath: string, html: string): string {
  if (!ROOT_HTML.test(shell)) throw new Error("dist/index.html does not contain an empty #root");
  return shell.replace(
    ROOT_HTML,
    () => `<div id="root" data-prerendered-path="${escapeHtml(routePath)}">${html}</div>`,
  );
}

export function withSeoBlock(shell: string, block: string): string {
  if (!SEO_BLOCK.test(shell)) throw new Error("index.html is missing the seo marker block");
  return shell.replace(SEO_BLOCK, () => block);
}

export function privateShell(shell: string): string {
  return withSeoBlock(
    shell,
    '<title>Lineup</title>\n    <meta name="robots" content="noindex,nofollow" />',
  );
}

export function outputFileFor(routePath: string): string {
  if (routePath === "/") return path.join(DIST, "index.html");
  return path.join(DIST, routePath.slice(1), "index.html");
}

export function replacePrecacheRevision(sw: string, url: string, revision: string): string {
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(\\{url:"${escaped}",revision:")[a-f0-9]{32}("\\})`);
  if (!pattern.test(sw)) throw new Error(`service worker is missing the precache entry for ${url}`);
  return sw.replace(pattern, `$1${revision}$2`);
}

export function sitemapXml(routes: readonly RouteSpec[]): string {
  const urls = routes
    .map(
      (route) => `  <url>
    <loc>${absoluteUrl(route.path)}</loc>
    <lastmod>${SEO_DATE}</lastmod>
  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

function renderRoute(
  route: RouteSpec,
  modules: {
    Landing: React.ComponentType;
    Privacy: React.ComponentType;
    SeoPage: React.ComponentType<{ page: SeoPageContent }>;
    SeoIndexPage: React.ComponentType;
    SessionContext: React.ComponentType<{
      value: { status: "signed-out" };
      children?: React.ReactNode;
    }>;
    StaticRouter: React.ComponentType<{ location: string; children?: React.ReactNode }>;
  },
): string {
  const { Landing, Privacy, SeoPage, SeoIndexPage, SessionContext, StaticRouter } = modules;
  const page =
    route.kind === "home"
      ? React.createElement(Landing)
      : route.kind === "privacy"
        ? React.createElement(Privacy)
        : route.kind === "index"
          ? React.createElement(SeoIndexPage)
          : React.createElement(SeoPage, { page: route.page as SeoPageContent });
  return renderToString(
    React.createElement(
      StaticRouter,
      { location: route.path },
      React.createElement(SessionContext, { value: { status: "signed-out" } }, page),
    ),
  );
}

export async function prerender(): Promise<void> {
  const shell = await readFile(path.join(DIST, "index.html"), "utf8");
  const appShell = privateShell(shell);
  await writeFile(path.join(DIST, "app-shell.html"), appShell);

  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const [landingModule, privacyModule, seoModule, sessionModule, reactRouter] = await Promise.all(
      [
        vite.ssrLoadModule("/src/pages/Landing.tsx"),
        vite.ssrLoadModule("/src/pages/Privacy.tsx"),
        vite.ssrLoadModule("/src/pages/SeoPages.tsx"),
        vite.ssrLoadModule("/src/lib/session-context.ts"),
        import("react-router"),
      ],
    );
    const modules = {
      Landing: landingModule.Landing as React.ComponentType,
      Privacy: privacyModule.Privacy as React.ComponentType,
      SeoPage: seoModule.SeoPage as React.ComponentType<{ page: SeoPageContent }>,
      SeoIndexPage: seoModule.SeoIndexPage as React.ComponentType,
      SessionContext: sessionModule.SessionContext as React.ComponentType<{
        value: { status: "signed-out" };
        children?: React.ReactNode;
      }>,
      StaticRouter: reactRouter.StaticRouter as React.ComponentType<{
        location: string;
        children?: React.ReactNode;
      }>,
    };

    for (const route of ROUTES) {
      const html = renderRoute(route, modules);
      const withMeta = withSeoBlock(shell, renderSeoBlock({ ...route, jsonLd: jsonLdFor(route) }));
      const output = injectPrerenderedHtml(withMeta, route.path, html);
      const file = outputFileFor(route.path);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, output);
      console.log(`prerendered ${route.path} -> ${path.relative(process.cwd(), file)}`);
    }
    await writeFile(path.join(DIST, "sitemap.xml"), sitemapXml(ROUTES));

    // vite-plugin-pwa hashes index.html before this post-processing step. Keep the precache
    // revision truthful after prerendering, or service-worker installation can fail validation.
    const indexRevision = createHash("md5")
      .update(await readFile(path.join(DIST, "index.html")))
      .digest("hex");
    const swPath = path.join(DIST, "sw.js");
    const sw = await readFile(swPath, "utf8");
    const withHome = replacePrecacheRevision(sw, "index.html", indexRevision);
    const shellRevision = createHash("md5").update(appShell).digest("hex");
    await writeFile(swPath, replacePrecacheRevision(withHome, "app-shell.html", shellRevision));
    console.log(
      `prerendered ${String(ROUTES.length)} routes, wrote sitemap.xml and repaired sw.js`,
    );
  } finally {
    await vite.close();
  }
}

const direct =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (direct) {
  prerender().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
