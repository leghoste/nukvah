// A stand-in for Cloudflare D1 in tests: Node's built-in SQLite with the bot's migrations, the D1 calls the bot uses
// (prepare/bind/first/all/run, batch as one transaction) and foreign keys on, as D1 has them.
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

export function d1() {
  const db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'migrations')
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) db.exec(fs.readFileSync(path.join(dir, f), 'utf8'))
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null },
    all: async () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    now: () => db.prepare(sql).run(...args),
  })
  return {
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN')
      try { const out = list.map((s) => s.now()); db.exec('COMMIT'); return out } catch (e) { db.exec('ROLLBACK'); throw e }
    },
    count: (table) => Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n),
  }
}
