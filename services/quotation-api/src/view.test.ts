import type { User } from '@srm/service-kit'
import { describe, expect, it } from 'vitest'
import { viewFor, type InvitationRow, type RfqRow } from './view.ts'

const now = new Date()
const rfq: RfqRow = { id: 'r', request_id: 'q', title: '筆電', spec: '', quantity: 1, unit: '台', status: 'open', due_at: now, created_at: now }
const invitations: InvitationRow[] = [
  { rfq_id: 'r', supplier_id: 'a', supplier_name: 'A', amount: 200, delivery_days: 5, note: '' },
  { rfq_id: 'r', supplier_id: 'b', supplier_name: 'B', amount: 100, delivery_days: 9, note: '' },
  { rfq_id: 'r', supplier_id: 'c', supplier_name: 'C', amount: null, delivery_days: null, note: null },
]
const as = (role: User['role'], id = 'x'): User => ({ id, role, name: '', company: '' })

describe('密封報價', () => {
  it('截止前採購只知道誰報了，看不到金額', () => {
    const view = viewFor(as('buyer'), rfq, invitations)
    expect(view?.quotes).toBeUndefined()
    expect(view?.invited?.map((item) => item.submitted)).toEqual([true, true, false])
  })
  it('截止後依金額排序，略過沒報價的', () => {
    const view = viewFor(as('manager'), { ...rfq, status: 'closed' }, invitations)
    expect(view?.quotes?.map((item) => item.supplierId)).toEqual(['b', 'a'])
  })
  it('供應商只看得到自己的，沒受邀則看不到', () => {
    const view = viewFor(as('supplier', 'a'), { ...rfq, status: 'closed' }, invitations)
    expect(view?.mine?.amount).toBe(200)
    expect(view).not.toHaveProperty('quotes')
    expect(view).not.toHaveProperty('invited')
    expect(viewFor(as('supplier', 'z'), rfq, invitations)).toBeNull()
  })
})
