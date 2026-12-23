import vue from '@vitejs/plugin-vue'
import { defineConfig, type ProxyOptions } from 'vite'

const target = (port: number): ProxyOptions => ({ target: `http://127.0.0.1:${port}`, ws: true })

const apiProxy = {
  '/api/portal': target(4001),
  '/api/procurement': target(4002),
  '/api/bidding': target(4003),
  '/api/quotation': target(4004),
  '/api/contract': target(4005),
}

/** 所有前端共用的 Vite 設定；proxy 讓開發環境的網址和正式閘道一致。 */
export function defineWebApp(options: { base: string; port: number; apps?: Record<string, number> }) {
  const appProxy = Object.fromEntries(Object.entries(options.apps ?? {}).map(([path, port]) => [path, target(port)]))
  return defineConfig({
    base: options.base,
    plugins: [
      vue(),
      {
        name: 'srm:dev-version',
        configureServer(server) {
          server.middlewares.use((request, response, next) => {
            if (request.url !== options.base + 'version.json') return next()
            response.setHeader('content-type', 'application/json')
            response.end(JSON.stringify({ version: 'dev', commit: 'local' }))
          })
        },
      },
    ],
    server: { host: '127.0.0.1', port: options.port, strictPort: true, proxy: { ...apiProxy, ...appProxy } },
  })
}
