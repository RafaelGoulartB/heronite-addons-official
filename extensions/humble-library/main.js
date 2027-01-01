import { LibraryScan, SyncError } from "./lib/library.js";

const TEXT = {
  en: {
    intro: "Sign in on Humble Bundle’s website to sync games from the Purchased tab. Heronite keeps your sign-in private.",
    scope: "Lists game purchases and identifiable DRM-free games. Some Choice games and downloads may be missing. Manage keys and downloads on Humble Bundle.",
    signIn: "Sign in to Humble Bundle",
    signInButton: "Sign in",
    waiting: "Waiting for sign-in…",
    cancelled: "Sign-in cancelled.",
    loginFailed: "Could not complete sign-in. Try again.",
    disconnected: "Sign in to sync your Humble Bundle games.",
    ready: "Signed in. Ready to sync.",
    disconnect: "Disconnect",
    confirm: "Stop syncing this account? Your games stay in Heronite. The sign-in window may remember your account.",
    sync: "Sync library",
    syncing: "Reading purchases…",
    progress: (n, total) => n + " of " + total + " purchases checked…",
    synced: n => n === 1 ? "1 game synced" : n + " games synced",
    skippedGroups: n => n === 1 ? "1 purchase group skipped" : n + " purchase groups skipped",
    last: "Last sync",
    done: "Done",
    failed: "Could not sync Humble Bundle. Try again later.",
    expired: "Sign in to Humble Bundle again to sync your games.",
    incomplete: "Humble Bundle returned an incomplete or changed list. No games were added. Try again later.",
    limited: "Humble Bundle is limiting requests. Wait a few minutes before syncing again.",
    large: "This library exceeds the sync limit of 20,000 purchases or 5,000 games.",
    busy: "Another sync is in progress.",
  },
  pt: {
    intro: "Entre no site do Humble Bundle para sincronizar os jogos da aba Purchased. O Heronite mantém seu login em sigilo.",
    scope: "Lista jogos comprados e jogos sem DRM identificáveis. Alguns jogos do Choice e downloads podem ficar de fora. Gerencie chaves e downloads no Humble Bundle.",
    signIn: "Entrar no Humble Bundle",
    signInButton: "Entrar",
    waiting: "Aguardando o login…",
    cancelled: "Login cancelado.",
    loginFailed: "Não foi possível concluir o login. Tente novamente.",
    disconnected: "Entre para sincronizar seus jogos do Humble Bundle.",
    ready: "Login concluído. Já é possível sincronizar.",
    disconnect: "Desconectar",
    confirm: "Parar de sincronizar esta conta? Os jogos continuam no Heronite. A janela de login pode lembrar sua conta.",
    sync: "Sincronizar biblioteca",
    syncing: "Lendo compras…",
    progress: (n, total) => n + " de " + total + " compras verificadas…",
    synced: n => n === 1 ? "1 jogo sincronizado" : n + " jogos sincronizados",
    skippedGroups: n => n === 1 ? "1 grupo de compras ignorado" : n + " grupos de compras ignorados",
    last: "Última sincronização",
    done: "Concluir",
    failed: "Não foi possível sincronizar o Humble Bundle. Tente mais tarde.",
    expired: "Entre novamente no Humble Bundle para sincronizar seus jogos.",
    incomplete: "O Humble Bundle retornou uma lista incompleta ou alterada. Nenhum jogo foi adicionado. Tente mais tarde.",
    limited: "O Humble Bundle está limitando as consultas. Aguarde alguns minutos antes de sincronizar novamente.",
    large: "A biblioteca excede o limite de 20.000 compras ou 5.000 jogos por sincronização.",
    busy: "Já há uma sincronização em andamento.",
  },
};

async function texts(ctx) {
  return (await ctx.call("app.info")).language?.startsWith("pt") ? TEXT.pt : TEXT.en;
}

// Only the connection flag, last result (count and UTC time) and a fixed
// error code persist. Never include provider data or errors in UI or logs.
const account = async ctx => (await ctx.call("storage.get", { key: "account" })) ?? {};

function summary(t, last) {
  const iso = new Date(last.at).toISOString();
  const date = iso.slice(0, 10);
  const day = t === TEXT.pt ? date.split("-").reverse().join("/") : date;
  const skipped = last.skippedGroups ? " · " + t.skippedGroups(last.skippedGroups) : "";
  return t.synced(last.count) + skipped + " · " + day + " " + iso.slice(11, 16) + " UTC";
}

function status(t, info) {
  if (info.issue) return { tone: "warning", text: t[info.issue] };
  if (!info.connected) return { tone: "muted", text: t.disconnected };
  if (!info.last) return { tone: "neutral", text: t.ready };
  return { tone: info.last.skippedGroups ? "warning" : "success", text: summary(t, info.last) };
}

async function publish(ctx, info) {
  const value = status(await texts(ctx), info);
  await ctx.call("data.set", { key: "status", value });
}

async function save(ctx, info) {
  await ctx.call("storage.set", { key: "account", value: info });
  await publish(ctx, info);
}

export async function onEvent({ name }, ctx) {
  if (name === "startup" || name === "settings.changed") await publish(ctx, await account(ctx));
}

export async function onCommand({ command }, ctx) {
  if (command === "open") await ctx.call("app.navigate", { route: "ext:humble-library/account" });
  else if (command === "sync") await ctx.call("ui.openSurface", { surface: "sync" });
  else return { ok: false };
  return { ok: true };
}

// Each continuation gets a fresh network budget. Keep the unfinished scan
// only in this extension process, never in the surface or on disk.
let pending;
let running = false;
let serial = 0;

export async function syncJob({ serial }, ctx) {
  const scan = pending;
  if (!scan || scan.serial !== serial || running) return { issue: "busy" };
  running = true;
  try {
    const info = scan.afterLogin ? {} : await account(ctx);
    if (!scan.afterLogin && !info.connected) return { issue: "expired" };
    let count = 0;
    try {
      const complete = await scan.batch(ctx);
      if (scan.games.length > 5000) throw new SyncError("large");
      if (!complete) return { more: true, read: scan.seen.size, total: scan.total };
      if (scan.games.length) {
        const result = await ctx.call("store.sync", { games: scan.games });
        count = result.added + result.updated;
      }
    } catch (error) {
      pending = null;
      const issue = error instanceof SyncError ? error.message : "failed";
      const connected = issue !== "expired" && Boolean(info.connected || scan.verified);
      await save(ctx, { ...info, connected, issue });
      return { issue };
    }
    pending = null;
    await save(ctx, { connected: true, last: { at: Date.now(), count, skippedGroups: scan.skippedGroups } });
    return { count };
  } catch {
    pending = null;
    return { issue: "failed" };
  } finally {
    running = false;
  }
}

function start(state, effects, afterLogin = false) {
  if (running) return { issue: "busy" };
  if (!state.busy) {
    pending = new LibraryScan();
    pending.serial = ++serial;
    pending.afterLogin = afterLogin;
    state = { serial, busy: "sync" };
  }
  effects.push({ effect: "startJob", job_id: "sync", handler: "syncJob", args: { serial: state.serial } });
  return state;
}

export async function onSurface({ surface, phase, state, msg }, ctx) {
  const dialog = surface === "sync";
  if (!dialog && surface !== "account") return {};
  const t = await texts(ctx);
  let info = await account(ctx);
  let next = phase === "open" ? {} : { ...state };
  const action = msg?.action;
  const effects = [];

  if (action === "done") return { effects: [{ effect: "close" }] };
  if (next.busy === "login" && action === "signedin") {
    if (msg.ok) {
      // A completed redirect alone does not confirm authentication.
      next = start({}, effects, true);
    } else {
      next = { issue: msg.cancelled ? "cancelled" : "loginFailed" };
    }
  } else if (next.busy === "sync" && action === "job:sync") {
    const result = msg.ok && msg.result;
    if (result?.more) next = start({ ...next, read: result.read, total: result.total }, effects);
    else next = { issue: result ? result.issue : "failed" };
  } else if (!next.busy) {
    if (info.connected && (action === "sync" || (dialog && phase === "open"))) {
      next = start({}, effects);
    } else if (action === "signin" || action === "disconnect") {
      if (running) next = { issue: "busy" };
      else {
        pending = null;
        if (action === "signin") {
          next = { busy: "login" };
          effects.push({ effect: "authWebSignIn", login_id: "humble", on_complete: "signedin" });
        } else {
          // There is no script API to clear Heronite's sealed web session.
          // Require a new interactive sign-in before using it again.
          info = { connected: false };
          await save(ctx, info);
          next = {};
        }
      }
    }
  }

  const body = [];
  const footer = [];
  const issue = next.issue ?? info.issue;
  if (next.busy) {
    const label = next.busy === "login" ? t.waiting : next.total ? t.progress(next.read, next.total) : t.syncing;
    body.push({ type: "progress", label, indeterminate: true });
  } else {
    if (issue) body.push({ type: "banner", tone: "warning", text: t[issue] });
    if (!info.connected) {
      body.push({ type: "empty", title: t.signIn, detail: t.intro, icon: "log-in", actionLabel: t.signInButton, action: "signin" });
    } else {
      if (info.last) body.push({ type: "section", title: t.last, children: [{ type: "text", text: summary(t, info.last) }] });
      else if (!issue) body.push({ type: "text", text: t.ready });
      const buttons = [];
      if (!dialog || issue) buttons.push({ type: "button", label: t.sync, icon: "sync", variant: "primary", action: "sync" });
      if (!dialog) buttons.push({ type: "button", label: t.disconnect, icon: "log-out", variant: "ghost", action: "disconnect", confirm: t.confirm });
      if (buttons.length) body.push({ type: "row", wrap: true, children: buttons });
    }
    if (dialog) footer.push({ type: "button", label: t.done, variant: "primary", action: "done" });
  }
  body.push({ type: "text", text: t.scope, tone: "muted", size: "sm" });
  const frame = { kind: dialog ? "dialog" : "page", title: "Humble Bundle", body };
  if (dialog) frame.footer = footer;
  return { surface: frame, state: next, effects };
}
