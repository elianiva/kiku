# Production

The starter ships errors, traces, profiles, per-IP rate limits, security
headers, and immutable caching for hashed assets. Sentry stays off until you set
a DSN, so a clone of the template sends nothing. This page lists the settings to
review before real traffic.

## Observability

Sentry is wired into the browser and the website Worker:

- `packages/web/src/platform/sentry.ts` starts the browser SDK, reports crashes
  and slow Effect UI phases, and turns Effect spans into Sentry spans.
- The website Worker entry wraps `fetch` with `Sentry.withSentry`.
- `alchemy.run.ts` passes the DSN and release to the website Worker.
- `packages/web/vite.config.ts` uploads the browser source maps when
  `SENTRY_AUTH_TOKEN` is set.

The `KikuWorker` does not load Sentry. Its failures reach Cloudflare Workers
Observability logs.

Set `VITE_SENTRY_DSN` and `VITE_SENTRY_RELEASE` in the deploy environment.
`VITE_SENTRY_RELEASE` should be the commit. Add `SENTRY_AUTH_TOKEN`,
`SENTRY_ORG`, and `SENTRY_PROJECT` to upload hidden source maps. Without all three the build skips
the upload. Without a DSN the SDK stays off.

Cloudflare Workers Observability keeps logs only, sampled at 0.1. Traces are off
so a request is traced once. Sentry samples browser traces at 10% and profiles 5%
of sessions.

## Security headers and caching

`packages/web/public/_headers` sets:

- HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, and a CSP.
- `Cache-Control: public, max-age=0, must-revalidate` for documents.
- `Cache-Control: public, max-age=31536000, immutable` for `/assets/*`.

`img-src` allows any HTTPS host, because covers come from Deezer, the iTunes
Store, the Cover Art Archive (which redirects to archive.org), and any URL the
owner sets. Tune the CSP when you add a font or a script. The default
`connect-src` already allows Sentry ingest; remove it when you remove Sentry.
`script-src` allows `static.cloudflareinsights.com` and `connect-src` allows
`cloudflareinsights.com` for Cloudflare Web Analytics; remove both when you
turn Web Analytics off.
Keep `frame-ancestors 'none'` unless you embed the app.

## Rate limits

`alchemy.run.ts` declares `RATE_LIMIT_API` and binds it to the website Worker.
`packages/web/src/worker.ts` keys the bucket on `CF-Connecting-IP` before the service
binding. The default is 60 requests per 60 seconds.

The limiter fails open. A missing binding (local dev) or a limiter outage allows
the request. A refused request gets `429` with `Retry-After`. Change
`namespaceId` to a value that is unique in your Cloudflare account, and raise the
limit when the app makes more than a handful of API calls a minute.
`packages/web/src/worker.test.ts` covers allowed, refused, and fail-open requests.

## Error reporting

`packages/web/src/entry.ts` calls `startSentry()` before the runtime starts, then
provides `crashReporter` and `slowReporter` next to the mounted app. A failed
component reaches Sentry with its component name and Message tag, and the root
`fallback` paints a plain error page. A slow phase is sent as an
`effect_ui.slow_ms` distribution.

Set the DSN in production to turn this on. Use the Sentry release to connect an
error to the commit, and keep the source map upload token in the deploy
environment only.

## Analytics

Cloudflare Web Analytics is on for the site. Cloudflare injects its beacon
script into every page at the edge, so the repository has no code for it. The
beacon sends page views and load timings, without cookies.

If you add product analytics, proxy it through the website Worker on a path that
is not `/api`. A same-origin path avoids the hostname blocklists that catch
analytics scripts. Drop cookies and credentials before forwarding, and document
the opt-out in your privacy page.

Do not send user text, keys, or save files to analytics. Send counts and
durations.

## SEO and the app shell

The website has a `robots.txt` that allows indexing. Add a `sitemap.xml` only
after you know the production domain, and list the domain in `robots.txt`.
`packages/web/index.html` has a title, description, theme colour, and favicon. Add
Open Graph tags, a social image, and JSON-LD when the site has a public name.

If the app should install, add a `manifest.webmanifest` with icons, `id`,
`lang`, and a start URL. A service worker needs its own cache policy. Do not
cache `/api` responses without a revalidation rule.

## Accessibility

Check the app with a keyboard before launch: every control is reachable, focus
is visible, and a dialog returns focus to its trigger. Respect
`prefers-reduced-motion` for transitions. Keep the document language in sync
with the interface language when you add one.

## State and backups

Alchemy keeps stack state in a state-store Worker. Do not delete it. The default
stack stores no user data. When you add D1, take a backup before a migration and
test the migration on a staging stage first.

## Launch checklist

- [ ] `pnpm check`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass.
- [ ] The `CI` workflow is green on the commit you deploy.
- [ ] `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set for the deploy.
- [ ] The `production` environment has the secrets it needs.
- [ ] `VITE_SENTRY_DSN` and `VITE_SENTRY_RELEASE` are set, and source maps upload with `SENTRY_AUTH_TOKEN`.
- [ ] The custom domain is attached only to `prod`.
- [ ] The `KikuWorker` has no `workers.dev` URL.
- [ ] `_headers` matches the assets and third-party hosts you actually use.
- [ ] The rate-limit namespace is unique and the limit matches the app's traffic.
- [ ] Cloudflare log sampling and the Sentry trace and profile rates match the expected traffic.
- [ ] A browser error reaches Sentry.
- [ ] A request over the limit gets `429` with `Retry-After`.
- [ ] A rollback commit is known.
