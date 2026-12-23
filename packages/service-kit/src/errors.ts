import type { Context } from 'hono'
import type { z } from 'zod'

export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 503,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export async function readJson<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const body = await c.req.json().catch(() => {
    throw new ApiError(400, 'invalid_json', '請求內容不是有效的 JSON')
  })
  const result = schema.safeParse(body)
  if (!result.success) {
    const issue = result.error.issues[0]
    throw new ApiError(400, 'invalid_input', `${issue?.path.join('.') || '內容'}：${issue?.message}`)
  }
  return result.data
}
