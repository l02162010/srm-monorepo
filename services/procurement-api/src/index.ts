import {
  authenticate, createApp, createPool, env, migrate, readJson, remoteKeys, requireRole, start, type AuthEnv,
} from '@srm/service-kit'
import { createAuction } from './bidding.ts'
import { migrations } from './migrations.ts'
import { auctionClosedSchema, createRequestSchema, startAuctionSchema } from './schemas.ts'
import { createStore } from './store.ts'

const pool = createPool(env('DATABASE_URL'))
void main()

async function main() {
  await migrate(pool, migrations)
  const store = createStore(pool)
  const app = createApp<AuthEnv>('procurement-api', pool)

  // 閘道只轉送 /api/*，/internal/* 只有內部網路的服務打得到。
  app.post('/internal/auction-closed', async (c) => {
    await store.applyResult(await readJson(c, auctionClosedSchema))
    return c.body(null, 204)
  })

  app.use('/api/procurement/*', authenticate(remoteKeys(env('JWKS_URL'))), requireRole('buyer'))

  app.get('/api/procurement/requests', async (c) => c.json(await store.list()))

  app.post('/api/procurement/requests', async (c) => {
    const input = await readJson(c, createRequestSchema)
    return c.json(await store.create(input, c.get('user')), 201)
  })

  app.get('/api/procurement/requests/:id', async (c) => c.json(await store.get(c.req.param('id'))))

  app.post('/api/procurement/requests/:id/auction', async (c) => {
    const terms = await readJson(c, startAuctionSchema)
    const request = await store.getDraft(c.req.param('id'))
    const auction = await createAuction(request, terms, c.req.header('cookie') ?? '')
    return c.json(await store.markBidding(request.id, auction.id))
  })

  start(app, pool)
}
