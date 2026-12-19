#!/usr/bin/env bash
# Writes a copy of the extension that answers from `.dev/fixtures.js` in
# place of Sony's servers: the same manifest and script, with `lib/http.js`
# swapped for `.dev/http.js`. For trying it in Heronite without an account.
#
#   usage: .dev/copy.sh <out-dir>
#   then:  heronite-rs --ext-dev <out-dir>
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
out=${1:?usage: .dev/copy.sh <out-dir>}
mkdir -p "$out/lib"
cp "$here"/extension.toml "$here"/main.js "$here"/LICENSE "$out"/
for f in icon.png README.md; do
  if [[ -f $here/$f ]]; then cp "$here/$f" "$out/"; fi
done
cp "$here"/lib/*.js "$out"/lib/
cp "$here"/.dev/http.js "$out"/lib/http.js
cp "$here"/.dev/fixtures.js "$out"/lib/fixtures.js
echo "wrote $out"
