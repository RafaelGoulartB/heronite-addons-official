// Players Now: a widget on a game's page with how many people are playing
// it on Steam right now, asked of Steam's public API by the game's Steam
// app id.
//
// Nothing is written to disk: the last answers stay in memory for up to
// five minutes while the extension runs (Heronite stops it after about a
// minute with nothing to do), so going back and forth between games does
// not ask Steam again each time.
// A game with no Steam app id, or one Steam keeps no count for (a tool, an
// app that is not public), shows nothing and takes no room.

const API = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/";
/** An answer is shown without asking Steam again for this long. */
const FRESH_MS = 5 * 60e3;
/** Answers kept in memory at most (the oldest go first). */
const KEEP = 200;
/** Steam reads `appid` as a 32-bit number: 0 or a larger one counts everyone on Steam. */
const MAX_APP_ID = 4294967295;

const EMPTY = { surface: { kind: "widget", body: [] } };

/** Steam's answers by app id: `{ count, at }`, `count` null when Steam has none. */
const known = new Map();

// ---------------------------------------------------------------- Steam

function playersUrl(appId) {
  return `${API}?appid=${encodeURIComponent(appId)}`;
}

/**
 * Steam's answer as a count: a number, `null` when Steam keeps no count for
 * the app (it answers `result: 42`, with a 404), or `undefined` when it
 * could not be read (worth telling, and asking again).
 */
function countOf(status, body) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    return undefined;
  }
  const r = data?.response;
  if (status === 200 && r?.result === 1 && Number.isFinite(r.player_count)) return Math.max(0, Math.floor(r.player_count));
  if ((status === 200 || status === 404) && r?.result === 42) return null;
  return undefined;
}

function remember(appId, count, at) {
  known.delete(appId);
  known.set(appId, { count, at });
  while (known.size > KEEP) known.delete(known.keys().next().value);
}

// ------------------------------------------------------------ the widget

export async function onSurface({ surface, phase, props, state, msg }, ctx) {
  if (surface !== "players") return EMPTY;
  if (phase === "open") return await open(props ?? {}, ctx);
  const s = state ?? {};
  const action = msg?.action ?? "";
  // An answer for the game shown (one for a game left behind is dropped).
  if (s.appId && action === `http:${requestId(s.appId)}`) return received(s, msg);
  if (action === "refresh" && s.appId && !s.loading) return asking(s);
  return {};
}

function requestId(appId) {
  return `players-${appId}`;
}

async function open({ gameKey }, ctx) {
  const game = gameKey ? await ctx.call("games.get", { key: gameKey }) : null;
  // Only an app id: another value would ask Steam for every player on it.
  const raw = String(game?.steamAppId ?? "");
  const appId = /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= MAX_APP_ID ? raw : null;
  if (!appId) return EMPTY;
  const s = { appId };
  const last = known.get(appId);
  if (!last) return asking(s);
  const shown = { ...s, count: last.count };
  // An older count stays on screen while Steam is asked again.
  return Date.now() - last.at < FRESH_MS ? frame(shown) : asking(shown);
}

/** "Asking Steam…" (or the last count, while a refresh is asked). */
function asking(s) {
  const next = { ...s, loading: true, error: null };
  return {
    surface: widget(next),
    state: next,
    effects: [{ effect: "http", request_id: requestId(s.appId), method: "GET", url: playersUrl(s.appId) }],
  };
}

function received(s, msg) {
  const next = { ...s, loading: false };
  const count = msg.status ? countOf(msg.status, msg.body ?? "") : undefined;
  if (count === undefined) {
    next.error = msg.status ? `Steam answered ${msg.status}.` : "Steam could not be reached.";
    return frame(next);
  }
  const now = Date.now();
  remember(s.appId, count, now);
  return frame({ ...next, count, error: null });
}

function frame(s) {
  return { surface: widget(s), state: s };
}

function widget(s) {
  const body = bodyOf(s);
  // Nothing to tell: no room taken, and no refresh beside a title not shown.
  if (body.length === 0) return EMPTY.surface;
  const actions = [{ type: "button", label: "Refresh", icon: "refresh", action: "refresh", disabled: s.loading === true }];
  return { kind: "widget", body, actions };
}

function bodyOf(s) {
  const muted = (text) => ({ type: "text", text, tone: "muted", size: "sm" });
  const hasCount = typeof s.count === "number";
  if (!hasCount) {
    if (s.loading) return [muted("Asking Steam…")];
    if (s.error) return [muted(`Could not read the player count: ${s.error}`)];
    // Steam keeps no count for this app.
    return [];
  }
  // One plain line: "31,533 playing on Steam now".
  const out = [
    {
      type: "row",
      gap: "tight",
      children: [
        { type: "text", text: thousands(s.count), bold: true },
        { type: "text", text: "playing on Steam now", tone: "muted" },
      ],
    },
  ];
  if (s.error) out.push(muted(`Could not refresh: ${s.error}`));
  return out;
}

/** 1234567 as "1,234,567". */
function thousands(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
