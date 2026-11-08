//go:build integration

package identity

import (
	"context"
	"fmt"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"comparacel/backend/internal/documents"
	"comparacel/backend/internal/testsupport"
)

func TestAccountLinkingNeverMergesEmailOrDifferentGoogleSubjects(t *testing.T) {
	pool := testsupport.Database(t)
	service := &Service{Pool: pool}
	ctx := context.Background()
	now := time.Now().UTC()
	name := "Pessoa"
	first, e := service.Resolve(ctx, GoogleIdentity{UID: "legacy-uid", Subject: "google-a", Email: "Person@example.test", Name: &name}, false, now)
	if e != nil {
		t.Fatal(e)
	}
	if *first.Account.UID != "legacy-uid" || !first.Account.EmailVerified || len(first.Account.ProviderData) != 1 {
		t.Fatal(first)
	}
	if _, e = service.Resolve(ctx, GoogleIdentity{UID: "other-uid", Subject: "google-b", Email: "pérson@EXAMPLE.test"}, false, now); e == nil {
		t.Fatal("email was merged or duplicate accent/case accepted")
	}
	if _, e = service.Resolve(ctx, GoogleIdentity{UID: "legacy-uid", Subject: "different-google", Email: "Person@example.test"}, false, now); e == nil {
		t.Fatal("Google identity replaced")
	}
	linked, e := service.Resolve(ctx, GoogleIdentity{Subject: "google-a", Email: "new@example.test"}, true, now)
	if e != nil || linked.ID != first.ID || *linked.Account.UID != "legacy-uid" {
		t.Fatal("OAuth did not preserve UID", linked, e)
	}
	if _, e = pool.Exec(ctx, "UPDATE users SET disabled=true WHERE id=$1", first.ID); e != nil {
		t.Fatal(e)
	}
	if _, e = service.Resolve(ctx, GoogleIdentity{Subject: "google-a", Email: "new@example.test"}, true, now); e == nil {
		t.Fatal("disabled account logged in")
	}
	var total int
	if e = pool.QueryRow(ctx, "SELECT count(*) FROM users").Scan(&total); e != nil || total != 1 {
		t.Fatal("unexpected account creation", total, e)
	}
}

func TestConcurrentEmailLinkingHasOnlyOneIdentity(t *testing.T) {
	pool := testsupport.Database(t)
	service := &Service{Pool: pool}
	var winners atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			_, e := service.Resolve(context.Background(), GoogleIdentity{UID: fmt.Sprint("uid-", i), Subject: fmt.Sprint("subject-", i), Email: "same@example.test"}, false, time.Now().UTC())
			if e == nil {
				winners.Add(1)
			}
		}(i)
	}
	wg.Wait()
	if winners.Load() != 1 {
		t.Fatal("duplicate identities", winners.Load())
	}
}

func TestConcurrentSessionReadsTouchWithoutRestoringLogout(t *testing.T) {
	for _, encrypted := range []bool{false, true} {
		t.Run(fmt.Sprint("encrypted_", encrypted), func(t *testing.T) {
			pool := testsupport.Database(t)
			ctx := context.Background()
			now := time.Now().UTC()
			cipher, _ := NewCookieCipher("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
			sessions := &Sessions{Users: &Service{Pool: pool}, Cipher: cipher, CookieName: "session", Secure: true, Lifetime: time.Hour, Now: func() time.Time { return now }, Encrypted: encrypted}
			seed := &Session{Data: map[string]any{"_token": "csrf"}}
			login := httptest.NewRecorder()
			request := httptest.NewRequest("GET", "https://api.example.test/", nil)
			if e := sessions.Save(ctx, login, request, seed, true); e != nil {
				t.Fatal(e)
			}
			request.AddCookie(login.Result().Cookies()[0])
			first, e := sessions.Load(ctx, request)
			if e != nil {
				t.Fatal(e)
			}
			second, e := sessions.Load(ctx, request)
			if e != nil {
				t.Fatal(e)
			}
			var wg sync.WaitGroup
			failures := make(chan error, 2)
			for _, state := range []*Session{first, second} {
				wg.Add(1)
				go func(state *Session) {
					defer wg.Done()
					failures <- sessions.Save(ctx, httptest.NewRecorder(), request, state, false)
				}(state)
			}
			wg.Wait()
			close(failures)
			for e := range failures {
				if e != nil {
					t.Fatal("concurrent read conflicted", e)
				}
			}
			if e = sessions.Logout(ctx, httptest.NewRecorder(), request, first); e != nil {
				t.Fatal(e)
			}
			if e = sessions.Save(ctx, httptest.NewRecorder(), request, second, false); e == nil {
				t.Fatal("touch restored logged-out session")
			}
		})
	}
}

func TestLogoutRotationAndConcurrentOldRequestCannotRestoreSession(t *testing.T) {
	pool := testsupport.Database(t)
	users := &Service{Pool: pool}
	now := time.Now().UTC()
	user, e := users.Resolve(context.Background(), GoogleIdentity{UID: "uid", Subject: "subject", Email: "a@example.test"}, false, now)
	if e != nil {
		t.Fatal(e)
	}
	cipher, _ := NewCookieCipher("base64:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
	sessions := &Sessions{Users: users, Cipher: cipher, CookieName: "session", Secure: true, Lifetime: 2 * time.Hour, Now: func() time.Time { return now }}
	request := httptest.NewRequest("GET", "https://api.example.test/auth/session", nil)
	response := httptest.NewRecorder()
	state := &Session{Data: map[string]any{}, User: &user}
	if e = sessions.Save(context.Background(), response, request, state, true); e != nil {
		t.Fatal(e)
	}
	request.Header.Set("Cookie", response.Result().Cookies()[0].String())
	a, e := sessions.Load(context.Background(), request)
	if e != nil || a.User == nil {
		t.Fatal(a, e)
	}
	b, e := sessions.Load(context.Background(), request)
	if e != nil {
		t.Fatal(e)
	}
	if e = sessions.Logout(context.Background(), httptest.NewRecorder(), request, a); e != nil {
		t.Fatal(e)
	}
	if e = sessions.Save(context.Background(), httptest.NewRecorder(), request, b, false); e == nil {
		t.Fatal("old request restored revoked session")
	}
	reloaded, e := sessions.Load(context.Background(), request)
	if e != nil || reloaded.User != nil {
		t.Fatal("old cookie remained authenticated", e)
	}
	fresh := httptest.NewRequest("GET", "https://api.example.test", nil)
	initial := &Session{Data: map[string]any{}}
	if e = sessions.Save(context.Background(), httptest.NewRecorder(), fresh, initial, false); e != nil {
		t.Fatal(e)
	}
	csrf, _ := initial.Data["_token"].(string)
	fresh.Header.Set("X-CSRF-TOKEN", csrf)
	if !sessions.CSRF(fresh, initial) {
		t.Fatal("valid CSRF rejected")
	}
	fresh.Header.Set("X-CSRF-TOKEN", strings.Repeat("f", 40))
	if sessions.CSRF(fresh, initial) {
		t.Fatal("wrong CSRF accepted")
	}
}

func TestEmailAuditFailsWithoutChangingAccounts(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	if _, e := pool.Exec(ctx, `INSERT INTO users(name,email,firebase_uid) VALUES('A','a@example.test','a'),('B','A@EXAMPLE.test','b')`); e != nil {
		t.Fatal(e)
	}
	tx, e := pool.Begin(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(ctx)
	if e = RebuildEmailKeys(ctx, tx); e == nil {
		t.Fatal("conflicting email audit passed")
	}
	service := &Service{Pool: pool}
	_, e = service.Resolve(ctx, GoogleIdentity{UID: "c", Subject: "subject", Email: "c@example.test"}, false, time.Now())
	if e == nil {
		t.Fatal("login accepted without completed email audit")
	}
	if domain, ok := e.(*documents.Error); !ok || domain.Status != 503 {
		t.Fatal(e)
	}
}

func TestAdminPermissionsAndOneTimeHandoff(t *testing.T) {
	pool := testsupport.Database(t)
	ctx := context.Background()
	users := &Service{Pool: pool}
	now := time.Now().UTC()
	user, e := users.Resolve(ctx, GoogleIdentity{UID: "employee", Subject: "employee-google", Email: "employee@example.test"}, false, now)
	if e != nil {
		t.Fatal(e)
	}
	store := documents.New(pool, "test")
	store.Now = func() time.Time { return now }
	access := &Authorization{Documents: store}
	if e = store.Commit(ctx, []documents.Write{{Path: "adminUserAccess/employee", Operation: "create", Data: map[string]any{"role": "employee", "permissions": []any{"products.edit", "users.manage", "products.view", "unknown"}}}}, nil); e != nil {
		t.Fatal(e)
	}
	actual, e := access.Resolve(ctx, &user)
	if e != nil || actual.Role != "employee" || actual.Owner || !actual.Allows("products.edit") || actual.Allows("users.manage") || len(actual.Permissions) != 2 {
		t.Fatal(actual, e)
	}
	user.Account.EmailVerified = false
	denied, e := access.Resolve(ctx, &user)
	if e != nil || denied.Role != "user" {
		t.Fatal("unverified employee allowed", denied, e)
	}
	user.Account.EmailVerified = true
	handoff := &Handoff{Documents: store, Users: users, Access: access, ManagementOrigin: "https://gerencia.example.test"}
	nonce := strings.Repeat("a", 64)
	ticket, e := handoff.Issue(ctx, user, nonce)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = handoff.Consume(ctx, ticket, strings.Repeat("b", 64)); e == nil {
		t.Fatal("wrong nonce consumed ticket")
	}
	var winners atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < 16; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, e := handoff.Consume(ctx, ticket, nonce); e == nil {
				winners.Add(1)
			}
		}()
	}
	wg.Wait()
	if winners.Load() != 1 {
		t.Fatal("handoff replay", winners.Load())
	}
	ticket, e = handoff.Issue(ctx, user, nonce)
	if e != nil {
		t.Fatal(e)
	}
	now = now.Add(91 * time.Second)
	if _, e = handoff.Consume(ctx, ticket, nonce); e == nil {
		t.Fatal("expired ticket accepted")
	}
}
