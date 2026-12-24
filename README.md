# Which Screen

Pick a film and a day, and see every London venue showing it, with times and booking links.

The app is `index.html`, with guide ticket prices in `prices.js`. There is no server or build step: the page reads
[Clusterflick's per-venue datasets](https://clusterflick.com/datasets/) in the visitor's browser,
and keeps the download on their device until a new release is out.

- Screening data from [Clusterflick](https://clusterflick.com) (CC BY 4.0). The credit in the footer must stay.
- TMDB metadata in those files is not covered by that licence, so only the TMDB id is used, to group titles.
- Clusterflick's `data-combined` file is not licensed for reuse. Do not switch to it.
- Posters and film years come from Wikipedia, found through Wikidata by film id, in the visitor's browser.
- `prices.js` is a hand-checked guide. Each entry names its source. Recheck it now and then, update the date at
  the top, and leave out any cinema that does not publish its prices.
