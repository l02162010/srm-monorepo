import type { components, paths } from '@srm/spec-procurement'
import { createApi } from '@srm/web-kit'

export type PurchaseRequest = components['schemas']['PurchaseRequest']
export const api = createApi<paths>()

export const statusLabels: Record<PurchaseRequest['status'], { text: string; tone: 'neutral' | 'active' | 'good' | 'bad' }> = {
  draft: { text: '草稿', tone: 'neutral' },
  quoting: { text: '報價中', tone: 'active' },
  quoted: { text: '報價截止', tone: 'active' },
  bidding: { text: '競標中', tone: 'active' },
  awarded: { text: '已決標', tone: 'good' },
  unsold: { text: '流標', tone: 'bad' },
}
