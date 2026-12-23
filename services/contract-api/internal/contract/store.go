package contract

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"srm/go-kit/auth"
	"srm/go-kit/db"
	"srm/go-kit/web"
)

type Terms struct {
	DeliveryDate   string // YYYY-MM-DD
	PaymentTerms   string
	WarrantyMonths int
	Note           string
}

type Contract struct {
	ID           string
	No           string
	RequestNo    string
	Title        string
	Spec         string
	Quantity     int
	Unit         string
	Amount       int64
	SupplierID   string
	SupplierName string
	BuyerName    string
	Status       string
	Version      int
	Terms        Terms
	UpdatedAt    time.Time
}

type Event struct {
	ActorName string
	ActorRole string
	Action    string
	Note      string
	CreatedAt time.Time
}

var (
	errNotFound = &web.Error{Status: http.StatusNotFound, Code: "contract_not_found", Message: "找不到這份合約"}
	errStale    = &web.Error{Status: http.StatusConflict, Code: "stale_version", Message: "合約內容已經變動，請重新確認後再操作"}
	errNotNow   = &web.Error{Status: http.StatusConflict, Code: "not_allowed_now", Message: "目前的狀態或身分不能進行這個動作"}
)

func invalid(message string) error {
	return &web.Error{Status: http.StatusBadRequest, Code: "invalid_input", Message: message}
}

const columns = `
	select id, no, request_no, title, spec, quantity, unit, amount, supplier_id, supplier_name, buyer_name, status, version,
	       to_char(delivery_date, 'YYYY-MM-DD'), payment_terms, warranty_months, note, updated_at
	from contracts `

func scan(row pgx.CollectableRow) (c Contract, err error) {
	err = row.Scan(&c.ID, &c.No, &c.RequestNo, &c.Title, &c.Spec, &c.Quantity, &c.Unit, &c.Amount, &c.SupplierID, &c.SupplierName,
		&c.BuyerName, &c.Status, &c.Version, &c.Terms.DeliveryDate, &c.Terms.PaymentTerms, &c.Terms.WarrantyMonths, &c.Terms.Note, &c.UpdatedAt)
	return c, err
}

type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func find(ctx context.Context, q querier, user auth.User, id, suffix string) (Contract, error) {
	rows, err := q.Query(ctx, columns+"where id = $1"+suffix, id)
	if err != nil {
		return Contract{}, err
	}
	c, err := pgx.CollectExactlyOneRow(rows, scan)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !c.Visible(user)) {
		return Contract{}, errNotFound
	}
	return c, err
}

type Store struct{ pool *pgxpool.Pool }

func Open(ctx context.Context, url string) (*Store, error) {
	pool, err := db.Open(ctx, url, migrations)
	if err != nil {
		return nil, err
	}
	return &Store{pool}, nil
}

func (s *Store) Close() { s.pool.Close() }

func (s *Store) Ping(ctx context.Context) error { return s.pool.Ping(ctx) }

func (s *Store) List(ctx context.Context, user auth.User) ([]Contract, error) {
	rows, err := s.pool.Query(ctx, columns+`
		where $1 <> 'supplier' or (supplier_id = $2 and status in ('signing', 'active'))
		order by (status = 'active'), updated_at desc limit 200`, user.Role, user.ID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scan)
}

func (s *Store) Get(ctx context.Context, user auth.User, id string) (Contract, []Event, error) {
	c, err := find(ctx, s.pool, user, id, "")
	if err != nil {
		return c, nil, err
	}
	// 內部的審核意見不給供應商看。
	rows, err := s.pool.Query(ctx, `
		select actor_name, actor_role, action, note, created_at from events
		where contract_id = $1 and ($2 <> 'supplier' or actor_role = 'supplier') order by id`, id, user.Role)
	if err != nil {
		return c, nil, err
	}
	events, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Event])
	return c, events, err
}

// Create 由決標事件建立草稿；事件可能重送，已存在時不做任何事。
func (s *Store) Create(ctx context.Context, c Contract) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		// 先鎖住 id，重送的事件才不會白白用掉一個合約編號。
		if _, err := tx.Exec(ctx, "select pg_advisory_xact_lock(hashtext($1))", c.ID); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			insert into contracts (id, no, request_no, title, spec, quantity, unit, amount, supplier_id, supplier_name, buyer_name, delivery_date)
			select $1, 'CT-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('contract_no')::text, 4, '0'),
			       $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::text::date
			where not exists (select 1 from contracts where id = $1)`,
			c.ID, c.RequestNo, c.Title, c.Spec, c.Quantity, c.Unit, c.Amount, c.SupplierID, c.SupplierName, c.BuyerName, c.Terms.DeliveryDate)
		if err != nil || tag.RowsAffected() == 0 {
			return err
		}
		return record(ctx, tx, c.ID, auth.User{Name: "系統", Role: "system"}, "create", "由決標結果自動產生", 1)
	})
}

func (s *Store) UpdateTerms(ctx context.Context, user auth.User, id string, version int, terms Terms) error {
	if err := terms.check(); err != nil {
		return err
	}
	return s.change(ctx, user, id, version, "edit", "", func(tx pgx.Tx, c Contract) error {
		if !c.CanEdit(user) {
			return errNotNow
		}
		_, err := tx.Exec(ctx, `
			update contracts set delivery_date = $2::text::date, payment_terms = $3, warranty_months = $4, note = $5 where id = $1`,
			id, terms.DeliveryDate, terms.PaymentTerms, terms.WarrantyMonths, terms.Note)
		return err
	})
}

func (s *Store) Act(ctx context.Context, user auth.User, id string, version int, action, note string) error {
	note = strings.TrimSpace(note)
	if action == "return" && note == "" {
		return invalid("請填寫退回原因")
	}
	if utf8.RuneCountInString(note) > 500 {
		return invalid("說明最多 500 字")
	}
	return s.change(ctx, user, id, version, action, note, func(tx pgx.Tx, c Contract) error {
		status, ok := c.next(user, action)
		if !ok {
			return errNotNow
		}
		_, err := tx.Exec(ctx, "update contracts set status = $2 where id = $1", id, status)
		return err
	})
}

// change 鎖住合約、確認版本沒變，再套用變更並留下紀錄；核准與簽署的一定是使用者看到的那一版。
func (s *Store) change(ctx context.Context, user auth.User, id string, version int, action, note string, apply func(pgx.Tx, Contract) error) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		c, err := find(ctx, tx, user, id, " for update")
		if err != nil {
			return err
		}
		if c.Version != version {
			return errStale
		}
		if err := apply(tx, c); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "update contracts set version = version + 1, updated_at = now() where id = $1", id); err != nil {
			return err
		}
		return record(ctx, tx, id, user, action, note, version+1)
	})
}

func record(ctx context.Context, tx pgx.Tx, id string, actor auth.User, action, note string, version int) error {
	_, err := tx.Exec(ctx, "insert into events (contract_id, actor_name, actor_role, action, note, version) values ($1, $2, $3, $4, $5, $6)",
		id, actor.Name, actor.Role, action, note, version)
	return err
}

func (t *Terms) check() error {
	t.PaymentTerms, t.Note = strings.TrimSpace(t.PaymentTerms), strings.TrimSpace(t.Note)
	if _, err := time.Parse(time.DateOnly, t.DeliveryDate); err != nil {
		return invalid("交貨日期格式不正確")
	}
	if t.PaymentTerms == "" || utf8.RuneCountInString(t.PaymentTerms) > 200 {
		return invalid("付款條件須為 1 到 200 字")
	}
	if t.WarrantyMonths < 0 || t.WarrantyMonths > 120 {
		return invalid("保固須介於 0 到 120 個月")
	}
	if utf8.RuneCountInString(t.Note) > 1000 {
		return invalid("其他約定最多 1000 字")
	}
	return nil
}
