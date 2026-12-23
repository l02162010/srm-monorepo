import {
  authenticate, createApp, createPool, env, every, migrate, readJson, remoteKeys, requireRole, start, startOutbox, type AuthEnv,
} from '@srm/service-kit'
import { migrations } from './migrations.ts'
import { createRfqSchema, submitQuoteSchema } from './schemas.ts'
import { createStore } from './store.ts'

const pool = createPool(env('DATABASE_URL'))
void main()

async function main() {
  await migrate(pool, migrations)
  const store = createStore(pool)
  const app = createApp<AuthEnv>('quotation-api', pool)
  app.use('/api/quotation/*', authenticate(remoteKeys(env('JWKS_URL'))))

  app.get('/api/quotation/rfqs', async (c) => c.json(await store.list(c.get('user'))))

  app.post('/api/quotation/rfqs', requireRole('buyer'), async (c) => {
    const id = await store.create(await readJson(c, createRfqSchema))
    return c.json(await store.get(id, c.get('user')))
  })

  app.get('/api/quotation/rfqs/:id', async (c) => c.json(await store.get(c.req.param('id'), c.get('user'))))

  app.put('/api/quotation/rfqs/:id/quote', requireRole('supplier'), async (c) => {
    const quote = await readJson(c, submitQuoteSchema)
    await store.submit(c.req.param('id'), c.get('user'), quote)
    return c.json(await store.get(c.req.param('id'), c.get('user')))
  })

  app.post('/api/quotation/rfqs/:id/close', requireRole('buyer'), async (c) => {
    await store.close(c.req.param('id'))
    return c.json(await store.get(c.req.param('id'), c.get('user')))
  })

  every(1000, store.closeExpired)
  startOutbox(pool, env('PROCUREMENT_URL') + '/internal/rfq-closed')
  start(app, pool)
}
