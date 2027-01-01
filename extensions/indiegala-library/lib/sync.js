import { showcase, orders, contents, SignedOut } from "./indiegala.js";

export const LOGIN_ID = "indiegala";
const SITE = "https://www.indiegala.com";
const SOURCES = ["showcase", "store", "bundle"];
const MAX_PAGES = 100;
const MAX_ORDERS = 1000;

class Pause extends Error {}
class Throttled extends Error {}

// Heronite accepts eight HTML documents per invocation, 2 MiB per answer
// and 6 MiB in total. Keep space for one last full answer and for store.sync.
function network(ctx, deadline) {
  let requests = 0;
  let bytes = 0;
  return async (path, options = {}) => {
    const left = deadline - Date.now();
    if (requests >= 8 || bytes >= 4 * 1024 * 1024 || left < 4000) throw new Pause();
    requests++;
    const response = await ctx.call("http.request", {
      url: SITE + path,
      method: "GET",
      sessionId: LOGIN_ID,
      redirect: "manual",
      timeoutMs: Math.min(12000, left - 2000),
      ...options,
    });
    const body = response.body ?? "";
    // Count at most three UTF-8 bytes per non-ASCII UTF-16 code unit.
    bytes += body.length + 2 * body.replace(/[\x00-\x7f]+/g, "").length;
    const location = response.headers?.location ?? "";
    if (response.status === 401 || (response.status >= 300 && response.status < 400 &&
        /^(?:https:\/\/www\.indiegala\.com)?\/login(?:[/?#]|$)/i.test(location)) ||
        /<title\b[^>]*>\s*Login or register\s*\|\s*Indiegala\s*<\/title>/i.test(body)) throw new SignedOut();
    if (response.status === 429) throw new Throttled();
    if (response.status !== 200) throw new Error();
    return body;
  };
}

// In memory only, for the next job while the account page is open or the
// next sync command. Never save a page, cart id or CSRF token to storage.
export function newSync() {
  return {
    source: 0, page: 1, seenOrders: new Set(), games: new Set(), names: new Set(),
    counts: { showcase: 0, store: 0, bundle: 0 }, added: 0, failed: new Set(),
  };
}

// Detect repeated orders, including pages of nothing but Steam keys.
// Only the fingerprint survives a round. The order itself is used once
// on the same site, to ask for its list of items.
function fingerprint(id) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash;
}

function collect(run, batch, source, result) {
  if (result.partial) run.failed.add(source);
  for (const game of result.games) {
    const name = game.title.toLowerCase();
    if (run.games.has(game.storeGameId) || (source !== "showcase" && run.names.has(name))) continue;
    run.games.add(game.storeGameId);
    run.names.add(name);
    run.counts[source]++;
    batch.push(game);
  }
}

async function purchases(ctx, send, source, run, batch) {
  while (run.page <= MAX_PAGES) {
    const path = "/library/" + source + "/" + run.page + "/";
    const list = orders(ctx, await send(path), source);
    if (!list.ids.length) return;
    if (list.partial) run.failed.add(source);
    const fresh = list.ids.filter(id => !run.seenOrders.has(fingerprint(id)));
    if (!fresh.length) break;

    for (const id of fresh) {
      if (run.seenOrders.size >= MAX_ORDERS) {
        run.failed.add(source);
        return;
      }
      try {
        // These POSTs only expand an order. Do not follow download links,
        // reveal serials, redeem keys or run any code from the response.
        const body = await send("/library/get-" + source + "-contents", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: SITE,
            Referer: SITE + path,
            "X-CSRFToken": list.csrf,
            "X-CSRF-Token": list.csrf,
          },
          body: JSON.stringify(source === "store" ? { cart_id: id } : { version: id }),
        });
        collect(run, batch, source, contents(ctx, body, source));
      } catch (e) {
        if (e instanceof SignedOut || e instanceof Pause || e instanceof Throttled) throw e;
        run.failed.add(source);
      }
      run.seenOrders.add(fingerprint(id));
    }
    run.page++;
  }
  // No explicit end marker. Preserve the games but don't claim completeness.
  run.failed.add(source);
}

export async function syncRound(ctx, run, budgetMs) {
  const send = network(ctx, Date.now() + budgetMs);
  const batch = [];
  let reason = "done";
  while (run.source < SOURCES.length) {
    const source = SOURCES[run.source];
    try {
      if (source === "showcase") {
        // The Showcase endpoint expects IndieGala's client identifier.
        const body = await send("/login_new/user_info", { headers: { "User-Agent": "galaClient" } });
        const result = showcase(body);
        collect(run, batch, source, result);
        // Purchases are matched to Showcase by title. Until we have the
        // complete list, writing a purchase could duplicate a Showcase ID
        // on the next sync. Keep only the verified Showcase rows for now.
        if (result.partial) {
          run.failed.add("store");
          run.failed.add("bundle");
          break;
        }
      } else {
        await purchases(ctx, send, source, run, batch);
      }
    } catch (e) {
      if (e instanceof SignedOut || e instanceof Pause || e instanceof Throttled) {
        reason = e instanceof SignedOut ? "expired" : e instanceof Throttled ? "limited" : "more";
        break;
      }
      if (source === "showcase") {
        reason = "failed";
        break;
      }
      run.failed.add(source);
    }
    run.source++;
    run.page = 1;
    run.seenOrders.clear();
  }
  // store.sync only upserts. Incomplete responses never remove games.
  for (let i = 0; i < batch.length; i += 5000) {
    const report = await ctx.call("store.sync", { games: batch.slice(i, i + 5000) });
    run.added += report.added;
  }
  if (reason === "done" && run.failed.size) {
    reason = run.failed.size === SOURCES.length && !run.games.size ? "failed" : "partial";
  }
  return { reason, counts: { ...run.counts }, total: run.games.size, added: run.added, failed: [...run.failed], at: Date.now() };
}
