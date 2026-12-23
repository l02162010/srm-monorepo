package auction

import "srm/go-kit/db"

var migrations = []db.Migration{
	{ID: "001_auctions", SQL: `
		create table auctions (
			id text primary key default gen_random_uuid()::text,
			request_id text not null unique,
			title text not null,
			quantity int not null,
			unit text not null,
			start_price bigint not null,
			min_decrement bigint not null,
			status text not null default 'open' check (status in ('open', 'closed')),
			ends_at timestamptz not null,
			created_at timestamptz not null default now()
		);
		create index auctions_open on auctions (ends_at) where status = 'open';
		create table bids (
			id bigint generated always as identity primary key,
			auction_id text not null references auctions (id),
			supplier_id text not null,
			supplier_name text not null,
			amount bigint not null,
			created_at timestamptz not null default now()
		);
		create index bids_auction on bids (auction_id, id desc);
		create table outbox (
			id bigint generated always as identity primary key,
			payload jsonb not null,
			attempts int not null default 0,
			next_attempt_at timestamptz not null default now(),
			delivered_at timestamptz
		);
		create index outbox_pending on outbox (next_attempt_at) where delivered_at is null;`},
}
