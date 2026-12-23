import { transaction, type Client, type Migration, type Pool } from './db.ts'

export const outboxMigration: Migration = {
  id: 'outbox',
  sql: `
    create table outbox (
      id bigint generated always as identity primary key,
      payload jsonb not null,
      attempts int not null default 0,
      next_attempt_at timestamptz not null default now(),
      delivered_at timestamptz
    );
    create index outbox_pending on outbox (next_attempt_at) where delivered_at is null`,
}

/** 事件和業務資料寫在同一個交易，對方停機時不會遺失。 */
export async function enqueue(client: Client, payload: unknown): Promise<void> {
  await client.query('insert into outbox (payload) values ($1)', [JSON.stringify(payload)])
}

/** 每秒把未送達的事件送到 url，失敗時退避重試，直到對方接收為止。 */
export function startOutbox(pool: Pool, url: string): void {
  every(1000, async () => {
    while (await deliverNext(pool, url));
  })
}

function deliverNext(pool: Pool, url: string): Promise<boolean> {
  return transaction(pool, async (client) => {
    const { rows } = await client.query<{ id: number; payload: unknown }>(
      `select id, payload from outbox where delivered_at is null and next_attempt_at <= now()
       order by id limit 1 for update skip locked`,
    )
    const event = rows[0]
    if (!event) return false
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(event.payload),
      signal: AbortSignal.timeout(3_000),
    }).catch(() => null)
    if (response?.ok) {
      await client.query('update outbox set delivered_at = now(), attempts = attempts + 1 where id = $1', [event.id])
      return true
    }
    console.warn(`事件 ${event.id} 尚未送達，稍後重試（${response?.status ?? '無法連線'}）`)
    await client.query(
      `update outbox set attempts = attempts + 1,
         next_attempt_at = now() + make_interval(secs => least(60, power(2, least(attempts, 6)))) where id = $1`,
      [event.id],
    )
    return false
  })
}

/** 上一次做完才排下一次；失敗時記錄並在下一次重試。 */
export function every(milliseconds: number, work: () => Promise<unknown>): void {
  const run = () =>
    void work()
      .catch((error) => console.error('背景工作失敗', error))
      .finally(() => setTimeout(run, milliseconds).unref())
  run()
}
