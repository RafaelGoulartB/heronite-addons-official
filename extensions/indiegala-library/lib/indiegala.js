// Only the fields needed by store.sync leave these parsers. The account
// response and purchase fragments can also contain private account details,
// serials and signed URLs. Never return a raw row, error or fragment to HUI.

const PREFIX = "profile-private-page-library-";
const CDN = "https://www.indiegalacdn.com/imgs/devs/";
const SAFE_PART = /^[a-z0-9_-]{1,128}$/i;
const SERIAL = /\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6}){2,4}\b/;
const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  rsquo: "’", lsquo: "‘", hellip: "…", trade: "™", reg: "®", copy: "©",
};

function decode(text) {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
    const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
  });
}

function titleOf(raw) {
  if (typeof raw !== "string" || raw.length > 1024) return "";
  const title = decode(raw).replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/\s+/g, " ").trim();
  if (title.length > 240 || /[<>]|https?:\/\/|\S+@\S+\.\S+/i.test(title) || SERIAL.test(title)) return "";
  return title;
}

function game(storeGameId, title) {
  return { storeGameId, title, platform: "pc", installed: false, launch: { kind: "none" } };
}

function part(value) {
  return typeof value === "string" && SAFE_PART.test(value) && !SERIAL.test(value) ? value : "";
}

export class SignedOut extends Error {}

export function showcase(body) {
  const data = JSON.parse(body);
  if (data?.user_found === false || data?.user_found === "false") throw new SignedOut();
  const rows = data?.showcase_content?.content?.user_collection;
  if ((data?.user_found !== true && data?.user_found !== "true") || !Array.isArray(rows)) throw new Error();
  const games = [];
  let partial = false;
  for (const row of rows) {
    const title = titleOf(row?.prod_name);
    const product = part(row?.prod_id_key_name);
    const developer = part(row?.prod_dev_namespace);
    const slug = part(row?.prod_slugged_name);
    const id = product || (slug && "slug/" + slug) ||
      (Number.isSafeInteger(row?.id) && row.id > 0 && "id-" + row.id);
    if (!title || !id) {
      partial = true;
      continue;
    }
    const entry = game("showcase:" + id, title);
    const file = row.prod_dev_image;
    if (product && developer && typeof file === "string" && /^[\w-][\w.-]{0,150}\.(?:jpe?g|png|webp)$/i.test(file) && !SERIAL.test(file)) {
      entry.coverUrl = CDN + developer + "/products/" + product + "/prodmain/" + file;
    }
    games.push(entry);
  }
  return { games, partial };
}

// Treat onclick as data. Never execute a handler or follow a link from HTML.
function orderId(item, source) {
  const click = item.attr("a[onclick]", "onclick") ?? "";
  const args = [...click.matchAll(/'([^']*)'|"([^"]*)"/g)];
  const arg = args[source === "store" ? 0 : 1];
  const id = arg?.[1] ?? arg?.[2] ?? "";
  return /^[a-z0-9_.:=-]{1,200}$/i.test(id) && !SERIAL.test(id) ? id : "";
}

export function orders(ctx, body, source) {
  const doc = ctx.html.parse(body);
  const tab = doc.all("." + PREFIX + "tab-" + source)[0];
  if (!tab) throw new Error();
  if (tab.all("." + PREFIX + "no-results").length) return { ids: [] };

  const csrf = doc.attr('input[name="csrfmiddlewaretoken"]', "value");
  if (!csrf || !/^[a-z0-9_-]{1,256}$/i.test(csrf)) throw new Error();
  const items = tab.all("ul." + PREFIX + "list > li");
  const ids = new Set();
  let partial = items.length >= 500; // The parser returns at most 500 matches.
  for (const item of items) {
    const id = orderId(item, source);
    if (id) ids.add(id);
    else partial = true;
  }
  if (!ids.size) throw new Error();
  return { ids: [...ids], csrf, partial };
}

// Some bundles only supply the name in a Python-style "bundle_item"
// literal. Pick just the two quoted fields, including escaped apostrophes.
function field(record, key) {
  const value = new RegExp("['\"]" + key + "['\"]\\s*:\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|\"((?:[^\"\\\\]|\\\\.)*)\")").exec(record);
  return (value?.[1] ?? value?.[2] ?? "").replace(/\\(['"\\])/g, "$1");
}

function purchaseName(item, source) {
  if (item.all("." + PREFIX + "key-serial").length) return null;
  let name;
  if (source === "bundle") {
    const record = item.text("pre.display-none");
    if (record && record.length <= 32768) {
      if (field(record, "type").toUpperCase() === "STEAM") return null;
      name = field(record, "name");
    }
  }
  const visible = item.all("." + PREFIX + "title-row, ." + PREFIX + "title-row-full")[0];
  // Never take the text of an entire purchase or a row with key controls.
  if (visible && !visible.all("input, textarea, pre, button, script").length) name = visible.text() || name;
  return titleOf(name);
}

export function contents(ctx, body, source) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    // Older responses include literal line breaks in the HTML string.
    data = JSON.parse(body.replace(/[\r\n\t]/g, " "));
  }
  if (data?.status !== "ok" || typeof data.html !== "string") throw new Error();
  const games = [];
  const items = ctx.html.parse(data.html).all("li." + PREFIX + "subitem");
  if (!items.length) throw new Error();
  let partial = items.length >= 500;
  for (const item of items) {
    const title = purchaseName(item, source);
    if (title === null) continue;
    // Store rows have no dependable public product id. Use the same identity
    // for matching Store and Bundle downloads, independent of order and page.
    if (title) games.push(game("purchase:" + title.toLowerCase(), title));
    else partial = true;
  }
  return { games, partial };
}
