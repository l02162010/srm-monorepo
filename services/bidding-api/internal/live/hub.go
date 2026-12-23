// Package live 把 Postgres 通知轉送給 SSE 連線。
package live

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"

	"srm/bidding-api/internal/auction"
)

type Hub struct {
	mu   sync.Mutex
	subs map[chan struct{}]string
	done chan struct{}
	once sync.Once
}

func NewHub() *Hub {
	return &Hub{subs: make(map[chan struct{}]string), done: make(chan struct{})}
}

// Subscribe 訂閱單一競標；auctionID 為空字串時訂閱全部。
func (h *Hub) Subscribe(auctionID string) (<-chan struct{}, func()) {
	ch := make(chan struct{}, 1)
	h.mu.Lock()
	h.subs[ch] = auctionID
	h.mu.Unlock()
	return ch, func() {
		h.mu.Lock()
		delete(h.subs, ch)
		h.mu.Unlock()
	}
}

func (h *Hub) Done() <-chan struct{} { return h.done }

func (h *Hub) Shutdown() { h.once.Do(func() { close(h.done) }) }

func (h *Hub) broadcast(match func(auctionID string) bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch, id := range h.subs {
		if !match(id) {
			continue
		}
		select {
		case ch <- struct{}{}:
		default: // 已有未處理的通知，客戶端反正會重新讀取最新狀態
		}
	}
}

func (h *Hub) Listen(ctx context.Context, url string) {
	for ctx.Err() == nil {
		if err := h.listenOnce(ctx, url); err != nil && ctx.Err() == nil {
			log.Printf("即時通知中斷，重新連線：%v", err)
			select {
			case <-ctx.Done():
			case <-time.After(time.Second):
			}
		}
	}
}

func (h *Hub) listenOnce(ctx context.Context, url string) error {
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		return err
	}
	defer conn.Close(context.Background())
	if _, err := conn.Exec(ctx, "listen "+auction.Channel); err != nil {
		return err
	}
	// 斷線期間可能漏掉通知，讓所有人重新讀取一次。
	h.broadcast(func(string) bool { return true })
	for {
		n, err := conn.WaitForNotification(ctx)
		if err != nil {
			return err
		}
		h.broadcast(func(id string) bool { return id == "" || id == n.Payload })
	}
}
