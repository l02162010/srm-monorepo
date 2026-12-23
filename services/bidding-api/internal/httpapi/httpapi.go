// Package httpapi 是競標系統的 HTTP 介面，型別由 contracts/bidding/openapi.yaml 產生。
package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"srm/bidding-api/internal/auction"
	"srm/bidding-api/internal/auth"
	"srm/bidding-api/internal/contract"
	"srm/bidding-api/internal/live"
)

const heartbeat = 15 * time.Second

var startedAt = time.Now().UTC().Format(time.RFC3339)

type api struct {
	store    *auction.Store
	hub      *live.Hub
	verifier *auth.Verifier
}

type handler func(w http.ResponseWriter, r *http.Request, user auth.User) error

type httpError struct {
	status        int
	code, message string
}

func (e *httpError) Error() string { return e.message }

var errForbidden = &httpError{http.StatusForbidden, "forbidden", "目前身分沒有這項權限"}

func New(store *auction.Store, hub *live.Hub, verifier *auth.Verifier) http.Handler {
	a := &api{store, hub, verifier}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", a.health)
	mux.Handle("GET /api/bidding/auctions", a.auth(a.list))
	mux.Handle("POST /api/bidding/auctions", a.auth(a.create))
	mux.Handle("GET /api/bidding/auctions/{id}", a.auth(a.get))
	mux.Handle("POST /api/bidding/auctions/{id}/bids", a.auth(a.bid))
	mux.Handle("POST /api/bidding/auctions/{id}/close", a.auth(a.close))
	mux.Handle("GET /api/bidding/live", a.auth(a.live))
	return mux
}

func (a *api) auth(next handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, err := a.verifier.User(r)
		if err == nil {
			err = next(w, r, user)
		}
		if err != nil {
			writeError(w, r, err)
		}
	})
}

func (a *api) list(w http.ResponseWriter, r *http.Request, user auth.User) error {
	auctions, err := a.store.List(r.Context())
	if err != nil {
		return err
	}
	out := make([]contract.Auction, len(auctions))
	for i, item := range auctions {
		out[i] = toAuction(item, user)
	}
	return writeJSON(w, http.StatusOK, out)
}

func (a *api) create(w http.ResponseWriter, r *http.Request, user auth.User) error {
	if !user.IsBuyer() {
		return errForbidden
	}
	var in contract.CreateAuction
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	created, err := a.store.Create(r.Context(), auction.NewAuction{
		RequestID:    in.RequestId,
		Title:        in.Title,
		Quantity:     in.Quantity,
		Unit:         in.Unit,
		StartPrice:   in.StartPrice,
		MinDecrement: in.MinDecrement,
		Duration:     time.Duration(in.DurationSeconds) * time.Second,
	})
	if err != nil {
		return err
	}
	return writeJSON(w, http.StatusOK, toAuction(created, user))
}

func (a *api) get(w http.ResponseWriter, r *http.Request, user auth.User) error {
	return a.writeDetail(w, r, user)
}

func (a *api) bid(w http.ResponseWriter, r *http.Request, user auth.User) error {
	if !user.IsSupplier() {
		return errForbidden
	}
	var in contract.PlaceBid
	if err := readJSON(w, r, &in); err != nil {
		return err
	}
	if err := a.store.PlaceBid(r.Context(), r.PathValue("id"), user.ID, user.Company, in.Amount); err != nil {
		return err
	}
	return a.writeDetail(w, r, user)
}

func (a *api) close(w http.ResponseWriter, r *http.Request, user auth.User) error {
	if !user.IsBuyer() {
		return errForbidden
	}
	if err := a.store.CloseAuction(r.Context(), r.PathValue("id")); err != nil {
		return err
	}
	return a.writeDetail(w, r, user)
}

func (a *api) writeDetail(w http.ResponseWriter, r *http.Request, user auth.User) error {
	item, bids, err := a.store.Get(r.Context(), r.PathValue("id"))
	if err != nil {
		return err
	}
	out := contract.AuctionDetail{Auction: toAuction(item, user), Bids: make([]contract.Bid, len(bids)), ServerTime: time.Now()}
	for i, b := range bids {
		out.Bids[i] = contract.Bid{
			Id:           b.ID,
			SupplierName: visibleName(user, b.SupplierID, b.SupplierName),
			Amount:       b.Amount,
			Mine:         b.SupplierID == user.ID,
			CreatedAt:    b.CreatedAt,
		}
	}
	return writeJSON(w, http.StatusOK, out)
}

func (a *api) live(w http.ResponseWriter, r *http.Request, _ auth.User) error {
	changes, cancel := a.hub.Subscribe(r.URL.Query().Get("auction"))
	defer cancel()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	stream := http.NewResponseController(w)
	ticker := time.NewTicker(heartbeat)
	defer ticker.Stop()

	message := "event: changed\ndata: {}\n\n" // 連上就先通知一次，補上斷線期間的變動
	for {
		if _, err := fmt.Fprint(w, message); err != nil {
			return nil
		}
		if err := stream.Flush(); err != nil {
			return nil
		}
		select {
		case <-changes:
			message = "event: changed\ndata: {}\n\n"
		case <-ticker.C:
			message = ": ping\n\n"
		case <-r.Context().Done():
			return nil
		case <-a.hub.Done():
			return nil
		}
	}
}

func (a *api) health(w http.ResponseWriter, r *http.Request) {
	status := http.StatusOK
	if err := a.store.Ping(r.Context()); err != nil {
		status = http.StatusServiceUnavailable
	}
	_ = writeJSON(w, status, map[string]string{
		"service":   "bidding-api",
		"version":   envOr("APP_VERSION", "dev"),
		"commit":    envOr("GIT_SHA", "local"),
		"builtAt":   os.Getenv("BUILT_AT"),
		"startedAt": startedAt,
	})
}

func toAuction(a auction.Auction, user auth.User) contract.Auction {
	out := contract.Auction{
		Id:           a.ID,
		RequestId:    a.RequestID,
		Title:        a.Title,
		Quantity:     a.Quantity,
		Unit:         a.Unit,
		StartPrice:   a.StartPrice,
		MinDecrement: a.MinDecrement,
		MaxBid:       a.MaxBid(),
		Status:       contract.AuctionStatus(a.Status),
		EndsAt:       a.EndsAt,
		CreatedAt:    a.CreatedAt,
		BidCount:     a.BidCount,
	}
	if a.Leader != nil {
		out.Leader = &contract.Leader{
			SupplierName: visibleName(user, a.Leader.SupplierID, a.Leader.SupplierName),
			Amount:       a.Leader.Amount,
			Mine:         a.Leader.SupplierID == user.ID,
		}
	}
	return out
}

// visibleName 讓供應商看得到價格但看不到競爭者是誰。
func visibleName(viewer auth.User, supplierID, name string) string {
	if viewer.IsBuyer() || viewer.ID == supplierID {
		return name
	}
	return "其他供應商"
}

func readJSON(w http.ResponseWriter, r *http.Request, target any) error {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(target); err != nil {
		return &httpError{http.StatusBadRequest, "invalid_json", "請求內容格式不正確"}
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, body any) error {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, r *http.Request, err error) {
	var known *httpError
	var rule *auction.RuleError
	switch {
	case errors.As(err, &known):
	case errors.As(err, &rule):
		known = &httpError{http.StatusConflict, rule.Code, rule.Message}
	case errors.Is(err, auction.ErrNotFound):
		known = &httpError{http.StatusNotFound, "auction_not_found", "找不到這場競標"}
	case errors.Is(err, auth.ErrUnauthenticated):
		known = &httpError{http.StatusUnauthorized, "unauthenticated", "請先登入"}
	case errors.Is(err, auth.ErrUnavailable):
		known = &httpError{http.StatusServiceUnavailable, "auth_unavailable", "暫時無法驗證身分，請稍後再試"}
	default:
		log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
		known = &httpError{http.StatusInternalServerError, "internal", "系統發生錯誤，請稍後再試"}
	}
	_ = writeJSON(w, known.status, contract.Error{Code: known.code, Message: known.message})
}

func envOr(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}
