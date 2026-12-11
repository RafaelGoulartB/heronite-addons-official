# PlayStation Store (unofficial)

A metadata source for Heronite that reads PS4 and PS5 games from the
PlayStation Store (store.playstation.com). **It is unofficial.** Sony
offers no API to other apps, so this uses the search the store's own pages
use, and reads the data its product pages carry. Sony may change or block
either at any time. Heronite is not affiliated with Sony.

It is asked as a fallback. That means it is asked only when:
- no other source found the game for sure;
- the game was already matched with it;
- you ask it by name: the search in a game's Metadata, "Review matches", or
  a job of the PlayStation Store alone.

- **Finds a game:** by its name only, with the store's search, in the store
  of the "Store" setting.
  - The store sells PS4 and PS5 games. An older PlayStation game is found
    only when it was released again for them. A PC game that is also on
    PlayStation is found like any other.
  - A name that is the game's title is a sure match; a close one is a
    guess, and an unsure match waits for review. What the store adds to a
    name does not count: its consoles ("Stray (PS4 & PS5)"), "Standard
    Edition", "Cross-Gen Bundle", the list of languages the Asian stores
    write.
  - A game for PS4 and for PS5 is one result: the product for both
    consoles when there is one, the PS4 product for a PS4 game of your
    library. The platforms are those of that product.
  - A game of another console in your library (a PS2 or a SNES game) is a
    guess even when the name is the same: the store may sell a remake of
    that name.
  - Add-ons, costumes, levels, demos, in-game currency and games that are
    only announced are left out.
  - A store that names games in its own language (Japan, Korea, Hong Kong,
    Taiwan) finds an English title as a guess at best. Choose another
    store, or match the game by hand.
- **Fills:**
  - description: the store's, in the store's language;
  - release date: the day the game came out **on PlayStation** in the
    store's country, which may be later than on other systems;
  - publisher (the store names no developer);
  - genres and platforms;
  - age rating, with its reasons: the board of the store's country (ESRB,
    PEGI, USK, ClassInd, CERO, ACB, GRAC);
  - score: only with "Use the players' rating as the score" on (see
    Settings);
  - the tall cover, the square cover, the wide cover, the background and
    the logo, as far as the store has each one.
- **Settings:**
  - "Store": the country and language of the store. "By the interface
    language" takes the store of Heronite's language (the United States
    for English). A search by hand does not know that language and uses
    the United States store, unless you choose a store. A game already
    matched is read in the store of the setting when that store has it,
    else in the one it was found in.
  - "Use the players' rating as the score" (off): the store's stars, 0 to
    5, as a score out of 100. They are players' votes, not critics'
    reviews, and run higher.
- **Contacts:** `web.np.playstation.com` (the search) and
  `store.playstation.com` (the product's page), at most one request a
  second. A lookup is two requests. Pictures come from
  `image.api.playstation.com`.
  - When the store refuses (403, 429), times out (408), has a server
    error, or answers the search with a page instead of data, the game is
    left for later. It is not marked as found in no source, and the
    extension is not stopped.
  - When Sony changes its search or its product pages, every lookup fails
    and Heronite stops the source ("Stopped after errors") until an update
    of it is installed.
- **Needs:** nothing. No account and no key.

Try it, from a checkout of Heronite next to this repository:

```sh
cargo run -p heronite-metadata-ext --example run -- ../heronite-addons-official/metadata/psn find "God of War Ragnarök"
cargo run -p heronite-metadata-ext --example run -- ../heronite-addons-official/metadata/psn find "Bloodborne" --platform ps4 --language pt-BR
cargo run -p heronite-metadata-ext --example run -- ../heronite-addons-official/metadata/psn search "doom"
cargo run -p heronite-metadata-ext --example run -- ../heronite-addons-official/metadata/psn fetch en-us/UP9000-CUSA00900_00-BLOODBORNE000000 --set playersScore=true
```

"PlayStation", "PS4" and "PS5" are trademarks of Sony Interactive
Entertainment. Product names, descriptions and pictures belong to Sony and
the games' publishers. Heronite keeps them only in your local library, as
it does for the other sources.
