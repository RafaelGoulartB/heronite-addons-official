// Runs the extension's handlers in Node against `.dev/http.js` (Sony's
// answers from `fixtures.js`) and a stand-in for Heronite's host calls:
//
//   node .dev/check.mjs
//
// It checks what the extension asks of Sony and what it gives Heronite
// (`store.sync`, `games.setAchievements`), not Heronite itself.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const copy = mkdtempSync(join(tmpdir(), "psn-library-check-"));
execFileSync("bash", [join(here, "copy.sh"), copy], { stdio: "ignore" });
const load = (file) => import(pathToFileURL(join(copy, file)).href);
const main = await load("main.js");
const psn = await load("lib/psn.js");
const http = await load("lib/http.js");
const { TITLES, TROPHY_SETS } = await load("lib/fixtures.js");

/** Heronite's side of `ctx.call`, kept in memory. */
function host({ settings = {}, language = "en" } = {}) {
  const h = { storage: new Map(), secrets: new Map(), data: new Map(), synced: [], achievements: new Map(), notes: [], logs: [], calls: [] };
  h.ctx = {
    async call(op, args = {}) {
      h.calls.push(op);
      switch (op) {
        case "app.info":
          return { language, mode: "desktop", version: "2.3.0" };
        case "storage.get":
          return structuredClone(h.storage.get(args.key) ?? null);
        case "storage.set":
          return h.storage.set(args.key, structuredClone(args.value)), true;
        case "secrets.get":
          return h.secrets.get(args.key) ?? null;
        case "secrets.set":
          return h.secrets.set(args.key, args.value), true;
        case "secrets.delete":
          return h.secrets.delete(args.key), true;
        case "settings.get":
          return settings[args.key] ?? null;
        case "data.set":
          return h.data.set(args.key, args.value), { epoch: 1 };
        case "store.sync": {
          const before = new Set(h.synced.map((g) => g.storeGameId));
          h.synced = args.games;
          return { added: args.games.filter((g) => !before.has(g.storeGameId)).length, updated: 0 };
        }
        case "store.appName":
          return `ext-psn-${args.storeGameId.toLowerCase()}`;
        case "games.setAchievements":
          for (const g of args.games ?? [args]) h.achievements.set(g.key, g.achievements);
          return { games: [] };
        case "ui.notify":
          return h.notes.push(args), true;
        case "app.navigate":
          h.route = args.route;
          return true;
        case "log.info":
        case "log.warn":
        case "log.debug":
          return h.logs.push(`${op}: ${args.message}`), true;
        default:
          throw new Error(`the check has no host call ${op}`);
      }
    },
  };
  return h;
}

const tests = [];
const test = (name, run) => tests.push({ name, run });
const fresh = () => Object.assign(http.state, { signedIn: true, pageSize: 5, log: [] });

test("durations and dates are read as the library takes them", () => {
  assert.equal(psn.minutes("PT228H56M33S"), 228 * 60 + 56);
  assert.equal(psn.minutes("P4DT3H12M9S"), 4 * 1440 + 3 * 60 + 12);
  assert.equal(psn.minutes("PT45S"), 0);
  assert.equal(psn.minutes("soon"), 0);
  assert.equal(psn.pastDate("2021-02-09T02:22:49.36Z"), "2021-02-09T02:22:49.360Z");
  assert.equal(psn.pastDate("2999-01-01T00:00:00Z"), null, "a date in the future is left out");
  assert.equal(psn.pastDate("yesterday"), null);
});

test("a text is cleaned of what Heronite refuses, and cut", () => {
  assert.equal(psn.clean("  Marvel​’s\nSpider-Man 2 ", 200), "Marvel ’s Spider-Man 2");
  assert.equal(Array.from(psn.clean("x".repeat(500), 120)).length, 120);
});

test("the sign-in code is read from the redirect, and its absence means signed out", () => {
  const to = (location) => ({ status: 302, headers: { location } });
  assert.equal(psn.codeFrom(to("com.scee.psxandroid.scecompcall://redirect/?code=v3.AbC%2B1&cid=x")), "v3.AbC+1");
  assert.equal(psn.codeFrom(to("https://my.account.sony.com/sonyacct/signin/?error=login_required")), null);
  assert.equal(psn.codeFrom({ status: 200, headers: {} }), null);
});

test("startup shows how to sign in and the account command opens the existing page without syncing", async () => {
  fresh();
  const h = host();
  await main.onEvent({ name: "startup" }, h.ctx);
  assert.deepEqual(h.data.get("status"), { tone: "muted", text: "Sign in to sync your PlayStation games." });
  await main.onCommand({ command: "open" }, h.ctx);
  assert.equal(h.route, "ext:psn-library/account");
  assert.deepEqual(http.state.log, []);
});

test("the store status shows the last sync and pending trophies without game or account details", async () => {
  const h = host({ language: "pt-BR" });
  h.storage.set("auth", { accessExp: Date.now() + 60000 });
  h.storage.set("library", { at: Date.UTC(2026, 11, 18, 14, 2), games: [{ id: "game-id", name: "Private title" }] });
  await main.onEvent({ name: "startup" }, h.ctx);
  assert.deepEqual(h.data.get("status"), { tone: "success",
    text: "1 jogo sincronizado · 18/12/2026 14:02 UTC · Troféus pendentes em 1 jogo" });
});

test("a sync lists every game with its play time, last play, console and cover", async () => {
  fresh();
  const h = host();
  const result = await main.onCommand({ command: "sync" }, h.ctx);
  assert.equal(result.games, TITLES.length);
  assert.equal(result.added, TITLES.length);
  assert.equal(h.synced.length, TITLES.length);
  const pages = http.state.log.filter((l) => l.endsWith("/gamelist/v2/users/me/titles")).length;
  assert.equal(pages, Math.ceil(TITLES.length / 5), "every page is asked for, each once");
  for (const game of h.synced) {
    const title = TITLES.find((t) => t.titleId === game.storeGameId);
    assert.deepEqual(game.launch, { kind: "none" }, "listed, never started");
    assert.equal(game.installed, false);
    assert.equal(game.platform, title.category === "ps5_native_game" ? "sony_playstation5" : "sony_playstation4");
    assert.match(game.coverUrl, /^https:\/\/image\.api\.playstation\.com\//);
    if (psn.minutes(title.playDuration) > 0) assert.equal(game.playtimeMins, psn.minutes(title.playDuration));
    else assert.equal("playtimeMins" in game, false, "no play time is not written as zero");
    assert.equal(game.lastPlayed ?? null, title.lastPlayedDateTime ? new Date(title.lastPlayedDateTime).toISOString() : null);
  }
  const bloodborne = h.synced.find((g) => g.title.startsWith("Bloodborne"));
  assert.equal(bloodborne.playtimeMins, 4 * 1440 + 3 * 60 + 12);
  assert.equal(h.notes.at(-1).message, `PlayStation: ${TITLES.length} games, ${TITLES.length} new.`);
  assert.ok(h.achievements.size > 0, "a command's sync reads trophies too, in the time it has");
  assert.equal(h.data.get("status").tone, "success");
  // The tokens are in the keyring, not in the storage.
  assert.equal(h.secrets.get("access"), "check-access-token");
  assert.equal(JSON.stringify([...h.storage.values()]).includes("check-"), false);
});

test("a call stays within its requests, and the next ones finish the trophies", async () => {
  fresh();
  // Small pages, so the games and every trophy list are more than one call's requests.
  http.state.pageSize = 2;
  const h = host();
  const first = await main.syncJob({}, h.ctx);
  assert.ok(http.state.log.length <= 30, `a call made ${http.state.log.length} requests`);
  assert.ok(first.pending > 0, "a first call cannot read every game's trophies");
  let rounds = 0;
  let last = first;
  while (last.pending > 0 && rounds < 10) {
    http.state.log = [];
    last = await main.syncJob({ trophiesOnly: true }, h.ctx);
    assert.ok(http.state.log.length <= 30);
    assert.equal(http.state.log.some((l) => l.includes("/gamelist/")), false, "the trophies' rounds do not list the games again");
    rounds += 1;
  }
  assert.equal(last.pending, 0);
  assert.equal(h.achievements.size, Object.keys(TROPHY_SETS).length, "every game with a trophy list has its achievements");

  const key = `sideload_ext-psn-${"CUSA00900_00".toLowerCase()}`;
  const got = h.achievements.get(key);
  const set = TROPHY_SETS.CUSA00900_00;
  assert.equal(got.length, set.trophies.length);
  assert.deepEqual(
    got.map((a) => a.grade),
    set.trophies.map((t) => t.trophyType),
  );
  assert.ok(got.every((a) => a.unlocked && a.unlockedAt), "every trophy of the finished game is unlocked, with its date");
  assert.equal(got[0].name, "Bloodborne");
  assert.equal(got[3].hidden, true);
  assert.ok(got.every((a) => a.rarity >= 0 && a.rarity <= 100));
  const partly = h.achievements.get("sideload_ext-psn-ppsa01284_00");
  assert.ok(partly.some((a) => a.unlocked) && partly.some((a) => !a.unlocked && !("unlockedAt" in a)));

  // Nothing was played since: nothing is asked again.
  http.state.log = [];
  const again = await main.syncJob({ trophiesOnly: true }, h.ctx);
  assert.equal(again.pending, 0);
  assert.equal(http.state.log.some((l) => l.includes("/trophy/")), false);
});

test("a sync without a sign-in asks for one and lists nothing", async () => {
  fresh();
  http.state.signedIn = false;
  const h = host({ language: "pt-BR" });
  const result = await main.onCommand({ command: "sync" }, h.ctx);
  assert.equal(result.signedOut, true);
  assert.equal(h.synced.length, 0);
  assert.deepEqual(http.state.log, ["GET /api/authz/v3/oauth/authorize"]);
  assert.equal(h.notes.at(-1).message, "PlayStation: entre primeiro.");
  assert.deepEqual(h.notes.at(-1).action, { label: "Abrir", command: "open" });
  assert.equal(h.data.get("status").text, "Entre para sincronizar seus jogos do PlayStation.");
});

test("a sign-in that ended at Sony is told, and signing out forgets the tokens", async () => {
  fresh();
  const h = host();
  await main.syncJob({}, h.ctx);
  // The token ran out and the session is gone.
  h.storage.set("auth", { ...h.storage.get("auth"), accessExp: 1, refreshExp: 1 });
  http.state.signedIn = false;
  const result = await main.syncJob({}, h.ctx);
  assert.equal(result.signedOut, true);
  assert.equal(h.data.get("status").tone, "warning");
  assert.equal(h.synced.length, TITLES.length, "the games stay in the library");

  http.state.signedIn = true;
  const page = await main.onSurface({ surface: "account", phase: "update", state: { busy: null, rounds: 0, pending: 0 }, msg: { action: "signout" } }, h.ctx);
  assert.equal(h.secrets.size, 0);
  assert.equal(page.surface.body.some((n) => n.type === "empty" && n.action === "signin"), true);
  // The window's session is still there, but a sync does not use it quietly.
  http.state.log = [];
  assert.equal((await main.syncJob({}, h.ctx)).signedOut, true);
  assert.deepEqual(http.state.log, []);
});

test("the page signs in, syncs, goes on with the trophies and lists the most played", async () => {
  fresh();
  http.state.pageSize = 2;
  const h = host();
  const step = (state, msg, phase = "update") => main.onSurface({ surface: "account", phase, state, msg }, h.ctx);
  let frame = await step(null, null, "open");
  assert.equal(frame.surface.kind, "page");
  assert.ok(frame.surface.body.some((n) => n.type === "empty" && n.action === "signin"));

  frame = await step(frame.state, { action: "signin" });
  assert.deepEqual(frame.effects, [{ effect: "authWebSignIn", login_id: "psn", on_complete: "signedin" }]);
  frame = await step(frame.state, { action: "signedin", loginId: "psn", ok: true, cookies: 4 });
  assert.deepEqual(frame.effects, [{ effect: "startJob", job_id: "sync", handler: "syncJob", args: { trophiesOnly: false } }]);

  let rounds = 0;
  while (frame.effects.length > 0 && rounds < 10) {
    const args = frame.effects[0].args;
    const result = await main.syncJob(args, h.ctx);
    frame = await step(frame.state, { action: "job:sync", jobId: "sync", ok: true, result });
    rounds += 1;
  }
  assert.ok(rounds > 1, "the page asked for more rounds of trophies");
  assert.equal(frame.state.busy, null);
  const stats = frame.surface.body.find((n) => n.type === "row").children;
  assert.equal(stats[0].value, String(TITLES.length));
  assert.match(stats[2].value, /^\d+ \/ \d+$/);
  const list = frame.surface.body.find((n) => n.type === "section").children[0];
  assert.equal(list.items[0].title, "Bloodborne™", "the most played comes first");
  assert.equal(list.items[0].subtitle.startsWith("PS4 · 99 h"), true);

  frame = await step(frame.state, { action: "game", id: list.items[0].id });
  assert.deepEqual(frame.effects, [{ effect: "navigate", route: "game:sideload_ext-psn-cusa00900_00" }]);

  // A window closed without signing in says so, and changes nothing.
  frame = await step({ busy: "signin", rounds: 0, pending: 0 }, { action: "signedin", ok: false, cancelled: true });
  assert.equal(frame.surface.body.find((n) => n.type === "banner").text, "The sign-in window was closed.");
});

test("every frame of the page keeps to what a surface may hold", async () => {
  fresh();
  const h = host({ language: "pt-BR" });
  await main.syncJob({}, h.ctx);
  const frame = await main.onSurface({ surface: "account", phase: "open" }, h.ctx);
  const refused = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
  const walk = (node) => {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === "string") assert.equal(refused.test(v), false, `${k}: ${JSON.stringify(v)}`);
      else if (Array.isArray(v)) v.forEach((x) => typeof x === "object" && x && walk(x));
    }
    if (node.type === "stat") assert.ok(node.value.length <= 64);
    if (node.type === "list") for (const item of node.items) assert.ok(item.title.length <= 120 && item.subtitle.length <= 300 && (item.badge ?? "").length <= 40);
  };
  frame.surface.body.forEach(walk);
});

let failed = 0;
for (const { name, run } of tests) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${String(e?.message ?? e).split("\n").join("\n      ")}`);
  }
}
rmSync(copy, { recursive: true, force: true });
console.log(failed === 0 ? `\n${tests.length} checks passed` : `\n${failed} of ${tests.length} checks failed`);
process.exit(failed === 0 ? 0 : 1);
