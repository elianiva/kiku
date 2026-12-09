import * as Domain from '@alchemy.run/domain'
import { OwnerApi } from '@kiku/domain/OwnerApi.api'
import { OWNER_API_PATH } from '@kiku/domain/Paths'
import { Effect, Layer } from 'effect'
import * as FetchHttpClient from 'effect/http/FetchHttpClient'
import * as Socket from 'effect/socket/Socket'
import { BrowserHost } from 'effect/ui/html'
import { Main, styles } from './app/main.ts'
import { crashReporter, slowReporter, startSentry, tracerLayer } from './platform/sentry.ts'
// Allo with roundness fixed at 50: https://allo.joshpuckett.me, SIL Open Font License.
import 'allo-font/allo-friendly.css'
// Served from this origin: the CSP allows fonts and styles only from 'self'.
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './styles.css'

// First, so errors while the app boots are caught too.
startSentry()

// A deploy replaces the hashed chunks, so a page loaded before it can fail to import one.
// Reload once per session to fetch the new ones.
addEventListener('vite:preloadError', () => {
  if (sessionStorage.getItem('chunk-reload') !== null) return
  sessionStorage.setItem('chunk-reload', '1')
  location.reload()
})

const App = Layer.suspend(() =>
  BrowserHost.mount(Main, {}, document.getElementById('root')!, {
    fallback: (_failure, h) =>
      h.main
        .class(styles.page)
        .children(
          h.h1.children('Something went wrong.'),
          h.p.children('Reload the page to retry.'),
        ),
  }),
)

/**
 * The owner's Api on this origin. Calls go over HTTP and each live read over a
 * WebSocket; Cloudflare Access signs both, so the page sends no credentials.
 */
const Connection = OwnerApi.layerClient.pipe(
  Layer.provide(Domain.protocolWebSocket(`${location.origin}${OWNER_API_PATH}`)),
  Layer.provide(Socket.layerWebSocketConstructorGlobal),
  Layer.provide(FetchHttpClient.layer),
)

Layer.mergeAll(App, tracerLayer, crashReporter, slowReporter).pipe(
  Layer.provide(Connection),
  Layer.launch,
  Effect.runFork,
)
