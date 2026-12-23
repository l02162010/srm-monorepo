import { describe, expect, it } from 'vitest'
import { createRequestSchema, startAuctionSchema } from './schemas.ts'

const request = { title: '筆電', spec: '', quantity: 10, unit: '台', budget: 300_000, neededBy: '2027-03-01' }

describe('採購單', () => {
  it('接受完整內容', () => expect(createRequestSchema.safeParse(request).success).toBe(true))
  it('拒絕空白品名', () => expect(createRequestSchema.safeParse({ ...request, title: '  ' }).success).toBe(false))
  it('拒絕小數預算', () => expect(createRequestSchema.safeParse({ ...request, budget: 1.5 }).success).toBe(false))
})

describe('競標條件', () => {
  it('最小降幅必須小於起標價', () => {
    expect(startAuctionSchema.safeParse({ startPrice: 100, minDecrement: 100, durationSeconds: 60 }).success).toBe(false)
    expect(startAuctionSchema.safeParse({ startPrice: 100, minDecrement: 10, durationSeconds: 60 }).success).toBe(true)
  })
})
