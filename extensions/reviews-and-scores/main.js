import { request, parse, numeric, sandbox, igdb, forgetToken } from "./lib/sources.js";
import { due, prepare, published } from "./lib/scores.js";
import { widget, scanDialog } from "./lib/view.js";

async function settings(ctx) {
  const opts = await ctx.call("settings.all", {});
  opts.pt = (await ctx.call("app.info", {})).language.startsWith("pt");
  return opts;
}

// A library can have thousands of games. Read the cached summaries in
// batches at startup, without a host call per game or any network traffic.
function bucket(key) {
  let hash = 0;
  for (const c of key) hash = (hash * 31 + c.charCodeAt(0)) & 31;
  return "scores." + hash;
}
const read = async (ctx, key) => await ctx.call("storage.get", { key }) ?? {};
let writes = Promise.resolve();
function save(ctx, s) {
  const key = bucket(s.gameKey);
  const run = writes.then(async () => {
    const games = await read(ctx, key);
    games[s.gameKey] = { links: s.links, entries: s.entries };
    await ctx.call("storage.set", { key, value: games });
  });
  writes = run.catch(() => {});
  return run;
}

async function publish(ctx, s) {
  await ctx.call("data.setMany", { games: { [s.gameKey]: published(s) } });
}

export async function onEvent({ name, payload }, ctx) {
  if (name === "settings.changed") forgetToken();
  const opts = await settings(ctx);
  if (name === "games.changed" && payload?.keys?.length && payload.keys.length <= 12) {
    for (const key of payload.keys) {
      const game = await ctx.call("games.get", { key });
      if (game) await publish(ctx, prepare(game, (await read(ctx, bucket(key)))[key], opts));
    }
    return;
  }

  const cache = {};
  for (const key of await ctx.call("storage.list", { prefix: "scores." })) cache[key] = await read(ctx, key);
  const projection = ["rating", "metadata.criticScore"];
  for (let offset = 0; ; offset += 500) {
    const page = await ctx.call("games.query", { projection, limit: 500, offset });
    const games = {};
    for (const g of page) games[g.key] = published(prepare(g, cache[bucket(g.key)]?.[g.key], opts));
    if (page.length) await ctx.call("data.setMany", { games });
    if (page.length < 500) break;
  }
}

// Schedule one request at a time so a reply never overwrites another
// source's state. Ignore replies to a widget that has since changed game.
let sequence = 0;
function frame(state, effects = []) {
  if (state.batch) return scanDialog(state, effects);
  return { surface: widget(state), state, effects };
}
function next(s) {
  const key = s.pending[0];
  if (!key && s.batch) {
    s.batch.checked++;
    if (s.failed.length || s.warning) s.batch.failed++;
    return scanDialog({ batch: s.batch }, [{ effect: "schedule", delay_ms: 150, action: "continue" }]);
  }
  if (!key) return frame(s);
  const id = "review-" + ++sequence;
  s.waiting = key === "igdb" ? id : "http:" + id;
  return frame(s, [key === "igdb" ? { effect: "schedule", delay_ms: 100, action: id }
    : { effect: "http", request_id: id, method: "GET", ...request(key, s.ids[key], Date.now()) }]);
}

async function open(ctx, gameKey, target, force = false, links, selected) {
  const game = await ctx.call("games.get", { key: gameKey });
  if (!game) return { surface: { kind: "widget", body: [] } };
  const saved = (await read(ctx, bucket(gameKey)))[gameKey] ?? {};
  if (links) saved.links = links;
  const s = prepare(game, saved, await settings(ctx));
  s.target = target;
  s.selected = selected ?? {};
  s.failed = [];
  s.pending = due(s, Date.now(), force);
  if (links) {
    try {
      await save(ctx, s);
    } catch {
      const previous = await open(ctx, gameKey, target);
      previous.state.warning = s.opts.pt ? "Não foi possível salvar o vínculo." : "Could not save the link.";
      return frame(previous.state, previous.effects);
    }
  }
  await publish(ctx, s);
  return next(s);
}

async function receive(ctx, s, msg) {
  const key = s.pending.shift();
  const id = s.ids[key];
  delete s.waiting;
  try {
    const response = key === "igdb" ? await igdb(ctx, s.opts.client, id) : msg;
    const value = parse(key, id, response);
    s.entries[key] = { id, value, at: Date.now() };
    await save(ctx, s).catch(() => {
      s.warning = s.opts.pt ? "Não foi possível salvar as avaliações." : "Could not cache reviews.";
    });
  } catch {
    if (!key.endsWith("Page")) s.failed.push(key);
  }
  await publish(ctx, s);
  return next(s);
}

async function link(ctx, s) {
  const pt = s.opts.pt;
  const title = pt ? "Vincular fonte" : "Link source";
  const fields = {
    steam: pt ? "ID do aplicativo na Steam" : "Steam App ID",
    gog: pt ? "ID do produto no GOG" : "GOG Product ID",
    epic: pt ? "ID do sandbox da Epic" : "Epic Sandbox ID",
    igdb: pt ? "ID do jogo no IGDB" : "IGDB Game ID",
    manual: pt ? "Nota manual da crítica (0–100)" : "Manual critic score (0–100)",
  };
  const items = Object.entries(fields).map(([id, label]) => ({
    id, label, description: s.links[id] || (s.ids[id] ? (pt ? "Automático" : "Automatic") : "—"),
  }));
  const id = await ctx.call("ui.choose", { title, items });
  if (!id) return frame(s);
  const input = await ctx.call("ui.prompt", {
    title, label: fields[id], value: s.links[id] || "",
    message: pt ? "Deixe em branco para remover o vínculo." : "Leave blank to remove the link.",
  });
  if (input == null) return frame(s);
  let value = input.trim();
  if (id === "gog") value = value.replace(/^https:\/\/api\.gog\.com\/products\/(\d+)(?:[/?#].*)?$/, "$1");
  const pattern = id === "manual" ? /^(?:100|[1-9]?\d)$/ : id === "epic" ? sandbox : numeric;
  if (value && !pattern.test(value)) {
    s.warning = pt ? "Valor inválido. O vínculo anterior foi mantido." : "Invalid value. The previous link was kept.";
    return frame(s);
  }
  const links = { ...s.links, [id]: value };
  if (!value) delete links[id];
  return open(ctx, s.gameKey, s.target, false, links);
}

export async function onSurface({ surface, phase, props, state: s, msg }, ctx) {
  if (surface === "scan") {
    if (phase === "open") return scanDialog({ batch: { opts: await settings(ctx), checked: 0, failed: 0, offset: 0, keys: [] } });
    if (msg.action === "stop") return { effects: [{ effect: "close" }] };
    if (msg.action === "continue") return scan(ctx, s.batch);
    if (msg.action === s.waiting) return receive(ctx, s, msg);
    return {};
  }
  if (surface !== "reviews") return {};
  if (phase === "open") return open(ctx, props.gameKey, props.target);
  if (!s?.gameKey || !msg?.action) return {};
  if (msg.action === s.waiting) return receive(ctx, s, msg);
  if (msg.action === "refresh" && !s.pending.length) return open(ctx, s.gameKey, s.target, true, undefined, s.selected);
  if (msg.action === "link" && !s.pending.length) return link(ctx, s);
  if (msg.action === "source" && ["critics", "players"].includes(msg.name)) {
    s.selected = { ...s.selected, [msg.name]: msg.value };
    return frame(s);
  }
  if (msg.action !== "clear" && msg.action !== "rate") return {};
  let n = msg.action === "clear" ? 0 : Number(msg.value);
  if (!Number.isInteger(n) || n < 0 || n > 10 || (n === 0 && msg.action !== "clear")) return {};
  if (s.mine === n * 10) n = 0;
  try {
    // Heronite stores stars, including fractional ones. Zero removes the rating.
    await ctx.call("games.applyBatch", {
      changes: [{ gameKey: s.gameKey, rating: n / 2 }],
      label: s.opts.pt ? "Minha nota" : "My score",
    });
    s.mine = n ? n * 10 : null;
    delete s.warning;
  } catch {
    s.warning = s.opts.pt ? "Não foi possível salvar sua nota." : "Could not save your score.";
  }
  await publish(ctx, s);
  return frame(s);
}

export async function onCommand({ command }, ctx) {
  if (command === "check") await ctx.call("ui.openSurface", { surface: "scan" });
  return { ok: true };
}

// The dialog owns the queue. Closing it stops the scan. Only one game's
// requests are live, and completed lookups survive a cancellation.
async function scan(ctx, batch) {
  batch.started = true;
  while (true) {
    if (!batch.keys.length) {
      if (batch.last) return scanDialog({ batch: { ...batch, done: true } });
      const page = await ctx.call("games.query", { projection: [], limit: 100, offset: batch.offset });
      batch.keys = page.map(g => g.key);
      batch.offset += page.length;
      batch.last = page.length < 100;
      if (!page.length) continue;
    }
    const key = batch.keys.shift();
    const game = await ctx.call("games.get", { key });
    if (!game) continue;
    const s = prepare(game, (await read(ctx, bucket(key)))[key], batch.opts);
    const pending = due(s, Date.now(), false);
    if (pending.length) return next({ ...s, pending, failed: [], batch });
    if (batch.keys.length % 20 === 0) {
      return scanDialog({ batch }, [{ effect: "schedule", delay_ms: 100, action: "continue" }]);
    }
  }
}
