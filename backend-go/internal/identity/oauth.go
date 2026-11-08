package identity

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
)

type OAuthProvider interface {
	Authorization(string, string) string
	Exchange(context.Context, string, string) (GoogleIdentity, error)
}
type OAuth struct {
	Client                           *http.Client
	ClientID, ClientSecret, Redirect string
}

func (o *OAuth) Authorization(state, verifier string) string {
	challenge := sha256.Sum256([]byte(verifier))
	query := url.Values{"client_id": {o.ClientID}, "redirect_uri": {o.Redirect}, "response_type": {"code"}, "scope": {"openid profile email"}, "state": {state}, "code_challenge": {base64.RawURLEncoding.EncodeToString(challenge[:])}, "code_challenge_method": {"S256"}, "prompt": {"select_account"}}
	return "https://accounts.google.com/o/oauth2/auth?" + query.Encode()
}
func (o *OAuth) Exchange(ctx context.Context, code, verifier string) (GoogleIdentity, error) {
	if code == "" || len(code) > 4096 || len(verifier) < 43 || len(verifier) > 128 {
		return GoogleIdentity{}, ErrIdentity
	}
	input := url.Values{"grant_type": {"authorization_code"}, "client_id": {o.ClientID}, "client_secret": {o.ClientSecret}, "redirect_uri": {o.Redirect}, "code": {code}, "code_verifier": {verifier}}
	request, e := http.NewRequestWithContext(ctx, "POST", "https://oauth2.googleapis.com/token", strings.NewReader(input.Encode()))
	if e != nil {
		return GoogleIdentity{}, ErrProvider
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	response, e := o.Client.Do(request)
	if e != nil {
		return GoogleIdentity{}, ErrProvider
	}
	defer response.Body.Close()
	raw, e := io.ReadAll(io.LimitReader(response.Body, 1024*1024+1))
	if e != nil || len(raw) > 1024*1024 {
		return GoogleIdentity{}, ErrProvider
	}
	if response.StatusCode >= 500 {
		return GoogleIdentity{}, ErrProvider
	}
	if response.StatusCode != 200 {
		return GoogleIdentity{}, ErrIdentity
	}
	var token struct {
		AccessToken string `json:"access_token"`
		Type        string `json:"token_type"`
	}
	if json.Unmarshal(raw, &token) != nil || token.AccessToken == "" || len(token.AccessToken) > 16000 || !strings.EqualFold(token.Type, "Bearer") {
		return GoogleIdentity{}, ErrIdentity
	}
	request, e = http.NewRequestWithContext(ctx, "GET", "https://www.googleapis.com/oauth2/v3/userinfo", nil)
	if e != nil {
		return GoogleIdentity{}, ErrProvider
	}
	request.Header.Set("Authorization", "Bearer "+token.AccessToken)
	response, e = o.Client.Do(request)
	if e != nil {
		return GoogleIdentity{}, ErrProvider
	}
	defer response.Body.Close()
	raw, e = io.ReadAll(io.LimitReader(response.Body, 1024*1024+1))
	if e != nil || len(raw) > 1024*1024 {
		return GoogleIdentity{}, ErrProvider
	}
	if response.StatusCode >= 500 {
		return GoogleIdentity{}, ErrProvider
	}
	if response.StatusCode != 200 {
		return GoogleIdentity{}, ErrIdentity
	}
	var user struct {
		Subject  string  `json:"sub"`
		Email    string  `json:"email"`
		Verified bool    `json:"email_verified"`
		Name     *string `json:"name"`
		Picture  *string `json:"picture"`
	}
	if json.Unmarshal(raw, &user) != nil || !user.Verified || !subjectPattern.MatchString(user.Subject) || !validEmail(user.Email) {
		return GoogleIdentity{}, ErrIdentity
	}
	return GoogleIdentity{Subject: user.Subject, Email: user.Email, Name: user.Name, Picture: user.Picture}, nil
}
