# PlayStation Library

The PS4 and PS5 games you played, in your Heronite library beside your
other stores: each with its play time, when you last played it, its
console and its cover, and its trophies as achievements. Statistics, the
Timeline, filters and sort orders count them like any other game.

**Unofficial and read-only.** It is not made or endorsed by Sony. It reads
the lists the PlayStation App reads, which Sony may change or close at any
time. The games are listed, not started (they are played on the console),
and nothing is bought, changed or written to your account.

## Using it

1. Open **☰ → PlayStation** and press **Sign in**. Sony's own sign-in page
   opens in a window of Heronite's.
2. When the window closes, the first sync starts by itself: your games,
   then their trophies, a few games at a time while the page is open.
3. After that it syncs every few hours while Heronite is open, or when you
   press **Sync now** (or run "PlayStation: sync library" from the command
   palette).

The games come in as the store **PlayStation**: filter by it like any
store. For descriptions, backgrounds and logos, install the *PlayStation
Store* metadata source (Settings → Metadata → Get more sources).

## What to expect

- **Play time**: the console's count, taken when it is more than what the
  library has. Sony counts it since 2019 or so; older play is not there.
- **Which games**: the ones the account *played* on PS4 and PS5. A game
  bought and never started is not in Sony's list, nor are PS3 and Vita
  games.
- **Trophies**: shown where the game has no achievements of its own in
  Heronite, marked "Imported · PlayStation Library", with their grade
  (platinum, gold, silver, bronze), rarity and date. A game takes two or
  three requests and Sony allows some 300 in 15 minutes, so a large
  library's trophies arrive over a few syncs. A game is read again once it
  was played since.
- **Signing out** forgets the sign-in. The games already listed stay in
  your library; remove them like any game if you want them gone.

## What it can access

- It connects only to `ca.account.sony.com` (the sign-in's token) and
  `m.np.playstation.com` (the lists of games and trophies).
- The sign-in happens on Sony's page. Heronite keeps that page's cookies
  and sends them only to `ca.account.sony.com`; the extension never sees
  your password or a cookie. The tokens it gets are kept in the system's
  keyring.
- It adds games to your library as its own store, gives them
  achievements, and reads your library's games to do so.
- It sends nothing about your library anywhere.

## For extension authors

A store extension end to end: a web sign-in whose session Heronite keeps
(`[permissions.auth] web_login`, the `authWebSignIn` effect), a code read
from a redirect that is not followed (`redirect: "manual"`), tokens in the
keyring (`secrets.*`), `store.sync` with `launch: none` and a console's
`platform`, `games.setAchievements` in batches, a page that runs a job
(`startJob`) and goes on while there is more to read, a background sync,
and work split to fit a call's 32 requests.

```sh
heronite-rs ext check .          # read it as an install does
heronite-rs --ext-dev .          # run it from this folder
node .dev/check.mjs              # its handlers against recorded answers
```

`.dev/` (left out of the package) holds the checks; see its README.
