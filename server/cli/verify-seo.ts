/** Read-only release check. Verify the actual CDN responses before submitting a sitemap. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { SITE_ORIGIN } from "../../src/seo/content.js";
import { ALL_SEO_PAGES, GUIDES_INDEX } from "../../src/seo/pages.js";

async function get(path: string) {
  const response = await fetch(SITE_ORIGIN + path, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, 200, path);
  return response;
}

const robots = await get("/robots.txt");
assert.match(robots.headers.get("content-type") ?? "", /^text\/plain/);
const directives = (await robots.text())
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith("#"));
assert.deepEqual(directives, [
  "User-agent: *",
  "Allow: /",
  "Disallow: /api/",
  "Disallow: /ingest/",
  `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
]);
const sitemap = await get("/sitemap.xml");
assert.match(sitemap.headers.get("content-type") ?? "", /xml/);
const paths = ["/", "/privacy", GUIDES_INDEX.path, ...ALL_SEO_PAGES.map(({ path }) => path)];
const locations = Array.from(
  (await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g),
  (match) => match[1],
);
assert.deepEqual(locations.sort(), paths.map((path) => SITE_ORIGIN + path).sort());

const sw = await (await get("/sw.js")).text();
function verifyRevision(file: string, html: string) {
  const rev = createHash("md5").update(html).digest("hex");
  assert.ok(
    sw.includes(`url:"${file}",revision:"${rev}"`),
    `Check the cached revision for ${file}`,
  );
}
const titles = new Set<string>();
for (const path of paths) {
  const response = await get(path);
  assert.doesNotMatch(response.headers.get("x-robots-tag") ?? "", /noindex|none/i, path);
  const html = await response.text();
  assert.ok(html.includes('name="robots" content="index,follow"'), path);
  assert.equal(html.match(/<meta name="robots"/g)?.length, 1, path);
  const url = SITE_ORIGIN + path;
  const title = html.match(/<title>(.+?)<\/title>/)?.[1];
  assert.ok(title && !titles.has(title), path);
  titles.add(title);
  assert.equal(html.match(/<title>/g)?.length, 1, path);
  assert.equal(html.match(/rel="canonical"/g)?.length, 1, path);
  assert.ok(html.includes(`rel="canonical" href="${url}"`), path);
  assert.ok(html.includes(`data-prerendered-path="${path}"`) && html.includes("<h1"), path);
  assert.ok(html.includes(`property="og:url" content="${url}"`), path);
  assert.ok(html.includes('name="twitter:card" content="summary_large_image"'), path);
  const schema = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(schema, path);
  const graph = JSON.stringify(JSON.parse(schema));
  const types =
    path === "/"
      ? ["WebSite", "WebApplication"]
      : path === GUIDES_INDEX.path
        ? ["CollectionPage", "ItemList"]
        : path === "/privacy"
          ? ["WebPage"]
          : [path.startsWith("/guides/") ? "Article" : "WebPage", "FAQPage", "BreadcrumbList"];
  for (const type of types)
    assert.ok(graph.includes(`"@type":"${type}"`), `${path} missing ${type}`);
  if (path === "/") verifyRevision("index.html", html);
}
const privatePaths = [
  "/app",
  "/sources",
  "/onboarding",
  "/signin",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/app-shell.html",
];
for (const path of privatePaths) {
  const response = await get(path);
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow", path);
  const html = await response.text();
  assert.ok(html.includes("noindex") && !html.includes('rel="canonical"'), path);
  if (path === "/app-shell.html") verifyRevision("app-shell.html", html);
}
const image = await get("/og.png");
assert.equal(image.headers.get("content-type"), "image/png");
assert.match(image.headers.get("cache-control") ?? "", /max-age=604800/);
const png = Buffer.from(await image.arrayBuffer());
assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
console.log(
  `Verified ${String(paths.length)} public pages, ${String(privatePaths.length)} noindex routes, sitemap, robots, service worker and share image.`,
);
