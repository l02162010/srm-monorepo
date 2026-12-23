import type { Migration } from '@srm/service-kit'

export const migrations: Migration[] = [
  {
    id: '001_signing_key',
    sql: `
      create table signing_key (
        id int primary key default 1 check (id = 1),
        kid text not null,
        private_jwk jsonb not null,
        public_jwk jsonb not null,
        created_at timestamptz not null default now()
      )`,
  },
]
