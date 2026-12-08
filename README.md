# Kiku

Kiku is a single-user scrobble server that replaces Last.fm. It speaks the
part of the ListenBrainz API that scrobblers and a music site need, stores
listens in Cloudflare D1, and lets only its owner in through Cloudflare Access.

It serves these ListenBrainz endpoints under `/api/listenbrainz/1`:

- `POST /submit-listens` with `single`, `import`, and `playing_now` listens.
- `GET /validate-token`.
- `GET /user/{user}/listens`, `/listen-count`, and `/playing-now`.
- `GET /stats/user/{user}/artists`, `/releases`, `/recordings`, and
  `/listening-activity`, with `range`, `count`, and `offset`.

Feedback, playlists, recommendations, MusicBrainz mapping, and deleting
listens are left out.

## Covers

Listens, playing-now tracks, and release and recording stats carry a
`cover_url` field, which ListenBrainz does not have. It is your own cover for
the release if you set one. Otherwise, it is the Cover Art Archive's front
image for the listen's `release_mbid`. Without either, it is `null`.

Your own tools set covers through two more endpoints. They use the same base
URL and the same token as a scrobbler:

- `GET /kiku/covers/missing`, with `count` and `offset`, lists the releases
  with neither a release MBID nor a cover, most played first.
- `POST /kiku/covers` sets covers in bulk. Kiku matches a cover to listens by
  the exact artist and release text. A `null` URL removes a cover. Kiku accepts
  any absolute URL, with any scheme.

```sh
curl -X POST "$KIKU/api/listenbrainz/1/kiku/covers" \
  -H "Authorization: Token $TOKEN" -H 'Content-Type: application/json' \
  -d '{"covers":[{"artist_name":"*LUNA","release_name":"Rapture","cover_url":"https://example.com/rapture.jpg"}]}'
```

## Connect a scrobbler

1. Open the site and sign in with Cloudflare Access.
2. Create a token. Kiku shows it once.
3. In Pano Scrobbler, add a ListenBrainz-compatible server with the URL from
   the page, such as `https://kiku.example.com/api/listenbrainz`, and the
   token.

Another client sends `Authorization: Token <token>` to
`<url>/1/submit-listens`, as it would to listenbrainz.org.

## Apps and packages

- `apps/web` — Effect UI application, website Worker, and static assets.
- `apps/backend` — Effect RPC handlers, the API Worker entry, and the platform adapters.
- `packages/rpc` — the wire contract: RPC groups, schemas, declared errors, and the API path prefix.

## Get started

Requirements: Node.js 26 or newer and pnpm 12.

```sh
pnpm install
pnpm dev
```

The Alchemy stack creates the website and API Workers.

`pnpm seed` fills the running local stack with about two years of fake listens,
so the stats have something to show.

## Environment

Copy `.env.example` to `.env`. Sentry is optional: without a DSN the browser and
both Workers keep the SDK off. The source-map upload also needs
`SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT`.

A deploy also needs `OWNER_NAME` (the ListenBrainz user name), `OWNER_EMAIL`
(the Access identity allowed in), `KIKU_DOMAIN`, and `ACCESS_TEAM_DOMAIN`.
`pnpm dev` uses placeholders and skips Access.

The rate limit is declared in `alchemy.run.ts`. Change its `namespaceId` to a
value that is unique in your Cloudflare account.

## Orbs

The repository ships two executable scripts for Amp orbs. `.agents/setup`
installs the pinned Node.js and pnpm versions if they are missing, copies
`.env.example` to `.env` without overwriting an existing file, installs the
workspace dependencies, and patches Oxlint with the Effect rules. `.agents/resume`
repairs the Git hooks, the Oxlint patch, and a missing `.env` after an orb wakes.
It does not reinstall dependencies.

## Verify a change

```sh
pnpm check
pnpm typecheck
pnpm test
pnpm build
```

`pnpm check` formats and lints through Vite+; the other scripts run through Turbo. Pre-commit runs `pnpm check`, and pre-push runs the typecheck and the tests.

## Deploy

`pnpm deploy` deploys the default stack to Cloudflare with the `prod` stage. Read
[Deploy](docs/deploy.md) for the token, state store, custom domain, and the manual
CI workflow.

The API Worker has no `workers.dev` URL. The website reaches it through its service binding, so the RPC endpoint has one public origin. Remove `workersDev: false` in `alchemy.run.ts` when the API needs its own URL or custom domain.

## Design notes

- Read [Architecture](docs/architecture.md) for app, backend, and RPC boundaries.
- Read [Tooling](docs/tooling.md) for Vite+, Turbo, `tsrs`, and Oxfmt/Oxlint responsibilities.
- Read [Guardrails](docs/guardrails.md) for the rules and the checks that enforce them.
- Read [Adding a feature](docs/extending.md) for the path from contract to handler to UI.
- Read [Recipes](docs/recipes.md) for a D1-backed store and a new binding.
- Read [Production](docs/production.md) for headers, rate limits, error reporting, and launch checks.
- Read [Deploy](docs/deploy.md) for the first deploy and the manual CI workflow.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
