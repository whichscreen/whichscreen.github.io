# Which Screen

Pick a film and a day, and see every London venue showing it, with times and booking links.

The app is `index.html`, with guide ticket prices in `prices.js`. There is no server or build step: the page reads
[Clusterflick's per-venue datasets](https://clusterflick.com/datasets/) in the visitor's browser,
and keeps the download on their device until a new release is out.

- Screening data from [Clusterflick](https://clusterflick.com) (CC BY 4.0). The credit in the footer must stay.
- TMDB metadata in those files is not covered by that licence, so only the TMDB id is used, to group titles.
- Clusterflick's `data-combined` file is not licensed for reuse. Do not switch to it.
- Posters and film years come from Wikipedia, found through Wikidata by film id, in the visitor's browser.
- Films with no poster there use TMDB's. `log/posters.py` looks them up every morning (`.github/workflows/posters.yml`,
  repository secret `TMDB_KEY`) and replaces the `posters` branch. TMDB's terms: non-commercial use, keep the logo and
  notice in the footer, and keep nothing of theirs for over 6 months, so that list must never be committed to main.
- Ticket prices: `log/collect.py` runs every morning on GitHub (`.github/workflows/prices.yml`) and writes the log in
  `log/` and `price-log.js`. `prices.js` holds each cinema's rule for which rate applies when.
  Nothing is averaged. The most recent price wins, for the same cinema, weekday, part of day, screen and format.
- To add a price you have seen, add a line to `log/sightings.csv` with the cheapest adult price including fees.
  Leave `screen` empty unless the price is only for that screen.
- Only read a cinema automatically if its robots.txt and terms allow it. Vue's terms ban it (4.4 and 4.5).
