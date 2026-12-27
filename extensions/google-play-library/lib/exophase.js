// Public Exophase data only. Heronite has no URL or DOM globals.
// The two store packages ship the same lib/ modules (see extensions/.exophase).

const site = "https://www.exophase.com";
const digits = /^[1-9]\d{0,17}$/;

export function clean(text, limit = 200) {
  if (typeof text !== "string") return "";
  const line = text.slice(0, 2048).replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, " ").trim();
  return Array.from(line).slice(0, limit).join("").trim();
}

// A game's personal link ends in #<player id>. Only the id or a single
// username segment survives parsing. Never request a pasted URL directly.
export function profile(input) {
  if (typeof input !== "string") return null;
  const text = input.trim();
  const id = /^#?([1-9]\d{0,17})$/.exec(text)?.[1]
    ?? /^(?:https?:\/\/)?(?:www\.)?exophase\.com\/game\/[^?#\s]+#([1-9]\d{0,17})$/i.exec(text)?.[1];
  if (id) return { id };
  if (/^\d+$/.test(text)) return null;
  const match = /^(?:https?:\/\/)?(?:www\.)?exophase\.com\/user\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(text);
  let name = text;
  if (match) {
    try { name = decodeURIComponent(match[1]); } catch { return null; }
  }
  if (!/^[\p{L}\p{M}\p{N}._' -]{1,100}$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  return { url: site + "/user/" + encodeURIComponent(name) + "/" };
}

export function playerId(html) {
  return /(?:\bwindow\.playerProfileId\s*=|["']playerProfileId["']\s*:)\s*["']?([1-9]\d{0,17})(?=["';,\s<}]|$)/.exec(html)?.[1];
}

export function gamesUrl(id, environment, page) {
  if (!digits.test(id)) throw Error("profile");
  return "https://api.exophase.com/public/player/" + id +
    "/games?page=" + page + "&environment=" + environment + "&sort=1&showHidden=0";
}

export function rows(value, page) {
  // A saved list can also be the concatenated games arrays.
  if (!page && Array.isArray(value)) return value;
  // Exophase answers just {"success":false} beyond the last page.
  if (page > 1 && value?.success === false && Object.keys(value).length === 1) return [];
  if (value?.success !== true || !Array.isArray(value.games)) throw Error(page ? "response" : "file");
  return value.games;
}

function integer(value) {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function minutes(game) {
  let h = integer(game.playtimeUnits?.hours);
  let m = integer(game.playtimeUnits?.minutes);
  if (h === null && m === null && typeof game.playtime === "string") {
    const match = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?$/i.exec(game.playtime.trim());
    if (match) [h, m] = [integer(match[1]), integer(match[2])];
  }
  const total = (h ?? 0) * 60 + (m ?? 0);
  return total <= 10_000_000 ? total : 0;
}

// A file supplied for import cannot make the library fetch an arbitrary URL.
function cover(game) {
  return [game.resource_standard, game.meta.image, game.resource_tile, game.resource_small]
    .find(url => typeof url === "string" && url.length <= 256 &&
      /^https:\/\/m\.exophase\.com\/(?:android|nintendo)\/games\/[a-z]\/[\w-]+\.(?:jpg|jpeg|png|webp)(?:\?[\w-]+)?$/i.test(url));
}

function tags(meta) {
  if (!Array.isArray(meta.platforms)) return [];
  return meta.platforms.flatMap(p => [p?.slug, p?.name])
    .filter(v => typeof v === "string").map(v => v.toLowerCase().replace(/[\s_-]/g, ""));
}

export function gameId(row) {
  const id = row?.master_id ?? row?.meta?.master_id;
  if ((typeof id === "string" || Number.isSafeInteger(id)) && digits.test(id)) return String(id);
}

export function collect(games, list, store, opts) {
  let filtered = 0;
  for (const row of list) {
    const meta = row?.meta;
    if (!meta || row.hidden || (row.privacy && row.privacy !== "game-visible")) continue;
    const platform = store.platform(meta, tags(meta), opts.system);
    if (!platform) continue;
    const id = gameId(row);
    const title = clean(meta.title);
    if (!title || !id) continue;
    const time = minutes(row);
    if (time < opts.minMinutes || (opts.skipDemos && /\bdemo\b/i.test(title))) {
      filtered++;
      continue;
    }
    const storeGameId = "exophase:" + id;
    const entry = games.get(storeGameId) ?? { storeGameId, title, platform, installed: false, launch: { kind: "none" } };
    const art = cover(row);
    if (art) entry.coverUrl = art;
    if (opts.playtime !== false && time > (entry.playtimeMins ?? 0)) entry.playtimeMins = time;
    const at = integer(row.lastplayed_utc) * 1000;
    if (opts.lastPlayed !== false && at > 0 && at <= Date.now()) {
      const last = new Date(at).toISOString();
      if (!entry.lastPlayed || last > entry.lastPlayed) entry.lastPlayed = last;
    }
    games.set(storeGameId, entry);
    if (games.size > 5000) throw Error("limit");
  }
  return filtered;
}
