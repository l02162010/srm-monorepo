// Package auction 是反向競標（價低者得）的規則與儲存。
package auction

import (
	"errors"
	"fmt"
	"time"
)

var ErrNotFound = errors.New("auction not found")

// RuleError 是可以直接顯示給使用者的規則錯誤。
type RuleError struct{ Code, Message string }

func (e *RuleError) Error() string { return e.Message }

type Leader struct {
	SupplierID   string
	SupplierName string
	Amount       int64
}

type Auction struct {
	ID           string
	RequestID    string
	Title        string
	Quantity     int
	Unit         string
	StartPrice   int64
	MinDecrement int64
	Status       string
	EndsAt       time.Time
	CreatedAt    time.Time
	BidCount     int
	Leader       *Leader
}

type Bid struct {
	ID           int64
	SupplierID   string
	SupplierName string
	Amount       int64
	CreatedAt    time.Time
}

type NewAuction struct {
	RequestID    string
	Title        string
	Quantity     int
	Unit         string
	StartPrice   int64
	MinDecrement int64
	Duration     time.Duration
}

// MaxBid 是下一次出價的上限：第一次不得高於起標價，之後至少要比目前最低價少一個降幅。
func (a Auction) MaxBid() int64 {
	if a.Leader == nil {
		return a.StartPrice
	}
	return a.Leader.Amount - a.MinDecrement
}

func (a Auction) CheckBid(amount int64, now time.Time) error {
	if a.Status != "open" || !now.Before(a.EndsAt) {
		return &RuleError{"auction_closed", "這場競標已經截止"}
	}
	if amount <= 0 {
		return &RuleError{"invalid_amount", "出價必須大於 0"}
	}
	if limit := a.MaxBid(); amount > limit {
		return &RuleError{"bid_too_high", fmt.Sprintf("目前出價上限是 %d 元", limit)}
	}
	return nil
}

func (n NewAuction) Check() error {
	switch {
	case n.RequestID == "" || n.Title == "" || n.Unit == "":
		return &RuleError{"invalid_input", "缺少採購單資訊"}
	case n.Quantity <= 0 || n.StartPrice <= 0 || n.MinDecrement <= 0:
		return &RuleError{"invalid_input", "數量、起標價與降幅必須大於 0"}
	case n.MinDecrement >= n.StartPrice:
		return &RuleError{"invalid_input", "降幅必須小於起標價"}
	case n.Duration < 30*time.Second || n.Duration > 24*time.Hour:
		return &RuleError{"invalid_input", "競標時間須介於 30 秒到 24 小時"}
	}
	return nil
}
