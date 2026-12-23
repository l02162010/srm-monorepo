package contract

import "srm/go-kit/db"

var migrations = []db.Migration{
	{ID: "001_contracts", SQL: `
		create sequence contract_no;
		create table contracts (
			id text primary key, -- 與採購單 id 相同，一張採購單只會有一份合約
			no text not null unique,
			request_no text not null,
			title text not null,
			spec text not null,
			quantity int not null,
			unit text not null,
			amount bigint not null,
			supplier_id text not null,
			supplier_name text not null,
			buyer_name text not null,
			status text not null default 'draft' check (status in ('draft', 'reviewing', 'signing', 'active')),
			version int not null default 1,
			delivery_date date not null,
			payment_terms text not null default '驗收合格後 60 天內付款',
			warranty_months int not null default 12,
			note text not null default '',
			updated_at timestamptz not null default now()
		);
		create table events (
			id bigint generated always as identity primary key,
			contract_id text not null references contracts (id),
			actor_name text not null,
			actor_role text not null,
			action text not null,
			note text not null,
			version int not null,
			created_at timestamptz not null default now()
		);
		create index events_contract on events (contract_id, id);`},
}
