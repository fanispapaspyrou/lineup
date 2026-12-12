import { ARTICLE_SEO_PAGES } from "./article-pages.js";
import { CATEGORY_SEO_PAGES } from "./category-pages.js";
import { SEO_PAGES } from "./content.js";
import { PRODUCT_SEO_PAGES } from "./product-pages.js";

export const GUIDES_INDEX = {
  path: "/guides",
  title: "Guides to tech opportunities — Lineup",
  description:
    "Guides to hackathons, student tech opportunities, Athens tech events, fellowships, deadlines and Lineup's scoring method.",
} as const;

export const ALL_SEO_PAGES = [
  ...SEO_PAGES,
  ...CATEGORY_SEO_PAGES,
  ...PRODUCT_SEO_PAGES,
  ...ARTICLE_SEO_PAGES,
];
