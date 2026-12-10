# Architecture

Kiku is one person's listening history, modeled with [Alchemy Domain](https://alchemy.run/domain/). Scrobblers record listens and the playing track with the owner's tokens. The owner issues and revokes those tokens on a page behind Cloudflare Access.

## Packages

| Package           | Owns                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/domain` | The `Kiku` model: aggregates, commands, events, views, projections, queries, middleware, and the two Apis. No host code.                         |
| `packages/server` | The `KikuWorker` that hosts the model on Durable Objects, the D1 library store, the ListenBrainz API, the cover search, and the Access settings. |
| `packages/web`    | The Effect UI page, its Panda styles, and the website Worker that serves it.                                                                     |

The root `alchemy.run.ts` composes the stack: the `KikuWorker`, the website, and the rate limit. The server declares its own resources next to the code that binds them: the D1 database in `src/Library/LibraryDatabase.ts` and the Access applications in `src/Site.ts`.

```text
packages/web ──────► packages/domain ◄────── packages/server
                                                   ▲
alchemy.run.ts ────────────────────────────────────┘
```

The browser imports the model's Apis and value types from `@kiku/domain`, never from `@kiku/server`.

## Runtime

```text
Browser (Effect UI)            Scrobbler
   │ /api/owner                   │ /api/listenbrainz/1
   ▼                              ▼
Website Worker ── service binding ──► KikuWorker
                                        ├─ OwnerApi.fetch        (Access JWT checked)
                                        ├─ ListenBrainz HttpApi  (token checked)
                                        └─ cron: cover search
                                              │
                              Kiku model on Durable Objects
                                              │ ListenLog, CoverLog, TrackReleaseLog
                                              ▼
                                         D1 library
```

The website Worker forwards every path under `/api` to the `KikuWorker` through a service binding, so the page and the Api share one origin. The `KikuWorker` sets `workersDev: false` and has no public URL.

## The model

Every write is a command on an aggregate, and its events are the record:

- `ListeningDay`, keyed by UTC day, takes `RecordListens`. It drops a listen it already heard, so a retried submission or a repeated import records nothing new.
- `Player` takes `ReportPlayingNow`. The `NowPlaying` view holds the track and when it stops showing.
- `ScrobblerToken` takes `IssueToken` and `RevokeToken`. The browser makes the secret and sends only its SHA-256, so Kiku never holds a secret. `TokenAccess`, keyed by that hash, tells the ListenBrainz endpoints whether a token still works. `Tokens` lists the owner's tokens and when each was last used.
- `ReleaseCover` takes `SetCover` and `SetRelease` from the owner's tools and `RecordCoverLookup` from Kiku's own cover search. The owner's cover always wins.
- `TrackRelease`, keyed by artist and track, takes `SetTrackRelease` and `SetTrackCover` from the owner's tools. A listen without a release name reads as on that release, and the owner's cover for a track wins over its release's.

The library itself, the listens and covers that the stats read, lives in D1. The `ListenLog`, `CoverLog`, and `TrackReleaseLog` projections write it through the `LibraryStore` port, and the queries (`RecentListens`, `TopArtists`, `ListeningActivity`, and the rest) read it. D1 keeps each track once in `tracks`, keyed by its recording MSID like ListenBrainz's MessyBrainz, and each listen names its track by id. The tables can be rebuilt from the events. Tests run the same port in memory with `MemoryLibraryStore`.

## Who may act

`CurrentActor` is the owner, a scrobbler with a token, or Kiku itself. Two middlewares provide it:

- `OwnerSession` checks the `Cf-Access-Jwt-Assertion` header against the Access team's keys, the application's audience, and `OWNER_EMAIL`. A live read ends when the Access token expires. `alchemy dev` has no Access, so it sets `ACCESS_DEV_OWNER` and trusts every local caller.
- `ScrobblerSession` is never served over the network. The ListenBrainz endpoints check the token themselves, then call `ScrobblerApi.clientInProcess` as that scrobbler. The cover search calls it as the system.

Each command's `decide` and each view's `validate` decides what that actor may do. A scrobbler cannot issue a token, and the owner cannot record a listen.

## ListenBrainz API

`packages/server/src/ListenBrainz` serves the subset of the [ListenBrainz API](https://listenbrainz.readthedocs.io) that scrobblers and music sites use, with the same paths, field names, and error bodies. Each handler maps the wire shape to a command or query and back, so only the fields declared in `ListenBrainzApi.ts` leave the Worker. Reads are public, as they are on ListenBrainz. An Access application bypasses Access for this path.

## Rate limits and telemetry

The website Worker limits each IP to 60 API requests a minute and fails open when the limiter is missing or down. Sentry covers the browser and the website Worker when `VITE_SENTRY_DSN` is set. The `KikuWorker` keeps Cloudflare Workers Observability logs, sampled at 0.1. Alchemy Domain records a span for every command, event, and query, but nothing exports them yet; see [Observability](https://alchemy.run/domain/observability) to add an exporter.
