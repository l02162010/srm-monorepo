import type { components as Bidding } from '@srm/contract-bidding'
import type { components as Procurement } from '@srm/contract-procurement'
import { ApiError, type Pool, type User } from '@srm/service-kit'

export type PurchaseRequest = Procurement['schemas']['PurchaseRequest']
type CreateInput = Procurement['schemas']['CreatePurchaseRequest']
type AuctionClosed = Bidding['schemas']['AuctionClosed']

interface Row {
  id: string
  no: string
  title: string
  spec: string
  quantity: number
  unit: string
  budget: number
  needed_by: string
  status: PurchaseRequest['status']
  requester_name: string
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
  auctionId: row.auction_id ?? undefined,
  award:
    row.award_supplier_name !== null && row.award_amount !== null
      ? { supplierName: row.award_supplier_name, amount: row.award_amount }
      : undefined,
})

export function createStore(pool: Pool) {
  async function get(id: string): Promise<PurchaseRequest> {
    const { rows } = await pool.query<Row>('select * from requests where id = $1', [id])
    if (!rows[0]) throw new ApiError(404, 'request_not_found', '找不到這張採購單')
    return toRequest(rows[0])
  }

  return {
    get,

    async list(): Promise<PurchaseRequest[]> {
      const { rows } = await pool.query<Row>('select * from requests order by created_at desc limit 200')
      return rows.map(toRequest)
    },

    async create(input: CreateInput, user: User): Promise<PurchaseRequest> {
      const { rows } = await pool.query<Row>(
        `insert into requests (no, title, spec, quantity, unit, budget, needed_by, requester_id, requester_name)
         values ('PR-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('request_no')::text, 4, '0'),
                 $1, $2, $3, $4, $5, $6, $7, $8)
         returning *`,
        [input.title, input.spec, input.quantity, input.unit, input.budget, input.neededBy, user.id, user.name],
      )
      return toRequest(rows[0]!)
    },

    async getDraft(id: string): Promise<PurchaseRequest> {
      const request = await get(id)
      if (request.status !== 'draft') throw new ApiError(409, 'not_draft', '這張採購單已經送出競標')
      return request
    },

    async markBidding(id: string, auctionId: string): Promise<PurchaseRequest> {
      await pool.query("update requests set status = 'bidding', auction_id = $2 where id = $1 and status = 'draft'", [id, auctionId])
      return get(id)
    },

    /** 事件可能重送，已有結果的採購單不再變動。 */
    async applyResult(event: AuctionClosed): Promise<void> {
      const request = await get(event.requestId)
      if (request.status === 'awarded' || request.status === 'unsold') return
      await pool.query(
        `update requests
         set status = $2, auction_id = $3, award_supplier_id = $4, award_supplier_name = $5, award_amount = $6
         where id = $1 and status in ('draft', 'bidding')`,
        [
          event.requestId,
          event.winner ? 'awarded' : 'unsold',
          event.auctionId,
          event.winner?.supplierId ?? null,
          event.winner?.supplierName ?? null,
          event.winner?.amount ?? null,
        ],
      )
    },
  }
}
