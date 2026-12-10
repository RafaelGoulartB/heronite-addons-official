# PC Check

A game's system requirements, from its Steam page, inside Heronite:

- **On a game's page** (the focus view and the grid's drawer): the minimum
  and the recommended requirements (processor, graphics, memory, storage,
  system, notes), and the SteamOS + Linux ones when the game has them,
  with a refresh beside the title and a link to the Steam page. Games that
  have no Steam page, or no requirements on it, show nothing, and it takes
  no room. Place it among the page's sections, or turn it off, in
  Settings → Appearance → Game sections.
- **In console mode**: "System requirements" on a game's page opens the
  same.

It works for games from other stores too, when Heronite matched them to
their Steam page (the Steam app id the metadata found).

## Can this computer run it?

Where Heronite tells extensions what the computer is (its processor,
memory, graphics cards and system: the `system.hardware` permission, in
the Heronite release after 2.1), PC Check also says whether this computer
meets the requirements:

- one line above the requirements: **Runs well on this PC**, **Minimum
  only** or **Below the minimum**, with a resolution to start from ("Try
  1440p, high settings");
- in the requirements, what this computer falls short of in color, and a
  **This PC** tab with its processor, graphics card, memory and system.

That version asks for the permission, and Heronite shows it before it
installs: "Reads what this computer is". Until then, and on older
Heronite, PC Check shows the requirements alone.

The comparison is an estimate. PC Check knows the processors and graphics
cards of the last fifteen years or so by their family and generation, and
rates each with its own rough numbers (not a benchmark): it tells a card
twice as fast from one half as fast, not two cards 5% apart. A part it
does not know, or a requirement that names none it knows ("DirectX 10
capable card"), is left out of the verdict rather than guessed. On Linux
it compares the Windows requirements, as most games run through Proton.

## How it stays current

A game's page asks Steam when it opens; what Steam answered is kept for
the rest of the run (a day at most), and an installed game's for a week.
The refresh beside the title asks again.

## What it can access

It reads your library's games (titles, stores, Steam app ids) and connects
only to `store.steampowered.com`, Steam's public store API, sending
nothing but the Steam app ids of the games whose pages you open. No
account, no key. With `system.hardware`, what it learns about the computer
stays in it: it is never sent anywhere.

## For extension authors

This is the example of an extension that uses a newer host call where
Heronite has it and works without it elsewhere: it asks for
`system.hardware` once and, when the call is refused, shows what it can
without it.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
node .tools/test.mjs             # the parser and the comparison, on samples
```
