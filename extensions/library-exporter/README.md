# Library Exporter

Exports your Heronite library to a file saved where you choose:

- **CSV**: opens in any spreadsheet program (Excel, LibreOffice, Google Sheets).
- **JSON**: for other programs and scripts.
- **HTML**: a page to read, share or print, light and dark.

Each game's title, store, platforms, status, categories, favourite and
installed marks, rating and hours played. Run it from the command palette
("Export library…") or the ☰ menu ("Export library"); in console mode, from
the Extensions screen.

## Settings

| Setting | What it does |
| --- | --- |
| Format | The format the dialog starts with (CSV by default). |
| Only installed games | Whether the dialog starts with only the installed games. |

## What it can access

It reads your games and how long you played them, and saves one file where
you choose each time. It uses no network: nothing leaves your computer.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
