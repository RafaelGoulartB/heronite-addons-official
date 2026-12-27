# Mobile Game Library

List your Google Play games for Android alongside your other
games in Heronite. Each game gets a cover, play time and last played date
when [Exophase](https://www.exophase.com/) has them. You can filter by
**Google Play** in your collection. You play on the original device.

This Heronite add-on reads the games visible on your **public Exophase
profile**. Purchases you have never played and games the service has not
tracked may be missing. It has no affiliation with Google or Exophase.

**Platform support.** Heronite releases through 2.5.0 can show Android
games as Linux. If that happens, update to a version with Android support
and run the import again to correct the platform on existing games.

## Import your games

1. Check that your Google Play games appear on your public Exophase profile.
   Copy a game link from that list. Look for a link ending in your
   numeric player ID, such as `/game/example-android/achievements/#12345`.
2. In Heronite, open **Add games → Import Google Play games…** or find that
   command with **Ctrl+K**. Paste the link or the number after `#`.
   A username or profile URL also works when Exophase allows Heronite
   to read the profile page.
3. Choose **Preview games**. Check the total and sample before selecting
   **Import**. For another sync, run the command again. The extension
   remembers the player ID after a successful import.

Each game has a stable ID in the Google Play store. A new sync updates those
entries, keeps the greater play time and the later date, and leaves other
games alone. The extension does not delete games missing from the new
list or merge copies from other stores.

In **Settings → Extensions → Mobile Game Library** you can exclude demos,
set a minimum number of minutes, or turn off play time and last played
dates independently. Leave the minimum at zero to include Android games
that have no recorded play time.

## If Exophase asks for a browser check

Try a personal game link or the numeric ID first. You can also select
**Choose JSON…** and pick a saved Exophase games response. To save one,
replace `PLAYER` with your numeric player ID in the following address and
open it in a browser.

```text
https://api.exophase.com/public/player/PLAYER/games?page=1&environment=android&sort=1&showHidden=0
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

The [Playnite importer](https://github.com/DenkaAkumaPedro/GPlay-Exophase-Importer)
inspired this independent implementation for Heronite. See the
[shared checks](../.exophase) for development and packaging.
