# Library Exporter

Exports your Heronite library to a file saved where you choose:

- **CSV**: opens in any spreadsheet program (Excel, LibreOffice, Google Sheets).
- **JSON**: for other programs and scripts.
- **HTML**: a page to read, share or print, light and dark.

Each game's title, store, platforms, status, categories, favourite and
installed marks, rating (1–5) and hours played, sorted about alphabetically
by title (accents and letter case aside; a letter like Ø comes after Z);
the JSON file also has each game's id, status id and minutes played. Games
you hid are left out. Run it from the command palette ("Export library…")
or the ☰ menu ("Export library"). In console mode it is on the Extensions
screen, but the place to save is chosen in your system's own save dialog,
which needs a mouse or a keyboard.

The CSV file is comma-separated: a spreadsheet set to a language that uses
`;` between columns opens it with its import options (Data → From text).
A title that would read as a formula there (starting with `=`, `+`, `-`,
`@`, a tab or a carriage return) is kept as text.

Stores are named as in Heronite's Store filter (Epic Games, Amazon Games,
Added manually...); one it does not know is written as Heronite names it in
the library (a store extension's games, for one, as `ext:<store>`).

## Settings

| Setting | What it does |
| --- | --- |
| Format | The format the dialog starts with (CSV by default). |
| Only installed games | Whether the dialog starts with only the installed games. |

## What it can access

It reads your games and how long you played them, and saves one file where
you choose each time. It uses no network: nothing leaves your computer. It
asks for 64 MB of memory, so a large library exports in one go, without
slowing Heronite.

One file holds up to 8 MB, which Heronite saves at a time: about 30,000
games as JSON, 45,000 as HTML and 80,000 as CSV (fewer with long titles or
many categories). A library past that is told so, not half saved; CSV, or
only the installed games, may still fit.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
