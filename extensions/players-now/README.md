# Players Now

How many people are playing a game on Steam right now, on the game's page
in Heronite (the focus view and the grid's drawer), with a refresh beside
the title.

Steam counts everyone in the game, so a single-player game has a count
too: it says how many people are playing it, not how many are online to
play with. Games that have no Steam page, and apps Steam keeps no count
for, show nothing, and it takes no room. Place it among the page's
sections, or turn it off, in Settings → Appearance → Game sections.

It works for games from other stores too, when Heronite matched them to
their Steam page (the Steam app id the metadata found).

## How it stays current

A game's page asks Steam when it opens, and the refresh beside the title
asks again. While the extension runs, an answer is shown again without
asking for five minutes, and after that the last count stays on screen
while Steam is asked again. Heronite stops an extension after about a
minute with nothing to do, and its answers go with it: nothing is written
to disk, so a page opened after that asks Steam once more.

## What it can access

It reads your library's games (their Steam app ids) and connects only to
`api.steampowered.com`, Steam's public API, sending nothing but the Steam
app id of the game on screen. No account, no key.

## For extension authors

A small example of a widget that follows the game in focus: it answers at
once (from memory, or "Asking Steam…" with an `http` effect), drops an
answer meant for a game left behind, and returns an empty frame, which
takes no room, when there is nothing to show.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
