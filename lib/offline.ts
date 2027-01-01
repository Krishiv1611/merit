import type { Keep } from "@/public/understudy.mjs";

/** Prices this visitor has seen, in their own browser. */
export const inBrowser: Keep = {
  get: async (key) => JSON.parse(localStorage.getItem(`merit:${key}`) ?? "null"),
  set: async (key, entry) => localStorage.setItem(`merit:${key}`, JSON.stringify(entry)),
};

/** Puts this page, everything it has loaded, and the voices in the browser. True when it can do without the internet. */
export async function getReady(page: string, more: string[] = []): Promise<boolean> {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !("caches" in window)) return false;
  try {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const kept = await caches.open("merit-stage");
    const loaded = performance.getEntriesByType("resource").map((e) => e.name).filter((u) => u.startsWith(`${location.origin}/_next/`));
    await Promise.all([page, ...new Set(loaded), ...more].map(async (u) => { const r = await fetch(u, { cache: "reload" }); if (r.ok) await kept.put(u, r); else throw new Error(u); }));
    return true;
  } catch { return false; }
}
