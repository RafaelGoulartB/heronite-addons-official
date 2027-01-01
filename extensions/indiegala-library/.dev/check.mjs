// node .dev/check.mjs /path/to/heronite-ext-host
// Run the shipped modules in Heronite's actual JS engine, including its HTML
// parser. All calls to the app and website are answered here, in memory.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";

const binary = process.argv[2] || process.env.HERONITE_EXT_HOST || "heronite-ext-host";
const child = spawn(binary, [], { stdio: ["pipe", "pipe", "inherit"] });
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
const send = data => child.stdin.write(JSON.stringify(data) + "\n");
const receive = async () => JSON.parse((await lines.next()).value);
const files = {};
for (const file of ["main.js", "lib/indiegala.js", "lib/sync.js"]) {
  files[file] = readFileSync(new URL("../" + file, import.meta.url), "utf8");
}

const prefix = "profile-private-page-library-";
const site = "https://www.indiegala.com";
const csrf = "privateCsrf";
const serial = "A1234-B2345-C3456";
const userInfo = "/login_new/user_info";
const tab = (kind, n) => "/library/" + kind + "/" + n + "/";
const detail = kind => "/library/get-" + kind + "-contents";
const ok = data => ({ status: 200, headers: {}, body: typeof data === "string" ? data : JSON.stringify(data) });
const library = rows => ok({
  user_found: "true", email: "private@example.org", cookies: ["privateCookie"],
  showcase_content: { content: { user_collection: rows } },
});
const title = (id, name) => ({ prod_id_key_name: id, prod_name: name, prod_dev_namespace: "test", prod_dev_image: "art.jpg" });
function page(kind, ids = []) {
  const rows = ids.map(id => {
    const args = kind === "store" ? "'" + id + "'" : "'ignored', '" + id + "'";
    return '<li><a onclick="expand(this, event, ' + args + ')">Order</a></li>';
  });
  return ok('<input value="' + csrf + '" name="csrfmiddlewaretoken" type="hidden">' +
    '<div class="' + prefix + 'tab-elsewhere"><div class="' + prefix + 'no-results"></div></div>' +
    '<div class="active ' + prefix + 'tab-' + kind + '">' +
    (ids.length ? '<ul class="' + prefix + 'list">' + rows.join("") + "</ul>" :
      '<div class="' + prefix + 'no-results"></div>') + "</div>");
}
const item = html => '<li class="' + prefix + 'subitem">' + html + "</li>";
const row = name => item('<div class="' + prefix + 'title-row-full"><strong>' + name + '</strong></div>' +
  '<a href="https://example.org/privateDownload">Download</a><img data-src="https://example.org/privateCover">');
const bundle = (name, kind) => item('<pre class="display-none">bundle_item: {\'name\': \'' + name +
  "', 'type': '" + kind + "', 'serial': '" + serial + "', 'serial_ref': 'privateRef'}</pre>");
const steam = item('<input class="' + prefix + 'key-serial" value="' + serial + '"><div class="' + prefix + 'title-row">Excluded</div>');
const details = html => ok({ status: "ok", html: "<ul>" + html + "</ul>" });

let account, status, frame, notify, route;
let language = "en";
let failWrite = false;
const batches = [];
const pending = [];
const request = (path, reply, id = null) => pending.push({ path, reply, id });
function checkPrivate(value) {
  assert.doesNotMatch(JSON.stringify(value), /private|A1234-B2345-C3456|cart_id|csrfmiddlewaretoken|cookies|orderId/i);
}
function call(op, args) {
  if (op === "http.request") {
    const expected = pending.shift();
    assert.ok(expected, "Unexpected request to " + args.url);
    assert.equal(args.sessionId, "indiegala");
    assert.equal(args.redirect, "manual");
    assert.equal(args.url, site + expected.path);
    if (expected.path === userInfo) assert.equal(args.headers?.["User-Agent"], "galaClient");
    assert.ok(args.timeoutMs <= 12000 && args.timeoutMs > 0);
    assert.doesNotMatch(JSON.stringify(args), /cookie|authorization|A1234-B2345-C3456|privateDownload|privateRef/i);
    if (expected.id) {
      assert.equal(args.method, "POST");
      const store = expected.path === detail("store");
      assert.deepEqual(JSON.parse(args.body), store ? { cart_id: expected.id } : { version: expected.id });
      assert.equal(args.headers["X-CSRFToken"], csrf);
      assert.equal(args.headers.Origin, site);
      assert.ok(args.headers.Referer.startsWith(site + "/library/"));
    } else {
      assert.equal(args.method, "GET");
      assert.equal(args.body, undefined);
    }
    return expected.reply;
  }
  checkPrivate(args);
  switch (op) {
    case "app.info": return { language };
    case "app.navigate": route = args.route; return true;
    case "ui.notify": notify = args; return true;
    case "storage.get": assert.equal(args.key, "account"); return account ?? null;
    case "storage.set": assert.equal(args.key, "account"); account = args.value; return true;
    case "data.set":
      assert.equal(args.key, "status");
      status = args.value;
      assert.ok(status.text.length <= 200);
      return true;
    case "store.sync":
      if (failWrite) return new Error("privateWrite");
      assert.ok(args.games.length > 0 && args.games.length <= 5000);
      for (const game of args.games) {
        assert.equal(game.installed, false);
        assert.deepEqual(game.launch, { kind: "none" });
        assert.deepEqual(Object.keys(game).filter(k => !["storeGameId", "title", "installed", "launch", "platform", "coverUrl"].includes(k)), []);
      }
      batches.push(args.games);
      return { added: args.games.length };
    default: assert.fail("Unexpected host operation " + op);
  }
}

let seq = 0;
async function invoke(handler, args = {}) {
  const reqId = ++seq;
  let requests = 0;
  send({ type: "invoke", reqId, handler, args, turnBudgetMs: handler === "onSurface" ? 50 : 500 });
  for (;;) {
    const m = await receive();
    if (m.type === "heartbeat") continue;
    assert.equal(m.reqId, reqId, JSON.stringify(m));
    if (m.type === "invokeResult") {
      assert.ok("Ok" in m.result, JSON.stringify(m.result));
      checkPrivate(m.result.Ok);
      return m.result.Ok;
    }
    assert.equal(m.type, "call");
    if (m.op === "http.request") assert.ok(++requests <= 8);
    const answer = call(m.op, m.args);
    send({ type: "callReply", callId: m.callId, result: answer instanceof Error ? { Err: answer.message } : { Ok: answer } });
  }
}
const sync = () => invoke("onCommand", { command: "sync" });
async function action(action, extra = {}) {
  frame = await invoke("onSurface", { surface: "account", phase: action ? "message" : "open",
    state: frame?.state, msg: { action, ...extra } });
  return frame.effects[0];
}
const finish = result => action("job:sync", { ok: true, result });
async function login() {
  assert.deepEqual(await action("signin"), { effect: "authWebSignIn", login_id: "indiegala", on_complete: "signedin" });
  assert.equal((await action("signedin", { ok: true, loginId: "indiegala", cookies: 2 })).handler, "syncJob");
}
const noOrders = () => {
  request(tab("store", 1), page("store"));
  request(tab("bundle", 1), page("bundle"));
};

try {
  send({ type: "activate", files, entry: "main.js", memoryLimit: 64 << 20, grantedModules: [] });
  const ready = await receive();
  assert.equal(ready.type, "ready", JSON.stringify(ready));
  await invoke("onEvent", { name: "startup" });
  assert.match(status.text, /Sign in/);
  await invoke("onCommand", { command: "open" });
  assert.equal(route, "ext:indiegala-library/account");
  assert.equal((await sync()).reason, "out");
  assert.equal(notify.action.command, "open");
  await action();
  await action("signin");
  await action("signedin", { ok: false, cancelled: true, error: "privateFailure" });
  assert.match(JSON.stringify(frame.surface), /cancelled/);
  assert.equal(account, undefined);
  await login();

  // First sync from the sign-in effect. A second Store page overlaps the
  // first. The eight-request limit falls in the middle of a Bundle page.
  request(userInfo, library([title("game1", "One &amp; Only"), title("game1", "Duplicate"),
    { ...title("game2", "Two"), prod_dev_image: "privateCover.png?privateQuery" }]));
  request(tab("store", 1), page("store", ["privateOrder1"]));
  request(detail("store"), details(steam + row("Three") + row("Two")), "privateOrder1");
  request(tab("store", 2), page("store", ["privateOrder1", "privateOrder2"]));
  request(detail("store"), details(row("Four &#38; More")), "privateOrder2");
  request(tab("store", 3), page("store"));
  request(tab("bundle", 1), page("bundle", ["privateBundle1", "privateBundle2"]));
  request(detail("bundle"), details(bundle("Player\\'s Choice", "INDIEGALA") + bundle("Excluded", "STEAM")), "privateBundle1");
  const first = await invoke("syncJob");
  assert.equal(first.reason, "more");
  assert.equal((await finish(first)).handler, "syncJob");
  request(tab("bundle", 1), page("bundle", ["privateBundle1", "privateBundle2"]));
  request(detail("bundle"), details(row("THREE") + row("Six")), "privateBundle2");
  request(tab("bundle", 2), page("bundle"));
  const last = await invoke("syncJob");
  assert.equal(await finish(last), undefined);
  assert.equal(last.reason, "done");
  assert.deepEqual(last.counts, { showcase: 2, store: 2, bundle: 2 });
  assert.deepEqual(batches.flat().map(g => g.title), ["One & Only", "Two", "Three", "Four & More", "Player's Choice", "Six"]);
  assert.equal(batches[0][0].coverUrl, "https://www.indiegalacdn.com/imgs/devs/test/products/game1/prodmain/art.jpg");
  assert.equal(batches[0][1].coverUrl, undefined);
  assert.equal(status.tone, "success");
  assert.match(status.text, /6 games/);
  assert.doesNotMatch(JSON.stringify(account), /game1|One & Only|purchase:/);

  language = "pt-BR";
  await invoke("onEvent", { name: "settings.changed" });
  assert.match(status.text, /6 jogos/);
  await action();
  assert.match(JSON.stringify(frame.surface), /Desconectar/);

  // Never assign purchase IDs while Showcase is missing or incomplete.
  request(userInfo, { status: 403, body: "" });
  assert.equal((await sync()).reason, "failed");
  assert.equal(account.connected, true);
  request(userInfo, library([title("game1", "Renamed"), null]));
  assert.equal((await sync()).reason, "partial");
  assert.deepEqual(batches.at(-1).map(g => g.title), ["Renamed"]);
  assert.match(status.text, /incompleta.*Showcase, Loja, Pacotes/);

  // Retrying after a failure still gives an overlapping purchase its
  // Showcase ID. A repeated key-only page and a failed order are reported.
  request(userInfo, library([title("game1", "Renamed")]));
  request(tab("store", 1), page("store", ["privateOrder3"]));
  request(detail("store"), details(steam), "privateOrder3");
  request(tab("store", 2), page("store", ["privateOrder3"]));
  request(tab("bundle", 1), page("bundle", ["privateBundle3", "privateBundle4"]));
  request(detail("bundle"), new Error("privateError"), "privateBundle3");
  request(detail("bundle"), details(row("Renamed") + row("Good")), "privateBundle4");
  request(tab("bundle", 2), page("bundle"));
  assert.equal((await sync()).reason, "partial");
  assert.equal(batches.at(-1)[0].storeGameId, batches[0][0].storeGameId);
  assert.deepEqual(batches.at(-1).map(g => g.title), ["Renamed", "Good"]);
  assert.match(status.text, /incompleta.*Loja, Pacotes/);
  assert.equal(notify.tone, "warning");

  // A malformed page or an unrecognized HTML response is never "empty".
  request(userInfo, ok("privateError"));
  assert.equal((await sync()).reason, "failed");
  request(userInfo, library([]));
  request(tab("store", 1), ok(page("store", ["privateOrder"]).body.replace(csrf, "")));
  request(tab("bundle", 1), ok("<div>privateChallenge</div>"));
  assert.equal((await sync()).reason, "partial");
  assert.equal(status.tone, "warning");
  request(userInfo, library([]));
  noOrders();
  assert.equal((await sync()).total, 0);
  assert.equal(status.tone, "success");
  assert.equal(batches.length, 4);

  // A command can stop with more work even when its first eight requests
  // span a single page. Resume it without writing duplicate orders.
  request(userInfo, library([]));
  const carts = Array.from({ length: 8 }, (_, i) => "privateCart" + i);
  request(tab("store", 1), page("store", carts));
  for (const id of carts.slice(0, 6)) request(detail("store"), details(row("Game " + id.at(-1))), id);
  assert.equal((await sync()).reason, "more");
  assert.equal(notify.action.command, "open");
  request(tab("store", 1), page("store", carts));
  for (const id of carts.slice(6)) request(detail("store"), details(row("Game " + id.at(-1))), id);
  request(tab("store", 2), page("store"));
  request(tab("bundle", 1), page("bundle"));
  assert.equal((await sync()).total, 8);
  assert.deepEqual(batches.slice(-2).map(b => b.length), [6, 2]);

  // Keep each store.sync under its 5,000 entry cap even with a large account.
  request(userInfo, library(Array.from({ length: 5001 }, (_, i) => title("big" + i, "Game " + i))));
  noOrders();
  assert.equal((await sync()).total, 5001);
  assert.deepEqual(batches.slice(-2).map(b => b.length), [5000, 1]);

  request(userInfo, { status: 429, body: "privateError" });
  assert.equal((await sync()).reason, "limited");
  failWrite = true;
  request(userInfo, library([title("game1", "One")]));
  noOrders();
  assert.equal((await sync()).reason, "failed");
  failWrite = false;

  // Session expiry during pagination keeps already-read games. Subsequent
  // syncs cannot use the jar without another interactive sign-in.
  request(userInfo, library([title("game3", "Before expiry")]));
  request(tab("store", 1), { status: 302, headers: { location: site + "/login?next=privateRedirect" } });
  assert.equal((await sync()).reason, "expired");
  assert.equal(batches.at(-1)[0].title, "Before expiry");
  assert.equal((await sync()).reason, "expired");
  assert.equal(account.connected, false);
  await login();
  request(userInfo, ok({ user_found: "false" }));
  await finish(await invoke("syncJob"));
  assert.equal(account.connected, false);
  await login();
  request(userInfo, library([]));
  noOrders();
  await finish(await invoke("syncJob"));
  await action("disconnect");
  assert.equal((await sync()).reason, "out");
  assert.deepEqual(account, { connected: false, reason: "out" });
  assert.equal(pending.length, 0);
  console.log("IndieGala checks passed in heronite-ext-host");
} finally {
  child.stdin.end(JSON.stringify({ type: "shutdown" }) + "\n");
}
