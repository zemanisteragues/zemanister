# Publishing the portfolio

The game stays at `/`. Share `/portfolio/` for the written portfolio and `/?for=recruiter`
for the tour. The written site includes `/about/`, `/experience/`, `/resume/`, `/projects/`
and one page at `/projects/<id>/` per project. Readers can follow these links without
JavaScript or WebGL. Ordinary `/?view=page` links forward to the written site before
loading the game. Game flags and college links keep the in-game reader.

## Build and check

Use the npm scripts so Vite loads `scripts/site.config.ts`. The site config extends the
game config, generates the static pages and sitemap, and fills in the home page metadata.
Run the following from the repository root with Node 22.12+ on the 22.x line, 24.x
or 26+. With Chrome installed, `npm ci` followed by `npm run test:all` runs the entire
sequence including browser tests. For just the Node and build checks, run

```sh
npm ci
npm test
npm run build
npm run check:site
node scripts/delivery.mjs --dist dist
```

The offline checks verify HTML, canonical URLs, social previews, structured data,
sitemap coverage, links, fragment targets, draft visibility, and gzip size limits. Run
`npm run check:site -- --external` separately to check the public destinations. Redirects,
blocked requests and timeouts need individual review.

After a build, `npm run test:browser -- --built` starts its own preview and runs the
startup smoke tests, Cucumber scenarios and desktop and mobile project pad checks
in sequence. The demo tests also cover the written site with scripting off, the legacy
redirect and a missing URL. GitLab's `browser-smoke` job runs against the build artifact.
To use the same browser option locally, run

```sh
./node_modules/.bin/playwright-core install --only-shell chromium
npm run test:browser -- --built --bundled
```

See [development.md](development.md#browser-suites) for focused runs and Cucumber tags.
To run the standalone scripts by hand instead, start one production preview with
`npm run preview -- --host 127.0.0.1 --port 5191 --strictPort`.
In another terminal run the following in order, then stop the preview.

```sh
node scripts/demos.mjs --url 'http://127.0.0.1:5191/?q=low'
node scripts/demos.mjs --url 'http://127.0.0.1:5191/?q=low' --mobile --reduced
node scripts/tools.mjs --url http://127.0.0.1:5191/ --only route --quality low --recruiter
```

After stopping the preview, run `npm run check:vitals` to repeat three cold homepage
visits in Chrome. This command starts and closes its own loopback server. It serves
Brotli-compressed files and simulates a 390 × 844 phone with 3× CPU slowdown,
4 Mbps download and 80 ms latency. Compare LCP, the time until Start is visible,
Start tap latency and the slowest input across Start, Pause, Tools and the tour menu.
Use `npm run check:vitals -- --dist path/to/another/build --runs 5` to compare a saved build.

For a driving check, run `npm run check:vitals -- --drive --warm --runs 5`. Each pair
uses a fresh browser context for the first visit and reuses its HTTP cache for the second.
All times start at navigation except the input durations. `readyMs` records when the
running game reveals Start. The test taps the visible button and presses W at
`throttleAtMs`. It records `driveMs` when the rover has moved at least 10 cm with
positive throttle. This includes the test's time to activate the controls. To measure
desktop separately, add `--desktop` for a 1440 × 900 viewport, 40 Mbps download,
20 ms latency and native CPU speed. Compare medians within the same profile.

## Editing

- Keep the owner’s copy, job periods, contact details and project links in `src/content.ts`.
  Set `current: true` on active roles. Leave unpublished material marked as a placeholder.
  Review drafts on the development server with `?for=college&checklist=drafts`.
- Add technical case studies in `scripts/project-notes.mjs` under the same project IDs.
  Use the linked project or its published documentation to check each worked example.
  The Hive image in `public/hive-editor.png` comes from the [project README](https://github.com/zemanisteragues/hive).
- The web résumé and [one-page PDF](../public/Vimanyu-Sharma-Resume.pdf) share
  `resumeData` in `scripts/resume.mjs`. After changing that content, run
  `python3 scripts/resume-pdf.py` with ReportLab installed, review the PDF, then rebuild.
  The normal npm build copies the checked-in PDF and needs no Python runtime.

## Deployment and indexing

1. Publish the contents of `dist/` at the root of `https://vimanyusharma.com/`. Configure the
   apex and www hosts with working DNS and TLS. Preserve directory indexes and serve
   `404.html` with HTTP 404 for unknown paths. Remove any catch-all rewrite to the game.
2. For Cloudflare Pages, the build includes an [advanced-mode worker](https://developers.cloudflare.com/pages/functions/advanced-mode/)
   that forwards static requests to `env.ASSETS`, redirects HTTP and www to the HTTPS apex,
   and handles the optional metrics endpoint. Keep the [header rules](https://developers.cloudflare.com/pages/configuration/headers/)
   and [redirect rules](https://developers.cloudflare.com/pages/configuration/redirects/) in the output.
   Other platforms need equivalent host and path rules. Redirect `/play` and `/play/` to `/`,
   and `/portfolio.html` to `/portfolio/`. Preserve query strings.
3. Revalidate HTML on each visit. Serve the physics binary as `application/wasm` for
   streaming compilation. Enable Brotli for WebAssembly, scripts and styles, and cache
   fingerprinted files in `/assets/` as immutable for one year. Send `X-Robots-Tag: noindex`
   for the PDF so the web résumé is the search destination. Verify delivery after publication
   with `node scripts/delivery.mjs --url https://vimanyusharma.com/`.
4. Verify the [Search Console property](https://support.google.com/webmasters/answer/9008080?hl=en).
   For URL-prefix verification by HTML tag, set `VITE_GOOGLE_SITE_VERIFICATION` at build time
   to the tag’s public content value and rebuild before verifying. A verified domain property
   can use DNS directly. [Submit the sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
   at `https://vimanyusharma.com/sitemap.xml`. Check the homepage, written portfolio and
   one project in URL Inspection after publication.

## Optional field measurements

Collection is off by default. To enable it on Pages, add an
[Analytics Engine binding](https://developers.cloudflare.com/pages/functions/bindings/#analytics-engine)
named `VITALS` with a dataset such as `portfolio_vitals`. Set the build variable
`VITE_VITALS_SAMPLE_RATE=0.1` for a 10% sample and redeploy. The valid range is greater
than 0 through 1. Set the rate to 0 or remove it and rebuild to stop collection.
Other hosts need a same-origin `POST /api/vitals` handler before enabling collection.

In a sampled visit, check for HTTP 204 on the POSTs. A 503 means the binding is missing.
The site respects Global Privacy Control and Do Not Track. The reports omit cookies,
IDs, full URLs, error details and saved progress. The observer and game summary sample
independently. Treat counts as events, never as unique visitors.

| Dataset field | Meaning |
| --- | --- |
| `blob1` | LCP, INP, CLS, visit, project, contact, resume, error, rejection or game |
| `blob2` and `index1` | world, portfolio, about, experience, resume or projects |
| `double1` | LCP or INP in milliseconds, unitless CLS, 1 for an event or game readiness in milliseconds |
| `double2` through `double5` | Game reports only, in order of frame samples, FPS, low 1% FPS and p95 frame time in milliseconds |

Use the [Analytics Engine query API](https://developers.cloudflare.com/analytics/analytics-engine/get-started/)
to compare the 75th percentile by section. Track mobile and desktop separately in Search
Console when field data becomes available. The [Core Web Vitals targets](https://web.dev/articles/vitals)
are LCP at most 2.5 seconds, INP at most 200 ms and CLS at most 0.1. A lab tap measures
one interaction. Field INP accounts for interactions across a visit. Track time to
the Start button separately from the first large content paint.

This query uses [weighted percentiles](https://developers.cloudflare.com/analytics/analytics-engine/sql-reference/aggregate-functions/#quantileexactweighted)
to account for Analytics Engine sampling. Replace the dataset name if needed.

```sql
SELECT blob2 AS section, blob1 AS metric,
       SUM(_sample_interval) AS reports,
       quantileExactWeighted(0.75)(double1, _sample_interval) AS p75
FROM portfolio_vitals
WHERE timestamp >= NOW() - INTERVAL '28' DAY
  AND blob1 IN ('LCP', 'INP', 'CLS', 'game')
GROUP BY blob2, blob1
ORDER BY section, metric
```
