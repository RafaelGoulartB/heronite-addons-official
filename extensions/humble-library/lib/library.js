// The Purchased tab uses a Next.js action. Discover precisely that read-only
// action on each sync, never evaluate page code or guess a stale action ID.
// The session is Heronite's. Static assets are read without a session.
const SITE = "https://www.humblebundle.com";
const LIBRARY = SITE + "/home/library";
const LIMIT = 50;
const MAX_PAGES = 400;
const CHUNKS = "/_next/static/chunks/";

export class SyncError extends Error {}

function requireData(condition) {
  if (!condition) throw new SyncError("incomplete");
}

// Prefer the dependencies listed for UserLibrary in the HTML bootstrap.
// Some builds list chunks only in script tags. Keep only bare, same-site
// filenames, never query strings, external URLs or arbitrary script paths.
function scripts(html) {
  const names = new Set();
  const add = (value) => {
    const name = /^(?:(?:\/?_next\/)?static\/chunks\/)?([\w.~\-]+\.js)$/.exec(value)?.[1];
    if (name) names.add(name);
  };
  const parts = [];
  for (const match of html.matchAll(/self\.__next_f\.push\((\[1,"[^\n]*?"\])\);?<\/script>/g)) {
    try {
      parts.push(JSON.parse(match[1])[1]);
    } catch {
      // Script tags below can still identify this build's modules.
    }
  }
  for (const line of parts.join("").split("\n")) {
    if (!/^[0-9a-f]+:I\[/.test(line) || !line.endsWith(',"UserLibrary"]')) continue;
    const module = JSON.parse(line.slice(line.indexOf("[")));
    if (Array.isArray(module[1])) module[1].slice().reverse().forEach(add);
  }
  for (const match of [...html.matchAll(/<script\b[^>]*\bsrc=["'](?:https:\/\/www\.humblebundle\.com)?\/_next\/static\/chunks\/([\w.~\-]+\.js)(?:\?[^"']*)?["']/gi)].reverse()) {
    add(match[1]);
  }
  return [...names].slice(0, 24);
}

function filterAction(source) {
  // The action's name and ID must be arguments of the same reference.
  const ids = new Set();
  for (const match of source.matchAll(/createServerReference\)?\(\s*["']([0-9a-f]{40,64})["'],[^();]{0,180},\s*["']filterUserLibrary["']\s*\)/g)) {
    ids.add(match[1]);
  }
  requireData(ids.size <= 1);
  return [...ids][0];
}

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

// Flight text records have a byte length instead of a trailing newline.
// Skip the complete record, including any embedded newlines.
function textEnd(body, start, bytes) {
  let i = start;
  while (bytes > 0 && i < body.length) {
    const cp = body.codePointAt(i);
    bytes -= cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
    i += cp < 65536 ? 1 : 2;
  }
  requireData(bytes === 0);
  return i;
}

// Only read JSON models, plain text records and direct references. No page
// scripts, markup, instructions, redemption data or download URLs are used.
function purchased(body) {
  const models = new Map();
  let data;
  let pos = 0;
  while (pos < body.length) {
    const colon = body.indexOf(":", pos);
    const id = body.slice(pos, colon);
    requireData(colon >= pos && /^[\da-f]{0,12}$/.test(id) && models.size < 10000);
    pos = colon + 1;
    if (body[pos] === "T") {
      const comma = body.indexOf(",", pos);
      const hex = body.slice(pos + 1, comma);
      requireData(comma > pos && /^[\da-f]{1,8}$/.test(hex) && !models.has(id));
      pos = textEnd(body, comma + 1, parseInt(hex, 16));
      models.set(id, body.slice(comma + 1, pos));
      continue;
    }
    const end = body.indexOf("\n", pos);
    const line = body.slice(pos, end < 0 ? body.length : end);
    pos = end < 0 ? body.length : end + 1;
    if (!/^[\[{"ntf\d-]/.test(line)) continue;
    const value = JSON.parse(line);
    requireData(!models.has(id));
    models.set(id, value);
    if (value?.results !== undefined && value?.pagination !== undefined) {
      requireData(!data);
      data = value;
    }
  }
  function get(value) {
    for (let depth = 0; typeof value === "string" && value.startsWith("$"); depth++) {
      if (value === "$undefined") return undefined;
      if (value.startsWith("$$")) return value.slice(1);
      if (value.startsWith("$D")) return value.slice(2);
      requireData(depth < 12 && /^\$[0-9a-f]+$/.test(value) && models.has(value.slice(1)));
      value = models.get(value.slice(1));
    }
    return value;
  }
  requireData(data?.success === true);
  return { results: get(data.results), pagination: get(data.pagination), get };
}

const STORES = new Set([
  "steam", "gog", "epic", "epic_keyless", "origin", "uplay", "rockstar_social",
  "blizzard", "blizzard_keyless", "playstation", "nintendo", "xbox",
]);
const SYSTEMS = new Set(["windows", "mac", "linux", "android", "ios"]);

function excluded(item, get) {
  const gift = get(item.giftStatus);
  requireData(gift == null || typeof gift === "string");
  if (gift?.toLowerCase() === "gifted") return true;
  for (const flag of ["revoked", "temporaryAccess", "expired", "preOrdered"]) {
    const value = get(item[flag]);
    requireData(value == null || typeof value === "boolean");
    if (value) return true;
  }
  const until = get(item.unavailableAfter);
  return until != null && !(Date.parse(until) > Date.now());
}

function game(row, type, id, get) {
  const drmFree = type === "download_drm_free";
  if (!drmFree && !STORES.has(type)) return null;
  if (excluded(row, get) || /\bsoftware bundle\b/i.test(get(row.subTitle) ?? "")) return null;

  // Humble also lists books, audio and software. Require an executable
  // platform for DRM-free purchases. Only check the matching child's
  // access flags and platforms, never an activation code or a link.
  const items = get(row.entitlements);
  const children = get(drmFree ? items?.downloads : items?.keys) ?? [];
  requireData(Array.isArray(children));
  const child = children.map(get).find((c) => get(c?.id) === id && get(c.type) === type);
  if (child && excluded(child, get)) return null;
  if (drmFree) {
    const files = get(child?.downloads) ?? get(row.downloads) ?? [];
    if (!Array.isArray(files) || !files.some((d) => SYSTEMS.has(get(get(d)?.platform)))) return null;
  }
  const title = get(row.title);
  requireData(typeof title === "string" && title.length <= 500);
  const clean = title.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, " ").trim();
  requireData(clean.length > 0);
  return { storeGameId: id, title: clean, installed: false, launch: { kind: "none" } };
}

// One in-memory scan. Discard it on any failure. Only after checking all
// pages, their sizes and account consistency do the games reach store.sync.
export class LibraryScan {
  page = 1;
  games = [];
  skippedGroups = 0;
  seen = new Set();

  collect(body) {
    const { results, pagination: p, get } = purchased(body);
    requireData(Array.isArray(results) && p?.page === this.page);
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
      if (kind === "entitlement-group") {
        // A group links to a separate page. It has no game fields.
        requireData(typeof id === "string" && id.length > 0 && id.length <= 250 && !this.seen.has(id));
        this.seen.add(id);
        this.skippedGroups++;
        continue;
      }
      const type = get(row?.type);
      const user = get(row?.userId);
      requireData(typeof user === "string" && user.length > 0 && user.length <= 250);
      requireData(this.user == null || this.user === user);
      this.user = user;
      requireData(typeof id === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id));
      requireData(typeof type === "string" && /^[\w-]{1,64}$/.test(type));
      requireData(!this.seen.has(id));
      this.seen.add(id);
      if (kind !== "content-entitlement") continue;
      const entry = game(row, type, id, get);
      if (entry) this.games.push(entry);
    }
    this.page++;
    return this.seen.size === this.total;
  }

  async batch(ctx) {
    // Per invocation Heronite allows 32 requests, 2 MiB per response and
    // 6 MiB in total. A UTF-16 code unit needs at most three UTF-8 bytes.
    let requests = 0, bytes = 0;
    const read = async (request) => {
      const response = await ctx.call("http.request", { redirect: "manual", timeoutMs: 12000, ...request });
      const { status, body } = response;
      if (status === 429 || (status === 503 && response.headers?.["retry-after"])) throw new SyncError("limited");
      // A 403 can be a temporary refusal unrelated to login. Keep the
      // connection until Humble reports a missing or expired session.
      if (request.sessionId && (status === 401 || (status >= 300 && status < 400))) {
        throw new SyncError("expired");
      }
      if (status !== 200 || typeof body !== "string") throw new SyncError("failed");
      bytes += 3 * body.length;
      requests++;
      return body;
    };
    while (requests < 18 && bytes < 4 * 1024 * 1024) {
      if (!this.verified) {
        const session = JSON.parse(await read({ url: SITE + "/api/auth/session-status", sessionId: "humble" }));
        if (session?.status !== "authenticated") throw new SyncError("expired");
        this.verified = true;
      } else if (!this.scripts) {
        this.scripts = scripts(await read({ url: LIBRARY, sessionId: "humble", headers: { Accept: "text/html" } }));
      } else if (!this.action) {
        requireData(this.scripts.length > 0);
        this.action = filterAction(await read({ url: SITE + CHUNKS + this.scripts.shift() }));
      } else if (this.collect(await read(purchaseRequest(this.action, this.page)))) {
        return true;
      }
    }
    return false;
  }
}
