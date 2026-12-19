// PlayStation Library: the PS4 and PS5 games an account played, in the
// library as a store of its own ("PlayStation"), with their play time, last
// play and, for games that have none of their own, their trophies as
// achievements. Read-only: the games are listed (`launch: none`), never
// started, and nothing is written to the account.
//
// Signing in is Sony's own page in a window of Heronite's (`authWebSignIn`):
// Heronite keeps its cookies and sends them only to Sony's account server,
// where the script asks for a token as the PlayStation App does. The script
// never sees a password or a cookie.
//
// What is kept:
//   secrets "access", "refresh"  the tokens, in the system's keyring
//   storage "auth"      { accessExp, refreshExp, signedOut } (no token in it)
//   storage "library"   { at, games: [{ id, key, name, platform, mins, last }] }
//                       what the last sync listed: the page's numbers, and
//                       what the trophies are read for
//   storage "trophies"  { [game id]: { at, last, total, unlocked, none, failed } }
//                       a game is read again once it was played since
//   storage "quota"     { start, used }: requests in the current 15 minutes
//   data "status"       the "Last sync" line of the settings
//
// Limits it keeps to (see Heronite's guide, "Limits"): a call makes at most
// 32 requests, so a sync reads the games first and then the trophies of a
// few games, and the next call goes on; a command has 30 seconds and a job
// 300; Sony allows some 300 requests in 15 minutes.

import { request } from "./lib/http.js";
import * as psn from "./lib/psn.js";

/** Requests one call makes at most (Heronite allows 32). */
const CALL_REQUESTS = 30;
/** Requests in Sony's 15 minutes this extension stops at. */
const QUOTA_MS = 15 * 60e3;
const QUOTA_MAX = 270;
/** Pages of games one sync reads at most (2,000 games). */
const MAX_PAGES = 20;
/** How long a command's sync, and a job's or a background run's, may take. */
const COMMAND_MS = 24e3;
const JOB_MS = 240e3;
/** A request's longest wait, and the time a call keeps free for its last steps. */
const REQUEST_MS = 12e3;
const MARGIN_MS = 3e3;
/** A game whose trophies could not be read is tried again after this. */
const RETRY_MS = 24 * 3600e3;
/** Rounds of trophies the page asks for in a row while it is open. */
const MAX_ROUNDS = 80;
const PAGE_ROUTE = "ext:psn-library/account";

class SignedOut extends Error {}
class Limited extends Error {}

/** A turn of its own for what comes next (a turn has 500 ms of work). */
const pause = () => new Promise((r) => setTimeout(r, 0));

// ----------------------------------------------------------------- texts

const TEXT = {
  en: {
    title: "PlayStation",
    unofficial: "Unofficial and read-only: it reads what the PlayStation App reads, and Sony may change that. Your games are listed here; they are played on the console.",
    signInTitle: "Sign in to PlayStation",
    signInDetail: "Sony's own sign-in page opens in a window. Heronite keeps the session; this extension never sees your password.",
    signIn: "Sign in",
    signingIn: "Waiting for the sign-in window…",
    cancelled: "The sign-in window was closed.",
    notConfirmed: "Sony did not confirm the sign-in. Sign in again.",
    signInFailed: (why) => `The sign-in did not work: ${why}`,
    sync: "Sync now",
    syncing: "Reading your games from PlayStation…",
    readingTrophies: (n) => `Reading trophies: ${n} ${n === 1 ? "game" : "games"} to go…`,
    signOut: "Sign out",
    signOutConfirm: "Forget the PlayStation sign-in? The games already listed stay in your library.",
    signedOut: "Signed out. The games already listed stay in your library.",
    games: "Games",
    played: "Played",
    trophies: "Trophies",
    lastSync: "Last sync",
    never: "Never",
    ago: (mins) => (mins < 1 ? "Just now" : mins < 60 ? `${mins} min ago` : mins < 2880 ? `${Math.round(mins / 60)} h ago` : `${Math.round(mins / 1440)} days ago`),
    hours: (h) => `${h} h`,
    noGames: "No games yet",
    noGamesDetail: "Sync to list the games this account played on PS4 and PS5.",
    mostPlayed: "Most played",
    lastPlayed: (d) => `last played ${d}`,
    statusNone: "Not signed in: open Account and sync to sign in.",
    statusOut: "Signed out: open Account and sync to sign in again.",
    statusExpired: "The sign-in expired: open Account and sync to sign in again.",
    statusNever: "Signed in; not synced yet.",
    status: (n, when, pending) =>
      `${n} ${n === 1 ? "game" : "games"}, synced ${when}.${pending > 0 ? ` Trophies of ${pending} more are read a few at a time.` : ""}`,
    synced: (n, added) => `PlayStation: ${n} ${n === 1 ? "game" : "games"}${added > 0 ? `, ${added} new` : ""}.`,
    needSignIn: "PlayStation: sign in first.",
    open: "Open",
    limited: (m) => `Sony allows only so many requests: the rest is read in about ${m} ${m === 1 ? "minute" : "minutes"}.`,
    failed: (why) => `PlayStation could not be read: ${why}`,
    undoLabel: "PlayStation trophies",
  },
  pt: {
    title: "PlayStation",
    unofficial: "Não oficial e só leitura: lê o que o aplicativo PlayStation lê, e a Sony pode mudar isso. Seus jogos são listados aqui; eles são jogados no console.",
    signInTitle: "Entrar na PlayStation",
    signInDetail: "A página de login da própria Sony abre em uma janela. O Heronite guarda a sessão; esta extensão nunca vê sua senha.",
    signIn: "Entrar",
    signingIn: "Aguardando a janela de login…",
    cancelled: "A janela de login foi fechada.",
    notConfirmed: "A Sony não confirmou o login. Entre de novo.",
    signInFailed: (why) => `O login não funcionou: ${why}`,
    sync: "Sincronizar agora",
    syncing: "Lendo seus jogos da PlayStation…",
    readingTrophies: (n) => `Lendo troféus: ${n === 1 ? "falta 1 jogo" : `faltam ${n} jogos`}…`,
    signOut: "Sair",
    signOutConfirm: "Esquecer o login da PlayStation? Os jogos já listados continuam na sua biblioteca.",
    signedOut: "Você saiu. Os jogos já listados continuam na sua biblioteca.",
    games: "Jogos",
    played: "Jogado",
    trophies: "Troféus",
    lastSync: "Última sincronização",
    never: "Nunca",
    ago: (mins) => (mins < 1 ? "Agora mesmo" : mins < 60 ? `Há ${mins} min` : mins < 2880 ? `Há ${Math.round(mins / 60)} h` : `Há ${Math.round(mins / 1440)} dias`),
    hours: (h) => `${h} h`,
    noGames: "Nenhum jogo ainda",
    noGamesDetail: "Sincronize para listar os jogos que esta conta jogou no PS4 e no PS5.",
    mostPlayed: "Mais jogados",
    lastPlayed: (d) => `jogado pela última vez em ${d}`,
    statusNone: "Sem login: abra Conta e sincronização para entrar.",
    statusOut: "Você saiu: abra Conta e sincronização para entrar de novo.",
    statusExpired: "O login expirou: abra Conta e sincronização para entrar de novo.",
    statusNever: "Login feito; ainda não sincronizado.",
    status: (n, when, pending) =>
      `${n} ${n === 1 ? "jogo" : "jogos"}, sincronizado em ${when}.${pending > 0 ? ` Os troféus de mais ${pending} são lidos aos poucos.` : ""}`,
    synced: (n, added) => `PlayStation: ${n} ${n === 1 ? "jogo" : "jogos"}${added > 0 ? `, ${added} ${added === 1 ? "novo" : "novos"}` : ""}.`,
    needSignIn: "PlayStation: entre primeiro.",
    open: "Abrir",
    limited: (m) => `A Sony só permite um tanto de requisições: o resto é lido em cerca de ${m} ${m === 1 ? "minuto" : "minutos"}.`,
    failed: (why) => `Não foi possível ler a PlayStation: ${why}`,
    undoLabel: "Troféus da PlayStation",
  },
};

/** The script's texts in the interface language (English when it has none). */
async function texts(ctx) {
  let language = "en";
  try {
    language = (await ctx.call("app.info")).language ?? "en";
  } catch {
    // An older Heronite has no app.info: English.
  }
  return TEXT[language.split("-")[0]] ?? TEXT.en;
}

const two = (n) => String(n).padStart(2, "0");
/**
 * A date and time, in UTC and said so: a script has no time zone of the
 * computer's ("2026-12-18 14:02 UTC").
 */
function stamp(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}
const day = (iso) => String(iso).slice(0, 10);
const hours = (mins) => (mins >= 600 ? Math.round(mins / 60) : Math.round(mins / 6) / 10);

// --------------------------------------------------------------- storage

const load = async (ctx, key, empty) => (await ctx.call("storage.get", { key })) ?? empty;
const save = (ctx, key, value) => ctx.call("storage.set", { key, value });

async function readSettings(ctx) {
  const [trophies, background] = await Promise.all([ctx.call("settings.get", { key: "trophies" }), ctx.call("settings.get", { key: "background" })]);
  return { trophies: trophies !== false, background: background !== false };
}

/** Whether a sign-in is kept (it may still have expired at Sony). */
const signedIn = (auth) => !auth.signedOut && (auth.accessExp > 0 || auth.refreshExp > 0);

// --------------------------------------------------------------- network

/**
 * The requests of one call: at most `max`, and never past Sony's 15
 * minutes' worth, which is counted across calls. `close` keeps the count.
 */
async function network(ctx, timeLeft, max = CALL_REQUESTS) {
  const now = Date.now();
  let quota = await load(ctx, "quota", null);
  if (!quota || now - quota.start >= QUOTA_MS) quota = { start: now, used: 0 };
  let left = Math.max(0, Math.min(max, QUOTA_MAX - quota.used));
  return {
    get left() {
      return left;
    },
    /** Minutes until Sony's count starts again. */
    get waitMins() {
      return Math.max(1, Math.ceil((quota.start + QUOTA_MS - Date.now()) / 60e3));
    },
    get limited() {
      return quota.used >= QUOTA_MAX;
    },
    /** Whether the call still has the requests and the time for `n` more. */
    room(n) {
      return left >= n && timeLeft() > MARGIN_MS + n * 1000;
    },
    async send(req) {
      if (left <= 0) throw new Limited();
      left -= 1;
      quota.used += 1;
      // Never past the call's own time: a slow answer ends the request, not the call.
      const timeoutMs = Math.max(2000, Math.min(REQUEST_MS, timeLeft() - MARGIN_MS));
      return request(ctx, { timeoutMs, ...req });
    },
    close: () => save(ctx, "quota", quota),
  };
}

// ---------------------------------------------------------------- tokens

async function keepTokens(ctx, tokens) {
  const now = Date.now();
  await ctx.call("secrets.set", { key: "access", value: tokens.access });
  if (tokens.refresh) await ctx.call("secrets.set", { key: "refresh", value: tokens.refresh });
  const auth = await load(ctx, "auth", {});
  await save(ctx, "auth", {
    accessExp: now + tokens.accessMs,
    refreshExp: tokens.refresh ? (tokens.refreshMs > 0 ? now + tokens.refreshMs : 0) : (auth.refreshExp ?? 0),
    signedOut: false,
  });
  return tokens.access;
}

/**
 * A token to read the account with: the kept one while it lasts, else a new
 * one from the refresh token, else from the web sign-in's session. Throws
 * `SignedOut` when Sony asks to sign in.
 */
async function accessToken(ctx, net, { fresh = false } = {}) {
  const auth = await load(ctx, "auth", {});
  if (auth.signedOut) throw new SignedOut();
  const now = Date.now();
  if (!fresh && auth.accessExp > now + 60e3) {
    const access = await ctx.call("secrets.get", { key: "access" });
    if (access) return access;
  }
  if (auth.refreshExp > now + 60e3) {
    const refresh = await ctx.call("secrets.get", { key: "refresh" });
    const tokens = refresh ? psn.tokensFrom(await net.send(psn.refreshTokenRequest(refresh))) : null;
    if (tokens) return keepTokens(ctx, tokens);
  }
  const code = psn.codeFrom(await net.send(psn.authorizeRequest()));
  if (!code) throw new SignedOut();
  const tokens = psn.tokensFrom(await net.send(psn.codeTokenRequest(code)));
  if (!tokens) throw new Error("Sony did not give a token for the sign-in");
  return keepTokens(ctx, tokens);
}

/** Forgets the tokens. The games stay: they are the user's library now. */
async function signOut(ctx) {
  for (const key of ["access", "refresh"]) await ctx.call("secrets.delete", { key }).catch(() => {});
  // The window's session is Heronite's to keep: this flag makes the next
  // sync ask to sign in instead of using it quietly.
  await save(ctx, "auth", { signedOut: true });
  await publishStatus(ctx);
}

// ------------------------------------------------------------------ games

/** Every game the account played, each id once. */
async function readGames(ctx, net, token) {
  const games = new Map();
  let offset = 0;
  for (let page = 0; page < MAX_PAGES && offset !== null; page += 1) {
    const res = await net.send(psn.titlesRequest(token, offset));
    if (res.status === 401) throw new SignedOut();
    if (res.status !== 200) throw new Error(`PlayStation answered ${res.status}`);
    await pause();
    const answer = psn.titlesFrom(res);
    for (const g of answer.games) if (!games.has(g.id)) games.set(g.id, g);
    offset = answer.next;
  }
  return [...games.values()];
}

/** Lists `games` in the library and keeps what the page and the trophies need. */
async function listGames(ctx, games) {
  const before = await load(ctx, "library", { games: [] });
  const keys = new Map(before.games.map((g) => [g.id, g.key]));
  const entries = games.map((g) => {
    const entry = { storeGameId: g.id, title: g.name, installed: false, launch: { kind: "none" } };
    if (g.platform) entry.platform = g.platform;
    if (g.mins > 0) entry.playtimeMins = g.mins;
    if (g.last) entry.lastPlayed = g.last;
    if (g.cover) entry.coverUrl = g.cover;
    return entry;
  });
  const report = entries.length > 0 ? await ctx.call("store.sync", { games: entries }) : { added: 0, updated: 0 };
  await pause();
  const kept = [];
  for (const g of games) {
    let key = keys.get(g.id);
    if (!key) key = `sideload_${await ctx.call("store.appName", { storeGameId: g.id })}`;
    kept.push({ id: g.id, key, name: g.name, platform: g.platform, mins: g.mins, last: g.last });
  }
  const library = { at: Date.now(), games: kept };
  await save(ctx, "library", library);
  return { library, added: Number(report?.added) || 0 };
}

// --------------------------------------------------------------- trophies

/** The games whose trophies are to read: never read, or played since. */
function dueTrophies(library, state, now) {
  return library.games
    .filter((g) => {
      const s = state[g.id];
      if (!s) return true;
      if (s.failed) return now - s.at > RETRY_MS;
      return (s.last ?? null) !== (g.last ?? null);
    })
    .sort((a, b) => String(b.last ?? "").localeCompare(String(a.last ?? "")));
}

/**
 * Reads the trophies of as many due games as the call's requests and time
 * allow, and gives them to the games as achievements. Answers how many
 * games are still to read.
 */
async function readTrophies(ctx, net, token, library, label) {
  const state = await load(ctx, "trophies", {});
  const due = dueTrophies(library, state, Date.now());
  const batch = [];
  let read = 0;
  try {
    for (let i = 0; i < due.length; i += psn.TROPHY_MAP_PAGE) {
      // A group needs its map and, for a game, two requests more.
      if (!net.room(3)) break;
      const group = due.slice(i, i + psn.TROPHY_MAP_PAGE);
      const mapped = await net.send(psn.trophyMapRequest(token, group.map((g) => g.id)));
      if (mapped.status === 401) throw new SignedOut();
      if (mapped.status !== 200) break;
      const sets = psn.trophyMapFrom(mapped, group.map((g) => g.id));
      for (const g of group) {
        const at = Date.now();
        const set = sets[g.id];
        if (!set) {
          state[g.id] = { at, last: g.last ?? null, none: true };
          read += 1;
          continue;
        }
        if (!net.room(2)) break;
        const list = await net.send(psn.trophyListRequest(token, set));
        const earned = await net.send(psn.trophyEarnedRequest(token, set));
        await pause();
        const achievements = psn.achievementsFrom(list, earned);
        read += 1;
        if (!achievements) {
          state[g.id] = { at, last: g.last ?? null, failed: true };
          continue;
        }
        batch.push({ id: g.id, key: g.key, achievements });
        state[g.id] = { at, last: g.last ?? null, total: achievements.length, unlocked: achievements.filter((a) => a.unlocked).length };
      }
    }
  } catch (e) {
    // What was read is still given to the games; the rest waits.
    if (e instanceof SignedOut) throw e;
    if (!(e instanceof Limited)) await ctx.call("log.warn", { message: `trophies: ${e}` });
  } finally {
    await giveAchievements(ctx, batch, state, label);
    await save(ctx, "trophies", state);
  }
  return Math.max(0, due.length - read);
}

/** One call for all of them; when it is refused, game by game, so one game's fault is its own. */
async function giveAchievements(ctx, batch, state, label) {
  if (batch.length === 0) return;
  try {
    await ctx.call("games.setAchievements", { games: batch.map(({ key, achievements }) => ({ key, achievements })), label });
    return;
  } catch (e) {
    await ctx.call("log.warn", { message: `trophies: ${e}` });
  }
  for (const game of batch) {
    try {
      await ctx.call("games.setAchievements", { key: game.key, achievements: game.achievements, label });
    } catch (e) {
      // Another extension's achievements, or a game removed since: tried again tomorrow.
      state[game.id] = { at: Date.now(), last: state[game.id]?.last ?? null, failed: true };
      await ctx.call("log.info", { message: `trophies of ${game.key}: ${e}` });
    }
  }
}

// ------------------------------------------------------------------- sync

/**
 * A sync within `budgetMs`: the games (unless `trophiesOnly`), then the
 * trophies of a few. Answers `{ games, added, pending, limited, waitMins }`,
 * or `{ signedOut: true }`, or `{ error }`; never throws.
 */
async function sync(ctx, { budgetMs, trophiesOnly = false }) {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  const settings = await readSettings(ctx);
  const t = await texts(ctx);
  const net = await network(ctx, left);
  const out = { games: 0, added: 0, pending: 0, limited: false, waitMins: 0 };
  try {
    if (net.left === 0) throw new Limited();
    let token = await accessToken(ctx, net);
    let library = await load(ctx, "library", null);
    if (!trophiesOnly || !library) {
      let games;
      try {
        games = await readGames(ctx, net, token);
      } catch (e) {
        // A token Sony no longer takes: one more try with a new one.
        if (!(e instanceof SignedOut)) throw e;
        token = await accessToken(ctx, net, { fresh: true });
        games = await readGames(ctx, net, token);
      }
      const listed = await listGames(ctx, games);
      library = listed.library;
      out.added = listed.added;
    }
    out.games = library.games.length;
    if (settings.trophies) out.pending = await readTrophies(ctx, net, token, library, t.undoLabel);
  } catch (e) {
    if (e instanceof SignedOut) {
      // A sign-in that ended at Sony: say so, and stop asking by itself.
      const auth = await load(ctx, "auth", {});
      if (signedIn(auth)) await save(ctx, "auth", { expired: true });
      out.signedOut = true;
    } else if (!(e instanceof Limited)) {
      out.error = psn.clean(String(e?.message ?? e), 200);
      await ctx.call("log.warn", { message: `sync: ${e}` });
    }
  } finally {
    out.limited = net.limited;
    out.waitMins = net.waitMins;
    await net.close();
    await publishStatus(ctx);
  }
  return out;
}

async function publishStatus(ctx) {
  const t = await texts(ctx);
  const auth = await load(ctx, "auth", {});
  const library = await load(ctx, "library", null);
  let value;
  if (auth.signedOut) value = { tone: "muted", text: t.statusOut };
  else if (auth.expired) value = { tone: "warning", text: t.statusExpired };
  else if (!signedIn(auth)) value = { tone: "muted", text: t.statusNone };
  else if (!library) value = { tone: "neutral", text: t.statusNever };
  else {
    const state = await load(ctx, "trophies", {});
    const pending = (await readSettings(ctx)).trophies ? dueTrophies(library, state, Date.now()).length : 0;
    value = { tone: "success", text: t.status(library.games.length, stamp(library.at), pending) };
  }
  await ctx.call("data.set", { key: "status", value });
}

// --------------------------------------------------------------- handlers

export async function onEvent({ name }, ctx) {
  if (name === "startup" || name === "settings.changed") await publishStatus(ctx);
}

// Every few hours while Heronite is open: what was played on the console since.
export async function backgroundTick(_, ctx) {
  const auth = await load(ctx, "auth", {});
  if (!signedIn(auth) || !(await readSettings(ctx)).background) return { ok: true };
  return await sync(ctx, { budgetMs: JOB_MS });
}

// The page's sync: a job has the time a first sync of a large library needs.
export async function syncJob(args, ctx) {
  return await sync(ctx, { budgetMs: JOB_MS, trophiesOnly: args?.trophiesOnly === true });
}

export async function onCommand({ command }, ctx) {
  if (command === "open") {
    await ctx.call("app.navigate", { route: PAGE_ROUTE });
    return { ok: true };
  }
  if (command !== "sync") return { ok: false };
  const t = await texts(ctx);
  const result = await sync(ctx, { budgetMs: COMMAND_MS });
  if (result.signedOut) {
    await ctx.call("ui.notify", { message: t.needSignIn, tone: "warning", action: { label: t.open, command: "open" } });
  } else if (result.error) {
    await ctx.call("ui.notify", { message: t.failed(result.error), tone: "danger" });
  } else if (result.limited && result.games === 0) {
    await ctx.call("ui.notify", { message: t.limited(result.waitMins), tone: "warning" });
  } else {
    await ctx.call("ui.notify", { message: t.synced(result.games, result.added), tone: "success" });
  }
  return { ok: true, ...result };
}

// --------------------------------------------------------------- the page

export async function onSurface({ surface, phase, state, msg }, ctx) {
  if (surface !== "account") return {};
  const t = await texts(ctx);
  let s = phase === "open" || !state ? { busy: null, note: null, rounds: 0, pending: 0 } : { ...state };
  const action = msg?.action ?? "";
  const effects = [];

  if (action === "signin" && !s.busy) {
    s = { ...s, busy: "signin", note: null };
    effects.push({ effect: "authWebSignIn", login_id: psn.LOGIN_ID, on_complete: "signedin" });
  } else if (action === "signedin") {
    if (msg.ok) {
      await save(ctx, "auth", { ...(await load(ctx, "auth", {})), signedOut: false, expired: false, accessExp: 0 });
      s = { ...s, busy: "sync", note: null, rounds: 0, afterSignIn: true };
      effects.push(job(false));
    } else {
      s = { ...s, busy: null, note: { tone: "warning", text: msg.cancelled ? t.cancelled : t.signInFailed(psn.clean(msg.error, 200)) } };
    }
  } else if (action === "sync" && !s.busy) {
    s = { ...s, busy: "sync", note: null, rounds: 0, afterSignIn: false };
    effects.push(job(false));
  } else if (action === "job:sync") {
    s = finished(s, msg, t, effects);
  } else if (action === "signout" && !s.busy) {
    await signOut(ctx);
    s = { ...s, note: { tone: "neutral", text: t.signedOut } };
  } else if (action === "game" && typeof msg.id === "string") {
    const library = await load(ctx, "library", { games: [] });
    const game = library.games.find((g) => g.id === msg.id);
    if (game) effects.push({ effect: "navigate", route: `game:${game.key}` });
  }

  return { surface: await page(ctx, s, t), state: s, effects };
}

const job = (trophiesOnly) => ({ effect: "startJob", job_id: "sync", handler: "syncJob", args: { trophiesOnly } });

/** A sync's job ended: what to say, and whether the trophies go on. */
function finished(s, msg, t, effects) {
  const r = msg.ok ? (msg.result ?? {}) : { error: psn.clean(msg.error, 200) };
  const next = { ...s, busy: null, pending: r.pending ?? 0 };
  if (r.signedOut) {
    next.note = { tone: "warning", text: s.afterSignIn ? t.notConfirmed : t.statusExpired };
  } else if (r.error) {
    next.note = { tone: "danger", text: t.failed(r.error) };
  } else if (r.limited && r.pending > 0) {
    next.note = { tone: "warning", text: t.limited(r.waitMins) };
  } else if (r.pending > 0 && s.rounds < MAX_ROUNDS) {
    // More trophies to read: the next round, while the page is open.
    next.busy = "trophies";
    next.rounds = s.rounds + 1;
    effects.push(job(true));
  }
  return next;
}

async function page(ctx, s, t) {
  const auth = await load(ctx, "auth", {});
  const body = [{ type: "text", text: t.unofficial, tone: "muted", size: "sm" }];
  if (s.note) body.push({ type: "banner", text: s.note.text, tone: s.note.tone });

  if (!signedIn(auth) && s.busy !== "sync") {
    if (auth.expired && !s.note) body.push({ type: "banner", text: t.statusExpired, tone: "warning" });
    if (s.busy === "signin") body.push({ type: "progress", label: t.signingIn, indeterminate: true });
    else body.push({ type: "empty", title: t.signInTitle, detail: t.signInDetail, icon: "log-in", actionLabel: t.signIn, action: "signin" });
    return { kind: "page", title: t.title, body };
  }

  const library = await load(ctx, "library", null);
  const state = await load(ctx, "trophies", {});
  const games = library?.games ?? [];
  const mins = games.reduce((sum, g) => sum + (g.mins || 0), 0);
  const read = Object.values(state).filter((x) => x && x.total > 0);
  const unlocked = read.reduce((sum, x) => sum + x.unlocked, 0);
  const total = read.reduce((sum, x) => sum + x.total, 0);

  body.push({
    type: "row",
    gap: "loose",
    wrap: true,
    children: [
      { type: "stat", label: t.games, value: String(games.length) },
      { type: "stat", label: t.played, value: t.hours(hours(mins)) },
      { type: "stat", label: t.trophies, value: total > 0 ? `${unlocked} / ${total}` : "–" },
      { type: "stat", label: t.lastSync, value: library ? t.ago(Math.max(0, Math.floor((Date.now() - library.at) / 60e3))) : t.never },
    ],
  });
  if (s.busy === "sync") body.push({ type: "progress", label: t.syncing, indeterminate: true });
  if (s.busy === "trophies") body.push({ type: "progress", label: t.readingTrophies(s.pending), indeterminate: true });
  body.push({
    type: "row",
    children: [
      { type: "button", label: t.sync, icon: "sync", variant: "primary", action: "sync", disabled: s.busy !== null },
      { type: "button", label: t.signOut, icon: "log-out", variant: "ghost", action: "signout", confirm: t.signOutConfirm, disabled: s.busy !== null },
    ],
  });

  if (games.length === 0) {
    if (!s.busy) body.push({ type: "empty", title: t.noGames, detail: t.noGamesDetail, icon: "gamepad" });
  } else {
    const top = [...games].sort((a, b) => (b.mins || 0) - (a.mins || 0)).slice(0, 12);
    body.push({
      type: "section",
      title: t.mostPlayed,
      children: [
        {
          type: "list",
          items: top.map((g) => {
            const trophies = state[g.id];
            const item = {
              id: g.id,
              title: g.name,
              subtitle: [psn.platformName(g.platform), t.hours(hours(g.mins || 0)), g.last ? t.lastPlayed(day(g.last)) : null].filter(Boolean).join(" · "),
              icon: "gamepad",
              action: "game",
            };
            if (trophies?.total > 0) item.badge = `${trophies.unlocked} / ${trophies.total}`;
            return item;
          }),
        },
      ],
    });
  }
  return { kind: "page", title: t.title, body };
}
