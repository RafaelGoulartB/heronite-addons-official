# Viewer Mode

Heronite as a catalogue of the games you own, for a computer you do not
play on: while viewer mode is on, **Play**, **Install** and **Uninstall**
are gone from every screen (the game's page and its drawer, the bar on
covers, the game's menu, the command palette, the quick launcher and
console mode), and so is the Downloads page. Everything else is as usual:
the library, its filters, the store pages, statistics, each game's details.

It is on once it is installed (within 20 seconds, when Heronite has just
started). `Ctrl+Alt+V` turns it off and on again, and so do the eye in the
header (shown while it is on), the command palette ("Viewer mode: turn on
or off") and the button in its settings.

## What it stops

Hiding a button is a matter of looks, so viewer mode also stops a game
that is started another way while Heronite is open: by another extension,
by `heronite://launch`, by a desktop shortcut that hands the launch to the
running Heronite. Heronite then says "Viewer Mode stopped the launch".

A game started by a command line that also *starts* Heronite
(`heronite-rs --launch …` with Heronite closed) is not stopped: it starts
before extensions are read.

## Settings

| Setting | |
| --- | --- |
| Hide Uninstall too | On by default. Off: installed games can still be uninstalled. |
| Hide the Downloads page | On by default. |
| Hide the Wine Manager and Emulators pages | Off by default. |
| Stop games started another way | On by default. Off: viewer mode only hides. |

Each hidden part also has a switch of its own in Settings → Extensions →
Viewer Mode → UI & Activity. Turning the extension off, or starting
Heronite in safe mode, brings everything back.

## What it can access

Nothing of yours: it reads no game and connects nowhere. It asks to hide
parts of Heronite and to stop a game from starting, and keeps one value,
whether it is on.

That value is kept with Heronite's synced data so Play is hidden from the
first frame after a start. If you sync two computers with Heronite and
install Viewer Mode on both, turning it on or off on one follows on the
other.

## For extension authors

A small example of `[[contributes.hide]]` driven by published values
(`when = "data.on"`), `sync = true` keys that are there before the script
runs (`startup` comes 20 seconds after the library), a keyboard shortcut, a
header action shown only while a value holds, a launch veto
(`onBeforeLaunch`), and texts of the script and of the manifest in two
languages.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
