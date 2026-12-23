import type { components } from '@srm/spec-portal'

type Schemas = components['schemas']

export const personas: Schemas['User'][] = [
  { id: 'buyer-1', name: '陳怡君', role: 'buyer', company: '採購部' },
  { id: 'manager-1', name: '張文彬', role: 'manager', company: '採購部' },
  { id: 'supplier-a', name: '王志明', role: 'supplier', company: 'MiTAC' },
  { id: 'supplier-b', name: '李佩珊', role: 'supplier', company: '乙泰電子' },
]

export const suppliers: Schemas['Supplier'][] = personas
  .filter((persona) => persona.role === 'supplier')
  .map((persona) => ({ id: persona.id, name: persona.company }))

const internal: Schemas['Role'][] = ['buyer', 'manager']
const everyone: Schemas['Role'][] = [...internal, 'supplier']

// 導覽列在執行期由這裡提供，新增系統時只需要部署 portal-api，不必重建每個前端。
const apps: (Schemas['App'] & { roles: Schemas['Role'][] })[] = [
  { key: 'procurement', name: '採購', description: '建立採購單、邀請報價、送出競標與決標', path: '/procurement/', available: true, roles: internal },
  { key: 'quotation', name: '報價', description: '受邀供應商密封報價，截止後比價', path: '/quotation/', available: true, roles: everyone },
  { key: 'bidding', name: '競標', description: '供應商即時出價，價低者得標', path: '/bidding/', available: true, roles: everyone },
  { key: 'contract', name: '合約', description: '決標後自動產生，核准後由供應商簽署', path: '/contract/', available: true, roles: everyone },
  { key: 'console', name: '內部平台', description: '合約審核台與系統說明圖', path: '/console/', available: true, roles: internal },
]

export const appsFor = (role: Schemas['Role']): Schemas['App'][] =>
  apps.filter((app) => app.roles.includes(role)).map(({ roles: _, ...app }) => app)

const units: (Pick<Schemas['Deployment'], 'unit' | 'system' | 'kind' | 'runtime'> & { path: string })[] = [
  { unit: 'portal-web', system: '入口網站', kind: 'web', runtime: 'Vue 3', path: '/version.json' },
  { unit: 'portal-api', system: '入口網站', kind: 'api', runtime: 'Node.js / Hono', path: '/healthz' },
  { unit: 'procurement-web', system: '採購', kind: 'web', runtime: 'Vue 3', path: '/procurement/version.json' },
  { unit: 'procurement-api', system: '採購', kind: 'api', runtime: 'Node.js / Hono', path: '/healthz' },
  { unit: 'bidding-web', system: '競標', kind: 'web', runtime: 'Vue 3', path: '/bidding/version.json' },
  { unit: 'bidding-api', system: '競標', kind: 'api', runtime: 'Go', path: '/healthz' },
  { unit: 'quotation-web', system: '報價', kind: 'web', runtime: 'Vue 3', path: '/quotation/version.json' },
  { unit: 'quotation-api', system: '報價', kind: 'api', runtime: 'Node.js / Hono', path: '/healthz' },
  { unit: 'contract-web', system: '合約', kind: 'web', runtime: 'Vue 3', path: '/contract/version.json' },
  { unit: 'contract-api', system: '合約', kind: 'api', runtime: 'Go', path: '/healthz' },
  { unit: 'console-web', system: '內部平台', kind: 'web', runtime: 'Vue 3', path: '/console/version.json' },
]

const unitUrls: Record<string, string> = JSON.parse(process.env.UNIT_URLS || '{}')

export function checkDeployments(): Promise<Schemas['Deployment'][]> {
  return Promise.all(
    units.map(async ({ path, ...unit }) => {
      try {
        const base = unitUrls[unit.unit] ?? `http://${unit.unit}:8080`
        const response = await fetch(base + path, { signal: AbortSignal.timeout(1_500) })
        const info = (await response.json()) as Partial<Schemas['Deployment']>
        return {
          ...unit,
          healthy: response.ok,
          version: info.version,
          commit: info.commit,
          builtAt: info.builtAt,
          startedAt: info.startedAt,
        }
      } catch {
        return { ...unit, healthy: false }
      }
    }),
  )
}
