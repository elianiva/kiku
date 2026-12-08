import * as Schema from 'effect/Schema'

export const TokenId = Schema.String.pipe(Schema.brand('TokenId'))
export type TokenId = typeof TokenId.Type

/**
 * The hex SHA-256 of a token's secret. Kiku never sees the secret itself: the
 * browser makes it, shows it once, and sends only its hash.
 */
export const TokenHash = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/)).pipe(
  Schema.brand('TokenHash'),
)
export type TokenHash = typeof TokenHash.Type

/** Hex SHA-256 of UTF-8 text, from the runtime's WebCrypto. */
export const sha256Hex = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The hash a secret is stored under. */
export const hashOf = async (secret: string): Promise<TokenHash> =>
  TokenHash.make(await sha256Hex(secret))
