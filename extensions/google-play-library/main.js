import { importer } from "./lib/import.js";

function platform(meta, tags) {
  const google = /^(android|gplay|googleplay|googleplaygames)$/;
  // A different store can also have an Android port.
  if (meta.environment_slug) return google.test(meta.environment_slug) ? "android" : null;
  return tags.some(tag => google.test(tag)) ? "android" : null;
}

export const { onEvent, onCommand, onSurface, readGames, addGames } = importer({
  name: "Google Play", environment: "android", platform,
});
