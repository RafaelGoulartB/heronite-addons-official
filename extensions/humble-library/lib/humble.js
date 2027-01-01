export const SITE = "https://www.humblebundle.com";
export const LIBRARY = SITE + "/home/library";
const CHUNKS = "/_next/static/chunks/";

export class SyncError extends Error {}

export function requireData(condition) {
  if (!condition) throw new SyncError("incomplete");
}

export const UUID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

// Heronite allows 32 requests, 2 MiB per response and 6 MiB per invocation.
// Reserve space for the next full response (at most 3 UTF-8 bytes per code unit).
export function network(ctx) {
  let count = 0, bytes = 0;
  const ready = () => count < 18 && bytes < 4 * 1024 * 1024;
  async function read(request) {
    if (!ready()) throw new SyncError("failed");
    const response = await ctx.call("http.request", { redirect: "manual", timeoutMs: 12000, ...request });
    const { status, body } = response;
    count++;
    if (typeof body === "string") bytes += 3 * body.length;
    if (status === 429 || (status === 503 && response.headers?.["retry-after"])) throw new SyncError("limited");
    if (request.sessionId && (status === 401 || (status >= 300 && status < 400))) throw new SyncError("expired");
    if (status === 404 && request.url.startsWith(LIBRARY + "/") && !request.method) return null;
    if (status !== 200 || typeof body !== "string") throw new SyncError("failed");
    // The server can also embed a sign-in redirect in a streamed 200 page.
    if (request.sessionId && body.includes("NEXT_REDIRECT;replace;https://auth.humblebundle.com/")) {
      throw new SyncError("expired");
    }
    return body;
  }
  async function verify() {
    const session = JSON.parse(await read({ url: SITE + "/api/auth/session-status", sessionId: "humble" }));
    if (session?.status !== "authenticated") throw new SyncError("expired");
  }
  return { ready, read, verify };
}

// Read only the JSON string in Flight's data pushes. A record can be
// split across scripts, and a single script can contain several records.
function bootstrap(html) {
  const parts = [];
  for (const match of html.matchAll(/self\.__next_f\.push\((\[1,"[^\n]*?"\])\);?<\/script>/g)) {
    try {
      parts.push(JSON.parse(match[1])[1]);
    } catch {
      // Plain script tags below may still identify this build's modules.
    }
  }
  return parts.join("");
}

// Prefer the dependencies of the relevant component in the HTML bootstrap.
// Some builds list chunks only in script tags. Keep only bare, same-site
// filenames, never query strings, external URLs or arbitrary script paths.
export function scripts(html, component) {
  const names = new Set();
  const add = (value) => {
    const name = /^(?:(?:\/?_next\/)?static\/chunks\/)?([\w.~\-]+\.js)$/.exec(value)?.[1];
    if (name) names.add(name);
  };
  for (const line of bootstrap(html).split("\n")) {
    if (!/^[0-9a-f]+:I\[/.test(line) || !line.endsWith(',"' + component + '"]')) continue;
    const module = JSON.parse(line.slice(line.indexOf("[")));
    if (Array.isArray(module[1])) module[1].slice().reverse().forEach(add);
  }
  for (const match of [...html.matchAll(/<script\b[^>]*\bsrc=["'](?:https:\/\/www\.humblebundle\.com)?\/_next\/static\/chunks\/([\w.~\-]+\.js)(?:\?[^"']*)?["']/gi)].reverse()) {
    add(match[1]);
  }
  return [...names].slice(0, 24);
}

// Never send the web session to a chunk, evaluate site code, or fall back
// to an old action ID. Only these two read-only actions can be selected.
export async function discover(read, names, action) {
  requireData(names.length > 0);
  const source = await read({ url: SITE + CHUNKS + names.shift() });
  // The action's name and ID must be arguments of the same reference.
  const ids = new Set();
  for (const match of source.matchAll(/createServerReference\)?\(\s*["']([0-9a-f]{40,64})["'],[^();]{0,180},\s*["'](filterUserLibrary|getSignedUrlsForEntitlements)["']\s*\)/g)) {
    if (match[2] === action) ids.add(match[1]);
  }
  requireData(ids.size <= 1);
  return [...ids][0];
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

// Resolve only the fields we consume, never arbitrary page components.
function flight(body) {
  const models = new Map();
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
  }
  // Next may reuse either an entire record or a value nested inside
  // one (for example "$1:results:0:userId"). Only follow own fields.
  function resolve(value, depth) {
    if (typeof value !== "string" || !value.startsWith("$")) return value;
    if (value === "$undefined") return undefined;
    if (value.startsWith("$$")) return value.slice(1);
    if (value.startsWith("$D")) return value.slice(2);
    requireData(depth < 12 && value.length <= 500);
    const [id, ...path] = value.slice(1).split(":");
    requireData(/^[0-9a-f]+$/.test(id) && models.has(id) && path.length <= 12);
    let result = models.get(id);
    for (const field of path) {
      requireData(result && typeof result === "object" && Object.hasOwn(result, field));
      result = result[field];
    }
    return resolve(result, depth + 1);
  }
  return { models, get: value => resolve(value, 0) };
}

// The action's result is the model named by the root's promise.
export function actionResult(body) {
  const { models, get } = flight(body);
  const ref = models.get("0")?.a;
  requireData(typeof ref === "string" && /^\$@[\da-f]+$/.test(ref));
  const data = get(models.get(ref.slice(2)));
  requireData(data && typeof data === "object");
  return { data, get };
}

export function detail(html) {
  const { models, get } = flight(bootstrap(html));
  for (const model of models.values()) {
    const stack = [model];
    while (stack.length) {
      const value = stack.pop();
      if (!value || typeof value !== "object") continue;
      if (Object.hasOwn(value, "userLibraryItem")) {
        const item = get(value.userLibraryItem);
        if (item) return { item, get };
      }
      for (const child of Object.values(value)) {
        if (child && typeof child === "object") stack.push(child);
      }
    }
  }
  throw new SyncError("incomplete");
}

export function list(value, get) {
  const values = get(value) ?? [];
  requireData(Array.isArray(values));
  return values.map(get);
}

export function excluded(item, get) {
  const gift = get(item.giftStatus);
  requireData(gift == null || typeof gift === "string");
  if (gift?.toLowerCase() === "gifted") return true;
  for (const flag of ["revoked", "temporaryAccess", "preOrdered", "preOrder"]) {
    const value = get(item[flag]);
    requireData(value == null || typeof value === "boolean");
    if (value) return true;
  }
  const after = get(item.unavailableBefore);
  if (after != null && !(Date.parse(after) <= Date.now())) return true;
  return /\bsoftware bundle\b/i.test(get(item.subTitle) ?? "");
}

export function expired(item, get) {
  const ended = get(item.expired);
  requireData(ended == null || typeof ended === "boolean");
  const until = get(item.unavailableAfter);
  return ended || (until != null && !(Date.parse(until) > Date.now()));
}
