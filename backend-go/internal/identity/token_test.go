package identity

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

type fixedKey struct{ key *rsa.PublicKey }

func (k fixedKey) Key(_ context.Context, kid string) (*rsa.PublicKey, error) {
	if kid != "test-key" {
		return nil, ErrIdentity
	}
	return k.key, nil
}
func TestFirebaseJWTTrustBoundaries(t *testing.T) {
	key, e := rsa.GenerateKey(rand.Reader, 2048)
	if e != nil {
		t.Fatal(e)
	}
	now := time.Unix(1800000000, 0)
	verifier := Verifier{Project: "fixture", Keys: fixedKey{&key.PublicKey}, Now: func() time.Time { return now }}
	base := map[string]any{"aud": "fixture", "iss": "https://securetoken.google.com/fixture", "sub": "uid-a", "exp": now.Unix() + 300, "iat": now.Unix(), "auth_time": now.Unix(), "email": "a@example.test", "email_verified": true, "firebase": map[string]any{"sign_in_provider": "google.com", "identities": map[string]any{"google.com": []string{"subject-a"}}}}
	sign := func(claims map[string]any, algorithm, kid string) string {
		header, _ := json.Marshal(map[string]string{"alg": algorithm, "kid": kid})
		payload, _ := json.Marshal(claims)
		input := base64.RawURLEncoding.EncodeToString(header) + "." + base64.RawURLEncoding.EncodeToString(payload)
		sum := sha256.Sum256([]byte(input))
		signature, e := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, sum[:])
		if e != nil {
			t.Fatal(e)
		}
		return input + "." + base64.RawURLEncoding.EncodeToString(signature)
	}
	if identity, e := verifier.Verify(context.Background(), sign(base, "RS256", "test-key")); e != nil || identity.UID != "uid-a" || identity.Subject != "subject-a" {
		t.Fatal(identity, e)
	}
	for _, test := range []struct {
		name, field string
		value       any
	}{
		{"wrong_audience", "aud", "other"}, {"wrong_issuer", "iss", "https://attacker.test"}, {"expired", "exp", now.Unix()}, {"future_issue", "iat", now.Unix() + 1}, {"future_auth", "auth_time", now.Unix() + 1}, {"missing_auth", "auth_time", nil}, {"unverified", "email_verified", false}, {"invalid_email", "email", "Invalid <a@example.test>"}, {"empty_uid", "sub", ""}, {"long_uid", "sub", strings.Repeat("a", 129)}, {"future_nbf", "nbf", now.Unix() + 1}, {"wrong_provider", "firebase", map[string]any{"sign_in_provider": "password"}},
	} {
		t.Run(test.name, func(t *testing.T) {
			claims := map[string]any{}
			for k, v := range base {
				claims[k] = v
			}
			claims[test.field] = test.value
			if _, e := verifier.Verify(context.Background(), sign(claims, "RS256", "test-key")); e == nil {
				t.Fatal("untrusted token accepted")
			}
		})
	}
	for _, token := range []string{sign(base, "HS256", "test-key"), sign(base, "RS256", "unknown"), sign(base, "RS256", "test-key") + "x", "not.a.jwt", strings.Repeat("a", 16001)} {
		if _, e := verifier.Verify(context.Background(), token); e == nil {
			t.Fatal("invalid JWT accepted")
		}
	}
}
func TestLaravelCookieAuthenticationRotationAndNameBinding(t *testing.T) {
	current := "base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
	old := "base64:AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE="
	previous, e := NewCookieCipher(old)
	if e != nil {
		t.Fatal(e)
	}
	value, e := previous.Encrypt("session", "opaque-id")
	if e != nil {
		t.Fatal(e)
	}
	rotated, e := NewCookieCipher(current, old)
	if e != nil {
		t.Fatal(e)
	}
	if got, e := rotated.Decrypt("session", value); e != nil || got != "opaque-id" {
		t.Fatal(got, e)
	}
	if _, e := rotated.Decrypt("other-cookie", value); e == nil {
		t.Fatal("cookie name not authenticated")
	}
	raw, e := base64.StdEncoding.DecodeString(value)
	if e != nil {
		t.Fatal(e)
	}
	var env envelope
	_ = json.Unmarshal(raw, &env)
	env.MAC = strings.Repeat("0", 64)
	raw, _ = json.Marshal(env)
	if _, e := rotated.Decrypt("session", base64.StdEncoding.EncodeToString(raw)); e == nil {
		t.Fatal("tampered MAC accepted")
	}
	fresh, e := rotated.Encrypt("session", "fresh-id")
	if e != nil {
		t.Fatal(e)
	}
	onlyCurrent, _ := NewCookieCipher(current)
	if got, e := onlyCurrent.Decrypt("session", fresh); e != nil || got != "fresh-id" {
		t.Fatal(got, e)
	}
}
