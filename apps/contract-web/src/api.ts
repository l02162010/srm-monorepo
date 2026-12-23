import type { components, paths } from '@srm/spec-contract'
import { createApi } from '@srm/web-kit'

type Schemas = components['schemas']
export type Contract = Schemas['Contract']
export type ContractDetail = Schemas['ContractDetail']
export type ActionName = Schemas['ActionName']
export const api = createApi<paths>()

export const statusLabels: Record<Contract['status'], { text: string; tone: 'neutral' | 'active' | 'good' }> = {
  draft: { text: '草稿', tone: 'neutral' },
  reviewing: { text: '待主管核准', tone: 'active' },
  signing: { text: '待供應商簽署', tone: 'active' },
  active: { text: '已生效', tone: 'good' },
}

export const actionLabels: Record<ActionName, string> = { submit: '送主管核准', approve: '核准', return: '退回', sign: '簽署合約' }

export const eventLabels: Record<Schemas['ContractEvent']['action'], string> = {
  create: '建立', edit: '修改條款', submit: '送審', approve: '核准', return: '退回', sign: '簽署',
}
