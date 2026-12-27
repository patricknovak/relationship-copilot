// Edge caching for responses that are constant but expensive to produce on
// a Worker. Today that is the Open Graph images: vinext renders them
// (satori + resvg in WASM) on every request, ~1–2.5 s of CPU, while Vercel
// served them as static files. Pure so the cache-key rules are unit-tested.

// Social crawlers re-fetch og:image on every share. The App Router appends a
// content hash (`?8d3926ed…`) to the og:image URL, so a design change yields a
// new URL and a new cache entry; a long TTL is safe.
export const OG_CACHE_CONTROL = "public, max-age=86400, s-maxage=604800";

/**
 * Cache key for a cacheable request, or null when the request must always go
 * to the app. Only GET, only the OG image routes. The invite image is the
 * same for every code by design (app/invite/[code]/opengraph-image.tsx keeps
 * inviter names and codes out of unfurl caches), so all codes share one key.
 */
export function edgeCacheKey(method: string, rawUrl: string): string | null {
  if (method !== "GET") return null;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const hash = url.search; // the App Router's content hash, or ""
  if (url.pathname === "/opengraph-image") {
    return `${url.origin}/opengraph-image${hash}`;
  }
  if (/^\/invite\/[^/]+\/opengraph-image$/.test(url.pathname)) {
    return `${url.origin}/invite/_/opengraph-image${hash}`;
  }
  // One card per New Year question. The query plays no part in the picture, so
  // it plays none in the key; an unknown id is a 404 and is never stored.
  if (/^\/questions\/new-year\/[a-z-]+\/preview\.png$/.test(url.pathname)) {
    return `${url.origin}${url.pathname}`;
  }
  return null;
}

/**
 * Whether an app response may be stored under an edge cache key. One that
 * sets a cookie belongs to a single visitor, so it is passed through as is.
 */
export function isCacheableResponse(status: number, headers: Headers): boolean {
  return (
    status === 200 &&
    !headers.has("set-cookie") &&
    (headers.get("content-type") ?? "").startsWith("image/")
  );
}
