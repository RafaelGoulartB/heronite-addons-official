# Library Exporter

Exports your Heronite library to a file saved where you choose:

- **CSV**: opens in any spreadsheet program (Excel, LibreOffice, Google Sheets).
- **JSON**: for other programs and scripts.
- **HTML**: a page to read, share or print, light and dark.

Each game's title, store, platforms, status, categories, favourite and
installed marks, rating (1–5) and hours played, sorted by title; the JSON
file also has each game's id, status id and minutes played. Games you hid
are left out. Run it from the command palette ("Export library…") or the ☰
menu ("Export library"). In console mode it is on the Extensions screen,
but the place to save is chosen in your system's own save dialog, which
needs a mouse or a keyboard.

The CSV file is comma-separated: a spreadsheet set to a language that uses
`;` between columns opens it with its import options (Data → From text).
A title that would read as a formula there (starting with `=`, `+`, `-` or
`@`) is kept as text.

## Settings

| Setting | What it does |
| --- | --- |
| Format | The format the dialog starts with (CSV by default). |
| Only installed games | Whether the dialog starts with only the installed games. |

## What it can access

It reads your games and how long you played them, and saves one file where
you choose each time. It uses no network: nothing leaves your computer. It
asks for 128 MB of memory, so a large library exports in one go, in a few
seconds, without slowing Heronite.

One file holds up to 8 MB, which Heronite saves at a time: about 30,000
games as JSON, 50,000 as HTML and 90,000 as CSV. A library past that is
told so, not half saved; CSV, or only the installed games, still fits.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
