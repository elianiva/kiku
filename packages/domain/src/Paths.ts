/**
 * Where the API Worker answers. The website Worker forwards this prefix to it
 * through its service binding.
 */
export const API_PREFIX = '/api'

/** The owner's Api, which the browser app calls and watches. Cloudflare Access guards it. */
export const OWNER_API_PATH = `${API_PREFIX}/owner`

/**
 * Base of the ListenBrainz-compatible API. Scrobblers append `/submit-listens`
 * and the other paths to it, so a client's "ListenBrainz URL" setting is this
 * path without the trailing `/1`.
 */
export const LISTENBRAINZ_PATH = `${API_PREFIX}/listenbrainz/1`
