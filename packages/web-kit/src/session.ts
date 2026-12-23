import type { components, paths } from '@srm/contract-portal'
import { reactive } from 'vue'
import { createApi } from './api.ts'

type Schemas = components['schemas']

export const portalApi = createApi<paths>()

export const session = reactive<{ user: Schemas['User'] | null; apps: Schemas['App'][] }>({ user: null, apps: [] })

export async function loadSession(): Promise<boolean> {
  try {
    const [me, apps] = await Promise.all([portalApi.GET('/api/portal/me'), portalApi.GET('/api/portal/apps')])
    session.user = me.data ?? null
    session.apps = apps.data ?? []
  } catch {
    session.user = null
    session.apps = []
  }
  return session.user !== null
}

export async function logout(): Promise<void> {
  await portalApi.DELETE('/api/portal/session').catch(() => {})
  location.href = '/login'
}
