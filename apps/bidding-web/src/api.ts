import type { components, paths } from '@srm/contract-bidding'
import { createApi } from '@srm/web-kit'

export type Auction = components['schemas']['Auction']
export type AuctionDetail = components['schemas']['AuctionDetail']
export const api = createApi<paths>()
