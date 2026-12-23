import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const root = fileURLToPath(new URL('..', import.meta.url))

/** 部署單元 → 原始碼目錄。順序也是第一次全部部署時的順序。 */
export const units = {
  'portal-api': 'services/portal-api',
  'procurement-api': 'services/procurement-api',
  'quotation-api': 'services/quotation-api',
  'bidding-api': 'services/bidding-api',
  'contract-api': 'services/contract-api',
  'portal-web': 'apps/portal-web',
  'procurement-web': 'apps/procurement-web',
  'quotation-web': 'apps/quotation-web',
  'bidding-web': 'apps/bidding-web',
  'contract-web': 'apps/contract-web',
  'console-web': 'apps/console-web',
}

/** 由 Turborepo 依 git 差異與相依關係，算出需要重新部署的單元。 */
export function affectedUnits() {
  // 分支的第一次 push 沒有前一個 commit 可以比較。
  if (/^0+$/.test(process.env.TURBO_SCM_BASE ?? '')) return Object.keys(units)
  const turbo = fileURLToPath(new URL('../node_modules/turbo/bin/turbo', import.meta.url))
  const output = execFileSync(process.execPath, [turbo, 'ls', '--affected', '--output=json'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const names = new Set(JSON.parse(output.slice(output.indexOf('{'))).packages.items.map((item) => item.name))
  return Object.keys(units).filter((unit) => names.has('@srm/' + unit))
}
