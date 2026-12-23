import type { components, paths } from '@srm/spec-bidding'
import { createApi } from '@srm/web-kit'

export type Auction = components['schemas']['Auction']
export type AuctionDetail = components['schemas']['AuctionDetail']
export const api = createApi<paths>()
