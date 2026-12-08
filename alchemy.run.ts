import * as Cloudflare from '@alchemy.run/cloudflare'
import { sentryRollupPlugin } from '@sentry/rollup-plugin'
import * as Alchemy from 'alchemy'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'
import { API_PREFIX, LISTENBRAINZ_PATH } from '@kiku/rpc'

// The Sentry SDK in the API and website Workers needs AsyncLocalStorage. Since
// 2026-08-04, `nodejs_compat` is on by default, and workerd refuses the flag.
const compatibility = { date: '2026-10-08' }

/**
 * Sentry is optional. The browser inlines the DSN at build time; the Workers
 * get it as a plain-text binding. A stage without a DSN ships with Sentry off.
 * `VITE_SENTRY_RELEASE` (the commit) is the release all three report.
 */
const sentryDsn = process.env.VITE_SENTRY_DSN ?? ''
const sentryRelease = process.env.VITE_SENTRY_RELEASE ?? ''
const sentryEnv = {
  ...(sentryDsn && { SENTRY_DSN: sentryDsn }),
  ...(sentryRelease && { SENTRY_RELEASE: sentryRelease }),
}

/**
 * Source maps for the API Worker. The website build uploads its own through the
 * Sentry plugin in `apps/web/vite.config.ts`. Both need `SENTRY_AUTH_TOKEN`, and
 * read `SENTRY_ORG` and `SENTRY_PROJECT` from the environment. Without all three,
 * nothing uploads.
 */
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN
const sentryUpload =
  sentryAuthToken !== undefined &&
  process.env.SENTRY_ORG !== undefined &&
  process.env.SENTRY_PROJECT !== undefined
const apiBuild = {
  build: {
    input: {
      plugins: sentryUpload
        ? [
            sentryRollupPlugin({
              authToken: sentryAuthToken,
              ...(sentryRelease ? { release: { name: sentryRelease } } : {}),
            }),
          ]
        : [],
    },
  },
}

/**
 * Per-IP limits at the website Worker, before a request reaches the API. A
 * single app rarely makes more than a handful of API calls a minute. Change the
 * namespace IDs to values that are unique in your Cloudflare account.
 */
const rateLimits = {
  RATE_LIMIT_API: Cloudflare.RateLimit('RateLimitApi', {
    namespaceId: 7401,
    simple: { limit: 60, period: 60 },
  }),
}

/**
 * Cloudflare Workers Observability, configured on the host resources only.
 * Sampling at 0.1 keeps one request in ten, enough for a starter and a launch
 * spike. Sentry owns traces, so Cloudflare's are off: they would record every
 * request a second time. Raise the log rate while you debug a specific request.
 */
const observability = {
  enabled: true,
  headSamplingRate: 0.1,
  logs: { enabled: true, invocationLogs: true, headSamplingRate: 0.1, persist: true },
  traces: { enabled: false },
}

/**
 * Kiku serves one person on one hostname. `ownerName` is the ListenBrainz user
 * name in API paths. The owner's email, the only Cloudflare Access identity that
 * manages tokens, comes from `OWNER_EMAIL` so it stays out of the repository.
 * `alchemy dev` has no Access and uses local placeholders instead.
 */
const PRODUCTION = {
  domain: 'kiku.elianiva.com',
  accessTeamDomain: 'https://elianiva.cloudflareaccess.com',
  ownerName: 'elianiva',
}

const state = Layer.unwrap(
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)
    return dev ? Alchemy.localState() : Cloudflare.state()
  }),
)

export default Alchemy.Stack(
  'kiku',
  { providers: Cloudflare.providers(), state },
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)
    const stage = yield* Alchemy.Stack.use((stack) => Effect.succeed(stack.stage))

    // The token page needs Access, and Access needs the hostname, so only prod
    // deploys. Another stage would share the hostname with prod.
    if (!dev && stage !== 'prod') {
      return yield* Effect.die(new Error(`Kiku deploys only the prod stage, not "${stage}".`))
    }
    const ownerEmail = process.env.OWNER_EMAIL || undefined
    if (!dev && ownerEmail === undefined) {
      return yield* Effect.die(new Error('Set OWNER_EMAIL before you deploy.'))
    }
    const owner = {
      name: dev ? 'kiku' : PRODUCTION.ownerName,
      email: ownerEmail ?? 'owner@localhost',
    }
    const domain = dev ? undefined : PRODUCTION.domain

    // Access in front of the whole hostname: only the owner signs in. Scrobblers
    // cannot sign in to Access, so a more specific application bypasses it for
    // the ListenBrainz API, which checks its own tokens. `LISTENBRAINZ_PATH`
    // ends in `/1`; the bypass covers its parent. `alchemy dev` has no Access,
    // so there the token page trusts every local caller.
    const accessEnv = yield* Effect.gen(function* () {
      if (domain === undefined) return { ACCESS_DEV_OWNER: 'true' }
      const ownerAccess = yield* Cloudflare.Access.Application('OwnerAccess', {
        type: 'self_hosted',
        domain,
        sessionDuration: '720h',
        policies: [{ decision: 'allow', include: [{ email: owner.email }] }],
      })
      yield* Cloudflare.Access.Application('ScrobblerBypass', {
        type: 'self_hosted',
        domain: `${domain}${LISTENBRAINZ_PATH.replace(/\/1$/, '')}`,
        policies: [{ decision: 'bypass', include: ['everyone'] }],
      })
      return { ACCESS_TEAM_DOMAIN: PRODUCTION.accessTeamDomain, ACCESS_AUD: ownerAccess.aud }
    })

    // Listens and scrobbler tokens. Alchemy applies new migrations on deploy.
    const Database = Cloudflare.D1.Database('Database', {
      migrations: './apps/backend/migrations',
    })

    const ApiWorker = Cloudflare.Worker('Api', {
      main: './apps/backend/src/worker.ts',
      // A stable local URL for the service binding. The website takes 5173.
      dev: { port: 1337 },
      env: {
        DB: Database,
        OWNER_NAME: owner.name,
        OWNER_EMAIL: owner.email,
        ...accessEnv,
        ...sentryEnv,
      },
      ...apiBuild,
      // Each run searches music stores for a few covers the library lacks.
      crons: ['*/10 * * * *'],
      compatibility,
      observability,
      // The website reaches the API through its service binding only. Remove
      // this when the API needs its own public URL or custom domain.
      workersDev: false,
    })
    const Website = Cloudflare.Website.Vite('Website', {
      rootDir: 'apps/web',
      main: 'src/worker.ts',
      dev: { port: 5173 },
      env: { API: ApiWorker, ...sentryEnv, ...rateLimits },
      assets: {
        notFoundHandling: 'single-page-application',
        runWorkerFirst: [`${API_PREFIX}/*`, '/assets/*'],
      },
      // The hostname Access protects. Without workers.dev there is no second
      // public URL that skips Access.
      ...(domain !== undefined && { domain, workersDev: false }),
      compatibility,
      observability,
    })

    yield* ApiWorker
    const website = yield* Website
    return { url: website.url }
  }),
)
