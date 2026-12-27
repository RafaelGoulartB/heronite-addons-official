import { clean, collect, gameId, gamesUrl, playerId, profile, rows } from "./exophase.js";

// Only a finished preview can reach store.sync. The host may stop an idle
// process while the user reviews it, and a large list won't fit in HUI state.
// Stage only the filtered entries in blocks below storage's 1 MiB per key.
const blockSize = 500;
const previewKey = (token, i) => "preview." + token + "." + i;

export async function discard(ctx, token) {
  const prefix = token ? "preview." + token + "." : "preview.";
  for (const key of await ctx.call("storage.list", { prefix })) await ctx.call("storage.delete", { key });
}

async function request(ctx, url, html = false) {
  const headers = { Accept: html ? "text/html" : "application/json" };
  let r;
  try { r = await ctx.call("http.get", { url, headers, timeoutMs: 12000, redirect: "manual" }); }
  catch { throw Error("network"); }
  if (r.status === 429 || /banned you temporarily/i.test(r.body)) throw Error("limited");
  if (r.status === 403 || /<title>Just a moment|__cf_chl/i.test(r.body)) throw Error(html ? "profile" : "blocked");
  if (html && (r.status === 404 || (r.status >= 300 && r.status < 400))) throw Error("profile");
  if (r.status !== 200) throw Error("network");
  if (html) return r.body;
  try { return JSON.parse(r.body); } catch { throw Error("response"); }
}

async function resolve(ctx, input) {
  const source = profile(input);
  if (!source) throw Error("invalid");
  if (source.id) return source.id;
  const id = playerId(await request(ctx, source.url, true));
  if (!id) throw Error("profile");
  return id;
}

async function preview(ctx, scan) {
  const games = [...scan.games.values()];
  for (let i = 0; i < games.length; i += blockSize) {
    const key = previewKey(scan.token, i);
    try { await ctx.call("storage.set", { key, value: games.slice(i, i + blockSize) }); }
    catch { throw Error("storage"); }
  }
  return {
    token: scan.token, player: scan.player, count: games.length, filtered: scan.filtered,
    minutes: games.reduce((sum, game) => sum + (game.playtimeMins || 0), 0),
    sample: games.slice(0, 5).map(g => ({
      title: clean(g.title, 120), platform: g.platform, minutes: g.playtimeMins, last: g.lastPlayed?.slice(0, 10),
    })),
  };
}

export function scanner(store) {
  let active;
  // Two pages (and at most one profile) per job fit even if each reply
  // reaches Heronite's 2 MiB limit. Only an open dialog asks for more.
  async function readGames({ input, handle, token, next }, ctx) {
    if (!next) {
      active = { token, games: new Map(), filtered: 0, pages: new Set(), page: 1 };
    }
    const scan = active;
    if (!scan || token !== scan.token || (next && next !== scan.page)) return { error: "expired" };
    try {
      if (!next && handle) {
        let data;
        try { data = await ctx.call("files.readJson", { handle }); } catch { throw Error("file"); }
        scan.file = rows(data);
      }
      if (!next) scan.opts = await ctx.call("settings.all", {});
      if (scan !== active) return { error: "expired" };
      if (scan.file) {
        // Processing an entire 4 MiB file can exceed a job's 500 ms turn.
        // Keep the parsed list here and let the dialog ask for each batch.
        const offset = (scan.page - 1) * blockSize;
        const batch = scan.file.slice(offset, offset + blockSize);
        scan.recognized ||= batch.some(gameId);
        scan.filtered += collect(scan.games, batch, store, scan.opts);
        if (offset + blockSize < scan.file.length) return { next: ++scan.page, found: scan.games.size };
        if (scan.file.length && !scan.recognized) throw Error("file");
        scan.file = null;
      } else {
        if (!next) scan.player = await resolve(ctx, input);
        for (let i = 0; i < 2; i++) {
          if (scan !== active) return { error: "expired" };
          const url = gamesUrl(scan.player, store.environment, scan.page);
          const page = rows(await request(ctx, url), scan.page);
          if (scan !== active) return { error: "expired" };
          if (!page.length) break;
          const ids = page.map(gameId).filter(Boolean);
          if (!ids.length) throw Error("response");
          const key = ids.join(",");
          if (scan.pages.has(key)) throw Error("repeat");
          scan.pages.add(key);
          scan.filtered += collect(scan.games, page, store, scan.opts);
          scan.page++;
          if (scan.page > 201) throw Error("limit");
          if (i === 1) return { next: scan.page, found: scan.games.size };
        }
      }
      if (scan !== active) return { error: "expired" };
      const result = await preview(ctx, scan);
      if (active === scan) active = null;
      return result;
    } catch (e) {
      if (active === scan) active = null;
      await discard(ctx, token).catch(() => {});
      return { error: e?.message || "network", player: scan.player };
    }
  }

  async function addGames({ token, count, player }, ctx) {
    const games = [];
    for (let i = 0; i < count; i += blockSize) {
      const block = await ctx.call("storage.get", { key: previewKey(token, i) });
      if (!Array.isArray(block)) return { error: "expired" };
      games.push(...block);
    }
    if (!count || games.length !== count) return { error: "expired" };
    let report;
    try { report = await ctx.call("store.sync", { games }); }
    catch {
      await discard(ctx, token).catch(() => {});
      return { error: "write" };
    }
    // Once the sync succeeds, cleanup must not turn it into a failed import.
    await discard(ctx, token).catch(() => {});
    if (player) await ctx.call("storage.set", { key: "player", value: player }).catch(() => {});
    return { added: report.added, updated: report.updated, skipped: count - report.added - report.updated };
  }

  return { readGames, addGames, cancel() { active = null; } };
}
