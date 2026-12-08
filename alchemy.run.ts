import * as Cloudflare from '@alchemy.run/cloudflare'
import * as DomainCloudflare from '@alchemy.run/domain/Cloudflare'
import { API_PREFIX } from '@kiku/domain/Paths'
import KikuWorker from '@kiku/server/KikuWorker'
import { SITE } from '@kiku/server/Site'
import * as Alchemy from 'alchemy'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

// The Sentry SDK in the website Worker needs AsyncLocalStorage. Since
// 2026-08-04, `nodejs_compat` is on by default, and workerd refuses the flag.
const compatibility = { date: '2026-10-08' }

/**
 * Sentry is optional. The browser inlines the DSN at build time; the website
 * Worker gets it as a plain-text binding. A stage without a DSN ships with
 * Sentry off. `VITE_SENTRY_RELEASE` (the commit) is the release both report.
 * The website build uploads source maps through the Sentry plugin in
 * `packages/web/vite.config.ts`.
 */
const sentryDsn = process.env.VITE_SENTRY_DSN ?? ''
const sentryRelease = process.env.VITE_SENTRY_RELEASE ?? ''
const sentryEnv = {
  ...(sentryDsn && { SENTRY_DSN: sentryDsn }),
  ...(sentryRelease && { SENTRY_RELEASE: sentryRelease }),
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

/** Sampling at 0.1 keeps one request in ten. Sentry owns the website's traces. */
const observability = {
  enabled: true,
  headSamplingRate: 0.1,
  logs: { enabled: true, invocationLogs: true, headSamplingRate: 0.1, persist: true },
  traces: { enabled: false },
}

const state = Layer.unwrap(
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)
    return dev ? Alchemy.localState() : Cloudflare.state()
  }),
)

/**
 * Kiku: the API Worker hosts the Kiku model on Durable Objects, with the
 * library in D1, and declares its own Access applications (see
 * `packages/server/src/Site.ts`). The website serves the app and forwards
 * the API prefix to it over a service binding.
 */
export default Alchemy.Stack(
  'kiku',
  { providers: Layer.mergeAll(Cloudflare.providers(), DomainCloudflare.providers()), state },
  Effect.gen(function* () {
    const dev = yield* Alchemy.ALCHEMY_DEV.pipe(Effect.orDie)
    const stage = yield* Alchemy.Stack.use((stack) => Effect.succeed(stack.stage))

    // The owner's page needs Access, and Access needs the hostname, so only
    // prod deploys. Another stage would share the hostname with prod.
    if (!dev && stage !== 'prod') {
      return yield* Effect.die(new Error(`Kiku deploys only the prod stage, not "${stage}".`))
    }
    const domain = dev ? undefined : SITE.domain

    const api = yield* KikuWorker
    const website = yield* Cloudflare.Website.Vite('Website', {
      rootDir: 'packages/web',
      main: 'src/worker.ts',
      dev: { port: 5173 },
      env: { API: api, ...sentryEnv, ...rateLimits },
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
    return { url: website.url }
  }),
)
