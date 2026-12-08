# Deploy

Alchemy deploys the website Worker and the `KikuWorker` as one stack. The website
Worker reaches the API through a service binding, so the API has no public URL.
Kiku serves on `kiku.elianiva.com` behind Cloudflare Access. This page covers
the first deploy and the CI deploy.

## Prerequisites

- Node.js 26 or newer and pnpm 12.
- A Cloudflare account API token with Workers Scripts: Edit, Workers Routes:
  Edit and DNS: Edit on the zone, D1: Edit, and Access: Apps and Policies: Edit.
- The `elianiva.com` zone in the same account.
- The account ID. Find it in the Cloudflare dashboard.

For a local deploy, authenticate Alchemy with its login flow or export the two
variables the CLI reads:

```sh
export CLOUDFLARE_API_TOKEN=...
export CLOUDFLARE_ACCOUNT_ID=...
```

Do not commit either value. Export `OWNER_EMAIL` too, then deploy:

```sh
OWNER_EMAIL=you@example.com pnpm deploy
```

`pnpm deploy` runs `alchemy deploy --stage prod`. The first run creates the
state store, then the Workers. Alchemy may ask before it updates the state store.
In CI, `--yes` accepts that prompt:

```sh
pnpm exec alchemy deploy --stage prod --yes
```

The deploy prints `https://kiku.elianiva.com`. Neither Worker has a
`workers.dev` URL, so Access guards the only public origin. Any stage other than
`prod` stops the deploy, because it would claim the same hostname.

## State

`Cloudflare.state()` keeps the stack state in a state-store Worker in the same
Cloudflare account. The first deploy bootstraps it. Later deploys and CI read it
through the same account credentials.

Do not delete the state store while the stack exists. A lost state store makes
Alchemy treat every resource as new. If you need to move state, follow the
Alchemy state documentation instead of removing the resource by hand.

## Deploy from CI

`.github/workflows/ci.yml` deploys every push to `main` once `check`,
`typecheck`, `test`, and `build` pass. Pull requests run the checks only.

1. Add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and `OWNER_EMAIL` as
   repository secrets. The account ID and owner email may be variables instead.
2. Add `VITE_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, and
   `SENTRY_PROJECT` if you want Sentry. The workflow sets
   `VITE_SENTRY_RELEASE` to the commit, then attaches the commits and records
   the deploy on that release. Without a DSN the deploy ships with the SDK off.
3. The job runs in the `production` environment. Add a required reviewer there
   if you want a human gate before each deploy.

## Domain and Cloudflare Access

`packages/server/src/Site.ts` holds the production hostname, the ListenBrainz
user name in API paths (`elianiva`), and the Access team
(`https://elianiva.cloudflareaccess.com`). Only the owner email comes from the
environment, so it stays out of this public repository.

The deploy creates two Access applications. `OwnerAccess` covers the whole
hostname and allows only `OWNER_EMAIL`. `ScrobblerBypass` covers
`/api/listenbrainz` and bypasses Access, because scrobblers cannot sign in;
the API checks its own tokens there. Access applies the more specific path
first.

The `KikuWorker` verifies the `Cf-Access-Jwt-Assertion` header itself in its
`OwnerSession` middleware: the website Worker forwards requests through a
service binding, which does not carry `ctx.access`.

## Secrets and environment variables

Read secrets in `alchemy.run.ts` with `process.env`, then pass them to the Worker
`env` or to the build. A `VITE_` variable is inlined at build time, so it is
public. Do not put a secret behind a `VITE_` prefix.

Fail a production deploy when a required value is missing:

```ts
if (stage === 'prod' && process.env.SOME_KEY === undefined)
  return yield * Effect.die(new Error('SOME_KEY is required for the prod stage.'))
```

Add the variable to the deploy workflow's `env` block, or to the `production`
environment secrets.

## Rollback

Revert the bad commit on `main`, and CI deploys the result. For an urgent
rollback, check out the commit that worked and run `pnpm deploy`. Do not run
`alchemy destroy` against production without a backup plan.

After a deploy, check the website URL, the Workers logs, and the owner's page:
its tokens list loads only when the Access check passes. [Production](production.md) lists the settings to review before real
traffic.
