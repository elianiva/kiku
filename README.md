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
`cover_url` field, which ListenBrainz does not have. Kiku picks the first of:

1. Your own cover for the release.
2. A cover Kiku found on Deezer or the iTunes Store. Every 10 minutes, Kiku
   searches for five releases without a release MBID, most played first, and
   accepts an album only when its artist and title match. A search that finds
   nothing is retried after 30 days.
3. The Cover Art Archive's front image for the release MBID you set, else the
   listen's `release_mbid`.

Without any of these, it is `null`.

Your own tools set covers and release details through more endpoints. They use the same base
URL and the same token as a scrobbler:

- `GET /kiku/covers/missing`, with `count` and `offset`, lists the releases
  with no release MBID and no cover from you or a search, most played first.
- `POST /kiku/covers/lookup`, with `count` up to 20, runs a store search now
  and answers how many releases it searched and how many covers it found.
- `POST /kiku/covers` sets covers in bulk. Kiku matches a cover to listens by
  the exact artist and release text. A `null` URL removes a cover. Kiku accepts
  any absolute URL, with any scheme.
- `POST /kiku/releases` backfills releases in bulk, up to 1000 per call. Each
  entry names a release by `artist_name` and `release_name` and sets any of
  `release_mbid`, `page_url` (the album's page), and `cover_url`. A field you
  leave out keeps its value, and `null` clears it. Your release MBID wins over
  the one in the listens on every read, and release stats show your page as
  `page_url`. The listens keep what the scrobbler sent.
- `POST /kiku/tracks` backfills tracks in bulk, up to 1000 per call. Each
  entry names a track by `artist_name` and `track_name` and sets any of
  `release_name` and `cover_url`. A field you leave out keeps its value, and
  `null` clears it. Listens of the track that came without a release name
  count toward your release on every read, so its stats, covers, and album page
  show for them, and a later listen of the track does too. Listens that carry a
  release name keep it. Your `cover_url` for a track is a direct image URL that
  wins over the covers of its release and over the Cover Art Archive.

```sh
curl -X POST "$KIKU/api/listenbrainz/1/kiku/covers" \
  -H "Authorization: Token $TOKEN" -H 'Content-Type: application/json' \
  -d '{"covers":[{"artist_name":"*LUNA","release_name":"Rapture","cover_url":"https://example.com/rapture.jpg"}]}'

curl -X POST "$KIKU/api/listenbrainz/1/kiku/releases" \
  -H "Authorization: Token $TOKEN" -H 'Content-Type: application/json' \
  -d '{"releases":[{"artist_name":"*LUNA","release_name":"Rapture","release_mbid":"0e1c9f5a-5a3d-4b4b-9b7e-3c2d1a0f9e8d","page_url":"https://example.com/rapture"}]}'

curl -X POST "$KIKU/api/listenbrainz/1/kiku/tracks" \
  -H "Authorization: Token $TOKEN" -H 'Content-Type: application/json' \
  -d '{"tracks":[{"artist_name":"*LUNA","track_name":"Hyperventilation","release_name":"Rapture","cover_url":"https://example.com/hyperventilation.jpg"}]}'
```

## Connect a scrobbler

1. Open the site and sign in with Cloudflare Access.
2. Create a token. Kiku shows it once.
3. In Pano Scrobbler, add a ListenBrainz-compatible server with the URL from
   the page, such as `https://kiku.example.com/api/listenbrainz`, and the
   token.

Another client sends `Authorization: Token <token>` to
`<url>/1/submit-listens`, as it would to listenbrainz.org.

## Packages

Kiku is modeled with [Alchemy Domain](https://alchemy.run/domain/).

- `packages/domain` holds the Kiku model: listening days, the player, scrobbler tokens, release covers, and the queries over the library.
- `packages/server` hosts the model on Durable Objects in the `KikuWorker`, with the library in D1, and serves the ListenBrainz API.
- `packages/web` holds the Effect UI page, its website Worker, and static assets.

## Get started

Requirements: Node.js 26 or newer and pnpm 12.

```sh
pnpm install
pnpm dev
```

The Alchemy stack runs the website and the `KikuWorker` in workerd, with the Durable Objects and D1 local.

`pnpm seed` fills the running local stack with about two years of fake listens,
so the stats have something to show.

## Environment

Copy `.env.example` to `.env`. Sentry is optional: without a DSN the browser and
the website Worker keep the SDK off. The source-map upload also needs
`SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and `SENTRY_PROJECT`.

A deploy also needs `OWNER_EMAIL`, the Access identity allowed in. The hostname,
the ListenBrainz user name, and the Access team live in
`packages/server/src/Site.ts`.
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
[Deploy](docs/deploy.md) for the token, state store, custom domain, and the CI
deploy on every push to `main`.

The `KikuWorker` has no `workers.dev` URL. The website reaches it through its service binding, so Access guards the only public origin.

## Design notes

- Read [Architecture](docs/architecture.md) for the model, who may act, and the packages.
- Read [Tooling](docs/tooling.md) for Vite+, Turbo, `tsrs`, and Oxfmt/Oxlint responsibilities.
- Read [Guardrails](docs/guardrails.md) for the rules and the checks that enforce them.
- Read [Production](docs/production.md) for headers, rate limits, error reporting, and launch checks.
- Read [Deploy](docs/deploy.md) for the first deploy and the CI deploy.

## License

GPL-3.0-or-later. See [LICENSE](LICENSE).
