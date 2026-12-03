// Library Exporter: a dialog to pick the format, then the whole library
// (read in pages) written as CSV, JSON or HTML and saved where the user
// chooses. Nothing is sent anywhere.

const PAGE = 500;
const FORMATS = {
  csv: { label: "CSV (spreadsheets)", ext: "csv" },
  json: { label: "JSON (other programs)", ext: "json" },
  html: { label: "HTML (a page to read or print)", ext: "html" },
};
const PROJECTION = ["status", "categories", "platforms", "rating", "playtimeMins"];

// The palette's "Export library…" and the menu entry open the dialog.
export async function onCommand({ command }, ctx) {
  if (command === "export") await ctx.call("ui.openSurface", { surface: "export" });
  return { ok: true };
}

export async function onSurface({ surface, phase, state, msg }, ctx) {
  if (surface !== "export") return { effects: [{ effect: "close" }] };

  if (phase === "open") {
    const format = (await ctx.call("settings.get", { key: "format" })) ?? "csv";
    const onlyInstalled = (await ctx.call("settings.get", { key: "onlyInstalled" })) === true;
    const next = { format: FORMATS[format] ? format : "csv", onlyInstalled, note: null };
    return frame(next);
  }

  const s = { ...state };
  switch (msg?.action) {
    case "format":
      if (FORMATS[msg.value]) s.format = msg.value;
      return frame(s);
    case "installed":
      s.onlyInstalled = msg.value === true;
      return frame(s);
    case "cancel":
      return { effects: [{ effect: "close" }] };
    case "export":
      return await exportNow(s, ctx);
    default:
      return frame(s);
  }
}

function frame(s) {
  return {
    surface: {
      kind: "dialog",
      title: "Export library",
      width: "narrow",
      body: [
        { type: "text", text: "Your games' titles, stores, platforms, statuses, categories, ratings and play time, in one file saved where you choose." },
        {
          type: "select",
          name: "format",
          label: "Format",
          value: s.format,
          options: Object.entries(FORMATS).map(([value, f]) => ({ value, label: f.label })),
          onChange: "format",
        },
        { type: "checkbox", name: "installed", label: "Only installed games", checked: s.onlyInstalled, onChange: "installed" },
        ...(s.note ? [{ type: "banner", tone: s.note.tone, text: s.note.text }] : []),
      ],
      footer: [
        { type: "button", label: "Cancel", action: "cancel", variant: "ghost" },
        { type: "button", label: "Export", action: "export", variant: "primary", icon: "download" },
      ],
    },
    state: s,
  };
}

// Reads every game (in pages), writes the file and asks where to save it.
async function exportNow(s, ctx) {
  const filter = s.onlyInstalled ? { installed: true } : {};
  const games = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await ctx.call("games.query", { filter, projection: PROJECTION, limit: PAGE, offset });
    games.push(...page);
    if (page.length < PAGE) break;
  }
  const statuses = Object.fromEntries((await ctx.call("games.statuses", {})).map((st) => [st.id, st.name]));
  const rows = games
    .map((g) => ({
      title: g.title,
      store: g.store,
      platforms: g.platforms ?? [],
      status: g.status ? statuses[g.status] ?? g.status : "",
      categories: g.categories ?? [],
      favourite: !!g.favourite,
      installed: !!g.installed,
      rating: g.rating ?? null,
      hoursPlayed: g.playtimeMins != null ? Math.round((g.playtimeMins / 60) * 10) / 10 : null,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));

  const day = new Date().toISOString().slice(0, 10);
  const text = s.format === "json" ? toJson(rows) : s.format === "html" ? toHtml(rows, day) : toCsv(rows);
  const saved = await ctx.call("files.saveAs", {
    suggestedName: `heronite-library-${day}.${FORMATS[s.format].ext}`,
    text,
    filters: [FORMATS[s.format].ext],
    title: "Save the library",
  });
  if (!saved) return frame({ ...s, note: null }); // The user cancelled the dialog.
  await ctx.call("ui.notify", { title: "Library exported", message: `${rows.length} games saved to ${saved.name}` });
  return { effects: [{ effect: "close" }] };
}

const COLUMNS = [
  ["Title", (r) => r.title],
  ["Store", (r) => r.store],
  ["Platforms", (r) => r.platforms.join("; ")],
  ["Status", (r) => r.status],
  ["Categories", (r) => r.categories.join("; ")],
  ["Favourite", (r) => (r.favourite ? "yes" : "")],
  ["Installed", (r) => (r.installed ? "yes" : "")],
  ["Rating", (r) => (r.rating ?? "")],
  ["Hours played", (r) => (r.hoursPlayed ?? "")],
];

function csvCell(v) {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// With a byte-order mark, so spreadsheet programs read accents right.
function toCsv(rows) {
  const lines = [COLUMNS.map(([h]) => h).join(",")];
  for (const r of rows) lines.push(COLUMNS.map(([, f]) => csvCell(f(r))).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}

function toJson(rows) {
  return JSON.stringify({ exportedAt: new Date().toISOString(), games: rows }, null, 2) + "\n";
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

function toHtml(rows, day) {
  const head = COLUMNS.map(([h]) => `<th>${esc(h)}</th>`).join("");
  const body = rows.map((r) => `<tr>${COLUMNS.map(([, f]) => `<td>${esc(f(r))}</td>`).join("")}</tr>`).join("\n");
  const hours = Math.round(rows.reduce((t, r) => t + (r.hoursPlayed ?? 0), 0));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>My game library</title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; margin: 32px; color: #1d2230; }
  h1 { font-size: 22px; margin: 0 0 4px; } p { color: #5b6275; margin: 0 0 20px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #e3e6ee; vertical-align: top; }
  th { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #5b6275; }
  tr:nth-child(even) td { background: #f7f8fb; }
  @media (prefers-color-scheme: dark) {
    body { background: #12151d; color: #e6e8ef; } p, th { color: #9aa1b4; }
    th, td { border-color: #262b38; } tr:nth-child(even) td { background: #171b25; }
  }
</style></head><body>
<h1>My game library</h1>
<p>${rows.length} games · ${hours} hours played · exported ${esc(day)} from Heronite</p>
<table><thead><tr>${head}</tr></thead><tbody>
${body}
</tbody></table>
</body></html>
`;
}
