import { gamesUrl } from "./exophase.js";
import { discard, scanner } from "./scan.js";

const platforms = { android: "Android", nintendo_switch: "Switch", nintendo_switch2: "Switch 2" };
const duration = m => m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : "");
const date = (iso, pt) => pt && iso ? iso.split("-").reverse().join("/") : iso;
const portuguese = async ctx => (await ctx.call("app.info", {})).language?.startsWith("pt");
const close = () => ({ effects: [{ effect: "close" }] });
const job = (handler, args) => ({ effect: "startJob", job_id: handler, handler, args });

async function publishStatus(ctx, last) {
  const pt = await portuguese(ctx);
  let value = { tone: "muted", text: pt
    ? "Confira os jogos de um perfil público do Exophase ou de um arquivo JSON antes de importar."
    : "Preview games from a public Exophase profile or a saved JSON file." };
  const at = Number.isSafeInteger(last?.at) ? new Date(last.at) : null;
  if (Number.isFinite(at?.getTime()) &&
      [last.added, last.updated, last.skipped].every(n => Number.isSafeInteger(n) && n >= 0)) {
    const iso = at.toISOString();
    const when = date(iso.slice(0, 10), pt) + " " + iso.slice(11, 16) + " UTC";
    const count = (n, en, br) => n + " " + (pt ? br + (n === 1 ? "" : "s") : en);
    const parts = [pt ? "Última importação" : "Last import", when,
      count(last.added, "added", "adicionado"), count(last.updated, "updated", "atualizado")];
    if (last.skipped) parts.push(count(last.skipped, "skipped", "ignorado"));
    value = { tone: "success", text: parts.join(" · ") };
  }
  await ctx.call("data.set", { key: "status", value });
}

function problem(code, pt) {
  const message = {
    invalid: ["Enter an Exophase username, profile URL, personal game link or numeric player ID.",
      "Insira o nome de usuário, o endereço do perfil, o link pessoal de um jogo ou o ID numérico do Exophase."],
    profile: ["Exophase did not show this profile. Try a personal game link or the player ID at the end of that link.",
      "O Exophase não mostrou este perfil. Use o link pessoal de um jogo ou o ID de jogador no fim do link."],
    response: ["Exophase did not return a games list. Check your player ID and that your activity is public.",
      "O Exophase não retornou uma lista de jogos. Verifique o ID e se sua atividade é pública."],
    blocked: ["Exophase needs a browser check. Try again later or choose a saved JSON list.",
      "O Exophase pediu verificação no navegador. Tente mais tarde ou escolha uma lista salva em JSON."],
    limited: ["Exophase has paused requests. Wait a few minutes before trying again.",
      "O Exophase pausou as consultas. Aguarde alguns minutos antes de tentar novamente."],
    repeat: ["Exophase repeated a page. Try again later to get a complete list.",
      "O Exophase repetiu uma página. Tente mais tarde para obter a lista completa."],
    file: ["Choose an Exophase games JSON file of up to 4 MiB.",
      "Escolha um arquivo JSON do Exophase com uma lista de jogos de até 4 MiB."],
    limit: ["The list is too large. Use the extension filters or import smaller JSON lists.",
      "A lista é grande demais. Use os filtros da extensão ou importe listas JSON menores."],
    storage: ["Could not save the preview. Check available space or try a smaller list.",
      "Não foi possível salvar a prévia. Verifique o espaço disponível ou tente uma lista menor."],
    expired: ["This preview is no longer available. Read your games again.",
      "Esta prévia expirou. Consulte seus jogos novamente."],
    write: ["Heronite could not save the games. Check your library and try again.",
      "O Heronite não conseguiu salvar os jogos. Confira a biblioteca e tente de novo."],
    network: ["Could not reach Exophase. Check your connection or choose a saved JSON list.",
      "Não foi possível acessar o Exophase. Verifique sua conexão ou escolha uma lista salva em JSON."],
  };
  return (Object.hasOwn(message, code) ? message[code] : message.network)[pt ? 1 : 0];
}

function frame(store, state, effects = []) {
  const { pt, input, saved, error, busy, review, result } = state;
  const origin = store.environment === "android" ? "do Google Play" : "da Nintendo";
  const title = pt ? "Importar jogos " + origin : "Import " + store.name + " games";
  const body = [], footer = [];
  const button = (action, label, variant, icon) => ({ type: "button", action, label, variant, icon });
  const note = text => body.push({ type: "text", text, size: "sm", tone: "muted" });
  const stat = (label, value) => ({ type: "stat", label, value: String(value) });
  if (busy) {
    const label = busy === "addGames" ? (pt ? "Salvando jogos…" : "Saving games…") :
      state.next && !state.fromFile ? (pt ? "Lendo a página " + state.next + "…" : "Reading page " + state.next + "…") :
      (pt ? "Lendo jogos…" : "Reading games…");
    body.push({ type: "progress", label, indeterminate: true });
    if (state.next) note((pt ? "Jogos encontrados até agora · " : "Games found so far · ") + state.found);
    if (busy === "readGames") footer.push(button("cancel", pt ? "Cancelar" : "Cancel", "ghost"));
  } else if (result) {
    body.push({ type: "banner", tone: "success", icon: "check-circle",
      text: pt ? "Sincronização concluída." : "Sync complete." });
    const counts = [stat(pt ? "Adicionados" : "Added", result.added), stat(pt ? "Atualizados" : "Updated", result.updated)];
    if (result.skipped) counts.push(stat(pt ? "Ignorados" : "Skipped", result.skipped));
    body.push({ type: "row", wrap: true, gap: "loose", children: counts });
    note(pt ? "Use o filtro de loja para ver os jogos " + origin + " na coleção."
      : "Use the store filter to see " + store.name + " games in your collection.");
    footer.push(button("cancel", pt ? "Concluir" : "Done", "primary", "check"));
  } else if (review) {
    const stats = [stat(pt ? "Jogos" : "Games", review.count)];
    if (review.minutes) stats.push(stat(pt ? "Tempo de jogo" : "Play time", duration(review.minutes)));
    if (review.filtered) stats.push(stat(pt ? "Filtrados" : "Filtered out", review.filtered));
    body.push({ type: "row", gap: "loose", wrap: true, children: stats });
    body.push({ type: "list", items: review.sample.map((g, i) => ({
      id: String(i), title: g.title, icon: "gamepad", badge: platforms[g.platform],
      subtitle: [g.minutes ? duration(g.minutes) : "", date(g.last, pt)].filter(Boolean).join(" · ") || undefined,
    })) });
    if (review.count > review.sample.length) note(pt ? "Amostra dos primeiros 5 jogos." : "Showing the first 5 games.");
    note(pt ? "O Heronite adiciona ou atualiza esses jogos sem remover os demais. Eles continuam no dispositivo original."
      : "Heronite adds or updates these games and leaves the rest alone. Play them on their original device.");
    footer.push(button("back", pt ? "Voltar" : "Back", "ghost", "arrow-left"),
      button("add", pt ? "Importar" : "Import", "primary", "download"));
  } else {
    if (error) body.push({ type: "banner", tone: "warning", text: problem(error, pt) });
    if (state.empty) body.push({ type: "banner", tone: "warning",
      text: pt ? "Nenhum jogo encontrado. Confira a plataforma, os filtros e a atividade no Exophase."
        : "No games found. Check the platform, extension filters and activity on Exophase." });
    const platform = store.environment === "android" ? "Google Play" : "Switch";
    body.push({ type: "text", text: pt ?
      "No seu perfil público do Exophase, copie o link de um jogo " + (platform === "Switch" ? "de Switch" : origin) +
        ". Procure um link que termine com seu ID de jogador, como #12345." :
      "Copy a " + platform + " game link from your public Exophase profile. Look for your player ID at the end, like #12345." });
    body.push({ type: "search", id: "profile", name: "input", value: input, onSubmit: "read",
      placeholder: pt ? "Link, nome de usuário ou ID do Exophase" : "Exophase link, username or player ID" });
    const links = [{ type: "link", label: pt ? "Abrir Exophase" : "Open Exophase", url: "https://www.exophase.com/", icon: "external-link" }];
    if (saved) links.push(button("forget", pt ? "Esquecer ID" : "Forget ID", "ghost", "x"));
    if (error === "blocked" && state.player) links.push({ type: "link", icon: "external-link",
      label: pt ? "Abrir primeira página em JSON" : "Open first page as JSON", url: gamesUrl(state.player, store.environment, 1) });
    body.push({ type: "row", wrap: true, children: links });
    note(pt ? "A prévia mostra os jogos antes da importação. Nenhuma senha é necessária."
      : "Review your games before adding them. No password is needed.");
    footer.push(button("file", pt ? "Escolher JSON…" : "Choose JSON…", "secondary", "file"),
      button("read", pt ? "Ver prévia" : "Preview games", "primary", "search"));
  }
  return { state, effects, surface: { kind: "dialog", width: "normal", title, body, footer } };
}

export function importer(store) {
  const scan = scanner(store);
  async function onEvent({ name }, ctx) {
    if (name === "startup") await publishStatus(ctx, await ctx.call("storage.get", { key: "lastImport" }));
  }

  async function addGames(args, ctx) {
    const result = await scan.addGames(args, ctx);
    if (result.error) return result;
    // Only the completed job records a summary, even if the dialog has closed.
    // Neither storage nor publication failures can undo a successful sync.
    const { added, updated, skipped } = result;
    const last = { at: Date.now(), added, updated, skipped };
    await ctx.call("storage.set", { key: "lastImport", value: last }).catch(() => {});
    await publishStatus(ctx, last).catch(() => {});
    return result;
  }

  async function onCommand({ command }, ctx) {
    if (command === "import") await ctx.call("ui.openSurface", { surface: "import" });
  }

  async function onSurface({ surface, phase, state, msg }, ctx) {
    if (surface !== "import") return {};
    if (phase === "open") {
      scan.cancel();
      await discard(ctx);
      const saved = await ctx.call("storage.get", { key: "player" });
      const pt = await portuguese(ctx);
      return frame(store, { pt, saved, input: saved || "" });
    }
    const { pt, saved } = state;
    // Submit sends value, a click sends values. Keep spaces while the user types.
    const value = msg.values?.input ?? msg.value ?? state.input ?? "";
    const chars = Array.from(value.slice(0, 602).replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, " "));
    if (chars.length > 300 && ["input", "read"].includes(msg.action)) {
      return frame(store, { pt, saved, input: "", error: "invalid" });
    }
    const input = chars.slice(0, 300).join("");
    const form = { pt, saved, input };
    const start = (handler, args, found) =>
      frame(store, { ...form, busy: handler, next: args.next, token: args.token, found,
        fromFile: !!args.handle || state.fromFile }, [job(handler, args)]);
    if (msg.action === "cancel") {
      scan.cancel();
      return close();
    }
    if (state.busy) {
      if (msg.action !== "job:" + state.busy) return {};
      const result = msg.ok && msg.result;
      const error = result?.error || (!result && (state.busy === "addGames" ? "write" : state.fromFile ? "file" : "network"));
      if (error) return frame(store, { ...form, error, player: result?.player });
      if (state.busy === "addGames") return frame(store, { pt, result });
      if (result.next) return start("readGames", { token: state.token, next: result.next }, result.found);
      return frame(store, result.count ? { ...form, review: result } : { ...form, empty: true });
    }
    if (state.review) {
      const { token, player, count } = state.review;
      if (msg.action === "add") return start("addGames", { token, player, count });
      if (msg.action !== "back") return {};
      await discard(ctx, token);
      return frame(store, form);
    }
    if (msg.action === "input") return frame(store, form);
    if (msg.action === "forget") {
      await ctx.call("storage.delete", { key: "player" });
      return frame(store, { pt, input: "" });
    }
    if (msg.action === "file") return frame(store, form, [{ effect: "pickFile", pick_id: "games", filters: ["json"], on_result: "picked" }]);
    if (msg.action === "picked" && !msg.handleId) return frame(store, { ...form, error: msg.cancelled ? null : "file" });
    if (msg.action === "read" || msg.action === "picked") {
      const token = Date.now().toString(36) + Math.random().toString(36).slice(2);
      return start("readGames", { token, input, handle: msg.handleId });
    }
    return {};
  }
  return { onEvent, onCommand, onSurface, readGames: scan.readGames, addGames };
}
