// Run with node --test .dev/check.mjs. All network responses are synthetic.
import assert from "node:assert/strict";
import test from "node:test";
import { onCommand, onEvent, onSurface, syncJob } from "../main.js";

const origin = "https://www.humblebundle.com";
const action = "a".repeat(42);
const library = origin + "/home/library";
const bootstrap = JSON.stringify([1, 'a:I[1,["static/chunks/common.js","static/chunks/list.js"],"UserLibrary"]\n']);
const html = '<script src="https://other.invalid/bad.js"></script><script>self.__next_f.push(' + bootstrap + ')</script>';
const js = '(0,r.createServerReference)("' + action + '",r.callServer,void 0,r.findSourceMapURL,"filterUserLibrary")';
const id = n => "12345678-1234-4234-8234-" + String(n).padStart(12, "0");
const row = (n, props) => ({
  userId: "PRIVATE-ACCOUNT", id: id(n), type: "steam", itemType: "content-entitlement", title: "Game " + n, ...props,
});
const rows = count => Array.from({ length: count }, (_, i) => row(i));
const page = (results, number = 1, total = results.length) => {
  const pagination = { page: number, totalDocs: total, totalPages: Math.max(1, Math.ceil(total / 50)) };
  return '0:{"a":"$@1"}\n1:' + JSON.stringify({ success: true, results, pagination }) + "\n";
};

function host(options = {}) {
  const h = {
    language: "en", calls: [], games: [], requests: [], frames: [],
    info: options.connected ? { connected: true } : null,
    reply(req) {
      if (req.url === origin + "/api/auth/session-status") return '{"status":"authenticated"}';
      if (req.url === library && !req.method) return options.html ?? html;
      if (req.url === origin + "/_next/static/chunks/list.js") return options.js ?? js;
      if (req.url === library && req.method === "POST") {
        const number = Number(/name="_1_page"\r\n\r\n(\d+)/.exec(req.body)?.[1]);
        return options.page?.(number) ?? page([row(1)]);
      }
      throw Error("Unexpected request");
    },
    async call(op, args = {}) {
      h.calls.push([op, structuredClone(args)]);
      switch (op) {
        case "storage.get": return structuredClone(h.info);
        case "storage.set": h.info = structuredClone(args.value); return true;
        case "data.set": h.status = args.value; return true;
        case "app.info": return { language: h.language };
        case "app.navigate": h.route = args.route; return true;
        case "ui.openSurface": h.surface = args.surface; return true;
        case "http.request": {
          h.requests.push(args);
          const response = h.reply(args);
          return typeof response === "string" ? { status: 200, body: response } : response;
        }
        case "store.sync": h.games.push(args.games); return { added: args.games.length, updated: 0 };
        default: throw Error("Unknown operation " + op);
      }
    },
    async show(action, extra = {}) {
      const frame = await onSurface({
        surface: h.surface ?? "account", phase: action ? "update" : "open", state: h.frame?.state, msg: { action, ...extra },
      }, h);
      h.frames.push(frame);
      return h.frame = frame;
    },
    async finish() {
      let jobs = 0;
      while (h.frame.effects[0]?.effect === "startJob") {
        const job = h.frame.effects[0];
        assert.equal(job.handler, "syncJob");
        assert.ok(++jobs <= 20);
        const result = await syncJob(job.args, h);
        await h.show("job:" + job.job_id, { ok: true, result });
      }
      return jobs;
    },
    async sync() {
      await onCommand({ command: "sync" }, h);
      assert.equal(h.surface, "sync");
      await h.show();
      return h.finish();
    },
  };
  return h;
}

test("account opens before any network access, cancellation keeps Heronite disconnected", async () => {
  const h = host();
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /Sign in/);
  await onCommand({ command: "open" }, h);
  assert.equal(h.route, "ext:humble-library/account");
  assert.equal((await h.show()).surface.kind, "page");
  const prompt = await h.show("signin");
  assert.deepEqual(prompt.effects, [{ effect: "authWebSignIn", login_id: "humble", on_complete: "signedin" }]);
  await h.show("signedin", { ok: false, cancelled: true, error: "PRIVATE-ERROR" });
  assert.match(JSON.stringify(h.frame), /cancelled/);
  assert.doesNotMatch(JSON.stringify(h.frames), /PRIVATE/);
  assert.equal(await h.sync(), 0);
  assert.equal(h.requests.length, 0);
});

test("a completed login redirect still needs an authenticated session", async () => {
  const h = host();
  h.language = "pt-BR";
  h.reply = () => '{"status":"anonymous"}';
  await h.show();
  await h.show("signin");
  await h.show("signedin", { ok: true });
  assert.equal(h.info, null);
  await h.finish();
  assert.equal(h.requests.length, 1);
  assert.equal(h.info.connected, false);
  assert.match(h.status.text, /Entre novamente/);
  assert.equal(h.games.length, 0);
});

test("a successful interactive sign-in reads only Purchased and projects safe game fields", async () => {
  const h = host({ page: () => page([
    row(1, { title: "My\nGame", entitlements: { keys: [{
      id: id(1), type: "steam", redemptionData: { keyFormatted: "PRIVATE-CODE" }, externalAccountName: "PRIVATE-NAME",
    }] } }),
    row(2, { type: "download_drm_free", entitlements: { downloads: [{
      id: id(2), type: "download_drm_free", downloads: [{ platform: "linux", signedUrls: ["PRIVATE-LINK"] }],
    }] } }),
    row(3, { type: "download_drm_free", downloads: [{ platform: "ebook" }] }),
    row(4, { giftStatus: "gifted" }),
    row(5, { temporaryAccess: true }),
    row(6, { revoked: true }),
    row(7, { type: "unknown" }),
    row(8, { expired: true }),
    row(9, { unavailableAfter: "$D2020-01-01T12:00:00.000Z" }),
    row(10, { subTitle: "Humble Software Bundle" }),
    row(11, { entitlements: { keys: [{ id: id(11), type: "steam", giftStatus: "gifted" }] } }),
  ]) });
  await h.show();
  await h.show("signin");
  await h.show("signedin", { ok: true, cookies: 1 });
  assert.equal(await h.finish(), 1);
  assert.deepEqual(h.games, [[
    { storeGameId: id(1), title: "My Game", installed: false, launch: { kind: "none" } },
    { storeGameId: id(2), title: "Game 2", installed: false, launch: { kind: "none" } },
  ]]);
  assert.equal(h.requests.length, 4);
  assert.deepEqual(h.requests.map(r => r.sessionId), ["humble", "humble", undefined, "humble"]);
  for (const request of h.requests) {
    assert.equal(request.redirect, "manual");
    assert.equal(new URL(request.url).origin, origin);
    assert.doesNotMatch(JSON.stringify(request.headers ?? {}), /cookie|authorization/i);
  }
  const post = h.requests.at(-1);
  assert.equal(post.headers["Next-Action"], action);
  assert.match(post.headers["Content-Type"], /^multipart\/form-data; boundary=/);
  assert.ok(post.body.indexOf('name="_1_dateExpires"') < post.body.indexOf('name="0"'));
  assert.match(post.body, /"\$K1"\]\r\n--[^\r]+--\r\n$/);
  assert.doesNotMatch(JSON.stringify([h.calls, h.frames]), /PRIVATE/);
  assert.deepEqual(Object.keys(h.info).sort(), ["connected", "last"]);
  assert.match(h.status.text, /2 games synced/);
  h.language = "pt-BR";
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /2 jogos sincronizados.*\d{2}\/\d{2}\/\d{4}/);
  await h.show("disconnect");
  assert.equal(h.info.connected, false);
  assert.match(h.status.text, /Entre para sincronizar/);
  assert.equal(await h.sync(), 0);
  assert.equal(h.requests.length, 4);
});

test("honors the page cursor, reads references and joins batches before a single write", async () => {
  const data = rows(1501);
  const h = host({ connected: true, page: n => {
    const items = data.slice(50 * (n - 1), n * 50);
    if (n === 31) {
      items[0].title = "$a";
      return 'a:T7,🌟\nOK' + page(items, n, data.length);
    }
    return page(items, n, data.length);
  } });
  assert.equal(await h.sync(), 2);
  assert.equal(h.games.length, 1);
  assert.equal(h.games[0].length, 1501);
  assert.equal(h.games[0].at(-1).title, "🌟 OK");
  assert.match(h.requests.at(-1).body, /name="_1_cursor"\r\n\r\n1550\r\n/);
  assert.match(h.status.text, /1501 games/);
});

test("reports skipped purchase groups in both languages without importing them as games", async () => {
  const h = host({ connected: true, page: () => page([row(1), { id: "group-1", itemType: "entitlement-group" }]) });
  await h.sync();
  assert.equal(h.games[0].length, 1);
  assert.equal(h.info.last.skippedGroups, 1);
  assert.equal(h.status.tone, "warning");
  assert.match(h.status.text, /1 game synced.*1 purchase group skipped/);
  h.language = "pt-BR";
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /1 grupo de compras ignorado/);
});

test("changed totals, missing rows, duplicates, bad references and mixed accounts never replace a good sync", async () => {
  const invalid = [
    page([row(50)], 2, 52), page([], 2, 51), page([row(0)], 2, 51),
    page([row(50, { title: "$f" })], 2, 51), page([row(50, { userId: "other" })], 2, 51),
    page([row(50)], 1, 51), page([row(50, { title: "" })], 2, 51),
    page([row(50, { itemType: null })], 2, 51),
  ];
  for (const broken of invalid) {
    const h = host({ connected: true, page: n => n === 1 ? page(rows(50), 1, 51) : broken });
    h.info.last = { at: 12345, count: 12 };
    await h.sync();
    assert.equal(h.games.length, 0);
    assert.equal(h.info.last.count, 12);
    assert.equal(h.info.issue, "incomplete");
    assert.equal(h.status.tone, "warning");
  }
});

test("rejects an ambiguous filter and never sends either action", async () => {
  const h = host({ connected: true, js: js + ";" + js.replace(action, "b".repeat(42)) });
  await h.sync();
  assert.equal(h.info.issue, "incomplete");
  assert.ok(!h.requests.some(r => r.method === "POST"));
});

test("a redirect requires another interactive login, rate limits stop and errors stay private", async () => {
  for (const [status, issue] of [[307, "expired"], [401, "expired"], [403, "failed"], [429, "limited"], [500, "failed"], [200, "failed"]]) {
    const h = host({ connected: true });
    h.reply = () => ({ status, headers: { location: "https://other.invalid/" }, body: "PRIVATE-RAW-ERROR" });
    await h.sync();
    assert.equal(h.requests.length, 1);
    assert.equal(h.games.length, 0);
    assert.equal(h.info.issue, issue);
    assert.equal(h.info.connected, issue !== "expired");
    assert.doesNotMatch(JSON.stringify([h.calls, h.frames]), /PRIVATE/);
  }
});

test("a different action cannot be posted and static script paths cannot redirect the session", async () => {
  const h = host({
    connected: true, html: '<script src="/_next/static/chunks/list.js?junk=PRIVATE"></script>',
    js: js.replace("filterUserLibrary", "unrelatedAction"),
  });
  await h.sync();
  assert.equal(h.requests.length, 3);
  assert.equal(h.requests.at(-1).sessionId, undefined);
  assert.equal(h.requests.at(-1).url, origin + "/_next/static/chunks/list.js");
  assert.equal(h.games.length, 0);
  assert.equal(h.info.issue, "incomplete");
});

test("a valid empty result leaves existing games alone", async () => {
  const h = host({ connected: true, page: () => page([]) });
  await h.sync();
  assert.equal(h.games.length, 0);
  assert.equal(h.info.last.count, 0);
});
