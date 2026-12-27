# Heronite official add-ons

The add-ons made by the Heronite project: its desktop themes, console
themes, metadata sources and extensions. This repository is an author like
any other: Heronite's list
([heronite-addons](https://github.com/RafaelGoulartB/heronite-addons))
names each add-on by an address pinned to a commit of this repository and
its SHA-256, and a change here reaches users only after a pull request
there is approved.

| Kind | Add-on | What it is |
| --- | --- | --- |
| Desktop theme | [Bento Grid](themes/desktop/bento-grid) | A responsive mosaic of posters, artwork, history and game details. |
| Desktop theme | [Circuit](themes/desktop/circuit) | A compact poster grid with pixel icons and an expandable game bar. |
| Desktop theme | [Classic Client](themes/desktop/classic-client) | A compact list, a panoramic game page and a dedicated strip for Play. |
| Desktop theme | [Folio](themes/desktop/folio) | Framed covers, Atkinson Hyperlegible headings and a quiet page for reading. |
| Desktop theme | [Frosted Glass](themes/desktop/frosted-glass) | Translucent panels over game artwork, with tabbed details and a quiet mode. |
| Desktop theme | [Vista](themes/desktop/vista) | A wide scene with a narrow, movable column of covers. |
| Console theme | [Dusk Shelves](themes/console/dusk-shelves) | Shelves of covers over each game's art, in amber and plum. A small example of a console theme package. |
| Console theme | [Green Arc](themes/console/green-arc) | Covers on a curved arc with a silver name plate, inspired by the Xbox 360 game library. |
| Metadata source | [DLsite](metadata/dlsite) | Doujin games found by their product code. |
| Metadata source | [PlayStation Store](metadata/psn) | PS4 and PS5 games from the store: details, covers, background and logo. |
| Metadata source | [VNDB](metadata/vndb) | The Visual Novel Database. |
| Metadata source | [Wikipedia](metadata/wikipedia) | Descriptions and facts from Wikipedia. |
| Extension | [Boot Video](extensions/boot-video) | A video of yours when Heronite starts, like a console booting up. |
| Extension | [Hybrid Console Library](extensions/nintendo-library) | Nintendo Switch and Switch 2 games from your public Exophase profile, with covers and play history. |
| Extension | [Library Exporter](extensions/library-exporter) | Your library as a CSV, JSON or HTML file. |
| Extension | [Mobile Game Library](extensions/google-play-library) | Google Play games for Android from your public Exophase profile, with covers and play history. |
| Extension | [PC Check](extensions/pc-check) | A game's system requirements from Steam on its page, and whether this computer meets them. |
| Extension | [Players Now](extensions/players-now) | How many people are playing a game on Steam right now, on its page. |
| Extension | [PlayStation Library](extensions/psn-library) | The PS4 and PS5 games you played, with their play time and trophies, in your library. Unofficial and read-only. |
| Extension | [Reviews & Scores](extensions/reviews-and-scores) | Critic and player reviews beside your own score, with cover badges, filters and sorting. |
| Extension | [Steam News](extensions/steam-news) | Your games' latest Steam news on their pages, and an "Updated" badge on the cards. |
| Extension | [Viewer Mode](extensions/viewer-mode) | Your library without Play, Install or Uninstall: a catalogue for a computer you do not play on. |

## Desktop themes

The six desktop themes support light and dark schemes. Each includes a
default palette and two variants. Their game pages and grid panels adapt
to the available width and window height. These packages use desktop theme
API 2. Follow the [desktop theme guide](https://github.com/RafaelGoulartB/Heronite/blob/main/docs/extension/themes.md)
to try a layout or build a theme of your own.

## The extensions, as examples

The extensions are also the examples of Heronite's guide to writing one
([docs/extension/extensions.md](https://github.com/RafaelGoulartB/Heronite/blob/main/docs/extension/extensions.md)).
Each shows a different part of what an extension can do:

| Extension | What it shows |
| --- | --- |
| Library Exporter | A command, a menu item, a dialog, reading the library page by page, saving a file. No network. |
| Mobile Game Library and Hybrid Console Library | Two independent stores with a [shared importer](extensions/.exophase). Read a public profile in pages or a file the user picks, preview the games and sync them on confirmation. |
| Players Now | A small widget that follows the game in focus: an answer at once, an `http` effect, an empty frame when there is nothing to show. |
| Boot Video | Moments (`boot`, `console_enter`) that run only once a setting has a value: a full-window overlay with a video the user picks. |
| Reviews & Scores | A widget that edits ratings, published numbers and score bands for sorting and filtering, and a cancellable library scan. |
| Steam News | A widget that follows the game in focus, an `http` effect, a card badge from published data, a background check, a `status` setting. |
| Viewer Mode | Hiding parts of Heronite from published values (`[[contributes.hide]]`), `sync` keys that are there before the script runs, a keyboard shortcut, a launch veto, texts in two languages. |
| PC Check | A host call (`system.hardware`) used where Heronite has it and done without elsewhere, tabs of key and value rows, modules in a `lib/` folder. |
| PlayStation Library | A store of its own: a web sign-in Heronite keeps, a redirect read and not followed, tokens in the keyring, `store.sync`, achievements in batches, a page that runs a job, checks that run without an account. |

## What is here

```text
themes/desktop/<id>/      a desktop theme's folder
themes/desktop/packages/  its .heronite-theme package, what Heronite installs
themes/console/<id>/      a console theme's folder (console-theme.json, preview.webp)
themes/console/packages/  its .heronite-console-theme package
metadata/<id>/            a metadata source (source.toml, source.js)
extensions/<id>/          an extension's folder (extension.toml, main.js, ...)
extensions/packages/      its .heronite-ext package, what Heronite installs
```

## Changing an add-on

1. Change it and raise its `version`.
2. A theme or an extension: write its package again (the same folder
   always gives the same bytes):

   ```sh
   python3 ../heronite-addons/scripts/addons.py pack themes/desktop/<id> themes/desktop/packages
   python3 ../heronite-addons/scripts/addons.py pack themes/console/<id> themes/console/packages
   heronite-rs ext pack extensions/<id> extensions/packages
   ```

3. Commit and push, then open a pull request on `heronite-addons` that
   points its entry to the new commit:

   ```sh
   python3 ../heronite-addons/scripts/addons.py pin --repo . <kind> <id>
   ```

Try a desktop theme live with `heronite-rs --theme-dev themes/desktop/<id>`;
a console theme by dropping its folder on Settings → Console mode; a
metadata source with Heronite's `heronite-metadata-ext` example runner; and
an extension with `heronite-rs --ext-dev extensions/<id>` (run from its
folder, reloaded on save; `heronite-rs ext check extensions/<id>` reads it
as an install does). Files whose name starts with a dot (`.tools/`) are
left out of a package.

## Licences

- **Themes**: each theme's folder holds its licence (MIT for all of them
  today). The bundled display fonts in Folio and Circuit use the SIL Open
  Font License 1.1, included in each package. Publishers retain the rights
  to the game art shown in previews.
- **Extensions**: each extension's folder holds its licence (MIT for all
  of them today).
- **Metadata sources**: GNU GPL 3.0 ([metadata/LICENSE](metadata/LICENSE)),
  as when they lived in Heronite's own repository. DLsite is kept by
  [lurebat](https://github.com/lurebat).

Product names (Steam, Xbox, PlayStation and others) are trademarks of their
owners; a theme inspired by them, or an extension or source that reads
their public data or, signed in by you, your own (Steam News, PC Check, Reviews & Scores,
PlayStation Store, PlayStation Library), is not made or endorsed by them.
