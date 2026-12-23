package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"

	"srm/contract-api/internal/contract"
	"srm/contract-api/internal/httpapi"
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

	store, err := contract.Open(ctx, web.MustEnv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer store.Close()

	return web.Serve(ctx, httpapi.New(store, auth.NewVerifier(web.MustEnv("JWKS_URL"))))
}
