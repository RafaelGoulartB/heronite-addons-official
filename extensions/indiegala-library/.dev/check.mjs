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
for (const file of ["main.js", "lib/indiegala.js", "lib/download.js", "lib/sync.js"]) {
  files[file] = readFileSync(new URL("../" + file, import.meta.url), "utf8");
}

const prefix = "profile-private-page-library-";
const site = "https://www.indiegala.com";
const developers = "https://developers.indiegala.com";
const cdn = "https://content.indiegalacdn.com";
const productPath = (slug, dev = "test") => developers + "/get_product_info?dev_id=" + dev + "&prod_name=" + slug;
const product = (id, builds, extra = {}) => ok({ status: "success", product_data: {
  id_key_name: id, slugged_name: id, developer_ref: { namespace: "test" }, in_collection: true,
  token: "privateToken", downloadable_versions: builds, ...extra,
} });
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
const title = (id, name) => ({ prod_id_key_name: id, prod_slugged_name: id, prod_name: name, prod_dev_namespace: "test", prod_dev_image: "art.jpg" });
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
const button = (url, label) => '<a class="bg-gradient-light-blue" href="' + url + '">' + label + '</a>';
const storeGame = (name, links) => item('<div class="' + prefix + 'title-row">' + name + '</div>' + links);
const bundleGame = (name, url) => bundle(name, "INDIEGALA").replace("'serial':", "'download_url': '" + url + "', 'serial':");

let account, status, frame, notify, route, purchases;
let purchaseCalls = 0;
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
    const isProduct = expected.path.startsWith(developers);
    assert.equal(args.url, isProduct ? expected.path : site + expected.path);
    if (expected.path === userInfo || isProduct) assert.equal(args.headers?.["User-Agent"], "galaClient");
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
  if (args.key === "purchases") purchaseCalls++;
  switch (op) {
    case "app.info": return { language };
    case "app.navigate": route = args.route; return true;
    case "ui.notify": notify = args; return true;
    case "storage.get":
      if (args.key === "purchases") return purchases ?? null;
      assert.equal(args.key, "account"); return account ?? null;
    case "storage.set":
      if (args.key === "purchases") {
        assert.ok(Buffer.byteLength(JSON.stringify(args.value)) <= 1024 * 1024);
        for (const [key, loc] of Object.entries(args.value)) {
          assert.match(key, /^-?\d+$/);
          if (loc === null) continue;
          assert.ok(["store", "bundle"].includes(loc[0]));
          assert.ok(loc.length === 3 && loc.slice(1).every(Number.isInteger));
        }
        purchases = args.value;
        return true;
      }
      assert.equal(args.key, "account"); account = args.value; return true;
    case "storage.delete": assert.equal(args.key, "purchases"); purchases = undefined; return true;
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
        assert.deepEqual(Object.keys(game).filter(k => !["storeGameId", "title", "installed", "launch", "platform", "coverUrl", "installPlan"].includes(k)), []);
        if (game.installPlan) {
          assert.deepEqual(Object.keys(game.installPlan).sort(), ["kind", "platforms"]);
          assert.equal(game.installPlan.kind, "pc-download");
          assert.ok(game.installPlan.platforms.length && game.installPlan.platforms.every(p => p === "windows" || p === "linux"));
        }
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
      if (handler === "onResolveInstall" && m.result.Ok.url) {
        const { url, ...rest } = m.result.Ok;
        checkPrivate(rest);
        assert.match(url, /^https:\/\/content\.indiegalacdn\.com\/[^?]+\.zip(?:\?|$)/i);
      } else checkPrivate(m.result.Ok);
      return m.result.Ok;
    }
    assert.equal(m.type, "call");
    if (m.op === "http.request") assert.ok(++requests <= 8);
    const answer = call(m.op, m.args);
    send({ type: "callReply", callId: m.callId, result: answer instanceof Error ? { Err: answer.message } : { Ok: answer } });
  }
}
const sync = () => invoke("onCommand", { command: "sync" });
const resolve = (storeGameId, platform = "windows") => invoke("onResolveInstall", { storeGameId, platform });
const unavailable = { error: "unavailable" };
const expired = { error: "expired" };
const failed = { error: "failed" };
const plan = (...platforms) => ({ kind: "pc-download", platforms });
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

async function showcaseInstalls() {
  const win = cdn + "/builds/win/One.zip?sig=privateFirst";
  const lin = cdn + "/builds/lin/One.ZIP?sig=privateSecond";
  const one = { ...title("product-1", "One"), prod_slugged_name: "the-game", prod_dev_namespace: "publisher" };
  const two = { ...title("product-2", "Two"), version: [{ os: "win", enabled: 1 }, { os: "lin", enabled: 0 }] };
  const slugOnly = { ...title("", "Three"), prod_slugged_name: "third", version: [{ os: "lin", enabled: 1 }] };
  const rows = [one, two, slugOnly, { ...title("four", "Four"), galaclient_only: 1 },
    { ...title("mac", "Mac game"), version: [{ os: "mac", enabled: 1 }] },
    { ...title("old", "Old"), prod_slugged_name: null }, { id: 45, prod_name: "Legacy" },
    { ...title("inline", "Inline"), downloadable_versions: { win, lin: "https://example.org/linux.exe" } }];
  const id = "showcase:product-1";
  request(userInfo, library(rows));
  noOrders();
  assert.equal((await sync()).total, rows.length);
  assert.deepEqual(batches.at(-1).map(g => [g.storeGameId, g.installPlan]), [
    [id, plan("windows", "linux")], ["showcase:product-2", plan("windows")], ["showcase:slug/third", plan("linux")],
    ["showcase:four", undefined], ["showcase:mac", undefined], ["showcase:old", undefined], ["showcase:id-45", undefined],
    ["showcase:inline", plan("windows")],
  ]);
  const query = (builds, extra) => {
    request(userInfo, library(rows));
    request(productPath("the-game", "publisher"), product("product-1", builds, {
      slugged_name: "the-game", developer_ref: { namespace: "publisher" }, exe_path: "Game\\Start.exe", ...extra,
    }));
  };
  query({ win, lin });
  assert.deepEqual(await resolve(id), { url: win, format: "zip", executable: "Game/Start.exe" });
  query({ win, lin });
  assert.deepEqual(await resolve(id, "linux"), { url: lin, format: "zip" });
  const refreshed = win.replace("First", "Refreshed");
  query({ win: refreshed }, { exe_path: "../installer.exe" });
  assert.deepEqual(await resolve(id), { url: refreshed, format: "zip" });
  query({ win }, { exe_path: "NUL.exe" });
  assert.deepEqual(await resolve(id), { url: win, format: "zip" });
  request(userInfo, library(rows));
  request(productPath("third"), product("third", { lin }));
  assert.deepEqual(await resolve("showcase:slug/third", "linux"), { url: lin, format: "zip" });

  assert.deepEqual(await resolve(id, "mac"), unavailable);
  assert.deepEqual(await resolve("other:product-1"), unavailable);
  for (const [games, target, os] of [
    [[], id], [[one, one], id], [[{ ...one, prod_slugged_name: "wrong&prod_name=other" }], id],
    [rows, "showcase:product-2", "linux"], [rows, "showcase:four"], [rows, "showcase:old"],
  ]) {
    request(userInfo, library(games));
    assert.deepEqual(await resolve(target, os), unavailable);
  }
  for (const invalid of [undefined, "", { url: win }, win.replace("https:", "http:"), win.replace(".zip", ".exe"),
    win.replace(".zip", ".tar.gz?file=.zip"), win.replace(".com/", ".com.example.org/"),
    win.replace("//", "//user:pass@"), win.replace(".com/", ".com:444/"), win + "#fragment",
    win.replace("/builds", "\\@example.org/builds"), win + "&serial=" + serial]) {
    query({ win: invalid, lin });
    assert.deepEqual(await resolve(id), unavailable);
  }
  for (const extra of [{ id_key_name: "other" }, { developer_ref: { namespace: "elsewhere" } },
    { prod_slugged_name: "different" }, { in_collection: false }, { galaclient_only: 1 }]) {
    query({ win }, extra);
    assert.deepEqual(await resolve(id), unavailable);
  }
  for (const [reply, error] of [[ok({ status: "success", product_data: 404 }), unavailable],
    [ok("privateInvalid"), failed], [{ status: 429, body: "privateThrottle" }, failed],
    [new Error("privateNetworkFailure"), failed]]) {
    request(userInfo, library(rows));
    request(productPath("the-game", "publisher"), reply);
    assert.deepEqual(await resolve(id), error);
  }
  assert.equal(account.connected, true);
  assert.equal(pending.length, 0);
  console.log("Showcase install checks passed (ownership, platform, fresh links, invalid responses)");
}

async function purchaseInstalls() {
  const win = cdn + "/builds/win/Store.zip?sig=privateSync";
  const lin = cdn + "/builds/lin/Bundle.zip?sig=privateSync";
  const store = (url, label = "Download") => storeGame("The Store Game", button(url, label));
  const bundleRow = url => bundleGame("Player\\'s Pack", url);
  const duplicate = storeGame("Repeated", button(win, "Windows"));
  request(userInfo, library([]));
  request(tab("store", 1), page("store", ["privateCart"]));
  request(detail("store"), details(steam + store(win) + duplicate +
    storeGame("Two Windows builds", button(win, "Windows") + button(win.replace("Store", "Demo"), "Windows")) +
    storeGame("Unknown OS", button(cdn + "/title.zip", "Download")) +
    storeGame("Win a race", button(cdn + "/win-a-race.zip", "Download")) +
    storeGame("Both names", button(cdn + "/app-win-linux.zip", "Download")) +
    storeGame("Filename", button(cdn + "/app-linux-x64.zip", "Download")) +
    storeGame("Windows button", button(cdn + "/game.zip", '<i class="fa fa-windows"></i>')) +
    storeGame("Conflicting OS", button(win, "Linux"))), "privateCart");
  request(tab("store", 2), page("store"));
  request(tab("bundle", 1), page("bundle", ["privateBundle"]));
  request(detail("bundle"), details(bundleRow(lin) + duplicate + bundle("Steam only", "STEAM") + bundle("Key only", "GOG")), "privateBundle");
  request(tab("bundle", 2), page("bundle"));
  assert.equal((await sync()).reason, "done");
  assert.deepEqual(batches.at(-1).map(g => [g.storeGameId, g.installPlan]).sort(), [
    ["purchase:the store game", plan("windows")], ["purchase:player's pack", plan("linux")],
    ["purchase:repeated", undefined], ["purchase:two windows builds", undefined], ["purchase:unknown os", undefined],
    ["purchase:win a race", undefined], ["purchase:both names", undefined], ["purchase:filename", plan("linux")],
    ["purchase:windows button", plan("windows")], ["purchase:conflicting os", undefined],
  ].sort());
  assert.deepEqual(await resolve("purchase:repeated"), unavailable);
  assert.deepEqual(await resolve("purchase:steam only"), unavailable);
  const freshWin = win.replace("Sync", "Install") + "&part=2";
  const freshLin = lin.replace("Sync", "Install");
  const query = html => {
    request(tab("store", 1), page("store", ["privateOther", "privateCart"]));
    request(detail("store"), details(html), "privateCart");
  };
  query(steam + store(freshWin.replace("&", "&amp;")));
  assert.deepEqual(await resolve("purchase:the store game"), { url: freshWin, format: "zip" });
  request(tab("bundle", 1), page("bundle", ["privateBundle"]));
  request(detail("bundle"), details(bundleRow(freshLin)), "privateBundle");
  assert.deepEqual(await resolve("purchase:player's pack", "linux"), { url: freshLin, format: "zip" });
  request(tab("bundle", 1), page("bundle", ["privateBundle"]));
  const mismatch = bundleGame("Another", freshLin).replace("</li>", '<div class="' + prefix + 'title-row">Player&#39;s Pack</div></li>');
  request(detail("bundle"), details(mismatch), "privateBundle");
  assert.deepEqual(await resolve("purchase:player's pack", "linux"), unavailable);
  for (const row of [steam, store(win) + store(freshWin), store(lin), store("https://example.org/win/game.zip"),
    storeGame("Other", button(win, "Windows")), storeGame("The Store Game", button(win, "") + button(freshWin, ""))]) {
    query(row);
    assert.deepEqual(await resolve("purchase:the store game"), unavailable);
  }
  request(tab("store", 1), page("store", ["privateMoved"]));
  assert.deepEqual(await resolve("purchase:the store game"), unavailable);
  request(tab("store", 1), page("store", ["privateCart"]));
  request(detail("store"), ok({ status: "error", html: "privateError" }), "privateCart");
  assert.deepEqual(await resolve("purchase:the store game"), failed);
  assert.equal(pending.length, 0);
  console.log("Store and Bundle install checks passed (fresh order, keys, ambiguity, moved orders)");
}

async function partialPurchases() {
  const win = cdn + "/win/Game.zip?sig=privateSync";
  const fresh = win.replace("Sync", "Fresh");
  const game = (name, url = win) => storeGame(name, button(url, "Windows"));
  const order = (kind, html) => {
    const id = kind === "store" ? "privateCart" : "privateBundle";
    request(tab(kind, 1), page(kind, [id]));
    request(detail(kind), details(html), id);
  };
  const store = html => {
    request(userInfo, library([]));
    order("store", html);
    request(tab("store", 2), page("store"));
  };
  const bundleOrder = html => {
    order("bundle", html);
    request(tab("bundle", 2), page("bundle"));
  };
  store(game("Prior") + game("Conflict") + game("Changed") + row("Repeated"));
  bundleOrder(game("Original") + game("REPEATED"));
  assert.equal((await sync()).reason, "done");
  assert.deepEqual(await resolve("purchase:repeated"), unavailable);

  // Missing or incomplete Showcase must not even access the order index.
  // Distinct product ids sharing a title still have independent builds.
  const before = purchaseCalls;
  request(userInfo, library([title("a", "Same"), title("b", "Same"), title("c", null), title("c", "Third"),
    title("d", "Fourth"), title("d", null)]));
  assert.equal((await sync()).reason, "partial");
  assert.deepEqual(batches.at(-1).map(g => [g.storeGameId, g.installPlan]), [
    ["showcase:a", plan("windows", "linux")], ["showcase:b", plan("windows", "linux")],
    ["showcase:c", undefined], ["showcase:d", undefined],
  ]);
  request(userInfo, { status: 429, body: "privateThrottle" });
  assert.equal((await sync()).reason, "limited");
  assert.equal(purchaseCalls, before);

  // A single unreadable row cannot disable other Store and Bundle games.
  // Known duplicate titles stay blocked, including when the first row had
  // no link. An observed loss of build support invalidates only its title.
  store(game("Prior") + game("Added") + item("privateUnknown") + row("Changed"));
  bundleOrder(game("New") + game("Repeated") + game("Conflict"));
  assert.equal((await sync()).reason, "partial");
  assert.deepEqual(batches.at(-1).map(g => [g.title, g.installPlan]).sort(), [
    ["Prior", plan("windows")], ["Added", plan("windows")], ["Changed", undefined],
    ["New", plan("windows")], ["Repeated", undefined], ["Conflict", undefined],
  ].sort());
  for (const id of ["changed", "conflict", "repeated"]) assert.deepEqual(await resolve("purchase:" + id), unavailable);
  order("bundle", game("New", fresh));
  assert.deepEqual(await resolve("purchase:new"), { url: fresh, format: "zip" });

  // A 429 after reading one order keeps both new and previously validated
  // routes, and the resolver still rechecks ownership and the selected ZIP.
  store(game("Newest"));
  request(tab("bundle", 1), { status: 429, body: "privateThrottle" });
  assert.equal((await sync()).reason, "limited");
  assert.deepEqual(batches.at(-1)[0].installPlan, plan("windows"));
  for (const name of ["Newest", "Prior", "Added"]) {
    order("store", game(name, fresh));
    assert.deepEqual(await resolve("purchase:" + name.toLowerCase()), { url: fresh, format: "zip" });
  }
  order("bundle", game("Original", fresh));
  assert.deepEqual(await resolve("purchase:original"), { url: fresh, format: "zip" });
  order("bundle", game("Other", fresh));
  assert.deepEqual(await resolve("purchase:original"), unavailable);

  // A partial merge at the index limit cannot evict an existing route or
  // advertise an install that won't have a saved route.
  for (let i = Object.keys(purchases).length; i < 20000; i++) purchases[i] = ["store", 1, i];
  store(game("Overflow") + game("Prior"));
  request(tab("bundle", 1), { status: 429, body: "privateThrottle" });
  assert.equal((await sync()).reason, "limited");
  assert.equal(Object.keys(purchases).length, 20000);
  assert.deepEqual(batches.at(-1).map(g => g.installPlan), [undefined, plan("windows")]);

  store(game("Repeated"));
  request(tab("bundle", 1), page("bundle"));
  assert.equal((await sync()).reason, "done");
  assert.deepEqual(batches.at(-1)[0].installPlan, plan("windows"));
  assert.deepEqual(await resolve("purchase:original"), unavailable);
  assert.equal(pending.length, 0);
  console.log("Partial and rate-limited scans preserved verified routes and rejected ambiguous titles");
}

async function largeOrders() {
  const url = cdn + "/packages/win/title.zip?sig=privateBatch";
  const game = (n, link = url) => storeGame("Title " + n, button(link, "Download"));
  const order = n => "privateCart" + n;
  const storePage = (pageNo, carts) => request(tab("store", pageNo), page("store", carts.map(order)));
  const expand = n => request(detail("store"),
    details(Array.from({ length: 50 }, (_, i) => game(n * 50 + i)).join("")), order(n));
  request(userInfo, library([]));
  storePage(1, [0, 1, 2, 3, 4]);
  for (let n = 0; n < 5; n++) expand(n);
  storePage(2, [5, 6, 7]);
  const start = batches.length;
  assert.equal((await sync()).reason, "more");
  assert.equal(batches.length, start);
  storePage(2, [5, 6, 7]);
  for (let n = 5; n < 8; n++) expand(n);
  request(tab("store", 3), page("store"));
  request(tab("bundle", 1), page("bundle", ["privateRepeat"]));
  request(detail("bundle"), details(bundleGame("Title 0", url)), "privateRepeat");
  request(tab("bundle", 2), page("bundle"));
  const result = await sync();
  assert.equal(result.reason, "done");
  assert.equal(result.total, 400);
  assert.equal(batches.at(-1).length, 400);
  assert.equal(batches.at(-1)[0].installPlan, undefined);
  assert.deepEqual(await resolve("purchase:title 0"), unavailable);
  assert.deepEqual(batches.at(-1).at(-1).installPlan, plan("windows"));
  const fresh = url.replace("Batch", "Fresh");
  storePage(2, [5, 7, 6]);
  request(detail("store"), details(game(398) + game(399, fresh)), order(7));
  assert.deepEqual(await resolve("purchase:title 399"), { url: fresh, format: "zip" });
  assert.equal(pending.length, 0);
  console.log("400 purchases synced across 2 jobs and the last resolved in 2 requests");
}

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
  assert.match(JSON.stringify(frame.surface), /Windows or Linux ZIP/);
  assert.deepEqual(await resolve("showcase:one"), expired);
  await action("signin");
  await action("signedin", { ok: false, cancelled: true, error: "privateFailure" });
  assert.match(JSON.stringify(frame.surface), /cancelled/);
  assert.equal(account, undefined);
  // 1.0.0's www-only jar cannot authorize a developers request.
  account = { connected: true, reason: "ready" };
  await invoke("onEvent", { name: "startup" });
  assert.match(status.text, /Sign in again/);
  assert.equal((await sync()).reason, "expired");
  assert.deepEqual(await resolve("showcase:one"), expired);
  await action();
  assert.match(JSON.stringify(frame.surface), /Sign in again/);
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
  assert.match(JSON.stringify(frame.surface), /ZIP compatível com Windows ou Linux/);
  assert.match(JSON.stringify(frame.surface), /GalaClient/);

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
  assert.deepEqual(batches.at(-1)[0].installPlan, plan("windows", "linux"));
  request(userInfo, library(Array.from({ length: 5001 }, (_, i) => title("big" + i, "Game " + i))));
  const lastZip = cdn + "/builds/lin/last.zip?sig=privateLast";
  request(productPath("big5000"), product("big5000", { lin: lastZip }));
  assert.deepEqual(await resolve("showcase:big5000", "linux"), { url: lastZip, format: "zip" });
  console.log("5,001 Showcase games synced in 3 requests and the last resolved in 2");
  await showcaseInstalls();
  await purchaseInstalls();
  await partialPurchases();
  await largeOrders();

  request(userInfo, library([title("game", "Game")]));
  request(productPath("game"), { status: 401, body: "privateExpired" });
  assert.deepEqual(await resolve("showcase:game"), expired);
  assert.equal(account.connected, false);
  assert.equal(purchases, undefined);
  assert.deepEqual(await resolve("showcase:game"), expired);
  await login();
  request(userInfo, library([]));
  noOrders();
  await finish(await invoke("syncJob"));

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
  assert.deepEqual(await resolve("showcase:game"), expired);
  assert.equal(purchases, undefined);
  assert.deepEqual(account, { connected: false, reason: "out" });
  assert.equal(pending.length, 0);
  console.log("IndieGala checks passed in heronite-ext-host");
} finally {
  child.stdin.end(JSON.stringify({ type: "shutdown" }) + "\n");
}
