package auction

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"srm/bidding-api/internal/contract"
)

// Channel 是競標有變動時的 Postgres 通知頻道；走資料庫才能在多個執行個體間同步。
const Channel = "auction_changed"

const selectAuction = `
	select a.id, a.request_id, a.title, a.quantity, a.unit, a.start_price, a.min_decrement,
	       a.status, a.ends_at, a.created_at,
	       (select count(*) from bids b where b.auction_id = a.id),
	       l.supplier_id, l.supplier_name, l.amount
	from auctions a
	left join lateral (
		select supplier_id, supplier_name, amount from bids where auction_id = a.id order by id desc limit 1
	) l on true `

type Store struct{ pool *pgxpool.Pool }

func Open(ctx context.Context, url string) (*Store, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	if err := migrate(ctx, pool); err != nil {
		pool.Close()
		return nil, err
	}
	return &Store{pool}, nil
}

func (s *Store) Close() { s.pool.Close() }

func (s *Store) Ping(ctx context.Context) error { return s.pool.Ping(ctx) }

func scanAuction(row pgx.CollectableRow) (Auction, error) {
	var a Auction
	var id, name *string
	var amount *int64
	err := row.Scan(&a.ID, &a.RequestID, &a.Title, &a.Quantity, &a.Unit, &a.StartPrice, &a.MinDecrement,
		&a.Status, &a.EndsAt, &a.CreatedAt, &a.BidCount, &id, &name, &amount)
	if err == nil && id != nil {
		a.Leader = &Leader{*id, *name, *amount}
	}
	return a, err
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func getAuction(ctx context.Context, q querier, where string, arg any) (Auction, error) {
	rows, err := q.Query(ctx, selectAuction+where, arg)
	if err != nil {
		return Auction{}, err
	}
	a, err := pgx.CollectExactlyOneRow(rows, scanAuction)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, ErrNotFound
	}
	return a, err
}

func (s *Store) List(ctx context.Context) ([]Auction, error) {
	rows, err := s.pool.Query(ctx, selectAuction+"order by (a.status = 'open') desc, a.created_at desc limit 200")
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanAuction)
}

func (s *Store) Get(ctx context.Context, id string) (Auction, []Bid, error) {
	a, err := getAuction(ctx, s.pool, "where a.id = $1", id)
	if err != nil {
		return a, nil, err
	}
	rows, err := s.pool.Query(ctx, "select id, supplier_id, supplier_name, amount, created_at from bids where auction_id = $1 order by id desc limit 200", id)
	if err != nil {
		return a, nil, err
	}
	bids, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Bid])
	return a, bids, err
}

func (s *Store) Create(ctx context.Context, n NewAuction) (Auction, error) {
	if err := n.Check(); err != nil {
		return Auction{}, err
	}
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			insert into auctions (request_id, title, quantity, unit, start_price, min_decrement, ends_at)
			values ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7))
			on conflict (request_id) do nothing`,
			n.RequestID, n.Title, n.Quantity, n.Unit, n.StartPrice, n.MinDecrement, n.Duration.Seconds())
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		return notify(ctx, tx, "")
	})
	if err != nil {
		return Auction{}, err
	}
	return getAuction(ctx, s.pool, "where a.request_id = $1", n.RequestID)
}

func (s *Store) PlaceBid(ctx context.Context, id, supplierID, supplierName string, amount int64) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		a, err := lock(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := a.CheckBid(amount, time.Now()); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "insert into bids (auction_id, supplier_id, supplier_name, amount) values ($1, $2, $3, $4)",
			id, supplierID, supplierName, amount); err != nil {
			return err
		}
		return notify(ctx, tx, id)
	})
}

// CloseAuction 結標並在同一個交易寫入 outbox，結果不會因為採購系統正在部署而遺失。
func (s *Store) CloseAuction(ctx context.Context, id string) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		a, err := lock(ctx, tx, id)
		if err != nil || a.Status == "closed" {
			return err
		}
		if _, err := tx.Exec(ctx, "update auctions set status = 'closed', ends_at = least(ends_at, now()) where id = $1", id); err != nil {
			return err
		}
		event := contract.AuctionClosed{AuctionId: a.ID, RequestId: a.RequestID, ClosedAt: time.Now()}
		if a.Leader != nil {
			event.Winner = &struct {
				Amount       int64  `json:"amount"`
				SupplierId   string `json:"supplierId"`
				SupplierName string `json:"supplierName"`
			}{a.Leader.Amount, a.Leader.SupplierID, a.Leader.SupplierName}
		}
		payload, err := json.Marshal(event)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "insert into outbox (payload) values ($1)", payload); err != nil {
			return err
		}
		return notify(ctx, tx, id)
	})
}

// RunCloser 每秒結算到期的競標。
func (s *Store) RunCloser(ctx context.Context) {
	every(ctx, time.Second, func() error {
		rows, err := s.pool.Query(ctx, "select id from auctions where status = 'open' and ends_at <= now()")
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, id := range ids {
			if err := s.CloseAuction(ctx, id); err != nil {
				return err
			}
		}
		return nil
	})
}

// lock 先鎖住競標再用新的 statement 讀取，才看得到等鎖期間其他人剛提交的出價。
func lock(ctx context.Context, tx pgx.Tx, id string) (Auction, error) {
	if _, err := tx.Exec(ctx, "select 1 from auctions where id = $1 for update", id); err != nil {
		return Auction{}, err
	}
	return getAuction(ctx, tx, "where a.id = $1", id)
}

func notify(ctx context.Context, tx pgx.Tx, id string) error {
	_, err := tx.Exec(ctx, "select pg_notify($1, $2)", Channel, id)
	return err
}

func every(ctx context.Context, interval time.Duration, work func() error) {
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
