# Reviews & Scores

Compare critics, players and your own score on the game's page, in the grid
drawer and in console mode. Choose the source for critics and players
independently. The Steam tab shows all-time and recent reviews together.

Pick a score from 1 to 10 to change Heronite's own rating. Click the
same score again or use the undo icon in the header to clear it. A 9 is
4½ stars. Your existing rating keeps its precision until
you edit it. Disabling the extension brings back Heronite's rating control.

On desktop builds with HUI scale support, hovering previews a score
without saving it. Earlier builds show numbered buttons and smaller
badges. The same package works with either set of controls.

## Find reviews

Opening a game looks up missing and outdated scores. The refresh icon
checks again immediately. In the command palette or extension settings,
**Fetch missing and outdated reviews…** does this for the whole visible
library after confirmation. Close the dialog to stop. Completed results
are kept. Starting Heronite rebuilds the filters from local data.

| Source | How it matches | What's shown |
| --- | --- | --- |
| Steam | The game's Steam app ID, including metadata matches | Positive reviews, all time and last 30 days, with counts and verdicts |
| Metacritic | Steam's store details | Critic score and review link where available |
| Library | Heronite's existing critic score | A single score, including scores from metadata imports |
| GOG | Native GOG product ID or a manual link | Player average out of five and rating count |
| Epic Games | Manually linked sandbox ID | Player average out of five |
| IGDB | Steam app ID or a manual IGDB game ID | Critic score and player average out of ten, with counts |

Use the chain icon to override an ID or enter a manual critic score (0–100).
Clear the field to remove the override. The GOG field also accepts an
api.gog.com/products/ address. Epic requires the sandbox namespace, which
Heronite does not expose to extensions.

Switch sources on or off in the extension settings. IGDB is off by default.
It needs your own Twitch application client ID and secret in these settings.
Extensions cannot reuse the app's credentials.

## Collection

Under **Reviews & Scores** in the view menu, sort by critics, players or
your score, or filter each by band. The cutoffs are 90, 75, 50 and 20 on
a 100-point scale. Games without a score have a separate filter.

- Critic priority is manual, Metacritic, IGDB, then library metadata.
- Players use the game's store first, then Steam, GOG, Epic and IGDB.
  The recent Steam score is a fallback when no overall score exists.
- Cover badges show your score out of ten, otherwise the critic or player
  score out of 100. You can turn badges off.

The extension publishes filters and sort orders. The extension API does
not add grouping fields or rules to Heronite's smart category editor.
Heronite manages personal ratings. Links, manual critic scores and review
summaries are local to this extension.

## Privacy and cache

The extension reads games and writes only the personal rating you edit.
Lookups send product IDs to enabled services. GOG and Epic also receive
product IDs to resolve links. Twitch handles IGDB authentication. The
client secret stays in the system keyring and the token stays in memory.
No personal ratings or game titles are sent.

Steam and Metacritic summaries last 30 days. Other lookups last one day.
If a request fails, the previous result for that product remains visible.
The extension keeps summaries, not individual review text.

## Development

Run the offline tests with `node --test .tools/test.mjs` from this folder.
Use `heronite-rs --ext-dev .` to try it. From the repository root, run
`heronite-rs ext check extensions/reviews-and-scores` and
`heronite-rs ext pack extensions/reviews-and-scores extensions/packages`.

Based on the feature proposed by [pandarynka in Heronite #617](https://github.com/RafaelGoulartB/Heronite/pull/617).
