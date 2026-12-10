// PC Check: a game's system requirements, from its Steam page, on the
// game's page; and, where Heronite tells extensions what the computer is
// (`system.hardware`), whether this computer meets them and a resolution
// to start from.
//
// What is kept:
//   memory (this run)        the last games' requirements, so a page opens
//                            at once when it is shown again
//   storage.game             an installed game's requirements { v, appId,
//     "requirements"         at, req }, kept a week
//
// Limits it keeps to (see Heronite's guide, "Limits"): a widget answers at
// once (from what is kept, or "reading" while an `http` effect asks Steam);
// a step of it has 50 ms of work, which reading a block of requirements and
// comparing a few names takes a small part of.

import { compare } from "./lib/check.js";
import { clip, fromSteam, tidy } from "./lib/requirements.js";

const API = "https://store.steampowered.com/api/appdetails";
/** A page asks Steam again after this (the requirements rarely change). */
const FRESH_MS = 24 * 3600e3;
/** An installed game's requirements are kept this long. */
const KEEP_MS = 7 * 24 * 3600e3;
/** The kept requirements' version: those read by older rules are asked again. */
const REQ_V = 1;
/** Games whose requirements this run keeps in memory. */
const MEMO = 64;

const EMPTY = { surface: { kind: "widget", body: [] } };

// ---------------------------------------------------------------- Steam

function requirementsUrl(appId) {
  return `${API}?appids=${encodeURIComponent(appId)}&filters=basic&l=english`;
}

const memo = new Map();

function remember(appId, at, req) {
  memo.delete(appId);
  memo.set(appId, { at, req });
  while (memo.size > MEMO) memo.delete(memo.keys().next().value);
}

/** An installed game's requirements kept for its page; a full storage only loses the cache. */
async function keep(ctx, gameKey, appId, at, req) {
  try {
    await ctx.call("storage.game.set", { gameKey, key: "requirements", value: { v: REQ_V, appId, at, req } });
  } catch (e) {
    await ctx.call("log.warn", { message: `keeping the requirements: ${e}` });
  }
}

// ------------------------------------------------------------- the computer

/**
 * This computer, asked of Heronite once a run: null where Heronite does not
 * tell extensions (before `system.hardware`), or without the permission.
 * Then only the requirements are shown.
 */
let hardware;

async function computer(ctx) {
  if (hardware !== undefined) return hardware;
  try {
    const h = await ctx.call("system.hardware", {});
    hardware = h && typeof h === "object" ? h : null;
  } catch (e) {
    hardware = null;
    await ctx.call("log.debug", { message: `the computer is not known: ${e}` }).catch(() => {});
  }
  return hardware;
}

// ------------------------------------------------------------ the widget

export async function onSurface({ surface, phase, props, state, msg }, ctx) {
  if (surface !== "requirements") return EMPTY;
  if (phase === "open") return await open(props ?? {}, ctx);
  const s = state ?? {};
  const action = msg?.action ?? "";
  // An answer for the game shown (one for a game left behind is dropped).
  if (s.appId && action === `http:${requestId(s.appId)}`) return await received(s, msg, ctx);
  if (action === "refresh" && s.appId && !s.loading) return asking(s, s.req);
  return {};
}

function requestId(appId) {
  return `requirements-${appId}`;
}

async function open({ target, gameKey }, ctx) {
  const inConsole = target === "console";
  const game = gameKey ? await ctx.call("games.get", { key: gameKey }) : null;
  if (!game?.steamAppId) {
    // On a game's page it takes no room; console mode opened it from a row.
    return inConsole ? frame({ console: true, noPage: true }) : EMPTY;
  }
  const s = {
    console: inConsole,
    gameKey,
    appId: String(game.steamAppId),
    installed: game.installed === true,
    hw: await computer(ctx),
  };
  const now = Date.now();
  const seen = memo.get(s.appId);
  if (seen && now - seen.at < FRESH_MS) return frame({ ...s, req: seen.req });
  const kept = s.installed ? await ctx.call("storage.game.get", { gameKey, key: "requirements" }).catch(() => null) : null;
  // Kept by an older version (another v) or for another app: asked again.
  const mine = kept?.v === REQ_V && kept.appId === s.appId && kept.req ? kept : null;
  if (mine && now - mine.at < KEEP_MS) {
    remember(s.appId, mine.at, mine.req);
    return frame({ ...s, req: mine.req });
  }
  return asking(s, mine?.req ?? null);
}

/** What is known shown while Steam is asked. */
function asking(s, req) {
  const next = { ...s, req, loading: true, error: null };
  return {
    surface: widget(next),
    state: next,
    effects: [{ effect: "http", request_id: requestId(s.appId), method: "GET", url: requirementsUrl(s.appId) }],
  };
}

async function received(s, msg, ctx) {
  const next = { ...s, loading: false };
  const req = msg.status ? fromSteam(s.appId, msg.status, msg.body) : null;
  if (!req) {
    next.error = !msg.status ? "Steam could not be reached." : msg.status === 429 ? "Steam asked to wait a little." : `Steam answered ${msg.status}.`;
    return frame(next);
  }
  next.req = req;
  next.error = null;
  const now = Date.now();
  remember(s.appId, now, req);
  // Only installed games are kept: the storage does not grow with every page opened.
  if (s.installed) await keep(ctx, s.gameKey, s.appId, now, req);
  return frame(next);
}

function frame(s) {
  return { surface: widget(s), state: s };
}

function widget(s) {
  // The refresh at the right of the section's title (nothing to refresh
  // for a game with no Steam page).
  const actions = s.appId ? [{ type: "button", label: "Refresh", icon: "refresh", action: "refresh", disabled: s.loading === true }] : [];
  return { kind: "widget", body: body(s), actions };
}

const muted = (text) => ({ type: "text", text, tone: "muted", size: "sm" });

function body(s) {
  if (s.noPage) return [muted("This game has no Steam page, so there are no requirements to show.")];
  const req = s.req;
  const platforms = req && !req.none ? [req.pc, req.linux].filter(Boolean) : [];
  if (platforms.length === 0) {
    if (s.loading) return [muted("Reading the requirements from Steam…")];
    // The refresh beside the title tries again.
    if (s.error) return [muted(`Could not read the requirements: ${s.error}`)];
    // Nothing to show: on a game's page it takes no room.
    if (!s.console) return [];
    return [muted(req?.none ? "Steam has no page for this game." : "Steam lists no system requirements for this game.")];
  }
  // This computer against the Windows requirements (what Proton runs on Linux).
  const result = s.hw && req.pc ? compare(req.pc, s.hw) : null;
  const out = [];
  if (result && result.overall !== "unknown") out.push(verdict(result));
  out.push(...requirements(req, result, s.hw));
  out.push({ type: "link", label: "Steam page", url: `https://store.steampowered.com/app/${encodeURIComponent(s.appId)}/`, icon: "external-link" });
  if (s.error) out.push(muted(`Could not refresh: ${s.error}`));
  return out;
}

// ------------------------------------------------------ the requirements

function kv(rows, toneOf = () => null) {
  const items = rows
    .filter((r) => r.key !== "line")
    .map((r) => {
      const tone = toneOf(r.key);
      return { label: r.label, value: r.value, ...(tone ? { tone } : {}) };
    });
  return items.length ? [{ type: "kv", items }] : [];
}

/** A requirement's tone: only what this computer falls short of is marked. */
function shortOf(result, tier) {
  return (key) => {
    const grade = result?.parts.find((p) => p.key === key)?.grade;
    if (tier === "minimum") return grade === "below" ? "danger" : null;
    return grade === "min" || grade === "under" || grade === "below" ? "warning" : null;
  };
}

function requirements(req, result, hw) {
  const tabs = [];
  if (req.pc?.minimum.length) tabs.push({ id: "minimum", label: "Minimum", body: kv(req.pc.minimum, shortOf(result, "minimum")) });
  if (req.pc?.recommended.length) tabs.push({ id: "recommended", label: "Recommended", body: kv(req.pc.recommended, shortOf(result, "recommended")) });
  if (req.linux) {
    const both = req.linux.minimum.length && req.linux.recommended.length;
    const body = [
      ...(both ? [{ type: "text", text: "Minimum", bold: true, size: "sm" }] : []),
      ...kv(req.linux.minimum),
      ...(both ? [{ type: "text", text: "Recommended", bold: true, size: "sm" }] : []),
      ...kv(req.linux.recommended),
    ];
    if (body.length) tabs.push({ id: "linux", label: "SteamOS + Linux", body });
  }
  if (result) tabs.push({ id: "this-pc", label: "This PC", body: [{ type: "kv", items: thisPc(result, hw) }] });
  if (tabs.length === 1) return [{ type: "text", text: tabs[0].label, bold: true, size: "sm" }, ...tabs[0].body];
  return tabs.length ? [{ type: "tabs", tabs }] : [];
}

/** This computer's parts, as compared. */
function thisPc(result, hw) {
  const items = result.parts.map((p) => ({ label: p.label, value: p.mine }));
  const os = tidy(hw?.os?.name ?? "");
  if (os) items.push({ label: "System", value: clip(os, 80) });
  return items;
}

// ------------------------------------------------------------ the verdict

const VERDICTS = {
  rec: { text: "Runs well on this PC", tone: "success", icon: "check" },
  ok: { text: "Runs on this PC", tone: "success", icon: "check" },
  min: { text: "Minimum only", tone: "warning", icon: "alert-triangle" },
  below: { text: "Below the minimum", tone: "danger", icon: "x" },
};

function names(parts) {
  const words = parts.map((p) => p.label.toLowerCase());
  const text = words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One line: how this computer meets the requirements, and a resolution to start from. */
function verdict(result) {
  const { overall, parts, resolution } = result;
  const v = VERDICTS[overall];
  const tryIt = resolution ? `Try ${resolution}` : "";
  const detail =
    overall === "below"
      ? `${names(parts.filter((p) => p.grade === "below"))} below the minimum`
      : overall === "min"
        ? [`${names(parts.filter((p) => p.grade === "min" || p.grade === "under"))} below the recommended`, tryIt && `t${tryIt.slice(1)}`].filter(Boolean).join(" · ")
        : tryIt;
  return {
    type: "row",
    gap: "tight",
    wrap: true,
    children: [{ type: "badge", text: v.text, tone: v.tone, icon: v.icon }, ...(detail ? [muted(detail)] : [])],
  };
}
