import type { components as Bidding } from '@srm/spec-bidding'
import type { components as Procurement } from '@srm/spec-procurement'
import type { components as Quotation } from '@srm/spec-quotation'
import { ApiError, env } from '@srm/service-kit'
import type { PurchaseRequest } from './store.ts'

/** 對方以 requestId 冪等，因此逾時或中途失敗後重送是安全的。 */
async function post<T>(url: string, body: unknown, cookie: string, unavailable: string): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => null)
  if (!response?.ok) {
    console.error('呼叫失敗', url, response?.status, await response?.text().catch(() => ''))
    throw new ApiError(503, 'upstream_unavailable', unavailable)
  }
  return (await response.json()) as T
}

const summary = ({ id, title, quantity, unit }: PurchaseRequest) => ({ requestId: id, title, quantity, unit })

export function createRfq(request: PurchaseRequest, terms: Procurement['schemas']['StartRfq'], cookie: string) {
  const body: Quotation['schemas']['CreateRfq'] = { ...summary(request), spec: request.spec, ...terms }
  return post<Quotation['schemas']['Rfq']>(
    env('QUOTATION_URL') + '/api/quotation/rfqs', body, cookie, '報價系統暫時無法使用，採購單沒有變動，請稍後再試',
  )
}

export function createAuction(request: PurchaseRequest, terms: Procurement['schemas']['StartAuction'], cookie: string) {
  const body: Bidding['schemas']['CreateAuction'] = { ...summary(request), ...terms }
  return post<Bidding['schemas']['Auction']>(
    env('BIDDING_URL') + '/api/bidding/auctions', body, cookie, '競標系統暫時無法使用，採購單沒有變動，請稍後再試',
  )
}
