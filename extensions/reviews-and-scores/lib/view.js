import { scores, band } from "./scores.js";

const muted = text => ({ type: "text", text, size: "sm", tone: "muted" });
const row = (...children) => ({ type: "row", wrap: true, children });
const badge = (text, n) => ({ type: "badge", text, tone: n >= 75 ? "success" : n >= 50 ? "warning" : "danger" });
const button = (action, label, icon, disabled = false) => ({ type: "button", action, label, icon, disabled });
const number = (n, pt) => String(n).replace(".", pt ? "," : ".");
const names = { steam: "Steam", recent: "Steam", metacritic: "Metacritic", gog: "GOG", epic: "Epic Games", igdb: "IGDB" };

const labels = {
  "Overwhelmingly Positive": "Extremamente positivas", "Very Positive": "Muito positivas",
  "Mostly Positive": "Ligeiramente positivas", Positive: "Positivas", Mixed: "Neutras",
  "Mostly Negative": "Ligeiramente negativas", Negative: "Negativas",
  "Very Negative": "Muito negativas", "Overwhelmingly Negative": "Extremamente negativas",
};

function review(r, pt, critic) {
  const score = r.scale ? number(Math.round(r.score * r.scale) / 100, pt) + "/" + r.scale : Math.round(r.score) + (r.percent ? "%" : "");
  const label = r.label ? (pt && labels[r.label]) || r.label : band(r.score, pt);
  const tone = r.score >= 75 ? "success" : r.score >= 50 ? "warning" : "danger";
  const source = critic ? r.name + (pt ? " · Crítica" : " · Critics")
    : r.recent ? (pt ? "Steam · Últimos 30 dias" : "Steam · Last 30 days")
    : r.percent ? (pt ? "Steam · Geral" : "Steam · All time")
    : r.name + (pt ? " · Jogadores" : " · Players");
  return { type: "stat", label: source, value: score, detail: label, tone };
}

function reviewLink(r, pt) {
  const count = r.count ? String(r.count).replace(/\B(?=(\d{3})+(?!\d))/g, pt ? "." : ",") : null;
  const label = count ? r.name + " · " + count + (pt ? " avaliações" : " reviews") : r.name;
  return r.url ? { type: "link", url: r.url, icon: "external-link", label } : muted(label);
}

export function widget(s) {
  const pt = s.opts.pt;
  const pending = !!s.pending?.length;
  const body = [];
  const actions = [
    button("link", pt ? "Vincular fontes" : "Link sources", "link", pending),
    button("refresh", pt ? "Atualizar" : "Refresh", "refresh", pending),
  ];
  const { critics, players } = scores(s);
  const rows = [...critics, ...players];
  const criticStats = critics.map(r => review(r, pt, true));
  const playerStats = players.map(r => review(r, pt, false));
  if (s.target === "drawer" && critics.length && players.length) body.push(row(...criticStats), row(...playerStats));
  else if (rows.length) body.push(row(...criticStats, ...playerStats));
  const links = rows.filter(r => r.url || r.count);
  if (links.length) body.push(row(...links.map(r => reviewLink(r, pt))));
  if (pending) body.push(muted(pt ? "Buscando avaliações…" : "Checking reviews…"));
  else if (s.failed.length) {
    const failed = [...new Set(s.failed.map(k => names[k]))].join(", ");
    body.push(muted((pt ? "Falha ao atualizar " : "Could not update ") + failed + "."));
  } else if (!body.length) {
    body.push(muted(pt ? "Sem avaliações. Vincule uma fonte pelo botão acima." : "No reviews yet. Link a source above."));
  }
  const title = pt ? "Minha nota" : "My score";
  const personal = [{ type: "text", text: title, bold: true }];
  if (s.mine != null) personal.push(badge(number(s.mine / 10, pt) + "/10", s.mine), { ...button("clear", pt ? "Limpar" : "Clear", "x"), variant: "ghost" });
  body.push({ type: "divider" }, row(...personal), {
    type: "segmented", name: "rating", onChange: "rate",
    value: s.mine == null ? undefined : String(s.mine / 10),
    options: Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
  });
  if (s.warning) body.push(muted(s.warning));
  return { kind: "widget", body, actions };
}

export function scanDialog(state, effects = []) {
  const { opts: { pt }, started, done, checked, failed } = state.batch;
  const title = pt ? "Avaliações da coleção" : "Collection reviews";
  const body = [];
  const footer = [button("stop", started && !done ? (pt ? "Parar" : "Stop") : (pt ? "Fechar" : "Close"), "x")];
  if (!started) {
    body.push({ type: "text", text: pt
      ? "Buscar avaliações ausentes e desatualizadas da coleção? Apenas os IDs dos jogos serão enviados às fontes ativadas."
      : "Fetch missing and outdated reviews for the collection? Only game IDs are sent to enabled sources." });
    footer.push({ ...button("continue", pt ? "Buscar" : "Fetch", "refresh"), variant: "primary" });
  } else {
    if (!done) body.push({ type: "progress", indeterminate: true });
    body.push({ type: "text", text: (pt ? "Jogos consultados · " : "Games checked · ") + checked });
    if (failed) body.push(muted((pt ? "Com falhas · " : "With errors · ") + failed));
    if (done) body.push(muted(pt ? "Busca concluída." : "Finished checking the collection."));
  }
  return { surface: { kind: "dialog", title, body, footer }, state, effects };
}
