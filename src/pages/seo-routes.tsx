import { SEO_PAGES, type SeoPageContent } from "../seo/content.ts";
import { SeoPage } from "./SeoPages.tsx";

function pageAt(path: string): SeoPageContent {
  const page = SEO_PAGES.find((candidate) => candidate.path === path);
  if (page === undefined) throw new Error(`Missing SEO page content for ${path}`);
  return page;
}

export function HackathonsPage() {
  return <SeoPage page={pageAt("/hackathons")} />;
}

export function AthensHackathonsPage() {
  return <SeoPage page={pageAt("/hackathons/athens")} />;
}

export function StudentOpportunitiesPage() {
  return <SeoPage page={pageAt("/tech-opportunities-for-students")} />;
}
