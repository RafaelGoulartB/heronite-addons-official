# Checks

Trying this extension for real needs a PlayStation account. These files
check everything else without one. They are left out of the package
(folders whose name starts with a dot are).

| File | |
| --- | --- |
| `fixtures.js` | Answers shaped like the PlayStation App's API: twelve games (their names and pictures are the store's public ones) and their trophy lists. The play times, dates and trophies are made up. |
| `http.js` | A stand-in for `lib/http.js` that answers from `fixtures.js` in place of Sony's servers, as an account that is signed in. It uses no `URL` or `URLSearchParams`: Heronite's script engine has neither. |
| `check.mjs` | Runs the handlers in Node against `http.js` and a stand-in for Heronite's host calls: what is asked of Sony, and what is given to Heronite. |
| `copy.sh` | Writes a copy of the extension with `lib/http.js` swapped for `http.js`, to run in Heronite itself. |

```sh
node .dev/check.mjs

.dev/copy.sh /tmp/psn-library-check
heronite-rs --ext-dev /tmp/psn-library-check   # then: Ctrl K → "PlayStation: sync library"
```

In the copy a sync answers at once with the twelve games. Its **Sign in**
button still opens Sony's real page; the command needs no sign-in there.

What the checks do not cover: Sony's servers themselves, and the sign-in
window. The addresses were checked without an account (an unknown token is
refused with 401, the sign-in code request answers "sign in first").
