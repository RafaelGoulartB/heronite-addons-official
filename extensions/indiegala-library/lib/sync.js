import { showcase, ownedProduct, orders, contents, purchaseDownload, SignedOut } from "./indiegala.js";
import { productDownload } from "./download.js";

export const LOGIN_ID = "indiegala";
const SITE = "https://www.indiegala.com";
const DEVELOPERS = "https://developers.indiegala.com";
const CLIENT = { headers: { "User-Agent": "galaClient" } };
const SOURCES = ["showcase", "store", "bundle"];
const MAX_PAGES = 100;
const MAX_ORDERS = 1000;
// Each purchase route takes at most 42 JSON bytes and four host values.
// Bound both the in-memory scan and the merged 1 MiB / 100,000-value entry.
const MAX_ROUTES = 20000;

class Pause extends Error {}
class Throttled extends Error {}

// Heronite accepts eight HTML documents per invocation, 2 MiB per answer
// and 6 MiB in total. Keep space for one last full answer and for store.sync.
function network(ctx, deadline) {
  let requests = 0;
  let bytes = 0;
  return async (path, options = {}, origin = SITE) => {
    const left = deadline - Date.now();
    if (requests >= 8 || bytes >= 4 * 1024 * 1024 || left < 4000) throw new Pause();
    requests++;
    const response = await ctx.call("http.request", {
      url: origin + path,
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
        /^(?:https:\/\/(?:www|developers)\.indiegala\.com)?\/login(?:[/?#]|$)/i.test(location)) ||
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
    source: 0, page: 1, seenOrders: new Set(), names: new Set(), routes: new Map(), planned: [],
    counts: { showcase: 0, store: 0, bundle: 0 }, total: 0, added: 0, failed: new Set(),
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

function collect(run, batch, source, result, order) {
  if (result.partial) run.failed.add(source);
  for (const game of result.games) {
    const name = game.title.toLowerCase();
    if (source !== "showcase") {
      const key = fingerprint(game.storeGameId);
      if (!run.routes.has(key) && run.routes.size >= MAX_ROUTES) {
        run.failed.add(source);
        continue;
      }
      // A second title match or fingerprint collision disqualifies both,
      // even across jobs or when only one row had a supported build.
      const duplicate = run.names.has(name);
      if (duplicate || run.routes.has(key)) run.routes.set(key, null);
      else run.routes.set(key, game.installPlan ? [source, run.page, fingerprint(order)] : undefined);
      if (duplicate) continue;
    }
    run.names.add(name);
    run.counts[source]++;
    run.total++;
    // Store and Bundle use title-based ids. A later order (even in another
    // job) may have that same title. Wait before publishing its install plan.
    if (source !== "showcase" && game.installPlan) run.planned.push(game);
    else batch.push(game);
  }
}

async function publishPurchases(ctx, run, batch, complete) {
  if (!complete && !run.routes.size) return;
  // Only a complete scan can replace the index or clear known ambiguities.
  // Missing rows in a partial scan say nothing about previously owned games.
  const index = complete ? {} : (await ctx.call("storage.get", { key: "purchases" })) ?? {};
  let size = Object.keys(index).length;
  for (const [key, route] of run.routes) {
    const previous = index[key];
    if (previous === null) continue;
    if (route === undefined) {
      // This title was read successfully but has no supported download.
      if (previous) {
        delete index[key];
        size--;
      }
      continue;
    }
    if (!previous && size >= MAX_ROUTES) {
      if (route) run.failed.add(route[0]);
      continue;
    }
    // An order may move between pages. A different order for the same
    // title, however, needs a full scan to rule out a second purchase.
    const conflict = previous && route && (previous[0] !== route[0] || previous[2] !== route[2]);
    index[key] = conflict ? null : route;
    if (!previous) size++;
  }
  for (const game of run.planned) {
    if (!index[fingerprint(game.storeGameId)]) delete game.installPlan;
    batch.push(game);
  }
  await ctx.call("storage.set", { key: "purchases", value: index });
}

// These POSTs only expand an order. Do not follow download links, reveal
// serials, redeem keys or run any code from the response.
function expand(send, source, path, csrf, id) {
  return send("/library/get-" + source + "-contents", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: SITE,
      Referer: SITE + path,
      "X-CSRFToken": csrf,
      "X-CSRF-Token": csrf,
    },
    body: JSON.stringify(source === "store" ? { cart_id: id } : { version: id }),
  });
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
        const body = await expand(send, source, path, list.csrf, id);
        collect(run, batch, source, contents(ctx, body, source), id);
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
        const body = await send("/login_new/user_info", CLIENT);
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
  if (reason !== "more") await publishPurchases(ctx, run, batch, reason === "done" && !run.failed.size);
  // store.sync only upserts. Incomplete responses never remove games.
  for (let i = 0; i < batch.length; i += 5000) {
    const report = await ctx.call("store.sync", { games: batch.slice(i, i + 5000) });
    run.added += report.added;
  }
  if (reason === "done" && run.failed.size) {
    reason = run.failed.size === SOURCES.length && !run.total ? "failed" : "partial";
  }
  return { reason, counts: { ...run.counts }, total: run.total, added: run.added, failed: [...run.failed], at: Date.now() };
}

// Both paths re-check ownership and request only the selected product or
// order. In particular, never use a title search to locate a Showcase game.
export async function resolveDownload(ctx, storeGameId, platform) {
  const send = network(ctx, Date.now() + 23000);
  if (storeGameId.startsWith("showcase:")) {
    const body = await send("/login_new/user_info", CLIENT);
    const product = ownedProduct(body, storeGameId, platform);
    if (!product) return null;
    const path = "/get_product_info?dev_id=" + product.developer + "&prod_name=" + product.slug;
    return productDownload(await send(path, CLIENT, DEVELOPERS), product, platform);
  }
  if (!storeGameId.startsWith("purchase:")) return null;
  const index = await ctx.call("storage.get", { key: "purchases" });
  const route = index?.[fingerprint(storeGameId)];
  if (!Array.isArray(route)) return null;
  const [source, page, order] = route;
  if ((source !== "store" && source !== "bundle") || !Number.isInteger(page) || page < 1 || page > MAX_PAGES) return null;
  const path = "/library/" + source + "/" + page + "/";
  const list = orders(ctx, await send(path), source);
  const ids = list.ids.filter(id => fingerprint(id) === order);
  if (list.partial || ids.length !== 1) return null;
  const body = await expand(send, source, path, list.csrf, ids[0]);
  return purchaseDownload(ctx, body, source, storeGameId, platform);
}
