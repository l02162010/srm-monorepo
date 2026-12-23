import type { Pool } from '@srm/service-kit'
import { createLocalJWKSet, exportJWK, generateKeyPair, importJWK, type CryptoKey, type JWK } from 'jose'
import { randomUUID } from 'node:crypto'

/** 簽章金鑰存在資料庫，入口重新部署後既有的登入仍然有效。 */
export async function loadSigningKey(pool: Pool) {
  const select = () =>
    pool.query<{ kid: string; private_jwk: JWK; public_jwk: JWK }>('select kid, private_jwk, public_jwk from signing_key')

  let row = (await select()).rows[0]
  if (!row) {
    const pair = await generateKeyPair('EdDSA', { extractable: true })
    await pool.query(
      'insert into signing_key (kid, private_jwk, public_jwk) values ($1, $2, $3) on conflict do nothing',
      [randomUUID(), await exportJWK(pair.privateKey), await exportJWK(pair.publicKey)],
    )
    row = (await select()).rows[0]
  }
  if (!row) throw new Error('無法建立簽章金鑰')

  const jwks = { keys: [{ ...row.public_jwk, kid: row.kid, alg: 'EdDSA', use: 'sig' }] }
  return {
    kid: row.kid,
    jwks,
    privateKey: (await importJWK(row.private_jwk, 'EdDSA')) as CryptoKey,
    verify: createLocalJWKSet(jwks),
  }
}
