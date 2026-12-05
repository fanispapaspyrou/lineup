/**
 * Fixed topic vocabulary for event tags (SPEC "Ingestion" step 4). Extraction prefers these; free
 * tags are allowed too. Shared by the SPA (interest chips) and the server, so no imports here.
 */
export const TAG_VOCABULARY = [
  "ai",
  "machine learning",
  "robotics",
  "web",
  "mobile",
  "data",
  "cloud",
  "security",
  "devtools",
  "open source",
  "hardware",
  "startups",
  "founders",
  "product",
  "design",
  "fintech",
  "climate",
  "health",
  "gaming",
  "quantum",
  "research",
] as const;

export const MAX_TAGS = 6;
