import {
  LIBRARY, SITE, SyncError, UUID, actionResult, detail, discover, excluded, expired, list, network, requireData, scripts,
} from "./humble.js";
import { download } from "./downloads.js";

const LIMIT = 50;
const MAX_PAGES = 400;

function purchaseRequest(action, page) {
  // React's form reference $K1 points to the _1_ fields. The receiver
  // requires those parts before the final "0" argument list.
  const boundary = "----HeroniteHumble" + page;
  let body = "";
  const part = (name, value) => {
    body += "--" + boundary + '\r\nContent-Disposition: form-data; name="' + name + '"\r\n\r\n' + value + "\r\n";
  };
  const fields = {
    requestId: page, query: "", sort: "mostRecent", cursor: page * LIMIT, page, limit: LIMIT,
    hideRevealed: false, hideExpired: false, dateExpires: "",
  };
  for (const [name, value] of Object.entries(fields)) part("_1_" + name, value);
  const initial = { results: [], pagination: { page: 1, totalPages: 1, totalDocs: 0 }, success: true };
  part("0", JSON.stringify([initial, "$K1"]));
  return {
    method: "POST", url: LIBRARY, sessionId: "humble",
    headers: {
      "Next-Action": action, "Content-Type": "multipart/form-data; boundary=" + boundary,
      Accept: "text/x-component", Origin: SITE, Referer: LIBRARY,
    },
    body: body + "--" + boundary + "--\r\n",
  };
}

const STORES = {
  steam: "Steam", gog: "GOG", gog_keyless: "GOG", epic: "Epic Games", epic_keyless: "Epic Games",
  origin: "EA", origin_key: "EA", origin_keyless: "EA", uplay: "Ubisoft Connect", rockstar_social: "Rockstar",
  blizzard: "Battle.net", blizzard_keyless: "Battle.net", nintendo: "Nintendo", nintendo_direct: "Nintendo",
  playstation: "PlayStation", xbox: "Xbox",
};

function titleOf(title) {
  requireData(typeof title === "string" && title.length <= 500);
  const clean = title.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, " ").trim();
  requireData(clean.length > 0);
  return clean;
}

function handoff(label) {
  return { kind: "handoff", uri: LIBRARY, label };
}

function entry(storeGameId, title, installPlan) {
  return { storeGameId, title: titleOf(title), installed: false, launch: { kind: "none" }, installPlan };
}

// In particular, never treat Humble's own content/product IDs, or a key
// being revealed, as proof of ownership on another store.
function product(key, store, get) {
  const provider = store === "gog_keyless" ? "gog" : store;
  if (provider !== "steam" && provider !== "gog") return;
  const value = get(provider === "steam" ? key.steamAppId : key.gogProductId);
  if (typeof value !== "string" && !Number.isSafeInteger(value)) return;
  if (/^[1-9]\d{0,15}$/.test(value) && Number.isSafeInteger(Number(value))) return { provider, productId: String(value) };
}

function revealed(key, get) {
  return Boolean(get(key.redeemedAt) || get(get(key.redemptionData)?.keyFormatted));
}

// Group options refer to key entitlements, including those Humble still
// lets the user choose. Never infer a selection from the list of titles.
function selections(items, keys, get) {
  const picked = new Set(keys.filter(k => revealed(k, get)).map(k => get(k.id)));
  const options = new Map();
  for (const group of list(items?.redemptionGroups, get)) {
    const choices = list(group.options, get);
    const max = get(group.maxRedemptions);
    const taken = choice => get(choice.redeemed) === true || picked.has(get(choice.entitlementId));
    const full = Number.isSafeInteger(max) && choices.filter(taken).length >= max;
    const unavailable = ["NONE_AVAILABLE", "NONE_STOCK"].includes(get(group.state));
    for (const choice of choices) {
      const id = get(choice.entitlementId);
      const eligible = !full && !unavailable && get(choice.eligible) === true;
      options.set(id, taken(choice) ? "picked" : eligible ? "eligible" : "unavailable");
    }
  }
  return options;
}

function keysFor(item, get, t, { group = false, hasDownload = false } = {}) {
  const items = get(item.entitlements);
  const keys = list(items?.keys, get);
  const options = selections(items, keys, get);
  const choice = group || /\bHumble (Choice|Monthly)\b/i.test(get(item.subTitle) ?? "");
  const games = [];
  // A group's downloads cannot be resolved safely through /content/<id>
  // without a matching Purchased entry. Report unsupported groups once.
  let incomplete = group && (!keys.length || list(items?.downloads, get).length > 0);
  // Some Purchased rows supply the key fields directly. A group never
  // represents a single game, so use only its actual child entitlements.
  if (!keys.length && !group) keys.push(item);
  const single = !group && keys.length === 1;
  for (const key of keys) {
    const id = get(key.id) ?? (single ? get(item.id) : undefined);
    const methods = [get(key.keyIntegrationId), get(key.type), ...list(key.deliveryMethods, get)];
    if (single && !methods.some(Boolean)) methods.push(get(item.type), ...list(item.deliveryMethods, get));
    const store = methods.find(name => typeof name === "string" && Object.hasOwn(STORES, name));
    if (excluded(key, get)) continue;
    if (!store || typeof id !== "string" || !UUID.test(id)) {
      incomplete = true;
      continue;
    }
    const option = options.get(id);
    const picked = revealed(key, get) || (single && revealed(item, get)) || option === "picked";
    const ended = expired(item, get) || expired(key, get);
    const keyless = store.endsWith("_keyless") || store === "nintendo_direct" || get(key.directRedeem) === true;
    if (group && !option && !picked) {
      incomplete = true;
      continue;
    }
    // Heronite upserts games. Refresh options that previously showed
    // "Not selected" when the group fills up or eligibility changes.
    let state;
    if (picked) state = keyless ? "redeemed" : "revealed";
    else if (option === "unavailable") state = "unavailable";
    else if (ended) state = "expired";
    else if (get(key.outOfStock) || (single && get(item.outOfStock))) state = "outOfStock";
    else if (option === "eligible") state = "eligible";
    else if (get(key.redeemable) === false) state = "unavailable";
    else state = keyless ? "pending" : "unrevealed";

    const label = state === "expired" ? t.keyExpired : t[state];
    const plan = handoff((choice ? "Choice · " : "") + STORES[store] + " · " + label + " · " + t.manage);
    if (!option || picked) {
      const link = product(key, store, get) ?? (single ? product(item, store, get) : undefined);
      if (link) Object.assign(plan, link);
    }
    const title = single ? get(item.title) ?? get(key.title) : get(key.title);
    if (!single && !title) {
      incomplete = true;
      continue;
    }
    // Keep the v1.0 Purchased ID for the download or standalone key.
    // Mixed purchases use the key's own ID, disambiguating shared IDs.
    const purchaseId = get(item.id);
    const keyId = hasDownload && id === purchaseId ? "key-" + id : id;
    const game = entry(single && !hasDownload ? purchaseId : keyId, title, plan);
    game.extra = { keyPlatform: store, keyState: state, choice };
    games.push(game);
  }
  return { games, incomplete, single };
}

function downloadEntry(id, title, file, t) {
  const platforms = Object.keys(file.builds);
  return entry(id, title, platforms.length ? { kind: "pc-download", platforms } : handoff(t.download));
}

// One in-memory scan. Pending details keep IDs and projected library entries only.
// Publish once, after checking pagination and account consistency.
export class LibraryScan {
  page = 1;
  games = [];
  skippedGroups = 0;
  skippedDownloads = 0;
  seen = new Set();
  details = [];
  checked = 0;
  gameIds = new Set();

  constructor(t) {
    this.t = t;
  }

  checkUser(user) {
    requireData(typeof user === "string" && user.length > 0 && user.length <= 250);
    requireData(this.user == null || this.user === user);
    this.user = user;
  }

  add(game) {
    if (this.gameIds.has(game.storeGameId)) return;
    if (this.games.length >= 5000) throw new SyncError("large");
    this.gameIds.add(game.storeGameId);
    this.games.push(game);
  }

  collect(body) {
    const { data, get } = actionResult(body);
    const results = get(data.results), p = get(data.pagination);
    requireData(data.success === true && Array.isArray(results) && p?.page === this.page);
    requireData(Number.isSafeInteger(p.totalDocs) && p.totalDocs >= 0);
    requireData(p.totalPages === Math.max(1, Math.ceil(p.totalDocs / LIMIT)) && p.totalPages >= this.page);
    if (p.totalPages > MAX_PAGES) throw new SyncError("large");
    requireData(results.length === Math.min(LIMIT, p.totalDocs - this.seen.size));
    requireData(this.total == null || this.total === p.totalDocs);
    this.total = p.totalDocs;
    for (const result of results) {
      const row = get(result);
      const id = get(row?.id);
      const kind = get(row?.itemType);
      requireData(typeof kind === "string" && kind.length > 0);
      requireData(typeof id === "string" && !this.seen.has(id));
      this.seen.add(id);
      const user = get(row.userId);
      if (kind === "entitlement-group") {
        if (user != null) this.checkUser(user);
        if (!/^[a-zA-Z0-9_-]{1,250}$/.test(id)) this.skippedGroups++;
        else if (!excluded(row, get)) this.details.push({ id, group: true });
        continue;
      }
      this.checkUser(user);
      const type = get(row.type);
      requireData(UUID.test(id) && typeof type === "string" && /^[\w-]{1,64}$/.test(type));
      if (kind !== "content-entitlement" || excluded(row, get)) continue;
      const hasDownload = type === "download_drm_free" || type === "download" || list(row.deliveryMethods, get).includes("download") ||
        list(get(row.entitlements)?.downloads, get).length > 0;
      const file = hasDownload ? download(row, id, get) : undefined;
      if (file?.needsDetail) {
        // Keep only public projections. A single key must retain the original
        // purchase ID unless a game actually takes it on the detail page.
        this.details.push({ id, pending: keysFor(row, get, this.t, { hasDownload: true }) });
        continue;
      }
      if (file?.mismatch) this.skippedDownloads++;
      if (file?.game) this.add(downloadEntry(id, get(row.title), file, this.t));
      for (const game of keysFor(row, get, this.t, { hasDownload: !!file?.game }).games) this.add(game);
    }
    this.page++;
  }

  async readDetail({ id, group, pending }, read) {
    const url = LIBRARY + (group ? "/group/" : "/content/") + id;
    const html = await read({ url, sessionId: "humble", headers: { Accept: "text/html" } });
    const data = html && detail(html, true);
    let hasDownload = false;
    if (!data) {
      if (group) this.skippedGroups++;
      else this.skippedDownloads++;
      // With no reliable detail, the purchase ID may already belong to a
      // downloadable game. Omit the ambiguous key until the next good scan.
      if (pending?.single) return;
    } else {
      const { item, get } = data;
      requireData(get(item.id) === id);
      const user = get(item.userId);
      if (user != null) this.checkUser(user);
      if (excluded(item, get)) return;
      if (!group) {
        const file = download(item, id, get);
        // A platform row without its files is still incomplete. Never
        // downgrade a previous install plan based on a missing list.
        if (file?.needsDetail) {
          this.skippedDownloads++;
          return;
        }
        if (file?.game) {
          this.add(downloadEntry(id, get(item.title) ?? get(file.child.title), file, this.t));
          hasDownload = true;
        } else if (file?.mismatch) this.skippedDownloads++;
      }
      if (!pending?.games.length) {
        const { games, incomplete } = keysFor(item, get, this.t, { group, hasDownload });
        if (group && incomplete) this.skippedGroups++;
        for (const game of games) this.add(game);
      }
    }
    for (const game of pending?.games ?? []) {
      this.add(pending.single && !hasDownload ? { ...game, storeGameId: id } : game);
    }
  }

  async batch(ctx) {
    const { read, canContinueSync, verify } = network(ctx);
    while (canContinueSync()) {
      if (!this.verified) {
        await verify();
        this.verified = true;
      } else if (!this.scripts) {
        this.scripts = scripts(await read({ url: LIBRARY, sessionId: "humble", headers: { Accept: "text/html" } }), "UserLibrary");
      } else if (!this.action) {
        this.action = await discover(read, this.scripts, "filterUserLibrary");
      } else if (this.seen.size !== this.total) {
        this.collect(await read(purchaseRequest(this.action, this.page)));
      } else if (this.checked < this.details.length) {
        await this.readDetail(this.details[this.checked++], read);
      } else return true;
    }
    return this.seen.size === this.total && this.checked === this.details.length;
  }
}
