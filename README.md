# Heronite themes

The desktop themes of Heronite's own list: what the app shows in
**☰ → Themes → Get more themes**. Heronite reads `index.json` from this
repository's `main` branch.

| Theme | What it looks like |
| --- | --- |
| [Bento Grid](bento-grid) | The game page as a grid of tiles, in graphite and lime. Dark and light. |
| [Classic Client](classic-client) | A game client's classic layout, inspired by the Steam library, in deep navy. Dark only. |
| [Frosted Glass](frosted-glass) | Frosted glass panels over the game's art, in teal and apricot. Dark and light. |

## What is here

```text
<id>/                    one folder per theme (theme.toml, layouts, icons, previews)
packages/                the .heronite-theme zip of each folder (generated)
index.json               the list the app reads (generated)
scripts/themes-index.py  checks every theme and writes the two above
```

## After changing a theme

Raise its `version` in `theme.toml`, then:

```sh
python3 scripts/themes-index.py --pack-dir packages   # check, pack, write index.json
python3 scripts/themes-index.py --check               # fails while index.json is out of date
```

The packages are deterministic: the same folder always gives the same bytes,
so the SHA-256 in `index.json` names exactly what was reviewed. The app
refuses a package whose bytes differ.

## Trying it in Heronite

```sh
heronite-rs --theme-dev bento-grid                          # draw one folder, live
HERONITE_THEMES_INDEX=$PWD/index.json heronite-rs           # read this copy of the list
```

A debug build of Heronite reads `../heronite-themes/index.json` by itself
when this repository sits next to it.

How to make a theme: [docs/extension/themes.md](https://github.com/RafaelGoulartB/Heronite/blob/main/docs/extension/themes.md)
in the Heronite repository.

Each theme carries its own licence. The previews show game art owned by its
publishers; it is not covered by the themes' licences.
