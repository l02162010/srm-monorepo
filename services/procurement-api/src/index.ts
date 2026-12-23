import {
  authenticate, createApp, createPool, env, migrate, readJson, remoteKeys, requireRole, start, startOutbox, type AuthEnv,
} from '@srm/service-kit'
import { createAuction, createRfq } from './clients.ts'
import { migrations } from './migrations.ts'
import {
  auctionClosedSchema, awardQuoteSchema, createRequestSchema, rfqClosedSchema, startAuctionSchema, startRfqSchema,
} from './schemas.ts'
import { createStore } from './store.ts'

const pool = createPool(env('DATABASE_URL'))
void main()

async function main() {
  await migrate(pool, migrations)
  const store = createStore(pool)
  const app = createApp<AuthEnv>('procurement-api', pool)

  // 閘道只轉送 /api/*，/internal/* 只有內部網路的服務打得到。
  app.post('/internal/rfq-closed', async (c) => {
    await store.applyQuotes(await readJson(c, rfqClosedSchema))
    return c.body(null, 204)
  })
  app.post('/internal/auction-closed', async (c) => {
    await store.applyResult(await readJson(c, auctionClosedSchema))
    return c.body(null, 204)
  })

  app.use('/api/procurement/*', authenticate(remoteKeys(env('JWKS_URL'))), requireRole('buyer', 'manager'))
  const buyer = requireRole('buyer')

  app.get('/api/procurement/requests', async (c) => c.json(await store.list()))

  app.post('/api/procurement/requests', buyer, async (c) => {
    const input = await readJson(c, createRequestSchema)
    return c.json(await store.create(input, c.get('user')), 201)
  })

  app.get('/api/procurement/requests/:id', async (c) => c.json(await store.get(c.req.param('id'))))

  app.post('/api/procurement/requests/:id/rfq', buyer, async (c) => {
    const terms = await readJson(c, startRfqSchema)
    const request = await store.getIn(c.req.param('id'), 'draft')
    const rfq = await createRfq(request, terms, c.req.header('cookie') ?? '')
    return c.json(await store.markQuoting(request.id, rfq.id))
  })

  app.post('/api/procurement/requests/:id/award', buyer, async (c) => {
    const { supplierId } = await readJson(c, awardQuoteSchema)
    return c.json(await store.awardQuote(c.req.param('id'), supplierId))
  })

  app.post('/api/procurement/requests/:id/auction', buyer, async (c) => {
    const terms = await readJson(c, startAuctionSchema)
    const request = await store.getIn(c.req.param('id'), 'draft', 'quoted')
    const auction = await createAuction(request, terms, c.req.header('cookie') ?? '')
    return c.json(await store.markBidding(request.id, auction.id))
  })

  startOutbox(pool, env('CONTRACT_URL') + '/internal/request-awarded')
  start(app, pool)
}
