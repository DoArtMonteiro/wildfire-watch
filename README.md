# WildfireWatch

A full-screen map of global wildfire activity built from NASA FIRMS satellite detections. It refreshed hourly while it ran.

**Status: completed project, not live.** Continuous monitoring has stopped. The last successful snapshot is from 4 November 2026; since then every hourly refresh has failed, so the deployed map shows that old snapshot. The author considers the project finished because the satellite data feed it was built on, the Suomi NPP VIIRS near-real-time product (`VIIRS_SNPP_NRT`), ended. NOAA announced that it would end delivery of all remaining Suomi NPP science products, VIIRS included, on or after 2 November 2026, and told users to move to NOAA-21 and NOAA-20 products ([NOAA notice](https://www.nesdis.noaa.gov/news/cessation-of-suomi-national-polar-orbiting-partnership-s-npp-data-users-onafter-november-2-2026)). The notice does not mention FIRMS, and that this ended the project's feed is the author's statement, not something this repository can show. As of 15 December 2026 the project has not been moved to a replacement feed, and no other feed is wired in.

Anything the deployed map shows is a historical capture, not current data, and must not be used to judge a real fire. The project is kept as a record of the engineering.

While it ran, a visitor could select any detection on the map, or pick one from the panel's keyboard-accessible list of the most intense detections, to see what the satellite measured (radiative power, acquisition time, the source's confidence), where the data came from, a labelled burned-area estimate, model weather, the nearest air-quality reading and related news. The overview said whether the data was current, the last refresh had failed, or the snapshot was out of date. Interface in European Portuguese and English, dark by default.

WildfireWatch is an unofficial portfolio project. Satellite detections arrive a few hours late, not every thermal anomaly is a wildfire, a satellite cannot tell whether a fire is active, contained or out, and every area or air-quality figure is an estimate. In an emergency, call 112.

## Motivation

Portugal burns every summer, but information about a fire can be hard to piece together. It may be split between news tickers, civil protection PDFs, and satellite portals built for researchers rather than people trying to understand smoke on the horizon. Meanwhile, Flightradar24 has shown people that a live system can be understood by looking at a map.

That gap is the whole project: take fire data that already exists in the open and make it legible at a glance, for a casual visitor, in their own language.

This is also a portfolio project. The goal is a working product that uses real data, not a demo with a "coming soon" label behind every button.

## Problems worth solving

**The global feed is too big for a browser.** FIRMS returns every thermal anomaly on Earth for the requested window, which can create a multi-megabyte payload full of redundant points. Simple truncation can drop whole regions. Sorting by intensity alone would let agricultural burns in Africa crowd out other detections. Instead, the Worker keeps every detection in Portugal, reserves part of the budget for the highest radiative power worldwide, and fills the rest round-robin over a 2° grid so no continent goes dark.

**Satellites report heat, not fires.** FIRMS provides hot pixels, while people look for incidents. Calling a pixel an "active fire" with a "severity" claims more than the data supports. The model keeps observations (what VIIRS measured), derived values (what WildfireWatch computes, labelled as estimates) and operational status (which only an authority can report, so it is "unknown" here) apart. The map clusters detections only for display, and at detail zoom draws each one as its real sensor pixel, not as a perimeter.

**A recent snapshot is not the same as current data.** If the 13:00 refresh succeeded and the 13:05 one failed, a visitor at 13:10 should not be told the data is current. Snapshot freshness and ingest health are tracked separately, the panel combines them honestly, and repeated failures can notify the maintainer on Discord or Telegram.

**A page load must never wait on NASA.** The upstream API is slow and rate-limited. An hourly Worker cron (while the project ran) decoupled them: ingestion wrote a processed payload to KV, requests only ever read KV. Users never feel the upstream latency, and the map key is never exposed.

**The edge has no Node.** Running Next.js on Cloudflare Workers through OpenNext means server code cannot rely on Node built-ins such as `fs` or `path`. Every dependency must respect that constraint.

**Portuguese is not one language.** The UI is European Portuguese, and the most common way that slips is a stray Brazilian form or a gerund construction. That's guarded by a test (`npm run test:language`) that scans the Portuguese interface and legal copy, rather than by vigilance.

## Why it's built this way

Wildfire data sources differ in field names, units, confidence scales, update frequency, and geographic coverage. Without an adapter layer, the interface tends to depend on whichever feed it started with.

Here every source is mapped into one normalized model (`src/lib/wildfire/types.ts`) before it reaches a component, and every observation keeps a reference to its dataset's provenance. The map and panel never parse a provider format. Adding EFFIS or the Portuguese civil protection feed means writing an adapter and a reconciliation step, not touching the UI.

```
NASA FIRMS CSV ──┐
EFFIS (planned) ─┼─→ adapter ─→ observations + provenance ─→ map / panel
ANEPC (planned) ─┘                    (+ feed health)
```

## How the data flows

The Cloudflare Worker cron job was scheduled hourly (`workers/firms-ingest.ts`) while the project was live. It streamed the last three days of VIIRS thermal anomalies for the whole world, and wrote a processed snapshot to KV, with an ingest-health record beside it. A snapshot was replaced only by a complete worldwide feed; any failure kept the last known-good one. The app read from KV, so a page load never waits on NASA. That is why the map still shows the snapshot of 4 November 2026: the job has kept failing since the feed ended and has kept that snapshot.

The raw global feed is far larger than a browser should receive, so ingestion samples it: up to 15,000 points, every detection in Portugal, 1,500 slots for the highest radiative power, and a round-robin over 2° cells for the rest. Overview figures describe this sample, and the panel says so.

When a visitor selects a detection, the panel fetches full-resolution FIRMS detections around it, a place name (Nominatim), the nearest PM2.5 reading (OpenAQ) and headlines (Google News RSS) through Worker routes that round inputs, cache results and cap upstream calls. Model weather comes straight from Open-Meteo in the browser.

[docs/operations.md](docs/operations.md) covers the data model, feed health, alerts, API protection, the free-plan budget and the live smoke checklist. [docs/compliance.md](docs/compliance.md) covers the legal and third-party review.

## Stack

Next.js App Router · TypeScript · MapLibre GL JS 6 via react-map-gl · Turf.js · Tailwind · Playwright

Deployed to Cloudflare Workers through the OpenNext adapter, which is the constraint that shapes the server code: no Node built-ins, no `fs`, no `path`. Everything runs on free tier.

The map needs a browser with WebGL2. Without it, the map area says the interactive map is unavailable on that browser, and the panel, the detection list and the detection details work as usual.

## Running it

```bash
npm install
npm run dev
```

Live FIRMS data requires a NASA map key in `FIRMS_MAP_KEY` (available free from firms.modaps.eosdis.nasa.gov); see `.env.example` for the other optional secrets. Without a key the map has no snapshot to show. For interface work offline, the end-to-end setup serves the production build with a deterministic synthetic snapshot:

```bash
npm run build:cloudflare
node e2e/support/start-server.mjs   # http://127.0.0.1:8788, synthetic data in local KV
```

```bash
npm test                 # unit and static tests
npm run test:unit        # every *.test.ts; `npm run test:unit -- viirs` filters by path
npm run test:static      # contrast floor, icon semantics, PT-PT copy, legal links, no trackers
npm run test:e2e         # Playwright against the production build, third parties stubbed
npm run typecheck
npm run lint

npm run deploy           # build + ship to Cloudflare
```

## Deployment

GitHub Actions (`.github/workflows/deploy.yml`) is the only deploy path. On every push to `main` it runs, in order, and stops at the first failure:

1. `npm test`
2. `npm run typecheck`
3. `npm run lint`
4. `npm run build:cloudflare` (`opennextjs-cloudflare build`, which creates `.open-next/worker.js` and `.open-next/assets`; on `main`, the CARTO basemap key `CARTO_API_KEY` is passed to the build)
5. `npm run test:e2e` (Playwright report, traces and videos are kept when it fails)
6. `npm run deploy:cloudflare` (needs the `CLOUDFLARE_API_TOKEN` secret)

Pull requests to `main` run steps 1 to 5 and never deploy. `npm run deploy` still builds and deploys in one go for local use.

Cloudflare's own Git integration (Workers Builds) is disconnected on purpose. Reconnecting it would deploy every push twice, and with its default commands the build fails, because plain `next build` never produces `.open-next/assets`.

## Legal, privacy and accessibility

The site sets no cookies, has no analytics, accounts, forms or advertising, and stores only the visitor's language and theme in `localStorage`. The visitor's browser does talk directly to CARTO, Esri and Open-Meteo, which the privacy policy discloses and the Content Security Policy enforces.

- `/sobre`: what the data is and is not, methodology, data sources and attributions, contact and accessibility statement.
- `/privacidade`: privacy and cookie policy (GDPR, Portuguese Law 41/2004).
- `/termos`: terms of use.

Legal copy lives in `src/lib/legal/` in both languages; the operator's identity and contact channel live in `src/lib/site.ts`. Adding advertising or visitor statistics would require a consent banner and an update to the privacy policy first.

## Status

Completed and not live; see the status note at the top. The adapter layer and the feed-health model were built so that a second source could be added without overwriting what FIRMS measured. The only adapter in this version uses FIRMS. An ANEPC adapter was written in [draft PR #6](https://github.com/DoArtMonteiro/wildfire-watch/pull/6) and never merged; an EFFIS adapter was planned and not written.
