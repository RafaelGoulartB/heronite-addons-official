# Steam News

The latest news of your games, from their Steam pages, inside Heronite:

- **On a game's page** (the focus view and the grid's drawer): its latest
  announcements, with the date, the first lines, an "Update" mark on patch
  notes and a link to read each one on Steam, and a refresh beside the
  title. Games that have no Steam page, or no public news, show nothing,
  and it takes no room. Place it among the page's sections, or turn it off,
  in Settings → Appearance → Game sections.
- **On the cards**: an "Updated" badge on installed games patched lately (in
  the last 7 days by default; beta branches' notes do not count).
- **In console mode**: "Steam news" on a game's page opens the same news.

It works for games from other stores too, when Heronite matched them to
their Steam page (the Steam app id the metadata found).

## How it stays current

A game's page asks Steam when it opens (an installed game's answer is kept
three hours). The installed games are checked in the background: the first
run comes 30 minutes after Heronite starts, then one every 30 minutes, up
to 25 games each, so each game is checked about twice a day. Runs pause
while you play. A game Steam could not answer for is tried again within
the hour. "Check now" in the settings checks up to 25 games at once, the
least recently checked first.

## Settings

| Setting | What it does |
| --- | --- |
| News shown on a game's page | 1, 3 or 5. |
| Only updates and patch notes | Leaves out the other announcements (events, sales). |
| Mark installed games updated lately | The badge on the cards. |
| Lately means | 3, 7 or 14 days. |
| Last check | How many games were checked, how many were updated, and how many could not be reached. |
| Check now | Checks up to 25 installed games now. |

## What it can access

It reads your library's games (titles, stores, Steam app ids) and connects
only to `api.steampowered.com`, Steam's public news API, sending nothing but
the Steam app ids of the games it asks about. No account, no key.

## For extension authors

This is the example of a widget that follows the game in focus, an `http`
effect (the surface answers at once and Steam's reply comes back as a
message), a card badge published as data, a background check and a
`status` setting bound to published data.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
```
