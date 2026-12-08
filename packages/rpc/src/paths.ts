/**
 * Path prefix served by the API Worker. The website Worker forwards this
 * prefix to the API through its service binding, so `alchemy.run.ts` derives
 * its `runWorkerFirst` rule from this value.
 */
export const API_PREFIX = '/api'

export const RPC_PATH = `${API_PREFIX}/rpc`

/**
 * Base of the ListenBrainz-compatible API. Scrobblers append `/submit-listens`
 * and the other paths to it, so a client's "ListenBrainz URL" setting is this
 * path without the trailing `/1`.
 */
export const LISTENBRAINZ_PATH = `${API_PREFIX}/listenbrainz/1`
