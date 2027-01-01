// node --test extensions/.exophase/test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import * as google from "../google-play-library/main.js";
import * as nintendo from "../nintendo-library/main.js";
import { minutes, profile, playerId } from "../google-play-library/lib/exophase.js";

test("both independently loadable packages ship the same importer", () => {
  const lib = name => new URL("../" + name + "-library/lib/", import.meta.url);
  const google = lib("google-play"), nintendo = lib("nintendo");
  assert.deepEqual(readdirSync(google), readdirSync(nintendo));
  for (const file of readdirSync(google)) {
    assert.deepEqual(readFileSync(new URL(file, google)), readFileSync(new URL(file, nintendo)), file);
  }
});

const game = (master_id, slug = "android", extra = {}) => ({
  master_id, privacy: "game-visible", lastplayed_utc: 1700000000,
  playtimeUnits: { hours: 1, minutes: 23 }, playtime: "2h",
  resource_standard: "https://m.exophase.com/" + (slug === "android" ? "android" : "nintendo") + "/games/m/abc.png?1234",
  meta: { title: "Game " + master_id, environment_slug: slug === "android" ? "android" : "nintendo", platforms: [{ slug }] },
  ...extra,
});
const page = (...games) => ({ success: true, games });
const end = { success: false };

function host({ pages = [], file, opts = {}, language = "en", html = "window.playerProfileId = '42';", failWrite } = {}) {
  const requests = [], writes = [], saved = new Map(), data = new Map(), known = new Set();
  return {
    requests, writes, saved, data,
    async call(op, args) {
      switch (op) {
        case "app.info": return { language };
        case "data.set": data.set(args.key, structuredClone(args.value)); return { epoch: 1 };
        case "settings.all": return opts;
        case "storage.get": return structuredClone(saved.get(args.key));
        case "storage.set": saved.set(args.key, structuredClone(args.value)); return true;
        case "storage.delete": return saved.delete(args.key);
        case "storage.list": return [...saved.keys()].filter(key => key.startsWith(args.prefix));
        case "ui.openSurface": assert.equal(args.surface, "import"); return true;
        case "files.readJson":
          assert.equal(args.handle, "chosen");
          if (!file) throw Error("File unavailable");
          return file;
        case "http.get": {
          requests.push(args.url);
          assert.equal(args.redirect, "manual");
          if (args.url.startsWith("https://www.exophase.com/user/")) return { status: 200, body: html };
          const data = pages[Number(new URL(args.url).searchParams.get("page")) - 1];
          if (!data) throw Error("Unexpected request");
          return data.status ? data : { status: 200, body: JSON.stringify(data) };
        }
        case "store.sync": {
          if (failWrite) throw Error("Write failed");
          writes.push(args.games);
          const before = known.size;
          for (const g of args.games) known.add(g.storeGameId);
          return { added: known.size - before, updated: args.games.length - (known.size - before) };
        }
        default: throw Error(op);
      }
    },
  };
}

// Pass JSON between each handler just as the host does, including the small
// request sent back when a job finishes. Exported handlers use no Node APIs.
const wire = v => JSON.parse(JSON.stringify(v));
const open = (app, ctx) => app.onSurface({ surface: "import", phase: "open" }, ctx);
const send = (app, ctx, frame, msg) => app.onSurface(wire({ surface: "import", phase: "update", state: frame.state, msg }), ctx);
async function run(app, ctx, frame, msg) {
  let next = await send(app, ctx, frame, msg);
  for (let round = 0; next.effects?.[0]?.effect === "startJob"; round++) {
    assert.ok(round < 110);
    const { job_id, handler, args } = next.effects[0];
    assert.ok(Buffer.byteLength(JSON.stringify(args)) <= 64 * 1024);
    const result = await app[handler](wire(args), ctx);
    next = await send(app, ctx, next, { action: "job:" + job_id, ok: true, result });
    assert.ok(Buffer.byteLength(JSON.stringify(next.state)) < 256 * 1024);
  }
  return next;
}

const read = (app, ctx, frame, input) => run(app, ctx, frame, { action: "read", values: { input } });
const file = (app, ctx, frame) => run(app, ctx, frame, { action: "picked", handleId: "chosen" });
const add = (app, ctx, frame) => run(app, ctx, frame, { action: "add" });

function checkImport(ctx, added, updated, player) {
  const { at } = ctx.saved.get("lastImport");
  assert.ok(Number.isSafeInteger(at) && at > 0 && at <= Date.now());
  const expected = new Map([["lastImport", { at, added, updated, skipped: 0 }]]);
  if (player) expected.set("player", player);
  assert.deepEqual(ctx.saved, expected);
}

test("both stores publish guidance, then restore only import time and counts in the current language", async () => {
  for (const [app, platform] of [[google, "android"], [nintendo, "switch"]]) {
    const ctx = host({ pages: [page(game(1, platform)), end] });
    await app.onEvent({ name: "startup" }, ctx);
    const first = ctx.data.get("status");
    assert.equal(first.tone, "muted");
    assert.match(first.text, /public Exophase profile.*JSON/);
    assert.deepEqual(ctx.requests, []);
    const review = await read(app, ctx, await open(app, ctx), "personal-profile");
    assert.deepEqual(ctx.data.get("status"), first);
    await add(app, ctx, review);
    checkImport(ctx, 1, 0, "42");
    const last = ctx.saved.get("lastImport");
    const iso = new Date(last.at).toISOString();
    const date = iso.slice(0, 10), time = iso.slice(11, 16);
    assert.deepEqual(ctx.data.get("status"), { tone: "success",
      text: `Last import · ${date} ${time} UTC · 1 added · 0 updated` });

    const restarted = host({ language: "pt-BR", file: [game(2, platform)], failWrite: true });
    restarted.saved.set("lastImport", wire(last));
    await app.onEvent({ name: "startup" }, restarted);
    const restored = restarted.data.get("status");
    assert.deepEqual(restored, { tone: "success",
      text: `Última importação · ${date.split("-").reverse().join("/")} ${time} UTC · 1 adicionado · 0 atualizados` });
    const retry = await file(app, restarted, await open(app, restarted));
    assert.equal((await add(app, restarted, retry)).state.error, "write");
    assert.deepEqual(restarted.saved.get("lastImport"), last);
    assert.deepEqual(restarted.data.get("status"), restored);
    assert.deepEqual(restarted.requests, []);
  }
});

test("status never publishes arbitrary stored text and includes skipped games when present", async () => {
  const ctx = host({ language: "pt-BR" });
  const last = { at: Date.UTC(2026, 11, 18, 14, 2), added: 0, updated: 1, skipped: 2 };
  ctx.saved.set("lastImport", { ...last, updated: "private name" });
  await google.onEvent({ name: "startup" }, ctx);
  assert.equal(ctx.data.get("status").tone, "muted");
  assert.match(ctx.data.get("status").text, /perfil público do Exophase.*JSON/);
  ctx.saved.set("lastImport", last);
  await google.onEvent({ name: "startup" }, ctx);
  assert.equal(ctx.data.get("status").text, "Última importação · 18/12/2026 14:02 UTC · 0 adicionados · 1 atualizado · 2 ignorados");
});

test("a status failure cannot turn a successful import into an error", async () => {
  for (const failure of ["storage.set", "data.set"]) {
    const ctx = host({ file: [game(1)] });
    const { call } = ctx;
    ctx.call = async (op, args) => {
      if (op === failure && ["lastImport", "status"].includes(args.key)) throw Error("unavailable");
      return call(op, args);
    };
    const review = await file(google, ctx, await open(google, ctx));
    assert.equal((await add(google, ctx, review)).state.result.added, 1);
    assert.equal(ctx.writes.length, 1);
    if (failure === "storage.set") assert.equal(ctx.data.get("status").tone, "success");
    else checkImport(ctx, 1, 0);
  }
});

test("a profile is rebuilt on Exophase, never a request to arbitrary input", () => {
  for (const name of ["zoë 7", "https://exophase.com/user/zo%C3%AB%207/?tab=games#foo", "www.exophase.com/user/zoë 7"]) {
    assert.equal(profile(name).url, "https://www.exophase.com/user/zo%C3%AB%207/");
  }
  for (const name of ["#42", "42", "https://www.exophase.com/game/example-android/achievements/#42",
    "https://www.exophase.com/game/example-nintendo/#42"]) assert.deepEqual(profile(name), { id: "42" });
  for (const name of ["", "0", "1234567890123456789", "..", "https://exophase.com.example/user/42/", "https://exophase.com@evil.org/user/42/",
    "https://exophase.com/user/..", "exophase.com/user/x%2Fy", "exophase.com/user/%zz", "file:///tmp/game",
    "https://exophase.com/game/example/", "https://exophase.com/user/42/other"]) assert.equal(profile(name), null, name);
  assert.equal(playerId("window.playerProfileId=123;"), "123");
  assert.equal(playerId('window.playerProfileId = "42";'), "42");
  assert.equal(playerId('{"playerProfileId": 42}'), "42");
  assert.equal(playerId("window.playerProfileId = '42other'"), undefined);
});

test("play time prefers units and ignores invalid totals", () => {
  assert.equal(minutes({ playtimeUnits: { hours: 0, minutes: 0 }, playtime: "55h" }), 0);
  assert.equal(minutes({ playtimeUnits: { hours: "2", minutes: "6" } }), 126);
  assert.equal(minutes({ playtime: "117h 55m" }), 7075);
  assert.equal(minutes({ playtime: "15m" }), 15);
  assert.equal(minutes({ playtime: "1h" }), 60);
  for (const playtime of ["", "no data", "-7m", "9.5h", "9999999h", null]) assert.equal(minutes({ playtime }), 0);
});

test("Google Play preview filters other stores, handles overlap and writes only after confirmation", async () => {
  const pages = [
    page(game(1), game(2, "switch"), game(3, "android", { hidden: true })),
    page(game(1, "android", { playtimeUnits: { hours: 20 }, lastplayed_utc: 1700100000 }), game(4, "android", { privacy: "game-hidden" })),
    page(game(5, "android", { playtime: "", playtimeUnits: null, lastplayed_utc: 0 })),
    end,
  ];
  const ctx = host({ pages });
  await google.onCommand({ command: "import" }, ctx);
  const f = await read(google, ctx, await open(google, ctx), "example");
  assert.deepEqual(ctx.requests, ["https://www.exophase.com/user/example/", ...[1, 2, 3, 4].map(n =>
    "https://api.exophase.com/public/player/42/games?page=" + n + "&environment=android&sort=1&showHidden=0")]);
  assert.equal(f.state.review.count, 2);
  assert.equal(f.state.review.minutes, 1200);
  assert.equal(ctx.writes.length, 0);
  const result = await add(google, ctx, f);
  assert.deepEqual(result.state.result, { added: 2, updated: 0, skipped: 0 });
  const [one, two] = ctx.writes[0];
  assert.deepEqual(one, { storeGameId: "exophase:1", title: "Game 1", platform: "android", installed: false,
    launch: { kind: "none" }, playtimeMins: 1200, lastPlayed: new Date(1700100000 * 1000).toISOString(),
    coverUrl: "https://m.exophase.com/android/games/m/abc.png?1234" });
  assert.equal(two.playtimeMins, undefined);
  assert.equal(two.lastPlayed, undefined);
  checkImport(ctx, 2, 0, "42");
  const reopened = await open(google, ctx);
  assert.equal(reopened.state.input, "42");
  const again = await read(google, ctx, reopened, "42");
  assert.equal((await add(google, ctx, again)).state.result.updated, 2);
  assert.equal(ctx.writes[0][0].storeGameId, ctx.writes[1][0].storeGameId);
  await send(google, ctx, await open(google, ctx), { action: "forget" });
  checkImport(ctx, 0, 2);
  assert.match(ctx.data.get("status").text, /0 added · 2 updated$/);
});

test("the Switch generations are distinct, and shared listings appear only once", async () => {
  const both = game(3, "switch");
  both.meta.platforms.push({ slug: "switch-2" });
  const list = [game(1, "switch"), game(2, "switch-2"), both, game(4), game(5, "3ds")];
  for (const [system, platforms] of [["both", ["nintendo_switch", "nintendo_switch2", "nintendo_switch"]],
    ["switch", ["nintendo_switch", "nintendo_switch"]], ["switch2", ["nintendo_switch2", "nintendo_switch2"]]]) {
    const ctx = host({ opts: { system }, pages: [page(...list), end] });
    const f = await read(nintendo, ctx, await open(nintendo, ctx), "https://www.exophase.com/game/g-nintendo/#42");
    assert.match(ctx.requests[0], /\/player\/42\/games\?page=1&environment=nintendo&sort=1&showHidden=0$/);
    await add(nintendo, ctx, f);
    assert.deepEqual(ctx.writes[0].map(g => g.platform), platforms);
    assert.equal(ctx.writes[0].at(-1).storeGameId, "exophase:3");
  }
});

test("a saved list never contacts Exophase, even with foreign URLs and malformed or hidden rows", async () => {
  const ctx = host({ language: "pt-BR", file: [
    null, {}, game(0), game("bad"), game(1, "android", { meta: { environment_slug: "steam", title: "Port", platforms: [{ slug: "android" }] } }),
    game(2, "android", { resource_standard: "https://m.exophase.com.evil.org/android/games/m/h.png", lastplayed_utc: 9e12,
      meta: { title: "  A\u202eTitle\nHere ", platforms: [null, { name: "Google Play Games" }] } }),
    game("3", "android", { meta: { title: "x".repeat(250), platforms: [{ name: "Android" }] } }),
  ] });
  const start = await open(google, ctx);
  assert.equal(start.surface.title, "Importar jogos do Google Play");
  const pick = await send(google, ctx, start, { action: "file" });
  assert.deepEqual(pick.effects, [{ effect: "pickFile", pick_id: "games", filters: ["json"], on_result: "picked" }]);
  const f = await file(google, ctx, pick);
  assert.equal(f.state.review.sample[1].title.length, 120);
  assert.equal(f.surface.body.find(n => n.type === "list").items[1].subtitle, "1 h 23 min · 14/11/2023");
  await add(google, ctx, f);
  assert.deepEqual(ctx.requests, []);
  assert.deepEqual(ctx.writes[0].map(g => g.title), ["A Title Here", "x".repeat(200)]);
  assert.equal(ctx.writes[0][0].lastPlayed, undefined);
  assert.equal(ctx.writes[0][0].coverUrl, undefined);
  checkImport(ctx, 2, 0);
  assert.match(ctx.data.get("status").text, /2 adicionados · 0 atualizados$/);
});

test("filters use reported minutes even when play time and dates are disabled", async () => {
  const demo = game(2);
  demo.meta.title = "Game Demo";
  const ctx = host({ file: page(game(1), demo, game(3, "android", { playtimeUnits: { minutes: 5 } })),
    opts: { skipDemos: true, minMinutes: 83, playtime: false, lastPlayed: false } });
  const f = await file(google, ctx, await open(google, ctx));
  assert.equal(f.state.review.filtered, 2);
  await add(google, ctx, f);
  assert.equal(ctx.writes[0].length, 1);
  assert.equal(ctx.writes[0][0].playtimeMins, undefined);
  assert.equal(ctx.writes[0][0].lastPlayed, undefined);
});

test("no partial sync after a failed, malformed, rate-limited or repeated page", async () => {
  for (const [pages, error] of [
    [[end], "response"], [[page(game(1)), { success: false, error: "unavailable" }], "response"],
    [[page(game(1)), { status: 200, body: "<html>" }], "response"], [[page(game(1)), { status: 403 }], "blocked"],
    [[page(game(1)), page({ broken: true })], "response"],
    [[page(game(1)), { status: 429 }], "limited"], [[page(game(1)), { status: 500 }], "network"],
    [[page(game(1)), page(game(1))], "repeat"],
  ]) {
    const ctx = host({ pages });
    const f = await read(google, ctx, await open(google, ctx), "42");
    assert.equal(f.state.error, error);
    if (error === "blocked") {
      assert.equal(f.surface.body.find(n => n.type === "row").children.at(-1).url,
        "https://api.exophase.com/public/player/42/games?page=1&environment=android&sort=1&showHidden=0");
    }
    assert.equal(ctx.writes.length, 0);
    assert.equal(ctx.saved.size, 0);
  }
  const ctx = host({ html: "<title>Just a moment...</title>" });
  const err = await read(nintendo, ctx, await open(nintendo, ctx), "example");
  assert.equal(err.state.error, "profile");
  assert.equal(ctx.requests.length, 1);
});

test("a profile redirect suggests the personal link without following another address", async () => {
  const ctx = host();
  const calls = [];
  const redirected = { call(op, args) {
    if (op !== "http.get") return ctx.call(op, args);
    calls.push(args.url);
    assert.equal(args.redirect, "manual");
    return { status: 301, headers: { location: "https://example.org/" } };
  } };
  const err = await read(google, redirected, await open(google, redirected), "example");
  assert.equal(err.state.error, "profile");
  assert.deepEqual(calls, ["https://www.exophase.com/user/example/"]);
  assert.equal(ctx.writes.length, 0);
});

test("empty results, cancelled picks and stale previews cannot change the store", async () => {
  const ctx = host({ pages: [page(game(1, "switch")), end], file: page(game(9)) });
  const start = await open(google, ctx);
  assert.equal((await send(google, ctx, start, { action: "picked", cancelled: true })).state.error, null);
  assert.equal((await read(google, ctx, start, "42")).state.empty, true);
  const review = await file(google, ctx, start);
  await send(google, ctx, review, { action: "back" });
  assert.equal(ctx.saved.size, 0);
  const after = await add(google, ctx, review);
  assert.equal(after.state.error, "expired");
  assert.equal(ctx.writes.length, 0);
});

test("more than 32 pages stay within each job's budget and sync in a single batch", async () => {
  const pages = Array.from({ length: 35 }, (_, p) => page(...Array.from({ length: 50 }, (_, i) => game(p * 50 + i + 1))));
  const ctx = host({ pages: [...pages, end] });
  const review = await read(google, ctx, await open(google, ctx), "42");
  assert.equal(review.state.review.count, 1750);
  assert.equal(ctx.writes.length, 0);
  assert.equal((await add(google, ctx, review)).state.result.added, 1750);
  assert.equal(ctx.writes.length, 1);
  checkImport(ctx, 1750, 0, "42");
});

test("Enter uses the current search value and rejects truncated links before requesting anything", async () => {
  const ctx = host({ pages: [page(game(1)), end] });
  const start = await open(google, ctx);
  const field = start.surface.body.find(n => n.type === "search");
  const typed = await send(google, ctx, start, { action: field.name, value: "My " });
  assert.equal(typed.state.input, "My ");
  const tooLong = "https://exophase.com/user/name/?" + "x".repeat(300);
  assert.equal((await send(google, ctx, typed, { action: field.onSubmit, value: tooLong })).state.error, "invalid");
  assert.equal(ctx.requests.length, 0);
  const f = await run(google, ctx, typed, { action: field.onSubmit, value: "My Name" });
  assert.equal(ctx.requests[0], "https://www.exophase.com/user/My%20Name/");
  assert.equal(f.state.review.count, 1);
});

test("cancelling during a request discards late results and does not read the next page", async () => {
  const ctx = host();
  let resume;
  const request = new Promise(resolve => { resume = resolve; });
  const seen = [];
  const pending = { call(op, args) {
    if (op !== "http.get") return ctx.call(op, args);
    seen.push(args.url);
    return request;
  } };
  const start = await open(google, pending);
  const busy = await send(google, pending, start, { action: "read", values: { input: "42" } });
  const [effect] = busy.effects;
  const reading = google.readGames(effect.args, pending);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(seen.length, 1);
  const close = await send(google, pending, busy, { action: "cancel" });
  assert.equal(close.effects[0].effect, "close");
  resume({ status: 200, body: JSON.stringify(page(game(1))) });
  assert.equal((await reading).error, "expired");
  assert.equal(seen.length, 1);
  assert.equal(ctx.saved.size, 0);
  assert.equal(ctx.writes.length, 0);
});

test("a failed import leaves no preview and never replaces a previously confirmed player", async () => {
  const ctx = host({ failWrite: true, pages: [page(game(1)), end] });
  ctx.saved.set("player", "76");
  const review = await read(google, ctx, await open(google, ctx), "42");
  assert.equal((await add(google, ctx, review)).state.error, "write");
  assert.deepEqual([...ctx.saved], [["player", "76"]]);
  assert.equal(ctx.writes.length, 0);
});

test("a large file is read once, can be cancelled between batches and still needs confirmation", async () => {
  const games = Array.from({ length: 5000 }, (_, i) => game(i + 1));
  games.push(game(1, "android", { playtimeUnits: { hours: 12 } }));
  const ctx = host({ file: games });
  let reads = 0;
  const counted = { call(op, args) {
    if (op === "files.readJson") reads++;
    return ctx.call(op, args);
  } };
  const start = await open(google, counted);
  const busy = await send(google, counted, start, { action: "picked", handleId: "chosen" });
  const first = await google.readGames(busy.effects[0].args, counted);
  assert.ok(first.next && first.found > 0 && first.found < games.length);
  const progress = await send(google, counted, busy, { action: "job:readGames", ok: true, result: first });
  assert.equal(progress.state.busy, "readGames");
  assert.equal(progress.surface.body[0].label, "Reading games…");
  const failed = await send(google, counted, progress, { action: "job:readGames", ok: false });
  assert.equal(failed.state.error, "file");
  assert.equal(ctx.saved.size, 0);
  await send(google, counted, progress, { action: "cancel" });
  assert.equal((await google.readGames(progress.effects[0].args, counted)).error, "expired");
  assert.equal(reads, 1);
  const review = await file(google, counted, await open(google, counted));
  assert.equal(reads, 2);
  assert.equal(review.state.review.count, 5000);
  assert.equal(ctx.requests.length, 0);
  assert.equal(ctx.writes.length, 0);
  assert.equal((await add(google, counted, review)).state.result.added, 5000);
  assert.equal(ctx.writes.length, 1);
  assert.equal(ctx.writes[0][0].playtimeMins, 720);
  checkImport(ctx, 5000, 0);
});

test("invalid and oversized files cannot stage a partial import", async () => {
  for (const [data, error] of [[null, "file"], [[{}], "file"], [{ games: "not a list" }, "file"],
    [Array.from({ length: 5001 }, (_, i) => game(i + 1)), "limit"]]) {
    const ctx = host({ file: data });
    assert.equal((await file(google, ctx, await open(google, ctx))).state.error, error);
    assert.equal(ctx.requests.length, 0);
    assert.equal(ctx.saved.size, 0);
    assert.equal(ctx.writes.length, 0);
  }
});

test("a quota error clears staged blocks and never syncs", async () => {
  const ctx = host({ file: Array.from({ length: 501 }, (_, i) => game(i + 1)) });
  const full = { call(op, args) {
    if (op === "storage.set" && args.key.endsWith(".500")) throw Error("not enough room");
    return ctx.call(op, args);
  } };
  assert.equal((await file(google, full, await open(google, full))).state.error, "storage");
  assert.equal(ctx.saved.size, 0);
  assert.equal(ctx.writes.length, 0);
});
