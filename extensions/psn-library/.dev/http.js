// The checks' stand-in for `lib/http.js`: answers as Sony's servers do, from
// `fixtures.js`, without the network (see README.md here). It answers as an
// account that is signed in, unless a test turns `state.signedIn` off.

import { TITLES, TROPHY_SETS } from "./fixtures.js";

export const state = {
  /** Whether the web sign-in's session is there. */
  signedIn: true,
  /** Games a page holds at most, so a small library still takes several. */
  pageSize: 5,
  /** Every request made, as `METHOD path`. */
  log: [],
};

const TOKEN = "check-access-token";
const json = (status, body) => ({ status, headers: { "content-type": "application/json" }, body: JSON.stringify(body), encoding: "utf8" });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Heronite's script engine has no `URL` or `URLSearchParams`: read by hand.
function parse(address) {
  const m = /^https:\/\/([^/?#]+)([^?#]*)(?:\?([^#]*))?/.exec(String(address));
  if (!m) throw new Error(`not an https address: ${address}`);
  return { host: m[1], pathname: m[2] || "/", query: fields(m[3] ?? "") };
}

/** `a=1&b=2` as `{ a: "1", b: "2" }`. */
function fields(text) {
  const out = {};
  for (const pair of String(text).split("&")) {
    if (!pair) continue;
    const at = pair.indexOf("=");
    const [k, v] = at < 0 ? [pair, ""] : [pair.slice(0, at), pair.slice(at + 1)];
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, " "));
  }
  return out;
}

export async function request(_ctx, req) {
  const url = parse(req.url);
  const method = req.method ?? "GET";
  state.log.push(`${method} ${url.pathname}`);
  // A request takes a moment, as a real one does.
  await wait(120);

  if (url.host === "ca.account.sony.com") {
    if (url.pathname.endsWith("/authorize")) {
      // The session's cookies are Heronite's to send; the script only names it.
      if (req.sessionId !== "psn" || req.redirect !== "manual") return json(400, { error: "the check expects sessionId and a manual redirect" });
      const location = state.signedIn
        ? "com.scee.psxandroid.scecompcall://redirect/?code=v3.CHECK&cid=00000000-0000-0000-0000-000000000000"
        : "https://my.account.sony.com/sonyacct/signin/?error=login_required&error_code=4165";
      return { status: 302, headers: { location }, body: "", encoding: "utf8" };
    }
    if (url.pathname.endsWith("/token") && method === "POST") {
      const sent = fields(req.body ?? "");
      const ok = (sent.grant_type === "authorization_code" && sent.code === "v3.CHECK") || sent.grant_type === "refresh_token";
      if (!ok || !String(req.headers?.Authorization ?? "").startsWith("Basic ")) return json(400, { error: "invalid_grant" });
      return json(200, { access_token: TOKEN, token_type: "bearer", expires_in: 3599, refresh_token: "check-refresh-token", refresh_token_expires_in: 5183999 });
    }
    return json(404, {});
  }

  if (url.host !== "m.np.playstation.com") throw new Error(`host not allowed: ${url.host}`);
  if (req.headers?.Authorization !== `Bearer ${TOKEN}`) return json(401, { error: { code: 2241025, message: "Invalid token" } });

  if (url.pathname === "/api/gamelist/v2/users/me/titles") {
    const offset = Number(url.query.offset) || 0;
    const limit = Math.min(Number(url.query.limit) || 100, state.pageSize);
    const titles = TITLES.slice(offset, offset + limit);
    const answer = { titles, previousOffset: Math.max(0, offset - limit), totalItemCount: TITLES.length };
    if (offset + limit < TITLES.length) answer.nextOffset = offset + limit;
    return json(200, answer);
  }

  if (url.pathname === "/api/trophy/v1/users/me/titles/trophyTitles") {
    const ids = String(url.query.npTitleIds ?? "").split(",");
    return json(200, {
      titles: ids.map((npTitleId) => {
        const set = TROPHY_SETS[npTitleId];
        return { npTitleId, trophyTitles: set ? [{ npServiceName: set.service, npCommunicationId: set.np, trophyTitleName: set.name }] : [] };
      }),
    });
  }

  const m = /^\/api\/trophy\/v1(\/users\/me)?\/npCommunicationIds\/([A-Z0-9_]+)\/trophyGroups\/all\/trophies$/.exec(url.pathname);
  const set = m ? Object.values(TROPHY_SETS).find((s) => s.np === m[2]) : null;
  if (set) {
    if (url.query.npServiceName !== set.service) return json(404, { error: { message: "Resource not found" } });
    const trophies = m[1] ? set.earned : set.trophies;
    return json(200, { trophySetVersion: "01.00", hasTrophyGroups: false, trophies, totalItemCount: trophies.length });
  }
  return json(404, { error: { message: "Resource not found" } });
}
