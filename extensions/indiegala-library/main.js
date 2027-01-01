// Heronite owns the web session. Only sync status and a purchase lookup
// index survive a restart. Download links are resolved on each install.
import { SignedOut } from "./lib/indiegala.js";
import { LOGIN_ID, newSync, syncRound, resolveDownload } from "./lib/sync.js";

// 1.0.0 captured only www cookies. Only a new web sign-in can grant the
// shared session needed by developers.indiegala.com.
const JAR_VERSION = 2;

const TEXT = {
  en: {
    about: "Sync your library, then choose Install on a game. Heronite checks for a compatible Windows or Linux ZIP when you install. Key-only items are skipped.",
    guidance: "If a download is unavailable, sync again or disconnect and sign back in. Use IndieGala for games that require GalaClient or use another format.",
    account: "Account and sign-in",
    signIn: "Sign in",
    welcome: "Sign in to IndieGala",
    instructions: "Sign in on IndieGala’s website. If the window stays open, choose My library. Heronite keeps the session.",
    signingIn: "Waiting for IndieGala…",
    cancelled: "Sign-in cancelled.",
    loginFailed: "Could not complete sign-in. Try opening the sign-in window again.",
    sync: "Sync library",
    resume: "Continue sync",
    syncing: "Reading your IndieGala library…",
    disconnect: "Disconnect",
    confirm: "Stop syncing and downloading from this account? Imported games stay in Heronite. The sign-in window may remember your session.",
    out: "Sign in to sync your IndieGala library.",
    expired: "IndieGala did not confirm your session. Sign in again.",
    ready: "Ready to check your IndieGala library.",
    busy: "A sync is already running.",
    failed: "Could not sync IndieGala. Try again later or disconnect and sign in again.",
    limited: "IndieGala is limiting requests. Try syncing again later.",
    interrupted: "Sync interrupted. Sync again to restart.",
    games: n => n + (n === 1 ? " game" : " games"),
    added: n => n + " new",
    partial: names => "Incomplete sync for " + names + ".",
    more: "More orders remain. Continue syncing from the account page.",
    showcase: "Showcase", store: "Store", bundle: "Bundles",
  },
  pt: {
    about: "Sincronize a biblioteca e selecione Instalar em um jogo. Na instalação, o Heronite procura um ZIP compatível com Windows ou Linux. Itens disponíveis apenas por chave são ignorados.",
    guidance: "Se o download não estiver disponível, sincronize de novo ou desconecte a conta e entre novamente. Use o IndieGala para jogos que exigem o GalaClient ou usam outro formato.",
    account: "Conta e login",
    signIn: "Entrar",
    welcome: "Entrar no IndieGala",
    instructions: "Entre no site do IndieGala. Se a janela continuar aberta, selecione My library. O Heronite mantém a sessão.",
    signingIn: "Aguardando o IndieGala…",
    cancelled: "Login cancelado.",
    loginFailed: "Não foi possível concluir o login. Tente abrir a janela de login novamente.",
    sync: "Sincronizar biblioteca",
    resume: "Continuar sincronização",
    syncing: "Lendo sua biblioteca do IndieGala…",
    disconnect: "Desconectar",
    confirm: "Parar de sincronizar e baixar jogos desta conta? Os jogos importados ficam no Heronite. A janela de login pode manter sua sessão.",
    out: "Entre para sincronizar sua biblioteca do IndieGala.",
    expired: "O IndieGala não confirmou sua sessão. Entre novamente.",
    ready: "Tudo pronto para verificar sua biblioteca do IndieGala.",
    busy: "Já há uma sincronização em andamento.",
    failed: "Não foi possível sincronizar o IndieGala. Tente mais tarde ou desconecte e entre novamente.",
    limited: "O IndieGala está limitando as solicitações. Tente sincronizar mais tarde.",
    interrupted: "Sincronização interrompida. Sincronize novamente para recomeçar.",
    games: n => n + (n === 1 ? " jogo" : " jogos"),
    added: n => n + (n === 1 ? " novo" : " novos"),
    partial: names => "Sincronização incompleta em " + names + ".",
    more: "Ainda há pedidos. Continue a sincronização na página da conta.",
    showcase: "Showcase", store: "Loja", bundle: "Pacotes",
  },
};

async function texts(ctx) {
  const info = await ctx.call("app.info", {}).catch(() => null);
  return info?.language?.split("-")[0] === "pt" ? TEXT.pt : TEXT.en;
}

function stamp(at, t) {
  const iso = new Date(at).toISOString();
  const date = iso.slice(0, 10);
  return (t === TEXT.pt ? date.split("-").reverse().join("/") : date) + " " + iso.slice(11, 16) + " UTC";
}

// Heronite keeps this module alive across jobs. Only aggregate numbers and
// source names cross the boundary to the surface or the status snapshot.
let pending = null;
let running = false;

function status(t, result) {
  const { reason, total, added, at, failed } = result;
  if (reason === "done" || reason === "partial") {
    const summary = [t.games(total), t.added(added), stamp(at, t)].join(" · ");
    if (reason === "done") return { tone: "success", text: summary };
    return { tone: "warning", text: summary + " · " + t.partial(failed.map(key => t[key]).join(", ")) };
  }
  if (reason === "more") return { tone: "warning", text: pending ? t.games(total) + " · " + t.more : t.interrupted };
  if (reason === "failed") return { tone: "danger", text: t.failed };
  if (reason === "out" || reason === "ready") return { tone: "muted", text: t[reason] };
  return { tone: "warning", text: t[reason] };
}

async function read(ctx) {
  const account = (await ctx.call("storage.get", { key: "account" })) ?? { reason: "out" };
  if (account.connected && account.jarVersion !== JAR_VERSION) return { connected: false, reason: "expired" };
  return account;
}

async function save(ctx, account) {
  if (!account.connected || account.reason === "ready") await ctx.call("storage.delete", { key: "purchases" });
  await ctx.call("storage.set", { key: "account", value: account.connected ? { ...account, jarVersion: JAR_VERSION } : account });
  await ctx.call("data.set", { key: "status", value: status(await texts(ctx), account) });
}

export async function onEvent({ name }, ctx) {
  if (name === "startup" || name === "settings.changed") {
    await ctx.call("data.set", { key: "status", value: status(await texts(ctx), await read(ctx)) });
  }
}

async function sync(ctx, budgetMs) {
  if (running) return { reason: "busy" };
  running = true;
  try {
    const account = await read(ctx);
    if (!account.connected) return account;
    pending ??= newSync();
    let result;
    try {
      result = await syncRound(ctx, pending, budgetMs);
    } catch {
      // Neither host errors nor HTTP bodies belong in a notification or log.
      result = { reason: "failed" };
    }
    if (result.reason !== "more") pending = null;
    await save(ctx, { connected: result.reason !== "expired", ...result });
    return result;
  } finally {
    running = false;
  }
}

export async function syncJob(_, ctx) {
  return sync(ctx, 180000);
}

export async function onResolveInstall({ storeGameId, platform }, ctx) {
  if (typeof storeGameId !== "string" || (platform !== "windows" && platform !== "linux")) return { error: "unavailable" };
  try {
    if (!(await read(ctx)).connected) return { error: "expired" };
    return await resolveDownload(ctx, storeGameId, platform) ?? { error: "unavailable" };
  } catch (e) {
    if (e instanceof SignedOut) {
      pending = null;
      await save(ctx, { connected: false, reason: "expired" }).catch(() => {});
      return { error: "expired" };
    }
    return { error: "failed" };
  }
}

export async function onCommand({ command }, ctx) {
  if (command === "open") {
    await ctx.call("app.navigate", { route: "ext:indiegala-library/account" });
    return { ok: true };
  }
  if (command !== "sync") return { ok: false };
  const result = await sync(ctx, 23000);
  const t = await texts(ctx);
  const { text, tone } = status(t, result);
  const note = { message: text, tone: tone === "muted" ? "warning" : tone };
  if (tone !== "success") note.action = { command: "open", label: t.account };
  await ctx.call("ui.notify", note);
  return { ok: true, ...result };
}

export async function onSurface({ surface, phase, state, msg }, ctx) {
  if (surface !== "account") return {};
  const s = phase === "open" || !state ? { busy: null, note: null, rounds: 0 } : { ...state };
  const effects = [];
  const t = await texts(ctx);
  let account = await read(ctx);
  function start() {
    s.busy = "sync";
    s.note = null;
    s.rounds++;
    effects.push({ effect: "startJob", job_id: "sync", handler: "syncJob", args: {} });
  }

  if (msg?.action === "signedin" && s.busy === "signin") {
    s.busy = null;
    if (msg.ok && msg.loginId === LOGIN_ID && msg.cookies !== 0) {
      pending = null;
      account = { connected: true, reason: "ready" };
      await save(ctx, account);
      start();
    } else {
      s.note = msg.cancelled ? "cancelled" : "loginFailed";
    }
  } else if (msg?.action === "job:sync" && s.busy === "sync") {
    s.busy = null;
    if (!msg.ok) s.note = "failed";
    else if (msg.result?.reason === "more" && pending && s.rounds < 50) start();
  } else if (!s.busy && !running) {
    if (msg?.action === "signin" && !account.connected) {
      s.busy = "signin";
      s.note = null;
      s.rounds = 0;
      effects.push({ effect: "authWebSignIn", login_id: LOGIN_ID, on_complete: "signedin" });
    } else if (msg?.action === "sync" && account.connected) {
      s.rounds = 0;
      start();
    } else if (msg?.action === "disconnect" && account.connected) {
      // Heronite owns the session. Stop using it until another explicit login.
      pending = null;
      account = { connected: false, reason: "out" };
      s.note = null;
      await save(ctx, account);
    }
  }

  const body = [{ type: "text", text: t.about, tone: "muted", size: "sm" }];
  if (s.note) body.push({ type: "banner", text: t[s.note], tone: "warning" });
  else if (!s.busy && account.reason !== "out") body.push({ type: "banner", ...status(t, account) });
  if (s.busy) body.push({ type: "progress", label: s.busy === "signin" ? t.signingIn : t.syncing, indeterminate: true });
  if (account.connected) {
    body.push({ type: "text", text: t.guidance, tone: "muted", size: "sm" });
    if (account.counts) {
      body.push({
        type: "row", gap: "loose", wrap: true,
        children: ["showcase", "store", "bundle"].map(key => ({ type: "stat", label: t[key], value: String(account.counts[key]) })),
      });
    }
    body.push({
      type: "row", wrap: true,
      children: [
        { type: "button", label: pending ? t.resume : t.sync, variant: "primary", icon: "sync", action: "sync", disabled: !!s.busy },
        { type: "button", label: t.disconnect, variant: "ghost", icon: "log-out", action: "disconnect", confirm: t.confirm, disabled: !!s.busy },
      ],
    });
  } else if (!s.busy) {
    body.push({ type: "empty", title: t.welcome, detail: t.instructions, action: "signin", actionLabel: t.signIn, icon: "log-in" });
  }
  return { surface: { kind: "page", title: "IndieGala", body }, effects, state: s };
}
