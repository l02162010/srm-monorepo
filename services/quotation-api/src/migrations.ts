import { outboxMigration, type Migration } from '@srm/service-kit'

export const migrations: Migration[] = [
  {
    id: '001_rfqs',
    sql: `
      create table rfqs (
        id text primary key default gen_random_uuid()::text,
        request_id text not null unique,
        title text not null,
        spec text not null,
        quantity int not null,
        unit text not null,
        status text not null default 'open' check (status in ('open', 'closed')),
        due_at timestamptz not null,
        created_at timestamptz not null default now()
      );
      create table invitations (
        rfq_id text not null references rfqs (id),
        supplier_id text not null,
        supplier_name text not null,
        amount bigint,
        delivery_days int,
        note text,
        submitted_at timestamptz,
        primary key (rfq_id, supplier_id)
      )`,
  },
  outboxMigration,
]
