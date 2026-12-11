// The PlayStation Store (store.playstation.com), unofficially. Sony offers
// no API to other apps, so this uses what the store's own pages use:
//
// - find: the store's search, a GraphQL query its pages send by the id
//   (hash) of its text, `getSearchResults` on web.np.playstation.com. One
//   request.
// - fetch: the product's page, whose `<script type="application/json">`
//   blocks hold the data it is drawn from. One request, of 1 to 1.5 MB.
//
// A game is found by its name only: the search does not know a title id
// (CUSA07408). The store sells PS4 and PS5 games, so an older PlayStation
// game is found only when it was released again for them.
//
// Requests go out at the manifest's rate. When the store refuses (403,
// 429), times out (408), has a server error or answers the search with
// something other than JSON, the call ends as unreachable
// (`ctx.unreachable`): the game is asked again later, and the extension is
// not stopped for it. When the search no longer knows the query, or a
// product's page no longer carries its data, Sony changed them: that is an
// error, so that Heronite stops the extension and shows why, until an
// update follows the change.

const SEARCH = "https://web.np.playstation.com/api/graphql/v1/op";
// The id of the search query, as the store's pages send it.
const SEARCH_HASH = "4df6284f982e57bec70f23c77e2c219dc792eb19af7fb3d3a81767aa3f1958aa";
const STORE = "https://store.playstation.com/";

// A store as its addresses name it: `en-us`, `pt-br`, `zh-hans-hk`.
const LOCALE = /^[a-z]{2}(?:-[a-z]{4})?-[a-z]{2}$/;
// The store of each interface language, for the "Store" setting's
// "By the interface language".
const LOCALES = Object.assign(Object.create(null), {
  en: "en-us", "pt-br": "pt-br", pt: "pt-br", "pt-pt": "pt-pt", es: "es-es", fr: "fr-fr", de: "de-de",
  it: "it-it", tr: "tr-tr", ru: "ru-ua", ja: "ja-jp", ko: "ko-kr",
  zh: "zh-hans-hk", "zh-cn": "zh-hans-hk", "zh-tw": "zh-hant-tw", "zh-hant": "zh-hant-tw", "zh-hk": "zh-hant-tw",
});
// A hit's id is `<store>/<product id>`, the product id being the store's
// own (`en-us/UP9000-PPSA08329_00-GOWRAGNAROK00000`).
const HIT_ID = /^([a-z]{2}(?:-[a-z]{4})?-[a-z]{2})\/([A-Z0-9]{6}-[A-Z0-9]{9}_[0-9]{2}-[A-Z0-9]{16})$/;

// What a search result may be for a game of a library: a game on sale,
// not its add-ons, costumes, levels, demos or currency, nor a game only
// announced (a "concept", with nothing to read yet).
const GAMES = ["FULL_GAME", "PREMIUM_EDITION", "GAME_BUNDLE"];
const PLATFORMS = { PS4: "PlayStation 4", PS5: "PlayStation 5" };
// A library platform as the store names it.
const STORE_PLATFORM = { sony_playstation4: "PS4" };
// The rating boards, as the store names them and as Heronite does.
const BOARDS = { ESRB: "esrb", PEGI: "pegi", USK: "usk", CLASSIND: "classind", CERO: "cero", ACB: "acb", OFLCAU: "acb", GRAC: "grac", SKOREA: "grac" };
const ESRB = [
  [/EVERYONE_?10/, "E10+"], [/EARLY/, "EC"], [/EVERYONE/, "E"], [/TEEN/, "T"], [/MATURE/, "M"], [/ADULT/, "AO"], [/PENDING/, "RP"],
];
// The hours from UTC of each store's country, in winter: the store gives a
// release as a moment, most often the country's midnight.
const UTC_HOURS = { us: -5, mx: -6, br: -3, gb: 0, pt: 0, es: 1, fr: 1, de: 1, it: 1, ua: 2, tr: 3, hk: 8, tw: 8, jp: 9, kr: 9, au: 10 };
// How close a name must be to the game's title to be a candidate (the
// app's own `MIN_MATCH_SCORE`): the store's search answers any words with
// something.
const MIN_SCORE = 45;

function locale(ctx) {
  const set = String(ctx.settings.get("region") || "auto").toLowerCase();
  if (LOCALE.test(set)) return set;
  const lang = String(ctx.language || "en").trim().replace(/_/g, "-").toLowerCase();
  return LOCALES[lang] || LOCALES[lang.split("-")[0]] || "en-us";
}

function refused(status) {
  return status === 403 || status === 408 || status === 429 || status >= 500;
}

// A name without the marks the store writes in it: "God of War™".
function clean(name) {
  return String(name || "").replace(/[\u2122\u00ae\u00a9]/g, "").replace(/\s+/g, " ").trim();
}

const CONSOLE = "\\b(?:PS[45]|PlayStation ?[45])";
// What the store adds to a game's name: its consoles ("Stray (PS4 & PS5)",
// "Terraria - PlayStation 4 Edition") and the edition that is the game
// itself ("DOOM Eternal Standard Edition", "... - Cross-Gen Bundle").
const ADDED = [
  new RegExp("\\s*[-\u2013:]?\\s*\\(?" + CONSOLE + "(?:\\s*(?:&|and|\\/|,|\\+)\\s*" + CONSOLE + ")*\\)?(?:\\s+(?:Edition|Version))?$", "i"),
  /\s*[-\u2013:]?\s*\(?(?:Standard Edition|Cross-Gen(?:eration)? (?:Bundle|Edition))\)?$/i,
];

// The game's own name in a product's: without what the store adds, and
// without a last bracket that lists languages, as the Asian stores write
// ("Minecraft (English, Japanese, Korean)").
function bare(name) {
  let out = clean(name);
  for (let again = true; again; ) {
    again = false;
    for (const added of ADDED) {
      const cut = out.replace(added, "").trim();
      if (cut && cut !== out) {
        out = cut;
        again = true;
      }
    }
    if (/[)\uff09]$/.test(out)) {
      // The start of the last bracket: brackets may nest.
      let depth = 0;
      let start = -1;
      for (let i = out.length - 1; i >= 0; i--) {
        if (/[)\uff09]/.test(out[i])) depth++;
        else if (/[(\uff08]/.test(out[i]) && --depth === 0) {
          start = i;
          break;
        }
      }
      const cut = start > 0 && /[,\u3001\uff0c]/.test(out.slice(start)) ? out.slice(0, start).trim() : "";
      if (cut) {
        out = cut;
        again = true;
      }
    }
  }
  return out;
}

// The address of the first picture of `media` with one of `roles`.
function image(media, ...roles) {
  for (const role of roles) {
    const m = media.find((x) => x && x.type === "IMAGE" && x.role === role && typeof x.url === "string");
    if (m && m.url.startsWith("https://")) return m.url.split("?")[0];
  }
  return undefined;
}

const list = (v) => (Array.isArray(v) ? v : []);

// The app's title score (0..100): 100 when the names are the same once
// normalised, less as they part.
function score(wanted, got) {
  if (!wanted || !got) return 0;
  if (wanted === got) return 100;
  if (got.startsWith(wanted) || wanted.startsWith(got)) return Math.max(60, 90 - Math.abs([...got].length - [...wanted].length));
  if (got.includes(wanted) || wanted.includes(got)) return 50;
  const parts = wanted.split(" ").filter(Boolean);
  const found = parts.filter((p) => got.includes(p)).length;
  return parts.length && found / parts.length >= 0.7 ? 40 : 0;
}

// The results of the search of `term` in the store `loc`.
async function search(ctx, loc, term) {
  const parts = loc.split("-");
  const country = parts[parts.length - 1].toUpperCase();
  // The search calls traditional Chinese "ch".
  const language = parts[0] === "zh" && parts[1] === "hant" ? "ch" : parts[0];
  const r = await ctx.http.get(SEARCH, {
    query: {
      operationName: "getSearchResults",
      variables: JSON.stringify({ countryCode: country, languageCode: language, nextCursor: "", pageOffset: 0, pageSize: 24, searchTerm: term }),
      extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: SEARCH_HASH } }),
    },
    headers: {
      accept: "application/json",
      // Without it the search refuses a request as a possible forgery.
      "x-apollo-operation-name": "getSearchResults",
      "x-psn-store-locale-override": parts.slice(0, -1).concat(country).join("-"),
    },
  });
  if (refused(r.status)) throw ctx.unreachable("The PlayStation Store answered " + r.status);
  let body;
  try {
    body = r.json();
  } catch (e) {
    throw ctx.unreachable("The PlayStation Store answered with a page, not data");
  }
  const found = body && body.data && body.data.universalSearch;
  if (!found) {
    const why = body && body.errors && body.errors[0] && body.errors[0].message;
    throw new Error("The PlayStation Store's search changed; this source needs an update" + (why ? " (" + String(why).slice(0, 120) + ")" : ""));
  }
  return list(found.results);
}

export async function find(game, ctx) {
  const title = clean(game.title).slice(0, 200);
  if (!title) return [];
  const loc = locale(ctx);
  const want = STORE_PLATFORM[game.platform];
  const wanted = ctx.normalize(title);
  const hits = [];
  // A game for PS4 and for PS5 is two products of one name and one cover:
  // one hit, the product for the game's console when the library says it,
  // else the one for the most consoles.
  const seen = new Map();
  for (const r of await search(ctx, loc, title)) {
    if (!r || r.__typename !== "Product" || typeof r.name !== "string" || !GAMES.includes(r.storeDisplayClassification)) continue;
    const id = loc + "/" + r.id;
    if (!HIT_ID.test(id)) continue;
    const name = clean(r.name);
    const short = bare(r.name);
    const close = Math.max(score(wanted, ctx.normalize(name)), score(wanted, ctx.normalize(short)));
    if (close < MIN_SCORE) continue;
    const media = list(r.media);
    const cover = image(media, "MASTER", "PORTRAIT_BANNER", "GAMEHUB_COVER_ART");
    const platforms = list(r.platforms);
    const hit = {
      close,
      id,
      title: name,
      altTitle: short !== name ? short : undefined,
      platform: platforms.join(", ") || undefined,
      thumb: cover ? cover + "?w=240" : undefined,
      // A game of another console with this name may be another game (the
      // original of a remake): a guess, for review.
      confidence: game.platform && !want ? 0.5 : undefined,
    };
    const key = cover ? ctx.normalize(short) + "\0" + cover : null;
    const twin = key === null ? undefined : seen.get(key);
    if (twin === undefined) {
      if (key !== null) seen.set(key, { at: hits.length, platforms });
      hits.push(hit);
    } else if (want ? !twin.platforms.includes(want) && platforms.includes(want) : platforms.length > twin.platforms.length) {
      hits[twin.at] = hit;
      twin.platforms = platforms;
    }
  }
  // Closest first; the store's order breaks ties.
  return hits
    .sort((a, b) => b.close - a.close)
    .slice(0, 25)
    .map(({ close, ...hit }) => hit);
}

// `from` added to `into`: a page gives an object in parts, some with less
// of a value than others (a rating with its name only, a shorter list).
function merge(into, from) {
  for (const key of Object.keys(from)) {
    const a = into[key];
    const b = from[key];
    if (b === null || b === undefined) continue;
    if (Array.isArray(b)) {
      if (!Array.isArray(a) || b.length > a.length) into[key] = b;
    } else if (typeof b === "object" && a && typeof a === "object" && !Array.isArray(a)) {
      merge(a, b);
    } else if (a === null || a === undefined) {
      into[key] = typeof b === "object" ? merge({}, b) : b;
    }
  }
  return into;
}

// The product `id` in a page's data, made of every block that has a part
// of it, or null.
function product(html, id) {
  let out = null;
  const blocks = /<script id="env:[^"]*" type="application\/json">([\s\S]*?)<\/script>/g;
  for (let m; (m = blocks.exec(html)); ) {
    let cache;
    try {
      cache = JSON.parse(m[1]).cache;
    } catch (e) {
      continue;
    }
    const part = cache && typeof cache === "object" ? cache["Product:" + id] : null;
    if (part && typeof part === "object" && !Array.isArray(part)) out = merge(out || {}, part);
  }
  return out;
}

// The day of the moment `stamp` ("2022-11-08T23:00:00Z") in the country of
// the store `loc`: an hour past its winter time, so that a midnight of its
// summer time is the day it starts too.
function day(stamp, loc) {
  const at = Date.parse(String(stamp || ""));
  if (isNaN(at)) return undefined;
  const hours = (UTC_HOURS[loc.slice(-2)] || 0) + 1;
  return new Date(at + hours * 3600e3).toISOString().slice(0, 10);
}

// The store's rating ("ESRB_MATURE_17", "PEGI_18", "CLASSIND_LIVRE") as
// Heronite's; a store with no board gives "GENERIC_7", left out.
function ageRatings(rating) {
  const m = /^([A-Z]+)_(.+)$/.exec(String((rating && rating.name) || ""));
  const system = m && BOARDS[m[1]];
  if (!system) return [];
  let code = m[2].replace(/_/g, "");
  if (system === "esrb") code = (ESRB.find(([re]) => re.test(m[2])) || [])[1];
  // ClassInd's "Livre", for all ages.
  else if (code === "LIVRE") code = "L";
  if (!code) return [];
  const descriptors = list(rating.descriptors)
    .map((d) => d && d.description)
    .filter((d) => typeof d === "string" && d);
  return [{ system, rating: code, descriptors: descriptors.slice(0, 12) }];
}

// The record of the product `id` in the store `loc`, or null when that
// store does not have it.
async function read(ctx, loc, id) {
  const url = STORE + loc + "/product/" + id;
  const r = await ctx.http.get(url);
  // A product the store does not have sends to its error page.
  if (r.status === 404 || /\/error(?:[/?#]|$)/.test(r.url)) return null;
  if (refused(r.status)) throw ctx.unreachable("The PlayStation Store answered " + r.status);
  if (r.status !== 200) throw new Error("The PlayStation Store answered " + r.status);
  if (!r.text.includes('<script id="env:')) throw new Error("The PlayStation Store's product page changed; this source needs an update");
  const p = product(r.text, id);
  if (!p || typeof p.name !== "string" || !clean(p.name)) return null;

  const descriptions = list(p.descriptions);
  const text = (type) => (descriptions.find((d) => d && d.type === type && typeof d.value === "string" && d.value.trim()) || {}).value;
  const rated = p.starRating && Number(p.starRating.averageRating);
  const media = list(p.media);

  const images = [];
  const add = (picture, url) => url && images.push(Object.assign(picture, { url }));
  add({ kind: "cover" }, image(media, "PORTRAIT_BANNER"));
  add({ kind: "cover", shape: "square" }, image(media, "MASTER"));
  add({ kind: "cover", shape: "wide" }, image(media, "FOUR_BY_THREE_BANNER", "SIXTEEN_BY_NINE_BANNER", "GAMEHUB_COVER_ART"));
  add({ kind: "background" }, image(media, "BACKGROUND", "GAMEHUB_COVER_ART", "EDITION_KEY_ART"));
  add({ kind: "logo" }, image(media, "LOGO"));

  return {
    // One of the names its hit has, so that a match by name stays one.
    title: bare(p.name),
    description: text("LONG") || text("SHORT"),
    releaseDate: day(p.releaseDate, loc),
    publishers: typeof p.publisherName === "string" && p.publisherName.trim() ? [p.publisherName.trim()] : [],
    genres: list(p.localizedGenres)
      .map((g) => g && g.value)
      .filter((g) => typeof g === "string" && g),
    platforms: list(p.platforms)
      .filter((x) => typeof x === "string" && x)
      .map((x) => PLATFORMS[x] || x),
    score: ctx.settings.get("playersScore") && rated > 0 && rated <= 5 ? Math.round(rated * 20) : undefined,
    ageRatings: ageRatings(p.contentRating),
    websites: [url],
    images,
  };
}

export async function fetch(id, ctx) {
  const m = HIT_ID.exec(String(id));
  if (!m) return null;
  // In the store of the settings, for its language; else in the store the
  // game was found in, which may be the only one that sells it.
  const now = locale(ctx);
  return (await read(ctx, now, m[2])) || (m[1] !== now ? await read(ctx, m[1], m[2]) : null);
}

// A search that answers says the store is reachable and still knows the
// query.
export async function test(ctx) {
  await search(ctx, locale(ctx), "Tetris");
  return true;
}
