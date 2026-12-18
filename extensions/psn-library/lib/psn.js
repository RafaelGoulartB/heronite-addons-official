// The PlayStation Network as this extension reads it: the requests it
// makes and what it takes from the answers. Unofficial: these are the
// addresses the PlayStation App uses, which Sony may change. Nothing here
// touches Heronite; `main.js` sends the requests and keeps the tokens.

const ACCOUNT = "https://ca.account.sony.com/api/authz/v3/oauth";
const API = "https://m.np.playstation.com/api";
// The PlayStation App's own client, which every unofficial client signs in
// as (it is in the app, not a secret of this extension's).
const CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
const CLIENT_BASIC = "MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=";
const REDIRECT = "com.scee.psxandroid.scecompcall://redirect";
const SCOPE = "psn:mobile.v2.core psn:clientapp";

/** The web sign-in of the manifest (`[permissions.auth] web_login`). */
export const LOGIN_ID = "psn";
/** Games asked for in one request (an answer may hold 2 MB). */
export const TITLES_PAGE = 100;
/** Games one request maps to their trophy lists. */
export const TROPHY_MAP_PAGE = 5;

const form = (fields) =>
  Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

// ------------------------------------------------------------- signing in

/**
 * Asks for a sign-in code with the cookies of the web sign-in, which
 * Heronite keeps and sends by itself (`sessionId`): the answer is a
 * redirect to the app's own address, read and not followed.
 */
export function authorizeRequest() {
  const query = form({ access_type: "offline", client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: "code", scope: SCOPE });
  return { url: `${ACCOUNT}/authorize?${query}`, sessionId: LOGIN_ID, redirect: "manual" };
}

/** The code in the redirect's address, or `null` when Sony asks to sign in. */
export function codeFrom(res) {
  const to = String(res?.headers?.location ?? "");
  if (!to.startsWith(REDIRECT)) return null;
  const code = /[?&]code=([^&#]+)/.exec(to)?.[1];
  return code ? decodeURIComponent(code) : null;
}

function tokenRequest(fields) {
  return {
    url: `${ACCOUNT}/token`,
    method: "POST",
    headers: { Authorization: `Basic ${CLIENT_BASIC}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form({ ...fields, token_format: "jwt" }),
  };
}

export const codeTokenRequest = (code) => tokenRequest({ code, redirect_uri: REDIRECT, grant_type: "authorization_code" });
export const refreshTokenRequest = (refresh) => tokenRequest({ refresh_token: refresh, grant_type: "refresh_token", scope: SCOPE });

/** `{ access, accessMs, refresh, refreshMs }` of a token answer, or `null`. */
export function tokensFrom(res) {
  if (res?.status !== 200) return null;
  const t = json(res.body);
  if (typeof t?.access_token !== "string" || !t.access_token) return null;
  return {
    access: t.access_token,
    accessMs: (Number(t.expires_in) || 3600) * 1000,
    refresh: typeof t.refresh_token === "string" ? t.refresh_token : null,
    refreshMs: (Number(t.refresh_token_expires_in) || 0) * 1000,
  };
}

const bearer = (token) => ({ Authorization: `Bearer ${token}`, Accept: "application/json" });

// ------------------------------------------------------------------ games

/** One page of the games the account played, most recently played first. */
export function titlesRequest(token, offset) {
  const query = form({ categories: "ps4_game,ps5_native_game", limit: TITLES_PAGE, offset });
  return { url: `${API}/gamelist/v2/users/me/titles?${query}`, headers: bearer(token) };
}

const PLATFORM = { ps4_game: "sony_playstation4", ps5_native_game: "sony_playstation5" };
const SHORT = { sony_playstation4: "PS4", sony_playstation5: "PS5" };
export const platformName = (id) => SHORT[id] ?? "PlayStation";

/**
 * A page's games and where the next page starts (`null` at the end).
 * Each game: `{ id, name, platform, mins, last, plays, cover }`.
 */
export function titlesFrom(res) {
  const body = json(res?.body);
  const raw = Array.isArray(body?.titles) ? body.titles : [];
  const games = [];
  for (const t of raw) {
    const id = typeof t?.titleId === "string" ? t.titleId.trim() : "";
    const name = clean(t?.localizedName || t?.name, 200);
    if (!id || id.length > 64 || !name) continue;
    games.push({
      id,
      name,
      platform: PLATFORM[t.category] ?? null,
      mins: minutes(t.playDuration),
      last: pastDate(t.lastPlayedDateTime),
      plays: Number.isInteger(t.playCount) && t.playCount > 0 ? t.playCount : 0,
      cover: coverOf(t),
    });
  }
  const next = Number(body?.nextOffset);
  const total = Number(body?.totalItemCount);
  const more = raw.length > 0 && Number.isInteger(next) && next > 0 && (!Number.isFinite(total) || next < total);
  return { games, next: more ? next : null, total: Number.isFinite(total) ? total : games.length };
}

/** The tall cover of the game's page in the store, else its square one, else its icon. */
function coverOf(t) {
  const images = [t?.concept?.media?.images, t?.media?.images].flatMap((l) => (Array.isArray(l) ? l : []));
  for (const type of ["PORTRAIT_BANNER", "MASTER", "GAMEHUB_COVER_ART"]) {
    const url = images.find((i) => i?.type === type && isHttps(i.url))?.url;
    if (url) return url;
  }
  for (const url of [t?.localizedImageUrl, t?.imageUrl]) if (isHttps(url)) return url;
  return null;
}

const isHttps = (url) => typeof url === "string" && url.startsWith("https://") && url.length <= 2048;

/** Whole minutes of an ISO 8601 duration (`PT228H56M33S`, `P1DT2H`), 0 when it is none. */
export function minutes(duration) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(String(duration ?? ""));
  if (!m) return 0;
  const secs = (Number(m[1]) || 0) * 86400 + (Number(m[2]) || 0) * 3600 + (Number(m[3]) || 0) * 60 + (Number(m[4]) || 0);
  return Math.min(Math.floor(secs / 60), 10_000_000);
}

/** `text` as an RFC 3339 date that is not in the future, or `null`. */
export function pastDate(text) {
  const at = Date.parse(String(text ?? ""));
  if (!Number.isFinite(at) || at > Date.now() || at < 0) return null;
  return new Date(at).toISOString();
}

// --------------------------------------------------------------- trophies

/** Which trophy lists the games `ids` (up to five) have. */
export function trophyMapRequest(token, ids) {
  return { url: `${API}/trophy/v1/users/me/titles/trophyTitles?${form({ npTitleIds: ids.join(",") })}`, headers: bearer(token) };
}

/** `{ [game id]: { np, service } }`; a game with no trophies is `null`. */
export function trophyMapFrom(res, ids) {
  const out = Object.fromEntries(ids.map((id) => [id, null]));
  const body = json(res?.body);
  for (const t of Array.isArray(body?.titles) ? body.titles : []) {
    const set = Array.isArray(t?.trophyTitles) ? t.trophyTitles[0] : null;
    const np = typeof set?.npCommunicationId === "string" ? set.npCommunicationId : "";
    if (!(t?.npTitleId in out) || !/^[A-Z0-9_]{6,24}$/.test(np)) continue;
    out[t.npTitleId] = { np, service: set.npServiceName === "trophy2" ? "trophy2" : "trophy" };
  }
  return out;
}

/** A list's trophies as the game defines them (names, grades). */
export function trophyListRequest(token, set) {
  return { url: `${API}/trophy/v1/npCommunicationIds/${set.np}/trophyGroups/all/trophies?${form({ npServiceName: set.service })}`, headers: bearer(token) };
}

/** The same trophies as the account has them (earned, when, how rare). */
export function trophyEarnedRequest(token, set) {
  const query = form({ npServiceName: set.service });
  return { url: `${API}/trophy/v1/users/me/npCommunicationIds/${set.np}/trophyGroups/all/trophies?${query}`, headers: bearer(token) };
}

const GRADES = ["platinum", "gold", "silver", "bronze"];

/**
 * A game's achievements, as `games.setAchievements` takes them, from the
 * two answers; `null` when the list could not be read.
 */
export function achievementsFrom(listRes, earnedRes) {
  const defined = json(listRes?.body)?.trophies;
  if (listRes?.status !== 200 || !Array.isArray(defined)) return null;
  const earnedList = earnedRes?.status === 200 ? json(earnedRes.body)?.trophies : null;
  const earned = new Map((Array.isArray(earnedList) ? earnedList : []).map((t) => [String(t?.trophyId), t]));
  const out = [];
  const seen = new Set();
  for (const t of defined.slice(0, 2000)) {
    const id = String(t?.trophyId ?? "");
    const name = clean(t?.trophyName, 120);
    if (!id || id.length > 128 || seen.has(id) || !name) continue;
    seen.add(id);
    const mine = earned.get(id) ?? {};
    const a = { id, name, unlocked: mine.earned === true };
    const description = clean(t.trophyDetail, 500);
    if (description) a.description = description;
    if (t.trophyHidden === true) a.hidden = true;
    if (GRADES.includes(t.trophyType)) a.grade = t.trophyType;
    const at = a.unlocked ? pastDate(mine.earnedDateTime) : null;
    if (at) a.unlockedAt = at;
    const rarity = Number(mine.trophyEarnedRate);
    if (mine.trophyEarnedRate != null && rarity >= 0 && rarity <= 100) a.rarity = rarity;
    const max = Number(t.trophyProgressTargetValue);
    const current = Number(mine.progress);
    if (Number.isInteger(max) && max >= 1 && Number.isInteger(current) && current >= 0) {
      a.progress = { current: a.unlocked ? max : Math.min(current, max), max };
    }
    out.push(a);
  }
  return out;
}

// ----------------------------------------------------------------- shared

function json(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** What Heronite refuses in a text: control and invisible characters, half an emoji. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

/** `text` on one line, cleaned, in at most `max` characters. */
export function clean(text, max) {
  // Cut before it is cleaned: a long text is not worth the time.
  const one = String(text ?? "")
    .slice(0, max * 4)
    .replace(INVISIBLE, " ")
    .replace(/\s+/g, " ")
    .trim();
  const cs = Array.from(one);
  return cs.length > max ? `${cs.slice(0, max - 1).join("").trimEnd()}…` : one;
}
