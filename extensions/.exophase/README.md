# Checking the two Exophase importers

`google-play-library` and `nintendo-library` are independent Heronite
stores. Each has its own manifest, platform matcher and icon. Both ship
the same three modules in `lib/`. Heronite loads modules only from inside
the extension, so each source folder can be checked, packed or used with
`--ext-dev` on its own.

Edit the shared modules in `google-play-library/lib` and copy them to
`nintendo-library/lib`. From the repository root, with Node.js 22.7 or
later and Heronite on the path, run

```sh
cp extensions/google-play-library/lib/*.js extensions/nintendo-library/lib/
node --test extensions/.exophase/test.mjs
for id in google-play-library nintendo-library; do
  heronite-rs ext check "extensions/$id"
  heronite-rs ext pack "extensions/$id" extensions/packages
done
```

The tests compare the shared modules byte for byte and drive the exported
handlers with synthetic profiles, pages and file picks. They never send a
request or open a real library. When changing a released extension, raise
its version before packing. A shared module change affects both packages.

To regenerate either icon use
`rsvg-convert -w 256 -h 256 -o icon.png .tools/icon.svg` in its source folder.
The tests and the SVGs stay outside the packages.
