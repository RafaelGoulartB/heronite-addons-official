import { LibraryScan } from "./lib/library.js";
import { LIBRARY, SITE, SyncError } from "./lib/humble.js";
import { resolveDownload } from "./lib/downloads.js";

const TEXT = {
  en: {
    intro: "Sign in on Humble Bundle’s website to sync purchases and Choice games. Heronite keeps your sign-in private.",
    scope: "Install supported DRM-free games for Windows and Linux. Choose games and manage keys on Humble. An available Choice option is still unclaimed. A revealed key does not confirm activation.",
    library: "Manage keys and downloads",
    purchases: "Order history",
    choice: "Manage Choice",
    manage: "Open Humble",
    download: "Download on Humble",
    revealed: "Key revealed",
    unrevealed: "Key not revealed",
    redeemed: "Redeemed",
    pending: "Pending",
    eligible: "Not selected",
    outOfStock: "Out of stock",
    unavailable: "Unavailable",
    keyExpired: "Key expired",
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
    details: (n, total) => n + " of " + total + " detail pages checked…",
    synced: n => n === 1 ? "1 game synced" : n + " games synced",
    choices: n => n === 1 ? "1 unselected Choice option" : n + " unselected Choice options",
    expiredKeys: n => n === 1 ? "1 expired key" : n + " expired keys",
    skippedGroups: n => n === 1 ? "1 incomplete purchase group" : n + " incomplete purchase groups",
    skippedDownloads: n => n === 1 ? "1 download skipped" : n + " downloads skipped",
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
    intro: "Entre no site do Humble Bundle para sincronizar compras e jogos do Choice. O Heronite mantém seu login em sigilo.",
    scope: "Instale jogos sem DRM compatíveis com Windows e Linux. Escolha jogos e gerencie chaves no Humble. Uma opção disponível no Choice ainda não foi resgatada. Uma chave revelada não confirma a ativação.",
    library: "Gerenciar chaves e downloads",
    purchases: "Histórico de compras",
    choice: "Gerenciar o Choice",
    manage: "Abrir Humble",
    download: "Baixar no Humble",
    revealed: "Chave revelada",
    unrevealed: "Chave não revelada",
    redeemed: "Resgatado",
    pending: "Pendente",
    eligible: "Não selecionado",
    outOfStock: "Sem estoque",
    unavailable: "Indisponível",
    keyExpired: "Chave expirada",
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
    details: (n, total) => n + " de " + total + " páginas de detalhes verificadas…",
    synced: n => n === 1 ? "1 jogo sincronizado" : n + " jogos sincronizados",
    choices: n => n === 1 ? "1 opção do Choice não selecionada" : n + " opções do Choice não selecionadas",
    expiredKeys: n => n === 1 ? "1 chave expirada" : n + " chaves expiradas",
    skippedGroups: n => n === 1 ? "1 grupo de compras incompleto" : n + " grupos de compras incompletos",
    skippedDownloads: n => n === 1 ? "1 download ignorado" : n + " downloads ignorados",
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

// Only the connection flag, last result (counts and UTC time) and a fixed
// error code persist. Never include provider data or errors in UI or logs.
const account = async ctx => (await ctx.call("storage.get", { key: "account" })) ?? {};

export async function onResolveInstall({ storeGameId, platform }, ctx) {
  try {
    if (!(await account(ctx)).connected) return { error: "expired" };
    return await resolveDownload(storeGameId, platform, ctx);
  } catch (error) {
    return { error: error instanceof SyncError && error.message === "expired" ? "expired" : "failed" };
  }
}

function summary(t, last) {
  const iso = new Date(last.at).toISOString();
  const date = iso.slice(0, 10);
  const day = t === TEXT.pt ? date.split("-").reverse().join("/") : date;
  const parts = [t.synced(last.count)];
  if (last.choices) parts.push(t.choices(last.choices));
  if (last.expiredKeys) parts.push(t.expiredKeys(last.expiredKeys));
  if (last.skippedGroups) parts.push(t.skippedGroups(last.skippedGroups));
  if (last.skippedDownloads) parts.push(t.skippedDownloads(last.skippedDownloads));
  parts.push(day + " " + iso.slice(11, 16) + " UTC");
  return parts.join(" · ");
}

function status(t, info) {
  if (info.issue) return { tone: "warning", text: t[info.issue] };
  if (!info.connected) return { tone: "muted", text: t.disconnected };
  if (!info.last) return { tone: "neutral", text: t.ready };
  return { tone: info.last.skippedGroups || info.last.skippedDownloads ? "warning" : "success", text: summary(t, info.last) };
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
      if (!complete) {
        if (scan.seen.size === scan.total) return { more: true, details: true, read: scan.checked, total: scan.details.length };
        return { more: true, read: scan.seen.size, total: scan.total };
      }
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
    const choices = scan.games.filter(g => g.extra?.choice && g.extra.keyState === "eligible").length;
    const expiredKeys = scan.games.filter(g => g.extra?.keyState === "expired").length;
    const { skippedGroups, skippedDownloads } = scan;
    await save(ctx, { connected: true, last: { at: Date.now(), count, choices, expiredKeys, skippedGroups, skippedDownloads } });
    return { count };
  } catch {
    pending = null;
    return { issue: "failed" };
  } finally {
    running = false;
  }
}

function start(state, effects, t, afterLogin = false) {
  if (running) return { issue: "busy" };
  if (!state.busy) {
    pending = new LibraryScan(t);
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
      next = start({}, effects, t, true);
    } else {
      next = { issue: msg.cancelled ? "cancelled" : "loginFailed" };
    }
  } else if (next.busy === "sync" && action === "job:sync") {
    const result = msg.ok && msg.result;
    if (result?.more) next = start({ ...next, details: result.details, read: result.read, total: result.total }, effects, t);
    else next = { issue: result ? result.issue : "failed" };
  } else if (!next.busy) {
    if (info.connected && (action === "sync" || (dialog && phase === "open"))) {
      next = start({}, effects, t);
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
    const progress = next.details ? t.details : t.progress;
    const label = next.busy === "login" ? t.waiting : next.total ? progress(next.read, next.total) : t.syncing;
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
      if (!dialog) {
        for (const [label, url] of [[t.library, LIBRARY], [t.purchases, SITE + "/home/purchases"], [t.choice, SITE + "/membership/home"]]) {
          body.push({ type: "link", label, url, icon: "external-link" });
        }
      }
    }
    if (dialog) footer.push({ type: "button", label: t.done, variant: "primary", action: "done" });
  }
  body.push({ type: "text", text: t.scope, tone: "muted", size: "sm" });
  const frame = { kind: dialog ? "dialog" : "page", title: "Humble Bundle", body };
  if (dialog) frame.footer = footer;
  return { surface: frame, state: next, effects };
}
