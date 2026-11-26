# Dusk Shelves

Shelves of covers over each game's own art, in the amber and plum of dusk,
with a cover grid for the whole library.

- **Home**: Shelves: the focused game's logo and facts on top, then your
  recent games, favourites, installed games, the ones added lately, and
  short games for an evening.
- **Library**: every game in a cover grid, the game's details on the
  right; LT / RT jump through the letters.
- **Background**: the focused game's art (its cover, blurred, when it has
  no wide art), drifting slowly under a plum shade.

It is also a small example of a console theme package:

```text
dusk-shelves/
├── console-theme.json   the theme (what Settings → Console mode → Export writes)
├── preview.webp         its picture in the lists, 960×540
├── README.md
└── LICENSE
```

A theme can also bring a background picture of its own: put it in
`images/` and set `"background": { "source": "image", "image":
"images/<file>" }`.

MIT licence. The preview shows game art owned by its publishers; it is not
covered by the MIT licence.
