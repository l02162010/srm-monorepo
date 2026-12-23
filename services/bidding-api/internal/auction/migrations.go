package auction

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var migrations = []struct{ id, sql string }{
	{"001_auctions", `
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

func migrate(ctx context.Context, pool *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "select pg_advisory_xact_lock(hashtext(current_schema() || ':migrate'))"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "create table if not exists _migrations (id text primary key, applied_at timestamptz not null default now())"); err != nil {
			return err
		}
		for _, m := range migrations {
			var done bool
			if err := tx.QueryRow(ctx, "select exists (select 1 from _migrations where id = $1)", m.id).Scan(&done); err != nil {
				return err
			}
			if done {
				continue
			}
			if _, err := tx.Exec(ctx, m.sql); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, "insert into _migrations (id) values ($1)", m.id); err != nil {
				return err
			}
		}
		return nil
	})
}
