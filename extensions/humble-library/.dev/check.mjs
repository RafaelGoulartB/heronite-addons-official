// Run with node --test .dev/check.mjs. All network responses are synthetic.
import assert from "node:assert/strict";
import test from "node:test";
import { onCommand, onEvent, onResolveInstall, onSurface, syncJob } from "../main.js";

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

const signer = "b".repeat(42);
const signJS = js.replace(action, signer).replace("filterUserLibrary", "getSignedUrlsForEntitlements");
const signChunk = origin + "/_next/static/chunks/downloads.js";
const content = n => library + "/content/" + id(n);
const group = n => ({ itemType: "entitlement-group", id: id(n) });
const key = (n, props) => ({ id: id(n), type: "steam", title: "Key game " + n, ...props });
const file = (path, props) => ({ name: "Download", url: { web: path }, ...props });
const variant = (platform, ...files) => ({ platform, key: "game_" + platform, downloadStruct: files });
const drm = (n, downloads, props) => row(n, {
  type: "download_drm_free",
  entitlements: { downloads: [{ id: id(n), type: "download_drm_free", downloads, ...props }] },
});
const details = (item, other = "", chunks = ["static/chunks/downloads.js"]) => {
  const push = text => "<script>self.__next_f.push(" + JSON.stringify([1, text]) + ")</script>";
  const flight = 'a:I[1,' + JSON.stringify(chunks) + ',"ProductKeysDownloads"]\n' +
    'b:["$","$La",null,{"userLibraryItem":"$c"}]\nc:' + JSON.stringify(item) + "\n" + other;
  return '<script src="/_next/static/chunks/other.js"></script>' + push(flight.slice(0, 114)) + push(flight.slice(114));
};
const cdn = "https://cdn.humble.com/humblebundle/";
const signed = (url, name = "game.zip", platform = "windows") => ({
  signedUrls: { machine: { ["game_" + platform]: { [name]: url } } }, expiresAt: "$D2099-01-01T00:00:00.000Z",
});
const reply = value => '0:{"a":"$@1"}\n1:' + JSON.stringify(value) + "\n";
const install = (h, platform = "windows", n = 1) => onResolveInstall({ storeGameId: id(n), platform }, h);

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
      if (req.url === signChunk) return options.signJS ?? signJS;
      if (req.url.startsWith(library + "/")) {
        if (req.method === "POST") return options.sign?.(req);
        return options.details?.(req) ?? { status: 404 };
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

test("a successful interactive sign-in projects only safe game fields and preserves Purchased IDs", async () => {
  const h = host({ page: () => page([
    row(1, { title: "My\nGame", entitlements: { keys: [{
      id: id(1), type: "steam", redemptionData: { keyFormatted: "PRIVATE-CODE" }, externalAccountName: "PRIVATE-NAME",
    }] } }),
    row(2, { type: "download_drm_free", entitlements: { downloads: [{
      id: id(2), type: "download_drm_free", downloads: [variant("linux", file("game.tar.gz"))], signedUrls: ["PRIVATE-LINK"],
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
    {
      storeGameId: id(1), title: "My Game", installed: false, launch: { kind: "none" },
      installPlan: { kind: "handoff", uri: library, label: "Steam · Key revealed · Open Humble" },
      extra: { keyState: "revealed", keyPlatform: "steam", choice: false },
    },
    {
      storeGameId: id(2), title: "Game 2", installed: false, launch: { kind: "none" },
      installPlan: { kind: "pc-download", platforms: ["linux"] },
    },
    ...[8, 9].map(n => ({
      storeGameId: id(n), title: "Game " + n, installed: false, launch: { kind: "none" },
      installPlan: { kind: "handoff", uri: library, label: "Steam · Key expired · Open Humble" },
      extra: { keyState: "expired", keyPlatform: "steam", choice: false },
    })),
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
  assert.match(h.status.text, /4 games synced · 2 expired keys/);
  h.language = "pt-BR";
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /4 jogos sincronizados.*\d{2}\/\d{2}\/\d{4}/);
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
  assert.match(h.status.text, /1 game synced.*1 incomplete purchase group/);
  h.language = "pt-BR";
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /1 grupo de compras incompleto/);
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

test("account management links stay on Humble and localized, without any account identifiers", async () => {
  const h = host({ connected: true });
  for (const lang of ["en", "pt-BR"]) {
    h.language = lang;
    const links = (await h.show()).surface.body.filter(item => item.type === "link");
    assert.deepEqual(links.map(link => link.url), [library, origin + "/home/purchases", origin + "/membership/home"]);
    assert.match(links[0].label, lang === "en" ? /Manage keys/ : /Gerenciar chaves/);
    assert.match(links[2].label, /Choice/);
  }
  assert.equal(h.requests.length, 0);
});

test("uses only explicit store-specific IDs and never treats a reveal as activation", async () => {
  const h = host({ connected: true, page: () => page([
    row(1, { steamAppId: 4321, entitlements: { keys: [key(21, { type: undefined })] } }),
    row(2, { type: "gog_keyless", gogProductId: "5555", redeemedAt: "$D2026-11-20T08:00:00Z" }),
    row(3, { contentId: 888, productId: 123, steamAppId: "12-3", outOfStock: true }),
    row(4, { type: "epic_keyless", steamAppId: 765, gameKey: "PRIVATE" }),
    row(5, { type: "uplay", subTitle: "Humble Monthly", redeemable: false }),
    row(6, { type: "external_key", customCtaUrl: "https://other.invalid/PRIVATE" }),
    row(7, { type: "blizzard", redeemedAt: "$D2020-04-01", expired: true }),
    row(8, { type: "gog", gogProductId: 0, redemptionData: { keyFormatted: "$undefined" } }),
    row(9, { type: "unknown", entitlements: { keys: [
      key(10, { type: "nintendo_direct" }), key(11, { type: "xbox" }), key(12, { giftStatus: "gifted" }),
    ] } }),
  ]) });
  h.language = "pt-BR";
  await h.sync();
  const games = h.games[0];
  assert.deepEqual(games.map(g => g.storeGameId), [1, 2, 3, 4, 5, 7, 8, 10, 11].map(id));
  assert.deepEqual(games.map(g => g.extra.keyState),
    ["unrevealed", "redeemed", "outOfStock", "pending", "unavailable", "revealed", "unrevealed", "pending", "unrevealed"]);
  assert.deepEqual(games[0].installPlan, {
    kind: "handoff", uri: library, label: "Steam · Chave não revelada · Abrir Humble", provider: "steam", productId: "4321",
  });
  assert.deepEqual(games[1].installPlan, {
    kind: "handoff", uri: library, label: "GOG · Resgatado · Abrir Humble", provider: "gog", productId: "5555",
  });
  assert.match(games[4].installPlan.label, /Choice · Ubisoft Connect/);
  for (const game of games.slice(2)) {
    assert.deepEqual(Object.keys(game.installPlan).sort(), ["kind", "label", "uri"]);
    assert.equal(game.installPlan.uri, library);
    assert.ok(game.installPlan.label.length <= 64);
  }
  assert.doesNotMatch(JSON.stringify([h.calls, h.frames]), /PRIVATE/);
});

test("Choice follows only safe group IDs, uses option status and deduplicates Purchased keys", async () => {
  const choice = { ...group(90), userId: "PRIVATE-ACCOUNT", entitlements: {
    keys: [
      key(1), key(2, { steamAppId: "44" }), key(3, { steamAppId: 11, type: "gog", gogProductId: 222 }),
      key(4), key(5, { giftStatus: "gifted" }), key(6, { redeemedAt: "$D2026-11-30" }), key(7),
      key(8, { type: "external_key", redemptionData: { keyFormatted: "PRIVATE" } }),
    ],
    redemptionGroups: "$d",
  } };
  const options = [
    { maxRedemptions: 3, options: [
      { entitlementId: id(1), redeemed: true }, { entitlementId: id(2), eligible: true, redeemed: false },
      { entitlementId: id(3), redeemed: true, eligible: false }, { entitlementId: id(4), eligible: false },
      { entitlementId: id(5), eligible: true },
    ] },
    { maxRedemptions: 1, options: [{ entitlementId: id(6) }, { entitlementId: id(7), eligible: true }] },
  ];
  const h = host({
    connected: true,
    page: () => page([group(90), row(1), { ...group(91), id: "../PRIVATE?bad" }]),
    details: () => details(choice, "d:" + JSON.stringify(options) + "\n"),
  });
  await h.sync();
  assert.equal(h.requests.length, 5);
  assert.equal(h.requests.at(-1).url, library + "/group/" + id(90));
  assert.equal(h.requests.at(-1).sessionId, "humble");
  assert.equal(h.requests.at(-1).method, undefined);
  assert.equal(h.info.last.skippedGroups, 2); // Unsafe group ID and unsupported external key.
  assert.deepEqual(h.games[0].map(g => g.storeGameId), [1, 2, 3, 4, 6, 7].map(id));
  assert.deepEqual(h.games[0].slice(3).map(g => g.extra.keyState), ["unavailable", "revealed", "unavailable"]);
  assert.match(h.status.text, /1 unselected Choice option/);
  h.language = "pt-BR";
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /1 opção do Choice não selecionada/);
  const [, option, picked] = h.games[0];
  assert.equal(option.extra.keyState, "eligible");
  assert.deepEqual(option.installPlan, { kind: "handoff", label: "Choice · Steam · Not selected · Open Humble", uri: library });
  assert.equal(picked.extra.keyState, "revealed");
  assert.equal(picked.installPlan.provider, "gog");
  assert.equal(picked.installPlan.productId, "222");
  assert.doesNotMatch(JSON.stringify([h.calls, h.frames]), /PRIVATE/);
});

test("an unavailable Choice option replaces the same unselected row without suggesting activation", async () => {
  const choice = { ...group(90), entitlements: {
    keys: [key(1, { steamAppId: 123 }), key(2)],
    redemptionGroups: [{ maxRedemptions: 1, options: [
      { entitlementId: id(1), eligible: true }, { entitlementId: id(2), eligible: true },
    ] }],
  } };
  const h = host({ connected: true, page: () => page([group(90)]), details: () => details(choice) });
  await h.sync();
  assert.equal(h.info.last.choices, 2);
  assert.equal(h.games[0][0].extra.keyState, "eligible");
  choice.entitlements.redemptionGroups[0].options[1].redeemed = true;
  await h.sync();
  assert.equal(h.info.last.choices, 0);
  const [unavailable, picked] = h.games[1];
  assert.equal(unavailable.storeGameId, h.games[0][0].storeGameId);
  assert.equal(unavailable.extra.keyState, "unavailable");
  assert.deepEqual(unavailable.installPlan, { kind: "handoff", label: "Choice · Steam · Unavailable · Open Humble", uri: library });
  assert.equal(picked.extra.keyState, "revealed");
  assert.equal(h.status.tone, "success");
  assert.ok(h.requests.every(r => !r.method || r.url === library));
});

test("groups with unsupported downloads, missing key options or empty details warn once each", async () => {
  const groups = [
    { keys: [key(1)] },
    { keys: [], downloads: drm(2, [variant("linux", file("game.tar"))]).entitlements.downloads },
    { keys: [key(3, { redeemedAt: "$D2026-11-30" }), key(4)], downloads: [{ id: id(5) }] },
    { keys: [] },
  ];
  const h = host({
    connected: true, page: () => page(groups.map((_, i) => group(i))),
    details: ({ url }) => {
      const n = Number(url.slice(-6));
      return details({ ...group(n), entitlements: groups[n] });
    },
  });
  await h.sync();
  assert.equal(h.info.last.skippedGroups, 4);
  assert.equal(h.status.tone, "warning");
  assert.deepEqual(h.games[0].map(g => g.storeGameId), [id(3)]);
  assert.equal(h.games[0][0].extra.keyState, "revealed");
  assert.ok(h.requests.every(r => !r.method || r.url === library));
});

test("a changed group or account and a rate limit abort before the single store write", async () => {
  for (const [response, issue] of [
    [details(group(87)), "incomplete"],
    [details({ ...group(90), userId: "PRIVATE-OTHER" }), "incomplete"],
    [{ status: 429, body: "PRIVATE" }, "limited"],
    ['<template data-dgst="NEXT_REDIRECT;replace;https://auth.humblebundle.com/PRIVATE"></template>', "expired"],
  ]) {
    const h = host({ connected: true, page: () => page([row(1), group(90)]), details: () => response });
    await h.sync();
    assert.equal(h.info.issue, issue);
    assert.equal(h.games.length, 0);
    assert.doesNotMatch(JSON.stringify([h.calls, h.frames]), /PRIVATE/);
  }
});

test("incomplete Purchased entries load DRM-free detail pages across jobs without signing", async () => {
  const h = host({
    connected: true, page: () => page(rows(22).map(r => ({ ...r, type: "download_drm_free" }))),
    details: ({ url }) => {
      const n = Number(url.slice(-6));
      const variants = n === 0 ? [variant("ebook", file("book.zip"))] :
        [variant("linux", file("game.tar.gz")), variant("windows", file("game.zip"))];
      return details(drm(n, variants, { signedUrls: signed(cdn + "game.zip?sig=PRIVATE") }));
    },
  });
  assert.equal(await h.sync(), 2);
  assert.equal(h.games.length, 1);
  assert.equal(h.games[0].length, 21);
  assert.ok(h.frames.some(f => f.state.details && /detail pages/.test(JSON.stringify(f))));
  for (const game of h.games[0]) assert.deepEqual(game.installPlan, { kind: "pc-download", platforms: ["windows", "linux"] });
  assert.equal(h.requests.filter(r => r.method).length, 1);
  assert.doesNotMatch(JSON.stringify([h.calls, h.frames]), /PRIVATE|cdn\.humble/);
});

test("mixed purchases keep the download ID and a distinct stable key ID across inline and detail syncs", async () => {
  const games = [1, 2, 3].map(n => {
    const game = drm(n, [variant("windows", file("game.zip"))]);
    game.entitlements.keys = [key(n === 2 ? 22 : n)];
    if (n === 1) {
      game.deliveryMethods = ["download", "steam"];
      delete game.entitlements.keys[0].type;
    }
    return game;
  });
  let inline = true;
  const h = host({
    connected: true, page: () => page(inline ? games : games.map((game, i) => ({
      ...game, entitlements: i === 2 ? undefined : { keys: game.entitlements.keys },
    }))),
    details: ({ url }) => details(games[Number(url.slice(-6)) - 1]),
    sign: () => reply({ ok: true, data: signed(cdn + "game.zip") }),
  });
  await h.sync();
  inline = false;
  await h.sync();
  for (const batch of h.games) {
    const downloads = batch.filter(g => g.installPlan.kind === "pc-download");
    const keys = batch.filter(g => g.installPlan.kind === "handoff");
    assert.deepEqual(downloads.map(g => g.storeGameId), [1, 2, 3].map(id));
    assert.deepEqual(keys.map(g => g.storeGameId), ["key-" + id(1), id(22), "key-" + id(3)]);
    assert.ok(keys.every(g => g.extra.keyState === "unrevealed"));
  }
  assert.equal(h.games.length, 2);
  assert.ok(h.requests.every(r => !r.method || r.url === library));
  assert.deepEqual(await install(h), { url: cdn + "game.zip", format: "zip" });
  assert.equal(h.requests.at(-1).body, JSON.stringify([[id(1)]]));
});

test("missing and mismatched download details report a partial sync and cannot be signed", async () => {
  const wrong = n => drm(n, [variant("windows", file("game.zip"))], { id: id(9) });
  const h = host({
    connected: true, page: () => page([row(1), drm(2), drm(3), wrong(4)]),
    details: ({ url }) => url === content(2) ? { status: 404 } : details(wrong(Number(url.slice(-6)))),
  });
  await h.sync();
  assert.equal(h.status.tone, "warning");
  assert.equal(h.info.last.skippedDownloads, 3);
  assert.match(h.status.text, /1 game synced.*3 downloads skipped/);
  assert.deepEqual(h.games[0].map(g => g.storeGameId), [id(1)]);
  h.language = "pt-BR";
  await onEvent({ name: "startup" }, h);
  assert.match(h.status.text, /3 downloads ignorados/);
  for (const n of [2, 3, 4]) assert.deepEqual(await install(h, "windows", n), { error: "unavailable" });
  assert.ok(h.requests.every(r => !r.method || r.url === library));
});

test("only available matching builds become plans, excluding books, extras, patches and split installers", async () => {
  const h = host({ connected: true, page: () => page([
    drm(1, [variant("windows", file("game_setup.exe")), variant("linux", file("game.sh"))]),
    drm(2, [variant("windows", file("game_setup.exe"), file("game-1.bin")), variant("linux", file("game.tgz"))]),
    drm(3, [variant("windows", file("game.exe")), variant("mac", file("game.zip"))]),
    drm(4, [variant("windows", file("game-patch.zip"), file("game_OST.zip")), variant("linux", file("game.tar.xz"))]),
    drm(5, [variant("android", file("android.zip"))]),
    drm(6, [variant("windows", file("game.zip"))], { giftStatus: "gifted" }),
    drm(7, [variant("linux", file("game.tar.gz"))], { expired: true }),
    drm(8, [variant("windows", file("game.zip"))], { revoked: true }),
    drm(9, [variant("ebook", file("book.zip"))]),
    drm(10, [{ ...variant("linux", file("game.zip")), desktopAppOnly: true }]),
    drm(11, [variant("windows", file("https://other.invalid/game.zip?PRIVATE")), variant("linux", file("game.tar"))]),
  ]) });
  await h.sync();
  assert.deepEqual(h.games[0].map(g => g.storeGameId), [1, 2, 3, 4, 5, 10, 11].map(id));
  assert.deepEqual(h.games[0].map(g => g.installPlan.platforms ?? g.installPlan.uri),
    [["windows"], ["linux"], library, library, library, library, ["linux"]]);
  assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE/);
});

test("resolve installs with the content entitlement, signed action and only the requested CDN file", async () => {
  const path = "win/My Game (64)!.zip", encoded = "win/My%20Game%20%2864%29%21.zip";
  const sha = "AB".repeat(32);
  const game = drm(1, [
    variant("windows", file("game-installer.exe"), file("32.zip", { arch: "x86" }),
      file(path, { arch: "x64", fileSize: 123456, sha256: sha, md5: "PRIVATE-OLD-HASH" })),
    variant("linux", file("linux.tar.gz", { size: "40 MB" })),
  ], { signedUrls: { ...signed(cdn + encoded + "?sig=PRIVATE-OLD", encoded), expiresAt: "$D2025-01-01" } });
  let attempt = 0;
  const h = host({
    connected: true, details: () => details(game),
    signJS: js.replace("filterUserLibrary", "redeemEntitlementAction") + ";" + signJS,
    sign: () => {
      const data = signed(cdn + encoded + "?sig=PRIVATE-" + ++attempt, encoded);
      data.signedUrls.machine.game_linux = { "linux.tar.gz": cdn + "linux.tar.gz?sig=PRIVATE-LINUX" };
      return reply({ ok: true, data });
    },
  });
  for (let i = 1; i <= 2; i++) {
    assert.deepEqual(await install(h), { url: cdn + encoded + "?sig=PRIVATE-" + i, format: "zip", size: 123456, sha256: sha.toLowerCase() });
  }
  assert.deepEqual(await install(h, "linux"), { url: cdn + "linux.tar.gz?sig=PRIVATE-LINUX", format: "tar" });
  assert.equal(h.requests.length, 12);
  for (const req of h.requests) {
    assert.equal(req.redirect, "manual");
    assert.equal(new URL(req.url).origin, origin);
    assert.equal(req.sessionId, req.url === signChunk ? undefined : "humble");
    if (req.method) {
      assert.equal(req.url, content(1));
      assert.equal(req.headers["Next-Action"], signer);
      assert.equal(req.headers["Content-Type"], "text/plain;charset=UTF-8");
      assert.equal(req.headers.Referer, content(1));
      assert.equal(req.body, JSON.stringify([[id(1)]]));
    }
  }
  assert.deepEqual([...new Set(h.calls.map(([op]) => op))], ["storage.get", "http.request"]);
  assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE|cdn\.humble/);
});

test("install discovery counts UTF-8 bytes and reserves the 32nd request for signing", async () => {
  const game = drm(1, [variant("windows", file("game.zip"))]);
  const url = cdn + "game.zip?sig=PRIVATE";
  const run = async (count, chunk) => {
    const names = ["downloads.js", ...Array.from({ length: count }, (_, i) => "part" + i + ".js")];
    const h = host({
      connected: true, details: () => details(game, "", names),
      sign: () => reply({ ok: true, data: signed(url) }),
    });
    const request = h.reply;
    h.reply = req => req.url.includes("/chunks/part") ? chunk : request(req);
    const result = await install(h);
    assert.ok(h.requests.filter(r => r.url.includes("/_next/")).every(r => !r.sessionId));
    assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE/);
    return { result, requests: h.requests };
  };
  // 28 × 200,000 bytes is above the sync continuation threshold, but
  // leaves room for the final chunk and signing reply in the install job.
  const ok = await run(28, "é".repeat(90000) + "🌟".repeat(5000));
  assert.deepEqual(ok.result, { format: "zip", url });
  assert.equal(ok.requests.length, 32);
  assert.equal(ok.requests.at(-1).headers["Next-Action"], signer);
  const tooMany = await run(29, "unrelated");
  assert.deepEqual(tooMany.result, { error: "failed" });
  assert.equal(tooMany.requests.length, 31);
  const tooLarge = await run(28, "🌟".repeat(80000));
  assert.deepEqual(tooLarge.result, { error: "failed" });
  assert.ok(tooLarge.requests.length < 31);
  assert.ok([...tooMany.requests, ...tooLarge.requests].every(r => !r.method));
});

test("an unexpired inline signed link on a fresh page can resolve a standalone installer", async () => {
  const url = cdn + "game_setup.exe?t=PRIVATE";
  const game = drm(1, [variant("windows", file("game_setup.exe"))], { signedUrls: signed(url, "game_setup.exe") });
  const h = host({ connected: true, details: () => details(game) });
  assert.deepEqual(await install(h), { format: "installer", url });
  assert.equal(h.requests.length, 2);
  assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE/);
});

test("disconnect, invalid inputs and unavailable games never trigger signing", async () => {
  const h = host({ connected: true });
  for (const args of [{ storeGameId: "../PRIVATE", platform: "linux" }, { storeGameId: id(2), platform: "mac" }]) {
    assert.deepEqual(await onResolveInstall(args, h), { error: "unavailable" });
  }
  await h.show("disconnect");
  assert.deepEqual(await install(h), { error: "expired" });
  assert.equal(h.requests.length, 0);
  const files = [variant("windows", file("game.zip"))];
  for (const item of [
    row(1), drm(2, files), drm(1, files, { id: id(2) }), drm(1, files, { giftStatus: "gifted" }),
    drm(1, files, { expired: true }), drm(1, files, { temporaryAccess: true }), drm(1, files, { redeemable: false }),
    drm(1, [variant("linux", file("game.zip"))]), drm(1, [variant("windows", file("game.zip", { sha256: "bad" }))]),
  ]) {
    const h = host({ connected: true, details: () => details(item) });
    assert.deepEqual(await install(h), { error: "unavailable" });
    assert.ok(!h.requests.some(r => r.method));
  }
});

test("refuses expired, mismatched, ambiguous and off-host signed links", async () => {
  const url = cdn + "game.zip?sig=PRIVATE";
  const game = drm(1, [variant("windows", file("game.zip"))]);
  for (const data of [
    signed("http://cdn.humble.com/game.zip"), signed("https://cdn.humble.com.other.invalid/game.zip"),
    signed("https://cdn.humble.com@other.invalid/game.zip"), signed("https://other.invalid/game.zip"),
    signed(url + "#fragment"), signed(url + "\n"), signed(url, "wrong.zip"), signed(url, "game.zip", "linux"),
    { ...signed(url), expiresAt: "$D2025-01-01" },
    { signedUrls: { ...signed(url).signedUrls, surprise: {} } },
  ]) {
    const h = host({ connected: true, details: () => details(game), sign: () => reply({ ok: true, data }) });
    assert.deepEqual(await install(h), { error: "unavailable" });
    assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE/);
  }
});

test("an ambiguous signing action or a different action is never posted", async () => {
  for (const source of [signJS + ";" + signJS.replace(signer, action), js.replace("filterUserLibrary", "redeemEntitlementAction")]) {
    const h = host({
      connected: true, details: () => details(drm(1, [variant("windows", file("game.zip"))])), signJS: source,
    });
    assert.deepEqual(await install(h), { error: "failed" });
    assert.ok(!h.requests.some(req => req.method === "POST"));
    assert.ok(h.requests.filter(req => req.url.includes("/_next/")).every(req => !req.sessionId));
  }
});

test("install errors are private, bounded and leave the last good sync intact", async () => {
  for (const [response, error] of [
    [{ status: 307, headers: { location: "https://other.invalid/PRIVATE" } }, "expired"],
    [reply({ ok: false, code: "not_authenticated" }), "expired"],
    [reply({ ok: false, code: "denied" }), "unavailable"],
    [{ status: 429, body: "PRIVATE" }, "failed"],
    ["PRIVATE-NOT-FLIGHT", "failed"],
  ]) {
    const h = host({
      connected: true, details: () => details(drm(1, [variant("windows", file("game.zip"))])), sign: () => response,
    });
    h.info.last = { at: 12345, count: 12 };
    assert.deepEqual(await install(h), { error });
    assert.equal(h.requests.length, 4);
    assert.equal(h.info.last.count, 12);
    assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE/);
  }
});

test("Flight uses the first detail in document order and resolves React element props through references", async () => {
  const item = { ...group(90), entitlements: { keys: [key(1, { redeemedAt: "$D2026-11-30" })] } };
  const frame = '0:[["$","div",null,{"userLibraryItem":"$b:0:props:userLibraryItem"}],' +
    '["$","div",null,{"userLibraryItem":{"id":"PRIVATE-OTHER"}}]]\n';
  const sync = async element => {
    const flight = frame + "b:" + JSON.stringify([element]) + '\nc:{"userLibraryItem":"$d"}\nd:' + JSON.stringify(item) + "\n";
    const h = host({
      connected: true, page: () => page([group(90)]),
      details: () => "<script>self.__next_f.push(" + JSON.stringify([1, flight]) + ")</script>",
    });
    await h.sync();
    assert.doesNotMatch(JSON.stringify(h.calls), /PRIVATE/);
    return h;
  };
  const ok = await sync(["$", "$La", null, "$c"]);
  assert.equal(ok.games[0][0].storeGameId, id(1));
  for (const invalid of [["plain", "$La", null, "$c"], ["$", "$La", null, "$b:0:props"]]) {
    const bad = await sync(invalid);
    assert.equal(bad.info.issue, "incomplete");
    assert.equal(bad.games.length, 0);
  }
});

test("Flight reuses specific fields but cannot follow prototype or cyclic references", async () => {
  const h = host({ connected: true, page: () => page([
    row(1, { title: "$$10 Game" }), row(2, { userId: "$1:results:0:userId", title: "$1:results:0:title" }),
  ]) });
  await h.sync();
  assert.deepEqual(h.games[0].map(g => g.title), ["$10 Game", "$10 Game"]);
  for (const title of ["$1:results:0:title", "$1:results:0:__proto__", "$1:constructor"]) {
    const bad = host({ connected: true, page: () => page([row(1, { title })]) });
    await bad.sync();
    assert.equal(bad.info.issue, "incomplete");
    assert.equal(bad.games.length, 0);
  }
});

test("ineligible, future, empty and oversized files cannot trigger an install", async () => {
  for (const fields of [
    { revoked: true }, { unavailableBefore: "$D2099-01-01" }, { desktopAppOnly: true },
    { fileSize: 0 }, { fileSize: 128 * 1024 ** 3 + 1 },
  ]) {
    const h = host({ connected: true, details: () => details(drm(1, [variant("windows", file("game.zip", fields))])) });
    assert.deepEqual(await install(h), { error: "unavailable" });
    assert.equal(h.requests.length, 2);
  }
});

test("single Steam keys keep their 1.0 IDs when extras are music or have a different ID", async () => {
  const extra = (n, mismatch) => {
    const game = drm(n, [variant(mismatch ? "windows" : "audio", file(mismatch ? "game.zip" : "soundtrack.mp3"))]);
    game.entitlements.keys = [key(n)];
    if (mismatch) game.entitlements.downloads[0].id = id(n + 20);
    return { ...game, type: "steam", deliveryMethods: ["steam", "download"] };
  };
  const h = host({
    connected: true,
    page: () => page([extra(1, false), extra(2, true), row(3, { deliveryMethods: ["steam", "download"] })]),
    details: () => details(extra(3, false)),
  });
  await h.sync();
  assert.deepEqual(h.games[0].map(g => g.storeGameId), [1, 2, 3].map(id));
  assert.ok(h.games[0].every(g => g.installPlan.kind === "handoff"));
});

test("unreadable group and content pages warn without losing other purchases", async () => {
  const h = host({
    connected: true,
    page: () => page([row(1), group(90), row(2, { deliveryMethods: ["steam", "download"] })]),
    details: () => html,
  });
  await h.sync();
  assert.deepEqual(h.games[0].map(g => g.storeGameId), [id(1)]);
  assert.equal(h.info.last.skippedGroups, 1);
  assert.equal(h.info.last.skippedDownloads, 1);
});

test("a missing detail on a later sync cannot overwrite a mixed purchase's PC plan with its key", async () => {
  for (const keyId of [1, 20]) {
    const game = drm(1, [variant("windows", file("game.zip"))]);
    game.entitlements.keys = [key(keyId)];
    const purchase = { ...game, entitlements: { keys: game.entitlements.keys } };
    let response = details(game);
    const h = host({ connected: true, page: () => page([purchase, row(9)]), details: () => response });
    await h.sync();
    assert.equal(h.games[0].find(g => g.storeGameId === id(1)).installPlan.kind, "pc-download");
    const missingFiles = details(drm(1, [{ platform: "windows", downloadStruct: null }]));
    for (response of [{ status: 404 }, html, details(drm(1, [])), missingFiles]) {
      await h.sync();
      assert.equal(h.info.last.skippedDownloads, 1);
      assert.deepEqual(h.games.at(-1).map(g => g.storeGameId), [id(9)]);
    }
  }
});
