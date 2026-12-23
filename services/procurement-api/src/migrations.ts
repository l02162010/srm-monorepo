import type { Migration } from '@srm/service-kit'

export const migrations: Migration[] = [
  {
    id: '001_requests',
    sql: `
      create sequence request_no;
      create table requests (
        id text primary key default gen_random_uuid()::text,
        no text not null unique,
        title text not null,
        spec text not null,
        quantity int not null,
        unit text not null,
        budget bigint not null,
        needed_by date not null,
        status text not null default 'draft' check (status in ('draft', 'bidding', 'awarded', 'unsold')),
        requester_id text not null,
        requester_name text not null,
        auction_id text,
        award_supplier_id text,
        award_supplier_name text,
        award_amount bigint,
        created_at timestamptz not null default now()
      )`,
  },
]
