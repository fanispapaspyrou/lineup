import { useEffect, useRef } from "react";
import { api } from "./api.ts";

/** Observe rendered For you cards. Opening details also qualifies as a view. */
export function useRecommendationViews(enabled: boolean) {
  const reported = useRef(new Set<number>());
  const opened = useRef(new Set<number>());
  const record = (seen: number[], clicks: number[]) => {
    for (const id of seen) reported.current.add(id);
    for (const id of clicks) opened.current.add(id);
    void api("/recommendations", {
      method: "POST",
      body: JSON.stringify({ seen, opened: clicks }),
    }).catch(() => {
      // Analytics is best-effort. Allow the next observation to retry.
      for (const id of seen) reported.current.delete(id);
      for (const id of clicks) opened.current.delete(id);
    });
  };
  // Reconnect on render as filtering, pagination and scoring replace the card nodes.
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (document.hidden) return;
        const seen: number[] = [];
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
          const id = Number(entry.target.getAttribute("data-event-id"));
          if (!reported.current.has(id)) seen.push(id);
          observer.unobserve(entry.target);
        }
        for (let i = 0; i < seen.length; i += 50) record(seen.slice(i, i + 50), []);
      },
      { threshold: 0.5 },
    );
    const observe = () => {
      if (document.hidden) return;
      observer.disconnect();
      for (const node of document.querySelectorAll("[data-recommendation]")) {
        if (!reported.current.has(Number(node.getAttribute("data-event-id"))))
          observer.observe(node);
      }
    };
    observe();
    document.addEventListener("visibilitychange", observe);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", observe);
    };
  });
  return (id: number) => {
    if (enabled && !opened.current.has(id)) record([], [id]);
  };
}
