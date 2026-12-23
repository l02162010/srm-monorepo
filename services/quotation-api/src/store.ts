import type { components } from '@srm/spec-quotation'
import { ApiError, enqueue, transaction, type Client, type Pool, type User } from '@srm/service-kit'
import { toQuotes, viewFor, type InvitationRow, type RfqRow } from './view.ts'

type Schemas = components['schemas']

const notFound = () => new ApiError(404, 'rfq_not_found', '找不到這張詢價單')

export function createStore(pool: Pool) {
  async function invitationsOf(client: Pool | Client, ids: string[]): Promise<InvitationRow[]> {
    const { rows } = await client.query<InvitationRow>(
      'select * from invitations where rfq_id = any($1) order by supplier_name', [ids],
    )
    return rows
  }

  async function lock(client: Client, id: string): Promise<RfqRow> {
    const { rows } = await client.query<RfqRow>('select * from rfqs where id = $1 for update', [id])
    if (!rows[0]) throw notFound()
    return rows[0]
  }

  /** 截止並在同一個交易送出事件，採購系統據此進入比價。 */
  const close = (id: string) =>
    transaction(pool, async (client) => {
      const rfq = await lock(client, id)
      if (rfq.status === 'closed') return
      await client.query("update rfqs set status = 'closed', due_at = least(due_at, now()) where id = $1", [id])
      const event: Schemas['RfqClosed'] = {
        rfqId: id,
        requestId: rfq.request_id,
        quotes: toQuotes(await invitationsOf(client, [id])),
      }
      await enqueue(client, event)
    })

  return {
    close,

    async closeExpired(): Promise<void> {
      const { rows } = await pool.query<{ id: string }>("select id from rfqs where status = 'open' and due_at <= now()")
      for (const { id } of rows) await close(id)
    },

    async list(user: User): Promise<Schemas['Rfq'][]> {
      const { rows } = await pool.query<RfqRow>("select * from rfqs order by (status = 'open') desc, created_at desc limit 200")
      const invitations = await invitationsOf(pool, rows.map((row) => row.id))
      return rows.flatMap((row) => viewFor(user, row, invitations.filter((item) => item.rfq_id === row.id)) ?? [])
    },

    async get(id: string, user: User): Promise<Schemas['Rfq']> {
      const { rows } = await pool.query<RfqRow>('select * from rfqs where id = $1', [id])
      const view = rows[0] && viewFor(user, rows[0], await invitationsOf(pool, [id]))
      if (!view) throw notFound()
      return view
    },

    /** 同一張採購單重送時回傳既有的詢價單。 */
    create(input: Schemas['CreateRfq']): Promise<string> {
      return transaction(pool, async (client) => {
        const { rows } = await client.query<{ id: string }>(
          `insert into rfqs (request_id, title, spec, quantity, unit, due_at)
           values ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))
           on conflict (request_id) do nothing returning id`,
          [input.requestId, input.title, input.spec, input.quantity, input.unit, input.durationSeconds],
        )
        if (!rows[0]) {
          const existing = await client.query<{ id: string }>('select id from rfqs where request_id = $1', [input.requestId])
          return existing.rows[0]!.id
        }
        for (const supplier of input.suppliers) {
          await client.query('insert into invitations (rfq_id, supplier_id, supplier_name) values ($1, $2, $3)', [
            rows[0].id, supplier.id, supplier.name,
          ])
        }
        return rows[0].id
      })
    },

    submit(id: string, user: User, quote: Schemas['SubmitQuote']): Promise<void> {
      return transaction(pool, async (client) => {
        const rfq = await lock(client, id)
        const open = rfq.status === 'open' && rfq.due_at.getTime() > Date.now()
        const { rowCount } = await client.query(
          `update invitations set amount = $3, delivery_days = $4, note = $5, submitted_at = now()
           where rfq_id = $1 and supplier_id = $2`,
          [id, user.id, quote.amount, quote.deliveryDays, quote.note],
        )
        if (!rowCount) throw notFound()
        if (!open) throw new ApiError(409, 'rfq_closed', '這張詢價單已經截止')
      })
    },
  }
}
