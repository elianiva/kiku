import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'

const migrationsDir = join(import.meta.dirname, '../../migrations')

/** D1 refuses a statement with more bound parameters than this. */
const D1_MAX_PARAMETERS = 100

/**
 * A `D1Database` for tests: Node's SQLite with the real migrations applied.
 * It implements the calls `@effect/sql-d1` makes, and it enforces D1's
 * parameter limit so a query that D1 would refuse fails here too.
 */
export const sqliteD1 = (): D1Database => {
  const db = new DatabaseSync(':memory:')
  for (const file of readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()) {
    db.exec(readFileSync(join(migrationsDir, file), 'utf8'))
  }

  const statement = (query: string, params: ReadonlyArray<SQLInputValue> = []) => {
    const prepared = () => {
      if (params.length > D1_MAX_PARAMETERS) {
        throw new Error(`D1 allows ${D1_MAX_PARAMETERS} bound parameters, got ${params.length}`)
      }
      return db.prepare(query)
    }
    const all = async () => ({ success: true, meta: {}, results: prepared().all(...params) })
    return {
      bind: (...next: Array<SQLInputValue>) => statement(query, next),
      all,
      run: all,
      raw: async () => {
        const raw = prepared()
        raw.setReturnArrays(true)
        return raw.all(...params)
      },
    }
  }

  return {
    prepare: (query: string) => statement(query),
    batch: async (statements: ReadonlyArray<ReturnType<typeof statement>>) => {
      db.exec('BEGIN')
      try {
        const results = []
        for (const each of statements) results.push(await each.all())
        db.exec('COMMIT')
        return results
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
}
