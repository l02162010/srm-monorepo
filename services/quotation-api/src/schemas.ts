import type { components } from '@srm/spec-quotation'
import { z } from 'zod'

type Schemas = components['schemas']

export const createRfqSchema: z.ZodType<Schemas['CreateRfq']> = z.object({
  requestId: z.string().min(1),
  title: z.string().min(1),
  spec: z.string(),
  quantity: z.number().int().positive(),
  unit: z.string().min(1),
  suppliers: z
    .array(z.object({ id: z.string().min(1), name: z.string().min(1) }))
    .min(1, '至少邀請一家供應商')
    .refine((list) => new Set(list.map((item) => item.id)).size === list.length, '供應商重複'),
  durationSeconds: z.number().int().min(60, '至少 1 分鐘').max(30 * 86_400, '最多 30 天'),
})

export const submitQuoteSchema: z.ZodType<Schemas['SubmitQuote']> = z.object({
  amount: z.number().int('必須是整數').positive('必須大於 0').max(1_000_000_000_000, '金額過大'),
  deliveryDays: z.number().int('必須是整數').positive('必須大於 0').max(3650, '交期過長'),
  note: z.string().trim().max(500, '最多 500 字'),
})
