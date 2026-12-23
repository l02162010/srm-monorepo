// 透過閘道走完主線：採購單 → 競標 → 決標回寫。用法：pnpm smoke [網址]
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

const buyer = await login('buyer-1')
const supplierA = await login('supplier-a')
const supplierB = await login('supplier-b')

assert.equal((await fetch(base + '/api/bidding/auctions')).status, 401, '未登入要被擋')
assert.equal((await supplierA('GET', '/api/procurement/requests')).status, 403, '供應商看不到採購單')
assert.notEqual((await fetch(base + '/internal/auction-closed', { method: 'POST' })).status, 204, '內部端點不可由閘道存取')

const created = await buyer('POST', '/api/procurement/requests', { title: '14 吋商用筆電', spec: '16GB / 512GB', quantity: 20, unit: '台', budget: 600000, neededBy: '2027-03-01' })
assert.equal(created.status, 201)
const requestPath = '/api/procurement/requests/' + created.body.id
const started = await buyer('POST', requestPath + '/auction', { startPrice: 600000, minDecrement: 5000, durationSeconds: 120 })
assert.equal(started.body.status, 'bidding', JSON.stringify(started.body))
const auctionPath = '/api/bidding/auctions/' + started.body.auctionId
console.log('✓ 採購單 ' + created.body.no + ' 已送出競標')

assert.equal((await buyer('POST', auctionPath + '/bids', { amount: 1 })).status, 403, '採購不能出價')
assert.equal((await supplierA('POST', auctionPath + '/bids', { amount: 590000 })).status, 200)
assert.equal((await supplierB('POST', auctionPath + '/bids', { amount: 589000 })).body.code, 'bid_too_high', '降幅不足')

// 同一個價格同時出 10 次，只能有一筆成立。
const race = await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? supplierA : supplierB)('POST', auctionPath + '/bids', { amount: 580000 })))
assert.equal(race.filter((result) => result.status === 200).length, 1, '併發出價只能成立一筆')
console.log('✓ 併發出價只成立一筆')

const last = await supplierB('POST', auctionPath + '/bids', { amount: 570000 })
assert.equal(last.body.auction.leader.mine, true)
assert.equal((await supplierA('GET', auctionPath)).body.auction.leader.supplierName, '其他供應商', '競爭者名稱要遮蔽')

assert.equal((await buyer('POST', auctionPath + '/close')).body.auction.status, 'closed')
let final
for (let i = 0; i < 75; i++) {
  final = (await buyer('GET', requestPath)).body
  if (final.status === 'awarded') break
  await new Promise((resolve) => setTimeout(resolve, 1000))
}
assert.deepEqual(final.award, { supplierName: '乙泰電子', amount: 570000 })
console.log('✓ 決標結果已回寫採購單：' + final.award.supplierName + ' ' + final.award.amount)
