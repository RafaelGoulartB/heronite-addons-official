// A source is identified by the product, never just the game's title.
export const DAY = 86400000;
export const numeric = /^[1-9]\d{0,14}$/;
export const sandbox = /^[a-zA-Z0-9_-]{1,128}$/;

export function sources(game, links, opts) {
  const steam = links.steam || String(game.steamAppId ?? "");
  const gog = links.gog || (game.store === "gog" ? game.appName : "");
  const ids = {};
  if (numeric.test(steam)) {
    if (opts.metacritic) ids.metacritic = steam;
    if (opts.steam) ids.steam = ids.recent = steam;
  }
  if (opts.gog && numeric.test(gog)) ids.gog = ids.gogPage = gog;
  if (opts.epic && links.epic && sandbox.test(links.epic)) ids.epic = ids.epicPage = links.epic;
  if (opts.igdb && opts.client) {
    if (numeric.test(links.igdb)) ids.igdb = links.igdb;
    else if (numeric.test(steam)) ids.igdb = "steam-" + steam;
  }
  return ids;
}

export function request(key, id, now) {
  if (key === "metacritic") return { url: "https://store.steampowered.com/api/appdetails?appids=" + id + "&filters=metacritic&cc=US" };
  if (key === "steam" || key === "recent") {
    const end = Math.floor(now / 1000);
    const query = {
      appid: Number(id), filter: key === "recent" ? 1 : 0, review_type: 0,
      purchase_type: 1, num_per_page: 1, languages: ["all"],
      ...(key === "recent" ? { date_range_start: end - 30 * 86400, date_range_end: end } : { day_range: 0 }),
    };
    return { url: "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json=" + encodeURIComponent(JSON.stringify(query)) };
  }
  if (key === "gog") return { url: "https://reviews.gog.com/v1/products/" + id + "/reviews?language=en-US&limit=1" };
  if (key === "gogPage") return { url: "https://api.gog.com/products/" + id };
  const page = key === "epicPage";
  const query = page
    ? "query productSlugForSandbox($sandboxId: String!) { Product { sandbox(sandboxId: $sandboxId) { product { slug } } } }"
    : 'query getProductResult($sandboxId: String!) { RatingsPolls { getProductResult(sandboxId: $sandboxId, locale: "en-US") { averageRating } } }';
  return {
    url: page ? "https://launcher.store.epicgames.com/graphql" : "https://graphql.epicgames.com/graphql",
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { sandboxId: id } }),
  };
}

export const valid = n => Number.isFinite(n) && n >= 0 && n <= 100;
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const safeLink = (s, pattern) => typeof s === "string" && s.length <= 500 && pattern.test(s) ? s : null;

function requireData(ok) {
  if (!ok) throw new Error("No usable review summary");
}

// null is a successful empty lookup. A failed lookup throws, preserving
// the last good result, independently for each time range and each site.
export function parse(key, id, { status, body }) {
  requireData(status === 200);
  const json = JSON.parse(body);
  requireData(json && !json.errors?.length);
  if (key === "steam" || key === "recent") {
    // Steam returns an empty response object for some delisted products.
    if (json.response && !Array.isArray(json.response) && typeof json.response === "object" && !Object.keys(json.response).length) return null;
    const summary = (json.response ?? json).query_summary;
    requireData(summary);
    const positive = count(summary.total_positive);
    const negative = count(summary.total_negative);
    const total = count(summary.total_reviews) ?? (negative != null && positive != null ? positive + negative : null);
    if (total === 0) return null;
    requireData(positive != null && total != null && total >= positive);
    const label = String(summary.review_score_desc ?? "").slice(0, 48).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, "").trim();
    return { score: 100 * positive / total, count: total, label, url: "https://store.steampowered.com/app/" + id + "/reviews/" };
  }
  if (key === "metacritic") {
    if (json[id]?.success === false) return null;
    requireData(json[id]?.success === true && json[id].data);
    const meta = json[id].data.metacritic;
    if (!meta?.score) return null;
    requireData(valid(meta.score));
    return { score: meta.score, url: safeLink(meta.url?.split?.("?")[0], /^https:\/\/(?:www\.)?metacritic\.com\/game\/[a-zA-Z0-9_/-]+$/) };
  }
  if (key === "gogPage" || key === "epicPage") {
    const slug = key === "gogPage" ? json.slug : json.data?.Product?.sandbox?.product?.slug;
    if (!safeLink(slug, /^[\w-]+(?:\/[\w-]+)*$/)) return null;
    return key === "gogPage" ? "https://www.gog.com/en/game/" + slug + "#reviews" : "https://store.epicgames.com/en-US/p/" + slug;
  }
  if (key === "igdb") {
    requireData(Array.isArray(json));
    const game = json[0];
    if (!game) return null;
    return {
      critics: valid(game.aggregated_rating) ? game.aggregated_rating : null, criticCount: count(game.aggregated_rating_count),
      players: valid(game.rating) ? game.rating : null, playerCount: count(game.rating_count),
      url: safeLink(game.url, /^https:\/\/(?:www\.)?igdb\.com\/games\/[\w-]+\/?$/),
    };
  }
  const data = key === "gog" ? json.data ?? json : json.data?.RatingsPolls;
  requireData(data && (key === "gog" ? "overallAvgRating" in data || data.ratingCount === 0 : "getProductResult" in data));
  const average = key === "gog" ? data.overallAvgRating : data.getProductResult?.averageRating;
  if (average == null || average === 0) return null;
  requireData(Number.isFinite(average) && average > 0 && average <= (key === "gog" ? 500 : 5));
  const score = average <= 5 ? average * 20 : average <= 50 ? average * 2 : average / 5;
  return { score, count: count(data.ratingCount ?? data.reviewCount) };
}

// Credentials never enter a surface, a URL or persistent extension storage.
let token;
export function forgetToken() { token = null; }

export async function igdb(ctx, client, id) {
  const post = (url, headers, body) => ctx.call("http.request", { method: "POST", url, headers, body, redirect: "manual", timeoutMs: 8000 });
  if (!token || token.client !== client || token.until <= Date.now()) {
    const secret = await ctx.call("settings.getSecret", { key: "secret" });
    requireData(secret && /^[a-zA-Z0-9]+$/.test(client));
    const res = await post("https://id.twitch.tv/oauth2/token", { "Content-Type": "application/x-www-form-urlencoded" },
      "grant_type=client_credentials&client_id=" + encodeURIComponent(client) + "&client_secret=" + encodeURIComponent(secret));
    requireData(res.status === 200);
    const auth = JSON.parse(res.body);
    requireData(auth.access_token && auth.expires_in > 0);
    token = { client, value: auth.access_token, until: Date.now() + (auth.expires_in - 60) * 1000 };
  }
  const where = id.startsWith("steam-") ? 'external_games.uid = "' + id.slice(6) + '" & external_games.external_game_source = 1' : "id = " + id;
  const result = await post("https://api.igdb.com/v4/games", { "Client-ID": client, Authorization: "Bearer " + token.value, "Content-Type": "text/plain" },
    "fields aggregated_rating,aggregated_rating_count,rating,rating_count,url; where " + where + "; limit 1;");
  if (result.status === 401) forgetToken();
  return result;
}
