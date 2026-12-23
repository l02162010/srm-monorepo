// 透過閘道走完主線：採購單 → 報價 → 競標 → 決標 → 合約簽核。用法：pnpm smoke [網址]
import assert from 'node:assert/strict'

const base = process.argv[2] ?? 'http://localhost:8080'

async function login(personaId) {
  const response = await fetch(base + '/api/portal/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ personaId }) })
  assert.equal(response.status, 200, '登入 ' + personaId)
  const cookie = response.headers.getSetCookie()[0].split(';')[0]
  return async (method, path, body) => {
    const result = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
    return { status: result.status, body: await result.json().catch(() => null) }
  }
}

/** 系統間以事件同步，所以等到條件成立為止。 */
async function until(what, read, done) {
  let last
  for (let i = 0; i < 75; i++) {
    last = await read()
    if (done(last)) return last.body
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  assert.fail('等不到' + what + '：' + JSON.stringify(last))
}

const buyer = await login('buyer-1')
const manager = await login('manager-1')
const supplierA = await login('supplier-a')
const supplierB = await login('supplier-b')
const suppliers = (await buyer('GET', '/api/portal/suppliers')).body

async function newRequest(title) {
  const created = await buyer('POST', '/api/procurement/requests', { title, spec: '16GB / 512GB', quantity: 20, unit: '台', budget: 600000, neededBy: '2027-03-01' })
  assert.equal(created.status, 201)
  return { ...created.body, path: '/api/procurement/requests/' + created.body.id }
}

async function collectQuotes(request) {
  const invited = await buyer('POST', request.path + '/rfq', { suppliers, durationSeconds: 600 })
  assert.equal(invited.body.status, 'quoting', JSON.stringify(invited.body))
  const path = '/api/quotation/rfqs/' + invited.body.rfqId
  assert.equal((await supplierA('PUT', path + '/quote', { amount: 580000, deliveryDays: 20, note: '' })).status, 200)
  assert.equal((await supplierB('PUT', path + '/quote', { amount: 590000, deliveryDays: 10, note: '含安裝' })).status, 200)
  assert.equal((await supplierA('PUT', path + '/quote', { amount: 575000, deliveryDays: 20, note: '' })).body.mine.amount, 575000, '截止前可以改價')
  assert.equal((await buyer('GET', path)).body.quotes, undefined, '截止前採購看不到金額')
  const seenByB = (await supplierB('GET', path)).body
  assert.equal(seenByB.quotes ?? seenByB.invited, undefined, '供應商看不到別家')
  assert.equal((await buyer('POST', path + '/close')).body.quotes.length, 2)
  assert.equal((await supplierB('PUT', path + '/quote', { amount: 1, deliveryDays: 1, note: '' })).status, 409, '截止後不能報價')
  const quoted = await until('報價結果', () => buyer('GET', request.path), (r) => r.body.status === 'quoted')
  assert.deepEqual(quoted.quotes.map((quote) => quote.amount), [575000, 590000])
}

// 權限
assert.equal((await fetch(base + '/api/bidding/auctions')).status, 401, '未登入要被擋')
assert.equal((await supplierA('GET', '/api/procurement/requests')).status, 403, '供應商看不到採購單')
assert.equal((await supplierA('GET', '/api/portal/suppliers')).status, 403, '供應商看不到供應商名單')
assert.equal((await manager('POST', '/api/procurement/requests', {})).status, 403, '主管不能建立採購單')
for (const path of ['rfq-closed', 'auction-closed', 'request-awarded']) {
  assert.notEqual((await fetch(base + '/internal/' + path, { method: 'POST' })).status, 204, '內部端點不可由閘道存取')
}

// 主線：報價 → 競標
const request = await newRequest('14 吋商用筆電')
await collectQuotes(request)
console.log('✓ ' + request.no + ' 完成密封報價')

const started = await buyer('POST', request.path + '/auction', { startPrice: 575000, minDecrement: 5000, durationSeconds: 120 })
assert.equal(started.body.status, 'bidding', JSON.stringify(started.body))
assert.equal((await buyer('POST', request.path + '/award', { supplierId: 'supplier-a' })).status, 409, '競標中不能再直接決標')
const auction = '/api/bidding/auctions/' + started.body.auctionId
assert.equal((await buyer('POST', auction + '/bids', { amount: 1 })).status, 403, '採購不能出價')
assert.equal((await supplierA('POST', auction + '/bids', { amount: 570000 })).status, 200)
assert.equal((await supplierB('POST', auction + '/bids', { amount: 569000 })).body.code, 'bid_too_high', '降幅不足')
// 同一個價格同時出 10 次，只能有一筆成立。
const race = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? supplierA : supplierB)('POST', auction + '/bids', { amount: 560000 })))
assert.equal(race.filter((result) => result.status === 200).length, 1, '併發出價只能成立一筆')
assert.equal((await supplierB('POST', auction + '/bids', { amount: 550000 })).body.auction.leader.mine, true)
assert.equal((await supplierA('GET', auction)).body.auction.leader.supplierName, '其他供應商', '競爭者名稱要遮蔽')
assert.equal((await buyer('POST', auction + '/close')).body.auction.status, 'closed')
const awarded = await until('決標結果', () => buyer('GET', request.path), (r) => r.body.status === 'awarded')
assert.deepEqual(awarded.award, { supplierName: '乙泰電子', amount: 550000 })
console.log('✓ 競標決標：' + awarded.award.supplierName + ' ' + awarded.award.amount)

// 合約簽核
const contract = '/api/contract/contracts/' + request.id
const draft = await until('合約草稿', () => buyer('GET', contract), (r) => r.status === 200)
assert.equal(draft.contract.amount, 550000)
const act = (who, action, version, note = '') => who('POST', contract + '/actions', { action, version, note })
const version = async () => (await buyer('GET', contract)).body.contract.version

assert.equal((await supplierB('GET', contract)).status, 404, '核准前供應商看不到')
const terms = { ...draft.terms, warrantyMonths: 24 }
assert.equal((await buyer('PUT', contract + '/terms', { version: 1, terms })).body.terms.warrantyMonths, 24)
assert.equal((await act(buyer, 'submit', 1)).status, 409, '舊版本不能送審')
assert.equal((await act(buyer, 'submit', await version())).status, 204)
assert.equal((await act(buyer, 'approve', await version())).status, 409, '採購不能自己核准')
assert.equal((await buyer('PUT', contract + '/terms', { version: await version(), terms })).status, 409, '送審後不能改條款')
assert.equal((await act(manager, 'return', await version())).status, 400, '退回要填原因')
assert.equal((await act(manager, 'return', await version(), '保固請改為 36 個月')).status, 204)
assert.equal((await buyer('PUT', contract + '/terms', { version: await version(), terms: { ...terms, warrantyMonths: 36 } })).status, 200)
assert.equal((await act(buyer, 'submit', await version())).status, 204)
assert.equal((await act(manager, 'approve', await version())).status, 204)
assert.equal((await supplierA('GET', contract)).status, 404, '別家供應商看不到')
const toSign = (await supplierB('GET', contract)).body
assert.deepEqual(toSign.contract.actions, ['sign', 'return'])
assert.equal(toSign.events.length, 0, '供應商看不到內部審核意見')
assert.equal((await act(supplierB, 'sign', toSign.contract.version)).status, 204)
const active = (await buyer('GET', contract)).body
assert.equal(active.contract.status, 'active')
assert.deepEqual(active.contract.actions, [])
console.log('✓ 合約 ' + active.contract.no + ' 經退回、核准、簽署後生效')

// 支線：報價後直接決標
const direct = await newRequest('會議室螢幕')
await collectQuotes(direct)
assert.equal((await buyer('POST', direct.path + '/award', { supplierId: 'supplier-b' })).body.award.amount, 590000, '可以選交期較短的')
await until('合約草稿', () => buyer('GET', '/api/contract/contracts/' + direct.id), (r) => r.status === 200)
console.log('✓ ' + direct.no + ' 報價後直接決標，合約已產生')
