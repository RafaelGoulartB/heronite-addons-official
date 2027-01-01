import {
  LIBRARY, SITE, SyncError, UUID, actionResult, detail, discover, excluded, expired, list, network, scripts,
} from "./humble.js";

const SYSTEMS = new Set(["windows", "mac", "linux", "android", "ios"]);
const PC = ["windows", "linux"];
const MAX_BYTES = 128 * 1024 ** 3;

function available(item, get) {
  return !get(item.desktopAppOnly) && get(item.redeemable) !== false && !excluded(item, get) && !expired(item, get);
}

function format(platform, path, name, multipart) {
  if (/(?:^|[_. /-])(?:patch|update|dlc|soundtrack|ost|extras?|bonus|demo|part\d+)(?:[_. /-]|$)/i.test(path + " " + name)) return;
  if (/\.zip$/i.test(path) && !multipart) return "zip";
  if (platform === "linux" && /\.(?:tar(?:\.gz)?|tgz)$/i.test(path)) return "tar";
  if (platform === "windows" && !multipart && /\.exe$/i.test(path) && /setup|installer/i.test(path + " " + name)) return "installer";
}

// The web path is relative and is also the index in the signing response.
// Neither it nor the variant key is part of a stored install plan.
function chooseBuild(variants, platform, get) {
  let best;
  for (const variant of variants) {
    if (get(variant.platform) !== platform || !available(variant, get)) continue;
    const key = get(variant.key);
    if (typeof key !== "string" || !key) continue;
    const files = list(variant.downloadStruct, get);
    const multipart = files.some(file => /\.(?:bin|z\d+|zip\.\d+)$/i.test(get(get(file.url)?.web) ?? ""));
    for (const file of files) {
      if (!available(file, get)) continue;
      const path = get(get(file.url)?.web);
      if (typeof path !== "string" || !path || /[\\:?#\p{Cc}]/u.test(path) || path.split("/").some(p => !p || p === "." || p === "..")) continue;
      const kind = format(platform, path, get(file.name) ?? "", multipart);
      if (!kind) continue;
      const sha256 = get(file.sha256);
      if (sha256 != null && !(typeof sha256 === "string" && /^[\da-f]{64}$/i.test(sha256))) continue;
      const size = get(file.fileSize);
      if (size != null && (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES)) continue;
      const result = { format: kind };
      if (size) result.size = size;
      if (sha256) result.sha256 = sha256.toLowerCase();
      // Prefer archives to installers and a 64-bit build to a 32-bit one.
      const rank = (kind === "installer" ? 0 : 2) + (/^(?:x64|x86_64|amd64|64)$/i.test(get(file.arch)) ? 1 : 0);
      if (!best || rank > best.rank) best = { key, path, rank, result };
    }
  }
  return best;
}

// Purchased may omit the variants that distinguish games from books and
// music. Only queue those incomplete rows for a visit to the content page.
export function download(item, id, get) {
  if (excluded(item, get) || expired(item, get)) return;
  const children = list(get(item.entitlements)?.downloads, get);
  const child = children.length ? children.find(c => get(c.id) === id) : item;
  if (!child) return { mismatch: true };
  if (excluded(child, get) || expired(child, get)) return;
  const type = get(child.type);
  if (type && type !== "download_drm_free" && type !== "download" && !list(child.deliveryMethods, get).includes("download")) {
    return { mismatch: true };
  }
  const variants = list(get(child.downloads) ?? item.downloads, get);
  const game = variants.some(v => SYSTEMS.has(get(v.platform)));
  const needsDetail = !variants.length || variants.some(v => PC.includes(get(v.platform)) && get(v.downloadStruct) == null);
  const builds = {};
  if (game && available(child, get) && available(item, get)) {
    for (const os of PC) {
      const build = chooseBuild(variants, os, get);
      if (build) builds[os] = build;
    }
  }
  return { game, needsDetail, child, builds };
}

function signedLink(data, build, get) {
  const expires = get(data?.expiresAt);
  if (expires != null && !(Date.parse(expires) > Date.now() + 60000)) return;
  const products = get(data?.signedUrls);
  if (!products || typeof products !== "object") return;
  const names = Object.keys(products);
  // A single-entitlement request must name exactly one product.
  if (names.length !== 1) return;
  const product = get(products[names[0]]);
  if (!product || !Object.hasOwn(product, build.key)) return;
  const files = get(product[build.key]);
  const encoded = build.path.split("/").map(part =>
    encodeURIComponent(part).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase())
  ).join("/");
  const url = get(files?.[encoded]);
  if (typeof url !== "string" || url.length > 16384 || !/^https:\/\/cdn\.humble\.com\/[^?#]+(?:\?[^#]+)?$/.test(url) || /[^\x21-\x7e]|\\/.test(url)) return;
  return { url, ...build.result };
}

// Resolve using a fresh authenticated detail page, even after restarting
// Heronite. Never submit a redemption, a Choice selection or a click log.
export async function resolveDownload(id, platform, ctx) {
  if (typeof id !== "string" || !UUID.test(id) || !PC.includes(platform)) return { error: "unavailable" };
  const { read, ready, verify } = network(ctx);
  await verify();
  const url = LIBRARY + "/content/" + id;
  const html = await read({ url, sessionId: "humble", headers: { Accept: "text/html" } });
  if (!html) return { error: "unavailable" };
  const { item, get } = detail(html);
  if (get(item.id) !== id) return { error: "unavailable" };
  const file = download(item, id, get);
  const build = file?.builds?.[platform];
  if (!build) return { error: "unavailable" };

  const inline = get(file.child.signedUrls);
  if (get(inline?.expiresAt)) {
    const result = signedLink(inline, build, get);
    if (result) return result;
  }

  const names = scripts(html, "ProductKeysDownloads");
  let action;
  // Keep one request for the signing action after module discovery.
  while (!action && ready(1)) action = await discover(read, names, "getSignedUrlsForEntitlements");
  if (!action) throw new SyncError("failed");
  const reply = actionResult(await read({
    method: "POST", url, sessionId: "humble", body: JSON.stringify([[id]]),
    headers: {
      "Next-Action": action, "Content-Type": "text/plain;charset=UTF-8",
      Accept: "text/x-component", Origin: SITE, Referer: url,
    },
  }));
  if (reply.data.ok !== true) {
    if (reply.data.code === "not_authenticated") throw new SyncError("expired");
    return { error: reply.data.code === "denied" ? "unavailable" : "failed" };
  }
  return signedLink(reply.get(reply.data.data), build, reply.get) ?? { error: "unavailable" };
}
