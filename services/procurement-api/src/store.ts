import type { components as Bidding } from '@srm/spec-bidding'
import type { components as Procurement } from '@srm/spec-procurement'
import type { components as Quotation } from '@srm/spec-quotation'
import { ApiError, enqueue, transaction, type Client, type Pool, type User } from '@srm/service-kit'

export type PurchaseRequest = Procurement['schemas']['PurchaseRequest']
type Status = PurchaseRequest['status']
type Quote = Procurement['schemas']['Quote']
type Award = Pick<Quote, 'supplierId' | 'supplierName' | 'amount'>

interface Row {
  id: string
  no: string
  title: string
  spec: string
  quantity: number
  unit: string
  budget: number
  needed_by: string
  status: Status
  requester_name: string
  rfq_id: string | null
  quotes: Quote[] | null
  auction_id: string | null
  award_supplier_name: string | null
  award_amount: number | null
  created_at: Date
}

const toRequest = (row: Row): PurchaseRequest => ({
  id: row.id,
  no: row.no,
  title: row.title,
  spec: row.spec,
  quantity: row.quantity,
  unit: row.unit,
  budget: row.budget,
  neededBy: row.needed_by,
  status: row.status,
  requesterName: row.requester_name,
  createdAt: row.created_at.toISOString(),
  rfqId: row.rfq_id ?? undefined,
  quotes: row.quotes ?? undefined,
  auctionId: row.auction_id ?? undefined,
  award:
    row.award_supplier_name !== null && row.award_amount !== null
      ? { supplierName: row.award_supplier_name, amount: row.award_amount }
      : undefined,
})

const statusNames: Record<Status, string> = {
  draft: '草稿', quoting: '報價中', quoted: '報價截止', bidding: '競標中', awarded: '已決標', unsold: '流標',
}

function requireStatus(request: PurchaseRequest, allowed: Status[]): void {
  if (!allowed.includes(request.status)) {
    throw new ApiError(409, 'wrong_status', `採購單目前是「${statusNames[request.status]}」，不能進行這個動作`)
  }
}

export function createStore(pool: Pool) {
  async function get(id: string, client: Pool | Client = pool, lock = ''): Promise<PurchaseRequest> {
    const { rows } = await client.query<Row>('select * from requests where id = $1' + lock, [id])
    if (!rows[0]) throw new ApiError(404, 'request_not_found', '找不到這張採購單')
    return toRequest(rows[0])
  }

  /** 決標並在同一個交易送出事件，合約系統據此產生合約。 */
  async function award(client: Client, request: PurchaseRequest, winner: Award): Promise<void> {
    await client.query(
      "update requests set status = 'awarded', award_supplier_id = $2, award_supplier_name = $3, award_amount = $4 where id = $1",
      [request.id, winner.supplierId, winner.supplierName, winner.amount],
    )
    const event: Procurement['schemas']['RequestAwarded'] = {
      requestId: request.id,
      requestNo: request.no,
      title: request.title,
      spec: request.spec,
      quantity: request.quantity,
      unit: request.unit,
      neededBy: request.neededBy,
      amount: winner.amount,
      supplierId: winner.supplierId,
      supplierName: winner.supplierName,
      buyerName: request.requesterName,
    }
    await enqueue(client, event)
  }

  return {
    get: (id: string) => get(id),

    async getIn(id: string, ...allowed: Status[]): Promise<PurchaseRequest> {
      const request = await get(id)
      requireStatus(request, allowed)
      return request
    },

    async list(): Promise<PurchaseRequest[]> {
      const { rows } = await pool.query<Row>('select * from requests order by created_at desc limit 200')
      return rows.map(toRequest)
    },

    async create(input: Procurement['schemas']['CreatePurchaseRequest'], user: User): Promise<PurchaseRequest> {
      const { rows } = await pool.query<Row>(
        `insert into requests (no, title, spec, quantity, unit, budget, needed_by, requester_id, requester_name)
         values ('PR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('request_no')::text, 4, '0'),
                 $1, $2, $3, $4, $5, $6, $7, $8)
         returning *`,
        [input.title, input.spec, input.quantity, input.unit, input.budget, input.neededBy, user.id, user.name],
      )
      return toRequest(rows[0]!)
    },

    // 結果事件可能比這裡先到，所以只從前一個狀態往前推，不覆蓋已經更新的狀態。
    async markQuoting(id: string, rfqId: string): Promise<PurchaseRequest> {
      await pool.query("update requests set status = 'quoting', rfq_id = $2 where id = $1 and status = 'draft'", [id, rfqId])
      return get(id)
    },

    async markBidding(id: string, auctionId: string): Promise<PurchaseRequest> {
      await pool.query(
        "update requests set status = 'bidding', auction_id = $2 where id = $1 and status in ('draft', 'quoted')",
        [id, auctionId],
      )
      return get(id)
    },

    async awardQuote(id: string, supplierId: string): Promise<PurchaseRequest> {
      return transaction(pool, async (client) => {
        const request = await get(id, client, ' for update')
        requireStatus(request, ['quoted'])
        const quote = request.quotes?.find((item) => item.supplierId === supplierId)
        if (!quote) throw new ApiError(400, 'quote_not_found', '這家供應商沒有報價')
        await award(client, request, quote)
        return get(id, client)
      })
    },

    /** 事件可能重送，已經往下走的採購單不再變動。 */
    async applyQuotes(event: Quotation['schemas']['RfqClosed']): Promise<void> {
      await get(event.requestId)
      await pool.query(
        "update requests set status = 'quoted', rfq_id = $2, quotes = $3 where id = $1 and status in ('draft', 'quoting')",
        [event.requestId, event.rfqId, JSON.stringify(event.quotes)],
      )
    },

    async applyResult(event: Bidding['schemas']['AuctionClosed']): Promise<void> {
      await transaction(pool, async (client) => {
        const request = await get(event.requestId, client, ' for update')
        if (request.status === 'awarded' || request.status === 'unsold') return
        await client.query("update requests set status = 'unsold', auction_id = $2 where id = $1", [request.id, event.auctionId])
        if (event.winner) await award(client, request, event.winner)
      })
    },
  }
}
