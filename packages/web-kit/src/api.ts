import createClient from 'openapi-fetch'

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const createApi = <Paths extends {}>() => createClient<Paths>()

export function goToLogin(): void {
  location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search)
}

/** 統一處理連線失敗、登入失效與後端錯誤訊息，成功時直接回傳資料。 */
export async function call<T>(request: Promise<{ data?: T; error?: unknown; response: Response }>): Promise<T> {
  const result = await request.catch(() => {
    throw new ApiError('network', '無法連線到服務，請稍後再試')
  })
  if (result.response.ok) return result.data as T
  if (result.response.status === 401) goToLogin()
  const error = result.error as { code?: string; message?: string } | undefined
  throw new ApiError(error?.code ?? 'unknown', error?.message ?? '服務暫時無法使用，請稍後再試')
}

export const errorMessage = (error: unknown): string =>
  error instanceof ApiError ? error.message : '發生未預期的錯誤，請重新整理後再試'
