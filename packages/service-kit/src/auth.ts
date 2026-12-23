import type { components } from '@srm/spec-portal'
import type { Context, MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { ApiError } from './errors.ts'

export type User = components['schemas']['User']
export type AuthEnv = { Variables: { user: User } }

export const SESSION_COOKIE = 'srm_session'
export const TOKEN_ISSUER = 'srm-portal'
export const TOKEN_AUDIENCE = 'srm'

/** 只拿公鑰驗章，不需要在請求當下呼叫入口網站；入口重新部署時其他系統照常運作。 */
export const remoteKeys = (jwksUrl: string) =>
  createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: 5_000, timeoutDuration: 3_000 })

export async function readSession(c: Context, keys: JWTVerifyGetKey): Promise<User> {
  const token = getCookie(c, SESSION_COOKIE)
  if (!token) throw new ApiError(401, 'unauthenticated', '請先登入')
  try {
    const { payload } = await jwtVerify(token, keys, { issuer: TOKEN_ISSUER, audience: TOKEN_AUDIENCE, algorithms: ['EdDSA'] })
    return {
      id: String(payload.sub),
      name: String(payload.name),
      role: payload.role as User['role'],
      company: String(payload.company),
    }
  } catch (error) {
    const invalid = error instanceof errors.JOSEError && /^ERR_(JWT|JWS|JOSE_ALG|JWKS_NO_MATCHING)/.test(error.code)
    if (invalid) throw new ApiError(401, 'unauthenticated', '登入已失效，請重新登入')
    throw new ApiError(503, 'auth_unavailable', '暫時無法驗證身分，請稍後再試')
  }
}

export function authenticate(keys: JWTVerifyGetKey): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    c.set('user', await readSession(c, keys))
    await next()
  }
}

export function requireRole(...roles: User['role'][]): MiddlewareHandler<AuthEnv> {
  return async (c, next) => {
    if (!roles.includes(c.get('user').role)) throw new ApiError(403, 'forbidden', '目前身分沒有這項權限')
    await next()
  }
}
