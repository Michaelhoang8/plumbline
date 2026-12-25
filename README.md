# plumbline

<p align="center"><img src="docs/media/towers.webp" alt="Four towers of blocks build themselves. Two stand straight. Two have holes all over and lean. Then a slider shows how few mistakes ten checks can find" width="100%"></p>

Four people built the same little blogging app, and they all promised to follow the same rules. I ran each one for real and
checked all 58. Every block is a rule. Where a block's missing, the app broke that rule, and the more it breaks the more it
leans.

**[See the towers](https://michaelhoang8.github.io/plumbline/)**. Pick any block to see what was sent and what came back. It
all runs again every Monday.

## What it found

| App | Written in | Rules that work | The one to read first |
|---|---|---|---|
| Go + Gin | Go | 57 of 58 | Turns away browsers on other websites. The question a browser asks first gets a 404 |
| Django Ninja | Python | 54 of 58 | Liking an article twice crashes it, and so does a forged login |
| Express + Prisma | TypeScript | 25 of 58 | Following somebody who doesn't exist crashes it. Its error messages are in a shape of their own |
| Spring Boot | Java | 23 of 58 | Posting an article without any tags crashes it, and tags are meant to be optional |

A robot also used the app's real website like a person would. It signed up, wrote a post, left a comment, liked it, followed
somebody, changed its settings and signed out. All 9 jobs worked.

A missing block isn't always a mistake. Two of the apps are older than some of the rules, so the page shows the rule beside
what happened and you can decide.

## What if you only had time for ten?

58 checks on every change is a lot, so I wanted a short list that finds nearly everything. There isn't one.

| Checks you run | The best ones, once you've seen the answers | Pulled out of a hat | The best ones for the other three apps |
| --- | --- | --- | --- |
| 10 | 21 of 40 mistakes | 10 | 12 |
| 20 | 31 | 17 | 19 |
| 30 | 40 | 23 | 23 |

Most mistakes only show up in one check, and every app is broken in its own way. Knowing what's wrong with three of them
hardly helps with the fourth.

## How it works

- **The checks** are written in TypeScript with Playwright Test. Every answer is compared with the rulebook's own OpenAPI
  file, and each check says which part of the rules it's from.
- **One set of checks, any number of apps.** Adding a fifth is a line in `subjects.json` and a command in `tools/backend.sh`.
- **Nothing's pretend.** Each app is built from a fixed version of its own code and really runs. The website's calls are
  pointed at my copy, so nothing goes to anybody else's server.
- **Three goes each, and no second chances.** A check that passes some runs and fails others is shown as "sometimes". It's
  never retried until it passes.
- **One mistake, one entry.** If an app falls over while a check is getting ready, that check is marked "couldn't get to it".
  What knocked it over is counted once.
- **Can everybody use it?** axe-core looks over three pages for things like buttons with no name, and found serious
  problems on all three.
- **It runs itself.** `.github/workflows/conformance.yml` starts a database and all four apps, runs everything, and puts the
  new results on the website.

## Run it

```bash
npm ci
npx playwright install --with-deps chromium

tools/backend.sh fetch django && tools/backend.sh run django &   # Python 3.13
tools/backend.sh wait django

BACKENDS="django=http://127.0.0.1:8001/api" npx playwright test
node tools/report.mjs && node tools/serve.mjs site 4300           # open http://127.0.0.1:4300
```

For the browser tests, build the frontend with `tools/build-frontend.sh`, serve it with `node tools/serve.mjs subjects/angular/dist/angular-conduit/browser 4200`, and set `FRONTEND_URL=http://127.0.0.1:4200` and `E2E_API=http://127.0.0.1:8001/api`. The Go, Express and Spring backends need Go 1.24, Node 22 with Postgres, and Java 11. The CI workflow shows the exact setup.

## Good to know

- It's one fixed version of each app, so this isn't about what its makers have now.
- Each app runs the way its makers set it up for development. A newer version of one of Django's parts could change what a
  forged login does.
- The checks run one at a time, because the small databases some of these use can't cope with more.
- The robot only uses the Django app, in Chromium.
- A program can only spot some of what makes a page hard to use. Passing doesn't mean everybody can use it.
- The rules disagree with themselves in one place, about two articles with the same title. I check the one that says they
  should both be allowed.

## Checking the checker

```bash
npx tsc -p .
node --test tests/unit/*.test.mjs
```

`tools/check-report.mjs` stops the results being published if the run itself went wrong. CI then opens the page in a real
browser and clicks around it, on a computer and at phone size.

## Licences

The rulebook (`spec/openapi.yml`) is MIT licensed, © 2021 Thinkster and © 2026 c4ffein. See `spec/README.md`. The apps belong
to the people who made them, and they're downloaded when the checks run, not copied here. The lettering is Baloo 2 and
Signika, both under the SIL Open Font License, with copies in `site/fonts`.
