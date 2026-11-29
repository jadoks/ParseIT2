// aiGate.js
// One gate in front of every Gemini call so bursts get QUEUED instead of failing.
//
//   - Limits how many Gemini calls run at once (AI_MAX_CONCURRENT).
//   - Extra callers wait in a queue instead of all hitting Gemini together.
//   - The first 429 pauses the WHOLE gate for the delay Gemini asks for, so
//     every user doesn't hammer the API with their own retries.
//   - Retries go to the FRONT of the queue (earlier users aren't punished) and
//     use jitter so retries don't arrive in sync.
//   - Logs tokens + estimated cost of every call and enforces a DAILY BUDGET
//     (AI_DAILY_BUDGET_USD): once reached, calls fail fast instead of draining credits.
//
// Setup in server.js:
//   import { runAI, wrapGenAI, getAIGateStats } from "./aiGate.js";
//   const geminiGameAI = process.env.GEMINI_API_KEY
//     ? wrapGenAI(new GoogleGenerativeAI(process.env.GEMINI_API_KEY))
//     : null;
//
// Tuning: concurrency ~= 0.7 * (RPM limit * avg call seconds / 60).
// e.g. 150 RPM and ~10s calls -> 0.7 * 25 = ~17.

const MAX_CONCURRENT = Number(process.env.AI_MAX_CONCURRENT || 6);
const MAX_QUEUE = Number(process.env.AI_MAX_QUEUE || 80);
const MAX_WAIT_MS = Number(process.env.AI_MAX_QUEUE_WAIT_MS || 90_000);

let active = 0;
let pausedUntil = 0;
let wakeTimer = null;
const queue = []; // { fn, resolve, reject, enqueuedAt }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (ms) => ms * (0.5 + Math.random()); // 50%-150% of ms

function busyError(message) {
  const e = new Error(message);
  e.aiKind = "busy";
  e.status = 503;
  e.fromGate = true; // never retried; the route should tell the user to try again shortly
  return e;
}

function isRateLimit(err) {
  const msg = String(err?.message || "");
  return Number(err?.status) === 429 || /429|quota|rate.?limit|resource.?exhausted|too many requests/i.test(msg);
}

function isTransient(err) {
  const msg = String(err?.message || "");
  const status = Number(err?.status) || 0;
  return status >= 500 || /503|overloaded|high demand|unavailable|fetch failed|econnreset|etimedout|timed? ?out|deadline/i.test(msg);
}

// Gemini usually says how long to wait, e.g. "Please retry in 12.3s".
function retryDelayMs(err) {
  const details = Array.isArray(err?.errorDetails) ? err.errorDetails : [];
  const fromDetails = details.find((d) => d?.retryDelay)?.retryDelay; // "12s"
  const raw = fromDetails || String(err?.message || "").match(/retry in ([\d.]+)s/i)?.[1];
  const seconds = parseFloat(raw);
  return Number.isFinite(seconds) ? Math.min(seconds * 1000, 60_000) : null;
}

function coolDown(ms) {
  pausedUntil = Math.max(pausedUntil, Date.now() + ms);
}

// ---------------------------------------------------------------------------
// Usage + budget
// ---------------------------------------------------------------------------
// $ per 1M tokens [input, output]. Output INCLUDES thinking tokens.
// Override any of these without a code change: AI_PRICES_JSON='{"gemini-3.6-flash":[0.75,3.75]}'
// The Flash-Lite default is deliberately on the high side (a budget guard should
// over-estimate). Check https://ai.google.dev/gemini-api/docs/pricing and override it.
const FLASH_PRICE = Date.now() >= Date.parse("2027-01-01T00:00:00+08:00") ? [1.5, 7.5] : [0.75, 3.75];
const LITE_PRICE = [0.45, 2.7];
let priceOverrides = {};
try {
  priceOverrides = JSON.parse(process.env.AI_PRICES_JSON || "{}");
} catch {
  console.warn("[AI gate] AI_PRICES_JSON is not valid JSON; ignoring it.");
}

function priceFor(model) {
  const name = String(model || "").replace(/^models\//, "");
  if (Array.isArray(priceOverrides[name])) return priceOverrides[name];
  return /lite/i.test(name) ? LITE_PRICE : FLASH_PRICE;
}

const DAILY_BUDGET_USD = Number(process.env.AI_DAILY_BUDGET_USD || 1.0); // 0 disables the cap
const LOG_USAGE = process.env.AI_LOG_USAGE !== "0";

let hooks = {
  dayKey: () => new Date().toISOString().slice(0, 10),
  persist: null, // async (day, delta) => void ; wired in server.js (Firestore)
};
let today = { day: null, usd: 0, calls: 0, tokensIn: 0, tokensOut: 0 };
let pending = null; // delta waiting to be persisted
let flushTimer = null;

export function configureAIGate(opts = {}) {
  hooks = { ...hooks, ...opts };
}

function rollDay() {
  const day = hooks.dayKey();
  if (today.day !== day) today = { day, usd: 0, calls: 0, tokensIn: 0, tokensOut: 0 };
  return day;
}

/** Seed today's totals after a restart (read from Firestore in server.js). */
export function setSpentToday({ day, usd = 0, calls = 0, tokensIn = 0, tokensOut = 0 } = {}) {
  if (rollDay() !== day) return;
  today = { day, usd: Math.max(today.usd, Number(usd) || 0), calls, tokensIn, tokensOut };
}

export function getBudgetStatus() {
  rollDay();
  return { ...today, budgetUsd: DAILY_BUDGET_USD, exhausted: budgetExhausted() };
}

function budgetExhausted() {
  rollDay();
  return DAILY_BUDGET_USD > 0 && today.usd >= DAILY_BUDGET_USD;
}

function flush() {
  flushTimer = null;
  const delta = pending;
  pending = null;
  if (!delta || !hooks.persist) return;
  Promise.resolve(hooks.persist(delta.day, delta)).catch((e) =>
    console.warn("[AI gate] could not save usage:", e?.message || e)
  );
}

/** Record one call's tokens + estimated cost. Never throws. */
export function recordAIUsage(model, usage, label = "AI") {
  try {
    if (!usage) return;
    const tokensIn = Number(usage.promptTokenCount ?? usage.promptTokens) || 0;
    const tokensOut =
      (Number(usage.candidatesTokenCount ?? usage.candidateTokens) || 0) +
      (Number(usage.thoughtsTokenCount ?? usage.thoughtTokens) || 0);
    const [pin, pout] = priceFor(model);
    const usd = (tokensIn * pin + tokensOut * pout) / 1_000_000;
    const day = rollDay();

    today.usd += usd;
    today.calls += 1;
    today.tokensIn += tokensIn;
    today.tokensOut += tokensOut;

    if (!pending) pending = { day, usd: 0, calls: 0, tokensIn: 0, tokensOut: 0, byModel: {} };
    const m = (pending.byModel[model] ||= { usd: 0, calls: 0, tokensIn: 0, tokensOut: 0 });
    for (const t of [pending, m]) {
      t.usd += usd;
      t.calls += 1;
      t.tokensIn += tokensIn;
      t.tokensOut += tokensOut;
    }
    if (!flushTimer) flushTimer = setTimeout(flush, 10_000);

    if (LOG_USAGE) {
      const cap = DAILY_BUDGET_USD > 0 ? `/$${DAILY_BUDGET_USD.toFixed(2)}` : "";
      console.log(
        `[AI usage] ${model} in=${tokensIn} out=${tokensOut} ~$${usd.toFixed(4)} | today $${today.usd.toFixed(3)}${cap} (${today.calls} calls)`
      );
    }
  } catch (error) {
    console.warn("[AI gate] usage logging failed:", error?.message || error);
  }
}

function pump() {
  if (wakeTimer) return;
  const wait = pausedUntil - Date.now();
  if (wait > 0) {
    wakeTimer = setTimeout(() => {
      wakeTimer = null;
      pump();
    }, wait);
    return;
  }
  while (active < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    if (Date.now() - job.enqueuedAt > MAX_WAIT_MS) {
      job.reject(busyError("AI is busy right now. Please try again in a moment."));
      continue;
    }
    active += 1;
    Promise.resolve()
      .then(job.fn)
      .then(job.resolve, job.reject)
      .finally(() => {
        active -= 1;
        pump();
      });
  }
}

function schedule(fn, { front = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!front && queue.length >= MAX_QUEUE) {
      return reject(busyError("AI is very busy right now. Please try again in a minute."));
    }
    const job = { fn, resolve, reject, enqueuedAt: Date.now() };
    if (front) queue.unshift(job);
    else queue.push(job);
    pump();
  });
}

/** Run one AI call through the gate, retrying 429 / transient failures. */
export async function runAI(fn, { attempts = 3 } = {}) {
  if (budgetExhausted()) {
    const e = busyError("AI has reached today's usage limit. Please try again tomorrow.");
    e.aiKind = "budget";
    throw e;
  }
  let lastErr;
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return await schedule(fn, { front: i > 1 });
    } catch (err) {
      lastErr = err;
      if (err?.fromGate) throw err;
      const rateLimited = isRateLimit(err);
      if (rateLimited) coolDown(retryDelayMs(err) ?? jitter(4000 * i));
      if (i === attempts || !(rateLimited || isTransient(err))) break;
      if (!rateLimited) await sleep(jitter(Math.min(1000 * 2 ** (i - 1), 8000)));
    }
  }
  throw lastErr;
}

/** Wrap a GoogleGenerativeAI client so every model.generateContent uses the gate. */
export function wrapGenAI(client) {
  const original = client.getGenerativeModel.bind(client);
  client.getGenerativeModel = (...args) => {
    const model = original(...args);
    const generate = model.generateContent.bind(model);
    const modelName = args?.[0]?.model || "unknown-model";
    model.generateContent = (...a) =>
      runAI(
        async () => {
          const result = await generate(...a);
          recordAIUsage(modelName, result?.response?.usageMetadata);
          return result;
        },
        { attempts: 2 } // callers already have their own fallback/format retries
      );
    return model;
  };
  return client;
}

/** For /health or debugging. */
export function getAIGateStats() {
  return { active, queued: queue.length, pausedMs: Math.max(0, pausedUntil - Date.now()), budget: getBudgetStatus() };
}