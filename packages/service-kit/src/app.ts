import { serve } from '@hono/node-server'
import { Hono, type Env } from 'hono'
import { ApiError } from './errors.ts'
import type { Pool } from './db.ts'

const startedAt = new Date().toISOString()

export function createApp<E extends Env>(service: string, pool: Pool): Hono<E> {
  const app = new Hono<E>()
  app.get('/healthz', async (c) => {
    const info = {
      service,
      version: process.env.APP_VERSION ?? 'dev',
      commit: process.env.GIT_SHA ?? 'local',
      builtAt: process.env.BUILT_AT || undefined,
      startedAt,
    }
    try {
      await pool.query('select 1')
      return c.json(info)
    } catch {
      return c.json(info, 503)
    }
  })
  app.notFound((c) => c.json({ code: 'not_found', message: '找不到這個路徑' }, 404))
  app.onError((error, c) => {
    if (error instanceof ApiError) return c.json({ code: error.code, message: error.message }, error.status)
    console.error(error)
    return c.json({ code: 'internal', message: '系統發生錯誤，請稍後再試' }, 500)
  })
  return app
}

export function start<E extends Env>(app: Hono<E>, pool: Pool): void {
  const port = Number(process.env.PORT ?? 8080)
  const server = serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? '0.0.0.0' }, () =>
    console.log(`listening on ${port}`),
  )
  // 部署時先停止接新請求，讓進行中的請求做完再結束。
  const stop = () => {
    server.close(() => void pool.end().finally(() => process.exit(0)))
    if ('closeIdleConnections' in server) server.closeIdleConnections()
    setTimeout(() => process.exit(0), 8_000).unref()
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}
