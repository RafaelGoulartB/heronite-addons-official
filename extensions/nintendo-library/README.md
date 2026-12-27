# Hybrid Console Library

List your Nintendo Switch and Switch 2 games alongside your other
games in Heronite. Each game gets a cover, play time and last played date
when [Exophase](https://www.exophase.com/) has them. You can filter by
**Nintendo** in your collection. You play on the original device.

This Heronite add-on reads the games visible on your **public Exophase
profile**. Purchases you have never played and games the service has not
tracked may be missing. It has no affiliation with Nintendo or Exophase.

**Platform support.** Heronite releases through 2.5.0 can show Switch 2
games as Linux. If that happens, update to a version with Switch 2 support
and run the import again to correct the platform on existing games.

## Import your games

1. Check that your Nintendo games appear on your public Exophase profile.
   Copy a game link from that list. Look for a link ending in your
   numeric player ID, such as `/game/example-nintendo/#12345`.
2. In Heronite, open **Add games → Import Nintendo games…** or find that
   command with **Ctrl+K**. Paste the link or the number after `#`.
   A username or profile URL also works when Exophase allows Heronite
   to read the profile page.
3. Choose **Preview games**. Check the total and sample before selecting
   **Import**. For another sync, run the command again. The extension
   remembers the player ID after a successful import.

Each game has a stable ID in the Nintendo store. A new sync updates those
entries, keeps the greater play time and the later date, and leaves other
games alone. The extension does not delete games missing from the new
list or merge copies from other stores.

In **Settings → Extensions → Hybrid Console Library** you can exclude demos,
set a minimum number of minutes, or turn off play time and last played
dates independently. You can also select a single console. A game with both
Switch labels and a single play time appears once, under Switch by
default or under Switch 2 if you choose only that console.

## If Exophase asks for a browser check

Try a personal game link or the numeric ID first. You can also select
**Choose JSON…** and pick a saved Exophase games response. To save one,
replace `PLAYER` with your numeric player ID in the following address and
open it in a browser.

```text
https://api.exophase.com/public/player/PLAYER/games?page=1&environment=nintendo&sort=1&showHidden=0
```

One response covers one page. Increase `page` for the next one. You can
import the pages separately, or combine their `games` arrays into one
JSON array. Each file can be up to 4 MiB. A preview holds up to 5,000
games. If a request is rate limited, wait before trying again.

## What it can access

- Reads public pages from `www.exophase.com` and `api.exophase.com` when
  you request a preview. The service can change or restrict these pages.
  There is no background sync, account sign-in or password.
- Reads only the JSON file you pick. File previews make no network
  requests. After import, Heronite can fetch the game covers from
  `m.exophase.com` as it displays your library.
- Writes games only to its own store. It cannot read your Heronite
  library. **Forget ID** clears the saved player ID and leaves games in
  place. The filtered preview is stored locally until you import, go
  back or next open the dialog.

The [Playnite importer](https://github.com/MatisAgr/Nintendo-Exophase-Importer)
inspired this independent implementation for Heronite. See the
[shared checks](../.exophase) for development and packaging.
