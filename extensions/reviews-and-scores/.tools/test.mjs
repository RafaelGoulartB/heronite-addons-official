import assert from "node:assert/strict";
import test from "node:test";
import { onSurface, onEvent } from "../main.js";
import { band, due, prepare, published } from "../lib/scores.js";
import { DAY, parse, request, sources, igdb, forgetToken } from "../lib/sources.js";

const game = { key: "steam_620", steamAppId: "620", store: "steam", rating: 4.35, metadata: { criticScore: 85 } };
const opts = { steam: true, metacritic: true, library: true, badges: true, gog: true, epic: true };
const reply = data => ({ status: 200, body: JSON.stringify(data) });
const summary = (p, n) => reply({ response: { query_summary: { total_positive: p, total_negative: n, review_score_desc: "Very Positive" } } });

function host() {
  const storage = {}, data = {}, changes = [];
  return {
    storage, data, changes,
    async call(op, args) {
      switch (op) {
        case "games.get": return game;
        case "games.query": return args.offset ? [] : [game];
        case "games.applyBatch": changes.push(...args.changes); return true;
        case "settings.all": return { ...opts };
        case "app.info": return { language: "pt-BR" };
        case "storage.list": return Object.keys(storage);
        case "storage.get": return structuredClone(storage[args.key]);
        case "storage.set": storage[args.key] = structuredClone(args.value); return true;
        case "data.setMany": Object.assign(data, args.games); return true;
        default: throw Error(op);
      }
    },
  };
}
const open = ctx => onSurface({ surface: "reviews", phase: "open", props: { gameKey: game.key, target: "drawer" } }, ctx);
const send = (ctx, frame, msg, surface = "reviews") => onSurface({ surface, phase: "update", state: structuredClone(frame.state), msg }, ctx);
async function complete(ctx, f, surface) {
  for (let i = 0; i < 3; i++) {
    const key = f.state.pending[0];
    const res = key === "metacritic" ? reply({ 620: { success: true, data: { metacritic: { score: 95 } } } }) :
      key === "steam" ? summary(91, 9) : summary(7, 3);
    f = await send(ctx, f, { action: f.state.waiting, ...res }, surface);
  }
  return f;
}

test("all time and recent have independent review windows, counts and percentages", () => {
  const query = key => JSON.parse(new URL(request(key, "620", 50 * DAY).url).searchParams.get("input_json"));
  assert.equal(query("steam").day_range, 0);
  assert.equal(query("recent").date_range_end - query("recent").date_range_start, 2592000);
  assert.equal(parse("recent", "620", summary(3, 1)).score, 75);
  assert.equal(parse("steam", "620", summary(0, 4)).score, 0);
  assert.equal(parse("steam", "620", summary(0, 0)), null);
  assert.throws(() => parse("steam", "620", reply({})));
});

test("only provider links, never a URL supplied by another host", () => {
  const metadata = url => reply({ 620: { success: true, data: { metacritic: { score: 95, url } } } });
  assert.equal(parse("metacritic", "620", metadata("https://metacritic.com.invalid/game/x")).url, null);
  assert.equal(parse("metacritic", "620", metadata("https://www.metacritic.com/game/x?tag=a")).url, "https://www.metacritic.com/game/x");
  assert.equal(parse("gogPage", "1", reply({ slug: "../x" })), null);
  assert.throws(() => parse("epic", "1", reply({ errors: [{}] })));
});

test("linked products take precedence, with the native store first for sorting", () => {
  const g = { ...game, store: "gog", appName: "12" };
  const links = { gog: "42", epic: "sandbox", manual: "0" };
  assert.equal(sources(g, links, opts).gog, "42");
  assert.equal(sources(g, {}, opts).gog, "12");
  for (const n of [4.5, 45, 450]) assert.equal(parse("gog", "42", reply({ overallAvgRating: n })).score, 90);
  assert.equal(parse("epic", "sandbox", reply({ data: { RatingsPolls: { getProductResult: { averageRating: 4 } } } })).score, 80);
  const entries = { gog: { id: "42", value: { score: 90 }, at: 0 }, steam: { id: "620", value: { score: 70 }, at: 0 } };
  const state = prepare(g, { links, entries }, opts);
  assert.equal(published(state).players, 90);
  assert.equal(published(state).critics, 0);
  assert.equal(published(prepare(g, { entries }, opts)).players, 70);
  assert.equal(published(prepare(g, { entries }, { steam: false })).players, null);
  assert.ok(due(state, DAY).includes("gog"));
  assert.ok(!due(state, DAY).includes("steam"));
  assert.ok(due(state, DAY * 30).includes("steam"));
});

test("score bands include zero, half points and unrated games", () => {
  assert.deepEqual([null, 0, 20, 50, 75, 89.5].map(n => band(n, false)),
    ["Unrated", "Overwhelming dislike", "Generally unfavorable", "Mixed or average", "Generally favorable", "Universal acclaim"]);
});

test("IGDB uses separate client credentials and keeps the secret out of URLs", async () => {
  forgetToken();
  const calls = [];
  const ctx = { async call(op, args) {
    if (op === "settings.getSecret") return "private";
    calls.push(args);
    return calls.length === 1 ? reply({ access_token: "token", expires_in: 3600 }) : reply([{ aggregated_rating: 81, rating: 88 }]);
  } };
  const result = parse("igdb", "steam-620", await igdb(ctx, "client", "steam-620"));
  assert.equal(result.critics, 81);
  assert.equal(result.players, 88);
  assert.ok(!calls[0].url.includes("private"));
  assert.equal(calls[1].headers.Authorization, "Bearer token");
  assert.match(calls[1].body, /external_games.uid = "620"/);
  forgetToken();
});

test("stale responses are ignored, cached scores survive a partial failure and restart", async () => {
  const ctx = host();
  const first = await open(ctx);
  assert.deepEqual(await send(ctx, first, { action: "http:other" }), {});
  const filled = await complete(ctx, first);
  assert.equal(filled.effects.length, 0);
  assert.equal(ctx.data[game.key].players, 91);
  assert.equal(ctx.data[game.key].critics, 95);
  assert.equal((await open(ctx)).effects.length, 0);
  const refresh = await send(ctx, filled, { action: "refresh" });
  const failed = await send(ctx, refresh, { action: refresh.state.waiting, status: 503 });
  assert.deepEqual(failed.state.failed, ["metacritic"]);
  assert.equal(ctx.data[game.key].critics, 95);
  delete ctx.data[game.key];
  await onEvent({ name: "startup" }, ctx);
  assert.equal(ctx.data[game.key].players, 91);
});

test("preserve fractional ratings until the user picks a score or clears it", async () => {
  const ctx = host();
  const f = await open(ctx);
  assert.equal(f.state.mine, 87);
  assert.equal(ctx.changes.length, 0);
  const rated = await send(ctx, f, { action: "rate", value: "9" });
  assert.equal(ctx.data[game.key].badge, "9/10");
  await send(ctx, rated, { action: "clear" });
  assert.deepEqual(ctx.changes.map(c => c.rating), [4.5, 0]);
  assert.equal(ctx.data[game.key].mine, null);
});

test("library scan waits for confirmation, skips fresh games and can stop", async () => {
  const ctx = host();
  const start = await onSurface({ surface: "scan", phase: "open" }, ctx);
  assert.deepEqual(start.effects, []);
  const scan = f => send(ctx, f, { action: "continue" }, "scan");
  const loading = await scan(start);
  assert.equal((await send(ctx, loading, { action: "stop" }, "scan")).effects[0].effect, "close");
  const end = await scan(await complete(ctx, loading, "scan"));
  assert.equal(end.state.batch.checked, 1);
  assert.ok(end.state.batch.done);
  const cached = await scan(await scan(start));
  assert.equal(cached.state.batch.checked, 0);
  assert.ok(cached.state.batch.done);
});

test("delisted games have no public score and malformed replies still fail", () => {
  assert.equal(parse("steam", "12750", reply({ response: {} })), null);
  assert.equal(parse("metacritic", "12750", reply({ 12750: { success: false } })), null);
  assert.throws(() => parse("metacritic", "12750", reply({})));
  assert.throws(() => parse("recent", "12750", { status: 500, body: "{}" }));
});

test("source tabs keep Steam periods together and switch only their own group", async () => {
  const ctx = host();
  const start = await complete(ctx, await open(ctx));
  const nodes = frame => frame.surface.body.flatMap(function walk(node) {
    return [node, ...(node.children ?? []).flatMap(walk)];
  });
  const groups = frame => nodes(frame).filter(n => n.variant === "compact");
  const badges = frame => nodes(frame).filter(n => n.type === "badge").map(n => n.text);
  assert.deepEqual(groups(start).map(n => n.options.map(o => o.value)), [["metacritic", "library"], ["steam"]]);
  assert.deepEqual(badges(start), ["95", "91%", "70%", "8,7"]);
  const selected = await send(ctx, start, { action: "source", name: "critics", value: "library" });
  assert.deepEqual(badges(selected), ["85", "91%", "70%", "8,7"]);
  assert.equal(groups(selected)[0].value, "library");
  assert.equal(ctx.data[game.key].critics, 95);
  assert.deepEqual(ctx.changes, []);
  const stale = await send(ctx, start, { action: "source", name: "players", value: "missing" });
  assert.equal(groups(stale)[1].value, "steam");
});

test("the ten-step scale has four red, three amber and three green segments and supports toggling", async () => {
  const ctx = host();
  const frame = await open(ctx);
  const scale = frame.surface.body.find(n => n.variant === "scale");
  assert.deepEqual(scale.options.map(o => o.tone), [
    "danger", "danger", "danger", "danger", "warning", "warning", "warning", "success", "success", "success",
  ]);
  const rate = { action: scale.onChange, name: scale.name, value: "7" };
  const seven = await send(ctx, frame, rate);
  assert.equal(seven.state.mine, 70);
  assert.equal((await send(ctx, seven, rate)).state.mine, null);
  assert.deepEqual(ctx.changes.map(c => c.rating), [3.5, 0]);
});
