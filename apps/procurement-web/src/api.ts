import type { components, paths } from '@srm/contract-procurement'
import { createApi } from '@srm/web-kit'

export type PurchaseRequest = components['schemas']['PurchaseRequest']
export const api = createApi<paths>()

export const statusLabels: Record<PurchaseRequest['status'], { text: string; tone: 'neutral' | 'active' | 'good' | 'bad' }> = {
  draft: { text: '草稿', tone: 'neutral' },
  bidding: { text: '競標中', tone: 'active' },
  awarded: { text: '已決標', tone: 'good' },
  unsold: { text: '流標', tone: 'bad' },
}
