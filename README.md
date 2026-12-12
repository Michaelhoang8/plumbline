# plumbline

**Automated quality checks for real open-source software.** RealWorld is a small blogging app that people have built over and over, in different languages, all promising to follow one shared rulebook (an API specification). plumbline takes four of those builds, runs each one for real, and checks it against 58 rules from that rulebook, then drives the app's actual web frontend in a browser like a reader would. Each finding comes with the requests that were sent and the answers that came back.

**Live results: https://michaelhoang8.github.io/plumbline/** (rerun every week on GitHub Actions)

![Each backend hangs as a plumb line; the more rules it misses, the further it leans](docs/media/walkthrough.gif)

## What it found (run of 12 December 2026)

| Backend | Language | Rules met | Most telling finding |
|---|---|---|---|
| Go + Gin | Go | 57 of 58 | Refuses browsers on other origins: the CORS preflight `OPTIONS` gets a 404 |
| Django Ninja | Python | 54 of 58 | Favoriting an article twice crashes with a 500; a forged login token also gives a 500 instead of 401 |
| Express + Prisma | TypeScript | 25 of 58 | Following an unknown user or favoriting a missing article crashes with a 500; error bodies use their own shape |
| Spring Boot | Java | 23 of 58 | Creating an article without the optional `tagList` crashes with a 500; 15 error responses use a non-spec shape |

In the browser, the unmodified Angular frontend completed all 9 reader journeys: sign up, publish with Markdown and tags, comment, favorite, follow, edit settings, sign out, and a script-injection check. An earlier run flagged the settings journey as unsteady (2 of 3 passes). The repeat runs exist to catch exactly that. The cause turned out to be a race in the test harness itself, and it has been fixed. Its pages failed the automated accessibility checks: 47 colour-contrast failures on the home page, no `lang` on the page, and 10 images without alt text.

A miss is not always a bug. Express (last changed January 2024) and Spring (June 2022) predate parts of the current spec, such as `409` for a taken username. The console shows the rule and the spec passage behind every check, so you can judge each finding for yourself.

![Misses grouped by root cause, so one bug shows up once](docs/media/root-causes.png)

![The evidence for one finding: the rule, the failure, and the exact HTTP exchange](docs/media/evidence.png)

![Browser journeys and accessibility findings](docs/media/browser-checks.png)

## How it works

- **Contract tests (Playwright Test, TypeScript).** 58 API checks across accounts, profiles, articles, favorites, comments, tags and CORS. Every response is validated against the spec's own OpenAPI 3.1 schemas with Ajv. Status codes, validation messages (`can't be blank`, `is invalid`, `has already been taken`), ordering and paging come from the spec's written rules. Each test title starts with its ID (`AUTH-05`) and carries the spec passage it tests.
- **One suite, many targets.** Each backend is a Playwright project (`api:django`, `api:gin`, …) chosen with the `BACKENDS` variable, so adding a fifth implementation is one line in `subjects.json` and one start command in `tools/backend.sh`.
- **End-to-end tests.** The real Angular frontend is built from its repo. Its API address is hard-coded to the public demo, so the browser fixture reroutes those calls to a local backend. No test traffic reaches anyone else's server, and the frontend runs unmodified.
- **Accessibility.** axe-core checks three pages against WCAG 2.1 A and AA, and serious or critical problems fail the check.
- **Flakiness is measured, not hidden.** Retries are off and every check runs three times (`--repeat-each=3`). A check that passes some runs and fails others is reported as *unsteady* rather than quietly retried into a pass.
- **Root causes, not pile-ups.** When a test's setup fails (for example, the backend can't create an article), the check is marked *blocked*, not failed. The bug that caused it is tested once, in its own check.
- **CI.** `.github/workflows/conformance.yml` starts Postgres, builds and runs all four backends from pinned commits, builds the frontend, runs the suite, writes `site/data/report.json` with `tools/report.mjs`, sanity-checks it with `tools/check-report.mjs`, and publishes the console and the full Playwright HTML report to GitHub Pages.

## Run it yourself

```bash
npm ci
npx playwright install --with-deps chromium

tools/backend.sh fetch django && tools/backend.sh run django &   # Python 3.13
tools/backend.sh wait django

BACKENDS="django=http://127.0.0.1:8001/api" npx playwright test
node tools/report.mjs && node tools/serve.mjs site 4300           # open http://127.0.0.1:4300
```

For the browser tests, build the frontend with `tools/build-frontend.sh`, serve it with `node tools/serve.mjs subjects/angular/dist/angular-conduit/browser 4200`, and set `FRONTEND_URL=http://127.0.0.1:4200` and `E2E_API=http://127.0.0.1:8001/api`. The Go, Express and Spring backends need Go 1.24, Node 22 with Postgres, and Java 11. The CI workflow shows the exact setup.

## Honest scope

- **Pinned commits, not live projects.** Every backend and the frontend are tested at the commit in `subjects.json`. Findings describe those commits, not the maintainers' current code.
- **Development setups.** Each backend runs with its own development configuration (Django on in-memory SQLite, Gin and Spring on SQLite, Express on Postgres). Django's dependencies are pinned in `tools/backend.sh` because the project leaves some unpinned; a newer `jwtninja` could change the forged-token result.
- **One test at a time.** Tests run with a single worker because SQLite-backed dev servers lock under parallel writes. That is a property of the setups, not of the apps.
- **Browser tests use one backend.** The journeys run against Django only, in Chromium only. Web fonts and the icon font are blocked to keep runs deterministic. One test clicks the comment-delete icon with a dispatched event because the blocked font gives it no size.
- **Automated accessibility is a floor.** axe-core finds roughly the machine-checkable share of WCAG issues. Passing it would not mean a page is accessible.
- **The spec contradicts itself in one place.** It lists `409` for creating an article but also says duplicate titles must get distinct slugs. plumbline tests the distinct-slug rule (`ART-04`).

## Credits

The RealWorld API spec (`spec/openapi.yml`) is MIT-licensed, © 2021 Thinkster and © 2026 c4ffein; see `spec/README.md`. Each backend and the frontend belong to their maintainers and are fetched at test time, not copied into this repo. The console's fonts are Archivo and IBM Plex Mono, both under the SIL Open Font License.
