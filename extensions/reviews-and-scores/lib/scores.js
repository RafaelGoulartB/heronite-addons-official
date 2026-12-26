import { valid, sources, DAY } from "./sources.js";

export function band(score, pt) {
  const n = Math.round(score);
  const i = score == null ? 5 : n >= 90 ? 0 : n >= 75 ? 1 : n >= 50 ? 2 : n >= 20 ? 3 : 4;
  return (pt
    ? ["Aclamação universal", "Favorável", "Mista", "Desfavorável", "Rejeição geral", "Sem nota"]
    : ["Universal acclaim", "Generally favorable", "Mixed or average", "Generally unfavorable", "Overwhelming dislike", "Unrated"])[i];
}

export function prepare(game, saved, opts) {
  const links = saved?.links ?? {};
  const ids = sources(game, links, opts);
  const entries = {};
  for (const [key, id] of Object.entries(ids)) {
    const entry = saved?.entries?.[key];
    if (entry?.id === id) entries[key] = entry;
  }
  const mine = Math.round(game.rating * 20);
  const library = game.metadata?.criticScore;
  return {
    gameKey: game.key, store: game.store, ids, entries, links, opts,
    mine: valid(mine) && mine > 0 ? mine : null,
    library: opts.library && valid(library) ? library : null,
  };
}

export function due(s, now, force) {
  return Object.keys(s.ids).filter(key => {
    const age = now - s.entries[key]?.at;
    const days = ["steam", "recent", "metacritic"].includes(key) ? 30 : 1;
    return force || !(age >= 0 && age < days * DAY);
  });
}

export function scores(s) {
  const get = key => s.entries[key]?.value;
  const critics = [], players = [];
  const igdb = get("igdb");
  if (s.links.manual != null) critics.push({ source: "manual", name: "Manual", score: Number(s.links.manual) });
  if (get("metacritic")) critics.push({ source: "metacritic", name: "Metacritic", ...get("metacritic") });
  if (valid(igdb?.critics)) critics.push({ source: "igdb", name: "IGDB", score: igdb.critics, count: igdb.criticCount, url: igdb.url });
  if (s.library != null && !critics.some(c => Math.round(c.score) === s.library)) {
    critics.push({ source: "library", name: s.opts.pt ? "Biblioteca" : "Library", score: s.library });
  }

  const order = ["steam", "gog", "epic"];
  if (order.includes(s.store)) order.unshift(...order.splice(order.indexOf(s.store), 1));
  for (const key of order) {
    if (key === "steam") {
      if (get("steam")) players.push({ source: "steam", name: "Steam", ...get("steam"), percent: true });
      if (get("recent")) players.push({ source: "steam", name: "Steam", ...get("recent"), percent: true, recent: true });
    } else if (get(key)) {
      players.push({ source: key, name: key === "gog" ? "GOG" : "Epic Games", ...get(key), scale: 5, url: get(key + "Page") });
    }
  }
  if (valid(igdb?.players)) players.push({ source: "igdb", name: "IGDB", score: igdb.players, scale: 10, count: igdb.playerCount, url: igdb.url });
  return { critics, players };
}

export function published(s) {
  const { critics, players } = scores(s);
  const values = {
    critics: critics[0]?.score ?? null,
    players: (players.find(p => !p.recent) ?? players[0])?.score ?? null,
    mine: s.mine,
  };
  for (const [key, score] of Object.entries(values)) {
    values[key + "_band"] = { text: band(score, s.opts.pt) };
  }
  values.badge = !s.opts.badges ? null : s.mine != null ? s.mine / 10 + "/10"
    : values.critics != null ? Math.round(values.critics) + "/100" : values.players != null ? Math.round(values.players) + "/100" : null;
  return values;
}
