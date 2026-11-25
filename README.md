# Heronite official add-ons

The add-ons made by the Heronite project: its desktop themes and metadata
sources. This repository is an author like any other: Heronite's list
([heronite-addons](https://github.com/RafaelGoulartB/heronite-addons))
names each add-on by an address pinned to a commit of this repository and
its SHA-256, and a change here reaches users only after a pull request
there is approved.

| Kind | Add-on | What it is |
| --- | --- | --- |
| Desktop theme | [Bento Grid](themes/desktop/bento-grid) | The game page as a grid of tiles, in graphite and lime. Dark and light. |
| Desktop theme | [Classic Client](themes/desktop/classic-client) | A game client's classic layout, inspired by the Steam library, in deep navy. Dark only. |
| Desktop theme | [Frosted Glass](themes/desktop/frosted-glass) | Frosted glass panels over the game's art, in teal and apricot. Dark and light. |
| Metadata source | [DLsite](metadata/dlsite) | Doujin games found by their product code. |
| Metadata source | [VNDB](metadata/vndb) | The Visual Novel Database. |
| Metadata source | [Wikipedia](metadata/wikipedia) | Descriptions and facts from Wikipedia. |

## What is here

```text
themes/desktop/<id>/      a desktop theme's folder
themes/desktop/packages/  its .heronite-theme package, what Heronite installs
metadata/<id>/            a metadata source (source.toml, source.js)
```

## Changing an add-on

1. Change it and raise its `version`.
2. A theme: write its package again (the same folder always gives the same
   bytes):

   ```sh
   python3 ../heronite-addons/scripts/addons.py pack themes/desktop/<id> themes/desktop/packages
   ```

3. Commit and push, then open a pull request on `heronite-addons` that
   points its entry to the new commit:

   ```sh
   python3 ../heronite-addons/scripts/addons.py pin --repo . <kind> <id>
   ```

Try a theme live with `heronite-rs --theme-dev themes/desktop/<id>`, and a
metadata source with Heronite's `heronite-metadata-ext` example runner.

Each add-on carries its own licence. The themes' previews show game art
owned by its publishers; it is not covered by the themes' licences.
