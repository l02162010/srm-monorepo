package auction

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"srm/go-kit/db"
)

// RunOutbox 把截標事件送到採購系統，失敗時退避重試，直到對方接收為止。
func (s *Store) RunOutbox(ctx context.Context, url string) {
	client := &http.Client{Timeout: 3 * time.Second}
	db.Every(ctx, time.Second, func() error {
		for {
			sent, err := s.deliverNext(ctx, client, url)
			if err != nil || !sent {
				return err
			}
		}
	})
}

func (s *Store) deliverNext(ctx context.Context, client *http.Client, url string) (sent bool, err error) {
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var id int64
		var payload []byte
		err := tx.QueryRow(ctx, `
			select id, payload from outbox
			where delivered_at is null and next_attempt_at <= now()
			order by id limit 1 for update skip locked`).Scan(&id, &payload)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if postErr := post(ctx, client, url, payload); postErr != nil {
			log.Printf("截標事件 %d 尚未送達，稍後重試：%v", id, postErr)
			_, err = tx.Exec(ctx, `
				update outbox set attempts = attempts + 1,
					next_attempt_at = now() + make_interval(secs => least(60, power(2, least(attempts, 6))))
				where id = $1`, id)
			return err
		}
		sent = true
		_, err = tx.Exec(ctx, "update outbox set delivered_at = now(), attempts = attempts + 1 where id = $1", id)
		return err
	})
	return sent, err
}

func post(ctx context.Context, client *http.Client, url string, payload []byte) error {
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode >= 300 {
		return fmt.Errorf("status %d", response.StatusCode)
	}
	return nil
}
