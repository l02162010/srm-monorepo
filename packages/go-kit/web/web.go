// Package web 是 Go 服務共用的 HTTP 基礎：驗證、JSON、錯誤格式、健康檢查與優雅關機。
package web

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"time"

	"srm/go-kit/auth"
)

var startedAt = time.Now().UTC().Format(time.RFC3339)

// Error 會以 {code, message} 回給前端，message 可以直接顯示給使用者。
type Error struct {
	Status        int
	Code, Message string
}

func (e *Error) Error() string { return e.Message }

var Forbidden = &Error{http.StatusForbidden, "forbidden", "目前身分沒有這項權限"}

type Handler func(w http.ResponseWriter, r *http.Request, user auth.User) error

// Authenticated 驗證登入後才執行 next，並統一處理錯誤。
func Authenticated(verifier *auth.Verifier, next Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user, err := verifier.User(r)
		if err == nil {
			err = next(w, r, user)
		}
		if err != nil {
			WriteError(w, r, err)
		}
	})
}

func ReadJSON(w http.ResponseWriter, r *http.Request, target any) error {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(target); err != nil {
		return &Error{http.StatusBadRequest, "invalid_json", "請求內容格式不正確"}
	}
	return nil
}

func WriteJSON(w http.ResponseWriter, status int, body any) error {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	return json.NewEncoder(w).Encode(body)
}

func WriteError(w http.ResponseWriter, r *http.Request, err error) {
	var known *Error
	switch {
	case errors.As(err, &known):
	case errors.Is(err, auth.ErrUnauthenticated):
		known = &Error{http.StatusUnauthorized, "unauthenticated", "請先登入"}
	case errors.Is(err, auth.ErrUnavailable):
		known = &Error{http.StatusServiceUnavailable, "auth_unavailable", "暫時無法驗證身分，請稍後再試"}
	default:
		log.Printf("%s %s: %v", r.Method, r.URL.Path, err)
		known = &Error{http.StatusInternalServerError, "internal", "系統發生錯誤，請稍後再試"}
	}
	_ = WriteJSON(w, known.Status, map[string]string{"code": known.Code, "message": known.Message})
}

func Health(service string, ping func(context.Context) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		status := http.StatusOK
		if err := ping(r.Context()); err != nil {
			status = http.StatusServiceUnavailable
		}
		_ = WriteJSON(w, status, map[string]string{
			"service":   service,
			"version":   Env("APP_VERSION", "dev"),
			"commit":    Env("GIT_SHA", "local"),
			"builtAt":   os.Getenv("BUILT_AT"),
			"startedAt": startedAt,
		})
	}
}

// Serve 執行到 ctx 結束，再讓進行中的請求做完。onShutdown 用來結束長連線。
func Serve(ctx context.Context, handler http.Handler, onShutdown ...func()) error {
	server := &http.Server{
		Addr:              net.JoinHostPort(Env("HOST", "0.0.0.0"), Env("PORT", "8080")),
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}
	for _, hook := range onShutdown {
		server.RegisterOnShutdown(hook)
	}
	failed := make(chan error, 1)
	go func() {
		log.Printf("listening on %s", server.Addr)
		if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			failed <- err
		}
	}()
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	return server.Shutdown(shutdown)
}

func Env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func MustEnv(name string) string {
	value := os.Getenv(name)
	if value == "" {
		log.Fatalf("缺少環境變數 %s", name)
	}
	return value
}
