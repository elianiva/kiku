import * as Sentry from '@sentry/cloudflare'
import { Layer, Schema } from 'effect'
import { coverLookupJob, handlerFor, type HandlerInput } from './handler.ts'
import { AccessOwnerDev, AccessOwnerLive, accessKeys } from './platform/access.ts'

/**
 * The bindings the stack gives the API Worker. Sentry is optional: without a DSN
 * the SDK stays off and the Worker still serves the contract.
 */
export type Env = Readonly<{
  DB: D1Database
  OWNER_NAME: string
  OWNER_EMAIL: string
  /** Set together by a deployed stack. */
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  /** `true` only under `alchemy dev`, where Cloudflare Access is absent. */
  ACCESS_DEV_OWNER?: string
  SENTRY_DSN?: string
  SENTRY_RELEASE?: string
}>

/** A missing owner fails every request loudly instead of serving a nameless library. */
const OwnerConfig = Schema.Struct({
  OWNER_NAME: Schema.NonEmptyString,
  OWNER_EMAIL: Schema.NonEmptyString,
})

const AccessConfig = Schema.Struct({
  ACCESS_TEAM_DOMAIN: Schema.String.check(Schema.isStartingWith('https://')),
  ACCESS_AUD: Schema.NonEmptyString,
})

/** Without Access settings every token procedure is refused, except under `alchemy dev`. */
const accessFor = (env: Env, ownerEmail: string) => {
  if (env.ACCESS_DEV_OWNER === 'true') return AccessOwnerDev
  const config = Schema.decodeUnknownSync(AccessConfig)(env)
  return AccessOwnerLive({
    teamDomain: config.ACCESS_TEAM_DOMAIN,
    aud: config.ACCESS_AUD,
    ownerEmail,
  }).pipe(Layer.provide(accessKeys(config.ACCESS_TEAM_DOMAIN)))
}

const inputOf = (env: Env): HandlerInput => {
  const config = Schema.decodeSync(OwnerConfig)(env)
  return {
    db: env.DB,
    owner: { userName: config.OWNER_NAME, email: config.OWNER_EMAIL },
    access: accessFor(env, config.OWNER_EMAIL),
  }
}

let built:
  | Readonly<{
      env: Env
      handler: ReturnType<typeof handlerFor>
      lookUpCovers: ReturnType<typeof coverLookupJob>
    }>
  | undefined

/** The handlers live as long as the isolate, and are rebuilt only when the bindings change. */
const builtFor = (env: Env) => {
  if (built?.env !== env) {
    const input = inputOf(env)
    built = { env, handler: handlerFor(input), lookUpCovers: coverLookupJob(input) }
  }
  return built
}

export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN,
    release: env.SENTRY_RELEASE,
    // Sentry owns traces; Cloudflare Workers Observability keeps logs only (see `alchemy.run.ts`).
    // A request follows the browser's choice; one without a trace header is sampled on its own.
    tracesSampler: ({ parentSampled }) => parentSampled ?? 0.1,
    initialScope: { tags: { service: 'api-worker' } },
  }),
  {
    // The incoming request carries the browser's trace headers. The service binding passes the
    // same headers on, so one trace covers the browser, the website Worker, and the API Worker.
    fetch: (request: Request, env: Env) => builtFor(env).handler.handler(request),
    // The cron in `alchemy.run.ts` searches music stores for a few missing covers.
    scheduled: async (_controller: ScheduledController, env: Env) => {
      await builtFor(env).lookUpCovers()
    },
  },
)
