package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"srm/bidding-api/internal/auction"
	"srm/bidding-api/internal/auth"
	"srm/bidding-api/internal/httpapi"
	"srm/bidding-api/internal/live"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	databaseURL := mustEnv("DATABASE_URL")
	store, err := auction.Open(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer store.Close()

	hub := live.NewHub()
	go hub.Listen(ctx, databaseURL)
	go store.RunCloser(ctx)
	go store.RunOutbox(ctx, mustEnv("PROCUREMENT_URL")+"/internal/auction-closed")

	server := &http.Server{
		Addr:              net.JoinHostPort(env("HOST", "0.0.0.0"), env("PORT", "8080")),
		Handler:           httpapi.New(store, hub, auth.NewVerifier(mustEnv("JWKS_URL"))),
		ReadHeaderTimeout: 10 * time.Second,
	}
	// SSE 是長連線，關機時要主動結束，否則 Shutdown 會等到逾時。
	server.RegisterOnShutdown(hub.Shutdown)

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

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}

func mustEnv(name string) string {
	value := os.Getenv(name)
	if value == "" {
		log.Fatalf("缺少環境變數 %s", name)
	}
	return value
}
