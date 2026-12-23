// Package db 開啟資料庫連線並執行服務自己的 migration。
package db

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Migration struct{ ID, SQL string }

// Open 每個服務只對自己的 schema 執行 migration，因此可以各自部署。
func Open(ctx context.Context, url string, migrations []Migration) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	if err := migrate(ctx, pool, migrations); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

func migrate(ctx context.Context, pool *pgxpool.Pool, migrations []Migration) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "select pg_advisory_xact_lock(hashtext(current_schema() || ':migrate'))"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "create table if not exists _migrations (id text primary key, applied_at timestamptz not null default now())"); err != nil {
			return err
		}
		for _, m := range migrations {
			var done bool
			if err := tx.QueryRow(ctx, "select exists (select 1 from _migrations where id = $1)", m.ID).Scan(&done); err != nil {
				return err
			}
			if done {
				continue
			}
			if _, err := tx.Exec(ctx, m.SQL); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, "insert into _migrations (id) values ($1)", m.ID); err != nil {
				return err
			}
		}
		return nil
	})
}

// Every 定期執行背景工作，失敗時記錄並在下一次重試。
func Every(ctx context.Context, interval time.Duration, work func() error) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if err := work(); err != nil && ctx.Err() == nil {
				log.Printf("背景工作失敗：%v", err)
			}
		}
	}
}
