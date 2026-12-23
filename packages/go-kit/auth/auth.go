// Package auth 以入口網站公布的公鑰驗證登入 token。
package auth

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	cookieName      = "srm_session"
	refetchCooldown = 5 * time.Second
)

var (
	ErrUnauthenticated = errors.New("unauthenticated")
	ErrUnavailable     = errors.New("jwks unavailable")
)

type User struct {
	ID      string
	Name    string
	Role    string
	Company string
}

func (u User) IsBuyer() bool    { return u.Role == "buyer" }
func (u User) IsManager() bool  { return u.Role == "manager" }
func (u User) IsSupplier() bool { return u.Role == "supplier" }

type claims struct {
	jwt.RegisteredClaims
	Name    string `json:"name"`
	Role    string `json:"role"`
	Company string `json:"company"`
}

// Verifier 快取公鑰，只有遇到沒看過的 kid 才重新抓取。
type Verifier struct {
	url    string
	client *http.Client

	mu        sync.Mutex
	keys      map[string]ed25519.PublicKey
	fetchedAt time.Time
}

func NewVerifier(url string) *Verifier {
	return &Verifier{url: url, client: &http.Client{Timeout: 3 * time.Second}}
}

func (v *Verifier) User(r *http.Request) (User, error) {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return User{}, ErrUnauthenticated
	}
	var c claims
	_, err = jwt.ParseWithClaims(cookie.Value, &c, func(token *jwt.Token) (any, error) {
		kid, _ := token.Header["kid"].(string)
		return v.key(r.Context(), kid)
	}, jwt.WithValidMethods([]string{"EdDSA"}), jwt.WithIssuer("srm-portal"), jwt.WithAudience("srm"), jwt.WithExpirationRequired())
	if errors.Is(err, ErrUnavailable) {
		return User{}, ErrUnavailable
	}
	if err != nil {
		return User{}, ErrUnauthenticated
	}
	return User{ID: c.Subject, Name: c.Name, Role: c.Role, Company: c.Company}, nil
}

func (v *Verifier) key(ctx context.Context, kid string) (ed25519.PublicKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	if key, ok := v.keys[kid]; ok {
		return key, nil
	}
	if time.Since(v.fetchedAt) < refetchCooldown {
		return nil, ErrUnauthenticated
	}
	keys, err := v.fetch(ctx)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUnavailable, err)
	}
	v.keys, v.fetchedAt = keys, time.Now()
	if key, ok := keys[kid]; ok {
		return key, nil
	}
	return nil, ErrUnauthenticated
}

func (v *Verifier) fetch(ctx context.Context) (map[string]ed25519.PublicKey, error) {
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, v.url, nil)
	if err != nil {
		return nil, err
	}
	response, err := v.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("status %d", response.StatusCode)
	}
	var set struct {
		Keys []struct {
			Kid string `json:"kid"`
			Crv string `json:"crv"`
			X   string `json:"x"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(response.Body).Decode(&set); err != nil {
		return nil, err
	}
	keys := make(map[string]ed25519.PublicKey)
	for _, key := range set.Keys {
		raw, err := base64.RawURLEncoding.DecodeString(key.X)
		if err != nil || key.Crv != "Ed25519" || len(raw) != ed25519.PublicKeySize {
			continue
		}
		keys[key.Kid] = raw
	}
	return keys, nil
}
