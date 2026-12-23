import type { components as Bidding } from '@srm/contract-bidding'
import type { components as Procurement } from '@srm/contract-procurement'
import { z } from 'zod'

// 以 z.ZodType<契約型別> 標註：契約改了而驗證沒跟上時，typecheck 會失敗。
const money = z.number().int('必須是整數').positive('必須大於 0').max(1_000_000_000_000, '金額過大')

export const createRequestSchema: z.ZodType<Procurement['schemas']['CreatePurchaseRequest']> = z.object({
  title: z.string().trim().min(1, '不可空白').max(100, '最多 100 字'),
  spec: z.string().trim().max(1000, '最多 1000 字'),
  quantity: z.number().int('必須是整數').positive('必須大於 0').max(1_000_000, '數量過大'),
  unit: z.string().trim().min(1, '不可空白').max(10, '最多 10 字'),
  budget: money,
  neededBy: z.iso.date('日期格式不正確'),
})

export const startAuctionSchema: z.ZodType<Procurement['schemas']['StartAuction']> = z
  .object({
    startPrice: money,
    minDecrement: money,
    durationSeconds: z.number().int().min(30, '至少 30 秒').max(86_400, '最多 24 小時'),
  })
  .refine((terms) => terms.minDecrement < terms.startPrice, { path: ['minDecrement'], message: '必須小於起標價' })

export const auctionClosedSchema: z.ZodType<Bidding['schemas']['AuctionClosed']> = z.object({
  auctionId: z.string(),
  requestId: z.string(),
  closedAt: z.string(),
  winner: z.object({ supplierId: z.string(), supplierName: z.string(), amount: z.number() }).optional(),
})
