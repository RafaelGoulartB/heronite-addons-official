// IndieGala supplies the entire link. Preserve its query verbatim and never
// synthesize one from a product id, version, token or file name.
function zipUrl(value) {
  if (typeof value !== "string" || value.length > 8192 ||
      /[\s\\#\x00-\x1f\x7f-\x9f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f]/.test(value)) return null;
  if (!/^https:\/\/(?:content\.indiegalacdn\.com|www\.indiegala\.com)\/[^?]+\.zip(?:\?.*)?$/i.test(value)) return null;
  if (/[?&](?:serial|password|csrfmiddlewaretoken|cookie)=/i.test(value)) return null;
  return value;
}

const SYSTEMS = { windows: "win", linux: "lin" };

function clientOnly(row) {
  return row.galaclient_only === "true" || Number(row.galaclient_only) === 1;
}

// Some collection rows only identify the product. Its per-OS download links
// are available from get_product_info, which is too expensive to call at sync.
export function showcasePlatforms(row) {
  if (clientOnly(row)) return [];
  const versions = row.version;
  return Object.keys(SYSTEMS).filter(platform => {
    const os = SYSTEMS[platform];
    if (row.downloadable_versions && !zipUrl(row.downloadable_versions[os])) return false;
    return !Array.isArray(versions) || versions.some(v => v?.os === os && (v.enabled == null || Number(v.enabled) === 1));
  });
}

// exe_path is a Windows hint, never a command line or a Linux launch path.
function windowsExecutable(raw) {
  if (typeof raw !== "string" || raw.length > 1024) return;
  const path = raw.replace(/\\/g, "/");
  const parts = path.split("/");
  if (!/^[\w .()/-]+\.exe$/i.test(path) || parts.length > 32) return;
  if (parts.every(p => p && p.length <= 255 && !/^ |[. ]$/.test(p) &&
      !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9]) *(?:\.|$)/i.test(p))) return path;
}

export function productDownload(body, product, platform) {
  const data = JSON.parse(body);
  const row = data?.product_data;
  if (row === 404) return null;
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      (data.status && data.status !== "success" && data.status !== "ok")) throw new Error();
  if (clientOnly(row) || [false, "false", 0, "0"].includes(row.in_collection) ||
      (product.id && row.id_key_name && row.id_key_name !== product.id) ||
      (row.developer_ref?.namespace && row.developer_ref.namespace !== product.developer) ||
      (row.slugged_name && row.slugged_name !== product.slug) ||
      (row.prod_slugged_name && row.prod_slugged_name !== product.slug)) return null;
  const url = zipUrl(row.downloadable_versions?.[SYSTEMS[platform]]);
  if (!url) return null;
  const result = { url, format: "zip" };
  const executable = platform === "windows" && windowsExecutable(row.exe_path);
  if (executable) result.executable = executable;
  return result;
}

function systemName(word) {
  if (/^win(?:dows)?(?:32|64)?$/.test(word)) return "windows";
  if (/^lin(?:ux)?(?:32|64)?$/.test(word)) return "linux";
  if (/^(?:mac(?:os)?|osx|android)(?:32|64)?$/.test(word)) return "other";
}

// Store buttons and bundle download_url have no separate OS field. Accept
// only explicit platform markers and a single distinct ZIP per platform.
export function purchaseDownloads(item, bundleUrl) {
  const builds = {};
  function add(raw, label = "") {
    const url = zipUrl(raw);
    if (!url) return;
    // Only look at a platform directory, a filename suffix or the button.
    // A game name can itself contain words like "win".
    const path = url.split("?")[0];
    const parts = path.toLowerCase().slice(0, -4).split("/");
    const filename = parts.pop().split(/[-_.]/);
    const hints = [...parts, ...label.toLowerCase().split(/[^a-z0-9]+/)];
    while (filename.length) {
      const word = filename.pop();
      if (/^(?:x86|x64|amd64|32|64)$/.test(word)) continue;
      if (!systemName(word)) break;
      hints.push(word);
    }
    const systems = new Set(hints.map(systemName).filter(Boolean));
    if (systems.size !== 1 || systems.has("other")) return;
    const [platform] = systems;
    if (!(platform in builds)) builds[platform] = url;
    else if (builds[platform] !== url) builds[platform] = null;
  }
  add(bundleUrl);
  const links = item.all("a.bg-gradient-light-blue[href]");
  if (links.length >= 500) return {};
  for (const a of links) {
    add(a.attr("href"), [a.text(), a.attr("title"), a.attr("aria-label"), a.attr("i", "class")].join(" "));
  }
  return builds;
}
