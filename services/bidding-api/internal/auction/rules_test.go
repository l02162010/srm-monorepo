package auction

import (
	"errors"
	"testing"
	"time"
)

func TestCheckBid(t *testing.T) {
	now := time.Date(2027, 1, 1, 9, 0, 0, 0, time.UTC)
	open := Auction{Status: "open", StartPrice: 1000, MinDecrement: 50, EndsAt: now.Add(time.Minute)}
	led := open
	led.Leader = &Leader{Amount: 900}
	closed := open
	closed.Status = "closed"
	expired := open
	expired.EndsAt = now

	tests := []struct {
		name    string
		auction Auction
		amount  int64
		code    string
	}{
		{"首次出價可等於起標價", open, 1000, ""},
		{"首次出價不得高於起標價", open, 1001, "bid_too_high"},
		{"剛好少一個降幅", led, 850, ""},
		{"降幅不足", led, 851, "bid_too_high"},
		{"金額必須為正", open, 0, "invalid_amount"},
		{"已截標", closed, 500, "auction_closed"},
		{"時間到但尚未結算", expired, 500, "auction_closed"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.auction.CheckBid(tt.amount, now)
			var rule *RuleError
			code := ""
			if errors.As(err, &rule) {
				code = rule.Code
			}
			if code != tt.code {
				t.Fatalf("got %q, want %q", code, tt.code)
			}
		})
	}
}
