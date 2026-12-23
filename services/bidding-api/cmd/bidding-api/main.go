package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"

	"srm/bidding-api/internal/auction"
	"srm/bidding-api/internal/httpapi"
	"srm/bidding-api/internal/live"
	"srm/go-kit/auth"
	"srm/go-kit/web"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	databaseURL := web.MustEnv("DATABASE_URL")
	store, err := auction.Open(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer store.Close()

	hub := live.NewHub()
	go hub.Listen(ctx, databaseURL)
	go store.RunCloser(ctx)
	go store.RunOutbox(ctx, web.MustEnv("PROCUREMENT_URL")+"/internal/auction-closed")

	// SSE 是長連線，關機時要主動結束，否則會等到逾時。
	return web.Serve(ctx, httpapi.New(store, hub, auth.NewVerifier(web.MustEnv("JWKS_URL"))), hub.Shutdown)
}
