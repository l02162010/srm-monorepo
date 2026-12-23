import type { components as Bidding } from '@srm/contract-bidding'
import type { components as Procurement } from '@srm/contract-procurement'
import { ApiError, env } from '@srm/service-kit'
import type { PurchaseRequest } from './store.ts'

type Auction = Bidding['schemas']['Auction']

/** 競標端以 requestId 冪等，因此逾時或中途失敗後重送是安全的。 */
export async function createAuction(
  request: PurchaseRequest,
  terms: Procurement['schemas']['StartAuction'],
  cookie: string,
): Promise<Auction> {
  const body: Bidding['schemas']['CreateAuction'] = {
    requestId: request.id,
    title: request.title,
    quantity: request.quantity,
    unit: request.unit,
    ...terms,
  }
  const response = await fetch(env('BIDDING_URL') + '/api/bidding/auctions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null)
  if (!response?.ok) {
    console.error('建立競標失敗', response?.status, await response?.text().catch(() => ''))
    throw new ApiError(503, 'bidding_unavailable', '競標系統暫時無法使用，採購單仍是草稿，請稍後再送出')
  }
  return (await response.json()) as Auction
}
