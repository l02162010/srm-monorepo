import pg from 'pg'

// bigint 以 number 回傳（金額遠小於 2^53），date 保留 YYYY-MM-DD 字串避免時區位移。
pg.types.setTypeParser(pg.types.builtins.INT8, Number)
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

export type Pool = pg.Pool
export type Client = pg.PoolClient

export interface Migration {
  id: string
  sql: string
}

export function createPool(connectionString: string): Pool {
  const pool = new pg.Pool({ connectionString, max: 10 })
  // 閒置連線斷線（例如資料庫重啟）時不要讓整個程序結束，下一次查詢會重新連線。
  pool.on('error', (error) => console.error('資料庫連線中斷', error.message))
  return pool
}

/** 每個服務只對自己的 schema 執行 migration，因此可以各自部署。 */
export async function migrate(pool: Pool, migrations: Migration[]): Promise<void> {
  await transaction(pool, async (client) => {
    await client.query("select pg_advisory_xact_lock(hashtext(current_schema() || ':migrate'))")
    await client.query('create table if not exists _migrations (id text primary key, applied_at timestamptz not null default now())')
    const { rows } = await client.query<{ id: string }>('select id from _migrations')
    const applied = new Set(rows.map((row) => row.id))
    for (const migration of migrations) {
      if (applied.has(migration.id)) continue
      await client.query(migration.sql)
      await client.query('insert into _migrations (id) values ($1)', [migration.id])
      console.log(`migration ${migration.id} 已套用`)
    }
  })
}

export async function transaction<T>(pool: Pool, work: (client: Client) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const result = await work(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}
