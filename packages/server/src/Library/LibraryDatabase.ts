import * as Cloudflare from '@alchemy.run/cloudflare'

/**
 * The library: what the `ListenLog` and `CoverLog` projections write and the
 * queries read, outside the model. Alchemy applies new migrations on deploy.
 */
export const LibraryDatabase = Cloudflare.D1.Database('Library', {
  migrations: 'packages/server/migrations',
})
