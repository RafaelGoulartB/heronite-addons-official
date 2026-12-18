// Viewer Mode: the library as a catalogue. While it is on, Heronite hides
// Play, Install and (if asked) Uninstall and a few pages, all through
// `[[contributes.hide]]` entries that read the values published here, and a
// launch started another way is stopped in `onBeforeLaunch`.
//
// What is kept:
//   storage "on"     false once the user turned viewer mode off (on until then:
//                    installing it is asking for it)
//   data "on"        viewer mode is on: Play and Install are hidden
//   data "uninstall", "downloads", "tools"
//                    the optional parts, true only while viewer mode is on
//                    (these four are `sync` keys: Heronite publishes them
//                    again as it starts, before this script runs)
//   data "status"    the line at the top of the settings

const TEXT = {
  en: {
    on: "On: Play and Install are hidden. Ctrl+Alt+V turns it off.",
    off: "Off: Heronite is as usual. Ctrl+Alt+V turns it on.",
    turnedOn: "Viewer mode is on: Play and Install are hidden",
    turnedOff: "Viewer mode is off",
    stopped: "viewer mode is on (Ctrl+Alt+V turns it off)",
  },
  pt: {
    on: "Ligado: Jogar e Instalar estão escondidos. Ctrl+Alt+V desliga.",
    off: "Desligado: o Heronite está como sempre. Ctrl+Alt+V liga.",
    turnedOn: "Modo visualizador ligado: Jogar e Instalar estão escondidos",
    turnedOff: "Modo visualizador desligado",
    stopped: "o modo visualizador está ligado (Ctrl+Alt+V desliga)",
  },
};

/** The script's own texts in the interface language (English when it has none). */
async function texts(ctx) {
  let language = "en";
  try {
    language = (await ctx.call("app.info")).language ?? "en";
  } catch {
    // An older Heronite has no app.info: English.
  }
  return TEXT[language.split("-")[0]] ?? TEXT.en;
}

async function isOn(ctx) {
  return (await ctx.call("storage.get", { key: "on" })) !== false;
}

/** The settings' switches, each with the default the manifest gives it. */
async function readSettings(ctx) {
  const get = (key) => ctx.call("settings.get", { key });
  const [hideUninstall, hideDownloads, hideTools, blockLaunch] = await Promise.all([
    get("hideUninstall"),
    get("hideDownloads"),
    get("hideTools"),
    get("blockLaunch"),
  ]);
  return {
    hideUninstall: hideUninstall !== false,
    hideDownloads: hideDownloads !== false,
    hideTools: hideTools === true,
    blockLaunch: blockLaunch !== false,
  };
}

/** Publishes what is hidden now; the manifest's `hide` entries follow it. */
async function publish(ctx, on) {
  const s = await readSettings(ctx);
  const t = await texts(ctx);
  const values = {
    on,
    uninstall: on && s.hideUninstall,
    downloads: on && s.hideDownloads,
    tools: on && s.hideTools,
    status: { tone: on ? "accent" : "muted", text: on ? t.on : t.off },
  };
  try {
    await ctx.call("data.setMany", { global: values });
  } catch {
    // An older Heronite has no data.setMany: one value at a time.
    for (const [key, value] of Object.entries(values)) await ctx.call("data.set", { key, value });
  }
}

export async function onEvent({ name }, ctx) {
  if (name === "startup" || name === "settings.changed") await publish(ctx, await isOn(ctx));
}

// The palette's entry, the shortcut, the eye in the header and the
// settings' button all turn it on or off.
export async function onCommand({ command }, ctx) {
  if (command !== "toggle") return { ok: false };
  const on = !(await isOn(ctx));
  await ctx.call("storage.set", { key: "on", value: on });
  await publish(ctx, on);
  const t = await texts(ctx);
  await ctx.call("ui.notify", { message: on ? t.turnedOn : t.turnedOff });
  return { ok: true, on };
}

// Hiding Play does not stop a launch started another way: this does.
export async function onBeforeLaunch(_, ctx) {
  if (!(await isOn(ctx))) return {};
  if (!(await readSettings(ctx)).blockLaunch) return {};
  return { cancel: true, reason: (await texts(ctx)).stopped };
}
