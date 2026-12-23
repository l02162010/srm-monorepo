import {
  ApiError, SESSION_COOKIE, TOKEN_AUDIENCE, TOKEN_ISSUER, authenticate, createApp, createPool, env, migrate, readJson, readSession, requireRole, start,
  type AuthEnv,
} from '@srm/service-kit'
import type { components } from '@srm/spec-portal'
import { deleteCookie, setCookie } from 'hono/cookie'
import { SignJWT } from 'jose'
import { z } from 'zod'
import { appsFor, checkDeployments, personas, suppliers } from './catalog.ts'
import { loadSigningKey } from './keys.ts'
import { migrations } from './migrations.ts'

type Login = components['schemas']['Login']

const SESSION_SECONDS = 8 * 60 * 60
const demoLogin = process.env.DEMO_LOGIN === 'true'

const pool = createPool(env('DATABASE_URL'))
void main()

async function main() {
  await migrate(pool, migrations)
  const key = await loadSigningKey(pool)
  const app = createApp<AuthEnv>('portal-api', pool)
  const auth = authenticate(key.verify)

  // 供其他服務取得公鑰，只走內部網路。
  app.get('/.well-known/jwks.json', (c) => c.json(key.jwks))

  // 閘道放行 /console/* 之前先問這裡；未登入導到登入頁，供應商導回首頁。
  app.get('/internal/console-access', async (c) => {
    const user = await readSession(c, key.verify).catch((error) => {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    })
    if (!user) return c.redirect('/login?next=' + encodeURIComponent(c.req.header('x-forwarded-uri') ?? '/console/'))
    if (user.role === 'supplier') return c.redirect('/')
    return c.body(null, 204)
  })

  app.get('/api/portal/personas', (c) => c.json(demoLogin ? personas : []))

  app.post('/api/portal/session', async (c) => {
    if (!demoLogin) throw new ApiError(403, 'demo_login_disabled', '未開放 demo 登入')
    const { personaId } = await readJson<Login>(c, z.object({ personaId: z.string() }))
    const user = personas.find((persona) => persona.id === personaId)
    if (!user) throw new ApiError(400, 'unknown_persona', '找不到這個身分')
    const token = await new SignJWT({ name: user.name, role: user.role, company: user.company })
      .setProtectedHeader({ alg: 'EdDSA', kid: key.kid })
      .setSubject(user.id)
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${SESSION_SECONDS}s`)
      .sign(key.privateKey)
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: process.env.COOKIE_SECURE === 'true',
      path: '/',
      maxAge: SESSION_SECONDS,
    })
    return c.json(user)
  })

  app.delete('/api/portal/session', (c) => {
    deleteCookie(c, SESSION_COOKIE, { path: '/' })
    return c.body(null, 204)
  })

  app.get('/api/portal/me', auth, (c) => c.json(c.get('user')))
  app.get('/api/portal/apps', auth, (c) => c.json(appsFor(c.get('user').role)))
  app.get('/api/portal/suppliers', auth, requireRole('buyer', 'manager'), (c) => c.json(suppliers))
  app.get('/api/portal/deployments', auth, async (c) => c.json(await checkDeployments()))

  start(app, pool)
}
