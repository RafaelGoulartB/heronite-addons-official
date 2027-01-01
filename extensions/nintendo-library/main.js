import { importer } from "./lib/import.js";

function platform(meta, tags, system) {
  if (meta.environment_slug && meta.environment_slug !== "nintendo") return null;
  const original = tags.includes("switch") || tags.includes("nintendoswitch");
  const second = tags.includes("switch2") || tags.includes("nintendoswitch2");
  // Some games carry both labels and a single play time. List them once.
  if (original && system !== "switch2") return "nintendo_switch";
  if (second && system !== "switch") return "nintendo_switch2";
  return null;
}

export const { onEvent, onCommand, onSurface, readGames, addGames } = importer({
  name: "Nintendo", environment: "nintendo", platform,
});
