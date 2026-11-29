// youtubeCache.js
// Protects the tiny YouTube Data API quota (about 100 searches/day by default).
//
//   - One shared cache for ALL users, keyed by the search. Same topic = one search.
//   - Identical requests arriving together share ONE YouTube call (coalescing).
//   - Results are saved in Firestore (youtube_cache/*) so a restart keeps them.
//   - On a quota error, old cached results are served instead of an error.
//   - Hard stops so quota can't be burned: a daily search limit and a
//     per-user hourly limit on UNCACHED searches (cache hits are free).
//
// Usage (server.js):
//   const youtubeCache = createYouTubeCache({ db, FieldValue });
//   const { value, source, notice } = await youtubeCache.getOrLoad(key, loader, { userKey });
//   source = "cache" | "network" | "stale"

import crypto from "crypto";

const HOUR = 60 * 60 * 1000;
const TTL_MS = Number(process.env.YOUTUBE_CACHE_TTL_HOURS || 24) * HOUR; // "fresh" window
const STALE_MS = Number(process.env.YOUTUBE_CACHE_STALE_DAYS || 30) * 24 * HOUR; // usable when YouTube fails
const DAILY_SEARCH_LIMIT = Number(process.env.YOUTUBE_DAILY_SEARCH_LIMIT || 90); // keep under the 100/day quota
const USER_SEARCHES_PER_HOUR = Number(process.env.YOUTUBE_USER_SEARCHES_PER_HOUR || 8);
const QUOTA_COOLDOWN_MS = 30 * 60 * 1000; // after a quota error, stop calling YouTube for a while
const MAX_MEMORY_ENTRIES = 300;
const COLLECTION = "youtube_cache";
const USAGE_COLLECTION = "youtube_usage";

// YouTube's quota resets at midnight Pacific Time, so count "days" the same way.
const ptDayKey = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const hashKey = (key) => crypto.createHash("sha1").update(key).digest("hex");

function limitError(message, status = 429) {
  const e = new Error(message);
  e.status = status;
  e.userMessage = message;
  return e;
}

export function createYouTubeCache({ db, FieldValue }) {
  const memory = new Map(); // key -> { value, fetchedAt }
  const inflight = new Map(); // key -> Promise
  const userUse = new Map(); // userKey -> number[] (timestamps of uncached searches)
  let blockedUntil = 0;
  let usage = { day: ptDayKey(), searches: 0 };

  function rollDay() {
    const day = ptDayKey();
    if (usage.day !== day) {
      usage = { day, searches: 0 };
      blockedUntil = 0; // quota is fresh again
    }
  }

  function memSet(key, entry) {
    memory.delete(key);
    memory.set(key, entry);
    while (memory.size > MAX_MEMORY_ENTRIES) memory.delete(memory.keys().next().value);
  }

  const isFresh = (entry) => !!entry && Date.now() - entry.fetchedAt < TTL_MS;
  const isUsable = (entry) => !!entry && Date.now() - entry.fetchedAt < STALE_MS;

  async function readStore(key) {
    try {
      const snap = await db.collection(COLLECTION).doc(hashKey(key)).get();
      if (!snap.exists) return null;
      const d = snap.data();
      if (d?.key !== key || !d?.json) return null;
      return { value: JSON.parse(d.json), fetchedAt: Number(d.fetchedAt) || 0 };
    } catch (error) {
      console.warn("[YouTube cache] read failed:", error?.message || error);
      return null;
    }
  }

  function writeStore(key, entry) {
    db.collection(COLLECTION)
      .doc(hashKey(key))
      .set({ key, json: JSON.stringify(entry.value), fetchedAt: entry.fetchedAt })
      .catch((error) => console.warn("[YouTube cache] write failed:", error?.message || error));
  }

  function countSearch(userKey) {
    rollDay();
    usage.searches += 1;
    db.collection(USAGE_COLLECTION)
      .doc(usage.day)
      .set({ date: usage.day, searches: FieldValue.increment(1) }, { merge: true })
      .catch(() => {});
    if (userKey) {
      const recent = (userUse.get(userKey) || []).filter((t) => Date.now() - t < HOUR);
      recent.push(Date.now());
      userUse.set(userKey, recent);
    }
  }

  // Returns null if a YouTube call is allowed, otherwise { message, status }.
  function networkBlock(userKey) {
    rollDay();
    if (Date.now() < blockedUntil) {
      return { message: "Video search is resting for now. Please try again later.", status: 503 };
    }
    if (usage.searches >= DAILY_SEARCH_LIMIT) {
      return { message: "Today's video search limit was reached. Saved videos still work; new searches resume tomorrow.", status: 503 };
    }
    if (userKey) {
      const recent = (userUse.get(userKey) || []).filter((t) => Date.now() - t < HOUR);
      if (recent.length >= USER_SEARCHES_PER_HOUR) {
        return { message: "You're searching a lot! Please wait a bit before trying new searches.", status: 429 };
      }
    }
    return null;
  }

  /**
   * Fresh cache hit -> return it. Otherwise one shared YouTube call (via `loader`).
   * `loader` must throw an Error with `quotaExceeded = true` when YouTube says quota is used up.
   */
  function getOrLoad(key, loader, { userKey } = {}) {
    const hit = memory.get(key);
    if (isFresh(hit)) return Promise.resolve({ value: hit.value, source: "cache" });
    if (inflight.has(key)) return inflight.get(key);

    const job = (async () => {
      const stored = hit || (await readStore(key));
      if (isFresh(stored)) {
        memSet(key, stored);
        return { value: stored.value, source: "cache" };
      }

      const staleOrThrow = (message, status, original) => {
        if (isUsable(stored)) {
          return { value: stored.value, source: "stale", notice: "Showing saved results. Fresh video search is limited right now." };
        }
        if (original) throw original;
        throw limitError(message, status);
      };

      const block = networkBlock(userKey);
      if (block) return staleOrThrow(block.message, block.status);

      countSearch(userKey);
      try {
        const value = await loader();
        const entry = { value, fetchedAt: Date.now() };
        memSet(key, entry);
        writeStore(key, entry);
        return { value, source: "network" };
      } catch (error) {
        if (error?.quotaExceeded) {
          blockedUntil = Date.now() + QUOTA_COOLDOWN_MS;
          console.warn("[YouTube cache] YouTube quota exceeded; pausing searches for 30 min.");
          return staleOrThrow("Video search is resting for now. Please try again later.", 503);
        }
        return staleOrThrow(null, null, error);
      }
    })().finally(() => inflight.delete(key));

    inflight.set(key, job);
    return job;
  }

  /** Load today's search count after a restart. */
  async function seed() {
    try {
      rollDay();
      const snap = await db.collection(USAGE_COLLECTION).doc(usage.day).get();
      if (snap.exists) usage.searches = Math.max(usage.searches, Number(snap.data()?.searches) || 0);
    } catch (error) {
      console.warn("[YouTube cache] could not load today's usage:", error?.message || error);
    }
  }

  function stats() {
    rollDay();
    return { day: usage.day, searchesToday: usage.searches, dailyLimit: DAILY_SEARCH_LIMIT, cachedInMemory: memory.size, pausedMs: Math.max(0, blockedUntil - Date.now()) };
  }

  return { getOrLoad, seed, stats };
}