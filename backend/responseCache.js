// responseCache.js
// Short-lived in-memory cache for expensive, read-only GET routes.
//
// Why: routes like /admin-analytics read several WHOLE Firestore collections on every
// call. With many users (or one user refreshing) that multiplies Firestore reads.
// This keeps the JSON answer for a few seconds and shares ONE computation between
// requests that arrive together.
//
// Usage (server.js):
//   const responseCache = createResponseCache();
//   app.get("/students", requireAuth, responseCache.middleware(30_000), handler);
//   responseCache.clear();   // call after data changes (server.js does this on write routes)
//
// Put it AFTER auth middleware so unauthenticated requests never reach the cache.
// Only 200 responses are cached; errors are never stored.

export function createResponseCache({ maxEntries = 100 } = {}) {
  const store = new Map(); // key -> { body, expires }
  const inflight = new Map(); // key -> Promise<body | null>

  function middleware(ttlMs) {
    return async function cacheGet(req, res, next) {
      if (!ttlMs || ttlMs <= 0) return next(); // caching switched off
      const key = req.originalUrl;

      const hit = store.get(key);
      if (hit && hit.expires > Date.now()) {
        res.set("X-Cache", "HIT");
        return res.json(hit.body);
      }

      // Same request already being computed? Wait for it instead of repeating the work.
      if (inflight.has(key)) {
        const body = await inflight.get(key);
        if (body !== null) {
          res.set("X-Cache", "HIT");
          return res.json(body);
        }
        return next(); // the first attempt failed; do this request's own work
      }

      let settle;
      inflight.set(
        key,
        new Promise((resolve) => {
          settle = resolve;
        })
      );

      const originalJson = res.json.bind(res);
      let settled = false;
      const finish = (body) => {
        if (settled) return;
        settled = true;
        inflight.delete(key);
        settle(body);
      };

      res.json = (body) => {
        if (res.statusCode === 200) {
          store.delete(key);
          store.set(key, { body, expires: Date.now() + ttlMs });
          while (store.size > maxEntries) store.delete(store.keys().next().value);
          finish(body);
        } else {
          finish(null);
        }
        return originalJson(body);
      };
      res.on("close", () => finish(null)); // request ended without a JSON answer

      res.set("X-Cache", "MISS");
      return next();
    };
  }

  function clear() {
    store.clear();
  }

  return { middleware, clear };
}