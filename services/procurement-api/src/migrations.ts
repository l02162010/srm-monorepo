import { outboxMigration, type Migration } from '@srm/service-kit'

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
  outboxMigration,
  {
    id: '002_quotation_and_contract',
    sql: `
      alter table requests drop constraint requests_status_check;
      alter table requests add constraint requests_status_check
        check (status in ('draft', 'quoting', 'quoted', 'bidding', 'awarded', 'unsold'));
      alter table requests add column rfq_id text, add column quotes jsonb;
      -- 合約系統上線前就決標的採購單，補送事件讓它們也有合約。
      insert into outbox (payload)
      select jsonb_build_object(
        'requestId', id, 'requestNo', no, 'title', title, 'spec', spec, 'quantity', quantity, 'unit', unit,
        'neededBy', needed_by::text, 'amount', award_amount, 'supplierId', award_supplier_id,
        'supplierName', award_supplier_name, 'buyerName', requester_name)
      from requests where status = 'awarded' order by created_at`,
  },
]
