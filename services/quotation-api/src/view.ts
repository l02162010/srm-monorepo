import type { components } from '@srm/spec-quotation'
import type { User } from '@srm/service-kit'

type Schemas = components['schemas']

export interface RfqRow {
  id: string
  request_id: string
  title: string
  spec: string
  quantity: number
  unit: string
  status: Schemas['RfqStatus']
  due_at: Date
  created_at: Date
}

export interface InvitationRow {
  rfq_id: string
  supplier_id: string
  supplier_name: string
  amount: number | null
  delivery_days: number | null
  note: string | null
}

export const toQuotes = (invitations: InvitationRow[]): Schemas['Quote'][] =>
  invitations
    .flatMap((row) =>
      row.amount === null
        ? []
        : [{ supplierId: row.supplier_id, supplierName: row.supplier_name, amount: row.amount, deliveryDays: row.delivery_days ?? 0, note: row.note ?? '' }],
    )
    .sort((a, b) => a.amount - b.amount)

/** 密封報價：截止前連採購也看不到金額；供應商只看得到自己的。沒有權限時回傳 null。 */
export function viewFor(user: User, rfq: RfqRow, invitations: InvitationRow[]): Schemas['Rfq'] | null {
  const base: Schemas['Rfq'] = {
    id: rfq.id,
    requestId: rfq.request_id,
    title: rfq.title,
    spec: rfq.spec,
    quantity: rfq.quantity,
    unit: rfq.unit,
    status: rfq.status,
    dueAt: rfq.due_at.toISOString(),
    createdAt: rfq.created_at.toISOString(),
  }
  if (user.role === 'supplier') {
    const own = invitations.filter((row) => row.supplier_id === user.id)
    if (own.length === 0) return null
    const [quote] = toQuotes(own)
    return { ...base, mine: quote && { amount: quote.amount, deliveryDays: quote.deliveryDays, note: quote.note } }
  }
  return {
    ...base,
    invited: invitations.map((row) => ({ supplierName: row.supplier_name, submitted: row.amount !== null })),
    quotes: rfq.status === 'closed' ? toQuotes(invitations) : undefined,
  }
}
