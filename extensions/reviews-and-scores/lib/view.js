import { scores, band } from "./scores.js";

const muted = text => ({ type: "text", text, size: "sm", tone: "muted" });
const row = (...children) => ({ type: "row", children });
const tight = (...children) => ({ ...row(...children), gap: "tight" });
const stack = (...children) => ({ type: "stack", gap: "tight", children });
const bold = text => ({ type: "text", text, bold: true });
const icon = (name, preferred) => ({ type: "icon", name, preferred, size: "sm", tone: "muted" });
const tone = n => n >= 75 ? "success" : n >= 50 ? "warning" : "danger";
const badge = (text, n) => ({ type: "badge", size: "lg", text, tone: n == null ? "muted" : tone(n) });
const button = (action, label, icon, disabled = false) => ({ type: "button", action, label, icon, disabled });
const number = (n, pt) => String(n).replace(".", pt ? "," : ".");
const names = { steam: "Steam", recent: "Steam", metacritic: "Metacritic", gog: "GOG", epic: "Epic Games", igdb: "IGDB" };

const labels = {
  "Overwhelmingly Positive": "Extremamente positivas", "Very Positive": "Muito positivas",
  "Mostly Positive": "Ligeiramente positivas", Positive: "Positivas", Mixed: "Neutras",
  "Mostly Negative": "Ligeiramente negativas", Negative: "Negativas",
  "Very Negative": "Muito negativas", "Overwhelmingly Negative": "Extremamente negativas",
};

const symbols = {
  steam: "brand-steam", metacritic: "brand-metacritic", igdb: "brand-igdb",
  gog: "brand-gog", epic: "brand-epic-games", manual: "edit", library: "library",
};

function review(r, pt, critic) {
  const score = r.scale ? number(Math.round(r.score * r.scale) / 100, pt) + "/" + r.scale : Math.round(r.score) + (r.percent ? "%" : "");
  const verdict = r.label ? (pt && labels[r.label]) || r.label : band(r.score, pt);
  const period = r.recent ? (pt ? "Últimos 30 dias" : "Last 30 days") : (pt ? "Geral" : "All time");
  const title = r.percent ? period + " – " + verdict : verdict;
  const detail = [];
  if (r.count) {
    const count = String(r.count).replace(/\B(?=(\d{3})+(?!\d))/g, pt ? "." : ",");
    const unit = r.count === 1 ? (pt ? "avaliação" : "review") : (pt ? "avaliações" : "reviews");
    detail.push(muted(count + " " + unit));
  }
  if (r.url) {
    if (detail.length) detail.push(muted("·"));
    detail.push({ type: "link", label: pt ? "Ver avaliações" : "View reviews", url: r.url, icon: "external-link" });
  }
  const info = stack(tight(icon(critic ? "award" : "gamepad", symbols[r.source]), bold(title)));
  if (detail.length) info.children.push({ ...tight(...detail), wrap: true });
  return row(info, badge(score, r.score));
}

// One selector per audience. Both Steam periods belong to the same tab.
function group(s, name, rows) {
  const pt = s.opts.pt;
  const critic = name === "critics";
  const title = critic ? (pt ? "Crítica" : "Critic reviews") : (pt ? "Jogadores" : "Player reviews");
  const sources = new Map(rows.map(r => [r.source, r.name]));
  const selected = s.selected?.[name];
  const value = sources.has(selected) ? selected : rows[0].source;
  const header = row(stack({ ...bold(title), size: "lg" }), {
    type: "segmented", variant: "compact", name, label: title, onChange: "source", value,
    options: Array.from(sources, ([value, label]) => ({ value, label, icon: symbols[value] })),
  });
  return [header, ...rows.filter(r => r.source === value).map(r => review(r, pt, critic))];
}

function personal(s) {
  const pt = s.opts.pt;
  const title = pt ? "Minha nota" : "My score";
  const hint = s.mine == null ? (pt ? "Escolha uma nota de 1 a 10" : "Choose a score from 1 to 10")
    : s.mine % 10 ? (pt ? "Use o botão de desfazer para remover a nota" : "Use the undo button to clear your score")
    : (pt ? "Clique na mesma nota para remover" : "Select the same score to clear it");
  const current = s.mine == null ? "☆" : number(s.mine / 10, pt);
  const caption = s.mine == null ? title : title + " · " + band(s.mine, pt);
  const info = stack(tight(icon("star"), bold(caption)), muted(hint));
  return [
    row(info, { ...badge(current, s.mine), previewFor: "rating" }),
    {
      type: "segmented", variant: "scale", name: "rating", label: title, onChange: "rate",
      value: s.mine == null ? undefined : String(Math.max(1, Math.round(s.mine / 10))),
      options: Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1), tone: tone((i + 1) * 10) })),
    },
  ];
}

export function widget(s) {
  const pt = s.opts.pt;
  const pending = !!s.pending?.length;
  const actions = [
    button("link", pt ? "Vincular fontes" : "Link sources", "link", pending),
    button("refresh", pt ? "Atualizar" : "Refresh", "refresh", pending),
  ];
  if (s.mine != null) actions.push(button("clear", pt ? "Remover minha nota" : "Clear my score", "undo"));
  const body = [];
  for (const [name, rows] of Object.entries(scores(s))) {
    if (rows.length) body.push(...group(s, name, rows), { type: "divider" });
  }
  if (pending) body.push(muted(pt ? "Buscando avaliações…" : "Checking reviews…"));
  else if (s.failed.length) {
    const failed = [...new Set(s.failed.map(k => names[k]))].join(", ");
    body.push(muted((pt ? "Falha ao atualizar " : "Could not update ") + failed + "."));
  } else if (!body.length) {
    body.push(muted(pt ? "Sem avaliações. Vincule uma fonte pelo botão acima." : "No reviews yet. Link a source above."));
  }
  body.push(...personal(s));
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
