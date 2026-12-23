import type { components } from '@srm/contract-portal'

type Schemas = components['schemas']

export const personas: Schemas['User'][] = [
  { id: 'buyer-1', name: '陳怡君', role: 'buyer', company: '採購部' },
  { id: 'supplier-a', name: '王志明', role: 'supplier', company: 'MiTAC' },
  { id: 'supplier-b', name: '李佩珊', role: 'supplier', company: '乙泰電子' },
]

// 導覽列在執行期由這裡提供，新增系統時只需要部署 portal-api，不必重建每個前端。
const apps: (Schemas['App'] & { roles: Schemas['Role'][] })[] = [
  { key: 'procurement', name: '採購', description: '建立採購單、送出競標、查看決標結果', path: '/procurement/', available: true, roles: ['buyer'] },
  { key: 'bidding', name: '競標', description: '供應商即時出價，價低者得標', path: '/bidding/', available: true, roles: ['buyer', 'supplier'] },
  { key: 'console', name: '內部平台', description: '系統架構、流程與部署的說明圖', path: '/console/', available: true, roles: ['buyer'] },
  { key: 'quotation', name: '報價', description: '邀請供應商報價與比價', path: '/quotation/', available: false, roles: ['buyer', 'supplier'] },
  { key: 'contract', name: '合約', description: '由決標結果產生合約並簽核', path: '/contract/', available: false, roles: ['buyer', 'supplier'] },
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
