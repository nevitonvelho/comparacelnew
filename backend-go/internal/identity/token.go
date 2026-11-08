package identity

import (
	"context"
	"crypto"
	"crypto/hmac"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net/http"
	"net/mail"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"comparacel/backend/internal/documents"
)

func constantEqual(a, b string) bool { return hmac.Equal([]byte(a), []byte(b)) }

var ErrIdentity = errors.New("verified Google identity required")
var ErrProvider = errors.New("Google identity provider unavailable")

type GoogleIdentity struct {
	UID, Subject, Email string
	Name, Picture       *string
}
type TokenVerifier interface {
	Verify(context.Context, string) (GoogleIdentity, error)
}
type KeySource interface {
	Key(context.Context, string) (*rsa.PublicKey, error)
}
type Verifier struct {
	Project string
	Keys    KeySource
	Now     func() time.Time
}

func validEmail(value string) bool {
	address, e := mail.ParseAddress(value)
	return e == nil && address.Address == value && len(value) <= 320
}

var subjectPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,128}$`)

func (v *Verifier) Verify(ctx context.Context, token string) (GoogleIdentity, error) {
	invalid := GoogleIdentity{}
	if len(token) > 16000 || len(token) == 0 || v.Project == "" {
		return invalid, ErrIdentity
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return invalid, ErrIdentity
	}
	decode := func(value string) ([]byte, error) { return base64.RawURLEncoding.Strict().DecodeString(value) }
	raw, e := decode(parts[0])
	if e != nil {
		return invalid, ErrIdentity
	}
	var header struct {
		Algorithm string `json:"alg"`
		KeyID     string `json:"kid"`
	}
	if json.Unmarshal(raw, &header) != nil || header.Algorithm != "RS256" || header.KeyID == "" || len(header.KeyID) > 128 {
		return invalid, ErrIdentity
	}
	key, e := v.Keys.Key(ctx, header.KeyID)
	if e != nil {
		return invalid, e
	}
	signature, e := decode(parts[2])
	if e != nil {
		return invalid, ErrIdentity
	}
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if rsa.VerifyPKCS1v15(key, crypto.SHA256, sum[:], signature) != nil {
		return invalid, ErrIdentity
	}
	raw, e = decode(parts[1])
	if e != nil {
		return invalid, ErrIdentity
	}
	var claims struct {
		Audience      string      `json:"aud"`
		Issuer        string      `json:"iss"`
		UID           string      `json:"sub"`
		Expires       json.Number `json:"exp"`
		Issued        json.Number `json:"iat"`
		Authenticated json.Number `json:"auth_time"`
		NotBefore     json.Number `json:"nbf"`
		Email         string      `json:"email"`
		Verified      bool        `json:"email_verified"`
		Name          *string     `json:"name"`
		Picture       *string     `json:"picture"`
		Firebase      struct {
			Provider   string              `json:"sign_in_provider"`
			Identities map[string][]string `json:"identities"`
		} `json:"firebase"`
	}
	if documents.DecodeJSON(raw, &claims) != nil {
		return invalid, ErrIdentity
	}
	expires, e1 := claims.Expires.Int64()
	issued, e2 := claims.Issued.Int64()
	authenticated, e3 := claims.Authenticated.Int64()
	now := v.Now().Unix()
	if e1 != nil || e2 != nil || e3 != nil || expires <= now || issued > now || authenticated > now || claims.Audience != v.Project || claims.Issuer != "https://securetoken.google.com/"+v.Project || claims.UID == "" || len(claims.UID) > 128 || claims.Firebase.Provider != "google.com" || !claims.Verified || !validEmail(claims.Email) {
		return invalid, ErrIdentity
	}
	if claims.NotBefore != "" {
		n, e := claims.NotBefore.Int64()
		if e != nil || n > now {
			return invalid, ErrIdentity
		}
	}
	subject := ""
	if subjects := claims.Firebase.Identities["google.com"]; len(subjects) == 1 && subjectPattern.MatchString(subjects[0]) {
		subject = subjects[0]
	}
	return GoogleIdentity{UID: claims.UID, Subject: subject, Email: claims.Email, Name: claims.Name, Picture: claims.Picture}, nil
}

// HTTPS endpoint is pinned; tests inject an HTTP transport, never a token-supplied URL.
const certificatesURL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"

type Certificates struct {
	Client  *http.Client
	Now     func() time.Time
	mu      sync.Mutex
	expires time.Time
	keys    map[string]*rsa.PublicKey
}

var maxAge = regexp.MustCompile(`max-age=(\d+)`)

func (c *Certificates) Key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.Now().Before(c.expires) {
		if key := c.keys[kid]; key != nil {
			return key, nil
		}
	}
	request, e := http.NewRequestWithContext(ctx, "GET", certificatesURL, nil)
	if e != nil {
		return nil, ErrProvider
	}
	response, e := c.Client.Do(request)
	if e != nil {
		return nil, ErrProvider
	}
	defer response.Body.Close()
	if response.StatusCode != 200 {
		return nil, ErrProvider
	}
	raw, e := io.ReadAll(io.LimitReader(response.Body, 1024*1024+1))
	if e != nil || len(raw) > 1024*1024 {
		return nil, ErrProvider
	}
	var certificates map[string]string
	if json.Unmarshal(raw, &certificates) != nil || len(certificates) == 0 {
		return nil, ErrProvider
	}
	keys := map[string]*rsa.PublicKey{}
	for id, encoded := range certificates {
		block, _ := pem.Decode([]byte(encoded))
		if block == nil {
			return nil, ErrProvider
		}
		certificate, e := x509.ParseCertificate(block.Bytes)
		if e != nil {
			return nil, ErrProvider
		}
		key, ok := certificate.PublicKey.(*rsa.PublicKey)
		if !ok {
			return nil, ErrProvider
		}
		keys[id] = key
	}
	ttl := 300
	if match := maxAge.FindStringSubmatch(response.Header.Get("Cache-Control")); len(match) == 2 {
		n, e := strconv.Atoi(match[1])
		if e == nil {
			ttl = n
		}
	}
	if ttl < 1 {
		ttl = 1
	}
	if ttl > 21600 {
		ttl = 21600
	}
	c.keys = keys
	c.expires = c.Now().Add(time.Duration(ttl) * time.Second)
	if key := keys[kid]; key != nil {
		return key, nil
	}
	return nil, ErrIdentity
}
